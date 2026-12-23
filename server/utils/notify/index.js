/*
 *  index.js  --  chess server
 *	Notify (#84)
 *  notify(event, details) tells a player about an invite, their turn or a near deadline in a friend chess game, by push & by email.
 *  Each send asks the data service once for the player's switches, devices, block state & whether it's still their move.
 *  Push goes at once to a player who isn't looking (no socket in the game's room, or none at all for an invite). Email goes at once
 *  for an invite or a deadline to a player with no socket open, & 15 minutes after a move for a turn, read again when it fires.
 *  Called as `void notify(...)` after a request has done its work: it never throws & the request never waits on it
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../../config");
const { LANGUAGES, AI_PLAYER_ID, NOTIFY_EVENTS } = require("../games.js");
const { getAuth0Email } = require("../auth0.js");
const { emailFor, notifyLine } = require("./emailText.js");
const { makeUnsubToken } = require("./unsubToken.js");
const { TURN_EMAIL_DELAY, TURN_EMAIL_GAP } = require("./delays.js");
const dataClient = require("../../dataClient.js");
const socket = require("../../socket.js");

// THE REAL COLLABORATORS, LOOKED UP ON EACH CALL SO A TEST'S SWAP OF A dataClient OR socket FUNCTION IS SEEN.
// email.js & push.js ARE REQUIRED ON FIRST USE, SO @aws-sdk & web-push LOAD ON THE FIRST SEND AS BEFORE
const realDeps = {
	retrieveNotifyTarget: (...args) => dataClient.retrieveNotifyTarget(...args),
	removeGonePush: (...args) => dataClient.removeGonePush(...args),
	isOnline: (...args) => socket.isOnline(...args),
	isInGameRoom: (...args) => socket.isInGameRoom(...args),
	lastSeen: (...args) => socket.lastSeen(...args),
	getAuth0Email,
	sendEmail: (...args) => require("./email.js").sendEmail(...args),
	emailFor,
	notifyLine,
	makeUnsubToken,
	sendPush: (...args) => require("./push.js").sendPush(...args),
};

/* ---------------------------------------------------------------- */
// Create Notify
/* ---------------------------------------------------------------- */
/**
 * @description A notify() with its own waiting turn emails & 6-hour marks. Tests pass fakes, the server uses the one exported below
 * @param  {[object]} overrides [any of realDeps' names -> a fake]
 * @return {[object]} notifier [{ notify }]
 */
function createNotify(overrides = {}) {
	const deps = { ...realDeps, ...overrides };
	// shortcut: in memory (one server process), a restart drops the waiting turn emails & the 6-hour marks; keep them in DynamoDB if it runs on more than one
	const turnTimers = new Map(); // "GAME ID:PLAYER ID" -> THE WAITING TURN EMAIL'S TIMER
	const lastTurnEmail = new Map(); // "GAME ID:PLAYER ID" -> ms THE LAST TURN EMAIL WENT (OR IS BEING SENT)

	/**
	 * @description The player's notify target from the data service, null when there's nothing to send to (no row, a block, not their move)
	 */
	async function readTarget(event, { toPlayerId, fromPlayerId, gameId }) {
		const response = await deps.retrieveNotifyTarget(toPlayerId, fromPlayerId, gameId);
		const target = response?.notify;
		if (!target || target.blocked) { return null; }
		if (event != "invite" && !target.turn) { return null; } // THEY MOVED, OR THE GAME ENDED
		return target;
	}

	/**
	 * @description Pushes to each of the player's devices & drops the ones their push service says are gone
	 */
	async function pushAll(event, target, details) {
		const { toPlayerId, gameId, opponentName } = details;
		const body = deps.notifyLine(event, { opponentName, hoursLeft: hoursLeft(details), lang: languageOf(target) });
		const payload = { title: "Chess", body, url: event == "invite" ? "/friends" : `/play/${gameId}`, tag: gameId };
		const subs = target.push_subs || [];
		const results = await Promise.all(subs.map((sub) => deps.sendPush(sub, payload)));
		const gone = subs.filter((sub, i) => results[i] == "gone").map((sub) => sub.endpoint);
		if (gone.length) { await deps.removeGonePush(toPlayerId, gone); }
	}

	/**
	 * @description Emails the player's verified address, when email is on. The address is read from Auth0 now, never kept
	 * @return {[boolean]} sent [true only when SES took it]
	 */
	async function mail(event, details, lang) {
		const { toPlayerId, gameId, opponentName } = details;
		if (!config.emailEnabled) { return false; }
		const token = deps.makeUnsubToken(toPlayerId);
		if (!token) { return false; }
		const to = await deps.getAuth0Email(toPlayerId);
		if (!to) { return false; }
		const unsubscribeUrl = new URL(`unsubscribe?t=${encodeURIComponent(token)}`, config.clientUrl).href;
		const gameUrl = new URL(event == "invite" ? "friends" : `play/${encodeURIComponent(gameId)}`, config.clientUrl).href;
		const message = deps.emailFor(event, { opponentName, gameUrl, hoursLeft: hoursLeft(details), unsubscribeUrl, lang });
		return (await deps.sendEmail({ to, ...message, unsubscribeUrl })) === true;
	}

	/**
	 * @description Waits 15 minutes, then emails the turn if it's still theirs, they haven't been back & they had none for this game in 6 hours.
	 * A newer move to the same player in the same game replaces the wait (per player, so a late read of an older move can't replace the other's)
	 */
	function waitToMail(details) {
		if (!config.emailEnabled) { return; }
		const key = turnKey(details);
		const movedAt = Date.now();
		clearTimeout(turnTimers.get(key));
		const timer = setTimeout(() => {
			turnTimers.delete(key);
			mailTurn(details, movedAt).catch((err) => logFailure("turn", err));
		}, TURN_EMAIL_DELAY);
		timer.unref?.(); // A WAITING EMAIL NEVER KEEPS THE PROCESS UP
		turnTimers.set(key, timer);
	}

	/**
	 * @description The waiting turn email, everything read again now
	 */
	async function mailTurn(details, movedAt) {
		const { toPlayerId } = details;
		const key = turnKey(details);
		if (lastTurnEmail.has(key)) { return; }
		if (deps.lastSeen(toPlayerId) > movedAt || deps.isOnline(toPlayerId)) { return; } // THEY CAME BACK, OR ARE HERE NOW
		const target = await readTarget("turn", details);
		if (!target?.settings?.email_turn || lastTurnEmail.has(key)) { return; }
		lastTurnEmail.set(key, Date.now()); // HELD WHILE IT SENDS, SO TWO FIRES NEVER BOTH SEND
		let sent = false;
		try {
			sent = await mail("turn", details, languageOf(target));
		} finally {
			if (sent) { setTimeout(() => lastTurnEmail.delete(key), TURN_EMAIL_GAP).unref?.(); }
			else { lastTurnEmail.delete(key); } // NOTHING WENT (NO ADDRESS, SES REFUSED OR THREW): THE NEXT MOVE MAY STILL EMAIL
		}
	}

	/**
	 * @description Tells a player about an invite, their turn or a near deadline. Never throws
	 * @param  {[string]} event ["invite" | "turn" | "deadline"]
	 * @param  {[object]} details [{ toPlayerId, fromPlayerId, gameId, opponentName (the other player's name), moveDeadline (epoch seconds, deadline only) }]
	 */
	async function notify(event, details) {
		try {
			if (!NOTIFY_EVENTS.includes(event)) { return; } // THE ONE CHECK: PAST HERE EVERY EVENT HAS A LINE (emailText.js) & ITS TWO SWITCHES
			const { toPlayerId, gameId } = details || {};
			if (!toPlayerId || toPlayerId == AI_PLAYER_ID || !gameId) { return; }
			const target = await readTarget(event, details);
			if (!target) { return; }
			const settings = target.settings || {};

			const looking = event == "invite" ? deps.isOnline(toPlayerId) : deps.isInGameRoom(gameId, toPlayerId);
			const sends = [];
			const caught = (send) => send.catch((err) => logFailure(event, err)); // AT ONCE, SO A LATER THROW HERE CAN'T LEAVE IT UNHANDLED
			if (!looking && settings[`push_${event}`]) { sends.push(caught(pushAll(event, target, details))); }
			if (event == "turn") { waitToMail(details); }
			else if (!deps.isOnline(toPlayerId) && settings[`email_${event}`]) { sends.push(caught(mail(event, details, languageOf(target)))); }
			await Promise.all(sends); // ONE CHANNEL FAILING STILL SENDS THE OTHER
		} catch (err) {
			logFailure(event, err);
		}
	}

	return { notify };
}

/**
 * @description Hours until the move deadline, undefined when the game has none. Turns pass one too (the move & accept hooks), only a deadline warning says it
 */
function hoursLeft({ moveDeadline }) {
	return moveDeadline ? (Number(moveDeadline) - Date.now() / 1000) / 3600 : undefined;
}

/**
 * @description What a player's notifications are written in: their saved language, English when it isn't a listed one (#71)
 */
function languageOf(target) {
	return LANGUAGES.includes(target?.settings?.language) ? target.settings.language : "en";
}

/**
 * @description The key of a player's turn email in a game: its waiting timer & its 6-hour mark
 */
function turnKey({ gameId, toPlayerId }) {
	return `${gameId}:${toPlayerId}`;
}

/**
 * @description One line per failed notification, without an address or an endpoint
 */
function logFailure(event, err) {
	console.log(`Notify ${event} failed: ${err?.name || "Error"}`);
}

const { notify } = createNotify();


module.exports = { notify, createNotify, TURN_EMAIL_DELAY, TURN_EMAIL_GAP };

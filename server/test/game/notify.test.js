/*
 *  notify.test.js  --  chess server tests
 *	Deciding & Sending A Notification (#84)
 *  notify() reads the recipient's switches, devices & block state, then pushes at once and emails at once (invite, deadline)
 *  or 15 minutes later (turn). Every collaborator is a fake and the clock is node:test's mock timers.
 *  When a deadline warning is due, and the notification names both services share (utils/games.js)
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { settle, useConfig } = require("../helpers/testKit.js");
const config = require("../../config");
const { createNotify, TURN_EMAIL_DELAY, TURN_EMAIL_GAP } = require("../../utils/notify/index.js");
const { deadlineWarnAt, NOTIFY_EVENTS, NOTIFY_FIELDS, PUSH_MAX_SUBSCRIPTIONS, DEADLINE_WARN_LEAD } = require("../../utils/games.js");

const START = 1_700_000_000_000; // MOCK CLOCK, ms
const MINUTE = 60 * 1000;
const subA = { endpoint: "https://fcm.googleapis.com/fcm/send/a", keys: { p256dh: "pa", auth: "aa" } };
const subB = { endpoint: "https://web.push.apple.com/b", keys: { p256dh: "pb", auth: "ab" } };
const allOn = { email_turn: true, email_invite: true, email_deadline: true, push_turn: true, push_invite: true, push_deadline: true };


let world, notify;

/**
 * @description Fakes for every collaborator: world holds what they answer, and records what was sent
 */
function fakes() {
	world = {
		settings: { ...allOn }, subs: [subA, subB], blocked: false, turn: true,
		online: false, inRoom: false, seen: 0, email: "bob@test",
		pushResults: {}, targetCalls: [], pushes: [], emails: [], gone: [], throws: null, sesAnswer: true,
	};
	const maybeThrow = (name) => { if (world.throws == name) { throw new Error(`${name} is down`); } };
	return {
		retrieveNotifyTarget: async (...args) => {
			world.targetCalls.push(args);
			maybeThrow("retrieveNotifyTarget");
			return { status: 200, notify: { settings: { ...world.settings }, push_subs: world.subs, blocked: world.blocked, turn: world.turn } };
		},
		removeGonePush: async (playerId, endpoints) => { maybeThrow("removeGonePush"); world.gone.push({ playerId, endpoints }); return { status: 200 }; },
		isOnline: () => world.online,
		isInGameRoom: () => world.inRoom,
		lastSeen: () => world.seen,
		getAuth0Email: async () => { maybeThrow("getAuth0Email"); return world.email; },
		sendEmail: async (message) => { maybeThrow("sendEmail"); world.emails.push(message); return world.sesAnswer; },
		emailFor: (event, details) => ({ subject: `${event} from ${details.opponentName}`, text: details.gameUrl, html: details.unsubscribeUrl }),
		notifyLine: (event, details) => `${event}:${details.opponentName}:${details.hoursLeft ?? ""}`,
		makeUnsubToken: (playerId) => `token-${playerId}`,
		sendPush: async (subscription, payload) => {
			maybeThrow("sendPush");
			world.pushes.push({ endpoint: subscription.endpoint, payload });
			return world.pushResults[subscription.endpoint] || "sent";
		},
	};
}

const invite = { toPlayerId: "bob", fromPlayerId: "alice", gameId: "g1", opponentName: "Alice" };
const turn = { toPlayerId: "bob", fromPlayerId: "alice", gameId: "g1", opponentName: "Alice" };

useConfig(config, { emailEnabled: true });
beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: START });
	({ notify } = createNotify(fakes()));
});
afterEach(() => {
	mock.timers.reset();
	mock.restoreAll();
});

describe("invites", () => {
	test("an invite to a player who is away sends push to each device and an email", async () => {
		await notify("invite", invite);
		assert.deepEqual(world.pushes.map((push) => push.endpoint), [subA.endpoint, subB.endpoint]);
		assert.deepEqual(world.pushes[0].payload, { title: "Chess", body: "invite:Alice:", url: "/friends", tag: "g1" });
		assert.equal(world.emails.length, 1);
		assert.equal(world.emails[0].to, "bob@test");
		assert.equal(world.emails[0].subject, "invite from Alice");
		assert.equal(world.emails[0].text, new URL("friends", config.clientUrl).href); // AN INVITE IS ANSWERED ON /friends
		assert.equal(world.emails[0].unsubscribeUrl, new URL("unsubscribe?t=token-bob", config.clientUrl).href);
		assert.deepEqual(world.targetCalls, [["bob", "alice", "g1"]]);
	});

	test("an invite to a player with a socket open sends nothing", async () => {
		world.online = true;
		await notify("invite", invite);
		assert.equal(world.pushes.length, 0);
		assert.equal(world.emails.length, 0);
	});

	test("a switched-off event sends nothing on that channel and still sends on the other", async () => {
		world.settings.push_invite = false;
		await notify("invite", invite);
		assert.equal(world.pushes.length, 0);
		assert.equal(world.emails.length, 1);

		world.settings = { ...allOn, email_invite: false };
		world.emails.length = 0;
		await notify("invite", invite);
		assert.equal(world.pushes.length, 2);
		assert.equal(world.emails.length, 0);
	});

	test("nothing is sent when either player blocked the other", async () => {
		world.blocked = true;
		await notify("invite", invite);
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.pushes.length, 0);
		assert.equal(world.emails.length, 0);
	});

	test("no email without a verified address", async () => {
		world.email = null;
		await notify("invite", invite);
		assert.equal(world.emails.length, 0);
		assert.equal(world.pushes.length, 2);
	});

	test("with email off no address is looked up and nothing is mailed", async () => {
		config.emailEnabled = false;
		let asked = 0;
		({ notify } = createNotify({ ...fakes(), getAuth0Email: async () => { asked++; return "bob@test"; } }));
		await notify("invite", invite);
		assert.equal(asked, 0);
		assert.equal(world.emails.length, 0);
	});
});

describe("turns", () => {
	test("a move pushes at once to a player outside the game's room, and not to one inside it", async () => {
		await notify("turn", turn);
		assert.equal(world.pushes.length, 2);
		assert.deepEqual(world.pushes[0].payload, { title: "Chess", body: "turn:Alice:", url: "/play/g1", tag: "g1" });

		world.pushes.length = 0;
		world.inRoom = true;
		await notify("turn", turn);
		assert.equal(world.pushes.length, 0);
	});

	test("a turn email waits 15 minutes", async () => {
		await notify("turn", turn);
		assert.equal(world.emails.length, 0);
		mock.timers.tick(TURN_EMAIL_DELAY - 1);
		await settle();
		assert.equal(world.emails.length, 0);
		mock.timers.tick(1);
		await settle();
		assert.equal(world.emails.length, 1);
		assert.equal(world.emails[0].text, new URL("play/g1", config.clientUrl).href);
	});

	test("no turn email when the player came back, moved, or the game ended in those 15 minutes", async () => {
		await notify("turn", turn);
		mock.timers.tick(MINUTE);
		world.seen = Date.now(); // A SOCKET OPENED AFTER THE MOVE
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 0);

		world.seen = 0;
		await notify("turn", { ...turn, gameId: "g2" });
		world.turn = false; // THEY MOVED, OR THE GAME ENDED
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 0);
	});

	test("a player who still has a socket open when the timer fires gets no turn email", async () => {
		await notify("turn", turn);
		world.online = true;
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 0);
	});

	test("the switches and the block are read again when the timer fires", async () => {
		await notify("turn", turn);
		mock.timers.tick(10 * MINUTE);
		world.settings.email_turn = false;
		mock.timers.tick(5 * MINUTE);
		await settle();
		assert.equal(world.emails.length, 0);
		assert.equal(world.targetCalls.length, 2);

		world.settings.email_turn = true;
		await notify("turn", { ...turn, gameId: "g2" });
		world.blocked = true;
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 0);
	});

	test("a turn switched off at move time still checks again when the timer fires", async () => {
		world.settings.email_turn = false;
		await notify("turn", turn);
		world.settings.email_turn = true;
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 1);
	});

	test("a second move in the same game replaces the waiting email, it does not add one", async () => {
		await notify("turn", turn);
		mock.timers.tick(5 * MINUTE);
		await notify("turn", turn);
		mock.timers.tick(10 * MINUTE);
		await settle();
		assert.equal(world.emails.length, 0); // THE FIRST TIMER WAS CLEARED
		mock.timers.tick(5 * MINUTE);
		await settle();
		assert.equal(world.emails.length, 1);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 1);
	});

	test("a turn email that didn't go out leaves no 6-hour mark", async () => {
		mock.method(console, "log", () => {});
		const fire = async () => { await notify("turn", turn); mock.timers.tick(TURN_EMAIL_DELAY); await settle(); };
		world.email = null; // NO VERIFIED ADDRESS
		await fire();
		assert.equal(world.emails.length, 0);

		world.email = "bob@test";
		world.sesAnswer = false; // SES REFUSED IT
		await fire();
		assert.equal(world.emails.length, 1);

		world.sesAnswer = true;
		world.throws = "sendEmail"; // SES THREW
		await fire();
		world.throws = null;
		await fire();
		assert.equal(world.emails.length, 2); // EACH FAILED TRY LEFT THE NEXT ONE FREE

		await fire();
		assert.equal(world.emails.length, 2); // THE ONE THAT WENT SETS THE MARK
	});

	test("one player's turn email doesn't hold back the other player's in the same game", async () => {
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		await notify("turn", { toPlayerId: "alice", fromPlayerId: "bob", gameId: "g1", opponentName: "Bob" });
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.deepEqual(world.emails.map((email) => new URL(email.html).searchParams.get("t")), ["token-bob", "token-alice"]);
	});

	test("a move's read that answers after the reply's still leaves the reply's turn email", async () => {
		const { promise: gate, resolve: release } = Promise.withResolvers();
		let reads = 0;
		({ notify } = createNotify({ ...fakes(), retrieveNotifyTarget: async (toPlayerId) => {
			reads++;
			if (reads == 1) { await gate; return { status: 200, notify: { settings: { ...allOn }, push_subs: [], turn: true } }; } // READ BEFORE BOB MOVED
			return { status: 200, notify: { settings: { ...allOn }, push_subs: [], turn: toPlayerId == "alice" } };
		} }));
		const late = notify("turn", turn); // ALICE MOVED
		await notify("turn", { toPlayerId: "alice", fromPlayerId: "bob", gameId: "g1", opponentName: "Bob" }); // BOB ANSWERED AT ONCE
		release();
		await late;
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.deepEqual(world.emails.map((email) => new URL(email.html).searchParams.get("t")), ["token-alice"]);
	});

	test("a turn email that went while an earlier one's read was waiting stops the earlier one sending", async () => {
		const { promise: gate, resolve: release } = Promise.withResolvers();
		let reads = 0;
		({ notify } = createNotify({ ...fakes(), retrieveNotifyTarget: async () => {
			reads++;
			if (reads == 2) { await gate; } // THE FIRST TIMER'S READ HANGS
			return { status: 200, notify: { settings: { ...allOn }, push_subs: [], turn: true } };
		} }));
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(reads, 2); // FIRST EMAIL IS WAITING ON ITS READ
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 1); // THE SECOND MOVE'S EMAIL WENT
		release();
		await settle();
		assert.equal(world.emails.length, 1);
	});

	test("at most one turn email per game and player in 6 hours, and one again after that", async () => {
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 1);

		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 1); // 30 MINUTES AFTER THE FIRST

		await notify("turn", { ...turn, gameId: "g2" }); // ANOTHER GAME HAS ITS OWN GAP
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 2);

		mock.timers.tick(TURN_EMAIL_GAP);
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.emails.length, 3);
	});
});

describe("devices & failures", () => {
	test("a gone subscription is removed and the others are still sent", async () => {
		world.pushResults[subA.endpoint] = "gone";
		await notify("invite", invite);
		assert.equal(world.pushes.length, 2);
		assert.deepEqual(world.gone, [{ playerId: "bob", endpoints: [subA.endpoint] }]);
	});

	test("a failed push removes nothing", async () => {
		world.pushResults[subA.endpoint] = "failed";
		await notify("invite", invite);
		assert.deepEqual(world.gone, []);
	});

	test("a failure in any collaborator never rejects and is logged once, without the address", async () => {
		const logged = mock.method(console, "log", () => {});
		mock.method(console, "error", () => {});
		const sync = ["isOnline", "isInGameRoom", "lastSeen", "emailFor", "notifyLine", "makeUnsubToken"];
		const cases = [
			["retrieveNotifyTarget", "invite"], ["removeGonePush", "invite"], ["getAuth0Email", "invite"], ["sendEmail", "invite"], ["sendPush", "invite"],
			["isOnline", "invite"], ["isInGameRoom", "deadline"], ["emailFor", "deadline"], ["notifyLine", "deadline"], ["makeUnsubToken", "deadline"],
			["lastSeen", "turn"], ["isOnline", "turn"], ["retrieveNotifyTarget", "turn"], ["getAuth0Email", "turn"], ["sendEmail", "turn"],
		];
		for (const [name, event] of cases) {
			logged.mock.resetCalls();
			const deps = fakes();
			world.pushResults[subA.endpoint] = "gone";
			deps[name] = sync.includes(name) ? () => { throw new Error(`${name} is down`); } : async () => { throw new Error(`${name} is down`); };
			({ notify } = createNotify(deps));
			assert.equal(await notify(event, { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 }), undefined);
			if (event == "turn") { mock.timers.tick(TURN_EMAIL_DELAY); await settle(); }
			const lines = logged.mock.calls.map((call) => String(call.arguments[0]));
			assert.deepEqual(lines, [`Notify ${event} failed: Error`], `${name} on ${event}`);
		}
	});

	test("a channel that fails after the email check threw is still caught", async () => {
		mock.method(console, "log", () => {});
		let unhandled = 0;
		const count = () => { unhandled++; };
		process.on("unhandledRejection", count);
		try {
			({ notify } = createNotify({ ...fakes(), isOnline: () => { throw new Error("socket down"); }, sendPush: async () => { throw new Error("push down"); } }));
			await notify("deadline", { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 });
			await settle();
		} finally {
			process.off("unhandledRejection", count);
		}
		assert.equal(unhandled, 0);
	});

	test("an event with no line pushes nothing and emails nothing, and never rejects", async () => {
		mock.method(console, "log", () => {});
		({ notify } = createNotify({ ...fakes(), notifyLine: () => null, emailFor: () => null }));
		for (const event of ["invite", "deadline", "turn"]) { await notify(event, { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 }); }
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.equal(world.pushes.length + world.emails.length, 0);
		assert.equal(console.log.mock.callCount(), 0); // NOTHING TO SEND IS NOT A FAILURE
	});

	test("a player with no row gets nothing", async () => {
		({ notify } = createNotify({ ...fakes(), retrieveNotifyTarget: async () => ({ status: 404, message: "Player not found" }) }));
		await notify("invite", invite);
		assert.equal(world.pushes.length + world.emails.length, 0);
	});

	test("the AI and a missing player are never notified", async () => {
		await notify("turn", { ...turn, toPlayerId: "CHESS_AI" });
		await notify("invite", { ...invite, toPlayerId: null });
		assert.equal(world.targetCalls.length, 0);
	});
});

describe("deadlines", () => {
	test("a deadline warning says the hours left and goes to the side to move", async () => {
		const moveDeadline = Math.floor(Date.now() / 1000) + 12 * 3600;
		await notify("deadline", { ...turn, moveDeadline });
		assert.equal(world.pushes.length, 2);
		assert.deepEqual(world.pushes[0].payload, { title: "Chess", body: "deadline:Alice:12", url: "/play/g1", tag: "g1" });
		assert.equal(world.emails.length, 1); // AT ONCE
		assert.equal(world.emails[0].to, "bob@test");
		assert.deepEqual(world.targetCalls, [["bob", "alice", "g1"]]);
	});

	test("no deadline warning once the player has moved", async () => {
		world.turn = false;
		await notify("deadline", { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 });
		assert.equal(world.pushes.length + world.emails.length, 0);
	});

	test("a deadline warning to a player in the game's room only goes by email when they have no socket", async () => {
		world.inRoom = true;
		world.online = true;
		await notify("deadline", { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 });
		assert.equal(world.pushes.length + world.emails.length, 0);
	});
});

describe("language", () => {
	test("an email and a push are written in the recipient's language", async () => {
		const langs = [];
		const deps = fakes();
		const { emailFor, notifyLine } = deps;
		deps.emailFor = (event, details) => { langs.push(["email", event, details.lang]); return emailFor(event, details); };
		deps.notifyLine = (event, details) => { langs.push(["push", event, details.lang]); return notifyLine(event, details); };
		({ notify } = createNotify(deps));

		world.settings.language = "es";
		await notify("invite", invite);
		await notify("turn", turn);
		mock.timers.tick(TURN_EMAIL_DELAY);
		await settle();
		assert.deepEqual(langs, [["push", "invite", "es"], ["email", "invite", "es"], ["push", "turn", "es"], ["email", "turn", "es"]]);

		langs.length = 0;
		await notify("deadline", { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 });
		assert.deepEqual(langs, [["push", "deadline", "es"], ["email", "deadline", "es"]]);

		langs.length = 0;
		delete world.settings.language;
		await notify("deadline", { ...turn, moveDeadline: Math.floor(Date.now() / 1000) + 3600 });
		assert.deepEqual(langs, [["push", "deadline", "en"], ["email", "deadline", "en"]]);
	});
});

/* ---------------------------------------------------------------- */
// Notify Rules (utils/games.js, shared with the data service)
/* ---------------------------------------------------------------- */

/**
 * @description An open friend chess game with a time limit
 * @param  {[number]} days [days per move]
 * @param  {[object]} changes [attributes to replace]
 */
function friendGameItem(days, changes) {
	return {
		white_player_id: { S: "a" }, black_player_id: { S: "b" }, state: { S: "OPEN" },
		start_params: { S: JSON.stringify({ days_per_move: days }) }, move_deadline: { N: "1000000" }, ...changes
	};
}

test("a 3-day friend game warns 12 hours before its deadline", () => {
	assert.equal(deadlineWarnAt(friendGameItem(3)), 1_000_000 - 12 * 3600);
});

test("a 1-day game warns 4 hours before, a 7-day game 24 hours before", () => {
	assert.equal(deadlineWarnAt(friendGameItem(1)), 1_000_000 - 4 * 3600);
	assert.equal(deadlineWarnAt(friendGameItem(7)), 1_000_000 - 24 * 3600);
});

test("no warning time without a deadline, for an AI game, a cards game, a pending or a closed game", () => {
	assert.equal(deadlineWarnAt(friendGameItem(3, { move_deadline: undefined })), null);
	assert.equal(deadlineWarnAt(friendGameItem(0)), null);
	assert.equal(deadlineWarnAt(friendGameItem(3, { black_player_id: { S: "CHESS_AI" } })), null);
	assert.equal(deadlineWarnAt(friendGameItem(3, { mode: { S: "cards" } })), null);
	assert.equal(deadlineWarnAt(friendGameItem(3, { state: { S: "PENDING" } })), null);
	assert.equal(deadlineWarnAt(friendGameItem(3, { state: { S: "CLOSED" } })), null);
	assert.equal(deadlineWarnAt(undefined), null);
});

test("the six notify fields are every channel with every event", () => {
	assert.deepEqual(NOTIFY_EVENTS, ["turn", "invite", "deadline"]);
	assert.deepEqual(NOTIFY_FIELDS, ["email_turn", "email_invite", "email_deadline", "push_turn", "push_invite", "push_deadline"]);
	assert.equal(PUSH_MAX_SUBSCRIPTIONS, 5);
	assert.deepEqual(DEADLINE_WARN_LEAD, { 1: 4 * 3600, 3: 12 * 3600, 7: 24 * 3600 });
});

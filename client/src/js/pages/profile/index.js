/*
 *  index.js  --  chess frontend
 *	Profile Page (/u/:username, signed in)
 *	A player's username & rating, Challenge & a friend button (not on your own profile), then three boxes: Record (friend & AI
 *	wins, losses & draws), Rating history (one SVG line, chart.js) & Recent games (their last 20 finished games, a replay link on
 *	the ones you played in). Watch shows beside Challenge while their friend game can be watched. Block / Unblock sits beside the friend button (a block asks first,
 *	then hides Challenge & the friend button). Everything from the server or the URL is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
import "../../../css/profile.css"; // PLAIN GAME ROWS & THE CHART
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { fillSiteBar } = require("../utils/siteBarSession.js"); // THE BAR'S PROFILE LINK, ONCE THE SESSION IS KNOWN
const { t, tm, startLanguage } = require("../../i18n/index.js");
const { getProfile, getFriends, friendAction } = require("../../gameplay/validate/index.js");
const { reasonLine } = require("../utils/resultReasons.js"); // A FINISHED GAME'S REASON AS THE RESULT SCREEN SAYS IT
const { startBoxNav, startLogoutButtons, showPageWhenDrawn, botLevels, botName } = require("../utils/index.js");
const { chartPoints, chartLabel } = require("./chart.js");
const { recordLine, resultWord } = require("./text.js");

const USER_URL = "/api/user"; // USER ROUTES (server/routes/api/userRoutes.js): THE PROFILE & FRIENDS
const CHART_WIDTH = 600; // THE SVG'S viewBox (profile.html)
const CHART_HEIGHT = 160;
const NOT_FOUND = "No player has that username";

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const profileTitle = document.getElementById("profileTitle"); // THE USERNAME, OR WHY THERE'S NO PROFILE
const profileRating = document.getElementById("profileRating"); // "RATING // 1520?"
const profilePuzzleRating = document.getElementById("profilePuzzleRating"); // "PUZZLE RATING // 1480?"
const profileActions = document.getElementById("profileActions"); // CHALLENGE & THE FRIEND BUTTON, HIDDEN ON YOUR OWN PROFILE
const challengeLink = document.getElementById("challengeLink");
const watchButton = document.getElementById("watchLink"); // THEIR FRIEND GAME'S BOARD, HIDDEN WHEN THEY HAVE NONE THAT CAN BE WATCHED
const friendBtn = document.getElementById("friendBtn");
const blockBtn = document.getElementById("blockBtn"); // BLOCK OR UNBLOCK (blockLabel)
const profileNote = document.getElementById("profileNote"); // WHY A FRIEND ACTION DIDN'T GO THROUGH
const profileBoxes = document.getElementById("profileBoxes"); // HIDDEN UNTIL A PROFILE LOADS
const friendRecord = document.getElementById("friendRecord"); // "FRIENDS // 3 W // 1 L // 2 D"
const aiRecord = document.getElementById("aiRecord"); // "AI // 0 W // 2 L // 0 D"
const ratingChart = document.getElementById("ratingChart"); // AN <svg>: hidden IS SET AS AN ATTRIBUTE (NO .hidden ON SVG ELEMENTS)
const ratingLine = document.getElementById("ratingLine");
const chartText = document.getElementById("chartText"); // "NO RATED GAMES YET", SHOWN INSTEAD OF THE CHART
const noRecent = document.getElementById("noRecent");
const recentList = document.getElementById("recentList");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

let USERNAME = null; // THE PROFILE'S USERNAME AS THE SERVER SPELLS IT
let FRIEND_ACTION = null; // WHAT THE FRIEND BUTTON SENDS ("request" OR "accept"), null WHEN IT'S DISABLED
let BLOCKED = false; // YOU HAVE BLOCKED THIS PLAYER (THE PROFILE'S blocked)
let confirmBlock = false; // BLOCK NEEDS A SECOND PRESS
let confirmRemove = false; // REMOVE FRIEND NEEDS A SECOND PRESS, A REDRAW PUTS IT BACK
let confirmTimer = null; // PUTS THE BUTTON BACK WHEN THE SECOND PRESS NEVER COMES

startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startBoxNav();
startLogoutButtons(auth); // LOGOUT IN THE MENU IS A POST (#332)
friendBtn.addEventListener("click", handleFriendButton);
blockBtn.addEventListener("click", handleBlockButton);

startProfile();

/* ---------------------------------------------------------------- */
// Start Profile
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then the profile named in the URL, & shows the page once it's drawn (showPageWhenDrawn)
 */
async function startProfile() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login(location.pathname); } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	fillSiteBar(sessionUser);
	if (sessionUser.email) { signedInAs.innerText = t("Signed in // {email}", { email: sessionUser.email }); }
	showPageWhenDrawn([loadProfile(pathUsername())]);
}

/**
 * @description The username in the URL (/u/<name>)
 * @return {[string]} username ["" when it's missing or isn't valid URL encoding]
 */
function pathUsername() {
	try {
		return decodeURIComponent(location.pathname.split("/")[2] || "");
	} catch {
		return ""; // A BROKEN % SEQUENCE: NOBODY HAS THAT NAME
	}
}

/**
 * @description GETs the profile & draws it, or says why there isn't one
 * @param  {[string]} username [from the URL]
 */
async function loadProfile(username) {
	const [profile, levels] = username ? await Promise.all([getProfile(USER_URL, username), botLevels()]) : [{ status: 404 }, null];
	if (profile?.status == 404) { return showMissing(t(NOT_FOUND)); }
	if (profile?.status != 200) { return showMissing(t("Couldn't load this profile. Try again.")); }
	USERNAME = profile.username;
	document.title = `${profile.username} // Chess`;
	profileTitle.innerText = profile.username;
	showRating(profile.rating);
	showPuzzleRating(profile.puzzle_rating);
	friendRecord.innerText = t("Friends // {record}", { record: recordLine(profile.record?.friend) });
	aiRecord.innerText = t("AI // {record}", { record: recordLine(profile.record?.ai) });
	drawChart(profile.rating_history || []);
	listRecentGames(profile.recent_games || [], levels);
	profileBoxes.hidden = false;
	if (profile.is_me) { return; } // NO CHALLENGE OR FRIEND BUTTON FOR YOURSELF
	challengeLink.href = `/?challenge=${encodeURIComponent(profile.username)}`;
	const watchHref = watchLink(profile.watch_game_id);
	if (watchHref) { watchButton.href = watchHref; }
	watchButton.hidden = !watchHref;
	profileActions.hidden = false;
	BLOCKED = profile.blocked === true;
	drawBlockButton();
	await drawFriendButton();
}

/**
 * @description Where Watch goes for a profile's watchable friend game
 * @param  {[string]} gameId [watch_game_id, null when they have none that can be watched]
 * @return {[string]} href ["/watch/<game id>", or null]
 */
export function watchLink(gameId) {
	return gameId ? `/watch/${encodeURIComponent(gameId)}` : null;
}

/**
 * @description No profile to show: the title says why, the buttons & boxes stay hidden
 * @param  {[string]} text [NOT_FOUND, or the no-answer line]
 */
function showMissing(text) {
	profileTitle.innerText = text;
	profileActions.hidden = true;
	profileBoxes.hidden = true;
}

/**
 * @description The rating under the name, with a ? while it's provisional (their first 10 rated games), as Home's showRating
 * @param  {[object]} rating [{ rating, provisional, rated_games }, left out = nothing shown]
 */
function showRating(rating) {
	if (!rating) { return; }
	profileRating.innerText = t("Rating // {rating}", { rating: `${rating.rating}${rating.provisional ? "?" : ""}` });
	profileRating.title = rating.provisional
		? t("Provisional until 10 rated games ({count} so far). Friend games change it, AI games don't", { count: rating.rated_games })
		: t("Friend games change it, AI games don't");
	profileRating.hidden = false;
}

/**
 * @description Shows the player's puzzle rating under the rating, with a ? while it's provisional, once they've tried a puzzle
 * @param  {[object]} rating [{ rating, provisional, attempts }, left out or no attempts = nothing shown]
 */
function showPuzzleRating(rating) {
	if (!rating?.attempts) { return; }
	profilePuzzleRating.textContent = t("Puzzle rating // {rating}", { rating: `${rating.rating}${rating.provisional ? "?" : ""}` });
	profilePuzzleRating.hidden = false;
}


/* ---------------------------------------------------------------- */
// Rating History
/* ---------------------------------------------------------------- */
/**
 * @description Draws the rating line with the label's text under it, or only the text when there are fewer than 2 points to draw
 * @param  {[array]} history [rating_history: [{ at, rating }], oldest first]
 */
function drawChart(history) {
	const points = chartPoints(history, CHART_WIDTH, CHART_HEIGHT);
	const label = chartLabel(history);
	ratingLine.setAttribute("points", points);
	ratingChart.setAttribute("aria-label", label);
	ratingChart.toggleAttribute("hidden", !points);
	chartText.innerText = label; // THE NUMBERS FOR EVERYONE, THE LINE ALONE SHOWS NONE
	chartText.hidden = false;
	if (points) { chartText.setAttribute("aria-hidden", "true"); } // WITH A CHART THE SVG'S LABEL ALREADY SAYS IT TO A SCREEN READER
	else { chartText.removeAttribute("aria-hidden"); }
}


/* ---------------------------------------------------------------- */
// Recent Games
/* ---------------------------------------------------------------- */
/**
 * @description Lists the profile's last 20 finished games, newest first, worded like Home's finished games: "Won" & "vs Bob // White // By Checkmate".
 * A game you played in links to its replay, a card game you played in to its final board; on the others a friend opponent's name links to their profile
 * @param  {[array]} games [recent_games: { game_id, mode, ai, ai_level, opponent_name, player_color, winner, reason, can_replay, can_open }]
 * @param  {[object]} levels [GET /levels, botLevels(): an AI game shows its bot's name]
 */
function listRecentGames(games, levels) {
	const rows = games.map(function (game) {
		const listElement = document.createElement("li");
		const linked = game.can_replay || game.can_open;
		const row = document.createElement(linked ? "a" : "div");
		const result = document.createElement("span");
		const info = document.createElement("span");
		result.className = "label";
		info.className = "spec gameInfo";
		result.innerText = resultWord(game);
		const tail = ` // ${game.player_color == "w" ? t("White") : t("Black")}${reasonText(game.reason)}`;
		const name = game.opponent_name;
		if (linked) {
			row.href = `/${game.can_replay ? "replay" : "play"}/${encodeURIComponent(game.game_id)}`;
		} else {
			row.className = "gameRow";
		}
		if (!linked && game.mode != "cards" && !game.ai && name && name != "Deleted player") {
			const nameLink = document.createElement("a");
			nameLink.href = `/u/${encodeURIComponent(name)}`;
			nameLink.innerText = name;
			info.append("vs ", nameLink, tail); // append() OF A STRING IS A TEXT NODE, NEVER HTML
		} else {
			info.innerText = `${opponentText(game, levels)}${tail}`;
		}
		row.append(result, info);
		listElement.append(row);
		return listElement;
	});
	recentList.replaceChildren(...rows);
	noRecent.hidden = games.length > 0;
	if (!games.length) { noRecent.innerText = t("No finished games yet."); }
}

/**
 * @description How a game's opponent reads, as Home's opponentText: "Chess Cards", the AI level's bot or the friend
 * @param  {[object]} game [one of recent_games]
 * @param  {[object]} levels [GET /levels, botLevels()]
 * @return {[string]} text ["Chess Cards", "vs Ada", "vs AI // Level 1300" when the levels didn't load, "vs Bob"]
 */
function opponentText(game, levels) {
	if (game.mode === "cards") { return "Chess Cards"; }
	const friend = game.opponent_name == "Deleted player" ? t("Deleted player") : game.opponent_name || t("Friend"); // THE SERVER'S NAME FOR A DELETED ACCOUNT, NO USERNAME HAS A SPACE
	return game.ai ? `vs ${botName(levels, game.ai_level) || t("AI // Level {level}", { level: game.ai_level })}` : `vs ${friend}`;
}

/**
 * @description A finished game's reason after its color, as Home's reasonText: the result screen's line, or the raw word when there is none (a forfeit)
 * @param  {[string]} reason [the stored reason or null]
 * @return {[string]} text [" // By Checkmate", " // Forfeit" or ""]
 */
function reasonText(reason) {
	if (reason == "abort") { return ""; } // THE RESULT WORD ALREADY SAYS ABORTED
	const text = reasonLine(reason) || t(reason || "", {}, "reason"); // NO LINE FOR A FORFEIT: ITS OWN WORD, IN THE PAGE'S LANGUAGE
	return text ? ` // ${text[0].toUpperCase()}${text.slice(1)}` : "";
}


/* ---------------------------------------------------------------- */
// Friend Button
/* ---------------------------------------------------------------- */
/**
 * @description What the friend button says & sends for a username. Names compare ignoring capitals
 * @param  {[object]} friends [GET /api/user/friends' body: { friends, sent, received }, each [{ username }], left out = none]
 * @param  {[string]} username [the profile's username]
 * @return {[object]} button [{ text, action }: action null = nothing to send]
 */
export function friendButton(friends, username) {
	const listed = (list) => (list || []).some((friend) => String(friend.username).toLowerCase() == String(username).toLowerCase());
	if (listed(friends?.friends)) { return { text: t("Remove friend"), action: "remove" }; }
	if (listed(friends?.sent)) { return { text: t("Request sent"), action: null }; }
	if (listed(friends?.received)) { return { text: t("Accept request"), action: "accept" }; }
	return { text: t("Add friend"), action: "request" };
}

/**
 * @description Draws the friend button from a fresh GET /api/user/friends
 */
async function drawFriendButton() {
	const friends = await getFriends(USER_URL);
	const button = friendButton(friends?.status == 200 ? friends : undefined, USERNAME);
	friendBtn.hidden = BLOCKED; // NO FRIEND BUTTON WHILE YOU BLOCK THEM
	confirmRemove = false;
	friendBtn.innerText = button.text;
	friendBtn.disabled = !button.action;
	FRIEND_ACTION = button.action;
}

/**
 * @description Sends the friend button's action (a request, accepting theirs, or a remove on the second press), then redraws it
 */
async function handleFriendButton() {
	if (!FRIEND_ACTION) { return; }
	if (FRIEND_ACTION == "remove" && !confirmRemove) { // ONLY THEY CAN PUT IT BACK, BY ACCEPTING A NEW REQUEST
		confirmRemove = true;
		profileNote.innerText = t("This removes {name} from your friends. Press again to remove them.", { name: USERNAME }); // role="status": IT'S READ OUT
		return friendBtn.innerText = t("Press again to remove");
	}
	friendBtn.disabled = true;
	const response = await friendAction(USER_URL, FRIEND_ACTION, USERNAME);
	const done = {
		accept: t("You and {name} are now friends.", { name: USERNAME }),
		remove: t("You and {name} are no longer friends.", { name: USERNAME }),
	}[FRIEND_ACTION] || t("Friend request sent to {name}.", { name: USERNAME });
	profileNote.innerText = response?.status == 200 ? done : tm(response?.message) || t("Couldn't reach the server. Try again."); // role="status": IT'S READ OUT
	await drawFriendButton();
	if (!friendBtn.hidden && !friendBtn.disabled) { friendBtn.focus(); } // A DISABLED OR HIDDEN BUTTON DROPS THE KEYBOARD'S PLACE
}


/* ---------------------------------------------------------------- */
// Block Button
/* ---------------------------------------------------------------- */
/**
 * @description What the block button says
 * @param  {[boolean]} blocked [the profile's blocked: you have blocked them]
 * @return {[string]} label ["Unblock" when blocked, else "Block"]
 */
export function blockLabel(blocked) {
	return blocked === true ? t("Unblock") : t("Block");
}

/**
 * @description Draws the block button & hides Challenge while you block them (the server refuses it anyway)
 */
function drawBlockButton() {
	blockBtn.innerText = blockLabel(BLOCKED);
	blockBtn.disabled = false;
	challengeLink.hidden = BLOCKED;
}

/**
 * @description Unblock sends at once. Block asks first (a second press within 5 seconds, like Delete my account), then sends & hides Challenge & the friend button
 */
async function handleBlockButton() {
	if (!BLOCKED && !confirmBlock) { // FIRST PRESS
		confirmBlock = true;
		blockBtn.innerText = t("Press again to block");
		profileNote.innerText = t("Block {name}? They won't be able to chat with you, invite you or open your challenge links.", { name: USERNAME });
		clearTimeout(confirmTimer);
		confirmTimer = setTimeout(function () {
			if (!confirmBlock) { return; }
			confirmBlock = false;
			blockBtn.innerText = blockLabel(BLOCKED);
			profileNote.innerText = "";
		}, 5000);
		return;
	}
	confirmBlock = false;
	clearTimeout(confirmTimer); // AN OLD TIMER WOULD CANCEL THE NEXT "Press again"
	const action = BLOCKED ? "unblock" : "block";
	blockBtn.disabled = true;
	const response = await friendAction(USER_URL, action, USERNAME);
	const done = response?.status == 200 || (action == "block" ? response?.status == 409 && /already/i.test(response.message || "") : response?.status == 404); // 409 ALREADY BLOCKED, 404 NOT BLOCKED (ANOTHER TAB GOT THERE FIRST): THE BUTTON FOLLOWS
	if (done) { BLOCKED = action == "block"; }
	profileNote.innerText = response?.status == 200 ? (BLOCKED ? t("{name} is blocked.", { name: USERNAME }) : t("{name} is unblocked.", { name: USERNAME })) : tm(response?.message) || t("Couldn't reach the server. Try again."); // role="status": IT'S READ OUT
	drawBlockButton();
	await drawFriendButton(); // BLOCKING ENDS THE FRIENDSHIP & ANY REQUEST
	blockBtn.focus();
}

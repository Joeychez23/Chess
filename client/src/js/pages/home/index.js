/*
 *  index.js  --  chess frontend
 *	Home Page (/, signed in)
 *	A ledger of lines: Continue (open games, invites), New game (the AI, online, a friend), Study, Experimental (Chess Cards),
 *	with a preview of the line in focus & panels (puzzles, friends, recent results, leaderboard). One line open at a time (ledger.js).
 *	A player has one AI game (a card game counts) & one friend game open at a time: starting another forfeits it (after a second
 *	press). Friend invites wait (PENDING) until the friend accepts them, a challenge link waits until someone opens it & joins, the
 *	socket redraws Home when one changes. Every game opens on its own page, /play/:gameId. The site links are in the menu (siteNav.js)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // Menu (3 lines, top right), colors & fonts
import "../../../css/home.css";
import "../../../css/ledger.css"; // Everything inside main.ledgerPage
require("../utils/reportErrors.js").startErrorReports(); // Before the other modules run, so their errors are reported too
const { syncTheme, applySiteTheme } = require("../../gameplay/themes/index.js");
applySiteTheme(); // The theme's colours before anything is drawn, after the error reports start, so the page doesn't flash Classic's
const { InternalAuth } = require("../../auth/index.js");
const { validate, newAiGame, getUserGameData, searchPlayers, acceptInvite, getFriends, request } = require("../../gameplay/validate/index.js");
const { t, tn, tm, startLanguage, syncLanguage } = require("../../i18n/index.js"); // The page in the player's language
const { newCardsGame } = require("../../gameplay/cards/api.js");
const { hasWebGL } = require("../../gameplay/three/load.js"); // Chess Cards is 3D only
const { reasonLine } = require("../utils/resultReasons.js"); // A finished game's reason as the result screen says it
const { preloadImages } = require("../../gameplay/images/index.js");
const { watchGames } = require("../../socket/index.js");
const { timeLeftText } = require("../utils/timeLeft.js"); // A time limit's time left on your games
const {
	startBoxNav, startDropdowns, startLogoutButtons, loadLevels, botLevels, botName, colorText,
	startLoading, goToPage, stopLoading, startGameLinks, showPageWhenDrawn,
} = require("../utils/index.js");
const {
	handleMultiSubmit, handleCreateChallenge, handleCopyChallenge, handleCancelInvite, loadInvites, resetInviteBtn, handleTimeChange,
} = require("./invites.js");
const { handleAddFriend, loadFriends, challengeFriend } = require("./friends.js");
const { startNotifyPrompt } = require("./notifyPrompt.js"); // "Notify me when it's my turn" (#122)
const { startOnline, showOnlineBox } = require("./online.js"); // Play online (#86)
const { renderSiteNav, navCounts, setNavCounts } = require("../utils/siteNav.js"); // The menu's links & the counts beside Games & Friends
const { startLedger, openLine, numberLines, hideEmptySections, selectedKey, restoreSelected } = require("./ledger.js");
const { gameLines, drawGameLines } = require("./continue.js");
const { showPreview } = require("./preview.js");
const { figureValues, showFigures, showPuzzlePanel, recentResults, showResults, loadTopThree } = require("./panels.js");

export const CHESS_URL = "/api/chess"; // Chess routes live on the Express server (server/routes/api/chessRoutes.js)
export const USER_URL = "/api/user"; // server/routes/api/userRoutes.js
const SEARCH_DELAY = 250; // ms after the last key before a player search, so a name typed quickly is one or two searches

const ledger = document.getElementById("ledger"); // The lines: Continue, New game, Study, Experimental
const continueSection = document.getElementById("games"); // Continue: open games & invites, hidden while it has none
const soloBox = document.getElementById("soloBox"); // Play the AI's line
const cardsBox = document.getElementById("cardsBox"); // Chess Cards' line
const soloMeta = document.getElementById("soloMeta"); // Play the AI's level & color, under its title
const optNewSoloBtn = document.getElementById("optNewSolo"); // Play the AI: Play AI, or New game while an AI game is open
const aiLevelSelect = document.getElementById("aiLevel"); // Above Play AI, filled from the server's levels
const aiColorSelect = document.getElementById("aiColor"); // Alternate, random, white or black, Restart keeps it
const aiFenInput = document.getElementById("aiFen"); // Start position (FEN), blank is the standard position, Restart keeps it
const soloNote = document.getElementById("soloNote"); // New game: "This forfeits your current game"
const optNewCardsBtn = document.getElementById("optNewCards"); // Chess Cards: Start, or New game while a card game is open
const cardsLevelSelect = document.getElementById("cardsLevel"); // Card Guy's level, the same levels as the AI's
const cardsColorSelect = document.getElementById("cardsColor"); // Alternate, random, white or black, Restart keeps it
const cardsNote = document.getElementById("cardsNote"); // The forfeit warning, or why it can't start (no 3D)
const friendBox = document.getElementById("friendBox"); // Play a friend
const muliplayerForm = document.getElementById("muliplayerForm"); // Play a friend: username & Invite
export const multiEmailInput = document.getElementById("enterMultiEmail");
const playerResults = document.getElementById("playerResults"); // Usernames starting with what was typed, pressing one fills the field
const playerSearchNote = document.getElementById("playerSearchNote"); // Nobody found, or why the search failed
export const multiEmailBtn = document.getElementById("enterMultiSubmit");
export const friendColorSelect = document.getElementById("friendColor"); // The inviter's color, the invite shows it & rematches keep it
export const friendTakebacksSelect = document.getElementById("friendTakebacks"); // The game's takeback setting, rematches keep it
export const friendSpectatorsSelect = document.getElementById("friendSpectators"); // Whether signed-in players may watch the game, rematches keep it
export const friendTimeSelect = document.getElementById("friendTime"); // The game's clock, it turns takebacks & time per move off
export const friendDaysSelect = document.getElementById("friendDays"); // The game's time per move, rematches keep it
export const friendFenInput = document.getElementById("friendFen"); // Start position (FEN) for the invite, blank is the standard position
export const createChallengeBtn = document.getElementById("createChallenge"); // A link anyone signed in can open to play you, same settings
export const multiNote = document.getElementById("multiNote"); // Why an invite didn't go through, Invite's forfeit warning
export const inviteList = document.getElementById("inviteList"); // "Bob invited you", Accept & Decline
export const sentInvite = document.getElementById("sentInvite"); // "Invite sent to Bob // Waiting" & Cancel invite
export const sentInviteText = document.getElementById("sentInviteText");
export const cancelInviteBtn = document.getElementById("cancelInvite");
export const challengeLinkField = document.getElementById("challengeLinkField"); // A sent challenge link: the link & Copy link
export const challengeLinkInput = document.getElementById("challengeLink");
const copyChallengeBtn = document.getElementById("copyChallenge");
export const inviteNote = document.getElementById("inviteNote"); // Accept's forfeit warning, why an accept didn't go through
const gameList = document.getElementById("gameList"); // Continue: a line per open game
const finishedList = document.getElementById("finishedList"); // The last 20 finished games, hidden until #resultsAll
const resultsAll = document.getElementById("resultsAll");
const reviewBox = document.getElementById("reviewBox"); // Study: Review your last game, hidden while none can be reviewed
export const friendRequests = document.getElementById("friendRequests"); // "Bob wants to be friends", Accept & Decline
export const sentRequests = document.getElementById("sentRequests"); // "Request sent to Bob // Waiting" & Cancel
export const friendList = document.getElementById("friendList"); // Each friend, online or not, with Challenge & Remove
const addFriendForm = document.getElementById("addFriendForm");
export const addFriendInput = document.getElementById("addFriendName");
export const addFriendBtn = document.getElementById("addFriendBtn");
export const friendNote = document.getElementById("friendNote"); // Why a friend action didn't go through, Remove's warning

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // Starts checking the session now instead of after the page loads

export let PLAYER_ID;
let USERNAME = null; // The player's username, the rating figure & top three use it
let FULLS = {}; // The open games in full (game_id -> GET /game/:id), for whose turn & the preview's board
let OPEN_GAMES = {}; // The open games' summaries (game_id -> open_game_list entry), for the preview's opening
let CURRENT_GAME_ID = null; // The player's open AI game (one at a time)
let confirmNewGame = false; // New game needs a second press while an AI game is open, it forfeits that one
let confirmNewCards = false; // The same for Chess Cards' Start (a card game is the player's one open AI game too)
export let FRIEND_GAME_ID = null; // The player's open friend game (one at a time)
export let FRIEND_NAME = "Friend"; // Its opponent, for the forfeit warnings
export let confirmAccept = null; // The invite whose Accept was pressed once while a friend game is open (same warning)
let searchTimer = null; // The player search waiting for SEARCH_DELAY
let searchTurn = 0; // A newer key press makes an older search's answer stale
let homeDrawing = Promise.resolve(); // One redraw at a time (refreshHome)
let SETTINGS = null; // The player's default start settings (the Settings page), the dropdowns start on them

renderSiteNav({ signedIn: true, username: null, current: "home" }); // The menu first: startLanguage fills its language button. startHome names the profile item
startLanguage(); // Before any text is set: the static HTML is translated once & the menu gets its language button
startBoxNav();
startLedger({ root: ledger, onPreview });
startDropdowns(); // Enter opens a dropdown, a script can't open a native <select> in Safari
startLogoutButtons(auth); // Logout in the menu is a POST
preloadImages(); // The game's images, as soon as the page opens, so the game opens from the browser cache
startGameLinks(); // Continue's Resume links say Loading too
optNewSoloBtn.addEventListener("click", handleNewSoloGame);
optNewCardsBtn.addEventListener("click", handleNewCardsGame);
// A card game is 3D only
if (cardsBlocked()) { optNewCardsBtn.disabled = true; cardsNote.innerText = t("Chess Cards needs 3D, which this device can't show."); }
muliplayerForm.addEventListener("submit", handleMultiSubmit); // The Invite button & Enter in the username field
multiEmailInput.addEventListener("input", handlePlayerSearch);
createChallengeBtn.addEventListener("click", handleCreateChallenge);
friendTimeSelect.addEventListener("change", handleTimeChange); // A clock turns Takebacks & Time per move off
handleTimeChange(); // A FORM THE BROWSER RESTORED WITH A CLOCK PICKED FIRES NO change
copyChallengeBtn.addEventListener("click", handleCopyChallenge);
cancelInviteBtn.addEventListener("click", handleCancelInvite);
addFriendForm.addEventListener("submit", handleAddFriend);
aiLevelSelect.addEventListener("change", showSoloMeta);
aiColorSelect.addEventListener("change", showSoloMeta);
resultsAll.addEventListener("click", function () {
	finishedList.hidden = !finishedList.hidden;
	resultsAll.setAttribute("aria-expanded", String(!finishedList.hidden));
});
// ledger.js closes lines (a tap outside, Escape, another line) & only puts back confirm.js buttons: Start & Play ask with their own flags
const closeWatch = new MutationObserver(disarmNewGames);
[soloBox, cardsBox].forEach((line) => closeWatch.observe(line, { attributeFilter: ["class"] }));

startHome();

/* ---------------------------------------------------------------- */
// Start Home
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then fills the AI levels, the boxes & the open games. The socket keeps Play a friend & Invites
 * up to date. From a game (its Home button) the game stays on screen until all of it is drawn, then fades into it (showPageWhenDrawn)
 */
async function startHome() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login(); } // The server only sends Home to signed in players, this catches a session that ended since
	PLAYER_ID = sessionUser.userId.split("auth0|")[1];
	USERNAME = sessionUser.username || null; // The server sends a player without a username to /settings first
	if (USERNAME) { // Until then the menu's profile item goes to /settings, where a username is picked
		const profile = document.getElementById("menuProfile");
		profile.href = `/u/${encodeURIComponent(USERNAME)}`;
		profile.textContent = USERNAME;
	}
	// One GET /levels for both, Card Guy's by Elo only
	const levelsLoaded = Promise.all([loadLevels(CHESS_URL, aiLevelSelect), loadLevels(CHESS_URL, cardsLevelSelect, false)]);
	const homeDrawn = refreshHome(true);
	const settingsUsed = useSettings(levelsLoaded, homeDrawn);
	loadTopThree(USER_URL, USERNAME); // Not awaited, once: a failure only hides its panel
	watchGames(refreshHome); // Invites & friend games change without a reload
	startOnline(); // Seeks on the socket watchGames just opened
	startNotifyPrompt(document.getElementById("notifyPrompt")).catch(() => {}); // Not awaited: Home never waits on it, and without it Home is as before
	const challenged = challengeName(window.location.search); // A profile's Challenge button: /?challenge=<username>
	if (challenged) { homeDrawn.then(() => { openLine(friendBox); challengeFriend(challenged); }); }
	showPageWhenDrawn([levelsLoaded, homeDrawn, settingsUsed]);
}

/**
 * @description The username a profile's Challenge button asked Home to invite (/?challenge=<username>)
 * @param  {[string]} search [window.location.search]
 * @return {[string]} username [null when there's none, or it couldn't be a username]
 */
function challengeName(search) {
	const username = new URLSearchParams(search).get("challenge");
	return username && validateUsername(username) ? username : null;
}

/**
 * @description Starts the level & color dropdowns on the player's Default start settings, once the levels & the game lists
 * (which carry them) are in
 * @param  {[object]} levelsLoaded [loadLevels() promise]
 * @param  {[object]} homeDrawn [the first refreshHome() promise, it sets SETTINGS]
 */
async function useSettings(levelsLoaded, homeDrawn) {
	await Promise.allSettled([levelsLoaded, homeDrawn]);
	if (!SETTINGS) { return showSoloMeta(); } // No row yet: the dropdowns keep their defaults
	aiLevelSelect.value = `${SETTINGS.ai_level}`;
	aiColorSelect.value = SETTINGS.ai_color;
	cardsLevelSelect.value = `${SETTINGS.ai_level}`; // Card Guy starts on the AI's defaults, it has none of its own
	cardsColorSelect.value = SETTINGS.ai_color;
	friendColorSelect.value = SETTINGS.friend_color;
	showSoloMeta(); // Setting a value fires no change
}

/**
 * @description Play the AI's level & color under its title ("Ada · Alternate colors"), from the selects as they read
 */
function showSoloMeta() {
	const picked = (select) => select.options[select.selectedIndex]?.text || "";
	soloMeta.innerText = [picked(aiLevelSelect), picked(aiColorSelect)].filter(Boolean).join(" · ");
}

/**
 * @description Redraws Home from the server, one redraw at a time (the socket can send a few in a row)
 * @param  {[boolean]} firstLoad [true also reads the default start settings & fills the preview]
 */
export function refreshHome(firstLoad) {
	homeDrawing = homeDrawing.then(() => drawHome(firstLoad)).catch((err) => console.log(err));
	return homeDrawing;
}

/**
 * @description Loads the player's games & friends from the server & draws Home with them: the Continue lines, the invites, the friends,
 * recent results, the figures, the puzzles panel & the menu counts. The open line (& what's typed in it) stays open. Only call it through refreshHome()
 * @param  {[boolean]} firstLoad [true also reads the default start settings & fills the preview]
 */
async function drawHome(firstLoad) {
	const [gameData, friendData, levels] = await Promise.all([ // levels: the AI games show their bot's name
		getUserGameData(CHESS_URL, PLAYER_ID),
		getFriends(USER_URL),
		botLevels(CHESS_URL),
	]);
	if (firstLoad) { SETTINGS = gameData?.settings || null; } // Only on load, a redraw doesn't undo a pick
	if (firstLoad && gameData?.settings) { syncLanguage(gameData.settings.language, saveLanguage); syncTheme(gameData.settings.theme, saveTheme); } // The account's language (emails & push) & theme agree with this device's
	const releaseHeight = holdPageHeight(); // The page doesn't get shorter while it's redrawn, so the scroll stays put
	try {
		// Both open games in full: whose turn & the move for Continue, the board for the preview
		const [friendGame, aiGame] = await Promise.all([openGame(gameData?.friend_game_id), openGame(gameData?.ai_game_id)]);
		const openGames = gameData?.open_game_list || []; // New users have no games yet
		const closed = gameData?.closed_game_list || [];
		const closedById = Object.fromEntries(closed.map((game) => [game.game_id, game]));
		FULLS = {};
		if (friendGame) { FULLS[gameData.friend_game_id] = friendGame; }
		if (aiGame) { FULLS[gameData.ai_game_id] = aiGame; }
		OPEN_GAMES = Object.fromEntries(openGames.map((game) => [game.game_id, game]));
		const openKey = selectedKey(); // The open line, opened again once the lines are redrawn (from here on nothing waits)
		const focused = gameList.contains(document.activeElement) ? document.activeElement : null; // A Continue line's control, focused again once redrawn
		const focusedId = focused?.closest(".ln")?.dataset.gameId;
		const focusedPart = focused?.closest("a") ? "a" : focused?.closest(".lnHead") ? ".lnHead" : null;
		showAiGame(gameData?.ai_game_id, aiGame);
		drawGameLines(gameList, gameLines(openGames, FULLS, { opponentText: (game) => opponentText(game, levels), timeLeftText }));
		loadInvites(gameData);
		loadFriends(friendData);
		showResults(recentResults(closed), {
			titleFor: (row) => `${opponentText(closedById[row.gameId], levels)}${reasonText(closedById[row.gameId].reason)}`,
			opponentFor: (row) => opponentText(closedById[row.gameId], levels),
			onRematch,
		});
		listFinishedGames(gameData, levels);
		resultsAll.hidden = closed.length <= 3; // Recent results already shows three
		showOnlineBox(friendGame);
		loadFriendBox(gameData, friendGame);
		showFigures(figureValues({ gameData, friendData, fulls: FULLS }), { profileHref: USERNAME ? `/u/${encodeURIComponent(USERNAME)}` : null });
		showPuzzlePanel(gameData?.puzzle_rating);
		setNavCounts(navCounts(gameData, friendData));
		showReviewLine(closed, levels);
		hideEmptySections(document.body);
		numberLines(ledger);
		restoreSelected(openKey);
		if (firstLoad && continueSection.hidden) { openLine(soloBox); } // A new account starts at Play the AI; a redraw never opens it again
		previewOpenLine(); // A redraw changes the boards & Resume links the preview may show
		const refocus = focusedId && [...gameList.querySelectorAll(".ln")].find((line) => line.dataset.gameId === focusedId);
		if (refocus) { ((focusedPart && refocus.querySelector(focusedPart)) || refocus).focus(); } // A keyboard player keeps their place
	} finally { releaseHeight(); }
}

/**
 * @description Saves the account's language, the one its emails & push are written in (syncLanguage calls it)
 * @param  {[string]} code ["en" | "es"]
 * @return {[object]} response [a promise of PUT /api/user/settings/language's answer]
 */
function saveLanguage(code) {
	return request(`${USER_URL}/settings/language`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: code }) });
}

/**
 * @description Saves the account's theme, so a new device opens in it (syncTheme calls it)
 * @param  {[string]} id [a theme id listed in THEMES]
 * @return {[object]} response [a promise of PUT /api/user/settings/theme's answer]
 */
function saveTheme(id) {
	return request(`${USER_URL}/settings/theme`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: id }) });
}

/**
 * @description Keeps the page at least as tall as it is now until the returned function is called. A redraw swaps boxes & lists
 * part by part (some wait on the server or a board picture), & a page that got shorter for a moment moved the scroll
 * @return {[function]} release [puts the page's height back to its CSS (body min-height 100dvh)]
 */
function holdPageHeight() {
	const body = document.body;
	body.style.minHeight = `${body.offsetHeight}px`;
	return function () { body.style.removeProperty("min-height"); };
}

/**
 * @description GET a game, only if it's still going
 * @param  {[string]} gameId [ai_game_id or friend_game_id from the server]
 * @return {[object]} game [GET /api/chess/game/:gameId response, null when there's no id or it ended since]
 */
async function openGame(gameId) {
	if (!gameId) { return null; }
	const game = await validate(CHESS_URL, gameId, PLAYER_ID, false, false, false);
	if (game?.status != 200 || game.state != "OPEN") { return null; }
	return game;
}


/* ---------------------------------------------------------------- */
// Your Games
/* ---------------------------------------------------------------- */
/**
 * @description Shows a line in the preview: a game line its board, whose turn & opening with Resume, any other line the start
 * position, its title & its main link (ledger.js calls it on hover, focus & open)
 * @param  {[object]} line [a .ln element]
 */
function onPreview(line) {
	const title = line.querySelector(".lnTitle")?.innerText || ""; // A game line's title is opponentText's
	const link = line.querySelector(".lnAct a[href]");
	const caption = line.dataset.line == "puzzles" ? document.getElementById("pzRating").innerText : line.querySelector(".lnMeta")?.innerText || "";
	if (line.dataset.line != "game") { // Only a link is repeated: Start, Play & Invite are buttons
		return showPreview({ title, caption, action: link ? { text: link.innerText, href: link.getAttribute("href") } : undefined });
	}
	const opening = OPEN_GAMES[line.dataset.gameId]?.opening;
	return showPreview({
		title,
		caption,
		game: FULLS[line.dataset.gameId],
		opening: opening ? [opening.eco, opening.name].filter(Boolean).join(" ") : "",
		action: { text: t("Resume"), href: link?.getAttribute("href") },
	});
}

/**
 * @description Shows in the preview the line the pointer rests on, else the focused one, else the open one, else the first shown: a redraw
 * never moves the preview away from where the player is looking
 */
function previewOpenLine() {
	const lines = [...ledger.querySelectorAll(".ln")];
	const focused = document.activeElement?.closest?.(".ln");
	const line = lines.find((ln) => ln.matches?.(":hover")) || lines.find((ln) => ln === focused) || lines.find((ln) => ln.classList.contains("on")) || lines.find((ln) => !ln.closest("[hidden]"));
	if (line) { onPreview(line); }
}

/**
 * @description Rematch on a recent result: opens Play a friend with their name in the invite form
 * @param  {[string]} name [the opponent's username]
 */
function onRematch(name) {
	openLine(friendBox);
	challengeFriend(name);
}

/**
 * @description Study's Review your last game: the newest finished game that has a review (not a card game, not aborted), hidden with none
 * @param  {[array]} closed [closed_game_list, newest first]
 * @param  {[object]} levels [botLevels()]
 */
function showReviewLine(closed, levels) {
	const game = closed.find((each) => each.mode !== "cards" && each.reason != "abort");
	reviewBox.hidden = !game;
	if (!game) { return; }
	document.getElementById("reviewLast").href = `/replay/${encodeURIComponent(game.game_id)}?review=1`;
	reviewBox.querySelector(".lnMeta").innerText = opponentText(game, levels);
}

/**
 * @description How a game's opponent reads in Your games & Finished games: "Chess Cards" (always vs Card Guy), the AI level's bot
 * or the friend
 * @param  {[object]} game [one of GET /api/chess/user/:userId's game lists]
 * @param  {[object]} levels [GET /levels, botLevels()]
 * @return {[string]} text ["Chess Cards", "vs Ada", "vs AI // Level 1300" when the levels didn't load, "vs Bob"]
 */
function opponentText(game, levels) {
	if (game.mode === "cards") { return "Chess Cards"; }
	if (game.ai) { return botName(levels, game.ai_level) ? t("vs {name}", { name: botName(levels, game.ai_level) }) : t("vs AI // Level {level}", { level: game.ai_level }); }
	return t("vs {name}", { name: game.opponent_name || t("Friend") });
}


/* ---------------------------------------------------------------- */
// Finished Games
/* ---------------------------------------------------------------- */
/**
 * @description Lists the player's last 20 finished games, newest first, each one is a link to its replay (/replay/:gameId),
 * which opens on its final board: "Won" & "vs Ada // You play white (random) // Checkmate"
 * @param  {[object]} gameData [GET /api/chess/user/:userId response]
 * @param  {[object]} levels [GET /levels, botLevels(): an AI game shows its bot's name]
 */
function listFinishedGames(gameData, levels) {
	const games = gameData?.closed_game_list || []; // New users have no games yet
	const rows = games.map(function (game) {
		const listElement = document.createElement("li");
		const gameLink = document.createElement("a");
		const opponent = opponentText(game, levels);
		const reason = reasonText(game.reason);
		// Step through it. A card game opens on its final board, the replay doesn't know the cards
		gameLink.href = game.mode === "cards" ? `/play/${encodeURIComponent(game.game_id)}` : `/replay/${encodeURIComponent(game.game_id)}`;
		gameLink.innerHTML = `<span class="label"></span><span class="spec gameInfo"></span>`;
		gameLink.querySelector(".label").innerText = game.reason == "abort" ? t("Aborted") : game.winner == "draw" ? t("Draw", {}, "result") : game.winner == game.player_color ? t("Won") : t("Lost");
		const settings = colorText(game.player_color, game.start_params);
		gameLink.querySelector(".gameInfo").innerText = `${opponent} // ${settings}${reason}`; // innerText: a name is never HTML
		listElement.append(gameLink);
		if (game.mode !== "cards" && game.reason != "abort") { // THE GAME'S REVIEW, ON ITS REPLAY (#91)
			const reviewLink = document.createElement("a");
			reviewLink.className = "reviewLink";
			reviewLink.href = `${gameLink.href}?review=1`;
			reviewLink.innerText = t("Review");
			reviewLink.setAttribute("aria-label", t("Review the game against {opponent}", { opponent }));
			listElement.append(reviewLink);
		}
		return listElement;
	});
	finishedList.replaceChildren(...rows); // Built first, then swapped in one step
}

/**
 * @description A finished game's reason after its color: the result screen's line ("by taking the King" -> " // By taking the King"),
 * or the raw word when there is no line (a forfeit)
 * @param  {[string]} reason [the stored reason or null]
 * @return {[string]} text [" // ..." or ""]
 */
function reasonText(reason) {
	if (reason == "abort") { return ""; } // THE LABEL ALREADY SAYS ABORTED
	const text = reasonLine(reason) || (reason && t(reason, {}, "reason")); // A raw word too ("forfeit|reason" in home.json)
	return text ? ` // ${text[0].toUpperCase()}${text.slice(1)}` : "";
}


/* ---------------------------------------------------------------- */
// Current Game
/* ---------------------------------------------------------------- */
/**
 * @description The player's open AI game: Start (Play the AI) or Play (Chess Cards, a card game is the player's one open AI game too)
 * becomes New game, & starting either kind forfeits it, both buttons ask first. The game itself is a Continue line
 * @param  {[string]} gameId [ai_game_id]
 * @param  {[object]} game [openGame(gameId), null when there's none]
 */
function showAiGame(gameId, game) {
	if (!game || gameId == CURRENT_GAME_ID) { return; } // Ended since, or no change: a redraw keeps a pressed-once button as it is
	CURRENT_GAME_ID = gameId;
	const button = game.mode === "cards" ? optNewCardsBtn : optNewSoloBtn;
	button.innerText = t("New game");
	button.classList.replace("btnCream", "btnLine");
}


/* ---------------------------------------------------------------- */
// Play AI
/* ---------------------------------------------------------------- */
/**
 * @description New game vs the AI at the picked level & color (Random lets the server pick), then opens it. Restart keeps both.
 * While an AI game is open the first press says it'll be forfeited, the second starts the new game (the server forfeits the open one)
 */
async function handleNewSoloGame(e) {
	e.preventDefault();
	e.stopPropagation();
	if (CURRENT_GAME_ID && !confirmNewGame) { // First press
		confirmNewGame = true;
		optNewSoloBtn.innerText = t("Forfeit & start");
		return soloNote.innerText = t("This forfeits your current game. Press again to start a new one.");
	}
	startLoading(optNewSoloBtn); // "Loading" & the fill, one game per press
	soloNote.innerText = "";
	// The server makes the id
	const response = await newAiGame(CHESS_URL, undefined, aiColorSelect.value, aiLevelSelect.value, confirmNewGame, aiFenInput.value);
	// The FEN can't be played, or too many new games: nothing was forfeited
	if (response?.status == 400 || response?.status == 429) {
		stopLoading();
		return soloNote.innerText = tm(response.message);
	}
	// The forfeit failed: nothing was created (as in handleNewCardsGame)
	if (response?.status == 503) { stopLoading(); return soloNote.innerText = confirmNewGame ? t("Your other game couldn't be closed. Try again.") : t("A new game couldn't be started. Try again."); }
	if (response?.status == 409 && response.game_id) { // An AI game opened since (another tab): show it instead
		stopLoading();
		soloNote.innerText = t("You already have an AI game open");
		return refreshHome(); // Its Continue line & New game
	}
	if (response?.status != 200) {
		stopLoading();
		return console.log(response);
	}
	goToPage(`/play/${response.game_id}`); // Once the images are in
}


/* ---------------------------------------------------------------- */
// Chess Cards
/* ---------------------------------------------------------------- */
/**
 * @description New Chess Cards game vs Card Guy at the picked level & color, then opens it (Restart keeps both). The same flow
 * as Play AI: while an AI or card game is open the first press says it'll be forfeited, the second starts the new game, & one
 * opened since (another tab) is shown instead. Off where 3D isn't available (cardsBlocked). A 503 (the open game couldn't be
 * forfeited) creates nothing & says so
 */
async function handleNewCardsGame(e) {
	e.preventDefault();
	e.stopPropagation();
	if (CURRENT_GAME_ID && !confirmNewCards) { // First press
		confirmNewCards = true;
		optNewCardsBtn.innerText = t("Forfeit & start");
		return cardsNote.innerText = t("This forfeits your current game. Press again to start a new one.");
	}
	startLoading(optNewCardsBtn); // "Loading" & the fill, one game per press
	cardsNote.innerText = "";
	// The server makes the id & picks the sides
	const response = await newCardsGame(CHESS_URL, cardsColorSelect.value, cardsLevelSelect.value, confirmNewCards);
	if (response?.status === 400 || response?.status === 429) { // Too many new games: nothing was forfeited
		stopLoading();
		return cardsNote.innerText = tm(response.message);
	}
	// The forfeit failed: nothing was created, press again. With no replace asked it's the server's own 503 (the data service is down)
	if (response?.status === 503) {
		stopLoading();
		return cardsNote.innerText = confirmNewCards
			? t("Your other game couldn't be closed. Try again.")
			: t("A new game couldn't be started. Try again.");
	}
	if (response?.status === 409 && response.game_id) { // An AI or card game opened since (another tab): show it instead
		stopLoading();
		cardsNote.innerText = t("You already have an AI or Chess Cards game open");
		return refreshHome(); // Its Continue line & New game
	}
	if (response?.status !== 200) {
		stopLoading();
		return console.log(response);
	}
	goToPage(`/play/${response.game_id}`); // Once the images are in, the play page opens it by its mode
}

/**
 * @description A closed AI or cards line puts back its pressed-once Start or Play (as confirm.js buttons are), not while it's loading
 */
function disarmNewGames() {
	if (confirmNewGame && !soloBox.classList.contains("on") && !optNewSoloBtn.disabled) {
		confirmNewGame = false;
		optNewSoloBtn.innerText = optNewSoloBtn.classList.contains("btnLine") ? t("New game") : t("Start"); // btnLine: showAiGame relabelled it for an open AI game
		soloNote.innerText = "";
	}
	if (confirmNewCards && !cardsBox.classList.contains("on") && !optNewCardsBtn.disabled) {
		confirmNewCards = false;
		optNewCardsBtn.innerText = optNewCardsBtn.classList.contains("btnLine") ? t("New game") : t("Play");
		cardsNote.innerText = "";
	}
}

/**
 * @description Chess Cards is 3D only: off with no WebGL, & on a touch-first device, where the play page has no 3D (the renderer's
 * can3D() uses the same media query; the renderer stays out of Home's bundle)
 * @return {[boolean]} blocked
 */
function cardsBlocked() {
	return !hasWebGL() || window.matchMedia("(pointer: coarse)").matches;
}


/* ---------------------------------------------------------------- */
// Play a Friend
/* ---------------------------------------------------------------- */
/**
 * @description Play a friend with the open friend game (a Continue line): while one is open Invite turns into a line button, it forfeits that game
 * @param  {[object]} gameData [GET /api/chess/user/:userId response]
 * @param  {[object]} friendGame [the open friend game or null]
 */
function loadFriendBox(gameData, friendGame) {
	const friendGameId = friendGame ? gameData.friend_game_id : null;
	if (friendGameId != FRIEND_GAME_ID) { // The game a warning was about is gone
		resetInviteBtn();
		if (confirmAccept) {
			confirmAccept = null;
			inviteNote.innerText = "";
		}
	}
	FRIEND_GAME_ID = friendGameId;
	FRIEND_NAME = friendGame?.opponent_name || t("Friend");
	multiEmailBtn.classList.replace(FRIEND_GAME_ID ? "btnCream" : "btnLine", FRIEND_GAME_ID ? "btnLine" : "btnCream");
}

/**
 * @description Searches for players as a username is typed, once the keys stop for SEARCH_DELAY
 */
function handlePlayerSearch() {
	clearPlayerSearch();
	const prefix = multiEmailInput.value.trim();
	if (!/^[A-Za-z0-9_-]{2,20}$/.test(prefix)) { return; } // server/utils/username.js readSearchPrefix
	const turn = searchTurn;
	searchTimer = setTimeout(() => showPlayers(prefix, turn), SEARCH_DELAY);
}

/**
 * @description Asks for the usernames & lists them under the field, unless another key was pressed since
 * @param  {[string]} prefix [what was typed]
 * @param  {[number]} turn [searchTurn when it was typed]
 */
async function showPlayers(prefix, turn) {
	const response = await searchPlayers(USER_URL, prefix);
	if (turn != searchTurn) { return; }
	if (response?.status == 429) { return playerSearchNote.innerText = tm(response.message); }
	if (response?.status != 200) { return playerSearchNote.innerText = t("Couldn't search for players. Try again"); }
	if (!response.usernames.length) { return playerSearchNote.innerText = t("No players found"); }
	playerResults.replaceChildren(...response.usernames.map(playerResult));
	playerResults.hidden = false;
	playerSearchNote.innerText = tn("{count} player found", "{count} players found", response.usernames.length);
}

/**
 * @description One found player: pressing it fills the field, ready for Invite
 * @param  {[string]} username [as they wrote it]
 * @return {[element]} item [the list item]
 */
function playerResult(username) {
	const item = document.createElement("li");
	const button = document.createElement("button");
	button.type = "button";
	button.className = "btn btnLine";
	button.textContent = username;
	button.addEventListener("click", () => pickPlayer(username));
	item.append(button);
	return item;
}

/**
 * @description A found player was pressed: their username goes in the field & the list closes
 * @param  {[string]} username [as they wrote it]
 */
function pickPlayer(username) {
	multiEmailInput.value = username;
	clearPlayerSearch();
	multiEmailInput.focus();
}

/**
 * @description Clears the found players & cancels a search still waiting or on its way
 */
export function clearPlayerSearch() {
	clearTimeout(searchTimer);
	searchTurn++;
	playerResults.replaceChildren();
	playerResults.hidden = true;
	playerSearchNote.innerText = "";
}

/**
 * @description Checks what was typed could be a username (server/utils/username.js has the full rules) before the invite is sent
 * @param  {[string]} username [what was typed]
 * @return {[boolean]} valid
 */
export function validateUsername(username) {
	return /^[A-Za-z0-9_-]{3,20}$/.test(username);
}

/**
 * @description Starts an invited game & opens it. While a friend game is open the first press says it'll be forfeited
 */
export async function handleAccept(e, gameId, acceptBtn) {
	e.preventDefault();
	e.stopPropagation();
	if (FRIEND_GAME_ID && confirmAccept != gameId) { // First press
		inviteList.querySelectorAll(".btnCream").forEach((button) => button.innerText = t("Accept")); // One warning at a time
		confirmAccept = gameId;
		acceptBtn.innerText = t("Forfeit & accept");
		return inviteNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to accept.", { name: FRIEND_NAME });
	}
	startLoading(acceptBtn); // "Loading" & the fill, one game per press
	inviteNote.innerText = "";
	const response = await acceptInvite(CHESS_URL, gameId, confirmAccept == gameId);
	if (response?.status == 200) { return goToPage(`/play/${encodeURIComponent(gameId)}`); } // Once the images are in
	stopLoading();
	await refreshHome(); // The invite or the open game changed since
	if (response?.status == 409 && response.game_id) { inviteNote.innerText = t("You already have a friend game open"); }
	else if (response?.message == "They're in another game now") { // The server's English, as it came
		inviteNote.innerText = t("They're in another game now, so the invite was removed");
	}
	else if (response?.message == "Invite not found") { inviteNote.innerText = t("That invite was cancelled"); }
	else { inviteNote.innerText = t("Couldn't accept. Try again"); }
}

/*
 *  index.js  --  chess frontend
 *	Home Page (/, signed in)
 *	The boxes: Play the AI (at a level & color), Play online, Puzzles, the player's open games & their finished games, and a line
 *	("3 waiting on you") to /friends while game invites or friend requests wait. Friends, invites & Play a friend are on /friends;
 *	an old /?challenge=<username> link goes there. Chess Cards is on /experimental.
 *	A player has one AI game (a card game counts) open at a time: Play the AI shows its board & Continue current game, & starting
 *	another forfeits it (after a second press). Play online still warns about the open friend game. The socket redraws Home when
 *	games, invites or friends change. Every game opens on its own page, /play/:gameId. Logout is in the menu (3 lines, top right)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // Menu (3 lines, top right), colors & fonts
import "../../../css/home.css";
import "../../../css/homeLayout.css"; // The redesign's grid, rail & boxes, after home.css so it wins
import "../../../css/openGames.css"; // Open games' boards & its empty state, after homeLayout.css; Home only (guest shares homeLayout.css)
if (new URLSearchParams(location.search).has("challenge")) { location.replace(`/friends${location.search}`); } // A PROFILE'S OLD CHALLENGE LINK (/?challenge=<username>): PLAY A FRIEND IS ON /friends NOW
require("../utils/reportErrors.js").startErrorReports(); // Before the other modules run, so their errors are reported too
const { syncTheme, applySiteTheme } = require("../../gameplay/themes/index.js");
applySiteTheme(); // The theme's colours before anything is drawn, after the error reports start, so the page doesn't flash Classic's
const { startSession, playerIdOf } = require("../utils/sitePage.js"); // The session check & the player's id
const { fillSiteBar } = require("../utils/siteBarSession.js"); // The bar's Profile link, once the session is known
const { newAiGame, getUserGameData, getFriends, startGauntlet, saveLanguage, saveTheme } = require("../../gameplay/validate/index.js");
const { t, tm, startLanguage, syncLanguage } = require("../../i18n/index.js"); // The page in the player's language
const { reviewable } = require("../../gameplay/review/reviewable.js"); // WHICH FINISHED GAMES GET A REVIEW LINK
const { resultWord, reasonTail } = require("../utils/gameText.js"); // A finished game's result & reason, as the profile words them
const { ratingText } = require("../utils/ratingText.js"); // 1520, or 1520? while provisional
const { preloadImages } = require("../../gameplay/images/index.js");
const { THEMES, puzzlesHref } = require("../../gameplay/puzzle/themes.js"); // The Puzzles box: its theme list & Unlimited's page
const { readRangeParam } = require("../../gameplay/puzzle/gauntlet.js"); // Difficulty's "1400-1600" back to its min
const { fillRangeSelect, fillLengthSelect } = require("../../gameplay/puzzle/card.js"); // Difficulty & Length's options
const { watchGames } = require("../../socket/index.js");
const { timeLeftText } = require("../utils/timeLeft.js"); // A time limit's time left on your games
const {
	startBoxNav, startDropdowns, startLogoutButtons, showCurrentGame, showNewGame, loadLevels, botLevels, botName, colorText,
	startLoading, goToPage, stopLoading, startGameLinks, showPageWhenDrawn, holdPageHeight, fetchOpenGame, markOpenGame,
} = require("../utils/index.js");
const { waitingCounts, renderWaiting } = require("./waiting.js"); // "3 waiting on you", the link to /friends
const { startNotifyPrompt } = require("./notifyPrompt.js"); // "Notify me when it's my turn" (#122)
const { startOnline, showOnlineBox, searchLinkedClock } = require("./online.js"); // Play online (#86)
const { renderOpenGames } = require("./openGames.js"); // Open games: each game's board, who & whose move
const { drawBoardPicture } = require("../utils/boardPicture.js"); // The board picture Play the AI draws, for each open game

const CHESS_URL = "/api/chess"; // Chess routes live on the Express server (server/routes/api/chessRoutes.js)
const USER_URL = "/api/user"; // server/routes/api/userRoutes.js
const RECENT_SHOWN = 5; // Recent games shown before "All recent games"

const signedInAs = document.getElementById("signedInAs"); // "Signed in as email"
const welcome = document.getElementById("welcome"); // "Welcome back, username"
const playerRating = document.getElementById("playerRating"); // "Rating 1520?", friend games change it
const soloBox = document.getElementById("soloBox"); // Play the AI
const optNewSoloBtn = document.getElementById("optNewSolo"); // Play the AI: Play AI, or New game while an AI game is open
const aiLevelSelect = document.getElementById("aiLevel"); // Above Play AI, filled from the server's levels
const aiColorSelect = document.getElementById("aiColor"); // Alternate, random, white or black, Restart keeps it
const aiFenInput = document.getElementById("aiFen"); // Start position (FEN), blank is the standard position, Restart keeps it
const soloNote = document.getElementById("soloNote"); // New game: "This forfeits your current game"
const waitingLink = document.getElementById("waitingLink"); // "3 waiting on you // 2 game invites", hidden while nothing waits
const waitingTitle = document.getElementById("waitingTitle");
const waitingDetail = document.getElementById("waitingDetail");
const gamesBox = document.getElementById("games"); // data-state "list" | "empty" once loaded (openGames.css shrinks an empty one to a line)
const gamesCount = document.getElementById("gamesCount"); // "2 your move" or "3 open"
const loadingDiv = document.getElementById("loadingDiv"); // "Loading...", then the empty line if there are none
const gameList = document.getElementById("gameList");
const noFinished = document.getElementById("noFinished"); // "Loading...", then "No finished games" if there are none
const finishedList = document.getElementById("finishedList");
const recentFoot = document.getElementById("recentFoot"); // Under Recent games: "5 of 20" & All recent games, more than 5 only
const recentCount = document.getElementById("recentCount");
const recentToggle = document.getElementById("recentToggle");
const puzzleStartForm = document.getElementById("puzzleStart"); // Puzzles: Difficulty, Length, Theme, Start gauntlet & Unlimited
const puzzleRangeSelect = document.getElementById("puzzleRange");
const puzzleLengthSelect = document.getElementById("puzzleLength");
const puzzleThemeSelect = document.getElementById("puzzleTheme");
const puzzleUnlimited = document.getElementById("puzzleUnlimited"); // Unlimited: /puzzles on the picked range & theme, nothing recorded
const puzzleNote = document.getElementById("puzzleNote"); // Why a gauntlet didn't start

const { auth, sessionCheck } = startSession(); // Starts checking the session now instead of after the page loads

let PLAYER_ID;
let CURRENT_GAME_ID = null; // The player's open AI game (one at a time)
let confirmNewGame = false; // New game needs a second press while an AI game is open, it forfeits that one
let homeDrawing = Promise.resolve(); // One redraw at a time (refreshHome)
let recentExpanded = false; // All recent games was pressed, a redraw keeps it
let SETTINGS = null; // The player's default start settings (the Settings page), the dropdowns start on them

startLanguage(); // Before any text is set: the static HTML is translated once & the menu gets its language button
startBoxNav();
fillRangeSelect(puzzleRangeSelect, t); // The selects are filled before their dropdowns are built
fillLengthSelect(puzzleLengthSelect);
for (const [name, label] of THEMES) { puzzleThemeSelect.append(new Option(t(label), name)); }
showUnlimitedHref(); // A form the browser restored fires no change
startDropdowns(); // Enter opens a dropdown, a script can't open a native <select> in Safari
startLogoutButtons(auth); // Logout in the menu is a POST
preloadImages(); // The game's images, as soon as the page opens, so the game opens from the browser cache
startGameLinks(); // Continue current game & Open games say Loading too
optNewSoloBtn.addEventListener("click", handleNewSoloGame);
recentToggle.addEventListener("click", toggleRecentGames);
new ResizeObserver(() => requestAnimationFrame(fitRecentRows)).observe(document.getElementById("finished")); // Its width & the height Puzzles gives it change with the window. The next frame: resizing the box inside its own observer is a "ResizeObserver loop" error
puzzleStartForm.addEventListener("submit", handlePuzzleStart);
puzzleRangeSelect.addEventListener("change", showUnlimitedHref);
puzzleThemeSelect.addEventListener("change", showUnlimitedHref);

startHome();

/* ---------------------------------------------------------------- */
// Start Home
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then fills the AI levels, the boxes & the open games. The socket keeps the open games & the
 * waiting line up to date. From a game (its Home button) the game stays on screen until all of it is drawn, then fades into it (showPageWhenDrawn)
 */
async function startHome() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login(); } // The server only sends Home to signed in players, this catches a session that ended since
	PLAYER_ID = playerIdOf(sessionUser);
	const name = sessionUser.username || sessionUser.screenname; // The server sends a player without a username to /settings first
	if (name) { setWelcome(name); }
	if (sessionUser.email) { signedInAs.innerText = t("Signed in as {email}", { email: sessionUser.email }); }
	fillSiteBar(sessionUser); // Until a username is picked the item goes to /settings
	const levelsLoaded = loadLevels(CHESS_URL, aiLevelSelect);
	const homeDrawn = refreshHome(true);
	const settingsUsed = useSettings(levelsLoaded, homeDrawn);
	watchGames(refreshHome); // Invites & friend games change without a reload
	startOnline(); // Seeks on the socket watchGames just opened
	startNotifyPrompt(document.getElementById("notifyPrompt")).catch(() => {}); // Not awaited: Home never waits on it, and without it Home is as before
	homeDrawn.then(searchLinkedClock); // A guest's Play online clock, back from signing in: /?online=180%2B2
	showPageWhenDrawn([levelsLoaded, homeDrawn, settingsUsed]);
}

/**
 * @description Starts Play the AI's level & color dropdowns on the player's Default start settings, once the levels & the game lists
 * (which carry them) are in, then, with no open AI game, draws a new game's board
 * @param  {[object]} levelsLoaded [loadLevels() promise]
 * @param  {[object]} homeDrawn [the first refreshHome() promise, it sets SETTINGS]
 */
async function useSettings(levelsLoaded, homeDrawn) {
	await Promise.allSettled([levelsLoaded, homeDrawn]);
	if (SETTINGS) { // No row yet: the dropdowns keep their defaults
		aiLevelSelect.value = `${SETTINGS.ai_level}`;
		aiColorSelect.value = SETTINGS.ai_color;
	}
	await showNewGame(soloBox, aiLevelSelect, aiColorSelect); // No open AI game: the start position, its line says the picks just set
}

/**
 * @description Redraws Home from the server, one redraw at a time (the socket can send a few in a row)
 * @param  {[boolean]} firstLoad [true also loads the AI game, it only changes from this page]
 */
function refreshHome(firstLoad) {
	homeDrawing = homeDrawing.then(() => drawHome(firstLoad)).catch((err) => console.log(err));
	return homeDrawing;
}

/**
 * @description Loads the player's games & friends from the server & draws Home with them: the rating, the game list, the waiting
 * line, Play online's friend game & (first load only) the AI game's board picture. Only call it through refreshHome()
 * @param  {[boolean]} firstLoad [true also reads the default start settings & loads the AI game]
 */
async function drawHome(firstLoad) {
	const [gameData, friendData, levels] = await Promise.all([ // levels: the AI games show their bot's name
		getUserGameData(CHESS_URL, PLAYER_ID),
		getFriends(USER_URL),
		botLevels(CHESS_URL),
	]);
	if (firstLoad) { SETTINGS = gameData?.settings || null; } // Only on load, a redraw doesn't undo a pick
	if (firstLoad && gameData?.settings) { syncLanguage(gameData.settings.language, (code) => saveLanguage(USER_URL, code)); syncTheme(gameData.settings.theme, (id) => saveTheme(USER_URL, id)); } // The account's language (emails & push) & theme agree with this device's
	const releaseHeight = holdPageHeight(); // The page doesn't get shorter while it's redrawn, so the scroll stays put
	try {
		showRating(gameData?.rating); // A finished friend game redraws Home (socket "games"), so the new rating shows
		const friendGame = await fetchOpenGame(CHESS_URL, gameData?.friend_game_id, PLAYER_ID); // Play online's forfeit warning names it
		const currentGame = (firstLoad && gameData?.ai_game_id) ? loadCurrentGame(gameData.ai_game_id) : null;
		const gamesDrawn = listGames(gameData, levels); // Its boards, drawn alongside the rest
		listFinishedGames(gameData, levels);
		renderWaiting({ link: waitingLink, title: waitingTitle, detail: waitingDetail }, waitingCounts(gameData, friendData));
		showOnlineBox(friendGame);
		await gamesDrawn;
		await currentGame; // Home is drawn once it's in too (showPageWhenDrawn)
	} finally { releaseHeight(); }
}

/**
 * @description The welcome with the player's name upright in gold: "Welcome back, <em>Ana</em>", in the page's language
 * @param  {[string]} name [the username, set as text: never HTML]
 */
function setWelcome(name) {
	const [before, after] = t("Welcome back, {name}").split("{name}");
	const em = document.createElement("em");
	em.textContent = name;
	welcome.replaceChildren(before, em, after ?? "");
}

/**
 * @description Shows the player's rating beside the welcome, with a ? while it's provisional (their first 10 rated games)
 * @param  {[object]} rating [{ rating, provisional, rated_games } from GET /user/:userId, left out = nothing shown]
 */
function showRating(rating) {
	if (!rating) { return; }
	const value = document.createElement("span");
	value.className = "num";
	value.textContent = ratingText(rating);
	playerRating.replaceChildren(t("Rating"), " ", value);
	playerRating.title = rating.provisional
		? t("Provisional until 10 rated games ({games} so far). Friend games change it, AI games don't", { games: rating.rated_games })
		: t("Friend games change it, AI games don't");
	playerRating.hidden = false;
}

/**
 * @description Puzzles' Start gauntlet: starts one on the picks & opens /puzzles on it, or on the one already open (another tab)
 * @param  {[object]} e [the form's submit]
 */
async function handlePuzzleStart(e) {
	e.preventDefault();
	if (e.submitter) { startLoading(e.submitter); } // Enter in the list has no button
	puzzleNote.textContent = "";
	const min = readRangeParam(puzzleRangeSelect.value);
	const response = await startGauntlet(CHESS_URL, { min, max: min + 200, theme: puzzleThemeSelect.value, length: Number(puzzleLengthSelect.value) });
	if (response?.status == 200 || response?.status == 409) { return goToPage("/puzzles"); }
	stopLoading();
	puzzleNote.textContent = response?.message && !response.serverError ? tm(response.message) : t("The gauntlet couldn't be started. Try again."); // A 5xx'S OWN WORDS AREN'T FOR PLAYERS
}

/**
 * @description Points Unlimited at /puzzles on the picked range & theme
 */
function showUnlimitedHref() {
	puzzleUnlimited.href = puzzlesHref({ mode: "unlimited", range: puzzleRangeSelect.value, theme: puzzleThemeSelect.value });
}


/* ---------------------------------------------------------------- */
// Your Games
/* ---------------------------------------------------------------- */
/**
 * @description Lists the player's open games (openGames.js): each one's board, who it's against & whose move it is, your move first,
 * each a link to /play/:gameId. Every board is drawn before the rows go in, so a redraw never blanks them
 * @param  {[object]} gameData [GET /api/chess/user/:userId response]
 * @param  {[object]} levels [GET /levels, botLevels(): an AI game shows its bot's name]
 * @return {[object]} Promise [resolves once the rows are in]
 */
function listGames(gameData, levels) {
	return renderOpenGames({
		doc: document, box: gamesBox, list: gameList, empty: loadingDiv, count: gamesCount,
		games: gameData?.open_game_list || [], // New users have no games yet
		levels, text: { botName, colorText, timeLeftText }, draw: drawBoardPicture,
	});
}

/**
 * @description How a game's opponent reads in Recent games: "Chess Cards" (always vs Card Guy), the AI level's bot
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
		gameLink.querySelector(".label").innerText = resultWord(game);
		const settings = colorText(game.player_color, game.start_params);
		gameLink.querySelector(".gameInfo").innerText = `${opponent} // ${settings}${reason}`; // innerText: a name is never HTML
		listElement.append(gameLink);
		if (reviewable({ mode: game.mode, reason: game.reason, plies: game.move_count ?? 1 })) { // THE GAME'S REVIEW, ON ITS REPLAY (#91). shortcut: NO move_count (A DATA SERVICE FROM BEFORE IT) SHOWS THE LINK, AS BEFORE; DROP THE ?? 1 ONCE BOTH ARE DEPLOYED
			const reviewLink = document.createElement("a");
			reviewLink.className = "reviewLink";
			reviewLink.href = `${gameLink.href}?review=1`;
			reviewLink.innerText = t("Review");
			reviewLink.setAttribute("aria-label", t("Review the game against {opponent}", { opponent }));
			listElement.append(reviewLink);
		}
		return listElement;
	});
	finishedList.replaceChildren(...rows); // Built first, then swapped in one step, as in listGames
	noFinished.hidden = games.length > 0;
	if (!games.length) { noFinished.innerText = t("No finished games yet. They show up here when a game ends."); }
	fitRecentRows(); // Last: it measures the list as the box now lays it out
}

/**
 * @description Recent games shows RECENT_SHOWN rows, more where they fit, or all of them after All recent games. Run when the games are
 * listed, when the toggle is pressed & when the box changes size.
 * More where they fit: beside a taller Puzzles box (homeLayout.css, 800 to 1149px) it shows as many rows as fit instead of a gap over
 * its foot. Measured with RECENT_SHOWN rows showing: there the list is as tall as its row of the page leaves it. Anywhere else the list
 * is only as tall as its five rows, so it stays at five
 */
function fitRecentRows() {
	const rows = [...finishedList.children];
	showRecentRows(rows, RECENT_SHOWN);
	if (recentExpanded || rows.length <= RECENT_SHOWN) { return; }
	const rowHeight = Math.max(...rows.slice(0, RECENT_SHOWN).map((row) => row.firstElementChild.getBoundingClientRect().height)) + 1; // THE LINK, NOT ITS STRETCHED <li>, & THE 1px RULE
	const fits = Math.floor(finishedList.getBoundingClientRect().height / rowHeight);
	if (fits > RECENT_SHOWN) { showRecentRows(rows, fits); }
}

/**
 * @description Shows the first `shown` rows of Recent games, or every row while All recent games is open (recentExpanded).
 * The foot ("5 of 20" & the button) shows only when there are more than `shown`
 * @param  {[array]} rows [the list's <li>s]
 * @param  {[number]} shown [rows shown while not expanded]
 */
function showRecentRows(rows, shown) {
	rows.forEach(function (row, i) { row.hidden = !recentExpanded && i >= shown; });
	recentFoot.hidden = rows.length <= shown;
	recentToggle.setAttribute("aria-expanded", String(recentExpanded)); // A SCREEN READER HEARS THE LIST OPEN
	if (recentFoot.hidden) { return; }
	recentCount.textContent = t("{shown} of {total}", { shown: recentExpanded ? rows.length : shown, total: rows.length });
	recentToggle.textContent = recentExpanded ? t("Fewer recent games") : t("All recent games");
}

/**
 * @description All recent games & Fewer recent games
 */
function toggleRecentGames() {
	recentExpanded = !recentExpanded;
	fitRecentRows();
}

/**
 * @description A finished game's reason after its color: the result screen's line ("by taking the King" -> " // By taking the King"),
 * or the raw word when there is no line (a forfeit)
 * @param  {[string]} reason [the stored reason or null]
 * @return {[string]} text [" // ..." or ""]
 */
function reasonText(reason) {
	return reasonTail(reason, " // ");
}


/* ---------------------------------------------------------------- */
// Current Game
/* ---------------------------------------------------------------- */
/**
 * @description The player's open AI game: its board & Continue current game go in Play the AI, & Play AI becomes New game.
 * A Chess Cards game is shown on /experimental, but it's the player's one open AI game too: New game still asks first, & says so
 * @param  {[string]} gameId [ai_game_id from the server]
 */
async function loadCurrentGame(gameId) {
	const game = await fetchOpenGame(CHESS_URL, gameId, PLAYER_ID);
	if (!game) { return; } // Ended since, Play AI stays as it is
	CURRENT_GAME_ID = gameId;
	markOpenGame(optNewSoloBtn);
	if (game.mode === "cards") { soloNote.innerText = t("Your Chess Cards game is open. A new game here forfeits it."); return; }
	await showCurrentGame(soloBox, game, `/play/${encodeURIComponent(gameId)}`);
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
	// The forfeit failed: nothing was created (as in Chess Cards' Start, /experimental)
	if (response?.status == 503) { stopLoading(); return soloNote.innerText = confirmNewGame ? t("Your other game couldn't be closed. Try again.") : t("A new game couldn't be started. Try again."); }
	if (response?.status == 409 && response.game_id) { // An AI game opened since (another tab): show it instead
		stopLoading();
		soloNote.innerText = t("You already have an AI game open");
		return loadCurrentGame(response.game_id);
	}
	if (response?.status != 200) {
		stopLoading();
		return console.log(response);
	}
	goToPage(`/play/${encodeURIComponent(response.game_id)}`); // Once the images are in
}

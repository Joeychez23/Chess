/*
 *  index.js  --  chess frontend
 *	Page Utils
 *	Shared by the pages: the menu (on pages without the game), the table background, the current game in the Play the AI
 *	& Play a friend boxes, the AI level dropdown, how a game's start settings read ("You play white (random)") & the Loading
 *	button into a game
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { drawBoardPicture, START_PICTURE_GAME } = require("./boardPicture.js");
const { getLevels, getGame } = require("../../gameplay/validate/index.js");
const { botFor } = require("../../gameplay/bots/index.js"); // The bot that plays at a level
const { imageProgress } = require("../../gameplay/images/index.js");
const { tableBackground } = require("../../gameplay/themes/index.js"); // THE THEME'S TABLE, OVER CLASSIC'S
const { confirmPress } = require("./confirm.js"); // Logout in the menu needs a second press
const { setFill, stopFill, leave } = require("./menuItem.js"); // Logout in the menu fills while it waits; the .loading fill's one owner
const { timeLeftText } = require("./timeLeft.js");
const { removeThisDevice } = require("../../notify/push.js"); // Sign-out unsubscribes this device first, for the next player on it
const { t, tn } = require("../../i18n/index.js"); // The text the player reads, in the page's language

export { startNav } from "./nav.js"; // The menu button
export { startBoxNav } from "./boxNav.js"; // The menu button & the boxes' keys (Guest, Home, Leaderboard, Live, Login, Profile, Reports, Signup & Settings)
export { startDropdowns } from "./dropdown.js"; // The <select>s as a button & list that Enter opens (Home, Settings & Guest)
const { startSiteKeys } = require("./siteKeys.js"); // G then a letter goes to a site bar page (none on board pages)

// Every page imports this file: its script is deferred, so the site bar is already on the page
if (typeof document != "undefined") { startSiteKeys(); }

let loadingBtn = null; // The button or link that says Loading (one at a time), stopLoading() puts it back
let loadingText; // Its text before it said Loading
let loadingCheck; // Fills it as the game's images load
let loadingStartTime; // When it started, goToPage() goes anyway 8 seconds after this

/* ---------------------------------------------------------------- */
// Logout Buttons
/* ---------------------------------------------------------------- */
/**
 * @description Logout & Sign out (Home & Settings) end the session with a POST (auth.logout()), a link's GET is refused.
 * Logout in the menu asks "Are you sure?" first (confirm.js), Sign out is on the Settings page itself.
 * The button is turned off so another press doesn't send a second logout
 * @param  {[object]} auth [the page's InternalAuth]
 */
export function startLogoutButtons(auth) {
	document.querySelectorAll(".logoutBtn").forEach(function (button) {
		button.addEventListener("click", function (e) { handleLogout(e, button, auth); });
	});
}

/**
 * @description A press on Logout or Sign out: the menu's Logout asks first, then says Signing out & fills while the session ends
 * @param  {[object]} e [the click]
 * @param  {[object]} button [the Logout or Sign out button]
 * @param  {[object]} auth [the page's InternalAuth]
 */
async function handleLogout(e, button, auth) {
	e.preventDefault();
	if (button.disabled) { return; }
	if (button.closest("#menuContainer") && !confirmPress(button)) { return; } // The first press asks
	button.disabled = true;
	if (button.closest("#menuContainer")) {
		button.innerText = t("Signing out");
		setFill(button);
	}
	await removeThisDevice(); // Needs the session, 2 seconds at most
	auth.logout(); // POST /api/auth/logout, then the guest page
}

/* ---------------------------------------------------------------- */
// Show Table
/* ---------------------------------------------------------------- */
/**
 * @description The table behind the board, as the page background (the play page draws it on the canvas instead)
 */
export function showTableBackground() {
	const main = document.querySelector("#main");
	main.style.backgroundRepeat = "repeat-y";
	main.style.backgroundImage = tableBackground(`${process.env.CHESS_ASSETS_URL}/images/board/table.webp`);
	main.style.backgroundSize = "cover";
	main.style.backgroundPosition = "center";
}

/* ---------------------------------------------------------------- */
// Show Current Game
/* ---------------------------------------------------------------- */
/**
 * @description GET a game, only if it's still going (Home, Experimental, Friends & guest)
 * @param  {[string]} chessUrl [/api/chess]
 * @param  {[string]} gameId [ai_game_id or friend_game_id from the server, a guest's saved id]
 * @param  {[string]} playerId [the player, a guest's is their game id]
 * @return {[object]} game [GET /api/chess/game/:gameId response, null when there's no id or it ended since]
 */
export async function fetchOpenGame(chessUrl, gameId, playerId) {
	if (!gameId) { return null; }
	const game = await getGame(chessUrl, gameId, playerId);
	if (game?.status != 200 || game.state != "OPEN") { return null; }
	return game;
}

/**
 * @description An open game's box button (Home's Play AI, Experimental's Start, guest's Play AI) reads New game & turns into a line button
 * @param  {[element]} btn [the box's new-game button]
 */
export function markOpenGame(btn) {
	btn.innerText = t("New game");
	btn.classList.replace("btnCream", "btnLine");
}

/**
 * @description Play the AI (Home & guest) & Play a friend (Home): swaps the box's text for a picture of the player's open game,
 * a line about it (level or opponent, color, whose move) & Continue current game. If the picture can't be drawn Continue still shows
 * @param  {[object]} box [the .box, it holds a .boxText (not on Home), a .boardPicture (canvas & figcaption) & a .continueGame link]
 * @param  {[object]} game [GET /api/chess/game/:gameId response]
 * @param  {[string]} href [where Continue goes: /play/:gameId (signed in) or /play (guest)]
 */
export async function showCurrentGame(box, game, href) {
	const picture = box.querySelector(".boardPicture");
	const continueLink = box.querySelector(".continueGame");
	const canvas = picture.querySelector("canvas");
	if (canvas.dataset.gameLabel) { canvas.setAttribute("aria-label", canvas.dataset.gameLabel); } // showNewGame said it was a new game's board
	const turn = game.game_board.split(" ")[1]; // FEN: w or b to move
	// A card game is always vs Card Guy
	const opponent = game.mode === "cards" ? "Chess Cards"
		: game.ai ? await aiOpponent(game.ai_level) : t("vs {name}", { name: game.opponent_name || t("Friend") });
	const theirMove = game.ai ? t("AI's move") : t("Their move");
	const whoseMove = turn == game.player_color ? t("Your move") : theirMove;
	const timeLeft = game.move_deadline ? ` // ${timeLeftText(game.move_deadline)}` : "";
	const settings = colorText(game.player_color, game.start_params);
	picture.querySelector("figcaption").innerText = `${opponent} // ${settings} // ${whoseMove}${timeLeft}`;
	continueLink.href = href;
	try {
		await drawBoardPicture(canvas, game);
		picture.hidden = false;
	} catch (err) { console.log(err); } // An image didn't load, Continue still works
	const text = box.querySelector(".boxText"); // Home's Play the AI box has none
	if (text) { text.hidden = true; }
	continueLink.hidden = false;
}

/**
 * @description Play the AI with no open game (Home & guest): a new game's board, the start position with white at the bottom, & under it
 * the level & color picked, kept up to date as they change. The box's text stays. A game shown later draws over it (showCurrentGame)
 * @param  {[object]} box [the .box, as showCurrentGame]
 * @param  {[object]} levelSelect [the AI level <select>]
 * @param  {[object]} colorSelect [the color <select>]
 */
export async function showNewGame(box, levelSelect, colorSelect) {
	const gameShown = () => !box.querySelector(".continueGame").hidden;
	if (gameShown()) { return; } // An open game's board is already up
	const picture = box.querySelector(".boardPicture");
	const canvas = picture.querySelector("canvas");
	const caption = picture.querySelector("figcaption");
	const picked = (select) => select.selectedOptions[0]?.text || "";
	const showPicked = () => {
		if (gameShown()) { return; } // A game opened since, its own line stays
		caption.innerText = [picked(levelSelect).replace(" · ", " // "), picked(colorSelect)].filter(Boolean).join(" // "); // "Ada // ≈1300 Elo // Alternate colors"
	};
	showPicked();
	for (const select of [levelSelect, colorSelect]) { select.addEventListener("change", showPicked); }
	canvas.dataset.gameLabel ??= canvas.getAttribute("aria-label"); // showCurrentGame puts it back
	canvas.setAttribute("aria-label", t("A new game's board: the start position, white at the bottom"));
	try {
		await drawBoardPicture(canvas, START_PICTURE_GAME);
		if (!gameShown()) { picture.hidden = false; }
	} catch (err) { console.log(err); } // An image didn't load: the box stays as it was
}

/**
 * @description Puts the box's text back once its game is over (Play a friend redraws when the socket says it changed)
 * @param  {[object]} box [the .box showCurrentGame drew in]
 */
export function hideCurrentGame(box) {
	box.querySelector(".boardPicture").hidden = true;
	box.querySelector(".continueGame").hidden = true;
	const text = box.querySelector(".boxText"); // Home's Play the AI box has none
	if (text) { text.hidden = false; }
}

/* ---------------------------------------------------------------- */
// AI Levels
/* ---------------------------------------------------------------- */
let levelsRequest = null; // One GET /levels a page, the dropdown & the game lists share it

/**
 * @description The levels, each one a bot, asked for once a page
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @return {[object]} response [GET /levels, null when it failed]
 */
export function botLevels(gameUrl = "/api/chess") {
	levelsRequest ||= getLevels(gameUrl).then((response) => (response?.status == 200 ? response : null));
	return levelsRequest;
}

/**
 * @description The name of the bot that plays at a level
 * @param  {[object]} levels [GET /levels, botLevels()]
 * @param  {[any]} aiLevel [the game's ai_level]
 * @return {[string]} name [null when the levels didn't load or the level isn't there]
 */
export function botName(levels, aiLevel) {
	return botFor(levels, aiLevel)?.name || null;
}

/**
 * @description How an AI game's opponent reads in its box (Home & the guest page): the bot's name, "Level 1300" when the levels didn't load
 * @param  {[any]} aiLevel [the game's ai_level]
 * @return {[string]} text
 */
async function aiOpponent(aiLevel) {
	return botName(await botLevels(), aiLevel) || t("Level {level}", { level: aiLevel });
}

/**
 * @description Fills a level dropdown (Play the AI on Home & the guest page, Settings, Chess Cards) with the server's levels,
 * each one a bot & its approx Elo: "Ada · ≈1300 Elo". The level is saved with the game, so it only changes by starting a new game
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[object]} select [the <select>]
 * @param  {[boolean]} named [false: the Elo only, "≈1300 Elo" (Chess Cards: every level is Card Guy, not the level's bot)]
 * @return {[object]} response [GET /levels, undefined when it failed]
 */
export async function loadLevels(gameUrl, select, named = true) {
	const response = await botLevels(gameUrl);
	if (!response) { return; } // No levels: the server uses its default
	for (let i = 0; i < response.levels.length; i++) {
		const level = response.levels[i];
		const option = document.createElement("option");
		option.value = level.level;
		option.innerText = named && level.name ? `${level.name} · ${level.elo} Elo` : `${level.elo} Elo`; // The level is its Elo
		if (level.level == response.default_level) { option.selected = true; }
		select.append(option);
	}
	return response;
}

/* ---------------------------------------------------------------- */
// Color Text
/* ---------------------------------------------------------------- */
/**
 * @description How a game's start settings read on Home: the picture's caption, Invites & Open games
 * @param  {[string]} playerColor ["w" or "b", the player's side in this game]
 * @param  {[object]} startParams [the game's start settings, { color: "alternate" | "random" | "w" | "b", fen (a set position) }]
 * @return {[string]} text ["You play white", "You play white (random)" when it was drawn, "You play white (alternating)",
 * then " // Set position" for a game from a FEN, " // No takebacks", " // 3 days per move" or " // 3+2" (a clock) & " // No spectators"]
 */
export function colorText(playerColor, startParams) {
	const side = playerColor == "w" ? t("You play white") : t("You play black");
	const picked = startParams?.color == "random" ? ` (${t("random")})` : startParams?.color == "alternate" ? ` (${t("alternating")})` : "";
	const position = startParams?.fen ? ` // ${t("Set position")}` : ""; // Started from the start position box
	const clock = startParams?.time_control; // { initial, increment } in seconds
	const takebacks = startParams?.takebacks === 0 && !clock ? ` // ${t("No takebacks")}` : ""; // The invite's setting, a clock implies it
	const days = startParams?.days_per_move;
	const timeLimit = clock ? ` // ${clock.initial / 60}+${clock.increment}` : days ? ` // ${tn("{count} day per move", "{count} days per move", days)}` : ""; // The invite's setting
	const spectators = startParams?.spectators === 0 ? ` // ${t("No spectators")}` : ""; // The invite's setting, signed in players can watch otherwise
	return `${side}${picked}${position}${takebacks}${timeLimit}${spectators}`;
}

/* ---------------------------------------------------------------- */
// Loading
/* ---------------------------------------------------------------- */
/**
 * @description Every way into a game (Play AI, Accept, Continue current game & Open games), Home on Game not found & the login
 * & signup buttons: it says Loading & fills up from the left (--load, .loading in nav.css) as the game's images load,
 * preloadImages() started them when the page opened. The last 10% is the server (new game, accept), goToPage() fills it & goes
 * to the page. stopLoading() puts it back if it didn't go through
 * @param  {[object]} btn [the button or link pressed]
 */
export function startLoading(btn) {
	if (loadingBtn) { stopLoading(); } // One at a time
	const label = loadingLabel(btn);
	loadingBtn = btn;
	loadingText = label.innerText;
	label.innerText = t("Loading");
	btn.classList.add("loading");
	btn.disabled = true; // One game per press (links don't have disabled, .loading turns off their clicks)
	loadingStartTime = Date.now();
	// From empty (the fill is drawn first)
	loadingCheck = setInterval(function () { btn.style.setProperty("--load", Math.min(imageProgress(), 0.9)); }, 50);
}

/**
 * @description What says Loading: a game row's "Open" or "Your move" only, so its board stays; any other button or link as a whole
 * @param  {[object]} btn [the button or link pressed]
 * @return {[object]} label
 */
function loadingLabel(btn) {
	return btn.querySelector(".gameOpen, .gameTurn") || btn;
}

/**
 * @description Goes to the page once the game's images are in (or after 8 seconds, an image that failed never counts), the fill
 * finishes first. The next page keeps this page on screen until it's drawn, then fades into it (play.html, home.html, guest.html)
 * @param  {[string]} href [/play/:gameId (signed in), /play (guest), / (Home) or the returnTo after signing in]
 * @param  {[boolean]} replace [true: Back skips this page (signing in)]
 */
export function goToPage(href, replace) {
	const openCheck = setInterval(function () {
		if (imageProgress() < 1 && Date.now() - loadingStartTime < 8000) { return; } // Still loading
		clearInterval(openCheck);
		clearInterval(loadingCheck);
		if (loadingBtn) { loadingBtn.style.setProperty("--load", 1); }
		setTimeout(function () { leave(href, replace); }, 200); // The fill reaches the end first (200ms in nav.css)
	}, 50);
}

/**
 * @description Puts the button back as it was (the server said no, or Back from the game showed this page as it was left)
 */
export function stopLoading() {
	if (!loadingBtn) { return; }
	clearInterval(loadingCheck);
	loadingLabel(loadingBtn).innerText = loadingText;
	stopFill(loadingBtn);
	loadingBtn.disabled = false;
	loadingBtn = null;
}

/**
 * @description Continue current game, the games in Open games (Home & guest) & the links between login & signup load like Play AI.
 * Clicks that open a new tab (cmd, ctrl, shift, middle) open as usual. Back from the game can show this page as it was left
 * (the browser keeps it), so the button is put back
 */
export function startGameLinks() {
	document.addEventListener("click", function (e) {
		const link = e.target.closest("a.continueGame, .gameRows a, a.gameCard"); // a.gameCard: Home's Open games (openGames.js)
		if (!link || e.button != 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
		e.preventDefault();
		startLoading(link);
		goToPage(link.href);
	});
	window.addEventListener("pageshow", function (e) { if (e.persisted) { stopLoading(); } });
}

/**
 * @description Home & Friends: keeps the page at least as tall as it is now until the returned function is called. A redraw swaps boxes & lists
 * part by part (some wait on the server or a board picture), & a page that got shorter for a moment moved the scroll
 * @return {[function]} release [puts the page's height back to its CSS (body min-height 100dvh)]
 */
export function holdPageHeight() {
	const body = document.body;
	body.style.minHeight = `${body.offsetHeight}px`;
	return function () { body.style.removeProperty("min-height"); };
}

/* ---------------------------------------------------------------- */
// Show Page
/* ---------------------------------------------------------------- */
/**
 * @description Shows the page: removes loadingPage from <html>. Coming from another page (a game's Home button, Play AI) the last
 * page stays on screen until then & fades into this one (the <style> in home.html, guest.html & play.html)
 */
export function showPage() {
	document.documentElement.classList.remove("loadingPage");
}

/**
 * @description Home & guest: shows the page once it's drawn, its images are in (window load) & what it fills from the server is filled
 * (the levels, the boxes, the board pictures). After 8 seconds it's shown anyway (server down)
 * @param  {[array]} drawn [promises of what the page fills]
 */
export async function showPageWhenDrawn(drawn) {
	const showAnyway = setTimeout(showPage, 8000);
	const pageLoaded = new Promise(function (resolve) {
		if (document.readyState == "complete") { resolve(); }
		else { window.addEventListener("load", resolve); }
	});
	await Promise.allSettled([pageLoaded, ...drawn]); // allSettled: one that failed still shows the page
	clearTimeout(showAnyway);
	showPage();
}

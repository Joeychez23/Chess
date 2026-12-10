/*
 *  say.js  --  chess frontend
 *	The AI's bot on the play page (#76): its avatar & name beside the board (#botDisplay) & its lines at the start, a capture, check, a win & a loss.
 *	Which bot & which moment come from index.js, this only shows them. Friend games never show it. Board on the left (css/boardLeft.css):
 *	the tag sits in the side panel's row with the bot's name (movelist/players.js) & a two-column panel shows the bot's bio & line in #botAbout
 *
 */

const { game } = require("../state/index.js");
const { getLevels } = require("../validate/index.js");
const { botFor, pickLine } = require("./index.js");
const { showPlayers } = require("../movelist/players.js"); // BOARD ON THE LEFT: NAMES THE BOT'S ROW & DOCKS THE TAG IN IT

const LINE_TIME = 4000; // A LINE SHOWS THIS LONG, A NEWER ONE REPLACES IT (ms)

const botDisplay = document.getElementById("botDisplay");
const botAvatar = document.getElementById("botAvatar");
const botInitial = document.getElementById("botInitial");
const botName = document.getElementById("botName");
const botLine = document.getElementById("botLine");
const botAbout = document.getElementById("botAbout"); // BOARD ON THE LEFT, TWO COLUMNS: THE BOT'S NAME, BIO & LINE WHERE A FRIEND GAME HAS THE CHAT (css/boardLeft.css SHOWS IT)
const botAboutTitle = document.getElementById("botAboutTitle");
const botBio = document.getElementById("botBio");
const botSaid = document.getElementById("botSaid");
let levelsRequest = null; // ONE GET /levels A PAGE (RESTART KEEPS THE LEVEL, IT'S ASKED ONCE)
let lineTimer = null;
let saying = null; // THE MOMENT ON SCREEN: A MATE SAYS "win", THE GAME OVER RIGHT AFTER DOESN'T SAY IT AGAIN

botAvatar.addEventListener("error", function () { // NO AVATAR ON S3 YET (OR IT DIDN'T LOAD): THE NAME'S FIRST LETTER IN A CIRCLE, NOT A BROKEN IMAGE
	botAvatar.hidden = true;
	botInitial.hidden = false;
});

/**
 * @description Shows the bot of the game's level beside the board, or hides it (a friend game, the levels didn't load)
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[object]} response [the game, { ai, ai_level }]
 * @param  {[object]} named [a bot that isn't a level's: Card Guy in a Chess Cards game, { name } from GET /api/chess/cards/card-guy (cards/flow.js). Left out = the level's bot]
 * @return {[object]} bot [game.bot, null when none shows]
 */
export async function showBot(gameUrl, response, named) {
	if (!response?.ai && !named) { return hideBot(); }
	if (!named) { levelsRequest ||= getLevels(gameUrl); }
	const bot = named || botFor(await levelsRequest, response.ai_level);
	if (!bot) { return hideBot(); }
	if (game.bot?.level !== bot.level || game.bot?.name !== bot.name) {
		botName.innerText = bot.name; // innerText, NEVER READ AS HTML
		botInitial.innerText = bot.name[0];
		botInitial.hidden = true;
		botAvatar.hidden = !bot.avatar; // A BOT THAT'S ONLY A NAME (CARD GUY, GET /api/chess/cards/card-guy): NO PICTURE & NO INITIAL, pickLine SAYS NOTHING FOR IT
		if (bot.avatar) { botAvatar.src = `${process.env.CHESS_ASSETS_URL}/${bot.avatar}`; } else { botAvatar.removeAttribute("src"); }
	}
	game.bot = bot;
	botAboutTitle.textContent = bot.name; // textContent, NEVER READ AS HTML. A NAME HERE IS WHAT LETS css/boardLeft.css SHOW #botAbout
	botBio.textContent = bot.bio || "";
	showPlayers({ bot });
	require("../menu/endGame.js").setGameTitle(bot.name); // THE MENU'S TITLE: "You vs Ada". REQUIRED HERE: menu REACHES moves, WHICH REACHES THIS FILE
	botDisplay.hidden = false;
	return bot;
}

/**
 * @description No bot shows (a friend game)
 * @return {[object]} null
 */
function hideBot() {
	if (game.bot) { showPlayers({ bot: null }); } // THE TAG LEAVES THE PANEL'S ROW. NO BOT BEFORE: THE ROWS ARE LEFT ALONE (A PAGE WITHOUT PLAYERS STAYS WITHOUT)
	game.bot = null;
	botDisplay.hidden = true;
	botAbout.hidden = true;
	botAboutTitle.textContent = "";
	botBio.textContent = "";
	clearLine();
	return null;
}

/**
 * @description The bot says one of its lines for a moment, nothing when there's no bot or no moment
 * @param  {[string]} moment ["start" | "capture" | "check" | "win" | "lose" | null]
 */
export function sayLine(moment) {
	const line = moment && !(moment === "win" && saying === "win") && pickLine(game.bot, moment);
	if (!line) { return; }
	clearTimeout(lineTimer);
	saying = moment;
	botLine.textContent = line; // aria-live (ALWAYS IN THE PAGE, EMPTY HIDES IT): SCREEN READERS READ IT OUT
	botSaid.textContent = line; // THE PANEL'S BIO COLUMN, NOT READ OUT TWICE (aria-live off)
	lineTimer = setTimeout(clearLine, LINE_TIME);
}

/**
 * @description Takes the line away
 */
function clearLine() {
	clearTimeout(lineTimer);
	saying = null;
	botLine.textContent = "";
	botSaid.textContent = "";
}

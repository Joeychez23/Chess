/*
 *  players.js  --  chess frontend
 *	The Player Rows
 *	Board on the left (body.boardLeft, css/boardLeft.css): the side panel's top & bottom rows (play.html #playerTop, #playerBottom) carry
 *	each side's name & the pieces it took, with its clock docked beside them (gameplay/layout/dock.js). Names come from the page
 *	(pages/play/index.js) & the bot (bots/say.js) through showPlayers; placeClocks calls syncPlayers every frame so a flip swaps them
 *	& the taken pieces follow the board. The bot's tag (#botTag) docks beside the bot's name, in whichever row that is.
 *	The rows keep their hidden attribute: only the layout's CSS shows them, & only once named.
 *	The game's modules are required at call time, so the tests load the pure helpers in Node
 *
 */

const { setDock } = require("../layout/dock.js"); // NO DOM AT LOAD

let shown = null; // showPlayers' NAMES: { opponent, bot, white, black }, null ON A PAGE WITHOUT PLAYERS (ANALYSIS, PUZZLES)
let namedFor = null; // THE SIDES THE ROWS WERE LAST NAMED FOR
let takenKey = null; // THE TAKEN PIECES & LEADS LAST WRITTEN
let avatarShown = null; // THE ELEMENT setPlayers LAST DOCKED IN A ROW'S AVATAR SLOT

/**
 * @description Who sits at the top & at the bottom of the board. Your own game: the opponent (the bot's name in an AI game) on top &
 * "You" at the bottom, swapped while flipped. Watching: white & black by the side each is on. A missing name is its colour
 * @param  {[object]} who [{ playerColor, viewColor, watching, opponent, bot: { name }, white, black }]
 * @param  {[function]} t [i18n]
 * @return {[object]} names [{ top, bottom }]
 */
function playerNames({ playerColor, viewColor, watching, opponent, bot, white, black }, t) {
	const bottomColor = viewColor || "w";
	const topColor = bottomColor === "w" ? "b" : "w";
	const colourName = (color) => (color === "w" ? t("White") : t("Black"));
	let names; // BY COLOUR
	if (watching) { names = { w: white, b: black }; }
	else {
		const mine = playerColor || "w";
		names = { [mine]: t("You"), [mine === "w" ? "b" : "w"]: bot?.name || opponent };
	}
	return { top: names[topColor] || colourName(topColor), bottom: names[bottomColor] || colourName(bottomColor) };
}

/**
 * @description The words for one row's taken pieces, for screen readers: "2 pieces taken, ahead by 5"
 * @param  {[number]} count
 * @param  {[number]} lead [0 when not ahead]
 * @param  {[object]} i18n [{ t, tn }]
 * @return {[string]} label
 */
function takenLabel(count, lead, { t, tn }) {
	const taken = tn("{count} piece taken", "{count} pieces taken", count);
	return lead > 0 ? `${taken}, ${t("ahead by {lead}", { lead })}` : taken;
}

/**
 * @description One row's taken pieces: an image for each, in order, & the material lead when that side is ahead
 * @param  {[array]} takenPieces [setTakenPieceArr's { color, type }, draw/taken.js]
 * @param  {[number]} lead [that side's material minus the other's]
 * @param  {[function]} urlFor [a piece's tray image, draw/taken.js trayImageUrl]
 * @param  {[object]} i18n [{ t, tn }]
 * @return {[object]} taken [{ urls, lead, label }]
 */
function takenFor(takenPieces, lead, urlFor = (piece) => require("../draw/taken.js").trayImageUrl(piece), i18n = require("../../i18n/index.js")) {
	const urls = (takenPieces || []).map(urlFor);
	const ahead = Math.max(0, lead || 0);
	return { urls, lead: ahead, label: takenLabel(urls.length, ahead, i18n) };
}

/**
 * @description Names the two rows, or hides both (null). A side's avatar is docked in its row's avatar slot; with none, the last one goes home
 * @param  {[object]} players [{ top: { name, avatar }, bottom: { name, avatar } } | null. avatar: an element, the bot's tag (#botTag)]
 */
function setPlayers(players) {
	let avatar = null;
	for (const [id, side] of [["playerTop", players?.top], ["playerBottom", players?.bottom]]) {
		const row = document.getElementById(id);
		if (!row) { continue; }
		row.hidden = true; // ONLY css/boardLeft.css SHOWS A ROW, ONCE IT HAS A NAME
		row.querySelector(".playerName").textContent = side?.name || ""; // textContent, A NAME IS NEVER READ AS HTML
		if (side?.avatar) {
			avatar = side.avatar;
			setDock(`#${id} [data-slot=avatar]`, avatar);
		}
	}
	if (!avatar && avatarShown) { setDock(null, avatarShown); }
	avatarShown = avatar;
}

/**
 * @description Fills both rows' taken pieces: their images & the +N lead
 * @param  {[object]} taken [{ top: [image urls], bottom: [image urls], topLead, bottomLead }]
 */
function setTaken({ top, bottom, topLead, bottomLead }) {
	const i18n = require("../../i18n/index.js");
	for (const [id, urls, lead] of [["playerTop", top, topLead], ["playerBottom", bottom, bottomLead]]) {
		const tray = document.querySelector(`#${id} .playerTaken`);
		if (!tray) { continue; }
		const pieces = urls.map((url) => Object.assign(document.createElement("img"), { src: url, alt: "" }));
		if (lead > 0) { pieces.push(Object.assign(document.createElement("b"), { textContent: `+${lead}` })); }
		tray.replaceChildren(...pieces);
		tray.setAttribute("aria-label", takenLabel(urls.length, lead, i18n));
	}
}

/**
 * @description The page's players: a friend's name, the bot, or white & black on /watch. Kept, so a flip names the rows again
 * @param  {[object]} who [{ opponent, bot, white, black }, merged into what was shown before]
 */
function showPlayers(who) {
	shown = { ...shown, ...who };
	namedFor = null;
	syncPlayers();
}

/**
 * @description Keeps the rows up to date, placeClocks calls it every frame: names on a flip, the taken pieces once the frame has drawn them
 */
function syncPlayers() {
	if (!shown) { return; }
	const { game } = require("../state/index.js");
	const rated = (id) => { const el = document.getElementById(id); return el && !el.hidden ? el.textContent : ""; }; // A RATED GAME'S "Bob 1480?" (clock/index.js drawNames, ALREADY THE RIGHT WAY UP): css/boardLeft.css HIDES IT BY THE BOARD, THE ROW SAYS IT
	const sides = `${game.viewColor},${game.playerColor},${game.watching},${rated("clockTopName")},${rated("clockBottomName")}`;
	if (sides !== namedFor) {
		namedFor = sides;
		const names = playerNames({ playerColor: game.playerColor, viewColor: game.viewColor, watching: game.watching, ...shown }, require("../../i18n/index.js").t);
		const tag = shown.bot ? document.getElementById("botTag") : null; // ONLY WHILE A BOT SHOWS: A FRIEND'S ROW HAS AN EMPTY SLOT
		const avatar = (name) => (tag && name === shown.bot.name ? tag : undefined);
		setPlayers({ top: { name: rated("clockTopName") || names.top, avatar: avatar(names.top) }, bottom: { name: rated("clockBottomName") || names.bottom, avatar: avatar(names.bottom) } });
		takenKey = null;
	}
	if (document.body.classList.contains("boardLeft")) { queueMicrotask(syncTaken); } // AFTER THIS FRAME'S draw/index.js HAS COUNTED THE TAKEN PIECES
}

/**
 * @description Writes the taken pieces when they changed. Each side shows the other colour's pieces it took (game.wTakenPieces are white's)
 */
function syncTaken() {
	const { game, chessInst } = require("../state/index.js");
	if (game.currPromotion || !game.wTakenPieces || !game.bTakenPieces) { return; } // WHILE PROMOTING THE ARRAYS ARE THE PICKER: THE ROWS KEEP THE LAST PIECES
	const bottomColor = game.viewColor || "w";
	const diff = require("../utils/index.js").materialDiff(chessInst.board()); // ABOVE 0: WHITE IS AHEAD
	const side = (color) => takenFor(color === "w" ? game.bTakenPieces : game.wTakenPieces, color === "w" ? diff : -diff);
	const bottom = side(bottomColor);
	const top = side(bottomColor === "w" ? "b" : "w");
	const key = JSON.stringify([top.urls, top.lead, bottom.urls, bottom.lead]);
	if (key === takenKey) { return; }
	takenKey = key;
	setTaken({ top: top.urls, bottom: bottom.urls, topLead: top.lead, bottomLead: bottom.lead });
}

module.exports = { playerNames, takenFor, setPlayers, setTaken, showPlayers, syncPlayers };

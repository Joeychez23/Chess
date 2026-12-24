/*
 *  openGames.js  --  chess frontend
 *	Home's Open Games Rows
 *	Builds each open game's row (board picture, opponent, whose move, settings, time left), puts your-move games first & swaps
 *	the rows in only once every board is drawn. Home-only helpers come in through `text`, the board drawer through `draw` & the
 *	document through `doc` so the tests can pass a fake
 *
 */

const { t, tn } = require("../../i18n/index.js"); // THE ROWS' WORDS IN THE PLAYER'S LANGUAGE (i18n/es/home.json)

/**
 * @description Whose move a game waits on, from the board's turn & the player's color
 * @param  {[object]} game [an open game: { game_board, player_color }]
 * @return {[string]} who ["you" | "them"; "them" when the server sent no board]
 */
function whoseMove(game) {
	return game.game_board && game.game_board.split(" ")[1] == game.player_color ? "you" : "them";
}

/**
 * @description Open games in the order Home lists them
 * @param  {[Array]} games [open games, newest last as the server sends them]
 * @return {[Array]} sorted [a new array: your-move games first, each group newest first]
 */
function sortOpenGames(games) {
	const newest = [...games].reverse();
	return [...newest.filter((g) => whoseMove(g) == "you"), ...newest.filter((g) => whoseMove(g) != "you")];
}

/**
 * @description Who a game is against
 * @param  {[object]} game [an open game]
 * @param  {[object]} levels [the bots by level, may be null]
 * @param  {[object]} text [{ botName }]
 * @return {[string]} who ["Chess Cards", the bot's name, "AI", the opponent's name or "Friend"]
 */
function gameWho(game, levels, text) {
	if (game.mode == "cards") { return "Chess Cards"; }
	if (game.ai) { return text.botName(levels, game.ai_level) || t("AI"); }
	return game.opponent_name || t("Friend");
}

/**
 * @description A game's settings line
 * @param  {[object]} game [an open game]
 * @param  {[object]} text [{ colorText }]
 * @return {[string]} meta ["AI 600 // You play white // C50 Italian Game"]
 */
function gameMeta(game, text) {
	const parts = [];
	if (game.ai && game.mode != "cards") { parts.push(t("AI {level}", { level: game.ai_level })); }
	parts.push(text.colorText(game.player_color, game.start_params));
	if (game.opening) { parts.push(`${game.opening.eco} ${game.opening.name}`); }
	return parts.join(" // ");
}

/**
 * @description Whose move a row says it is
 * @param  {[object]} game [an open game]
 * @return {[string]} turn ["Your move", "AI's move" or "Their move"]
 */
function turnText(game) {
	if (whoseMove(game) == "you") { return t("Your move"); }
	return game.ai ? t("AI's move") : t("Their move");
}

/**
 * @description The box head's count
 * @param  {[Array]} games [open games]
 * @return {[string]} count ["2 your move" when any wait on you, else "3 open"]
 */
function countText(games) {
	const n = games.filter((g) => whoseMove(g) == "you").length;
	if (n > 0) { return tn("{count} your move", "{count} your move", n, { count: n }); }
	return tn("{count} open", "{count} open", games.length, { count: games.length });
}

/**
 * @description Build one open game's row: a link to the game holding its board's canvas & its text, ending in a Continue game label the CSS shows only in a wide tile
 * @param  {[object]} doc [document]
 * @param  {[object]} game [an open game]
 * @param  {[object]} levels [the bots by level, may be null]
 * @param  {[object]} text [{ botName, colorText, timeLeftText }]
 * @return {[object]} built [{ row: the <li>, canvas: the board's <canvas>, still to draw }]
 */
function openGameRow(doc, game, levels, text) {
	const make = (tag, className, words) => {
		const node = doc.createElement(tag);
		node.classList.add(className);
		if (words !== undefined) { node.innerText = words; }
		return node;
	};
	const who = gameWho(game, levels, text);
	const row = doc.createElement("li");
	const link = make("a", "gameCard");
	if (whoseMove(game) == "you") { link.classList.add("yourMove"); }
	link.setAttribute("href", `/play/${encodeURIComponent(game.game_id)}`);
	const canvas = make("canvas", "gameThumb");
	canvas.setAttribute("role", "img");
	canvas.setAttribute("aria-label", t("Board of your game with {name}", { name: who }));
	const top = make("span", "gameTop");
	top.append(make("span", "openGameWho", who), make("span", "gameTurn", turnText(game)));
	const words = make("span", "gameText");
	words.append(top, make("span", "gameMeta", gameMeta(game, text)));
	if (game.move_deadline) { words.append(make("span", "gameClock", text.timeLeftText(game.move_deadline))); }
	words.append(make("span", "openGameGo", t("Continue game")));
	link.append(canvas, words);
	row.append(link);
	return { row, canvas };
}

/**
 * @description Fill Home's Open games box: every board is drawn before the rows go in, so a redraw never blanks the list
 * @param  {[object]} parts [{ doc, box: #games, list: #gameList, empty: #loadingDiv, count: #gamesCount, games, levels, text, draw: drawBoardPicture }]
 * @return {[Promise]} done [settles once the rows are in; a board that fails to draw leaves its row without a picture]
 */
async function renderOpenGames({ doc, box, list, empty, count, games, levels, text, draw }) {
	const built = sortOpenGames(games).map((game) => ({ game, ...openGameRow(doc, game, levels, text) }));
	await Promise.allSettled(built.filter(({ game }) => game.game_board).map(({ game, canvas }) => Promise.resolve().then(() => draw(canvas, game)))); // A draw that throws is a failed board, not a lost list
	list.replaceChildren(...built.map(({ row }) => row));
	box.dataset.state = games.length ? "list" : "empty";
	empty.hidden = games.length > 0;
	if (!games.length) { empty.innerText = t("None right now. A game you start shows up here with its board."); }
	count.innerText = countText(games);
	count.hidden = !games.length;
}

module.exports = { whoseMove, sortOpenGames, gameWho, gameMeta, turnText, countText, openGameRow, renderOpenGames };

/*
 *  continue.js  --  chess frontend
 *	Continue (Home)
 *	One line per open game: the opponent, whose turn, the move, the opening & the deadline, and Resume. Home fetches each game's
 *	full copy (GET /api/chess/game/:id) for the FEN; a game without one still gets its line, with no turn or move
 *
 */

const { t } = require("../../i18n/index.js");

/**
 * @description Is it the player's move? An AI game always waits on the player, a cards game counts as theirs too
 * @param  {[object]} full [a full game: game_board is a FEN, player_color "w" or "b"]
 * @return {[boolean]}
 */
export function yourTurn(full) {
	if (full.ai || full.mode === "cards") { return true; }
	return typeof full.game_board == "string" && full.game_board.split(" ")[1] === full.player_color; // No board (a failed load): not counted
}

/**
 * @description The move number, the FEN's sixth field
 * @param  {[object]} full [a full game]
 * @return {[number]}
 */
export function moveNumber(full) {
	return typeof full.game_board == "string" ? Number(full.game_board.split(" ")[5]) : NaN;
}

/**
 * @description The Continue lines: your-turn games first, the order otherwise kept
 * @param  {[[object]]} openGames [gameData.open_game_list]
 * @param  {[object]} fullById [game_id -> full game; a missing one gives no turn or move]
 * @param  {[function]} opponentText [summary -> "vs Ada"]
 * @param  {[function]} timeLeftText [move_deadline -> its text]
 * @return {[[object]]} [{ gameId, href, title, meta, turn }]
 */
export function gameLines(openGames, fullById, { opponentText, timeLeftText }) {
	const lines = openGames.map((game) => {
		const full = fullById[game.game_id];
		const turn = full ? yourTurn(full) : false;
		const meta = [];
		if (full) {
			if (game.mode === "cards" || full.mode === "cards") { meta.push(t("in progress")); }
			else { meta.push(turn ? t("your turn") : t("their turn")); }
			const move = moveNumber(full);
			if (Number.isFinite(move)) { meta.push(t("move {number}", { number: move })); }
		}
		if (game.opening) { meta.push([game.opening.eco, game.opening.name].filter(Boolean).join(" ")); }
		if (game.move_deadline) { meta.push(timeLeftText(game.move_deadline)); }
		return { gameId: game.game_id, href: `/play/${encodeURIComponent(game.game_id)}`, title: opponentText(game), meta: meta.join(" · "), turn };
	});
	return [...lines.filter((line) => line.turn), ...lines.filter((line) => !line.turn)];
}

/**
 * @description Draws the lines into the list. Built off-DOM, then swapped in one step (a socket redraw never shows a half list);
 * text goes in with innerText, so a name is never markup
 * @param  {[HTMLElement]} list [#gameList]
 * @param  {[[object]]} lines [gameLines()]
 */
export function drawGameLines(list, lines) {
	const make = (tag, className) => {
		const el = document.createElement(tag);
		if (className) { el.className = className; }
		return el;
	};
	const rows = lines.map((line) => {
		const li = make("li", "box ln");
		li.dataset.line = "game";
		li.dataset.gameId = line.gameId;
		li.setAttribute("tabindex", "-1");
		const head = make("button", "lnHead");
		head.setAttribute("type", "button");
		const title = make("span", "lnTitle");
		title.innerText = line.title;
		const meta = make("span", "lnMeta spec");
		meta.innerText = line.meta;
		head.append(title, meta);
		const act = make("div", "lnAct");
		const resume = make("a", "btn btnCream continueGame"); // continueGame: startGameLinks shows Loading while the game opens
		resume.href = line.href;
		resume.innerText = t("Resume");
		resume.setAttribute("aria-label", `${t("Resume")} ${line.title}`); // Several Resume links: each names its game
		act.append(resume);
		li.append(make("span", "lnNo spec"), head, act);
		return li;
	});
	list.replaceChildren(...rows);
}

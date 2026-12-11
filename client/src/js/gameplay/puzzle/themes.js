/*
 *  themes.js  --  chess frontend
 *	Puzzle Themes: Lichess's theme names & their labels, shared by /puzzles' theme list & Home's Puzzles box, & the link that opens /puzzles. No DOM
 *
 */

const { readRangeParam, THEMES } = require("./gauntlet.js"); // THEMES LIVES THERE: cardLine NAMES A CARD'S THEME

/**
 * @description The puzzles page for a mode, range & theme
 * @param  {[object]} settings [{ mode: "unlimited" | left out for a gauntlet, range: "1400-1600", theme: a name from THEMES }]
 * @return {[string]} href ["/puzzles?mode=unlimited&range=1400-1600&theme=fork", each one only when set & known]
 */
function puzzlesHref({ mode, range, theme } = {}) {
	const params = new URLSearchParams();
	if (mode === "unlimited") { params.set("mode", mode); }
	if (readRangeParam(range) !== null) { params.set("range", range); }
	if (THEMES.some(function ([name]) { return name === theme; })) { params.set("theme", theme); }
	const query = params.toString();
	return query ? `/puzzles?${query}` : "/puzzles";
}

module.exports = { THEMES, puzzlesHref };

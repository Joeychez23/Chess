/*
 *  themes.js  --  chess frontend
 *	Puzzle Themes: Lichess's theme names & their labels, shared by /puzzles' theme list & Home's Puzzles box, & the link that opens /puzzles. No DOM
 *
 */

const { readRangeParam } = require("./gauntlet.js");

const THEMES = [ // LICHESS'S NAMES & THEIR LABELS, IN THE ORDER OF THE THEME LIST
	["mateIn1", "Mate in 1"], ["mateIn2", "Mate in 2"], ["mateIn3", "Mate in 3"], ["fork", "Fork"], ["pin", "Pin"], ["skewer", "Skewer"],
	["discoveredAttack", "Discovered attack"], ["sacrifice", "Sacrifice"], ["hangingPiece", "Hanging piece"], ["opening", "Opening"],
	["middlegame", "Middlegame"], ["endgame", "Endgame"],
];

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

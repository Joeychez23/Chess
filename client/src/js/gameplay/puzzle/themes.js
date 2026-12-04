/*
 *  themes.js  --  chess frontend
 *	Puzzle Themes: Lichess's theme names & their labels, shared by /puzzles' theme list & Home's Puzzles box. No DOM
 *
 */

const THEMES = [ // LICHESS'S NAMES & THEIR LABELS, IN THE ORDER OF THE THEME LIST
	["mateIn1", "Mate in 1"], ["mateIn2", "Mate in 2"], ["mateIn3", "Mate in 3"], ["fork", "Fork"], ["pin", "Pin"], ["skewer", "Skewer"],
	["discoveredAttack", "Discovered attack"], ["sacrifice", "Sacrifice"], ["hangingPiece", "Hanging piece"], ["opening", "Opening"],
	["middlegame", "Middlegame"], ["endgame", "Endgame"],
];

/**
 * @description The puzzles page for a theme
 * @param  {[string]} theme [a name from THEMES, "" for any]
 * @return {[string]} href ["/puzzles?theme=fork", "/puzzles" for "" or a name not in THEMES]
 */
function puzzlesHref(theme) {
	return THEMES.some(function ([name]) { return name === theme; }) ? `/puzzles?theme=${encodeURIComponent(theme)}` : "/puzzles";
}

module.exports = { THEMES, puzzlesHref };

/*
 *  gauntlet.js  --  chess frontend
 *	Gauntlet Rules
 *	The rules /puzzles, Home & the profile share with no DOM: rating ranges & lengths, a card's line, a box's word, how long an
 *	unsaved card lasts & unlimited's move check. The server decides every gauntlet box; these only name & show them
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const RANGE_MINS = Array.from({ length: 12 }, (_, i) => 600 + 200 * i); // 600 ... 2800, EACH RANGE 200 WIDE
const LENGTHS = [5, 10, 25, 50];
const DEFAULT_MIN = 1400;
const DEFAULT_LENGTH = 10;
const KEEP_DAYS = 21; // AN UNSAVED CARD EXPIRES THIS LONG AFTER IT'S FINISHED
const DAY = 24 * 60 * 60 * 1000;
const THEMES = [ // LICHESS'S NAMES & THEIR LABELS, IN THE ORDER OF THE THEME LIST
	["mateIn1", "Mate in 1"], ["mateIn2", "Mate in 2"], ["mateIn3", "Mate in 3"], ["fork", "Fork"], ["pin", "Pin"], ["skewer", "Skewer"],
	["discoveredAttack", "Discovered attack"], ["sacrifice", "Sacrifice"], ["hangingPiece", "Hanging piece"], ["opening", "Opening"],
	["middlegame", "Middlegame"], ["endgame", "Endgame"],
];

/* ---------------------------------------------------------------- */
// Ranges
/* ---------------------------------------------------------------- */
/**
 * @description A range's name in the lists & on cards
 * @param  {[number]} min [a RANGE_MINS value]
 * @param  {[function]} t [the language's t]
 * @return {[string]} label ["Under 800", "2800+", else "1400-1600"]
 */
function rangeLabel(min, t) {
	if (min === RANGE_MINS[0]) { return t("Under {max}", { max: min + 200 }); }
	if (min === RANGE_MINS[RANGE_MINS.length - 1]) { return `${min}+`; }
	return rangeParam(min);
}

/**
 * @description A range as a query string writes it
 * @param  {[number]} min
 * @return {[string]} range ["1400-1600"]
 */
function rangeParam(min) {
	return `${min}-${min + 200}`;
}

/**
 * @description A range read back from a query string
 * @param  {[any]} text ["1400-1600"]
 * @return {[number|null]} min [null for anything that isn't one of the ranges]
 */
function readRangeParam(text) {
	const match = /^([1-9]\d*)-([1-9]\d*)$/.exec(typeof text === "string" ? text : "");
	if (!match) { return null; }
	const min = Number(match[1]);
	return RANGE_MINS.includes(min) && Number(match[2]) === min + 200 ? min : null;
}

/* ---------------------------------------------------------------- */
// Cards & boxes
/* ---------------------------------------------------------------- */
/**
 * @description A card's or gauntlet's name: its theme & range
 * @param  {[object]} card [{ theme: string | null, min }]
 * @param  {[function]} t [the language's t]
 * @return {[string]} line ["Fork · 1400-1600", "Any theme · Under 800"]
 */
function cardLine(card, t) {
	const theme = THEMES.find(([name]) => name === card.theme);
	return `${theme ? t(theme[1]) : t("Any theme")} · ${rangeLabel(card.min, t)}`;
}

/**
 * @description A box's result in a word, for its aria-label
 * @param  {[string]} result ["solved" | "missed" | "forfeited", undefined when not played]
 * @return {[string]} word
 */
function boxWord(result) {
	return ["solved", "missed", "forfeited"].includes(result) ? result : "not played";
}

/**
 * @description Whole days an unsaved card has left
 * @param  {[object]} card [{ completedAt (ms), saved }]
 * @param  {[number]} now [ms]
 * @return {[number|null]} days [0 at or past the end, null when saved]
 */
function daysLeft(card, now) {
	if (card.saved) { return null; }
	return Math.min(KEEP_DAYS, Math.max(0, Math.ceil((card.completedAt + KEEP_DAYS * DAY - now) / DAY))); // UP, SO ITS LAST DAY READS 1 NOT 0; A CLOCK BEHIND NEVER SHOWS 22
}

/**
 * @description Where a forfeited run stopped
 * @param  {[object]} card [{ boxes }]
 * @return {[number|null]} box [the first forfeited box, counted from 1; null when none]
 */
function forfeitedAt(card) {
	const i = card.boxes.indexOf("forfeited");
	return i < 0 ? null : i + 1;
}

/* ---------------------------------------------------------------- */
// Unlimited
/* ---------------------------------------------------------------- */
/**
 * @description A move checked against a puzzle's solution, answered as the server's move route answers
 * @param  {[array]} solution [the puzzle's UCI moves, the opponent's first]
 * @param  {[number]} ply [the player's move's index in solution]
 * @param  {[object]} move [{ from, to, promotion? }]
 * @return {[object]} { status: 200, correct: true, reply, done } | { status: 200, correct: false, best }
 */
function practiceAnswer(solution, ply, move) {
	// shortcut: another checkmate isn't accepted in practice, check with chess.js if players report it
	if (move.from + move.to + (move.promotion || "") !== solution[ply]) { return { status: 200, correct: false, best: solution[ply] }; }
	return { status: 200, correct: true, reply: solution[ply + 1] ?? null, done: ply + 1 >= solution.length };
}

module.exports = { RANGE_MINS, LENGTHS, DEFAULT_MIN, DEFAULT_LENGTH, THEMES, rangeLabel, rangeParam, readRangeParam, cardLine, boxWord, daysLeft, forfeitedAt, practiceAnswer };

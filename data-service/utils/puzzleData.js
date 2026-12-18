/*
 *  puzzleData.js  --  data service
 *	Puzzle Rows (#134)
 *  Turns a row of Lichess's puzzle CSV into a puzzle and the puzzle_db items scripts/importPuzzles.js writes: one puzzle item
 *  (p#<id> / p) and one pick item per rating band and per band & theme (b#<band>[#<theme>] / <8 hex>#<id>), so a random key picks a puzzle
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { createHash, randomInt } = require("node:crypto");
const { validateFen } = require("chess.js");

const THEMES = ["mateIn1", "mateIn2", "mateIn3", "fork", "pin", "skewer", "discoveredAttack", "sacrifice", "hangingPiece", "opening", "middlegame", "endgame"];
const MIN_BAND = 600;
const MAX_BAND = 2800;
const PER_BAND = 2500;
const PUZZLE_ID = /^[A-Za-z0-9]{4,8}$/;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const COLUMNS = 10; // AT LEAST: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags. LICHESS ADDS COLUMNS AT THE END (DailyDate)
const DIGITS = /^\d+$/; // Number() alone would take "1e3", "0x10" and "" (as 0)
const RANGE_MINS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800]; // A GAUNTLET'S OR UNLIMITED'S 200 POINT RANGES, max = min + 200
const LENGTHS = [5, 10, 25, 50]; // A GAUNTLET'S BOXES
const FIRST_KEY = "00000000"; // THE LOWEST PICK KEY: A BAND READ FROM HERE STARTS AT ITS BEGINNING

/**
 * @description A copy of a list in random order (Fisher-Yates)
 * @param  {[array]} list [any list]
 * @return {[array]} shuffled [a new array]
 */
function shuffle(list) {
	const copy = [...list];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/**
 * @description The 50 point band a rating falls in, 600 to 2800
 * @param  {[number]} rating [a puzzle's rating]
 * @return {[number]} band [600, 650, ... 2800]
 */
function bandOf(rating) {
	return Math.min(MAX_BAND, Math.max(MIN_BAND, Math.floor(rating / 50) * 50));
}

/**
 * @description The start of a puzzle's pick key, and the whole pick key before #607
 * @param  {[string]} id [puzzle id]
 * @return {[string]} hash [first 8 hex characters of sha256(id)]
 */
function pickHash(id) {
	return createHash("sha256").update(id).digest("hex").slice(0, 8);
}

/**
 * @description A puzzle's sort key in its bands: the same id always gets the same key, so running the import twice writes the same items.
 *  The id makes it unique, since two puzzles of a band can share the hash's 8 hex characters (#607)
 * @param  {[string]} id [puzzle id]
 * @return {[string]} key [pickHash(id), "#", id]
 */
function pickKey(id) {
	return `${pickHash(id)}#${id}`;
}

/**
 * @description The smallest key after a puzzle's pick key: a band read from here starts at the next puzzle
 * @param  {[string]} id [puzzle id]
 * @return {[string]} key [pickKey(id), "#"]
 */
function pickKeyAfter(id) {
	return `${pickKey(id)}#`; // PUZZLE_ID IS LETTERS AND DIGITS, ALL AFTER "#"
}

/**
 * @description A band item's partition key
 * @param  {[number]} band [from bandOf]
 * @param  {[string]} theme [optional, one of THEMES]
 * @return {[string]} key ["b#1500" or "b#1500#fork"]
 */
function bandKey(band, theme) {
	return theme ? `b#${band}#${theme}` : `b#${band}`;
}

/**
 * @description The 50 point bands a 200 point range reads. 600 also holds every puzzle under 600 and 2800 every one above
 * @param  {[number]} min [one of RANGE_MINS]
 * @return {[array]} bands [[1400, 1450, 1500, 1550], [2800] for 2800]
 */
function rangeBands(min) {
	return [min, min + 50, min + 100, min + 150].filter((band) => band <= MAX_BAND);
}

/**
 * @description Whether a range from a request is one of the offered ones
 * @param  {[number]} min
 * @param  {[number]} max
 * @return {[boolean]} valid [both integers, min in RANGE_MINS, max == min + 200]
 */
function validRange(min, max) {
	return Number.isInteger(min) && Number.isInteger(max) && RANGE_MINS.includes(min) && max === min + 200;
}

/**
 * @description One CSV line to a puzzle. Lichess's columns hold no quoted commas, so a plain split is enough
 * @param  {[string]} line [one line of lichess_db_puzzle.csv]
 * @return {[object]} puzzle [{ id, fen, moves, rating, rd, popularity, plays, themes, url }, or null for the header or a row that can't be used]
 */
function parseRow(line) {
	const columns = line.trim().split(",");
	if (columns.length < COLUMNS) { return null; }
	const [id, fen, moveText, rating, rd, popularity, plays, themeText, url] = columns;
	const moves = moveText.split(" ");
	const numberText = [rating, rd, popularity, plays];
	const numbers = numberText.map(Number);
	if (!PUZZLE_ID.test(id) || moves.length < 2 || moves.length % 2 || !moves.every((move) => UCI.test(move))) { return null; }
	if (!numberText.every((text) => DIGITS.test(text)) || numbers[0] <= 0 || !url.startsWith("https://lichess.org/")) { return null; }
	if (!validateFen(fen).ok) { return null; }
	return { id, fen, moves, rating: numbers[0], rd: numbers[1], popularity: numbers[2], plays: numbers[3], themes: [...new Set(themeText.split(" ").filter((theme) => THEMES.includes(theme)))], url };
}

/**
 * @description Sorts a band most popular first (then most played) and cuts it
 * @param  {[array]} puzzles [one band's puzzles]
 * @param  {[number]} perBand [how many to keep]
 * @return {[array]} puzzles [the best perBand]
 */
function cut(puzzles, perBand) {
	return puzzles.sort((a, b) => b.popularity - a.popularity || b.plays - a.plays).slice(0, perBand);
}

/**
 * @description Adds a puzzle to its band. A band is only cut once it holds twice perBand, so the whole file never sits in memory
 * @param  {[Map]} kept [band -> puzzles]
 * @param  {[object]} puzzle [from parseRow]
 * @param  {[number]} perBand [how many each band keeps]
 */
function keepBest(kept, puzzle, perBand = PER_BAND) {
	const band = bandOf(puzzle.rating);
	const puzzles = kept.get(band) || [];
	puzzles.push(puzzle);
	kept.set(band, puzzles.length > 2 * perBand ? cut(puzzles, perBand) : puzzles);
}

/**
 * @description The final cut of every band
 * @param  {[Map]} kept [band -> puzzles, from keepBest]
 * @param  {[number]} perBand [how many each band keeps]
 * @return {[array]} puzzles [every band's best, flat]
 */
function finish(kept, perBand = PER_BAND) {
	return [...kept.values()].flatMap((puzzles) => cut(puzzles, perBand));
}

/**
 * @description A puzzle's DynamoDB items: the puzzle, its band's pick item and one pick item per theme
 * @param  {[object]} puzzle [from parseRow]
 * @return {[array]} items [attribute-value form]
 */
function puzzleItems(puzzle) {
	const item = {
		pk: { S: `p#${puzzle.id}` }, sk: { S: "p" }, fen: { S: puzzle.fen }, moves: { S: puzzle.moves.join(" ") },
		rating: { N: `${puzzle.rating}` }, rd: { N: `${puzzle.rd}` }, url: { S: puzzle.url }
	};
	if (puzzle.themes.length) { item.themes = { S: puzzle.themes.join(" ") }; }
	const band = bandOf(puzzle.rating);
	const pick = (pk) => ({ pk: { S: pk }, sk: { S: pickKey(puzzle.id) }, id: { S: puzzle.id } });
	return [item, pick(bandKey(band)), ...puzzle.themes.map((theme) => pick(bandKey(band, theme)))];
}

/**
 * @description When the next write may go so that no second ever holds more than rate items: a stall gives no credit to spend as a burst
 * @param  {[array]} recent [{ at, count } of the sends of the last second, oldest first]
 * @param  {[number]} count [items in the next send, at most rate]
 * @param  {[number]} rate [items a second]
 * @param  {[number]} now [ms]
 * @return {[number]} at [ms, now or later]
 */
function nextSendAt(recent, count, rate, now) {
	let total = count + recent.reduce((sum, send) => sum + (send.at > now - 1000 ? send.count : 0), 0);
	let at = now;
	for (const send of recent) {
		if (total <= rate) { break; }
		if (send.at > now - 1000) { total -= send.count; at = send.at + 1000; }
	}
	return at;
}

module.exports = { THEMES, LENGTHS, FIRST_KEY, shuffle, rangeBands, validRange, MAX_BAND, PUZZLE_ID, bandOf, pickHash, pickKey, pickKeyAfter, bandKey, parseRow, keepBest, finish, puzzleItems, nextSendAt };

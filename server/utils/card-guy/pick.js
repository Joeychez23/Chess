/*
 *  pick.js  --  chess server
 *	Card Guy: the pick
 *  The level weakens Card Guy here: the low levels overlook plain moves (as noticedMove does, a capture, check or promotion 3 times less often), every level under 2400 misjudges scores by some noise.
 *  Then the best total wins, unless a favourite card is close enough to it.
 *
 */

const { noticeFor, sees } = require("../ai.js");

// A favourite card this close to the best total is played instead (cp)
const FLAIR_MARGIN = 60;
// From this level up the scores aren't misjudged
const FULL_SIGHT = 2400;

/**
 * @description A normal random number (mean 0, deviation 1) from two uniform ones (Box-Muller)
 */
function normal(rng) {
	return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/**
 * @description Whether Card Guy sees a candidate: card candidates always, plain moves by the level's overlook rule
 * @param  {[object]} candidate [{ plain, standsOut }]
 * @param  {[number]} notice [the level's chance to see a move, from noticeFor]
 * @param  {[function]} rng [() => a number in 0 - 1, seeded]
 * @return {[boolean]} seen
 */
function noticed(candidate, notice, rng) {
	return !candidate.plain || sees(notice, candidate.standsOut, rng);
}

/**
 * @description The one candidate seen when every one was overlooked: a random plain move, or a random candidate when
 * there is no plain move
 * @param  {[array]} scored [the scored candidates]
 * @param  {[function]} rng [() => a number in 0 - 1, seeded]
 * @return {[object]} candidate
 */
function seenAnyway(scored, rng) {
	const moves = scored.filter((c) => c.plain);
	const from = moves.length ? moves : scored;
	return from[Math.floor(rng() * from.length)];
}

/**
 * @description The judged candidate with the highest total (the first one on a tie)
 * @param  {[array]} list [{ c, total }, at least one]
 * @return {[object]} best
 */
function top(list) {
	return list.reduce((best, x) => (x.total > best.total ? x : best));
}

/**
 * @description Picks Card Guy's action from the scored candidates
 * @param  {[array]} scored [{ action, total, plain, standsOut, favourite }, at least one]
 * @param  {[number]} level [the game's level, 600 - 3200]
 * @param  {[function]} rng [() => a number in 0 - 1, seeded]
 * @return {[object]} action
 */
function pick(scored, level, rng) {
	const notice = noticeFor(level);
	const sigma = Math.max(0, (FULL_SIGHT - level) / 4);
	let seen = notice === null ? scored : scored.filter((c) => noticed(c, notice, rng));
	// It always sees one: a move
	if (!seen.length) {
		seen = [seenAnyway(scored, rng)];
	}
	const judged = seen.map((c) => ({ c, total: c.total + (sigma ? normal(rng) * sigma : 0) }));
	const best = top(judged);
	// Never one outside the margin
	const flair = judged.filter((x) => x.c.favourite && x.total >= best.total - FLAIR_MARGIN);
	return (flair.length ? top(flair) : best).c.action;
}

module.exports = { pick, FLAIR_MARGIN };

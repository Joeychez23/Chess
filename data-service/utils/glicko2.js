/*
 *  glicko2.js  --  data service
 *	Puzzle Rating (Glicko-2)
 *  Every signed-in player has a puzzle rating on their user_db row, starting at 1500 / RD 350 / volatility 0.06.
 *  Each puzzle attempt is one rating period against the puzzle's own rating (Glickman, "Example of the Glicko-2 system", 2012)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const START = { rating: 1500, rd: 350, vol: 0.06 };
const TAU = 0.5; // HOW FAST THE VOLATILITY MAY CHANGE (GLICKMAN SUGGESTS 0.3 TO 1.2)
const MIN_RD = 45; // KEEPS A SETTLED RATING MOVING
const MAX_RD = 350;
const PROVISIONAL_RD = 110; // A RATING SHOWS "?" WHILE ITS RD IS ABOVE THIS
const MIN_RATING = 100;
const SCALE = 173.7178; // GLICKO-2'S RATING SCALE FACTOR, 400 / ln(10)
const EPSILON = 0.000001;

/* ---------------------------------------------------------------- */
// Rate
/* ---------------------------------------------------------------- */
/**
 * @description A player's rating after one Glicko-2 rating period (steps 1 to 8 of Glickman's paper), unrounded and unclamped
 * @param  {[object]} player [{ rating, rd, vol } before the period]
 * @param  {[array]} results [[{ rating, rd, score }], score 1 a win, 0.5 a draw, 0 a loss; empty only grows the RD]
 * @return {[object]} rating [{ rating, rd, vol }]
 */
function rate(player, results) {
	const mu = (player.rating - 1500) / SCALE;
	const phi = player.rd / SCALE;
	if (!results.length) { return { rating: player.rating, rd: Math.sqrt(phi * phi + player.vol * player.vol) * SCALE, vol: player.vol }; }

	let vInverse = 0;
	let sum = 0;
	for (const r of results) {
		const muJ = (r.rating - 1500) / SCALE;
		const phiJ = r.rd / SCALE;
		const g = 1 / Math.sqrt(1 + 3 * phiJ * phiJ / (Math.PI * Math.PI));
		const e = 1 / (1 + Math.exp(-g * (mu - muJ)));
		vInverse += g * g * e * (1 - e);
		sum += g * (r.score - e);
	}
	const v = 1 / vInverse;
	const delta = v * sum;

	// STEP 5: THE NEW VOLATILITY, BY THE ILLINOIS ALGORITHM
	const a = Math.log(player.vol * player.vol);
	const f = (x) => {
		const ex = Math.exp(x);
		const d = phi * phi + v + ex;
		return ex * (delta * delta - phi * phi - v - ex) / (2 * d * d) - (x - a) / (TAU * TAU);
	};
	let A = a;
	let B;
	if (delta * delta > phi * phi + v) {
		B = Math.log(delta * delta - phi * phi - v);
	} else {
		let k = 1;
		while (f(a - k * TAU) < 0) { k++; }
		B = a - k * TAU;
	}
	let fA = f(A);
	let fB = f(B);
	while (Math.abs(B - A) > EPSILON) {
		const C = A + (A - B) * fA / (fB - fA);
		const fC = f(C);
		if (fC * fB <= 0) { A = B; fA = fB; } else { fA = fA / 2; }
		B = C;
		fB = fC;
	}
	const vol = Math.exp(A / 2);

	const phiStar = Math.sqrt(phi * phi + vol * vol);
	const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
	const muNew = mu + phiNew * phiNew * sum;
	return { rating: muNew * SCALE + 1500, rd: phiNew * SCALE, vol };
}

/* ---------------------------------------------------------------- */
// Rate Puzzle
/* ---------------------------------------------------------------- */
/**
 * @description A player's puzzle rating after one attempt, ready to save
 * @param  {[object]} player [{ rating, rd, vol }, readPuzzleRating]
 * @param  {[object]} puzzle [{ rating, rd }]
 * @param  {[boolean]} solved [whether the player solved it]
 * @return {[object]} rating [the player's own { rating, rd, vol } when the puzzle's rating or rd is not a finite number, else { rating } rounded & at least MIN_RATING, { rd } in [MIN_RD, MAX_RD] to 2 decimals, { vol } to 6 decimals]
 */
function ratePuzzle(player, puzzle, solved) {
	// A PUZZLE WITH NO USABLE RATING WOULD SAVE NaN; IT COUNTS AS NO GAME
	if (!Number.isFinite(puzzle.rating) || !Number.isFinite(puzzle.rd)) { return { rating: player.rating, rd: player.rd, vol: player.vol }; }
	const out = rate(player, [{ rating: puzzle.rating, rd: puzzle.rd, score: solved ? 1 : 0 }]);
	return {
		rating: Math.max(MIN_RATING, Math.round(out.rating)),
		rd: Math.round(Math.min(MAX_RD, Math.max(MIN_RD, out.rd)) * 100) / 100,
		vol: Math.round(out.vol * 1e6) / 1e6
	};
}

/* ---------------------------------------------------------------- */
// Read Puzzle Rating
/* ---------------------------------------------------------------- */
/**
 * @description A player's puzzle rating from their user_db row
 * @param  {[object]} userData [user item, rows from before puzzles have none yet]
 * @return {[object]} rating [{ rating, rd, vol, attempts }, the start for a missing or damaged field]
 */
function readPuzzleRating(userData) {
	const read = (field, fallback, positive) => {
		const n = Number(userData?.[field]?.N);
		return Number.isFinite(n) && (!positive || n > 0) ? n : fallback;
	};
	return {
		rating: read("puzzle_rating", START.rating),
		rd: read("puzzle_rd", START.rd, true), // AN RD OR VOLATILITY OF 0 OR LESS IS DAMAGED (A VOL OF 0 WOULD STICK FOREVER)
		vol: read("puzzle_vol", START.vol, true),
		attempts: read("puzzle_attempts", 0)
	};
}

/**
 * @description What the client shows for a puzzle rating: "1520?" while it's provisional
 * @param  {[object]} rating [{ rating, rd, attempts }]
 * @return {[object]} summary [{ rating, provisional, attempts }]
 */
function puzzleSummary(rating) {
	return { rating: rating.rating, provisional: rating.rd > PROVISIONAL_RD, attempts: rating.attempts };
}


module.exports = { rate, ratePuzzle, readPuzzleRating, puzzleSummary, START, TAU, MIN_RD, MAX_RD, PROVISIONAL_RD, MIN_RATING };

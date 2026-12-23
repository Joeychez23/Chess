/*
 *  explorer.js  --  chess server
 *	Opening Explorer
 *  Asks Lichess's opening explorer for a position's games & moves, one request at a time for the whole server, and
 *  keeps the answers in memory and in the data service so a position is asked once. Requests start at least 3 seconds apart, a 429
 *  waits a minute or its Retry-After, a refused token turns the explorer off for ten minutes, a refused position has no games,
 *  a position no game can have is answered no games without asking
 *
 */

const { createHash } = require("node:crypto");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const DATABASES = ["lichess", "masters"];
const MAX_MOVES = 12; // MOVES KEPT PER POSITION
const MAX_CACHED = 5000; // POSITIONS KEPT IN MEMORY; THE ONE UNUSED THE LONGEST IS DROPPED FIRST
const MAX_WAITING = 10; // KEYS WAITING FOR LICHESS BEHIND THE ONE IN FLIGHT
const BACKOFF_MS = 60000; // ms LICHESS IS NOT ASKED AFTER A 429, AT LEAST: ITS API DOCS SAY A MINUTE, SOME LIMITS LONGER (Retry-After, WAITED UP TO TOKEN_OFF_MS)
const TOKEN_OFF_MS = 600000; // ms LICHESS IS NOT ASKED AFTER A 401
const TIMEOUT_MS = 5000; // ms A LICHESS REQUEST MAY TAKE
const FAIL_WAIT_MS = 10000; // ms LICHESS IS NOT ASKED AFTER A TIMEOUT, A 5xx OR AN ANSWER THAT CAN'T BE READ: A REQUEST THAT TIMED OUT MAY STILL BE RUNNING THERE
// ms FROM THE START OF ONE LICHESS REQUEST TO THE START OF THE NEXT: 20 A MINUTE. Lichess publishes no number & sends none in its headers. 20 a minute was
// reported as its limit (lila issue 22224, October 2026) & was then raised to one it didn't state. Lower the gap only on a published number
const MIN_GAP_MS = 3000;
const SAN = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$/; // A MOVE AS LICHESS WRITES IT, NOTHING ELSE IS KEPT
const START_COUNTS = { q: 1, r: 2, b: 2, n: 2 }; // A SIDE'S PIECES BESIDE ITS KING & PAWNS, ANY MORE ARE PROMOTED PAWNS

/* ---------------------------------------------------------------- */
// Answers
/* ---------------------------------------------------------------- */

/**
 * @description The cache key of a position in a database; the move counters don't change the answer
 * @param  {[string]} db [lichess | masters]
 * @param  {[string]} fen [the position]
 * @return {[string]} key ["explorer-" + 64 hex characters]
 */
function explorerKey(db, fen) {
	const position = String(fen).trim().split(/\s+/).slice(0, 4).join(" ");
	return "explorer-" + createHash("sha256").update(`${db}|${position}`).digest("hex");
}

const count = (n) => {
	if (!Number.isSafeInteger(n) || n < 0) { throw new Error("explorer: bad count"); }
	return n;
};

/**
 * @description The part of Lichess's answer that is kept. Throws on an answer that isn't the expected shape
 * @param  {[object]} body [Lichess's JSON answer]
 * @return {[object]} data [{ white, draws, black, moves: [{ san, white, draws, black }] }, at most MAX_MOVES moves]
 */
function trimAnswer(body) {
	if (!body || !Array.isArray(body.moves)) { throw new Error("explorer: no moves"); }
	return {
		white: count(body.white),
		draws: count(body.draws),
		black: count(body.black),
		moves: body.moves.slice(0, MAX_MOVES).map((move) => {
			if (typeof move?.san !== "string" || move.san.length < 2 || move.san.length > 8 || !SAN.test(move.san)) {
				throw new Error("explorer: bad san");
			}
			return { san: move.san, white: count(move.white), draws: count(move.draws), black: count(move.black) };
		}),
	};
}

/**
 * @description Could each side's pieces come from the standard start: at most 8 pawns, & no more extra pieces than missing pawns?
 * The analysis board can set up 9 queens beside 8 pawns, no game has them
 * @param  {[string]} fen [a legal FEN]
 * @return {[boolean]}
 */
function possibleMaterial(fen) {
	const placement = fen.split(" ")[0];
	return [placement.replace(/[A-Z]/g, ""), placement.replace(/[a-z]/g, "").toLowerCase()].every((side) => {
		const held = (piece) => side.split(piece).length - 1;
		const extra = Object.entries(START_COUNTS).reduce((sum, [piece, start]) => sum + Math.max(0, held(piece) - start), 0);
		return held("p") + extra <= 8;
	});
}

const noGames = () => ({ white: 0, draws: 0, black: 0, moves: [] }); // THE ANSWER FOR A POSITION LICHESS REFUSES OR NO GAME CAN HAVE, A NEW ONE EACH TIME

/* ---------------------------------------------------------------- */
// Explorer
/* ---------------------------------------------------------------- */

/**
 * @description A new explorer with an empty memory cache
 * @param  {[function]} fetch [the fetch to ask Lichess with, a fake in tests]
 * @param  {[string]} token [Lichess personal token, "" = off]
 * @param  {[string]} userAgent [User-Agent sent to Lichess]
 * @param  {[function]} now [ms clock, a fake in tests]
 * @param  {[function]} load [key -> Promise<data | null>, may reject]
 * @param  {[function]} save [(key, data) -> Promise, may reject]
 * @param  {[number]} maxCached [positions kept in memory, smaller in tests]
 * @param  {[function]} sleep [ms -> Promise resolved after that long, a fake in tests]
 * @return {[object]} [{ lookup }]
 */
function createExplorer({ fetch, token, userAgent, now = Date.now, load, save, maxCached = MAX_CACHED,
	sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
	const memory = new Map(); // key -> data
	const pending = new Map(); // key -> Promise<answer>, SO THE SAME KEY IS ASKED ONCE
	let queue = Promise.resolve(); // THE LICHESS REQUESTS, ONE AFTER THE OTHER; NEVER REJECTS
	let queued = 0; // KEYS WAITING FOR LICHESS, THE ONE IN FLIGHT INCLUDED
	let backoffUntil = 0;
	let offUntil = 0;
	let lastStart = -Infinity; // WHEN THE LAST LICHESS REQUEST STARTED

	function remember(key, data) {
		memory.delete(key); // USED, SO IT MOVES TO THE END: THE Map KEEPS THE ORDER KEYS WERE ADDED IN
		memory.set(key, data);
		if (memory.size > maxCached) { memory.delete(memory.keys().next().value); }
	}

	async function ask(db, fen, key) {
		if (now() < offUntil) { return { state: "off" }; }
		if (now() < backoffUntil) { return { state: "busy" }; }
		try {
			const wait = Math.min(lastStart + MIN_GAP_MS - now(), MIN_GAP_MS); // NEVER LONGER THAN THE GAP, EVEN IF THE CLOCK STEPPED BACK
			if (wait > 0) { await sleep(wait); }
			lastStart = now();
			const variant = db === "lichess" ? "&variant=standard" : "";
			const url = `https://explorer.lichess.org/${db}?fen=${encodeURIComponent(fen)}&moves=${MAX_MOVES}&topGames=0&recentGames=0${variant}`;
			const res = await fetch(url, {
				headers: { Authorization: `Bearer ${token}`, "User-Agent": userAgent },
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
			if (!res.ok) { res.body?.cancel().catch(() => {}); } // AN UNREAD BODY HOLDS ITS CONNECTION
			if (res.status === 429) {
				const retryAfter = Number(res.headers.get("retry-after")) * 1000 || 0; // SECONDS; MISSING OR A DATE = 0
				const pause = Math.min(Math.max(BACKOFF_MS, retryAfter), TOKEN_OFF_MS);
				backoffUntil = now() + pause;
				console.log(`LICHESS EXPLORER 429, WAITING ${Math.ceil(pause / 1000)}s`);
				return { state: "busy" };
			}
			if (res.status === 401) {
				offUntil = now() + TOKEN_OFF_MS;
				console.log("LICHESS TOKEN REFUSED");
				return { state: "off" };
			}
			if (res.status === 400 || res.status === 422) { // LICHESS REFUSED THE POSITION ITSELF, NOT AN OUTAGE: NO GAMES, KEPT IN MEMORY ONLY
				const data = noGames();
				remember(key, data);
				return { state: "ok", data };
			}
			if (!res.ok) { throw new Error(`explorer: ${res.status}`); }
			const data = trimAnswer(await res.json());
			remember(key, data);
			Promise.resolve().then(() => save(key, data)).catch((err) => console.log(`EXPLORER CACHE FAILED: ${err?.message}`));
			return { state: "ok", data };
		} catch {
			backoffUntil = now() + FAIL_WAIT_MS; // A TIMEOUT, A NETWORK ERROR, A 5xx, A BODY THAT ISN'T JSON OR ISN'T THE EXPECTED SHAPE
			return { state: "busy" };
		}
	}

	async function find(db, fen, key) {
		let data = null;
		try {
			const saved = await load(key);
			data = saved ? trimAnswer(saved) : null; // CHECKED AGAIN: A DAMAGED SAVED ANSWER IS A MISS
		} catch (err) {
			console.log(`EXPLORER CACHE FAILED: ${err?.message}`);
		}
		if (data) {
			remember(key, data);
			return { state: "ok", data };
		}
		if (queued > MAX_WAITING) { return { state: "busy" }; } // THE ONE IN FLIGHT + MAX_WAITING BEHIND IT
		queued++;
		const answer = queue.then(() => ask(db, fen, key)).catch(() => ({ state: "busy" })).finally(() => { queued--; }); // NEVER REJECTS: A REJECTED queue WOULD REFUSE EVERY LATER POSITION
		queue = answer;
		return answer;
	}

	/**
	 * @description The explorer's answer for a position; never rejects. A position no game can have is answered no games without asking,
	 * even when the explorer is off
	 * @param  {[string]} db [lichess | masters]
	 * @param  {[string]} fen [the position]
	 * @return {[object]} [{ state: "ok", data } | { state: "busy" } | { state: "off" }]
	 */
	function lookup(db, fen) {
		if (!possibleMaterial(fen)) { return Promise.resolve({ state: "ok", data: noGames() }); }
		if (!token) { return Promise.resolve({ state: "off" }); }
		const key = explorerKey(db, fen);
		if (memory.has(key)) {
			const data = memory.get(key);
			remember(key, data);
			return Promise.resolve({ state: "ok", data });
		}
		if (!pending.has(key)) {
			const answer = find(db, fen, key).catch(() => ({ state: "busy" }));
			pending.set(key, answer);
			answer.then(() => pending.delete(key));
		}
		return pending.get(key);
	}

	return { lookup };
}

module.exports = {
	DATABASES, MAX_MOVES, MAX_CACHED, MAX_WAITING, BACKOFF_MS, TOKEN_OFF_MS, TIMEOUT_MS, FAIL_WAIT_MS, MIN_GAP_MS,
	explorerKey, trimAnswer, createExplorer,
};

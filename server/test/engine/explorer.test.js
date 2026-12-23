/*
 *  explorer.test.js  --  chess server tests
 *	Opening Explorer (server/utils/explorer.js)
 *  Lichess requests, answers & the cache, with a fake fetch, clock, load & save (never the network)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
	DATABASES, MAX_MOVES, MAX_CACHED, MAX_WAITING, BACKOFF_MS, TOKEN_OFF_MS, TIMEOUT_MS, FAIL_WAIT_MS, MIN_GAP_MS,
	explorerKey, trimAnswer, createExplorer,
} = require("../../utils/explorer.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const body = (n = 1) => ({
	white: 10, draws: 5, black: 3, opening: { name: "x" }, topGames: [],
	moves: Array.from({ length: n }, (_, i) => ({ san: "e4", uci: "e2e4", white: i, draws: 1, black: 2, averageRating: 2000 })),
});
const trimmed = trimAnswer(body());
const ok = (b = body()) => ({ status: 200, ok: true, json: async () => b });
const status = (s, headers) => ({ status: s, ok: false, headers: new Headers(headers), json: async () => ({}) });

function setup(opts = {}) {
	const calls = { fetch: [], load: [], save: [], sleep: [], starts: [] };
	let t = 0;
	const fake = {
		now: () => t,
		tick: (ms) => { t += ms; },
		fetch: opts.fetch || (async () => ok()),
		load: opts.load || (async () => null),
		save: opts.save || (async () => ({ status: 200 })),
	};
	const explorer = createExplorer({
		fetch: (...a) => { calls.fetch.push(a); calls.starts.push(t); return fake.fetch(...a); },
		token: "token" in opts ? opts.token : "tok",
		userAgent: "test-agent",
		now: fake.now,
		load: (...a) => { calls.load.push(a); return fake.load(...a); },
		save: (...a) => { calls.save.push(a); return fake.save(...a); },
		maxCached: opts.maxCached,
		sleep: async (ms) => { calls.sleep.push(ms); t += ms; }, // THE WAIT BETWEEN LICHESS REQUESTS PASSES ON THE FAKE CLOCK AT ONCE
	});
	return { explorer, calls, fake };
}

// DISTINCT VALID-LOOKING FENS (DIFFERENT BOARDS) FOR QUEUE TESTS
const rank = (piece, file) => `${file || ""}${piece}${7 - file || ""}`;
const distinct = (i) => `${rank("k", i % 8)}/8/8/8/8/8/8/${rank("K", Math.floor(i / 8))} w - - 0 1`;

test("constants", () => {
	assert.deepEqual(DATABASES, ["lichess", "masters"]);
	assert.equal(MAX_MOVES, 12);
	assert.equal(MAX_CACHED, 5000);
	assert.equal(MAX_WAITING, 10);
	assert.equal(BACKOFF_MS, 60000);
	assert.equal(TOKEN_OFF_MS, 600000);
	assert.equal(TIMEOUT_MS, 5000);
});

test("explorerKey ignores the move counters, differs by db and is a sha256 key", () => {
	const a = explorerKey("lichess", START);
	assert.equal(a, explorerKey("lichess", START.replace("0 1", "7 42")));
	assert.notEqual(a, explorerKey("masters", START));
	assert.notEqual(a, explorerKey("lichess", AFTER_E4));
	assert.match(a, /^explorer-[0-9a-f]{64}$/);
});

test("trimAnswer keeps the four fields per move and at most 12 moves", () => {
	const data = trimAnswer(body(20));
	assert.deepEqual(Object.keys(data), ["white", "draws", "black", "moves"]);
	assert.equal(data.moves.length, 12);
	assert.deepEqual(data.moves[3], { san: "e4", white: 3, draws: 1, black: 2 });
});

test("trimAnswer throws on a bad count, missing moves or a bad san", () => {
	assert.throws(() => trimAnswer({ ...body(), white: -1 }));
	assert.throws(() => trimAnswer({ ...body(), white: "5" }));
	assert.throws(() => trimAnswer({ white: 1, draws: 1, black: 1 }));
	const b = body();
	b.moves[0].san = "x".repeat(40);
	assert.throws(() => trimAnswer(b));
	const c = body();
	c.moves[0].draws = 1.5;
	assert.throws(() => trimAnswer(c));
});

test("a second lookup of the same position is answered from memory", async () => {
	const { explorer, calls } = setup();
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "ok", data: trimmed });
	assert.deepEqual(await explorer.lookup("lichess", START.replace("0 1", "3 9")), { state: "ok", data: trimmed });
	assert.equal(calls.fetch.length, 1);
	assert.equal(calls.load.length, 1);
});

test("data from load is answered without fetch", async () => {
	const { explorer, calls } = setup({ load: async () => trimmed });
	assert.deepEqual(await explorer.lookup("masters", START), { state: "ok", data: trimmed });
	assert.equal(calls.fetch.length, 0);
	assert.deepEqual(calls.load[0], [explorerKey("masters", START)]);
});

test("a miss saves the answer once", async () => {
	const { explorer, calls } = setup();
	await explorer.lookup("lichess", START);
	await new Promise((r) => setImmediate(r));
	assert.deepEqual(calls.save, [[explorerKey("lichess", START), trimmed]]);
});

test("load or save rejecting still answers ok", async () => {
	const a = setup({ load: async () => { throw new Error("down"); } });
	assert.deepEqual(await a.explorer.lookup("lichess", START), { state: "ok", data: trimmed });
	const b = setup({ save: async () => { throw new Error("down"); } });
	assert.deepEqual(await b.explorer.lookup("lichess", START), { state: "ok", data: trimmed });
	await new Promise((r) => setImmediate(r));
});

test("two lookups of the same key share one fetch", async () => {
	const { explorer, calls } = setup();
	const [a, b] = await Promise.all([explorer.lookup("lichess", START), explorer.lookup("lichess", START)]);
	assert.deepEqual(a, b);
	assert.equal(a.state, "ok");
	assert.equal(calls.fetch.length, 1);
});

test("two different keys fetch one after the other", async () => {
	const resolvers = [];
	const { explorer, calls } = setup({ fetch: () => new Promise((r) => resolvers.push(r)) });
	const a = explorer.lookup("lichess", START);
	const b = explorer.lookup("lichess", AFTER_E4);
	await new Promise((r) => setImmediate(r));
	assert.equal(calls.fetch.length, 1);
	resolvers[0](ok());
	assert.equal((await a).state, "ok");
	await new Promise((r) => setImmediate(r));
	assert.equal(calls.fetch.length, 2);
	resolvers[1](ok());
	assert.equal((await b).state, "ok");
});

test("the 11th waiting key answers busy", async () => {
	const resolvers = [];
	const { explorer, calls } = setup({ fetch: () => new Promise((r) => resolvers.push(r)) });
	const fens = Array.from({ length: 12 }, (_, i) => distinct(i));
	assert.equal(new Set(fens.map((f) => explorerKey("lichess", f))).size, 12);
	const answers = fens.map((f) => explorer.lookup("lichess", f));
	await new Promise((r) => setImmediate(r));
	assert.equal(calls.fetch.length, 1); // 1 IN FLIGHT, 10 WAITING
	assert.deepEqual(await answers[11], { state: "busy" });
	for (let i = 0; i < 11; i++) {
		while (resolvers.length <= i) { await new Promise((r) => setImmediate(r)); }
		resolvers[i](ok());
		assert.equal((await answers[i]).state, "ok");
	}
});

test("429 answers busy and Lichess is not asked again for 60 seconds", async () => {
	const { explorer, calls, fake } = setup({ fetch: async () => status(429) });
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" });
	fake.tick(BACKOFF_MS - 1);
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" });
	assert.equal(calls.fetch.length, 1);
	fake.tick(1);
	fake.fetch = async () => ok();
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "ok", data: trimmed });
	assert.equal(calls.fetch.length, 2);
});

test("a 429's Retry-After over 60 seconds is waited out, up to 10 minutes; a shorter or unreadable one waits 60 seconds", async () => {
	for (const [retryAfter, waited] of [["90", 90000], ["5", BACKOFF_MS], ["99999999", TOKEN_OFF_MS], ["Wed, 23 Dec 2026 12:00:00 GMT", BACKOFF_MS]]) {
		const { explorer, calls, fake } = setup({ fetch: async () => status(429, { "Retry-After": retryAfter }) });
		await explorer.lookup("lichess", START);
		fake.tick(waited - 1);
		assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" }, retryAfter);
		assert.equal(calls.fetch.length, 1);
		fake.tick(1);
		fake.fetch = async () => ok();
		assert.equal((await explorer.lookup("lichess", START)).state, "ok", retryAfter);
	}
});

test("401 turns the explorer off for 10 minutes", async () => {
	const { explorer, calls, fake } = setup({ fetch: async () => status(401) });
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "off" });
	fake.tick(TOKEN_OFF_MS - 1);
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "off" });
	assert.equal(calls.fetch.length, 1);
	fake.tick(1);
	fake.fetch = async () => ok();
	assert.equal((await explorer.lookup("lichess", START)).state, "ok");
	assert.equal(calls.fetch.length, 2);
});

test("no token answers off and never fetches", async () => {
	const { explorer, calls } = setup({ token: "" });
	assert.deepEqual(await explorer.lookup("lichess", START), { state: "off" });
	assert.equal(calls.fetch.length, 0);
});

test("a timeout, a 500, a body that is not JSON or a refused body answers busy, caches nothing and waits 10 seconds", async () => {
	const fails = [
		async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); },
		async () => status(500),
		async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError("bad json"); } }),
		async () => ok({ white: 1, draws: 1, black: 1 }),
	];
	for (const fail of fails) {
		const { explorer, calls, fake } = setup({ fetch: fail });
		assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" });
		fake.tick(FAIL_WAIT_MS - 1);
		fake.fetch = async () => ok();
		assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" }); // LICHESS ISN'T ASKED AGAIN AT ONCE
		assert.equal(calls.fetch.length, 1);
		fake.tick(1);
		assert.equal((await explorer.lookup("lichess", START)).state, "ok");
		assert.equal(calls.fetch.length, 2); // NOT CACHED
		await new Promise((r) => setImmediate(r));
		assert.equal(calls.save.length, 1); // ONLY THE GOOD ANSWER
	}
});

test("the request URL and headers", async () => {
	const { explorer, calls } = setup();
	await explorer.lookup("lichess", START);
	await explorer.lookup("masters", START);
	const [[url1, init1], [url2]] = calls.fetch;
	assert.equal(url1, `https://explorer.lichess.org/lichess?fen=${encodeURIComponent(START)}&moves=12&topGames=0&recentGames=0&variant=standard`);
	assert.equal(url2, `https://explorer.lichess.org/masters?fen=${encodeURIComponent(START)}&moves=12&topGames=0&recentGames=0`);
	assert.deepEqual(init1.headers, { Authorization: "Bearer tok", "User-Agent": "test-agent" });
	assert.ok(init1.signal instanceof AbortSignal);
});

test("the cache drops the entry unused the longest", async () => {
	const { explorer, calls } = setup({ maxCached: 2 });
	const [a, b, c] = [distinct(0), distinct(1), distinct(2)];
	await explorer.lookup("lichess", a);
	await explorer.lookup("lichess", b);
	await explorer.lookup("lichess", a); // a USED: b IS NOW THE OLDEST
	await explorer.lookup("lichess", c); // DROPS b
	assert.equal(calls.fetch.length, 3);
	await explorer.lookup("lichess", a);
	await explorer.lookup("lichess", c);
	assert.equal(calls.fetch.length, 3);
	await explorer.lookup("lichess", b);
	assert.equal(calls.fetch.length, 4);
});

test("a saved answer that is damaged is a miss, and a move that is not a chess move is refused", async () => {
	const { explorer, calls } = setup({ load: async () => ({ junk: 1 }) });
	assert.equal((await explorer.lookup("lichess", START)).state, "ok");
	assert.equal(calls.fetch.length, 1); // ASKED AGAIN, THE SAVED ONE WASN'T USED
	assert.throws(() => trimAnswer({ white: 1, draws: 0, black: 0, moves: [{ san: "<b>", white: 1, draws: 0, black: 0 }] }));
	assert.throws(() => trimAnswer({ white: 1e300, draws: 0, black: 0, moves: [] }));
	for (const san of ["e4", "Nbd7", "exd5", "O-O", "O-O-O+", "e8=Q#", "R1a3", "Qh4xe1"]) {
		assert.equal(trimAnswer({ white: 1, draws: 0, black: 0, moves: [{ san, white: 1, draws: 0, black: 0 }] }).moves[0].san, san);
	}
});

test("a position Lichess refuses (a 400 or a 422) answers no games, is kept in memory only and holds back no other position", async () => {
	for (const refused of [400, 422]) {
		const { explorer, calls, fake } = setup({ fetch: async () => status(refused) });
		const none = { state: "ok", data: { white: 0, draws: 0, black: 0, moves: [] } };
		assert.deepEqual(await explorer.lookup("lichess", START), none);
		fake.fetch = async () => ok();
		assert.equal((await explorer.lookup("lichess", AFTER_E4)).state, "ok"); // NO BACK-OFF: ASKED AT ONCE
		assert.equal(calls.fetch.length, 2);
		assert.deepEqual(await explorer.lookup("lichess", START), none); // FROM MEMORY, NOT ASKED AGAIN
		assert.equal(calls.fetch.length, 2);
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(calls.save, [[explorerKey("lichess", AFTER_E4), trimmed]]); // THE REFUSED ONE IS NOT SAVED
	}
});

test("a Lichess request starts at least three seconds after the one before it started, 20 a minute at most", async () => {
	assert.equal(MIN_GAP_MS, 3000);
	const { explorer, calls, fake } = setup();
	await explorer.lookup("lichess", START);
	fake.tick(300);
	await explorer.lookup("lichess", AFTER_E4);
	assert.deepEqual(calls.starts, [0, MIN_GAP_MS]);
	assert.deepEqual(calls.sleep, [MIN_GAP_MS - 300]);
	fake.tick(5000);
	await explorer.lookup("masters", START);
	assert.deepEqual(calls.sleep, [MIN_GAP_MS - 300]); // LONG ENOUGH AGO: NO WAIT
	assert.equal(calls.fetch.length, 3);
});

test("a 403 or 404 from Lichess is a failure like a 500, never cached as no games", async () => {
	for (const failed of [403, 404]) {
		const { explorer, calls, fake } = setup({ fetch: async () => status(failed) });
		assert.deepEqual(await explorer.lookup("lichess", START), { state: "busy" });
		fake.tick(FAIL_WAIT_MS);
		fake.fetch = async () => ok();
		assert.equal((await explorer.lookup("lichess", START)).state, "ok");
		assert.equal(calls.fetch.length, 2);
	}
});

test("pieces no game can have are answered with no games, never loaded or asked, even with no token", async () => {
	const none = { state: "ok", data: { white: 0, draws: 0, black: 0, moves: [] } };
	const { explorer, calls } = setup();
	const off = setup({ token: "" });
	for (const fen of [
		"4k3/8/8/8/P7/8/PPPPPPPP/4K3 w - - 0 1", // 9 PAWNS
		"rnbqkbnr/pppppppp/8/8/8/3Q4/PPPPPPPP/RNBQKBNR w KQkq - 0 1", // A SECOND QUEEN WITH ALL 8 PAWNS
		"4k3/pppppp2/8/8/8/nnnnn3/8/4K3 w - - 0 1", // 3 KNIGHTS TOO MANY FOR 2 MISSING PAWNS
	]) {
		assert.deepEqual(await explorer.lookup("lichess", fen), none, fen);
		assert.deepEqual(await off.explorer.lookup("lichess", fen), none, fen);
	}
	assert.equal(calls.load.length, 0);
	assert.equal(calls.fetch.length, 0);
});

test("promoted pieces the missing pawns allow are asked", async () => {
	const { explorer, calls } = setup();
	for (const fen of ["4k3/8/8/8/8/8/8/QQQQKQQQ w - - 0 1", "4k3/pppppp2/8/8/8/nnnn4/8/4K3 w - - 0 1"]) { await explorer.lookup("lichess", fen); }
	assert.equal(calls.fetch.length, 2);
});

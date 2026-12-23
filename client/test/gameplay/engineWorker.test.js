// THE ENGINE WORKER (client/src/js/gameplay/engine/index.js): STARTS STOCKFISH ONCE, SEARCHES THE LAST POSITION ASKED ABOUT,
// STOPS AN OLD SEARCH BEFORE THE NEXT & HANDS OUT ITS LINES FROM WHITE'S SIDE, WITH A FAKE WORKER

const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const { ENGINE_URL, ENGINE_URL_THREADS, ENGINE_URL_LITE, SLOW_MS, SILENT_MS, engineUrl, threadCount, createEngine } = require("../../src/js/gameplay/engine/index.js");

const FEN_A = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FEN_B = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const FEN_C = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

mock.timers.enable({ apis: ["setTimeout"] }); // THE ENGINE'S WAITS RUN ONLY WHEN A TEST TICKS THEM
globalThis.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { sends: this.port1 }; } }; // NODE'S OWN WOULD KEEP THE TESTS RUNNING

/** What a fake worker does with a message: UCI text is kept in posted, the progress port is what progress(part) reports on */
function take(worker, message) {
	if (typeof message == "string") { worker.posted.push(message); }
	else { worker.progress = (part) => message.progressPort.sends.onmessage({ data: { percent: part } }); }
}

function setup() {
	const worker = { posted: [], postMessage(m) { take(this, m); }, say(text) { this.onmessage({ data: text }); } };
	const updates = [];
	let made = 0;
	const engine = createEngine({ makeWorker() { made++; return worker; }, onUpdate: (u) => updates.push(u) });
	return { worker, updates, engine, made: () => made };
}

const searches = (worker) => worker.posted.filter((m) => m.startsWith("position fen "));

test("the engine file is loaded from /engine", () => {
	assert.equal(ENGINE_URL, "/engine/stockfish-19-single.js");
});

test("the engine is set up once, then asked about the position", () => {
	const { worker, engine, made } = setup();
	engine.analyze(FEN_A);
	assert.equal(engine.state(), "loading");
	worker.say("readyok");
	assert.deepEqual(worker.posted, ["uci", "setoption name MultiPV value 3", "isready", `position fen ${FEN_A}`, "go depth 20"]);
	assert.equal(engine.state(), "thinking");
	worker.say("bestmove e2e4");
	engine.analyze(FEN_B);
	assert.equal(made(), 1);
	assert.equal(worker.posted.filter((m) => m == "uci").length, 1);
});

test("lines come out by number, from White's side", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_B); worker.say("readyok");
	worker.say("info depth 12 multipv 2 score cp 20 pv d7d5");
	worker.say("info depth 12 multipv 1 score cp 50 pv e7e5 g1f3");
	worker.say("info depth 12 multipv 3 score mate 3 pv c7c5");
	const last = updates.at(-1);
	assert.equal(last.status, "thinking");
	assert.equal(last.fen, FEN_B);
	assert.equal(last.depth, 12);
	assert.deepEqual(last.lines, [{ score: { cp: -50 }, pv: ["e7e5", "g1f3"] }, { score: { cp: -20 }, pv: ["d7d5"] }, { score: { mate: -3 }, pv: ["c7c5"] }]);
});

test("the depth is line one's latest depth", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.say("info depth 10 multipv 1 score cp 30 pv e2e4");
	worker.say("info depth 11 multipv 2 score cp 20 pv d2d4");
	assert.equal(updates.at(-1).depth, 10);
	worker.say("info string NNUE evaluation enabled");
	worker.say("info depth 11 multipv 1 score cp 31 pv e2e4");
	assert.equal(updates.at(-1).depth, 11);
});

test("a new position stops the search and waits for its bestmove", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok"); engine.analyze(FEN_B);
	assert.equal(worker.posted.at(-1), "stop");
	assert.equal(engine.state(), "stopping");
	worker.say("info depth 9 multipv 1 score cp 10 pv e2e4"); // THE OLD SEARCH, STILL TALKING
	assert.equal(updates.filter((u) => u.fen == FEN_A && u.depth == 9).length, 0);
	worker.say("bestmove e2e4");
	assert.deepEqual(worker.posted.slice(-2), [`position fen ${FEN_B}`, "go depth 20"]);
	assert.equal(engine.state(), "thinking");
});

test("three positions asked in a row only search the last", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok"); engine.analyze(FEN_B); engine.analyze(FEN_C);
	assert.equal(worker.posted.filter((m) => m == "stop").length, 1);
	worker.say("bestmove e2e4");
	assert.deepEqual(searches(worker), [`position fen ${FEN_A}`, `position fen ${FEN_C}`]);
	worker.say("info depth 5 multipv 1 score cp 15 pv g1f3");
	assert.equal(updates.at(-1).fen, FEN_C);
	assert.equal(updates.filter((u) => u.fen == FEN_B).length, 0);
});

test("asking about the position already being searched does nothing", () => {
	const { worker, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	const sent = worker.posted.length;
	engine.analyze(FEN_A);
	assert.equal(worker.posted.length, sent);
	assert.equal(engine.state(), "thinking");
});

test("positions asked while the engine loads only search the last", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); engine.analyze(FEN_B);
	assert.deepEqual(worker.posted, ["uci", "setoption name MultiPV value 3", "isready"]);
	assert.equal(updates[0].status, "loading");
	worker.say("readyok");
	assert.deepEqual(searches(worker), [`position fen ${FEN_B}`]);
});

test("stop while the engine loads starts nothing", () => {
	const { worker, engine } = setup();
	engine.analyze(FEN_A); engine.stop(); worker.say("readyok");
	assert.deepEqual(searches(worker), []);
	assert.equal(engine.state(), "idle");
});

test("stop ends the search and says stopped", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.say("info depth 8 multipv 1 score cp 25 pv e2e4");
	engine.stop();
	assert.equal(worker.posted.at(-1), "stop");
	worker.say("bestmove e2e4");
	assert.equal(updates.at(-1).status, "stopped");
	assert.equal(updates.at(-1).fen, FEN_A);
	assert.equal(worker.posted.filter((m) => m.startsWith("go")).length, 1);
	assert.equal(engine.state(), "idle");
});

test("a search that finishes says done", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.say("info depth 20 multipv 1 score cp 25 pv e2e4 e7e5");
	worker.say("bestmove e2e4 ponder e7e5");
	assert.deepEqual(updates.at(-1), { status: "done", fen: FEN_A, depth: 20, max: 20, lines: [{ score: { cp: 25 }, pv: ["e2e4", "e7e5"] }] });
	assert.equal(engine.state(), "idle");
	engine.analyze(FEN_A); // ASKED AGAIN AFTER IT FINISHED: SEARCHED AGAIN
	assert.equal(searches(worker).length, 2);
});

test("a worker that can't start says failed and never throws", () => {
	const updates = [];
	const engine = createEngine({ makeWorker() { throw new Error("blocked"); }, onUpdate: (u) => updates.push(u) });
	engine.analyze(FEN_A); engine.analyze(FEN_B); engine.stop();
	assert.deepEqual(updates.map((u) => u.status), ["failed"]);
	assert.equal(engine.state(), "failed");
});

test("a worker error says failed", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.onerror({ message: "x" });
	assert.equal(updates.at(-1).status, "failed");
	assert.equal(engine.state(), "failed");
	const sent = worker.posted.length;
	engine.analyze(FEN_B);
	assert.equal(worker.posted.length, sent);
});

test("a new position then stop never hands out the old position's lines", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.say("info depth 1 multipv 1 score cp 20 pv e2e4");
	engine.analyze(FEN_B); engine.stop();
	worker.say("bestmove e2e4");
	const last = updates.at(-1);
	assert.equal(last.status, "stopped");
	assert.deepEqual(last.lines, []);
	assert.equal(last.depth, 0);
	assert.equal(engine.state(), "idle");
});

test("readyok and bestmove only count when the engine waits for them", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("bestmove e2e4"); // NOTHING IS SEARCHING YET
	worker.say("readyok"); worker.say("readyok");
	assert.deepEqual(searches(worker), [`position fen ${FEN_A}`]);
	worker.say("bestmove e2e4"); worker.say("bestmove e2e4");
	assert.equal(updates.filter((u) => u.status == "done").length, 1);
});

test("a line number outside 1 to 3 is ignored", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	const before = updates.length;
	worker.say("info depth 3 multipv 9 score cp 5 pv e2e4");
	worker.say("info depth 3 multipv 0 score cp 5 pv e2e4");
	assert.equal(updates.length, before);
	worker.say("info depth 3 multipv 1 score cp 5 pv e2e4");
	assert.equal(updates.at(-1).lines.length, 1);
});

test("a message holding several lines reads each, and non-text messages are ignored", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say(null); worker.say(42); worker.say({ a: 1 }); worker.say("readyok");
	worker.say("info depth 4 multipv 1 score cp 9 pv e2e4\nbestmove e2e4");
	assert.equal(updates.at(-1).status, "done");
	assert.equal(updates.at(-1).depth, 4);
	assert.equal(engine.state(), "idle");
});

test("a second worker error does not say failed again", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A);
	worker.onerror({ message: "x" }); worker.onerror({ message: "y" });
	assert.deepEqual(updates.map((u) => u.status), ["loading", "failed"]);
});

test("a new position asked while stopping, then stop, never hands out the old position's lines", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	worker.say("info depth 1 multipv 1 score cp 20 pv e2e4");
	engine.stop(); engine.analyze(FEN_B); engine.stop();
	worker.say("bestmove e2e4");
	assert.equal(updates.at(-1).status, "stopped");
	assert.deepEqual(updates.at(-1).lines, []);
});

/** An engine on fake workers that records the URL each was made with; a worker in throws lists is thrown instead of made */
function threadedSetup({ isolated = true, cores = 16, throws = [] } = {}) {
	const workers = [];
	const urls = [];
	const updates = [];
	const engine = createEngine({
		isolated, cores, onUpdate: (u) => updates.push(u),
		makeWorker(url) {
			urls.push(url);
			if (throws.includes(urls.length)) { throw new Error("blocked"); }
			const worker = { posted: [], terminated: false, postMessage(m) { take(this, m); }, terminate() { this.terminated = true; }, say(text) { this.onmessage({ data: text }); } };
			workers.push(worker);
			return worker;
		},
	});
	return { workers, urls, updates, engine };
}

test("an isolated browser gets the threaded engine and its cores but one, capped at 8", () => {
	assert.equal(ENGINE_URL_THREADS, "/engine/stockfish-19.js");
	assert.equal(engineUrl({ isolated: true, sharedMemory: true }), "/engine/stockfish-19.js");
	assert.equal(threadCount(16), 8);
	assert.equal(threadCount(9), 8);
	assert.equal(threadCount(4), 3); // ONE CORE STAYS FREE, THE SEARCH RUNS UNTIL STOP
	assert.equal(threadCount(2), 1);
	assert.equal(threadCount(1), 1);
	assert.equal(threadCount(undefined), 1);
	const { workers, urls, engine } = threadedSetup({ cores: 16 });
	engine.analyze(FEN_A);
	assert.deepEqual(urls, ["/engine/stockfish-19.js"]);
	assert.deepEqual(workers[0].posted, ["uci", "setoption name Threads value 8", "setoption name MultiPV value 3", "isready"]);
});

test("a browser that isn't isolated gets the single-threaded engine and no Threads option", () => {
	assert.equal(engineUrl({ isolated: false, sharedMemory: true }), ENGINE_URL);
	assert.equal(engineUrl({ isolated: true, sharedMemory: false }), ENGINE_URL);
	assert.equal(engineUrl({ isolated: false, sharedMemory: false }), ENGINE_URL);
	const { workers, urls, engine } = threadedSetup({ isolated: false, cores: 16 });
	engine.analyze(FEN_A);
	assert.deepEqual(urls, [ENGINE_URL]);
	assert.equal(workers[0].posted.some((m) => m.includes("Threads")), false);
});

test("a threaded engine that can't start falls back to the single-threaded one once", () => {
	const thrown = threadedSetup({ throws: [1] }); // new Worker THROWS
	thrown.engine.analyze(FEN_A);
	assert.deepEqual(thrown.urls, ["/engine/stockfish-19.js", ENGINE_URL]);
	assert.deepEqual(thrown.workers[0].posted, ["uci", "setoption name MultiPV value 3", "isready"]);
	assert.deepEqual(thrown.updates.map((u) => u.status), ["loading"]);

	const broken = threadedSetup(); // AN ERROR BEFORE readyok (NO SharedArrayBuffer AFTER ALL, A PTHREAD THAT WON'T LOAD)
	broken.engine.analyze(FEN_A);
	broken.workers[0].onerror({ message: "x" });
	assert.deepEqual(broken.urls, ["/engine/stockfish-19.js", ENGINE_URL]);
	assert.equal(broken.workers[0].terminated, true);
	broken.workers[0].onerror({ message: "late" }); // THE OLD WORKER'S LATE ERROR DOESN'T FAIL THE NEW ONE
	broken.workers[0].onmessage({ data: "readyok" }); // NOR DOES ITS LATE readyok COUNT
	assert.equal(broken.engine.state(), "loading");
	broken.workers[1].say("readyok");
	assert.deepEqual(searches(broken.workers[1]), [`position fen ${FEN_A}`]);

	const both = threadedSetup(); // THE SINGLE-THREADED ONE FAILS TOO: FAILED ONCE, NO THIRD WORKER
	both.engine.analyze(FEN_A);
	both.workers[0].onerror({ message: "x" });
	both.workers[1].onerror({ message: "y" });
	both.engine.analyze(FEN_B);
	assert.equal(both.urls.length, 2);
	assert.deepEqual(both.updates.map((u) => u.status), ["loading", "loading", "failed"]); // THE SECOND DOWNLOAD STARTS OVER

	const thrownTwice = threadedSetup({ throws: [1, 2] });
	thrownTwice.engine.analyze(FEN_A);
	assert.equal(thrownTwice.urls.length, 2);
	assert.deepEqual(thrownTwice.updates.map((u) => u.status), ["failed"]);
	assert.equal(thrownTwice.engine.state(), "failed");
});

test("a threaded engine that errors after it is ready says failed", () => {
	const { workers, urls, updates, engine } = threadedSetup();
	engine.analyze(FEN_A); workers[0].say("readyok");
	workers[0].onerror({ message: "x" });
	assert.equal(urls.length, 1);
	assert.equal(updates.at(-1).status, "failed");
});

test("with no limit the threaded engine searches until it is stopped", () => {
	const { workers, updates, engine } = threadedSetup();
	engine.analyze(FEN_A, null); workers[0].say("readyok");
	assert.deepEqual(workers[0].posted.slice(-2), [`position fen ${FEN_A}`, "go infinite"]);
	workers[0].say("info depth 40 multipv 1 score cp 25 pv e2e4");
	assert.equal(updates.at(-1).max, null);
	assert.equal(updates.at(-1).depth, 40);
	engine.analyze(FEN_B, null); workers[0].say("bestmove e2e4"); // A NEW POSITION STILL STOPS IT
	assert.deepEqual(workers[0].posted.slice(-3), ["stop", `position fen ${FEN_B}`, "go infinite"]);
	engine.stop(); workers[0].say("bestmove e7e5");
	assert.equal(updates.at(-1).status, "stopped");
	assert.equal(updates.filter((u) => u.status == "done").length, 0);
	engine.analyze(FEN_C, null); workers[0].say("bestmove e2e4"); // A bestmove NOBODY ASKED FOR STILL ISN'T "done"
	assert.equal(updates.at(-1).status, "stopped");
	assert.equal(updates.filter((u) => u.status == "done").length, 0);
});

test("both builds stop at depth 20 by default", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A); worker.say("readyok");
	assert.equal(worker.posted.at(-1), "go depth 20");
	worker.say("info depth 20 multipv 1 score cp 25 pv e2e4");
	assert.equal(updates.at(-1).max, 20);
	const fellBack = threadedSetup({ throws: [1] }); // THE FALLBACK SEARCHES TO DEPTH 20 TOO
	fellBack.engine.analyze(FEN_A); fellBack.workers[0].say("readyok");
	assert.equal(fellBack.workers[0].posted.at(-1), "go depth 20");
	fellBack.workers[0].say("bestmove e2e4");
	assert.equal(fellBack.updates.at(-1).status, "done");
});

test("a new max depth restarts the same position at that depth; the same one leaves it running", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A, 20); worker.say("readyok");
	engine.analyze(FEN_A, 20);
	assert.equal(searches(worker).length, 1, "the same position & limit keeps the search");
	engine.analyze(FEN_A, 30);
	assert.equal(worker.posted.at(-1), "stop");
	worker.say("bestmove e2e4");
	assert.deepEqual(worker.posted.slice(-2), [`position fen ${FEN_A}`, "go depth 30"]);
	worker.say("info depth 25 multipv 1 score cp 25 pv e2e4");
	assert.equal(updates.at(-1).max, 30);
	assert.equal(updates.at(-1).depth, 25);
});

test("with no limit the single-threaded engine searches until stopped, & a finished search can go deeper", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A, 10); worker.say("readyok");
	worker.say("bestmove e2e4");
	assert.equal(updates.at(-1).status, "done");
	engine.analyze(FEN_A, null); // DONE AT 10: NO LIMIT STARTS IT AGAIN
	assert.deepEqual(worker.posted.slice(-2), [`position fen ${FEN_A}`, "go infinite"]);
	engine.stop(); worker.say("bestmove e2e4");
	assert.equal(updates.at(-1).status, "stopped");
});

test("the download is handed on by the whole percent, and a new position while it loads says it again", () => {
	const { worker, updates, engine } = setup();
	engine.analyze(FEN_A);
	assert.deepEqual(updates, [{ status: "loading", fen: FEN_A, percent: null, smaller: false }]);
	for (const part of [0.001, 0.004, 0.42, 0.4201, 0.4299]) { worker.progress(part); }
	assert.deepEqual(updates.slice(1).map((u) => u.percent), [0, 42]);
	engine.analyze(FEN_B);
	assert.deepEqual(updates.at(-1), { status: "loading", fen: FEN_B, percent: 42, smaller: false });
	engine.stop(); // NOTHING IS ASKED FOR: IT LOADS ON WITHOUT A WORD
	const said = updates.length;
	worker.progress(0.5); mock.timers.tick(SLOW_MS);
	assert.equal(updates.length, said);
	engine.analyze(FEN_A);
	assert.deepEqual(updates.at(-1), { status: "loading", fen: FEN_A, percent: 50, smaller: true });
});

test("a slow load offers the smaller engine, which takes over from the one still loading", () => {
	const { workers, urls, updates, engine } = threadedSetup({ isolated: false });
	engine.analyze(FEN_A); workers[0].progress(0.3);
	mock.timers.tick(SLOW_MS - 1);
	assert.equal(updates.at(-1).smaller, false);
	mock.timers.tick(1);
	assert.equal(updates.at(-1).smaller, true);
	engine.useSmaller();
	assert.deepEqual(urls, [ENGINE_URL, ENGINE_URL_LITE]);
	assert.equal(workers[0].terminated, true);
	assert.deepEqual(updates.at(-1), { status: "loading", fen: FEN_A, percent: null, smaller: false });
	const said = updates.length;
	workers[0].progress(0.9); workers[0].say("readyok"); // THE OLD ONE'S LATE WORDS
	assert.equal(updates.length, said);
	engine.useSmaller();
	assert.equal(urls.length, 2, "it only takes over once");
	workers[1].say("readyok");
	assert.deepEqual(searches(workers[1]), [`position fen ${FEN_A}`]);
	engine.useSmaller();
	assert.equal(urls.length, 2, "nor once an engine runs");
});

test("a smaller engine that can't start says failed", () => {
	const { workers, updates, engine } = threadedSetup();
	engine.analyze(FEN_A); engine.useSmaller();
	workers[1].onerror({ message: "x" });
	assert.equal(updates.at(-1).status, "failed");
	assert.equal(workers.length, 2);
});

test("a threaded engine silent for SILENT_MS after its download falls back; a slow download never does", () => {
	const { workers, urls, updates, engine } = threadedSetup();
	engine.analyze(FEN_A); workers[0].progress(0.99);
	mock.timers.tick(SILENT_MS * 10);
	assert.equal(urls.length, 1);
	workers[0].progress(1);
	mock.timers.tick(SILENT_MS - 1);
	assert.equal(urls.length, 1);
	mock.timers.tick(1);
	assert.deepEqual(urls, [ENGINE_URL_THREADS, ENGINE_URL]);
	assert.equal(workers[0].terminated, true);
	assert.equal(updates.at(-1).percent, null);
	workers[1].progress(1);
	mock.timers.tick(SILENT_MS * 10); // THE SINGLE-THREADED ONE HAS NO TIME LIMIT
	assert.equal(engine.state(), "loading");
	assert.equal(urls.length, 2);
});

test("a smaller engine silent for SILENT_MS says failed, each percent downloaded starts the wait again", () => {
	const { workers, updates, engine } = threadedSetup({ isolated: false });
	engine.analyze(FEN_A); engine.useSmaller();
	mock.timers.tick(SILENT_MS - 1);
	workers[1].progress(0.5);
	mock.timers.tick(SILENT_MS - 1);
	assert.equal(engine.state(), "loading");
	mock.timers.tick(1);
	assert.equal(engine.state(), "failed");
	assert.equal(updates.at(-1).status, "failed");
	const ready = threadedSetup({ isolated: false });
	ready.engine.analyze(FEN_A); ready.engine.useSmaller(); ready.workers[1].say("readyok");
	mock.timers.tick(SILENT_MS * 2);
	assert.equal(ready.engine.state(), "thinking");
});

test("a threaded engine that answers after its download is left alone", () => {
	const { workers, urls, engine } = threadedSetup();
	engine.analyze(FEN_A); workers[0].progress(1); workers[0].say("readyok");
	mock.timers.tick(SILENT_MS * 2);
	assert.equal(urls.length, 1);
	assert.equal(engine.state(), "thinking");
});

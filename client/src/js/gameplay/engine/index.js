/*
 *  index.js  --  chess frontend
 *	Engine Worker
 *	Owns the Stockfish Web Worker for the analysis board: starts it once, searches the last position asked about, stops an
 *	old search before the next & hands out its lines from White's side. A cross-origin isolated page runs the threaded build
 *	(#146), any other the single-threaded one. Both search to the max depth the player picked on the slider (10 to 30, 20 by default).
 *	Either is a 99 MB download with no honest time limit (#571): it says how far it is, & a 2 MB engine can be picked instead (useSmaller)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { DEFAULT_DEPTH, LINES, setupCommands, searchCommands, parseInfo, parseBestMove, whiteScore } = require("./uci.js");

const ENGINE_URL = "/engine/stockfish-19-single.js"; // THE .wasm SITS NEXT TO IT, THE SCRIPT FINDS IT ITSELF
const ENGINE_URL_THREADS = "/engine/stockfish-19.js"; // NEEDS SharedArrayBuffer: ITS PTHREADS ARE WORKERS ON THIS SAME SCRIPT
const ENGINE_URL_LITE = "/engine/stockfish-19-lite-single.js"; // SINGLE-THREADED WITH A 2 MB NETWORK: WEAKER, FOR WHEN THE FULL ONE TAKES TOO LONG (useSmaller)
const MAX_THREADS = 8;
const SLOW_MS = 10000; // STILL LOADING AFTER THIS LONG: THE SMALLER ENGINE IS OFFERED
const SILENT_MS = 20000; // NOT A WORD FOR THIS LONG WHERE THERE SHOULD BE ONE (awaitWord)

/* ---------------------------------------------------------------- */
// Which Build
/* ---------------------------------------------------------------- */
/**
 * @description The build this browser can run
 * @param  {[boolean]} isolated [the page is cross-origin isolated (self.crossOriginIsolated)]
 * @param  {[boolean]} sharedMemory [SharedArrayBuffer exists]
 * @return {[string]} url [ENGINE_URL_THREADS or ENGINE_URL]
 */
function engineUrl({ isolated, sharedMemory }) {
	return isolated && sharedMemory ? ENGINE_URL_THREADS : ENGINE_URL;
}

/**
 * @description The threaded build's threads: one per core but one, up to MAX_THREADS (the search runs until Stop, so a core stays free for the page)
 * @param  {[number]} cores [navigator.hardwareConcurrency, undefined in browsers that hide it]
 * @return {[number]} threads
 */
function threadCount(cores) {
	return Math.max(1, Math.min((cores || 1) - 1, MAX_THREADS));
}

/* ---------------------------------------------------------------- */
// Engine
/* ---------------------------------------------------------------- */
/**
 * @description Makes the engine; the worker starts on the first analyze
 * @param  {[function]} makeWorker [makes the worker on the URL given, a Web Worker by default]
 * @param  {[boolean]} isolated [the page is cross-origin isolated, self.crossOriginIsolated by default]
 * @param  {[number]} cores [navigator.hardwareConcurrency by default]
 * @param  {[function]} onUpdate [gets { status: "thinking" | "done" | "stopped" | "failed", fen, depth, max, lines }: max is the search's
 * depth limit; null searches until stopped, so it never says "done". While it loads: { status: "loading", fen, percent: downloaded, 0 to 100,
 * null until the first bytes, smaller: useSmaller() is worth offering }, only while a position is asked for]
 * @return {[object]} engine [{ analyze(fen, max), stop(), useSmaller(), state() }: state is "idle" | "loading" | "thinking" | "stopping" | "failed"]
 */
function createEngine({ makeWorker = (url) => new Worker(url), isolated = globalThis.crossOriginIsolated === true, cores = globalThis.navigator?.hardwareConcurrency, onUpdate }) {
	let url = engineUrl({ isolated, sharedMemory: typeof SharedArrayBuffer != "undefined" }); // THE BUILD RUNNING
	let worker = null;
	let state = "idle";
	let wanted = null; // THE POSITION LAST ASKED ABOUT
	let searching = null; // THE POSITION THE ENGINE IS SEARCHING
	let depth = 0;
	let max = DEFAULT_DEPTH; // THE SEARCH'S DEPTH LIMIT, null: NONE
	let wantedMax = DEFAULT_DEPTH; // THE LIMIT LAST ASKED FOR
	let lines = [];
	let percent = null; // OF THE BUILD'S .wasm, null: NOTHING HAS COME YET
	let slow = false; // LOADING FOR SLOW_MS
	let silence = null; // awaitWord'S TIMER

	const post = (commands) => commands.forEach((command) => worker.postMessage(command));
	const update = (status, fen) => onUpdate({ status, fen, depth, max, lines: lines.slice() });

	function fail() {
		if (state === "failed") { return; }
		state = "failed";
		depth = 0;
		lines = []; // NO LINES WITH A FAILURE, THEY COULD BE AN OLDER POSITION'S
		update("failed", wanted);
	}

	function sayLoading() {
		if (state === "loading" && wanted) { onUpdate({ status: "loading", fen: wanted, percent, smaller: slow && url !== ENGINE_URL_LITE }); }
	}

	/**
	 * @description Gives up on a build that stays silent for SILENT_MS: the threaded one once its files are in (a pthread that can't be made
	 * says nothing), & the smaller one, whose download is short, at any time (stockfish.js says nothing about one that fails). A full
	 * build's download is never given up on: the smaller one is offered instead
	 */
	function awaitWord() {
		clearTimeout(silence);
		if (url === ENGINE_URL_LITE || (url === ENGINE_URL_THREADS && percent >= 100)) { silence = setTimeout(broke, SILENT_MS); }
	}

	/**
	 * @description Starts a worker on the build picked & sets it up; a threaded one that can't start falls back to the
	 * single-threaded build once, that one failing too is "failed". stockfish.js reports its download on the progressPort it is given
	 */
	function boot() {
		state = "loading";
		percent = null;
		awaitWord();
		try {
			const made = makeWorker(url);
			worker = made;
			made.onmessage = (event) => { if (made === worker) { read(event.data); } }; // A WORKER FALLEN BACK FROM IS IGNORED
			made.onerror = () => { if (made === worker) { broke(); } };
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = (event) => { if (made === worker) { downloaded(event.data.percent); } };
			made.postMessage({ progressPort: port2 }, [port2]);
			post(setupCommands(url === ENGINE_URL_THREADS ? threadCount(cores) : 1));
		} catch {
			broke();
			return;
		}
		sayLoading();
	}

	function downloaded(part) { // 0 TO 1, MANY TIMES A SECOND: ONLY A NEW WHOLE PERCENT IS HANDED ON
		const whole = Math.floor(part * 100);
		if (state !== "loading" || whole === percent) { return; }
		percent = whole;
		awaitWord();
		sayLoading();
	}

	function broke() {
		if (url !== ENGINE_URL_THREADS || state !== "loading") { fail(); return; } // ONLY A THREADED WORKER THAT ISN'T READY YET FALLS BACK
		switchTo(ENGINE_URL);
	}

	function switchTo(build) {
		worker?.terminate?.();
		url = build;
		boot();
	}

	/**
	 * @description Gives up on the build still loading for the 2 MB one, until the page reloads
	 */
	function useSmaller() {
		if (state === "loading" && url !== ENGINE_URL_LITE) { switchTo(ENGINE_URL_LITE); }
	}

	function start() {
		searching = wanted;
		max = wantedMax;
		depth = 0;
		lines = [];
		state = "thinking";
		post(searchCommands(searching, max));
		update("thinking", searching);
	}

	function read(data) {
		if (typeof data === "string") { data.split("\n").forEach(readLine); } // ONE MESSAGE CAN HOLD SEVERAL LINES
	}

	function readLine(text) {
		if (state === "failed") { return; }
		if (text.trim() === "readyok") {
			if (state !== "loading") { return; }
			clearTimeout(silence);
			state = "idle";
			if (wanted) { start(); }
			return;
		}
		const info = parseInfo(text);
		if (info) {
			if (state !== "thinking") { return; } // AN OLD POSITION'S LINES, STILL COMING IN AFTER THE STOP
			if (!Number.isInteger(info.multipv) || info.multipv < 1 || info.multipv > LINES) { return; }
			lines[info.multipv - 1] = { score: whiteScore(info, searching.split(" ")[1]), pv: info.pv };
			if (info.multipv === 1) { depth = info.depth; }
			update("thinking", searching);
			return;
		}
		if (parseBestMove(text) === undefined || (state !== "thinking" && state !== "stopping")) { return; }
		const was = state;
		state = "idle";
		if (was === "stopping" && wanted) { start(); return; } // STOPPED FOR A NEW POSITION
		update(was === "stopping" || max === null ? "stopped" : "done", searching); // AN ENDLESS SEARCH ONLY ENDS WHEN STOPPED
		wanted = null;
	}

	function analyze(fen, limit = DEFAULT_DEPTH) {
		if (state === "failed" || (state === "thinking" && fen === searching && limit === max)) { return; } // A NEW LIMIT RESTARTS THE SAME POSITION
		wanted = fen;
		wantedMax = limit;
		if (fen !== searching) { depth = 0; lines = []; } // THE OLD POSITION'S LINES NO LONGER BELONG TO THE ONE ASKED ABOUT
		if (!worker) {
			setTimeout(function () { slow = true; sayLoading(); }, SLOW_MS);
			boot();
		} else if (state === "loading") {
			sayLoading(); // THE NEW POSITION WAITS FOR IT TOO
		} else if (state === "thinking") {
			worker.postMessage("stop"); // ITS bestmove STARTS THE NEXT SEARCH
			state = "stopping";
		} else if (state === "idle") {
			start();
		}
	}

	function stop() {
		wanted = null;
		if (state === "thinking") {
			worker.postMessage("stop");
			state = "stopping";
		}
	}

	return { analyze, stop, useSmaller, state: () => state };
}

module.exports = { ENGINE_URL, ENGINE_URL_THREADS, ENGINE_URL_LITE, SLOW_MS, SILENT_MS, engineUrl, threadCount, createEngine };

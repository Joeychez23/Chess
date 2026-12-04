/*
 *  index.js  --  chess frontend
 *	Engine Worker
 *	Owns the Stockfish Web Worker for the analysis board: starts it once, searches the last position asked about, stops an
 *	old search before the next & hands out its lines from White's side. A cross-origin isolated page runs the threaded build
 *	(#146), any other the single-threaded one. Both search to the max depth the player picked (20 by default) or, with No limit, until stopped
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { DEFAULT_DEPTH, LINES, setupCommands, searchCommands, parseInfo, parseBestMove, whiteScore } = require("./uci.js");

const ENGINE_URL = "/engine/stockfish-19-single.js"; // THE .wasm SITS NEXT TO IT, THE SCRIPT FINDS IT ITSELF
const ENGINE_URL_THREADS = "/engine/stockfish-19.js"; // NEEDS SharedArrayBuffer: ITS PTHREADS ARE WORKERS ON THIS SAME SCRIPT
const MAX_THREADS = 8;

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
 * @param  {[function]} onUpdate [gets { status: "loading" | "thinking" | "done" | "stopped" | "failed", fen, depth, max, lines }:
 * max is the search's depth limit; null searches until stopped, so it never says "done"]
 * @return {[object]} engine [{ analyze(fen, max), stop(), state() }: state is "idle" | "loading" | "thinking" | "stopping" | "failed"]
 */
function createEngine({ makeWorker = (url) => new Worker(url), isolated = globalThis.crossOriginIsolated === true, cores = globalThis.navigator?.hardwareConcurrency, onUpdate }) {
	let threaded = engineUrl({ isolated, sharedMemory: typeof SharedArrayBuffer != "undefined" }) === ENGINE_URL_THREADS;
	let worker = null;
	let state = "idle";
	let wanted = null; // THE POSITION LAST ASKED ABOUT
	let searching = null; // THE POSITION THE ENGINE IS SEARCHING
	let depth = 0;
	let max = DEFAULT_DEPTH; // THE SEARCH'S DEPTH LIMIT, null: NONE
	let wantedMax = DEFAULT_DEPTH; // THE LIMIT LAST ASKED FOR
	let lines = [];

	const post = (commands) => commands.forEach((command) => worker.postMessage(command));
	const update = (status, fen) => onUpdate({ status, fen, depth, max, lines: lines.slice() });

	function fail() {
		if (state === "failed") { return; }
		state = "failed";
		depth = 0;
		lines = []; // NO LINES WITH A FAILURE, THEY COULD BE AN OLDER POSITION'S
		update("failed", wanted);
	}

	/**
	 * @description Starts a worker on the build picked & sets it up; a threaded one that can't start falls back to the
	 * single-threaded build once, that one failing too is "failed"
	 */
	function boot() {
		state = "loading";
		try {
			const made = makeWorker(threaded ? ENGINE_URL_THREADS : ENGINE_URL);
			worker = made;
			made.onmessage = (event) => { if (made === worker) { read(event.data); } }; // A WORKER FALLEN BACK FROM IS IGNORED
			made.onerror = () => { if (made === worker) { broke(); } };
			post(setupCommands(threaded ? threadCount(cores) : 1));
		} catch {
			broke();
		}
	}

	function broke() {
		if (!threaded || state !== "loading") { fail(); return; } // ONLY A THREADED WORKER THAT ISN'T READY YET FALLS BACK
		worker?.terminate?.();
		threaded = false;
		boot();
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
			boot();
			if (state === "failed") { return; }
			update("loading", fen);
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

	return { analyze, stop, state: () => state };
}

module.exports = { ENGINE_URL, ENGINE_URL_THREADS, engineUrl, threadCount, createEngine };

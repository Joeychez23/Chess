/*
 *  engine.js  --  chess server tests
 *	Stand-in Engine API
 *  Answers engine.test from a queue of moves or scores, and records what the server asked
 *
 */

const { json } = require("./respond.js");

const moves = []; // QUEUED ENGINE ANSWERS: { from, to, promotion }, THE ENGINE IS "DOWN" WHEN IT'S EMPTY
const bodies = []; // ENGINE API REQUEST BODIES SINCE THE LAST reset()

/**
 * @description Answers an engine.test request from the queue, undefined for any other host
 */
async function handle(url, options) {
	if (new URL(url).hostname != "engine.test") { return undefined; }
	bodies.push(JSON.parse(options.body));
	const queued = moves.shift();
	if (!queued) { throw new Error("engine.test is down"); } // NOTHING QUEUED: THE SERVER FALLS BACK TO js-chess-engine
	if (queued.throttle) { // THE GATEWAY'S RATE LIMIT: nginx's HTML PAGE, NOT THE ENGINE'S JSON
		const headers = { "Content-Type": "text/html", ...(queued.retryAfter === undefined ? {} : { "Retry-After": String(queued.retryAfter) }) };
		return new Response("<html><head><title>429 Too Many Requests</title></head></html>", { status: 429, headers });
	}
	const { wait, ...move } = queued;
	if (wait) { await wait; } // THE ENGINE IS STILL THINKING UNTIL THE TEST LETS IT ANSWER
	return json({ type: "bestmove", ...move });
}

function reset() {
	moves.length = 0;
	bodies.length = 0;
}

/**
 * @description Queues the engine's next answer, the server's next AI move
 * @param  {[string]} from [e.g. "e7"]
 * @param  {[string]} to [e.g. "e5"]
 * @param  {[string]} promotion [optional, e.g. "q"]
 * @param  {[Promise]} wait [optional, the engine answers once it settles]
 */
function engineWillPlay(from, to, promotion, wait) {
	moves.push({ from, to, promotion, wait });
}

/**
 * @description Queues the engine's next answer to a draw offer
 * @param  {[number]} winChance [0 - 100, from White's side]
 */
function engineWillScore(winChance, answer = {}) {
	moves.push({ from: "e2", to: "e4", winChance, ...answer });
}

/**
 * @description Queues a 429 Too Many Requests from the engine API's gateway (an HTML page) as the next answer
 * @param  {[number]} retryAfter [optional, the Retry-After header in seconds]
 */
function engineWillThrottle(retryAfter) {
	moves.push({ throttle: true, retryAfter });
}

/**
 * @description How many times the server asked the engine API since the last reset()
 */
const engineCalls = () => bodies.length;

/**
 * @description The JSON bodies the server sent the engine API since the last reset(), in order
 */
const engineBodies = () => bodies;

module.exports = { handle, reset, engineWillPlay, engineWillScore, engineWillThrottle, engineCalls, engineBodies };

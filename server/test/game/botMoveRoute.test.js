/*
 *  botMoveRoute.test.js  --  chess server tests
 *	The analysis board's bot (POST /api/chess/bot-move): a position & a level in, the bot's move out. Nothing is read or saved
 *  The engine is faked here: ai.js's aiMove is replaced before the controller loads it
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const ai = require("../../utils/ai.js");
const dataClient = require("../../dataClient.js");

let asked; // [fen, level] FOR EACH ENGINE REQUEST
ai.aiMove = async (fen, level) => { asked.push([fen, level]); return { from: "e7", to: "e5" }; };
let dataCalls = 0; // ANY DATA SERVICE CALL
for (const name of Object.keys(dataClient)) {
	if (typeof dataClient[name] == "function") { dataClient[name] = async () => { dataCalls++; return { status: 500 }; }; }
}
const { botMove } = require("../../controllers/chess/index.js");

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const MATED = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";

beforeEach(() => { asked = []; dataCalls = 0; });

/**
 * @description Calls the handler with a fake request & response
 * @param  {[any]} body
 * @return {[object]} result [{ status, body }]
 */
async function ask(body) {
	const result = { status: 200, body: undefined };
	const res = {
		status(code) { result.status = code; return res; },
		json(json) { result.body = json; return res; },
	};
	await botMove({ query: {}, params: {}, user: null, body }, res);
	return result;
}

test("a position and a bot's level answer with the bot's move", async () => {
	const answer = await ask({ fen: AFTER_E4, level: 600 });
	assert.equal(answer.status, 200);
	assert.deepEqual(answer.body, { status: 200, move: { from: "e7", to: "e5" } });
	assert.deepEqual(asked, [[AFTER_E4, 600]]);
});

test("text that is no position is refused before the engine", async () => {
	for (const fen of ["hello", 42, undefined, null, ["a"], "8/".repeat(2500)]) {
		const answer = await ask({ fen, level: 600 });
		assert.equal(answer.status, 400, String(fen).slice(0, 20));
		assert.deepEqual(answer.body, { status: 400, message: "Not a position" });
	}
	assert.equal((await ask(undefined)).status, 400, "no body");
	assert.equal(asked.length, 0);
});

test("a finished position is refused", async () => {
	const answer = await ask({ fen: MATED, level: 600 });
	assert.deepEqual([answer.status, answer.body.message], [400, "The game is over there"]);
	assert.equal(asked.length, 0);
});

test("a level no bot plays is refused, with no fallback to the default level", async () => {
	for (const level of [650, "abc", undefined, null, 3, [600], {}]) { // 3: ONE OF THE 8 OLD LEVELS, NOT A BOT'S
		const answer = await ask({ fen: AFTER_E4, level });
		assert.deepEqual([answer.status, answer.body.message], [400, "No bot plays at that level"], String(level));
	}
	assert.equal(asked.length, 0);
});

test("a level sent as text is that level", async () => {
	assert.equal((await ask({ fen: AFTER_E4, level: "1300" })).status, 200);
	assert.deepEqual(asked, [[AFTER_E4, 1300]]);
});

test("nothing is read or saved", async () => {
	await ask({ fen: AFTER_E4, level: 600 });
	assert.equal(dataCalls, 0);
});

test("a position past the fifty-move rule is still played: a draw there is only a claim", async () => {
	const answer = await ask({ fen: "4k3/8/8/8/8/8/4P3/4K2R w K - 100 80", level: 600 });
	assert.equal(answer.status, 200);
});

test("a position that can't come from a game never reaches the engine", async () => {
	const impossible = [
		"4k3/8/8/8/8/8/4R3/4K3 w - - 0 1", // THE SIDE THAT ISN'T MOVING IS IN CHECK: ITS KING COULD BE TAKEN
		"P3k3/8/8/8/8/8/8/4K3 w - - 0 1", // A PAWN ON THE LAST RANK
		"4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1", // CASTLING RIGHTS WITH NO ROOKS
		"QQQQkQQQ/QQQQQQQQ/QQ6/8/8/8/8/4K3 b - - 0 1", // 17 WHITE PIECES
	];
	for (const fen of impossible) {
		const answer = await ask({ fen, level: 600 });
		assert.deepEqual([answer.status, answer.body.message], [400, "Not a position"], fen);
	}
	assert.equal(asked.length, 0);
});

test("the engine is sent the position as chess.js writes it, not the text that came in", async () => {
	assert.equal((await ask({ fen: AFTER_E4.replaceAll(" ", "\t"), level: 600 })).status, 200);
	assert.deepEqual(asked, [[AFTER_E4, 600]]);
});

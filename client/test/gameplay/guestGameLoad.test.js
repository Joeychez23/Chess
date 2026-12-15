/*
 *  guestGameLoad.test.js  --  chess frontend tests
 *	A guest's game is read once on load (issue 653): setInitialData reads it again only after making a new one, whose answer
 *	has no player_color. moves/index.js mixes require & export, so it runs here on stubs
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");

/* ---- moves/index.js on stubs ---- */

const S = globalThis.__GUEST_LOAD = { game: {}, reads: [], calls: [] };
const STUBS = {
	"../state/index.js": "export const game = globalThis.__GUEST_LOAD.game, chessInst = { load() {}, turn: () => 'w' }, fillTiles = () => {};",
	"../validate/index.js": "const S = globalThis.__GUEST_LOAD; export async function getGame() { S.calls.push('get'); return S.reads.shift(); } export async function newGuestAiGame() { S.calls.push('new'); return { status: 200, game_board: 'new' }; } export function validate() {} export function getWatchGame() {}",
	"../ai/turn.js": "export function giveAiTurn() {} export function aiTurnAfter() {}",
	"../utils/index.js": "export function setTiles() {} export function countStartPieces() {}",
	"../menu/offers.js": "export function showGameOver() {} export function syncDrawOffer() {}",
	"../status/index.js": "export const MESSAGE_TIME = 1; export function showStatus() {} export function clearStatus() {}",
	"../status/answer.js": "export function noAnswer(r) { return !r; }",
	"../../i18n/index.js": "export const t = (text) => text;",
	"../bots/say.js": "export async function showBot() {} export function sayLine() {}",
	"../movelist/index.js": "export function setMoves() {} export function addMove() {} export function showOpening() {}",
	"../premove/index.js": "export function clearPremove() {} export function canPremoveNow() {}",
	"../premove/clicks.js": "export function carriedPick() {}",
	"./facing.js": "export function trackMove() {}",
	"./board.js": "export function playMoveSound() {} export function refreshData() {} export function showPosition() {} export function facingLists() {} export function landReadOnly() {}",
	"./opponent.js": "export function setLastOpponentMove() {} export function updateOpponentStateSlide() {} export function checkOpponentMove() {}",
};
const IS_MOVES = (url) => url && url.endsWith("/gameplay/moves/index.js");
registerHooks({
	resolve: (specifier, context, next) => (IS_MOVES(context.parentURL) && STUBS[specifier]
		? { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true } : next(specifier, context)),
	load: (url, context, next) => {
		const out = next(url, context);
		if (!IS_MOVES(url)) { return out; }
		const source = String(out.source).replace(/const (\{[^}]*\}) = require\(("[^"]+")\);/g, "import $1 from $2;"); // ESM CAN'T require
		return { ...out, format: "module", source };
	},
});
const { setInitialData } = require("../../src/js/gameplay/moves/index.js");

const saved = { status: 200, state: "CLOSED", game_board: "saved", player_color: "w" };

beforeEach(() => {
	for (const key of Object.keys(S.game)) { delete S.game[key]; }
	Object.assign(S.game, { GAME_URL: "/api/chess", GAME_ID: "guest-1", PLAYER_ID: "guest-1" });
	S.reads = []; S.calls = [];
});

test("a guest with a saved game: one read", async () => {
	S.reads.push(saved);
	await setInitialData();
	assert.deepEqual(S.calls, ["get"]);
	assert.equal(S.game.response, saved);
	assert.equal(S.game.playerColor, "w");
});

test("a guest with no game: a new one, then it's read for the player's color", async () => {
	S.reads.push({ status: 404 }, saved);
	await setInitialData();
	assert.deepEqual(S.calls, ["get", "new", "get"]);
	assert.equal(S.game.response, saved);
});

test("a signed-in player is read once, a takeback's game isn't read", async () => {
	S.game.PLAYER_ID = "user-1";
	S.reads.push(saved);
	await setInitialData();
	assert.deepEqual(S.calls, ["get"]);
	S.calls = [];
	await setInitialData(saved);
	assert.deepEqual(S.calls, []);
});

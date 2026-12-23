/*
 *  moduleSplits.test.js  --  chess server tests
 *	The files split into folders or sub-files (the chess controller's controllers/chess/, the card engine's turn/, Card Guy)
 *  A split answers with the same exports the one file had, keeps each piece of module state in one file,
 *  and no sub-file loads its parent (a cycle would hand back a half-built module). The chess controller's folder keeps one copy
 *  of the AI turn & analysis maps, and loadMyGame answers the shared handler opening the same way the handlers did
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// The data service's answers, by game id. Set before the folder is loaded: its files take retrieveGame when they're required
const dataClient = require("../../dataClient.js");
const answers = new Map();
const reads = [];
dataClient.retrieveGame = async function (gameId, consistent) {
	reads.push({ gameId, consistent });
	return answers.get(gameId);
};

const chess = require("../../controllers/chess/index.js");
const chessGuards = require("../../controllers/chess/chess.guards.js");

const CHESS_FOLDER = path.join(__dirname, "../../controllers/chess");

function fakeResponse() {
	const res = { code: 200, body: null };
	res.status = function (code) { res.code = code; return res; };
	res.json = function (body) { res.body = body; return res; };
	return res;
}

describe("controllers/chess", () => {
	test("chess/index exports the pre-split set", () => { // & getWatchGame, getLiveGames (spectating), the gauntlet routes, botMove (the analysis board's bot)
		const expected = ["acceptGame", "aiLevel", "aiMoveGame", "analysisGame", "blockOpponent", "botMove", "cancelRematchGame", "challengeGame", "changeGauntlet", "currentGame", "declineDrawGame",
			"declineGame", "declineTakebackGame", "drawGame", "forfeitGame", "forfeitGauntlet", "getChallenge", "getChat", "getExplorer", "getGame", "getGauntlet", "getLevels", "getLiveGames", "getNextPuzzle", "getPgn", "getRatings", "getUserGames", "getWatchGame",
			"httpStatus", "inviteGame", "isStatusDisplay", "joinGame", "leaveAllGames", "listGauntlets", "moveGame", "moveGauntlet", "movePuzzle", "newGame", "nextGauntlet", "notInGame", "notYours", "playerInGame",
			"readSettings", "rematchGame", "reply", "reportGame", "restartGame", "retrieveGame", "reviewGame", "reviewQueue", "showGauntlet", "startGauntlet", "takebackGame", "unfeatureGauntlet", "userPlayerId"];
		assert.deepStrictEqual(Object.keys(chess).sort(), expected);
		for (const name of expected.filter((name) => name != "reviewQueue")) { assert.equal(typeof chess[name], "function", name); }
		assert.equal(typeof chess.reviewQueue.forget, "function"); // The one review queue, for userController's account delete
	});

	test("aiTurns and runningAnalyses live once, in chess.play.js", () => {
		const files = fs.readdirSync(CHESS_FOLDER).filter((file) => file.endsWith(".js"));
		assert.ok(files.includes("chess.play.js"));
		for (const file of files) {
			const source = fs.readFileSync(path.join(CHESS_FOLDER, file), "utf8");
			const declared = source.match(/(const|let|var)\s+(aiTurns|runningAnalyses)\b/g) || [];
			assert.equal(declared.length, file == "chess.play.js" ? 2 : 0, file);
		}
	});

	test("loadMyGame replies 404 and returns null for a missing game", async () => {
		answers.set("gone", { status: 500, message: "Game data not found" });
		const res = fakeResponse();
		const loaded = await chessGuards.loadMyGame({ params: { gameId: "gone" }, user: { user_id: "auth0|alice" } }, res);
		assert.equal(loaded, null);
		assert.equal(res.code, 404); // As moveGame's opening answered it
		assert.deepEqual(res.body, { status: 404, message: "Game data not found" });
	});

	test("loadMyGame returns null after replying for a game the player is not in", async () => {
		answers.set("theirs", { status: 403, message: "Player is not in this game" });
		const signedIn = fakeResponse();
		assert.equal(await chessGuards.loadMyGame({ params: { gameId: "theirs" }, user: { user_id: "auth0|alice" } }, signedIn), null);
		assert.equal(signedIn.code, 403);
		assert.deepEqual(signedIn.body, { status: 403, message: "Player is not in this game" });

		const guest = fakeResponse();
		assert.equal(await chessGuards.loadMyGame({ params: { gameId: "theirs" }, user: null }, guest), null);
		assert.equal(guest.code, 401); // A signed-in player whose token ran out looks like a guest; the client renews the session
		assert.deepEqual(guest.body, { status: 401, message: "NOT SIGNED IN" });
	});

	test("loadMyGame returns the read and passes consistentRead on", async () => {
		const read = { status: 200, game_data: { game_id: "mine" }, message: "Retrieved game id: mine" };
		answers.set("mine", read);
		reads.length = 0;
		const res = fakeResponse();
		assert.equal(await chessGuards.loadMyGame({ params: { gameId: "mine" }, user: { user_id: "auth0|alice" } }, res, { consistentRead: true }), read);
		assert.equal(await chessGuards.loadMyGame({ params: { gameId: "mine" }, user: { user_id: "auth0|alice" } }, res), read);
		assert.deepEqual(reads, [{ gameId: "mine", consistent: true }, { gameId: "mine", consistent: undefined }]);
		assert.equal(res.body, null); // Nothing sent: the handler answers
	});
});

/* ---------------------------------------------------------------- */
// The Card Engine's turn/ & Card Guy
/* ---------------------------------------------------------------- */

const ROOT = path.join(__dirname, "../../..");

// The names a file declares at module level that can change after load: every `let`, and a Map, Set or WeakMap
function stateNames(source) {
	const names = [];
	for (const match of source.matchAll(/^(?:let (\w+)|(?:const|var) (\w+) = new (?:Map|Set|WeakMap)\()/gm)) { names.push(match[1] || match[2]); }
	return names;
}

// A split's sub-files: the files beside `parent` whose names start with `prefix` and a dot, so one added later is checked too
const subFilesOf = (parent, prefix) => fs.readdirSync(path.join(ROOT, path.dirname(parent)))
	.filter((name) => name.startsWith(`${prefix}.`)).map((name) => path.posix.join(path.dirname(parent), name));

// One split: `parent` is the file the others import through, `subFiles` are the private files beside it
function checkSplit(parent, subFiles, exportNames) {
	const parentPath = path.join(ROOT, parent);
	assert.deepEqual(Object.keys(require(parentPath)).sort(), exportNames, "the same exports as the one file had");
	assert.ok(subFiles.length > 0, "the file is split");

	const seen = new Map();
	for (const file of [parent, ...subFiles]) {
		const source = fs.readFileSync(path.join(ROOT, file), "utf8");
		for (const name of stateNames(source)) {
			assert.ok(!seen.has(name), `${name} is module state in both ${seen.get(name)} and ${file}`);
			seen.set(name, file);
		}
		if (file !== parent) {
			const up = path.relative(path.dirname(path.join(ROOT, file)), parentPath);
			assert.ok(!source.includes(`"./${up}"`) && !source.includes(`'./${up}'`), `${file} loads its parent ${up}`);
		}
	}
}

test("cards-engine/turn/ answers as turn.js did", () => {
	checkSplit("cards-engine/turn/index.js", subFilesOf("cards-engine/turn/index.js", "turn"),
		["PASSIVES", "PASSIVE_CHANCE", "act", "actionKey", "barKey", "endTurn", "isLegal", "legalActions", "noAction", "startTurn"]);
	assert.ok(!fs.existsSync(path.join(ROOT, "cards-engine/turn.js")), "turn.js is gone: one way in");
});

test("Card Guy's index answers as it did, with the guesses and the free discard in their own files", () => {
	checkSplit("server/utils/card-guy/index.js", subFilesOf("server/utils/card-guy/index.js", "cardGuy"),
		["MAX_EVALS", "cardGuyTurn", "evaluate", "otherColor", "scoreTurn"]);
});

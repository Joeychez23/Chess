/*
 *  dataClient.test.js  --  chess server tests
 *	The Data Service Client (server/dataClient.js)
 *  When the data service is down, slow or refuses the signature, the player gets 503 "Try again in a moment" & nothing was seen saved.
 *  A write that saves but answers too late is read back: the player gets what was saved & the other player is told (#281).
 *  Accepting an invite never costs the player their open game when the invite can't be accepted.
 *  A signed in player whose token runs out mid-request gets 401 "SESSION EXPIRED" (the client refreshes & retries), never "not in this game" (#278)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const testServer = require("../helpers/server.js");
const { call, player, named, peek, listen, engineWillPlay, dataServiceWillAnswer, dataServiceWillStall, dataServiceWillWait } = testServer;
const { friendGame } = require("../helpers/games.js");
const { sleep } = require("../helpers/testKit.js");
const { timeouts, withRequest, retrieveGame, newCardsGame, saveCardsState } = require("../../dataClient.js");
const keys = require("../../../data-service/test/helpers/keys.js");
const config = require("../../config");
const db = require("../../../data-service/db/index.js"); // THE DATA SERVICE'S OWN SAVES, TO SET UP A RACE

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

/**
 * @description Runs fn with one config value changed, then puts it back
 */
async function withConfig(name, value, fn) {
	const saved = config[name];
	config[name] = value;
	try { return await fn(); } finally { config[name] = saved; }
}

/**
 * @description Alice's AI game with one move made, the game id
 */
async function aliceGame() {
	const alice = player("alice");
	const made = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
	return { alice, gameId: made.game_id };
}

/* ---------------------------------------------------------------- */
// Data Service Down
/* ---------------------------------------------------------------- */

describe("when the data service can't answer", () => {
	test("down: 503 Try again in a moment, and the game is as it was", async () => {
		const { alice, gameId } = await aliceGame();
		const before = peek("chess_db", gameId);
		const closed = http.createServer().listen(0, "127.0.0.1"); // A PORT NOTHING ANSWERS ON ONCE IT'S CLOSED
		await new Promise((resolve) => closed.once("listening", resolve));
		const deadUrl = `http://127.0.0.1:${closed.address().port}`;
		await new Promise((resolve) => closed.close(resolve));

		const moved = await withConfig("dataServiceUrl", deadUrl, () => call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } }));
		assert.equal(moved.http, 503);
		assert.equal(moved.message, "Try again in a moment");
		assert.deepEqual(peek("chess_db", gameId), before);
		assert.equal((await call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } })).status, 200); // BACK UP: THE MOVE GOES THROUGH
	});

	test("slower than 3 seconds counts as down", async () => {
		const { alice } = await aliceGame();
		const slow = http.createServer(() => { }).listen(0, "127.0.0.1"); // NEVER ANSWERS
		await new Promise((resolve) => slow.once("listening", resolve));
		try {
			const started = Date.now();
			const read = await withConfig("dataServiceUrl", `http://127.0.0.1:${slow.address().port}`, () => call("GET", "/api/chess/user/alice", { as: alice }));
			assert.equal(read.http, 503);
			assert.ok(Date.now() - started < 5000);
		} finally {
			slow.closeAllConnections();
			slow.close();
		}
	});

	test("a wrong DATA_SERVICE_SECRET is a setup problem: 503, not a refusal the player sees", async () => {
		const { alice, gameId } = await aliceGame();
		const read = await withConfig("dataServiceSecret", "a-different-secret-0123456789abcdef-xyz", () => call("GET", `/api/chess/game/${gameId}`, { as: alice }));
		assert.equal(read.http, 503);
	});

	test("a crash in the data service (its error handler's 500) is down: 503", async () => {
		const { alice, gameId } = await aliceGame();
		const { DynamoDB } = require("../../../data-service/node_modules/@aws-sdk/client-dynamodb");
		const getItem = DynamoDB.prototype.getItem;
		DynamoDB.prototype.getItem = async () => { throw new Error("Read failed"); };
		let read;
		try {
			read = await call("GET", `/api/chess/game/${gameId}`, { as: alice });
		} finally {
			DynamoDB.prototype.getItem = getItem;
		}
		assert.equal(read.http, 503);
		assert.equal(read.message, "Try again in a moment");
	});
});

describe("a status the data service answers on purpose", () => {
	test("a 500 it answered (a save that lost every try) reaches the caller as the answer, not as down", async () => {
		const { gameId } = await aliceGame();
		dataServiceWillAnswer(`/games/${gameId}`, 500, "Rematch failed");
		assert.deepEqual(await withRequest({ cookies: {} }, () => retrieveGame(gameId)), { status: 500, message: "Rematch failed" });
	});

	test("a 404 (a missing game) reaches the caller as the answer", async () => {
		const answer = await withRequest({ cookies: {} }, () => retrieveGame("missing"));
		assert.deepEqual(answer, { status: 404, message: "Game data not found" });
	});
});

/* ---------------------------------------------------------------- */
// Saved, But Answered Too Late
/* ---------------------------------------------------------------- */

/**
 * @description Runs fn with writes timing out after 300 ms, then puts it back
 */
async function withShortWrites(fn) {
	const saved = timeouts.POST;
	timeouts.POST = 300;
	try { return await fn(); } finally { timeouts.POST = saved; }
}

describe("a write that saves but answers too late", () => {
	test("a card game save (PUT) that answers too late is unanswered, not lost", async () => {
		const state = JSON.stringify({ v: 1 });
		const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
		const made = await withRequest({ cookies: {} }, () => newCardsGame({ color: "w", state, fen }));
		const gameId = made.game_data.game_id;
		const req = { cookies: { guest_game: made.guest_token } };
		dataServiceWillStall(`/games/${gameId}/cards`);
		const saved = timeouts.PUT;
		assert.equal(saved, timeouts.POST); // A PUT IS A WRITE: IT HAS A TIMEOUT OF ITS OWN, AS LONG AS A POST'S
		timeouts.PUT = 300;
		try {
			await assert.rejects(withRequest(req, () => saveCardsState(gameId, 1, state, { fen })), (err) => err.unanswered === true);
		} finally { timeouts.PUT = saved; }
		assert.equal(peek("chess_db", gameId).cards_version.N, "2"); // IT SAVED, ONLY THE ANSWER WAS LATE
	});

	test("a move: the player gets the saved board and the opponent's board and Home are told", async () => {
		const { white: alice, black: bob, gameId } = await friendGame();
		const bobsTab = await listen(bob, gameId);
		dataServiceWillStall(`/games/${gameId}/move`);

		const moved = await withShortWrites(() => call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } }));
		assert.equal(moved.http, 200);
		assert.equal(moved.message, "Validation Successful");
		assert.equal(moved.game_board, peek("chess_db", gameId).game_board.S);
		assert.match(moved.game_board, / b /); // BLACK'S TURN
		assert.deepEqual(await bobsTab.heard("move"), { game_id: gameId, player_id: "alice" });
		assert.deepEqual(await bobsTab.heard("games"), { game_id: gameId });
	});

	test("a move that didn't save is still 503", async () => {
		const { white: alice, gameId } = await friendGame();
		dataServiceWillStall(`/games/${gameId}/move`);
		const moved = await withShortWrites(() => call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e5"] } })); // NOT LEGAL, NOTHING SAVES
		assert.equal(moved.http, 503);
	});

	test("a forfeit: the opponent's board opens the menu", async () => {
		const { white: alice, black: bob, gameId } = await friendGame();
		const bobsTab = await listen(bob, gameId);
		dataServiceWillStall(`/games/${gameId}/forfeit`);

		const forfeited = await withShortWrites(() => call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice }));
		assert.equal(forfeited.http, 200);
		assert.equal(forfeited.winner, "b");
		assert.equal((await bobsTab.heard("game-over")).winner, "b");
	});

	test("an accept: the player gets the open game and the inviter's Home is told", async () => {
		const [alice, bob] = ["alice", "bob"].map(player);
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		const alicesTab = await listen(alice);
		dataServiceWillStall(`/games/${invite.game_id}/accept`);

		const accepted = await withShortWrites(() => call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} }));
		assert.equal(accepted.http, 200);
		assert.equal(accepted.state, "OPEN");
		assert.deepEqual(await alicesTab.heard("games"), { game_id: invite.game_id });
	});

	test("a rematch: the press that started it gets the new game and the other board loads it", async () => {
		const { white: alice, black: bob, gameId } = await friendGame();
		await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice });
		const alicesTab = await listen(alice, gameId);
		await call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice });
		dataServiceWillStall(`/games/${gameId}/rematch`);

		const pressed = await withShortWrites(() => call("POST", `/api/chess/game/${gameId}/rematch`, { as: bob }));
		assert.equal(pressed.http, 200);
		assert.equal(pressed.new_game_id, peek("chess_db", gameId).rematch_game_id.S);
		assert.deepEqual(await alicesTab.heard("rematch"), { game_id: gameId, new_game_id: pressed.new_game_id });
	});

	test("a rematch whose list save failed: pressing again reaches the data service, which repairs it, and the other board loads it", async () => {
		const { white: alice, black: bob, gameId } = await friendGame();
		await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice });
		const bobsTab = await listen(bob, gameId);
		await call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice });
		const { DynamoDB } = require("../../../data-service/node_modules/@aws-sdk/client-dynamodb");
		const updateItem = DynamoDB.prototype.updateItem;
		DynamoDB.prototype.updateItem = async (params) => {
			if (params.Key.user_id?.S == alice.id) { throw new Error("Save failed"); }
			return updateItem(params);
		};
		let failed;
		try {
			failed = await call("POST", `/api/chess/game/${gameId}/rematch`, { as: bob });
		} finally {
			DynamoDB.prototype.updateItem = updateItem;
		}
		assert.equal(failed.new_game_id, undefined);

		const again = await call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice });
		assert.equal(again.new_game_id, peek("chess_db", gameId).rematch_game_id.S);
		assert.ok(JSON.parse(peek("user_db", alice.id).open_games.S).includes(again.new_game_id));
		assert.deepEqual(await bobsTab.heard("rematch"), { game_id: gameId, new_game_id: again.new_game_id });
	});

	test("a first rematch press: waiting", async () => {
		const { white: alice, gameId } = await friendGame();
		await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice });
		dataServiceWillStall(`/games/${gameId}/rematch`);
		const pressed = await withShortWrites(() => call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice }));
		assert.equal(pressed.http, 200);
		assert.equal(pressed.waiting, true);
	});

	test("Delete my account waits longer than other writes for its answer", async () => {
		const alice = player("alice");
		await call("GET", "/api/chess/user/alice", { as: alice }); // MAKES ALICE'S ROW
		const hold = dataServiceWillWait("/users/me/delete");
		const deleted = withShortWrites(async () => {
			const answer = call("DELETE", "/api/user", { as: alice });
			await hold.reached;
			await sleep(600); // TWICE THE SHORTENED WRITE TIMEOUT
			hold.release();
			return answer;
		});
		assert.equal((await deleted).status, 200);
		assert.equal(peek("user_db", "alice"), undefined);
	});
});

/* ---------------------------------------------------------------- */
// Accepting An Invite
/* ---------------------------------------------------------------- */

describe("accepting an invite", () => {
	test("an inviter in another friend game: the invite is dropped and the player keeps their own game", async () => {
		const [alice, bob, carol] = ["alice", "bob", "carol"].map(player);
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		const { gameId: bobsGameId } = await friendGame({ white: carol, black: bob }); // BOB PLAYS CAROL (ALICE'S INVITE WAITS)
		await db.initializeGame("race1", "alice", "dave", false, { start_params: { color: "w" }, inviter_id: "dave" }); // ALICE STARTED ANOTHER FRIEND GAME A MOMENT AGO (ACCEPTING ONE CANCELS HER INVITE, SO ONLY A RACE GETS HERE)

		const accepted = await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: { replace_current: true } });
		assert.equal(accepted.message, "They're in another game now");
		assert.equal(peek("chess_db", bobsGameId).state.S, "OPEN"); // NOT FORFEITED
		assert.equal(peek("chess_db", invite.game_id), undefined); // THE INVITE IS DROPPED
	});

	test("with replace_current the open friend game is forfeited and the new one starts", async () => {
		const [alice, bob, carol] = ["alice", "bob", "carol"].map(player);
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		const { gameId: bobsGameId } = await friendGame({ white: carol, black: bob });

		const open = await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
		assert.equal(open.status, 409);
		assert.equal(open.game_id, bobsGameId);
		assert.equal(open.open, true);
		const accepted = await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: { replace_current: true } });
		assert.equal(accepted.state, "OPEN");
		assert.equal(peek("chess_db", bobsGameId).winner.S, "w"); // CAROL (WHITE) WINS THE FORFEIT
	});
});

/* ---------------------------------------------------------------- */
// A Session That Runs Out Mid-Request (#278)
/* ---------------------------------------------------------------- */

describe("a session that runs out mid-request", () => {
	test("the AI's save refused for the player's token: 401 SESSION EXPIRED, and the retry saves the move", async () => {
		const { alice, gameId } = await aliceGame();
		await call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } });

		engineWillPlay("e7", "e5");
		dataServiceWillAnswer(`/games/${gameId}/ai-move`, 401, "Bad player token"); // THE TOKEN RAN OUT WHILE THE ENGINE THOUGHT
		const expired = await call("POST", `/api/chess/game/${gameId}/ai-move`, { as: alice });
		assert.equal(expired.http, 401);
		assert.equal(expired.message, "SESSION EXPIRED");

		engineWillPlay("e7", "e5");
		const retried = await call("POST", `/api/chess/game/${gameId}/ai-move`, { as: alice }); // AFTER THE CLIENT'S REFRESH
		assert.equal(retried.status, 200);
		assert.deepEqual(retried.ai_move, { from: "e7", to: "e5" });
	});

	test("a signed in player's read refused for their token is 401 SESSION EXPIRED, not 403", async () => {
		const { alice, gameId } = await aliceGame();
		dataServiceWillAnswer(`/games/${gameId}`, 401, "No player");
		const read = await call("GET", `/api/chess/game/${gameId}`, { as: alice });
		assert.equal(read.http, 401);
		assert.equal(read.message, "SESSION EXPIRED");
	});

	test("a player whose session ended (logout on another device) is 401 SESSION EXPIRED, so the client's refresh signs them out", async () => {
		const { alice, gameId } = await aliceGame();
		await db.endSession("alice", "test-sid");
		const read = await call("GET", `/api/chess/game/${gameId}`, { cookie: `access_token=${keys.sessionToken(alice.user)}` });
		assert.equal(read.http, 401);
		assert.equal(read.message, "SESSION EXPIRED");
	});

	test("the player is decided when the request starts: a token that runs out later is still sent, & its refusal is SESSION EXPIRED", async () => {
		const { alice, gameId } = await aliceGame();
		const req = { cookies: { access_token: keys.sessionToken(alice.user, { expiresIn: "1s" }) } };
		await withRequest(req, async () => {
			await sleep(1100); // WAITING ON THE ENGINE
			await assert.rejects(retrieveGame(gameId), { name: "SessionExpired" });
		});
	});

	test("a guest's refusal is still an answer", async () => {
		const { gameId } = await aliceGame();
		const answer = await withRequest({ cookies: {} }, () => retrieveGame(gameId));
		assert.equal(answer.status, 401);
	});
});

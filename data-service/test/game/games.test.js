/*
 *  games.test.js  --  data service tests
 *	Game Routes (controllers/game/)
 *  Each route only acts for the player in the request, only on a game they're in, and only saves what the action allows.
 *  Every refused request leaves the stored game exactly as it was
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, sessionToken, guestCookie, peek, dynamoError } = service;
const db = require("../../db/index.js");
const { friendGame, refused } = require("../helpers/games.js");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const { tamper } = require("../helpers/keys.js");

useService();

const { alice, bob, mallory } = players;

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

const aiGame = (gameId, playerId, color) => db.initializeGame(gameId, color == "b" ? "CHESS_AI" : playerId, color == "b" ? playerId : "CHESS_AI", 3, { start_params: { color: color || "w" } });
const board = (gameId) => peek("chess_db", gameId).game_board.S;


/* ---------------------------------------------------------------- */
// Health & Bodies
/* ---------------------------------------------------------------- */

describe("health and bodies", () => {
	test("/health answers without a player or the tables", async () => {
		const response = await call("GET", "/health");
		assert.equal(response.http, 200);
		assert.equal(response.message, "OK");
	});

	test("an action that doesn't exist is refused", async () => {
		assert.equal((await call("POST", "/games/game1/delete", { as: alice })).http, 404);
		assert.equal((await call("POST", "/put-item", { as: alice, body: { TableName: "chess_db" } })).http, 404);
	});

	test("only JSON bodies, at most 16kb", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, raw: "from=e2&to=e4", type: "application/x-www-form-urlencoded" }, 415);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, raw: "{ from: e2" }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, raw: JSON.stringify({ from: "e2", to: "e4", pad: "x".repeat(17 * 1024) }) }, 413);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: ["e2", "e4"] }, 400);
	});

	test("a refusal is logged with the route and why, never the body or the token", async (t) => {
		await aiGame("game1", "alice");
		service.signIn("alice");
		const token = sessionToken(alice.user);
		const lines = [];
		const log = t.mock.method(console, "log", (line) => lines.push(`${line}`));
		await call("POST", "/games/game1/move", { token, body: { from: "e2", to: "e4", game_board: "SECRET-BOARD" } });
		log.mock.restore();
		assert.deepEqual(lines, ["REFUSED POST /games/game1/move 400 Not allowed: game_board"]);
		assert.ok(!lines.join().includes(token) && !lines.join().includes("SECRET-BOARD"));
	});
});

/* ---------------------------------------------------------------- */
// Players
/* ---------------------------------------------------------------- */

describe("who's asking", () => {
	test("nobody, a changed or expired token, a refresh token or a changed guest cookie is refused", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "GET", "/games/game1", {}, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: tamper(sessionToken(bob.user), { user: alice.user }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { expired: true }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { type: "refresh" }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { cookie: tamper(guestCookie("game2"), { game_id: "game1" }) }, 401);
	});

	test("only a token this service signed: another key's, an HS256 or a none token is refused", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { key: "stranger" }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { key: "next" }) }, 401); // ONLY THE CHESS SERVER HAS THE NEXT KEY, THIS SERVICE SIGNS WITH IT ONCE IT'S CHANGED
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { algorithm: "HS256" }) }, 401); // THE PUBLIC KEY AS AN HMAC SECRET, WITH THE REAL kid
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { algorithm: "HS256", secret: "test-jwt-secret" }) }, 401); // LIKE A TOKEN FROM BEFORE #252
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: sessionToken(alice.user, { algorithm: "none" }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { cookie: guestCookie("game1", { algorithm: "none" }) }, 401);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { token: guestCookie("game1") }, 401); // A GUEST'S TOKEN CAN'T ACT FOR A PLAYER
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { cookie: sessionToken(alice.user) }, 401); // NOR A PLAYER'S AS A GUEST'S
	});

	test("while the key is being changed, a token signed with the old key still works", async () => {
		await aiGame("game1", "alice");
		service.signIn("alice");
		assert.equal((await call("GET", "/games/game1", { token: sessionToken(alice.user, { key: "old" }) })).status, 200); // SESSION_PUBLIC_KEY_OLD
	});

	test("a player only sees their own games", async () => {
		await friendGame("game1", "alice", "bob");
		assert.equal((await call("GET", "/games/game1", { as: alice })).game_data.game_id, "game1");
		assert.equal((await call("GET", "/games/game1", { as: bob })).status, 200);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { as: mallory }, 403);
		const missing = await call("GET", "/games/missing", { as: alice });
		assert.deepEqual([missing.http, missing.status, missing.message], [404, 404, "Game data not found"]); // NOT FOUND, NOT A FAULT
		assert.equal((await call("GET", "/games/missing")).message, "Game data not found"); // EVEN WITH NO PLAYER (A NEW GUEST'S FIRST GAME), AN EXISTING GAME STILL NEEDS ONE
	});

	test("a guest is only in their own game, even when their game id is another player's id or CHESS_AI", async () => {
		await aiGame("guest1", "guest1");
		await aiGame("game1", "alice");
		await friendGame("game2", "alice", "bob");
		assert.equal((await call("GET", "/games/guest1", { guest: "guest1" })).status, 200);
		await refused([["chess_db", "game1"]], "GET", "/games/game1", { guest: "CHESS_AI" }, 403);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/ai-move", { guest: "CHESS_AI", body: { from: "e7", to: "e5" } }, 403);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/forfeit", { guest: "alice" }, 403);
		await refused([["chess_db", "game2"]], "GET", "/games/game2", { guest: "alice" }, 403);
	});
});

/* ---------------------------------------------------------------- */
// Moves
/* ---------------------------------------------------------------- */

describe("move", () => {
	test("a legal move on the player's turn is played on the stored board and saved", async () => {
		await friendGame("game1", "alice", "bob");
		const moved = await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		assert.equal(moved.http, 200);
		assert.deepEqual(moved.game_data.moves, ["e4"]);
		assert.equal(board("game1"), "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
		assert.equal((await call("POST", "/games/game1/move", { as: bob, body: { from: "e7", to: "e5" } })).status, 200);
	});

	test("an illegal move, a move out of turn, or a move in someone else's game changes nothing", async () => {
		await friendGame("game1", "alice", "bob");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e5" } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e7", to: "e5" } }, 400); // BLACK'S PIECE
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: bob, body: { from: "e7", to: "e5" } }, 409); // WHITE TO MOVE
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: mallory, body: { from: "e2", to: "e4" } }, 403);
	});

	test("a board, a FEN or extra fields sent with or instead of a move are refused", async () => {
		await friendGame("game1", "alice", "bob");
		const fen = "rnbqkbnr/pppppppp/8/8/8/8/8/4K3 w kq - 0 1";
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { game_board: fen } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4", game_board: fen } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4", player_id: "bob" } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { move: ["e2", "e4"] } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: ["e2"], to: "e4" } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4", promotion: "k" } }, 400);
	});

	test("an invite that wasn't accepted, or a game that's over, takes no moves", async () => {
		await friendGame("game1", "alice", "bob", { pending: true });
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } }, 409);
		await friendGame("game2", "alice", "bob");
		await call("POST", "/games/game2/forfeit", { as: bob });
		await refused([["chess_db", "game2"]], "POST", "/games/game2/move", { as: alice, body: { from: "e2", to: "e4" } }, 409);
	});

	test("checkmate closes the game and rates it", async () => {
		await friendGame("game1", "alice", "bob");
		const moves = [[alice, "f2", "f3"], [bob, "e7", "e5"], [alice, "g2", "g4"], [bob, "d8", "h4"]]; // FOOL'S MATE
		let last;
		for (const [who, from, to] of moves) { last = await call("POST", "/games/game1/move", { as: who, body: { from, to } }); }
		assert.equal(last.game_data.state, "CLOSED");
		assert.equal(last.game_data.winner, "b");
		assert.equal(last.game_data.reason, "checkmate");
		assert.equal(peek("chess_db", "game1").state.S, "CLOSED");
		assert.equal(Number(peek("user_db", "bob").rating.N), 1520);
		assert.equal(Number(peek("user_db", "alice").rating.N), 1480);
		assert.equal(peek("chess_db", "game1").expireAt, undefined); // FINISHED FRIEND GAMES ARE KEPT
	});

	/**
	 * @description Plays fool's mate up to the mating move, then plays it with one table's writes failing
	 * @return {[object]} { response (the mating move's), before (the stored game before it) }
	 */
	async function mateWhileFailing(t, tableName) {
		await friendGame("game1", "alice", "bob");
		for (const [who, from, to] of [[alice, "f2", "f3"], [bob, "e7", "e5"], [alice, "g2", "g4"]]) { await call("POST", "/games/game1/move", { as: who, body: { from, to } }); }
		const before = peek("chess_db", "game1");
		const updateItem = DynamoDB.prototype.updateItem;
		const failing = t.mock.method(DynamoDB.prototype, "updateItem", async (params) => {
			if (params.TableName == tableName) { throw dynamoError("ProvisionedThroughputExceededException", "Throughput exceeds the current capacity"); }
			return updateItem(params);
		});
		const response = await call("POST", "/games/game1/move", { as: bob, body: { from: "d8", to: "h4" } });
		failing.mock.restore();
		return { response, before };
	}

	test("a closing move whose write fails saves nothing, and the retry closes the game", async (t) => {
		const { response, before } = await mateWhileFailing(t, "chess_db");
		assert.equal(response.http, 500); // THE CHESS SERVER TELLS THE PLAYER TO TRY AGAIN
		assert.deepEqual([response.status, response.crashed], [500, true]); // THE ERROR HANDLER'S 500: THE CHESS SERVER TREATS IT AS DOWN
		assert.deepEqual(peek("chess_db", "game1"), before);

		const retry = await call("POST", "/games/game1/move", { as: bob, body: { from: "d8", to: "h4" } });
		assert.equal(retry.game_data.state, "CLOSED");
		assert.equal(Number(peek("user_db", "bob").rating.N), 1520);
	});

	test("a closing move stays closed when the work after it fails", async (t) => {
		const { response } = await mateWhileFailing(t, "user_db");
		assert.equal(response.http, 200);
		assert.equal(response.game_data.state, "CLOSED");
		const stored = peek("chess_db", "game1");
		assert.equal(stored.state.S, "CLOSED");
		assert.equal(stored.game_board.S, response.game_data.game_board);
		assert.equal((await db.pruneOpenGames((await db.retrieveUser("alice")).user_data)).friend_game_id, null); // THE STALE LIST ENTRY ISN'T AN OPEN GAME
	});

	test("a promotion is saved as the piece picked", async () => {
		await db.initializeGame("game1", "alice", "bob", false, { start_params: { color: "w", fen: "8/4P3/8/8/8/k7/8/4K3 w - - 0 1" }, inviter_id: "alice" });
		const moved = await call("POST", "/games/game1/move", { as: alice, body: { from: "e7", to: "e8", promotion: "n" } });
		assert.equal(moved.http, 200);
		assert.deepEqual(moved.game_data.moves, ["e8=N"]);
	});
});

/* ---------------------------------------------------------------- */
// AI Moves
/* ---------------------------------------------------------------- */

describe("opening", () => {
	const NAJDORF = { eco: "B90", name: "Sicilian Defense: Najdorf Variation" };

	test("saves on the current board, a closed game too, & touches nothing else", async () => {
		await friendGame("game1", alice.id, bob.id);
		const before = peek("chess_db", "game1");
		const saved = await call("POST", "/games/game1/opening", { as: bob, body: { board: before.game_board.S, ...NAJDORF } });
		assert.equal(saved.http, 200);
		assert.deepEqual(JSON.parse(saved.game_data.opening), NAJDORF);
		const { opening, ...rest } = peek("chess_db", "game1");
		assert.deepEqual(rest, before);
		assert.deepEqual(JSON.parse(opening.S), NAJDORF);

		await call("POST", "/games/game1/forfeit", { as: bob });
		assert.equal((await call("POST", "/games/game1/opening", { as: alice, body: { board: board("game1"), eco: "A00", name: "Amar Opening" } })).http, 200);
		assert.equal(peek("chess_db", "game1").state.S, "CLOSED");
	});

	test("refused: an old board, someone not in the game, no player, a bad shape or another field", async () => {
		await friendGame("game1", alice.id, bob.id);
		const fen = board("game1");
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		const current = board("game1");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/opening", { as: alice, body: { board: fen, ...NAJDORF } }, 409);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/opening", { as: mallory, body: { board: current, ...NAJDORF } }, 403);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/opening", { body: { board: current, ...NAJDORF } }, 401);
		for (const bad of [{ eco: "Z90" }, { eco: "B900" }, { eco: 90 }, { name: "" }, { name: 5 }, { name: "x".repeat(151) }, { board: 5 }]) {
			await refused([["chess_db", "game1"]], "POST", "/games/game1/opening", { as: alice, body: { board: current, ...NAJDORF, ...bad } }, 400);
		}
		await refused([["chess_db", "game1"]], "POST", "/games/game1/opening", { as: alice, body: { board: current, ...NAJDORF, winner: "w" } }, 400);
	});
});

describe("ai-move", () => {
	test("the AI's move is saved on its turn, asked for by the player in the game", async () => {
		await aiGame("game1", "alice");
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		const moved = await call("POST", "/games/game1/ai-move", { as: alice, body: { from: "e7", to: "e5" } });
		assert.equal(moved.http, 200);
		assert.deepEqual(moved.game_data.moves, ["e4", "e5"]);
	});

	test("not on the player's turn, not in a friend game, not illegal, not by someone else", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/ai-move", { as: alice, body: { from: "e2", to: "e4" } }, 409); // ALICE TO MOVE
		assert.equal((await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } })).status, 200);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/move", { as: alice, body: { from: "d2", to: "d4" } }, 409); // NOW IT'S THE AI'S TURN
		await refused([["chess_db", "game1"]], "POST", "/games/game1/ai-move", { as: alice, body: { from: "e7", to: "e4" } }, 400);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/ai-move", { as: mallory, body: { from: "e7", to: "e5" } }, 403);
		await friendGame("game2", "alice", "bob");
		await refused([["chess_db", "game2"]], "POST", "/games/game2/ai-move", { as: alice, body: { from: "e2", to: "e4" } }, 409);
	});

	test("a guest plays their own AI game", async () => {
		await aiGame("guest1", "guest1", "b"); // THE AI PLAYS WHITE
		assert.equal((await call("POST", "/games/guest1/ai-move", { guest: "guest1", body: { from: "d2", to: "d4" } })).status, 200);
		assert.equal((await call("POST", "/games/guest1/move", { guest: "guest1", body: { from: "d7", to: "d5" } })).status, 200);
	});
});

/* ---------------------------------------------------------------- */
// Forfeit
/* ---------------------------------------------------------------- */

describe("forfeit", () => {
	test("the other side wins and the game is closed once", async () => {
		await friendGame("game1", "alice", "bob");
		const closed = await call("POST", "/games/game1/forfeit", { as: alice });
		assert.equal(closed.game_data.winner, "b");
		assert.equal(peek("chess_db", "game1").reason.S, "forfeit");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/forfeit", { as: bob }, 409);
	});

	test("an AI game can be forfeited, an invite can't, and nobody else can", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/forfeit", { as: mallory }, 403);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/forfeit", { as: alice, body: { winner: "w" } }, 400);
		assert.equal((await call("POST", "/games/game1/forfeit", { as: alice })).game_data.winner, "b"); // THE AI PLAYS BLACK
		await friendGame("game2", "alice", "bob", { pending: true });
		await refused([["chess_db", "game2"]], "POST", "/games/game2/forfeit", { as: bob }, 409);
	});
});

/* ---------------------------------------------------------------- */
// Ratings
/* ---------------------------------------------------------------- */

describe("ratings", () => {
	test("both players' ratings, only for a player in the game", async () => {
		await friendGame("game1", "alice", "bob");
		const response = await call("GET", "/games/game1/ratings", { as: alice });
		assert.deepEqual(response.ratings, { alice: { rating: 1500, rated_games: 0 }, bob: { rating: 1500, rated_games: 0 } }); // readRating, THE CHESS SERVER ADDS provisional (ratingSummary)
		await refused([["chess_db", "game1"]], "GET", "/games/game1/ratings", { as: mallory }, 403);
	});
});

/* ---------------------------------------------------------------- */
// Takeback
/* ---------------------------------------------------------------- */

describe("takeback", () => {
	const saved = (gameId) => JSON.parse(peek("chess_db", gameId).moves.S);
	const move = (path, from, to) => call("POST", `/games/game1/${path}`, { as: alice, body: { from, to } });

	test("on the player's turn takes back the AI's reply and their move", async () => {
		await aiGame("game1", "alice");
		await move("move", "e2", "e4");
		await move("ai-move", "e7", "e5");
		const after = board("game1");
		await move("move", "g1", "f3");
		await move("ai-move", "b8", "c6");

		const response = await call("POST", "/games/game1/takeback", { as: alice });
		assert.equal(response.status, 200, response.message);
		assert.deepEqual(saved("game1"), ["e4", "e5"]);
		assert.equal(board("game1"), after);
	});

	test("on the AI's turn takes back only the player's move", async () => {
		await aiGame("game1", "alice");
		const start = board("game1");
		await move("move", "e2", "e4");

		assert.equal((await call("POST", "/games/game1/takeback", { as: alice })).status, 200);
		assert.deepEqual(saved("game1"), []);
		assert.equal(board("game1"), start);
	});

	test("takes the saved opening off and gives the draw offer back", async () => {
		await aiGame("game1", "alice");
		await move("move", "e2", "e4");
		await db.saveOpening("game1", board("game1"), { eco: "B00", name: "King's Pawn Game" });
		await call("POST", "/games/game1/draw", { as: alice });

		assert.equal((await call("POST", "/games/game1/takeback", { as: alice })).status, 200);
		const stored = peek("chess_db", "game1");
		assert.equal(stored.opening, undefined);
		assert.equal(stored.draw_offer_player_id, undefined);
		assert.equal(stored.draw_offered_w, undefined);
	});

	test("refused with nothing of the player's to take back", async () => {
		await aiGame("game1", "alice");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/takeback", { as: alice }, 409);

		await aiGame("game2", "alice", "b"); // THE AI GOES FIRST
		await call("POST", "/games/game2/ai-move", { as: alice, body: { from: "e2", to: "e4" } });
		await refused([["chess_db", "game2"]], "POST", "/games/game2/takeback", { as: alice }, 409);
	});

	test("refused for another player, a closed game and a body", async () => {
		await aiGame("game1", "alice");
		await move("move", "e2", "e4");
		await refused([["chess_db", "game1"]], "POST", "/games/game1/takeback", { as: mallory }, 403);
		await refused([["chess_db", "game1"]], "POST", "/games/game1/takeback", { as: alice, body: { count: 5 } }, 400);

		await call("POST", "/games/game1/forfeit", { as: alice });
		await refused([["chess_db", "game1"]], "POST", "/games/game1/takeback", { as: alice }, 409);
	});

	test("friend games: the request is saved with its move, the opponent's press runs the undo and counts it", async () => {
		await friendGame("game2", "alice", "bob");
		await call("POST", "/games/game2/move", { as: alice, body: { from: "e2", to: "e4" } });

		assert.equal((await call("POST", "/games/game2/takeback", { as: alice })).requested, true);
		const asked = peek("chess_db", "game2");
		assert.equal(asked.takeback_player_id.S, "alice");
		assert.equal(asked.takeback_move.N, "1");
		await refused([["chess_db", "game2"]], "POST", "/games/game2/takeback/decline", { as: alice }, 409);

		const accepted = await call("POST", "/games/game2/takeback", { as: bob });
		assert.deepEqual(accepted.game_data.moves, []);
		const saved = peek("chess_db", "game2");
		assert.equal(saved.takeback_count.N, "1");
		assert.equal(saved.takeback_player_id, undefined);
		assert.equal(saved.takeback_move, undefined);
		await refused([["chess_db", "game2"]], "POST", "/games/game2/takeback", { as: alice }, 409); // NO MOVE OF THEIRS NOW
	});

	test("friend games: refused on an invite and with a bad setting", async () => {
		await friendGame("game3", "alice", "bob", { pending: true });
		await refused([["chess_db", "game3"]], "POST", "/games/game3/takeback", { as: alice }, 409);
		assert.equal((await call("POST", "/games/invite", { as: alice, body: { opponent_id: "bob", takebacks: 2 } })).http, 400);
		assert.equal((await call("POST", "/games/invite", { as: alice, body: { opponent_id: "bob", days_per_move: 2 } })).http, 400);
		assert.equal((await call("POST", "/games/challenge", { as: alice, body: { days_per_move: "3" } })).http, 400);
	});
});

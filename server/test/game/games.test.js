/*
 *  games.test.js  --  chess server tests
 *	Game Routes (/api/chess, server/controllers/chess/)
 *  Real requests to the API, with the tables in memory (data-service/test/helpers/fakeDynamo.js) and a stand-in Auth0 & engine (helpers/server.js)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { saveExplorer } = require("../../dataClient.js");
const { call, player, named, engineWillPlay, peek, auth0WillStall, dataServiceWillAnswer, dataServiceWillHandle, listen } = testServer;

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const list = (item, name) => JSON.parse(item[name].S);

/* ---------------------------------------------------------------- */
// Levels
/* ---------------------------------------------------------------- */

test("GET /levels lists the 27 AI levels as bots", async () => {
	const response = await call("GET", "/api/chess/levels");
	assert.equal(response.status, 200);
	assert.equal(response.levels.length, 27);
	const [first] = response.levels;
	assert.deepEqual([first.level, first.elo, typeof first.name, first.avatar], [600, "≈600", "string", "images/bots/600.webp"]);
	assert.equal(response.default_level, 1300);
});

/* ---------------------------------------------------------------- */
// Guest AI Games
/* ---------------------------------------------------------------- */

describe("a guest's AI game", () => {
	test("is created with the color and level picked, and plays moves in turn", async () => {
		const created = await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w", ai_level: 4 } });
		assert.equal(created.status, 200);
		assert.equal(created.game_id, "guest1");
		assert.equal(created.ai, true);
		assert.equal(created.ai_level, 1600); // 4, A LEVEL FROM WHEN THERE WERE 8, IS THE CLOSEST OF TODAY'S

		const loaded = await call("GET", "/api/chess/game/guest1");
		assert.equal(loaded.player_color, "w");
		assert.equal(loaded.state, "OPEN");

		const moved = await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		assert.equal(moved.status, 200);
		assert.match(moved.game_board, /4P3/);

		const outOfTurn = await call("PUT", "/api/chess/game/guest1", { body: { move: ["d2", "d4"] } });
		assert.equal(outOfTurn.status, 409); // THE AI'S TURN
		assert.equal(outOfTurn.http, 409);
	});

	test("the server picks the AI's move, and asking again returns the same move", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w" } });
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });

		engineWillPlay("e7", "e5");
		const aiMove = await call("POST", "/api/chess/game/guest1/ai-move");
		assert.equal(aiMove.status, 200);
		assert.deepEqual(aiMove.ai_move, { from: "e7", to: "e5" });

		const again = await call("POST", "/api/chess/game/guest1/ai-move");
		assert.deepEqual(again.ai_move, { from: "e7", to: "e5" });
		assert.equal(again.message, "AI already moved");
		assert.deepEqual(list(peek("chess_db", "guest1"), "moves"), ["e4", "e5"]); // ONE AI MOVE SAVED, NOT TWO
	});

	test("checkmate closes the game with the winner and the reason", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "b" } }); // THE AI IS WHITE
		engineWillPlay("f2", "f3");
		await call("POST", "/api/chess/game/guest1/ai-move");
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e7", "e5"] } });
		engineWillPlay("g2", "g4");
		await call("POST", "/api/chess/game/guest1/ai-move");

		const mate = await call("PUT", "/api/chess/game/guest1", { body: { move: ["d8", "h4"] } });
		assert.equal(mate.state, "CLOSED");
		assert.equal(mate.winner, "b");
		assert.equal(mate.reason, "checkmate");

		const afterMate = await call("PUT", "/api/chess/game/guest1", { body: { move: ["a7", "a6"] } });
		assert.equal(afterMate.message, "Game is over");
	});

	test("the move that repeats a position a third time draws the game, the player's or the AI's", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "b" } }); // THE AI IS WHITE
		const aiPlays = async (from, to) => { engineWillPlay(from, to); return call("POST", "/api/chess/game/guest1/ai-move"); };
		for (let i = 0; i < 2; i++) {
			await aiPlays("g1", "f3");
			await call("PUT", "/api/chess/game/guest1", { body: { move: ["g8", "f6"] } });
			await aiPlays("f3", "g1");
			const back = await call("PUT", "/api/chess/game/guest1", { body: { move: ["f6", "g8"] } }); // THE START POSITION AGAIN
			assert.equal(back.state, i == 0 ? "OPEN" : "CLOSED");
		}
		const draw = await call("GET", "/api/chess/game/guest1");
		assert.equal(draw.winner, "draw");
		assert.equal(draw.reason, "threefold repetition");

		await call("POST", "/api/chess/game", { body: { game_id: "guest2", start_color: "w" } }); // THE PLAYER IS WHITE, THE AI REPEATS IT
		const moves = [["g1", "f3"], ["g8", "f6"], ["f3", "g1"], ["f6", "g8"]];
		let last;
		for (let i = 0; i < 8; i++) {
			const [from, to] = moves[i % 4];
			if (i % 2 == 0) { await call("PUT", "/api/chess/game/guest2", { body: { move: [from, to] } }); }
			else { engineWillPlay(from, to); last = await call("POST", "/api/chess/game/guest2/ai-move"); }
		}
		assert.equal(last.state, "CLOSED");
		assert.equal(last.reason, "threefold repetition");
	});

	test("a move without two squares is refused", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w" } });
		const response = await call("PUT", "/api/chess/game/guest1", { body: { move: "e2e4" } });
		assert.equal(response.message, "Invalid piece movement");
	});
});

/* ---------------------------------------------------------------- */
// Signed-in AI Games
/* ---------------------------------------------------------------- */

describe("a signed-in player's AI games", () => {
	test("only one is open at a time, and replacing it forfeits the old one", async () => {
		const alice = player("alice");
		const first = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.equal(first.status, 200);

		const blocked = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.equal(blocked.status, 409);
		assert.equal(blocked.http, 409);
		assert.equal(blocked.game_id, first.game_id);

		const second = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", replace_current: true } });
		assert.equal(second.status, 200);
		assert.notEqual(second.game_id, first.game_id);

		const old = await call("GET", `/api/chess/game/${first.game_id}`, { as: alice });
		assert.equal(old.state, "CLOSED");
		assert.equal(old.winner, "b"); // ALICE WAS WHITE, SO BLACK WINS THE FORFEIT
		assert.equal(old.reason, "forfeit");

		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.equal(home.ai_game_id, second.game_id);
		assert.deepEqual(home.open_game_list.map((game) => game.game_id), [second.game_id]);
		assert.ok(home.closed_games.includes(first.game_id));
	});

	test("Home's open games carry each game's board and piece facing, so Home can draw them", async () => {
		const alice = player("alice");
		const created = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("PUT", `/api/chess/game/${created.game_id}`, { as: alice, body: { move: ["g1", "f3"] } });
		engineWillPlay("e7", "e5");
		await call("POST", `/api/chess/game/${created.game_id}/ai-move`, { as: alice });

		const game = await call("GET", `/api/chess/game/${created.game_id}`, { as: alice });
		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		const listed = home.open_game_list.find((item) => item.game_id == created.game_id);
		assert.ok(listed.game_board.startsWith("rnbqkbnr/pppp1ppp/8/4p3/8/5N2/"), listed.game_board);
		for (const field of ["game_board", "w_knight", "b_knight", "w_piece", "b_piece"]) {
			assert.equal(listed[field], game[field], field);
		}
		assert.ok(JSON.parse(listed.w_knight).length > 0, "the moved knight's facing is listed");
		assert.equal(home.closed_game_list.every((item) => !("game_board" in item)), true, "finished games stay summaries");
	});

	test("a finished game shows under Finished games with its result, and opens on its final board", async () => {
		const alice = player("alice");
		const first = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		const board = (await call("GET", `/api/chess/game/${first.game_id}`, { as: alice })).game_board;
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", replace_current: true } });

		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.equal(home.closed_game_list.length, 1);
		const finished = home.closed_game_list[0];
		assert.equal(finished.game_id, first.game_id);
		assert.equal(finished.ai, true);
		assert.equal(finished.player_color, "w");
		assert.equal(finished.winner, "b");
		assert.equal(finished.reason, "forfeit");
		assert.equal(finished.move_count, 0); // FORFEITED BEFORE A MOVE: HOME SHOWS NO REVIEW LINK
		assert.equal(peek("chess_db", first.game_id).expireAt, undefined); // KEPT, SO THE ROW KEEPS OPENING

		const opened = await call("GET", `/api/chess/game/${first.game_id}`, { as: alice });
		assert.equal(opened.state, "CLOSED");
		assert.equal(opened.game_board, board);
	});

	test("restarting mid-game forfeits it and starts a new game at the same level", async () => {
		const alice = player("alice");
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 2200 } });
		await call("PUT", `/api/chess/game/${game.game_id}`, { as: alice, body: { move: ["e2", "e4"] } });

		const restarted = await call("POST", `/api/chess/game/${game.game_id}/restart`, { as: alice });
		assert.equal(restarted.status, 200);
		assert.notEqual(restarted.game_id, game.game_id);
		assert.equal(restarted.ai_level, 2200);

		const old = await call("GET", `/api/chess/game/${game.game_id}`, { as: alice });
		assert.equal(old.reason, "forfeit");
	});

	test("forfeiting closes the game without starting a new one, then Restart starts one at the same level", async () => {
		const alice = player("alice");
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 2200 } });

		const forfeit = await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });
		assert.equal(forfeit.state, "CLOSED");
		assert.equal(forfeit.winner, "b");
		assert.equal(forfeit.reason, "forfeit");
		assert.equal((await call("GET", "/api/chess/user/alice", { as: alice })).ai_game_id, null);

		const again = await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });
		assert.equal(again.status, 409); // ALREADY OVER
		assert.equal(again.http, 409);

		const restarted = await call("POST", `/api/chess/game/${game.game_id}/restart`, { as: alice });
		assert.equal(restarted.status, 200);
		assert.notEqual(restarted.game_id, game.game_id);
		assert.equal(restarted.ai_level, 2200);
	});

	test("a guest can forfeit their AI game & restart it, but not a game that isn't theirs", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w" } });
		const stranger = await call("POST", "/api/chess/game/guest1/forfeit", { guest: "other" });
		assert.equal(stranger.http, 401);

		const forfeit = await call("POST", "/api/chess/game/guest1/forfeit");
		assert.equal(forfeit.state, "CLOSED");
		assert.equal(forfeit.winner, "b");

		const restarted = await call("POST", "/api/chess/game/guest1/restart");
		assert.equal(restarted.status, 200);
		assert.equal(restarted.state, "OPEN");
	});

	test("a guest can't forfeit a friend game", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob });
		const response = await call("POST", `/api/chess/game/${invite.game_id}/forfeit`);
		assert.equal(response.http, 401);
		assert.equal(response.message, "NOT SIGNED IN");
	});

	test("a guest can't open a signed-in player's game", async () => {
		const alice = player("alice");
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const response = await call("GET", `/api/chess/game/${game.game_id}`);
		assert.equal(response.http, 401);
	});
});

/* ---------------------------------------------------------------- */
// Friend Games
/* ---------------------------------------------------------------- */

describe("friend games", () => {
	test("invite, accept, play, forfeit and rematch", async () => {
		const alice = player("alice");
		const bob = player("bob");

		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		assert.equal(invite.status, 200);
		assert.equal(invite.state, "PENDING");
		const gameId = invite.game_id;

		const bobsHome = await call("GET", "/api/chess/user/bob", { as: bob });
		assert.deepEqual(bobsHome.received_invites, [{ game_id: gameId, name: "Alice", player_color: "b", start_params: { color: "w" } }]);

		const tooEarly = await call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } });
		assert.equal(tooEarly.message, "Invite not accepted yet");

		const accepted = await call("POST", `/api/chess/game/${gameId}/accept`, { as: bob, body: {} });
		assert.equal(accepted.state, "OPEN");

		assert.equal((await call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } })).status, 200);
		assert.equal((await call("PUT", `/api/chess/game/${gameId}`, { as: bob, body: { move: ["e7", "e5"] } })).status, 200);

		const forfeit = await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: bob });
		assert.equal(forfeit.state, "CLOSED");
		assert.equal(forfeit.winner, "w");
		assert.equal(forfeit.reason, "forfeit");
		assert.equal(peek("chess_db", gameId).expireAt, undefined); // FINISHED FRIEND GAMES ARE KEPT

		const first = await call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice });
		assert.equal(first.waiting, true);
		const second = await call("POST", `/api/chess/game/${gameId}/rematch`, { as: bob });
		assert.ok(second.new_game_id);
		const again = await call("POST", `/api/chess/game/${gameId}/rematch`, { as: alice });
		assert.equal(again.new_game_id, second.new_game_id);

		const rematch = await call("GET", `/api/chess/game/${second.new_game_id}`, { as: alice });
		assert.equal(rematch.state, "OPEN");
		assert.equal(rematch.player_color, "w"); // ALICE INVITED AS WHITE, THE REMATCH KEEPS IT
	});

	test("declining an invite deletes it", async () => {
		const carol = player("carol");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: carol, body: { opponent_username: await named(bob) } });

		const declined = await call("POST", `/api/chess/game/${invite.game_id}/decline`, { as: bob });
		assert.equal(declined.status, 200);
		assert.equal(peek("chess_db", invite.game_id), undefined);
		assert.deepEqual((await call("GET", "/api/chess/user/bob", { as: bob })).received_invites, []);
	});

	test("an invite is refused for your own username, an unknown username, or a friend who already invited you", async () => {
		const alice = player("alice");
		const bob = player("bob");
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(alice) } })).message, "That's your username");
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: "nobody" } })).message, "Opponent not found");

		await call("POST", "/api/chess/invite", { as: bob, body: { opponent_username: await named(alice) } });
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } })).message, "They already invited you");
	});

	test("a friend game has no AI move", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
		assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/ai-move`, { as: alice })).message, "Friend games have no AI");
	});

	test("an invite refused for a block, sent with replace_current, leaves the open game open", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const carol = player("carol");
		const open = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		await call("POST", `/api/chess/game/${open.game_id}/accept`, { as: bob, body: {} });
		const blocked = await call("POST", "/api/user/friends/block", { as: carol, body: { username: await named(alice) } });
		assert.equal(blocked.status, 200);

		const refused = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(carol), replace_current: true } });
		assert.equal(refused.status, 403);
		assert.equal(refused.message, "You can't invite this player");
		const game = await call("GET", `/api/chess/game/${open.game_id}`, { as: alice });
		assert.equal(game.state, "OPEN", "not forfeited");
		assert.equal(peek("chess_db", open.game_id).winner, undefined);
		assert.deepEqual(list(peek("user_db", "alice"), "open_games"), [open.game_id]);
		assert.deepEqual(list(peek("user_db", "carol"), "requested_games"), [], "no invite made");

		const dave = player("dave");
		const made = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(dave), replace_current: true } });
		assert.equal(made.status, 200, "an invite that is made still replaces the open game");
		assert.equal((await call("GET", `/api/chess/game/${open.game_id}`, { as: alice })).state, "CLOSED");
		assert.deepEqual(list(peek("user_db", "dave"), "requested_games"), [made.game_id]);
	});

	test("an invite with replace_current closes the open game, and accepting the new invite opens it", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const carol = player("carol");
		const open = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
		await call("POST", `/api/chess/game/${open.game_id}/accept`, { as: bob, body: {} });

		const made = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(carol), replace_current: true } });
		assert.equal(made.status, 200);
		assert.equal(peek("chess_db", open.game_id).state.S, "CLOSED");
		assert.equal(peek("chess_db", open.game_id).winner.S, "b"); // BOB WINS
		const accepted = await call("POST", `/api/chess/game/${made.game_id}/accept`, { as: carol, body: {} });
		assert.equal(accepted.state, "OPEN");
	});

	const replacing = [
		["an invite", (alice, daveName) => call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: daveName, replace_current: true } })],
		["a link", (alice) => call("POST", "/api/chess/challenge", { as: alice, body: { replace_current: true } })],
	];
	for (const [name, replace] of replacing) {
		test(`${name} with replace_current tells the dropped invite's Home to redraw and the forfeited game's board it's over`, { timeout: 5000 }, async () => {
			const [alice, bob, carol, dave] = [player("alice"), player("bob"), player("carol"), player("dave")];
			const daveName = await named(dave);

			// ALICE'S EARLIER SENT INVITE IS DROPPED: CAROL'S HOME HEARS
			const sent = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(carol) } });
			const carolsHome = await listen(carol);
			const redraw = carolsHome.heard("games");
			assert.equal((await replace(alice, daveName)).status, 200);
			assert.equal((await redraw).game_id, sent.game_id);

			// ALICE'S OPEN GAME IS FORFEITED: BOB'S BOARD HEARS
			const open = await call("POST", "/api/chess/invite", { as: bob, body: { opponent_username: await named(alice), start_color: "w" } });
			await call("POST", `/api/chess/game/${open.game_id}/accept`, { as: alice, body: {} });
			const bobsBoard = await listen(bob, open.game_id);
			const over = bobsBoard.heard("game-over");
			assert.equal((await replace(alice, daveName)).status, 200);
			assert.deepEqual(await over, { game_id: open.game_id, player_id: alice.id, winner: "w", reason: "forfeit" }); // BOB WINS
		});
	}

	test("a second, refused invite sent while the first one replaces the open game doesn't lose the first invite", async () => {
		const [alice, bob, carol, erin] = [player("alice"), player("bob"), player("carol"), player("erin")];
		const open = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		await call("POST", `/api/chess/game/${open.game_id}/accept`, { as: bob, body: {} });
		await call("POST", "/api/user/friends/block", { as: erin, body: { username: await named(alice) } });
		const [carolName, erinName] = [await named(carol), await named(erin)];

		// ONCE CAROL'S INVITE IS SAVED, BEFORE THE SERVER HAS ITS ANSWER: ALICE'S OTHER TAB SENDS A REFUSED INVITE, THEN CAROL ACCEPTS
		let second;
		let early;
		dataServiceWillHandle(/^\/games\/invite$/, async (url, options, pass) => {
			const res = await pass();
			if (JSON.parse(options.body).opponent_id != carol.id) { return res; }
			const saved = await res.clone().json();
			second = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: erinName, replace_current: true } });
			early = await call("POST", `/api/chess/game/${saved.game_data.game_id}/accept`, { as: carol, body: {} });
			return res;
		});
		const made = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: carolName, replace_current: true } });
		assert.equal(second.status, 403);
		assert.equal(made.status, 200);
		assert.equal(early.status, 200, early.message);
		assert.equal(peek("chess_db", made.game_id).state.S, "OPEN");
		assert.equal(peek("chess_db", open.game_id).state.S, "CLOSED");
	});

	test("a data service failure while an invite replaces the open game leaves the open game open and no invite", async (t) => {
		const [alice, bob, carol] = [player("alice"), player("bob"), player("carol")];
		const open = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		await call("POST", `/api/chess/game/${open.game_id}/accept`, { as: bob, body: {} });
		const carolName = await named(carol);

		const { DynamoDB } = require("../../../data-service/node_modules/@aws-sdk/client-dynamodb");
		const updateItem = DynamoDB.prototype.updateItem;
		t.mock.method(DynamoDB.prototype, "updateItem", async function (params) { // THE OPEN GAME'S CLOSE FAILS
			if (params.Key.game_id?.S == open.game_id && params.UpdateExpression?.includes(":closed")) { throw new Error("Write failed"); }
			return updateItem.call(this, params);
		});
		const failed = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: carolName, replace_current: true } });
		t.mock.restoreAll();
		assert.equal(failed.http, 503);
		assert.equal(peek("chess_db", open.game_id).state.S, "OPEN");
		assert.deepEqual(list(peek("user_db", "carol"), "requested_games"), [], "no invite made");
		assert.deepEqual(list(peek("user_db", "alice"), "open_games"), [open.game_id]);
	});

	test("the user_db lists follow the game: requested, then open, then closed", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		assert.deepEqual(list(peek("user_db", "bob"), "requested_games"), [invite.game_id]);

		await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
		assert.deepEqual(list(peek("user_db", "bob"), "requested_games"), []);
		assert.deepEqual(list(peek("user_db", "bob"), "open_games"), [invite.game_id]);

		await call("POST", `/api/chess/game/${invite.game_id}/forfeit`, { as: alice });
		assert.deepEqual(list(peek("user_db", "alice"), "open_games"), []);
		assert.deepEqual(list(peek("user_db", "alice"), "closed_games"), [invite.game_id]);
	});
});

/* ---------------------------------------------------------------- */
// Who Can Do What
/* ---------------------------------------------------------------- */

describe("sign-in checks", () => {
	test("a player can't read someone else's game list", async () => {
		const response = await call("GET", "/api/chess/user/alice", { as: player("bob") });
		assert.equal(response.http, 403);
	});

	test("a player can't open a friend game they're not in", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		const response = await call("GET", `/api/chess/game/${invite.game_id}`, { as: player("carol") });
		assert.equal(response.http, 403);
	});

	test("an invalid or expired session gets a 401 so the client re-ups it", async () => {
		const response = await call("GET", "/api/chess/game/guest1", { cookie: "access_token=not-a-token" });
		assert.equal(response.http, 401);
		assert.equal(response.message, "SESSION EXPIRED");
	});

	test("routes for signed-in players turn guests away", async () => {
		const response = await call("POST", "/api/chess/invite", { body: { opponent_username: "Bob" } });
		assert.equal(response.http, 401);
		assert.equal(response.message, "NOT SIGNED IN");
	});
});

/* ---------------------------------------------------------------- */
// HTTP Status (#305)
/* ---------------------------------------------------------------- */

describe("refusals answer their real HTTP status, the body says the same", () => {
	test("a bad move: 400 malformed, 422 illegal", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w" } });

		const malformed = await call("PUT", "/api/chess/game/guest1", { body: { move: "e4" } });
		assert.equal(malformed.http, 400);
		assert.equal(malformed.status, 400);

		const illegal = await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e5"] } });
		assert.equal(illegal.http, 422);
		assert.equal(illegal.status, 422);
		assert.equal(illegal.message, "Invalid piece movement");
	});

	test("a move in a game that's over: 409", async () => {
		const alice = player("alice");
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });

		const moved = await call("PUT", `/api/chess/game/${game.game_id}`, { as: alice, body: { move: ["e2", "e4"] } });
		assert.equal(moved.http, 409);
		assert.equal(moved.status, 409);
		assert.equal(moved.message, "Game is over");
	});

	test("a game or invite that doesn't exist: 404", async () => {
		const alice = player("alice");
		const missing = await call("GET", "/api/chess/game/nope", { as: alice });
		assert.equal(missing.http, 404);
		assert.equal(missing.status, 404);

		const accept = await call("POST", "/api/chess/game/nope/accept", { as: alice, body: {} });
		assert.equal(accept.http, 404);
		assert.equal(accept.message, "Invite not found");
	});

	test("a cached opening explorer answer, kept in the games' table, is no game to anyone: 404", async () => {
		const key = `explorer-${"a".repeat(64)}`;
		const saved = await saveExplorer(key, { white: 1, draws: 0, black: 0, moves: [{ san: "e4", white: 1, draws: 0, black: 0 }] });
		assert.equal(saved.status, 200);
		assert.ok(peek("chess_db", key), "the answer is in the table");
		for (const as of [undefined, player("alice")]) {
			for (const path of ["", "/pgn", "/watch"]) {
				const read = await call("GET", `/api/chess/game/${key}${path}`, { as });
				assert.equal(read.http, path == "/watch" && !as ? 401 : 404, `${path} ${as ? "signed in" : "signed out"}`);
				assert.doesNotMatch(JSON.stringify(read), /e4/);
			}
		}
	});

	test("an email gets the same answer whether or not it has an account, and Auth0 isn't asked", async () => {
		const alice = player("alice");
		const bob = player("bob");
		auth0WillStall("/api/v2/users-by-email"); // ASKING WOULD ANSWER 503
		const known = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_email: bob.email } });
		const unknown = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_email: "nobody@test" } });
		assert.equal(known.http, 400);
		assert.deepEqual(known, unknown);
		const typed = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: bob.email } }); // AN EMAIL IN THE USERNAME FIELD
		assert.equal(typed.http, 404);
		assert.equal(typed.message, "Opponent not found");
	});

	test("a refused invite: 400 yourself or nobody named, 404 not found, 409 already invited or a game open", async () => {
		const alice = player("alice");
		const bob = player("bob");
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: {} })).http, 400);
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(alice) } })).http, 400);

		const nobody = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: "nobody" } });
		assert.equal(nobody.http, 404);
		assert.equal(nobody.status, 404); // THE BODY SAYS THE SAME STATUS AS THE ANSWER

		const invite = await call("POST", "/api/chess/invite", { as: bob, body: { opponent_username: await named(alice) } });
		const already = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		assert.equal(already.http, 409);
		assert.equal(already.status, 409);

		const inviter = await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
		assert.equal(inviter.http, 403);

		const tooEarly = await call("PUT", `/api/chess/game/${invite.game_id}`, { as: bob, body: { move: ["e2", "e4"] } });
		assert.equal(tooEarly.http, 409);
	});

	test("every refusal's body says the same status as its HTTP answer", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		const over = `/api/chess/game/${game.game_id}`;
		const answers = [
			await call("PUT", over, { as: alice, body: { move: "e4" } }), // 400 MALFORMED
			await call("PUT", over, { as: alice, body: { move: ["e2", "e4"] } }), // 409 OVER
			await call("POST", `${over}/takeback`, { as: alice }),
			await call("POST", `${over}/forfeit`, { as: alice }),
			await call("POST", `${over}/draw`, { as: alice }),
			await call("POST", `${over}/rematch`, { as: alice }), // AI GAMES RESTART INSTEAD
			await call("POST", `${over}/ai-move`, { as: alice }), // RELAYED: "It's not the AI's turn"
			await call("POST", "/api/chess/invite", { as: alice, body: {} }), // 400 MISSING OPPONENT
			await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: alice, body: {} }), // 403 THE INVITER
			await call("POST", "/api/chess/game/nope/decline", { as: alice }), // 404
		];
		for (const answer of answers) {
			assert.ok(answer.http >= 400, answer.message);
			assert.equal(answer.status, answer.http, answer.message);
		}
	});

	test("what a friend game can't do: 409", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });

		assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/restart`, { as: alice })).http, 409);
		assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/ai-move`, { as: alice })).http, 409);

		const another = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(player("carol")) } });
		assert.equal(another.http, 409);
		assert.equal(another.status, 409);
		assert.equal(another.game_id, invite.game_id);
		assert.equal(another.open, true);
	});

	test("an invite to someone who already invited you is a 409 with their invite, not an open friend game", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		const back = await call("POST", "/api/chess/invite", { as: bob, body: { opponent_username: await named(alice) } });
		assert.deepEqual([back.http, back.game_id, back.message, back.open], [409, invite.game_id, "They already invited you", undefined]);
	});

	test("a friend game the data service finds open as the invite is saved says so to Home's invite form, with its id", async () => {
		const alice = player("alice");
		const bobName = await named(player("bob"));
		// ONE OPENED IN ANOTHER TAB: THE DATA SERVICE'S ONE FRIEND GAME CHECK REFUSES
		dataServiceWillAnswer("/games/invite", 409, "Friend game already open", { open: true, game_id: "game1" });
		const late = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: bobName } });
		assert.deepEqual([late.http, late.status, late.open, late.game_id, late.message], [409, 409, true, "game1", "Friend game already open"]);
	});
});

/*
 *  lifecycle-oneFriendGame.test.js  --  data service tests
 *	One open friend game at a time (issue 577): a match, an accept, a join and a rematch save the game with both players' open_friend_game
 *  claims in one transaction, so a friend game that starts between the busy check and the save makes the later one fail & change nothing
 *
 */

require("../../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { useService, players, call, peek, poke } = require("../../helpers/service.js");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const { friendGame, BLITZ } = require("../../helpers/games.js");
const { alice, bob } = players;
useService({ signedIn: ["alice", "bob", "carol", "dave"] });

const match = () => call("POST", "/games/match", { body: { players: ["alice", "bob"], time_control: BLITZ } });
const claimed = (userId) => peek("user_db", userId).open_friend_game?.S;

/**
 * @description Another friend game claims userId's row just before the next start's transaction saves, the way a second tab's accept gets in first
 */
function startsFirst(t, userId) {
	const transact = DynamoDB.prototype.transactWriteItems;
	const first = t.mock.method(DynamoDB.prototype, "transactWriteItems", async (params) => {
		first.mock.restore();
		await friendGame("other", userId, "dave"); // AFTER THE CHECK: ITS PUT IS NOT A TRANSACTION
		poke("user_db", userId, { open_friend_game: { S: "other" } });
		return transact(params);
	});
}

test("a match saves both players' claims on the new game", async () => {
	const matched = await match();
	assert.equal(matched.http, 200, matched.message);
	assert.deepEqual([claimed("alice"), claimed("bob")], [matched.game_data.game_id, matched.game_data.game_id]);
});

test("a match whose player started another friend game since the check is refused with busy and makes nothing", async (t) => {
	startsFirst(t, "bob");
	const matched = await match();
	assert.deepEqual([matched.http, matched.busy], [409, ["bob"]]);
	assert.equal(claimed("alice"), undefined);
	assert.equal(claimed("bob"), "other");
	assert.deepEqual(JSON.parse(peek("user_db", "alice").open_games.S), []);
});

test("a claim on an open game that isn't on the lists yet counts as busy; one on a closed game doesn't", async () => {
	await friendGame("other", "carol", "dave");
	poke("user_db", "bob", { open_friend_game: { S: "other" } }); // A START SAVED, ITS LIST SAVE NOT YET
	assert.deepEqual((await match()).busy, ["bob"]);
	poke("chess_db", "other", { state: { S: "CLOSED" } });
	const matched = await match();
	assert.equal(matched.http, 200, matched.message);
	assert.equal(claimed("bob"), matched.game_data.game_id);
});

test("an accept whose requester started another friend game since the check answers the open game and leaves the invite pending", async (t) => {
	await friendGame("invite1", "alice", "bob", { pending: true });
	startsFirst(t, "bob");
	const accepted = await call("POST", "/games/invite1/accept", { as: bob });
	assert.deepEqual([accepted.status, accepted.open, accepted.game_id], [409, true, "other"]);
	assert.equal(peek("chess_db", "invite1").state.S, "PENDING");
});

test("an accept whose inviter started another friend game since the check says they're in another game", async (t) => {
	await friendGame("invite1", "alice", "bob", { pending: true });
	startsFirst(t, "alice");
	const accepted = await call("POST", "/games/invite1/accept", { as: bob });
	assert.deepEqual([accepted.http, accepted.message], [409, "They're in another game now"]);
	assert.equal(peek("chess_db", "invite1").state.S, "PENDING");
	assert.equal(claimed("bob"), undefined);
});

test("a join whose player started another friend game since the check leaves the seat open", async (t) => {
	const gameId = (await call("POST", "/games/challenge", { as: alice, body: { color: "w" } })).game_data.game_id;
	startsFirst(t, "bob");
	const joined = await call("POST", `/games/${gameId}/join`, { as: bob });
	assert.deepEqual([joined.status, joined.open, joined.game_id], [409, true, "other"]);
	assert.equal(peek("chess_db", gameId).state.S, "PENDING");
});

test("a rematch whose player started another friend game since the check makes nothing", async (t) => {
	await friendGame("game1", "alice", "bob");
	poke("chess_db", "game1", { state: { S: "CLOSED" }, winner: { S: "w" }, reason: { S: "forfeit" } });
	await call("POST", "/games/game1/rematch", { as: alice });
	startsFirst(t, "bob");
	const second = await call("POST", "/games/game1/rematch", { as: bob });
	assert.deepEqual([second.http, second.message], [409, "A player is in another friend game"]);
	assert.equal(peek("chess_db", peek("chess_db", "game1").rematch_game_id.S), undefined);
});

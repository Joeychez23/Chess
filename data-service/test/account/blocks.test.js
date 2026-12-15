/*
 *  blocks.test.js  --  data service tests
 *	Blocks (utils/friends.js, db/db.friends.js)
 *  Blocking a player: the rules on the two friend lists, the friend routes, and the invites, challenge links & rematches a block refuses
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke, signIn } = service;
const { friendGame } = require("../helpers/games.js");
const { readFriendLists } = require("../../db/db.friends.js");
const { FRIEND_ACTIONS, MAX_BLOCKED } = require("../../utils/friends.js");

useService();

const { alice, bob } = players;

const lists = () => ({ friends: [], sent: [], received: [], blocked: [] });
const pick = (who, username) => call("POST", "/users/me/username", { as: who, body: { username } });

/* ---------------------------------------------------------------- */
// The rules
/* ---------------------------------------------------------------- */

describe("block rules", () => {
	test("blocking removes the friendship and any request, and lists them as blocked", () => {
		const mine = { ...lists(), friends: ["them"] }, theirs = { ...lists(), friends: ["me"] };
		assert.equal(FRIEND_ACTIONS.block(mine, theirs, "me", "them"), undefined);
		assert.deepEqual(mine, { friends: [], sent: [], received: [], blocked: ["them"] });
		assert.deepEqual(theirs.friends, []);
		const sent = { ...lists(), sent: ["them"] }, received = { ...lists(), received: ["me"] };
		FRIEND_ACTIONS.block(sent, received, "me", "them");
		assert.deepEqual([sent.sent, received.received], [[], []]);
	});

	test("blocking twice is refused", () => {
		const mine = { ...lists(), blocked: ["them"] };
		assert.deepEqual(FRIEND_ACTIONS.block(mine, lists(), "me", "them"), { status: 409, message: "You already blocked them" });
	});

	test("a full block list is refused", () => {
		const mine = { ...lists(), blocked: Array.from({ length: MAX_BLOCKED }, (_, i) => `p${i}`) };
		assert.equal(MAX_BLOCKED, 50);
		assert.deepEqual(FRIEND_ACTIONS.block(mine, lists(), "me", "them"), { status: 409, message: "Your block list is full" });
	});

	test("unblocking someone not blocked is refused", () => {
		assert.deepEqual(FRIEND_ACTIONS.unblock(lists(), lists(), "me", "them"), { status: 404, message: "You haven't blocked them" });
		const mine = { ...lists(), blocked: ["them"] };
		assert.equal(FRIEND_ACTIONS.unblock(mine, lists(), "me", "them"), undefined);
		assert.deepEqual(mine.blocked, []);
	});

	test("a request is refused when either blocked the other", () => {
		const refusal = { status: 403, message: "You can't send them a request" };
		assert.deepEqual(FRIEND_ACTIONS.request(lists(), { ...lists(), blocked: ["me"] }, "me", "them"), refusal);
		assert.deepEqual(FRIEND_ACTIONS.request({ ...lists(), blocked: ["them"] }, lists(), "me", "them"), refusal);
	});

	test("accept is refused when either blocked the other", () => {
		const refusal = { status: 403, message: "You can't send them a request" };
		assert.deepEqual(FRIEND_ACTIONS.accept({ ...lists(), received: ["them"] }, { ...lists(), sent: ["me"], blocked: ["me"] }, "me", "them"), refusal);
		assert.deepEqual(FRIEND_ACTIONS.accept({ ...lists(), received: ["them"], blocked: ["them"] }, { ...lists(), sent: ["me"] }, "me", "them"), refusal);
	});

	test("a row saved before blocks existed reads an empty blocked list", () => {
		assert.deepEqual(readFriendLists({ friend_lists: { S: '{"friends":[],"sent":[],"received":[]}' } }).blocked, []);
		assert.deepEqual(readFriendLists(undefined).blocked, []);
	});
});

/* ---------------------------------------------------------------- */
// Routes
/* ---------------------------------------------------------------- */

describe("block routes", () => {
	beforeEach(async () => { await pick(alice, "Alice"); await pick(bob, "Bobby"); });

	test("POST /users/me/friends/block saves it and GET /users/me/friends lists the name", async () => {
		const blocked = await call("POST", "/users/me/friends/block", { as: alice, body: { username: "bobby" } });
		assert.equal(blocked.status, 200, blocked.message);
		assert.equal(blocked.player_id, "bob"); // FOR THE CHESS SERVER, LIKE THE OTHER FRIEND ACTIONS
		assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
		const friends = await call("GET", "/users/me/friends", { as: alice });
		assert.deepEqual(friends.blocked, [{ username: "Bobby" }]);
		assert.equal((await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby" } })).http, 409);
		assert.equal((await call("POST", "/users/me/friends/unblock", { as: alice, body: { username: "Bobby" } })).status, 200);
		assert.deepEqual((await call("GET", "/users/me/friends", { as: alice })).blocked, []);
	});

	test("blocking a friend ends the friendship on both rows and refuses a new request either way", async () => {
		await call("POST", "/users/me/friends/request", { as: alice, body: { username: "Bobby" } });
		await call("POST", "/users/me/friends/accept", { as: bob, body: { username: "Alice" } });
		await call("POST", "/users/me/friends/block", { as: bob, body: { username: "Alice" } });
		assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).friends, []);
		const request = await call("POST", "/users/me/friends/request", { as: alice, body: { username: "Bobby" } });
		assert.deepEqual([request.http, request.message], [403, "You can't send them a request"]);
		assert.equal((await call("POST", "/users/me/friends/request", { as: bob, body: { username: "Alice" } })).http, 403);
	});

	test("the friends list never carries a blocked player's id", async () => {
		await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby" } });
		const friends = await call("GET", "/users/me/friends", { as: alice });
		assert.ok(!JSON.stringify(friends.blocked).includes("bob\""), JSON.stringify(friends.blocked));
		assert.deepEqual(Object.keys(friends.blocked[0]), ["username"]);
	});

	test("a blocked player whose row is gone is dropped from the list and frees the slot", async () => {
		const blockedIds = ["bob", "ghost"];
		poke("user_db", "alice", { friend_lists: { S: JSON.stringify({ ...lists(), blocked: blockedIds }) } });
		const friends = await call("GET", "/users/me/friends", { as: alice });
		assert.deepEqual(friends.blocked, [{ username: "Bobby" }]);
		assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
	});

	test("a blocked player without a username is listed by ref, never by id, and unblocked by it", async () => {
		signIn("carol"); // A ROW WITH NO USERNAME
		poke("user_db", "alice", { friend_lists: { S: JSON.stringify({ ...lists(), blocked: ["carol", "bob"] }) } });
		const friends = await call("GET", "/users/me/friends", { as: alice });
		assert.equal(friends.blocked.length, 2);
		assert.deepEqual(friends.blocked[0], { username: "Bobby" });
		const [{ username, ref }] = friends.blocked.slice(1);
		assert.equal(username, null);
		assert.match(ref, /^[\w-]{16}$/);
		assert.ok(!JSON.stringify(friends.blocked).includes("carol"), JSON.stringify(friends.blocked));
		assert.equal(peek("user_db", "carol").user_id.S, "carol"); // STILL THERE: NOT DROPPED AS GONE
		const wrong = await call("POST", "/users/me/friends/unblock", { as: alice, body: { ref: "x".repeat(16) } });
		assert.deepEqual([wrong.status, wrong.message], [404, "You haven't blocked them"]);
		const asBob = await call("POST", "/users/me/friends/unblock", { as: bob, body: { ref } }); // ONLY MATCHES ON ALICE'S OWN LIST
		assert.equal(asBob.status, 404);
		const unblocked = await call("POST", "/users/me/friends/unblock", { as: alice, body: { ref } });
		assert.deepEqual([unblocked.status, unblocked.player_id], [200, "carol"]);
		assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
		const refOnBlock = await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby", ref } }); // ONLY UNBLOCK TAKES A REF
		assert.deepEqual([refOnBlock.status, refOnBlock.message], [400, "Not allowed: ref"]);
	});

	test("GET /users/profile/:username says whether the requester blocked them", async () => {
		assert.equal((await call("GET", "/users/profile/Bobby", { as: alice })).blocked, false);
		await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby" } });
		assert.equal((await call("GET", "/users/profile/Bobby", { as: alice })).blocked, true);
		assert.equal((await call("GET", "/users/profile/Alice", { as: bob })).blocked, false); // ONLY THE REQUESTER'S OWN BLOCKS
	});

	test("an invite to or from a blocked player answers 403 You can't invite this player", async () => {
		await call("POST", "/users/me/friends/block", { as: bob, body: { username: "Alice" } });
		for (const [who, them] of [[alice, "bob"], [bob, "alice"]]) {
			const invite = await call("POST", "/games/invite", { as: who, body: { opponent_id: them, color: "w" } });
			assert.deepEqual([invite.http, invite.message], [403, "You can't invite this player"]);
		}
		assert.deepEqual(JSON.parse(peek("user_db", "alice").requested_games.S), []);
	});

	test("accepting an invite, opening and joining a challenge link answer 403 This game isn't open to you when either blocked the other", async () => {
		await friendGame("invite1", "alice", "bob", { pending: true });
		await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby" } });
		const refused = async (method, path) => {
			const refusal = await call(method, path, { as: bob });
			assert.deepEqual([refusal.http, refusal.message], [403, "This game isn't open to you"], path);
		};
		await refused("POST", "/games/invite1/accept");
		assert.equal(peek("chess_db", "invite1").state.S, "PENDING");
		const link = await call("POST", "/games/challenge", { as: alice, body: { color: "w" } }); // HER ONE SENT INVITE NOW: invite1 IS DROPPED
		const linkId = link.game_data.game_id;
		await refused("GET", `/games/${linkId}/challenge`);
		await refused("POST", `/games/${linkId}/join`);
		assert.equal(peek("chess_db", linkId).black_player_id.S, "OPEN_SEAT");
		assert.equal((await call("GET", `/games/${linkId}/challenge`, { as: alice })).status, 200); // THE MAKER STILL SEES THEIR OWN LINK
	});

	test("a rematch answers 403 Rematch isn't available when either blocked the other", async () => {
		await friendGame("game1", "alice", "bob");
		await call("POST", "/games/game1/forfeit", { as: alice });
		await call("POST", "/users/me/friends/block", { as: bob, body: { username: "Alice" } });
		for (const who of [alice, bob]) {
			const rematch = await call("POST", "/games/game1/rematch", { as: who });
			assert.deepEqual([rematch.http, rematch.message], [403, "Rematch isn't available"]);
		}
		assert.equal(peek("chess_db", "game1").rematch_player_id, undefined);
	});
});

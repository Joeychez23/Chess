/*
 *  seeks.test.js  --  chess server tests
 *	Seek Handlers & the Pairing Tick
 *  seek, cancel, drop & tick over the real queue with a fake clock; every other dependency is a fake
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createQueue } = require("../../utils/matchmaking.js");
const { createSeeks } = require("../../utils/seeks.js");
const { ifSaved } = require("../../dataClient.js");

const BLITZ = { initial: 180, increment: 2 };

function setup({ games = {}, matchGame, forfeitFriend, seekWait = () => 0 } = {}) {
	const clock = { t: 0 };
	const queue = createQueue({ now: () => clock.t });
	const toPlayer = [];
	const toSocket = [];
	const matched = [];
	const calls = [];
	const forfeits = [];
	const seeks = createSeeks({
		queue,
		myGames: async (socket) => {
			const found = games[socket.data.playerId];
			if (typeof found == "function") { return found(); } // A GATE OR A null ANSWER
			if (found instanceof Error) { throw found; }
			return found ?? { rating: 1200, friendGameId: null };
		},
		forfeitFriend: async (socket, gameData) => {
			forfeits.push({ playerId: socket.data.playerId, gameData });
			return forfeitFriend ? forfeitFriend(gameData) : true;
		},
		matchGame: async (ids, timeControl, entries) => {
			calls.push({ ids, timeControl });
			return matchGame ? matchGame(ids, timeControl, entries) : { status: 200, game_data: { game_id: "g1" } };
		},
		emitToPlayer: (playerId, event, data) => toPlayer.push({ playerId, event, data }),
		emitToSocket: (socketId, event, data) => toSocket.push({ socketId, event, data }),
		onMatched: (gameData) => matched.push(gameData),
		seekWait,
	});
	const socket = (playerId, id = `s-${playerId}`) => ({ id, data: { playerId, expiresAt: Date.now() + 60000 } });
	const seek = (sock, timeControl = BLITZ, replace) => new Promise((resolve) => seeks.seek(sock, timeControl, resolve, replace));
	return { clock, queue, seeks, seek, socket, toPlayer, toSocket, matched, calls, forfeits };
}

test("a seek while waiting out an aborted game answers 429 with the wait and queues nothing", async () => {
	const waits = { a: 30000 };
	const { seek, socket, queue } = setup({ seekWait: (playerId) => waits[playerId] || 0 });
	assert.deepEqual(await seek(socket("a")), { status: 429, wait_ms: 30000 });
	assert.equal(queue.size(), 0);
	assert.deepEqual(await seek(socket("b")), { status: 200 });
	waits.a = 0;
	assert.deepEqual(await seek(socket("a")), { status: 200 });
});

test("a seek with a friend game open answers 409 with its game id", async () => {
	const { seek, socket, queue } = setup({ games: { a: { rating: 1200, friendGameId: "f1" } } });
	assert.deepEqual(await seek(socket("a")), { status: 409, game_id: "f1", open: true });
	assert.equal(queue.size(), 0);
});

test("a seek with replace forfeits the open friend game, then queues", async () => {
	const friendGame = { game_id: "f1", white_player_id: "a", black_player_id: "z" };
	const { seek, socket, queue, forfeits } = setup({ games: { a: { rating: 1200, friendGameId: "f1", friendGame } } });
	assert.deepEqual(await seek(socket("a"), BLITZ, true), { status: 200 });
	assert.deepEqual(forfeits, [{ playerId: "a", gameData: friendGame }]);
	assert.ok(queue.has("a"));
});

test("a forfeit that fails or throws answers 503 and queues nothing; no friend game means no forfeit", async () => {
	const games = { a: { rating: 1200, friendGameId: "f1", friendGame: { game_id: "f1" } }, b: { rating: 1200, friendGameId: null } };
	for (const forfeitFriend of [() => false, () => { throw new Error("down"); }]) {
		const { seek, socket, queue } = setup({ games, forfeitFriend });
		assert.deepEqual(await seek(socket("a"), BLITZ, true), { status: 503 });
		assert.equal(queue.size(), 0);
	}
	const { seek, socket, forfeits } = setup({ games });
	assert.deepEqual(await seek(socket("b"), BLITZ, true), { status: 200 });
	assert.deepEqual(forfeits, []);
});

test("a cancel during the forfeit queues nothing", async () => {
	const { promise: gate, resolve: release } = Promise.withResolvers();
	const { seek, socket, seeks, queue } = setup({ games: { a: { rating: 1200, friendGameId: "f1", friendGame: { game_id: "f1" } } }, forfeitFriend: async () => { await gate; return true; } });
	const tab = socket("a");
	const answer = seek(tab, BLITZ, true);
	await new Promise((resolve) => setImmediate(resolve));
	seeks.cancel(tab);
	release();
	assert.deepEqual(await answer, { status: 200 });
	assert.equal(queue.size(), 0);
});

test("a bad clock answers 400 and queues nothing", async () => {
	const { seek, socket, queue } = setup();
	assert.deepEqual(await seek(socket("a"), { initial: 7, increment: 0 }), { status: 400 });
	assert.deepEqual(await seek(socket("a"), "180+2"), { status: 400 });
	assert.equal(queue.size(), 0);
});

test("an expired session answers 401, a failed rating read 503, and no ack does nothing", async () => {
	const { seek, socket, seeks, queue } = setup({ games: { b: new Error("down"), d: () => null } });
	const old = socket("a");
	old.data.expiresAt = Date.now() - 1;
	assert.deepEqual(await seek(old), { status: 401 });
	assert.deepEqual(await seek(socket("b")), { status: 503 });
	assert.deepEqual(await seek(socket("d")), { status: 503 });
	await seeks.seek(socket("c"), BLITZ, undefined);
	assert.equal(queue.size(), 0);
});

test("a seek is queued with the player's rating and answers 200", async () => {
	const { seek, socket, queue } = setup({ games: { a: { rating: 1500, friendGameId: null }, b: { rating: 1500, friendGameId: null } } });
	const clientClock = { initial: 180, increment: 2 };
	assert.deepEqual(await seek(socket("a"), clientClock), { status: 200 });
	await seek(socket("b"));
	assert.ok(queue.has("a"));
	const [[first]] = queue.pairs();
	assert.equal(first.rating, 1500);
	assert.equal(first.socketId, "s-a");
	assert.deepEqual(first.timeControl, BLITZ);
	assert.notEqual(first.timeControl, clientClock); // THE PRESET'S COPY, NOT THE CLIENT'S OBJECT
});

test("a second tab's seek tells the first tab replaced", async () => {
	const { seek, socket, toSocket } = setup();
	await seek(socket("a", "tab1"));
	await seek(socket("a", "tab1")); // SAME SOCKET AGAIN: NOT TOLD
	assert.deepEqual(toSocket, []);
	await seek(socket("a", "tab2"));
	assert.deepEqual(toSocket, [{ socketId: "tab1", event: "seek-ended", data: { reason: "replaced" } }]);
});

test("cancel from another socket leaves the seek, cancel from its own removes it", async () => {
	const { seek, socket, seeks, queue } = setup();
	await seek(socket("a", "tab1"));
	const ack = (sock) => new Promise((resolve) => seeks.cancel(sock, resolve));
	assert.deepEqual(await ack(socket("a", "tab2")), { status: 200 });
	assert.ok(queue.has("a"));
	assert.deepEqual(await ack(socket("a", "tab1")), { status: 200 });
	assert.ok(!queue.has("a"));
});

test("a match emits matched to both players and records them as played", async () => {
	const { seek, socket, seeks, queue, toPlayer, matched, calls } = setup();
	await seek(socket("a"));
	await seek(socket("b"));
	await seeks.tick();
	assert.deepEqual(calls, [{ ids: ["a", "b"], timeControl: BLITZ }]);
	assert.deepEqual(matched, [{ game_id: "g1" }]);
	assert.deepEqual(toPlayer, [
		{ playerId: "a", event: "matched", data: { game_id: "g1" } },
		{ playerId: "b", event: "matched", data: { game_id: "g1" } },
	]);
	assert.equal(queue.size(), 0);
	// PLAYED: SEEKING AGAIN AT ONCE DOESN'T PAIR THEM
	await seek(socket("a"));
	await seek(socket("b"));
	assert.deepEqual(queue.pairs(), []);
});

test("a busy player is dropped, the other stays queued with the same since", async () => {
	const { seek, socket, seeks, queue, toSocket, clock } = setup({ matchGame: () => ({ status: 409, busy: ["b"] }) });
	await seek(socket("a"));
	clock.t = 10;
	await seek(socket("b"));
	clock.t = 500;
	await seeks.tick();
	assert.deepEqual(toSocket, [{ socketId: "s-b", event: "seek-ended", data: { reason: "busy" } }]);
	assert.ok(queue.has("a") && !queue.has("b"));
	assert.equal(queue.remove("a").since, 0);
});

test("a missing player is ended, the other stays queued with the same since", async () => {
	const { seek, socket, seeks, queue, toSocket, clock } = setup({ matchGame: () => ({ status: 404, missing: ["b"] }) });
	await seek(socket("a"));
	clock.t = 10;
	await seek(socket("b"));
	clock.t = 500;
	await seeks.tick();
	assert.deepEqual(toSocket, [{ socketId: "s-b", event: "seek-ended", data: { reason: "error" } }]);
	assert.ok(queue.has("a") && !queue.has("b"));
	assert.equal(queue.remove("a").since, 0);
});

test("a blocked pair stays queued and is never tried again", async () => {
	const { seek, socket, seeks, queue, calls, toSocket } = setup({ matchGame: () => ({ status: 403, blocked: true }) });
	await seek(socket("a"));
	await seek(socket("b"));
	await seeks.tick();
	await seeks.tick();
	assert.equal(calls.length, 1);
	assert.ok(queue.has("a") && queue.has("b"));
	assert.deepEqual(toSocket, []);
});

test("a failed match tells both players error and never throws", async () => {
	const failures = [() => { throw new Error("down"); }, () => ({ status: 500 }), () => ({ status: 403 }), () => ({ status: 409 }), () => ({ status: 409, busy: [] }), () => ({ status: 404 }), () => ({ status: 404, missing: [] })];
	for (const matchGame of failures) {
		const { seek, socket, seeks, queue, toSocket } = setup({ matchGame });
		await seek(socket("a"));
		await seek(socket("b"));
		await seeks.tick();
		assert.deepEqual(toSocket, [
			{ socketId: "s-a", event: "seek-ended", data: { reason: "error" } },
			{ socketId: "s-b", event: "seek-ended", data: { reason: "error" } },
		]);
		assert.equal(queue.size(), 0);
	}
});

function unanswered() {
	const err = new Error("no answer in 10 seconds");
	err.unanswered = true;
	throw err;
}

// A MATCH WITH NO ANSWER, READ BACK THE WAY socketController.js WIRES IT
const readBack = (savedMatch) => (ids, timeControl, entries) => ifSaved(unanswered, () => savedMatch(entries));

test("a match with no answer whose game was made is read back and both players are matched", async () => {
	const game = { game_id: "g9", online: true, white_player_id: "a", black_player_id: "b" };
	const reads = [];
	const { seek, socket, seeks, queue, toPlayer, toSocket, matched } = setup({ matchGame: readBack(async (entries) => { reads.push(entries.map((e) => e.playerId)); return { status: 200, game_data: game }; }) });
	await seek(socket("a"));
	await seek(socket("b"));
	await seeks.tick();
	assert.deepEqual(reads, [["a", "b"]]);
	assert.deepEqual(matched, [game]);
	assert.deepEqual(toPlayer.map((t) => [t.playerId, t.event, t.data.game_id]).sort(), [["a", "matched", "g9"], ["b", "matched", "g9"]]);
	assert.deepEqual(toSocket, []);
	assert.equal(queue.size(), 0);
});

const bothEnded = [
	{ socketId: "s-a", event: "seek-ended", data: { reason: "error" } },
	{ socketId: "s-b", event: "seek-ended", data: { reason: "error" } },
];

test("a match with no answer and no game made ends both with error", async () => {
	const { seek, socket, seeks, toSocket, toPlayer } = setup({ matchGame: readBack(async () => null) });
	await seek(socket("a"));
	await seek(socket("b"));
	await seeks.tick();
	assert.deepEqual(toSocket, bothEnded);
	assert.deepEqual(toPlayer, []);
});

test("a match read-back that fails ends both with error", async () => {
	const { seek, socket, seeks, toSocket, matched } = setup({ matchGame: readBack(async () => { throw new Error("down"); }) });
	await seek(socket("a"));
	await seek(socket("b"));
	await seeks.tick();
	assert.deepEqual(toSocket, bothEnded);
	assert.deepEqual(matched, []);
});

test("drop after pairs() and before the match doesn't throw", async () => {
	const { promise: gate, resolve: release } = Promise.withResolvers();
	const { seek, socket, seeks, queue } = setup({ matchGame: async () => { await gate; return { status: 409, busy: ["b"] }; } });
	const a = socket("a");
	await seek(a);
	await seek(socket("b"));
	const running = seeks.tick();
	assert.doesNotThrow(() => seeks.drop(a));
	release();
	await running;
	assert.ok(!queue.has("a")); // A DROPPED SOCKET ISN'T RE-ADDED
	seeks.drop(socket("nobody"));
});

test("a tick that is still running isn't started twice", async () => {
	const { promise: gate, resolve: release } = Promise.withResolvers();
	const { seek, socket, seeks, calls } = setup({ matchGame: async () => { await gate; return { status: 200, game_data: { game_id: "g1" } }; } });
	await seek(socket("a"));
	await seek(socket("b"));
	const first = seeks.tick();
	await seeks.tick(); // RETURNS AT ONCE
	assert.equal(calls.length, 1);
	release();
	await first;
	assert.equal(calls.length, 1);
});

// A matchGame WHOSE FIRST CALL WAITS FOR release(), EVERY CALL ANSWERS answer
function gatedMatch(answer) {
	const { promise: gate, resolve: release } = Promise.withResolvers();
	let first = true;
	const matchGame = async () => {
		if (first) { first = false; await gate; }
		return answer;
	};
	return { matchGame, release: () => release() };
}

test("a player who cancels or drops while an earlier pair is in flight gets no match and the partner keeps its since", async () => {
	for (const leave of ["cancel", "drop"]) {
		for (const answer of [{ status: 200, game_data: { game_id: "g1" } }, { status: 403, blocked: true }]) {
			const { matchGame, release } = gatedMatch(answer);
			const { seek, socket, seeks, queue, calls, toPlayer, toSocket } = setup({ matchGame });
			for (const id of ["a", "b", "c", "d"]) { await seek(socket(id)); }
			const running = seeks.tick();
			seeks[leave](socket("c"));
			release();
			await running;
			assert.equal(calls.length, 1, `${leave} ${answer.status}`);
			assert.ok(!queue.has("c"), `${leave} ${answer.status}`);
			assert.ok(!toPlayer.some((sent) => sent.playerId === "c") && !toSocket.some((sent) => sent.socketId === "s-c"));
			assert.equal(queue.remove("d").since, 0);
		}
	}
});

test("a cancel or drop while the rating is read queues nothing and still answers 200", async () => {
	for (const leave of ["cancel", "drop"]) {
		const { promise: gate, resolve: release } = Promise.withResolvers();
		const { seek, socket, seeks, queue, toSocket } = setup({ games: { a: async () => { await gate; return { rating: 1200, friendGameId: null }; } } });
		const a = socket("a");
		const acked = seek(a);
		seeks[leave](a);
		release();
		assert.deepEqual(await acked, { status: 200 });
		assert.equal(queue.size(), 0, leave);
		assert.deepEqual(toSocket, []);
	}
});

test("a seek replaced from another tab during its match isn't re-added after the new tab cancels", async () => {
	const { matchGame, release } = gatedMatch({ status: 409, busy: ["b"] });
	const { seek, socket, seeks, queue, toSocket } = setup({ matchGame });
	await seek(socket("a", "tab1"));
	await seek(socket("b"));
	const running = seeks.tick();
	const tab2 = socket("a", "tab2");
	await seek(tab2);
	seeks.cancel(tab2);
	release();
	await running;
	assert.ok(!queue.has("a"));
	assert.deepEqual(toSocket, [ // THE OLDER TAB IS TOLD AT ONCE, ITS PAIR BEING IN FLIGHT OR NOT
		{ socketId: "tab1", event: "seek-ended", data: { reason: "replaced" } },
		{ socketId: "s-b", event: "seek-ended", data: { reason: "busy" } },
	]);
});

test("a matched player's newer seek from another tab is removed, only the older tab hears replaced", async () => {
	const { matchGame, release } = gatedMatch({ status: 200, game_data: { game_id: "g1" } });
	const { seek, socket, seeks, queue, toSocket } = setup({ matchGame });
	await seek(socket("a", "tab1"));
	await seek(socket("b"));
	const running = seeks.tick();
	await seek(socket("a", "tab2"));
	release();
	await running;
	assert.equal(queue.size(), 0);
	assert.deepEqual(toSocket, [{ socketId: "tab1", event: "seek-ended", data: { reason: "replaced" } }]); // ONLY THE OLDER TAB, WHEN TAB 2 SOUGHT
});

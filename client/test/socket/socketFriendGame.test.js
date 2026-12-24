// A FRIEND GAME'S SOCKET (client/src/js/socket/index.js): ITS CHAT (sendChat), ITS JOINS & REJOINS, & THE SERVER'S "rtt" PING, ANSWERED AT
// ONCE SO THE SERVER CAN MEASURE THE ROUND TRIP (#128).
// THE MODULE'S SOURCE IS RUN WITHOUT ITS IMPORTS & EXPORT KEYWORDS, ON A FAKE io
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { SRC, readSrc, strictFunction } = require("../helpers/source.js");

const dir = path.join(SRC, "js/socket");
const source = readSrc("js/socket/index.js");
const moduleRequire = (name) => require(path.join(dir, name)); // THE MODULE'S OWN RELATIVE REQUIRES

function load() {
	const emits = [];
	const fake = {
		connected: true, listeners: {},
		on(type, fn) { this.listeners[type] = fn; },
		emit(...args) { emits.push(args); },
		timeout() { return { emit(...args) { emits.push(args); args.at(-1)(null, { status: 200 }); } }; },
		disconnect() {}, connect() {},
	};
	const io = () => fake;
	const code = source.replace(/^import .*$/gm, "").replace(/^export /gm, "") + "\nreturn { joinGame, sendChat };";
	const socket = strictFunction("require", "io", code)(moduleRequire, io);
	return { socket, fake, emits };
}

const handlers = { move() {}, gameOver() {}, drawOffer() {}, takeback() {}, rematch() {}, opponentLeft() {}, opponentBack() {}, connectionLost() {}, reconnected() {}, connectionFailed() {} };

test("a chat message isn't sent while the socket is disconnected", async () => {
	const { socket, fake, emits } = load();
	socket.joinGame("1", "me", handlers);
	fake.connected = false;
	assert.deepEqual(await socket.sendChat("1", "hi"), { status: 0, message: "Not sent. Check your connection" });
	assert.equal(emits.filter((e) => e[0] == "chat").length, 0);
	fake.connected = true;
	assert.deepEqual(await socket.sendChat("1", "hi"), { status: 200 });
	assert.equal(emits.filter((e) => e[0] == "chat").length, 1);
});

test("a spectator's board is fetched again after its first join, a player's only after a rejoin", () => {
	const joins = (event) => {
		const { socket, fake, emits } = load();
		let moves = 0;
		socket.joinGame("1", "me", { ...handlers, move() { moves++; } }, event);
		const connect = () => { fake.listeners.connect(); emits.at(-1).at(-1)({ status: 200 }); return moves; }; // THE SERVER'S ANSWER TO THE JOIN
		return [connect(), connect()];
	};
	assert.deepEqual(joins("watch-game"), [1, 2]);
	assert.deepEqual(joins("join-game"), [0, 1]);
});

test("a rejoin that finds the game ended without a move shows the end at once, an abort too", () => {
	const ends = (reason) => {
		const { socket, fake, emits } = load();
		const over = [];
		socket.joinGame("1", "me", { ...handlers, gameOver(r) { over.push(r.reason); } });
		for (let i = 0; i < 2; i++) { fake.listeners.connect(); emits.at(-1).at(-1)({ status: 200, state: "CLOSED", reason }); } // JOIN, THEN REJOIN
		return over;
	};
	for (const reason of ["forfeit", "agreement", "timeout", "abort"]) { assert.deepEqual(ends(reason), [reason], reason); }
	assert.deepEqual(ends("checkmate"), [], "an end by a move comes with the move's read");
});

test("the client answers the server's rtt ping at once", () => {
	const { socket, fake } = load();
	socket.joinGame("1", "me", handlers);
	let answered = 0;
	fake.listeners.rtt(() => answered++);
	assert.equal(answered, 1);
	assert.doesNotThrow(() => fake.listeners.rtt()); // NO ACK, NOTHING TO ANSWER
});

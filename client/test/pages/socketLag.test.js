// THE SERVER'S "rtt" PING ON A FRIEND GAME'S SOCKET (client/src/js/socket/index.js), ANSWERED AT ONCE SO THE SERVER CAN MEASURE THE ROUND TRIP (#128).
// THE MODULE'S SOURCE IS RUN WITHOUT ITS IMPORTS & EXPORT KEYWORDS, ON A FAKE io
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "../../src/js/socket");
const source = fs.readFileSync(path.join(dir, "index.js"), "utf8");
const moduleRequire = (name) => require(path.join(dir, name)); // THE MODULE'S OWN RELATIVE REQUIRES

function load() {
	const fake = { connected: true, listeners: {}, on(type, fn) { this.listeners[type] = fn; }, emit() {}, disconnect() {}, connect() {} };
	const code = source.replace(/^import .*$/gm, "").replace(/^export /gm, "") + "\nreturn { joinGame };";
	return { socket: new Function("require", "io", code)(moduleRequire, () => fake), fake };
}

const handlers = { move() {}, gameOver() {}, drawOffer() {}, takeback() {}, rematch() {}, opponentLeft() {}, opponentBack() {}, connectionLost() {}, reconnected() {}, connectionFailed() {} };

test("the client answers the server's rtt ping at once", () => {
	const { socket, fake } = load();
	socket.joinGame("1", "me", handlers);
	let answered = 0;
	fake.listeners.rtt(() => answered++);
	assert.equal(answered, 1);
	assert.doesNotThrow(() => fake.listeners.rtt()); // NO ACK, NOTHING TO ANSWER
});

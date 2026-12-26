// PLAY ONLINE ON HOME: FIVE CLOCK BUTTONS SEEK AN OPPONENT ON HOME'S SOCKET ("seek", "cancel-seek", "matched", "seek-ended"), A TIMER COUNTS
// THE WAIT & A NOTE SAYS WHY A SEARCH ENDED. HOME NEEDS ITS DOM AS IT LOADS, SO THE FUNCTIONS' SOURCE IS RUN ON STUBS (CUT BY test/helpers/source.js)
// & THE SOCKET MODULE RUNS ON A FAKE io (AS socket/socketFriendGame.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { SRC, readSrc, functionBody: body, runStrict, runFunctions } = require("../helpers/source.js");
const { runModule } = require("../helpers/esModule.js");
const { makeI18n } = require("../../src/js/i18n/index.js");

const src = (file) => readSrc(`js/${file}`);
const esWords = require("../../src/js/i18n/es/home.json");
const es = makeI18n({ lang: "es", words: esWords });
const en = makeI18n({ lang: "en", words: {} });
const online = src("pages/home/online.js");
const { minutesSeconds } = runFunctions(online, ["minutesSeconds"], {});
const searchText = (i18n, ms) => runStrict(body(online, "searchText"), { elapsedMs: ms, t: i18n.t, minutesSeconds });
const seekNote = (i18n, reason, waitMs) => runStrict(body(online, "seekNote"), { reason, waitMs, t: i18n.t, minutesSeconds });

test("the search timer reads minutes and seconds", () => {
	assert.match(searchText(en, 7000), /^Searching for an opponent… 0:07$/);
	assert.match(searchText(en, 125000), / 2:05$/);
	assert.match(searchText(en, 0), / 0:00$/);
	assert.match(searchText(es, 7000), /^Buscando rival… 0:07$/);
});

test("each way a search ends has its note, in English and Spanish", () => {
	const notes = [[409, "This forfeits your current game. Press again to search.", "Así abandonas tu partida actual. Pulsa de nuevo para buscar."], ["busy", "You're already in a game.", "Ya estás en una partida."],
		["replaced", "Searching in another tab.", "Buscando en otra pestaña."], ["error", "Couldn't find a game. Try again.", "No se encontró partida. Inténtalo de nuevo."]];
	for (const [reason, english, spanish] of notes) {
		assert.equal(seekNote(en, reason), english);
		assert.equal(seekNote(es, reason), spanish);
	}
	assert.equal(seekNote(en, 429, 61000), "Your last game ended because you didn't move. You can search again in 1:01.");
	assert.equal(seekNote(es, 429, 29001), "Tu última partida terminó porque no moviste. Puedes buscar de nuevo en 0:30.");
	assert.equal(seekNote(en, 429), "Couldn't find a game. Try again."); // THE JOIN LIMIT'S 429 HAS NO wait_ms
	for (const reason of [503, 400, 401, 0]) { assert.equal(seekNote(en, reason), "Couldn't find a game. Try again."); } // 0: NO ANSWER IN 5 s
});

test("the box's five clock buttons keep their times, after Play the AI", () => {
	const html = src("pages/home/home.html");
	const box = /<div class="box boxWalnut" id="onlineBox">([\s\S]*?)\n\t\t\t\t<\/div>/.exec(html)[1];
	assert.ok(html.indexOf('id="soloBox"') < html.indexOf('id="onlineBox"'));
	const times = [...box.matchAll(/<button class="btn btnCream onlineTime" type="button" data-time="([^"]+)">([^<]+)<small>([^<]+)<\/small><\/button>/g)];
	assert.deepEqual(times.map((m) => m[1]), ["60+0", "180+2", "300+0", "600+0", "900+10"]);
	assert.deepEqual(times.map((m) => `${m[2]} ${m[3]}`), ["1+0 Bullet", "3+2 Blitz", "5+0 Blitz", "10+0 Rapid", "15+10 Rapid"]);
	assert.match(box, /<h2 class="label">Play Online<\/h2>/);
	assert.match(box, /<div id="onlineSearching" hidden>[\s\S]*id="onlineStatus"[\s\S]*<button class="btn btnLine" id="onlineCancel" type="button">Cancel<\/button>/);
	assert.match(box, /<p class="spec note" id="onlineNote" role="status"><\/p>/);
});

test("every new string has its Spanish", () => {
	const strings = ["Play Online", "1+0 Bullet", "3+2 Blitz", "5+0 Blitz", "10+0 Rapid", "15+10 Rapid", "Cancel", "Searching for an opponent… {time}",
		"This forfeits your current game. Press again to search.", "Your other game couldn't be closed. Try again.", "You're already in a game.", "Searching in another tab.", "Couldn't find a game. Try again."];
	for (const text of strings) { assert.equal(typeof esWords[text], "string", text); }
});

test("Home starts the box and passes it the open friend game", () => {
	const home = src("pages/home/index.js");
	assert.match(home, /startOnline\(\);/);
	assert.match(body(home, "drawHome"), /showOnlineBox\(friendGame\);/);
	assert.match(online, /readTimeSelect\(/); // THE FRIEND FORM'S PARSER
});

// THE SOCKET SIDE
const socketDir = path.join(SRC, "js/socket");
function loadSocket() {
	const fake = {
		connected: true, listeners: {}, sent: [], acks: [], timedAcks: [],
		on(type, fn) { (this.listeners[type] ||= []).push(fn); },
		fire(type, data) { for (const fn of this.listeners[type] || []) { fn(data); } },
		emit(event, ...args) { this.sent.push([event, ...args.filter((a) => typeof a != "function")]); const ack = args.find((a) => typeof a == "function"); if (ack) { this.acks.push(ack); } },
		timeout(ms) { this.waited = ms; return { emit: (event, ...args) => { const ack = args.pop(); this.timedAcks.push(ack); this.emit(event, ...args, (response) => ack(null, response)); } }; },
		disconnect() {}, connect() {},
	};
	const clock = { now: 0 };
	return { socket: runModule("js/socket/index.js", { require: (name) => require(path.join(socketDir, name)), io: () => fake, Date: { now: () => clock.now } }), fake, clock };
}
function seekHandlers() {
	const seen = { acks: [], matched: [], ended: [] };
	return { seen, handlers: { onAck: (r) => seen.acks.push(r), onMatched: (d) => seen.matched.push(d), onEnded: (r) => seen.ended.push(r) } };
}

test("startSeek sends the time control on Home's socket and answers its ack within 5 s", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 180, increment: 2 }, handlers);
	assert.deepEqual(fake.sent, [["seek", { initial: 180, increment: 2 }, { replace: false }]]);
	assert.equal(fake.waited, 5000);
	fake.acks[0]({ status: 200 });
	assert.deepEqual(seen.acks, [{ status: 200 }]);
});

test("a seek opens Home's socket when watchGames hasn't, and is sent again on a reconnect", () => {
	const { socket, fake } = loadSocket();
	fake.connected = false;
	const { handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	assert.deepEqual(fake.sent, []); // OFFLINE: SENT ON CONNECT, NOT BUFFERED TWICE
	fake.connected = true;
	fake.fire("connect");
	fake.fire("connect");
	assert.deepEqual(fake.sent.map((s) => s[0]), ["seek", "seek"]);
});

test("a search sent again after a reconnect that finds a game open goes to that game", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	fake.acks[0]({ status: 200 });
	fake.fire("connect"); // "matched" WAS MISSED WHILE THE SOCKET WAS DOWN
	fake.acks[1]({ status: 409, game_id: "g7", open: true });
	assert.deepEqual(seen.matched, [{ game_id: "g7" }]);
	assert.deepEqual(seen.acks, [{ status: 200 }]);

	const first = seekHandlers(); // A FIRST ANSWER OF 409 IS A FRIEND GAME THAT WAS ALREADY OPEN
	socket.startSeek({ initial: 60, increment: 0 }, first.handlers);
	fake.acks[2]({ status: 409, game_id: "g7", open: true });
	assert.deepEqual(first.seen.matched, []);
	assert.equal(first.seen.acks[0].status, 409);
});

test("a replace is sent until the seek is queued, never again after a reconnect", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers, true);
	fake.acks[0]({ status: 200 });
	fake.fire("connect"); // THE OLD GAME IS GONE; A REPLACE NOW WOULD FORFEIT THE GAME IT WAS MATCHED INTO
	assert.deepEqual(fake.sent.map((s) => s[2]), [{ replace: true }, { replace: false }]);
});

test("matched reaches a searching tab only, and ends its search", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	fake.fire("matched", { game_id: "9" }); // NOT SEARCHING
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	fake.fire("matched", { game_id: "7" });
	fake.fire("matched", { game_id: "8" });
	assert.deepEqual(seen.matched, [{ game_id: "7" }]);
	fake.fire("connect");
	assert.equal(fake.sent.filter((s) => s[0] == "seek").length, 1);
});

test("seek-ended passes its reason; a refused ack ends the search too", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	fake.fire("seek-ended", { reason: "replaced" });
	assert.deepEqual(seen.ended, ["replaced"]);
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	fake.acks[1]({ status: 409, game_id: "3", open: true });
	fake.fire("matched", { game_id: "4" });
	assert.deepEqual(seen.matched, []);
});

test("cancelSeek sends cancel-seek and the tab stops searching", () => {
	const { socket, fake, clock } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 600, increment: 0 }, handlers);
	socket.cancelSeek();
	assert.deepEqual(fake.sent.map((s) => s[0]), ["seek", "cancel-seek"]);
	fake.acks[0]({ status: 200 }); // A LATE ACK FOR THE CANCELLED SEEK
	clock.now = 3001; // PAST THE WINDOW A MATCH MADE BEFORE CANCEL HAS
	fake.fire("matched", { game_id: "5" });
	assert.deepEqual([seen.acks, seen.matched], [[], []]);
	socket.cancelSeek(); // NOT SEARCHING: NOTHING SENT
	assert.equal(fake.sent.length, 2);
});

test("a seek with no answer in 5 s is cancelled on the server and ends with the try-again note", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 180, increment: 2 }, handlers);
	fake.timedAcks[0](new Error("operation has timed out"));
	assert.deepEqual(fake.sent.map((s) => s[0]), ["seek", "cancel-seek"]);
	assert.deepEqual(seen.acks, [{ status: 0 }]);
	fake.fire("matched", { game_id: "6" });
	assert.deepEqual(seen.matched, []);
});

test("a disconnect before the first answer keeps the search and sends it again on reconnect", () => {
	const { socket, fake } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	fake.connected = false;
	fake.timedAcks[0](new Error("socket has been disconnected"));
	assert.deepEqual(seen.acks, []);
	fake.connected = true;
	fake.fire("connect");
	assert.deepEqual(fake.sent.map((s) => s[0]), ["seek", "seek"]);
	fake.fire("matched", { game_id: "2" });
	assert.deepEqual(seen.matched, [{ game_id: "2" }]);
});

test("a match that lands within 3 s of Cancel still opens the game; later it is ignored", () => {
	const { socket, fake, clock } = loadSocket();
	socket.watchGames(() => {});
	const { seen, handlers } = seekHandlers();
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	clock.now = 1000;
	socket.cancelSeek();
	clock.now = 4000; // 3000 ms AFTER CANCEL
	fake.fire("matched", { game_id: "11" });
	fake.fire("matched", { game_id: "12" }); // ONLY ONCE
	assert.deepEqual(seen.matched, [{ game_id: "11" }]);
	socket.startSeek({ initial: 60, increment: 0 }, handlers);
	socket.cancelSeek();
	clock.now = 7001;
	fake.fire("matched", { game_id: "13" });
	assert.deepEqual(seen.matched, [{ game_id: "11" }]);
});

// THE BOX'S DOM FLOW, ON STUB ELEMENTS
function loadBox() {
	const el = () => ({ hidden: false, disabled: false, innerText: "", dataset: {}, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } });
	const buttons = ["60+0", "180+2"].map((time) => Object.assign(el(), { dataset: { time } }));
	const ids = { onlineSearching: Object.assign(el(), { hidden: true }), onlineStatus: el(), onlineCancel: el(), onlineNote: el(), clockGrid: { offsetHeight: 259, style: {} } };
	const seeks = [];
	const location = { href: "" };
	const modules = {
		"../../i18n/index.js": { t: en.t },
		"../../socket/index.js": { startSeek: (timeControl, handlers, replace) => seeks.push(Object.assign(handlers, { replace })), cancelSeek: () => {} },
		"../utils/timeSelect.js": { readTimeSelect: (value) => value },
	};
	const document = { querySelectorAll: () => buttons, getElementById: (id) => ids[id] };
	const box = runModule("js/pages/home/online.js", { require: (name) => modules[name], document, location, setInterval: () => 1, clearInterval: () => {} });
	box.startOnline();
	return { box, buttons, ids, seeks, location };
}

test("a friend game opening mid-search leaves the search line alone", () => {
	const { box, buttons, ids } = loadBox();
	buttons[1].listeners.click();
	box.showOnlineBox({ game_id: "3" });
	assert.equal(ids.onlineSearching.hidden, false);
	assert.equal(ids.onlineNote.innerText, "");
	assert.ok(buttons.every((b) => b.hidden));
});

test("with a friend game open the first press warns and the second searches with a replace", () => {
	const { box, buttons, ids, seeks } = loadBox();
	box.showOnlineBox({ game_id: "3" });
	assert.ok(buttons.every((b) => !b.disabled));
	buttons[0].listeners.click();
	assert.equal(seeks.length, 0);
	assert.equal(ids.onlineSearching.hidden, true);
	assert.equal(ids.onlineNote.innerText, "This forfeits your current game. Press again to search.");
	assert.equal(ids.clockGrid.style.minHeight, "259px", "the warning doesn't move the clocks under the second press");
	buttons[1].listeners.click();
	assert.equal(ids.clockGrid.style.minHeight, "", "the search line replaces the clocks");
	assert.equal(seeks.length, 1);
	assert.equal(seeks[0].replace, true);
	assert.equal(ids.onlineSearching.hidden, false);
	seeks[0].onAck({ status: 200 }); // FORFEITED & QUEUED
	ids.onlineCancel.listeners.click();
	buttons[0].listeners.click(); // NO GAME LEFT TO WARN ABOUT
	assert.equal(seeks[1].replace, false);
});

test("a forfeit that fails says so, and a press with no friend game sends no replace", () => {
	const { box, buttons, ids, seeks } = loadBox();
	buttons[0].listeners.click();
	assert.equal(seeks[0].replace, false);
	seeks[0].onAck({ status: 503 });
	assert.equal(ids.onlineNote.innerText, "Couldn't find a game. Try again.");
	box.showOnlineBox({ game_id: "3" });
	buttons[0].listeners.click();
	buttons[0].listeners.click();
	seeks[1].onAck({ status: 503 });
	assert.ok(ids.onlineSearching.hidden && buttons.every((b) => !b.hidden));
	assert.equal(ids.onlineNote.innerText, "Your other game couldn't be closed. Try again.");
});

test("a seek refused for a friend game opened elsewhere warns, and the next press forfeits it", () => {
	const { buttons, ids, seeks } = loadBox();
	buttons[0].listeners.click();
	seeks[0].onAck({ status: 409, game_id: "3", open: true });
	assert.equal(ids.onlineSearching.hidden, true);
	assert.equal(ids.onlineNote.innerText, "This forfeits your current game. Press again to search.");
	assert.ok(buttons.every((b) => !b.hidden && !b.disabled));
	buttons[0].listeners.click();
	assert.equal(seeks[1].replace, true);
});

test("Cancel puts the buttons back, and a match opens the game", () => {
	const { buttons, ids, seeks, location } = loadBox();
	buttons[0].listeners.click();
	assert.equal(ids.onlineSearching.hidden, false);
	ids.onlineCancel.listeners.click();
	assert.ok(ids.onlineSearching.hidden && buttons.every((b) => !b.hidden && !b.disabled));
	seeks[0].onMatched({ game_id: "a b" });
	assert.equal(location.href, "/play/a%20b");
});

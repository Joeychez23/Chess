/*
 *  players.test.js  --  chess frontend tests
 *	The side panel's player rows (gameplay/movelist/players.js): who goes on top & at the bottom, & the taken pieces' images, lead & label.
 *	The pure helpers with a stand-in t, tn & tray image, then the rows (names, taken pieces, the bot's tag) on stand-in nodes
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { playerNames, takenFor } = require("../../src/js/gameplay/movelist/players.js");

const t = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, name) => vars?.[name] ?? slot);
const tn = (one, other, count, vars) => t(count === 1 ? one : other, { ...vars, count });
const urlFor = (piece) => `${piece.color}${piece.type}.png`;

test("your own game: the opponent on top, You at the bottom", () => {
	assert.deepEqual(playerNames({ playerColor: "w", viewColor: "w", opponent: "Bob" }, t), { top: "Bob", bottom: "You" });
	assert.deepEqual(playerNames({ playerColor: "b", viewColor: "b", opponent: "Bob" }, t), { top: "Bob", bottom: "You" });
});

test("a flipped board swaps them", () => {
	assert.deepEqual(playerNames({ playerColor: "w", viewColor: "b", opponent: "Bob" }, t), { top: "You", bottom: "Bob" });
});

test("an AI game uses the bot's name", () => {
	assert.deepEqual(playerNames({ playerColor: "w", viewColor: "w", bot: { name: "Ada" }, opponent: "ignored" }, t), { top: "Ada", bottom: "You" });
});

test("watching: white and black by the side each is on", () => {
	const names = { watching: true, white: "alice", black: "bob" };
	assert.deepEqual(playerNames({ ...names, viewColor: "w" }, t), { top: "bob", bottom: "alice" });
	assert.deepEqual(playerNames({ ...names, viewColor: "b" }, t), { top: "alice", bottom: "bob" });
	assert.deepEqual(playerNames({ ...names, viewColor: null }, t), { top: "bob", bottom: "alice" }); // NO SIDE YET: WHITE AT THE BOTTOM
});

test("a missing name falls back to its colour", () => {
	assert.deepEqual(playerNames({ playerColor: "w", viewColor: "w" }, t), { top: "Black", bottom: "You" });
	assert.deepEqual(playerNames({ playerColor: "b", viewColor: "b", opponent: "" }, t), { top: "White", bottom: "You" });
	assert.deepEqual(playerNames({ watching: true, viewColor: "w", white: "alice" }, t), { top: "Black", bottom: "alice" });
});

test("takenFor: one image per taken piece, in order", () => {
	const taken = takenFor([{ color: "b", type: "q" }, { color: "b", type: "n" }, { color: "b", type: "n" }], 0, urlFor, { t, tn });
	assert.deepEqual(taken.urls, ["bq.png", "bn.png", "bn.png"]);
});

test("takenFor: the lead only when ahead", () => {
	assert.equal(takenFor([], 3, urlFor, { t, tn }).lead, 3);
	assert.equal(takenFor([], 0, urlFor, { t, tn }).lead, 0);
	assert.equal(takenFor([], -2, urlFor, { t, tn }).lead, 0);
	assert.deepEqual(takenFor(undefined, 0, urlFor, { t, tn }).urls, []); // BEFORE THE FIRST FRAME
});

test("takenFor: the label says the count and the lead in words", () => {
	assert.equal(takenFor([{ color: "w", type: "r" }], 0, urlFor, { t, tn }).label, "1 piece taken");
	assert.equal(takenFor([{ color: "w", type: "r" }, { color: "w", type: "b" }], 5, urlFor, { t, tn }).label, "2 pieces taken, ahead by 5");
	assert.equal(takenFor([], 0, urlFor, { t, tn }).label, "0 pieces taken");
});

/* ---------------------------------------------------------------- */
// The rows themselves: syncPlayers, syncTaken & setTaken on stand-ins, the game's modules swapped in through require's cache
/* ---------------------------------------------------------------- */

// game.wTakenPieces ARE WHITE'S LOST PIECES (draw/index.js), SO WHITE'S ROW SHOWS game.bTakenPieces
const SRC = path.join(__dirname, "../../src/js");
const stub = (file, exports) => { const id = path.join(SRC, file); require.cache[id] = { id, filename: id, loaded: true, exports }; };

/** A row with a name, a tray & an avatar slot; the bot's tag in its own box; a fresh players.js & dock.js on them */
function loadRows({ game, diff = 0 }) {
	const slot = (name) => { const node = { name, append(el) { el.parentNode = node; el.nextSibling = null; } }; return node; };
	const row = (id) => {
		const name = { textContent: "" };
		const taken = { children: [], label: null, replaceChildren(...nodes) { taken.children = nodes; }, setAttribute(attr, value) { if (attr === "aria-label") { taken.label = value; } } };
		return { id, hidden: true, name, taken, avatar: slot(`${id} avatar`), querySelector: (selector) => (selector === ".playerName" ? name : null) };
	};
	const rows = { playerTop: row("playerTop"), playerBottom: row("playerBottom") };
	const botDisplay = { name: "botDisplay", insertBefore(el) { el.parentNode = botDisplay; } };
	const botTag = { name: "botTag", parentNode: botDisplay, nextSibling: null, style: {} };
	const classes = new Set(["boardLeft"]);
	globalThis.document = {
		getElementById: (id) => rows[id] || (id === "botTag" ? botTag : null),
		querySelector: (selector) => {
			const [, id, part] = selector.match(/^#(\w+) (.+)$/) || [];
			if (!rows[id]) { return null; }
			return part === ".playerTaken" ? rows[id].taken : part === "[data-slot=avatar]" ? rows[id].avatar : null;
		},
		createElement: (tag) => ({ tag }),
		body: { classList: { contains: (name) => classes.has(name) } },
	};
	stub("gameplay/state/index.js", { game, chessInst: { board: () => [] } });
	stub("gameplay/utils/index.js", { materialDiff: () => diff });
	stub("i18n/index.js", { t, tn });
	stub("gameplay/draw/taken.js", { trayImageUrl: urlFor });
	for (const file of ["gameplay/movelist/players.js", "gameplay/layout/dock.js"]) { delete require.cache[path.join(SRC, file)]; }
	return { players: require(path.join(SRC, "gameplay/movelist/players.js")), rows, botTag, botDisplay };
}

const frame = () => new Promise((resolve) => setImmediate(resolve)); // syncTaken RUNS AS A MICROTASK AFTER THE FRAME
const tray = (row) => row.taken.children.map((node) => (node.tag === "img" ? node.src : `b:${node.textContent}`));

test("each row shows the other colour's pieces it took, and the lead goes to the side ahead", async () => {
	const game = { playerColor: "w", viewColor: "w", watching: false, wTakenPieces: [{ color: "w", type: "n" }], bTakenPieces: [{ color: "b", type: "q" }] };
	const { players, rows } = loadRows({ game, diff: 6 });
	players.showPlayers({ opponent: "Bob" });
	await frame();
	assert.deepEqual(tray(rows.playerBottom), ["bq.png", "b:+6"], "white, at the bottom, took the queen and is ahead");
	assert.deepEqual(tray(rows.playerTop), ["wn.png"]);
	assert.equal(rows.playerBottom.taken.label, "1 piece taken, ahead by 6");
	assert.equal(rows.playerTop.taken.label, "1 piece taken");
});

test("black ahead: the lead is on black's row", async () => {
	const game = { playerColor: "w", viewColor: "w", watching: false, wTakenPieces: [{ color: "w", type: "r" }], bTakenPieces: [] };
	const { players, rows } = loadRows({ game, diff: -5 });
	players.showPlayers({ opponent: "Bob" });
	await frame();
	assert.deepEqual(tray(rows.playerTop), ["wr.png", "b:+5"]);
	assert.deepEqual(tray(rows.playerBottom), []);
});

test("nothing is written while a promotion is being picked", async () => {
	const game = { playerColor: "w", viewColor: "w", watching: false, currPromotion: { square: "e8" }, wTakenPieces: [], bTakenPieces: [{ color: "b", type: "q" }] };
	const { players, rows } = loadRows({ game, diff: 9 });
	players.showPlayers({ opponent: "Bob" });
	await frame();
	assert.deepEqual(tray(rows.playerBottom), []);
	assert.equal(rows.playerBottom.taken.label, null);
});

test("a flip renames the rows and swaps the taken pieces", async () => {
	const game = { playerColor: "w", viewColor: "w", watching: false, wTakenPieces: [], bTakenPieces: [{ color: "b", type: "q" }] };
	const { players, rows } = loadRows({ game });
	players.showPlayers({ opponent: "Bob" });
	await frame();
	assert.equal(rows.playerTop.name.textContent, "Bob");
	assert.equal(rows.playerBottom.name.textContent, "You");
	game.viewColor = "b";
	players.syncPlayers();
	await frame();
	assert.equal(rows.playerTop.name.textContent, "You");
	assert.equal(rows.playerBottom.name.textContent, "Bob");
	assert.deepEqual(tray(rows.playerTop), ["bq.png"], "white's row is now on top");
	assert.deepEqual(tray(rows.playerBottom), []);
});

test("the bot's tag docks in the row with the bot's name, follows a flip, and leaves with the bot", () => {
	const game = { playerColor: "w", viewColor: "w", watching: false };
	const { players, rows, botTag, botDisplay } = loadRows({ game });
	players.showPlayers({ bot: { name: "Ada" } });
	assert.equal(botTag.parentNode, rows.playerTop.avatar);
	game.viewColor = "b";
	players.syncPlayers();
	assert.equal(rows.playerBottom.name.textContent, "Ada");
	assert.equal(botTag.parentNode, rows.playerBottom.avatar, "the tag moved with the name");
	players.showPlayers({ bot: null });
	assert.equal(botTag.parentNode, botDisplay, "no bot: the tag is back in its own box");
});

test("without a bot the tag never docks: a friend's row has an empty avatar slot", () => {
	const game = { playerColor: "w", viewColor: "w", watching: false };
	const { players, botTag, botDisplay } = loadRows({ game });
	players.showPlayers({ opponent: "Bob" });
	assert.equal(botTag.parentNode, botDisplay);
	players.showPlayers({ white: "alice", black: "bob" });
	assert.equal(botTag.parentNode, botDisplay);
});

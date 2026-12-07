// HOME'S OPEN GAMES ROWS: WHOSE MOVE, ORDER, ROW TEXT, COUNT & RENDER, DRAWN INTO A SMALL FAKE DOCUMENT (THE REPO HAS NO DOM LIBRARY)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { whoseMove, sortOpenGames, gameWho, gameMeta, turnText, countText, openGameRow, renderOpenGames } = require("../../src/js/pages/home/openGames.js");

function el(tag) {
	const classes = new Set();
	const node = {
		tag, children: [], dataset: {}, attrs: {}, innerText: "", hidden: false, replaced: [],
		classList: { add: (...names) => names.forEach((n) => classes.add(n)), contains: (name) => classes.has(name) },
		setAttribute(k, v) { node.attrs[k] = String(v); },
		append(...c) { node.children.push(...c); },
		replaceChildren(...c) { node.replaced.push(c); node.children = c; },
	};
	return node;
}
const doc = { createElement: el };
const text = { botName: (levels, lvl) => levels?.[lvl] || null, colorText: (c) => (c == "w" ? "You play white" : "You play black"), timeLeftText: () => "2d 3h left" };
const find = (node, cls) => (node.classList?.contains(cls) ? node : (node.children || []).map((c) => find(c, cls)).find(Boolean));
const flush = () => new Promise((r) => setImmediate(r));

const ada = { game_id: "g/1", ai: false, opponent_name: "Ada", player_color: "w", game_board: "8/8/8/8/8/8/8/K6k w - - 0 1", opening: { eco: "C50", name: "Italian Game" }, move_deadline: 9999999999 };
const lena = { game_id: "g2", ai: true, ai_level: 1900, player_color: "b", game_board: "8/8/8/8/8/8/8/K6k b - - 0 1" };
const bob = { game_id: "g3", ai: false, opponent_name: "Bob", player_color: "b", game_board: "8/8/8/8/8/8/8/K6k w - - 0 1" };
const pip = { game_id: "g4", ai: true, ai_level: 600, player_color: "w", game_board: "8/8/8/8/8/8/8/K6k b - - 0 1" };

const parts = () => ({ box: el("section"), list: el("ol"), empty: el("p"), count: el("span") });

test("whose move it is comes from the board's turn and your color", () => {
	assert.equal(whoseMove(ada), "you");
	assert.equal(whoseMove(bob), "them");
	assert.equal(whoseMove({ player_color: "w" }), "them");
});

test("your-move games come first, each group newest first", () => {
	const input = [bob, ada, pip, lena];
	assert.deepEqual(sortOpenGames(input).map((g) => g.game_id), ["g2", "g/1", "g4", "g3"]);
	assert.deepEqual(input, [bob, ada, pip, lena]);
});

test("a row reads the opponent, whose move, the settings and the time left", () => {
	const { row, canvas } = openGameRow(doc, ada, {}, text);
	assert.equal(row.tag, "li");
	const link = row.children[0];
	assert.equal(link.tag, "a");
	assert.ok(link.classList.contains("gameCard"));
	assert.equal(link.attrs.href, "/play/g%2F1");
	assert.ok(link.classList.contains("yourMove"));
	assert.equal(find(row, "gameWho").innerText, "Ada");
	assert.equal(find(row, "gameTurn").innerText, "Your move");
	assert.equal(find(row, "gameMeta").innerText, "You play white // C50 Italian Game");
	assert.equal(find(row, "gameClock").innerText, "2d 3h left");
	assert.equal(canvas.tag, "canvas");
	assert.ok(canvas.classList.contains("gameThumb"));
	assert.equal(link.children[0], canvas);
	assert.equal(canvas.attrs["aria-label"], "Board of your game with Ada");
	assert.equal(canvas.attrs.role, "img");
});

test("an AI row names its bot and level, and waits on the AI", () => {
	const { row } = openGameRow(doc, pip, { 600: "Pip" }, text);
	assert.equal(find(row, "gameWho").innerText, "Pip");
	assert.equal(find(row, "gameTurn").innerText, "AI's move");
	assert.equal(find(row, "gameMeta").innerText, "AI 600 // You play white");
	assert.equal(find(row, "gameClock"), undefined);
	assert.ok(!row.children[0].classList.contains("yourMove"));
	assert.equal(find(openGameRow(doc, pip, null, text).row, "gameWho").innerText, "AI");
	assert.equal(gameWho(pip, null, text), "AI");
	assert.equal(turnText(pip), "AI's move");
});

test("a card game reads Chess Cards with no AI level", () => {
	const cards = { ...lena, mode: "cards" };
	const { row } = openGameRow(doc, cards, { 1900: "Lena" }, text);
	assert.equal(find(row, "gameWho").innerText, "Chess Cards");
	assert.equal(find(row, "gameMeta").innerText, "You play black");
	assert.equal(gameMeta(cards, text), "You play black");
});

test("every row ends with Continue game", () => {
	for (const game of [ada, lena]) {
		const words = find(openGameRow(doc, game, {}, text).row, "gameText");
		const last = words.children[words.children.length - 1];
		assert.ok(last.classList.contains("gameGo"), game.game_id);
		assert.equal(last.innerText, "Continue game");
		assert.equal(last.tag, "span");
		assert.ok(words.children.every((c) => c.tag == "span"));
	}
});

test("the count says how many wait on you, else how many are open", () => {
	assert.equal(countText([ada, lena, bob]), "2 your move");
	assert.equal(countText([bob]), "1 open");
});

test("draws every board before the rows go in", async () => {
	const resolvers = [];
	const calls = [];
	const draw = (canvas, game) => { calls.push([canvas, game]); return new Promise((r) => { resolvers.push(r); }); };
	const p = parts();
	const done = renderOpenGames({ doc, ...p, games: [ada, bob], levels: {}, text, draw });
	await flush();
	assert.equal(p.list.replaced.length, 0);
	resolvers.forEach((r) => r());
	await done;
	assert.equal(p.list.replaced.length, 1);
	const rows = p.list.replaced[0];
	assert.equal(rows.length, 2);
	assert.equal(calls.length, 2);
	assert.deepEqual(calls.map(([, g]) => g.game_id), ["g/1", "g3"]);
	calls.forEach(([canvas], i) => assert.equal(rows[i].children[0].children[0], canvas));
});

test("a board that fails to draw still lists its game", async () => {
	const p = parts();
	await renderOpenGames({ doc, ...p, games: [ada], levels: {}, text, draw: () => Promise.reject(new Error("x")) });
	assert.equal(p.list.children.length, 1);
});

test("a game with no board lists without a picture", async () => {
	let drawn = 0;
	const p = parts();
	await renderOpenGames({ doc, ...p, games: [{ ...bob, game_board: undefined }], levels: {}, text, draw: () => { drawn++; return Promise.resolve(); } });
	assert.equal(drawn, 0);
	assert.equal(p.list.children.length, 1);
	assert.equal(find(p.list.children[0], "gameTurn").innerText, "Their move");
});

test("no open games: the box says so and is marked empty", async () => {
	const p = parts();
	await renderOpenGames({ doc, ...p, games: [], levels: {}, text, draw: () => Promise.resolve() });
	assert.equal(p.box.dataset.state, "empty");
	assert.equal(p.empty.hidden, false);
	assert.equal(p.empty.innerText, "None right now. A game you start shows up here with its board.");
	assert.equal(p.count.hidden, true);
	assert.deepEqual(p.list.replaced, [[]]);

	const q = parts();
	q.empty.innerText = "Loading...";
	await renderOpenGames({ doc, ...q, games: [ada], levels: {}, text, draw: () => Promise.resolve() });
	assert.equal(q.box.dataset.state, "list");
	assert.equal(q.empty.hidden, true);
	assert.equal(q.count.hidden, false);
	assert.equal(q.count.innerText, "1 your move");
});

test("names reach the page as text, never markup", () => {
	const name = "<img src=x onerror=1>";
	const { row } = openGameRow(doc, { ...bob, opponent_name: name }, {}, text);
	assert.equal(find(row, "gameWho").innerText, name);
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/openGames.js"), "utf8");
	assert.ok(!source.includes("innerHTML"));
});

// HOME/INDEX.JS'S JOIN, READ AS TEXT (IT NEEDS A BROWSER TO RUN): THE LIST GOES THROUGH renderOpenGames WITH THE BOARD PICTURE, AND HOME WAITS FOR IT
const homeSource = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const bodyOf = (name) => { const start = homeSource.indexOf(`function ${name}(`); return homeSource.slice(start, homeSource.indexOf("\n}\n", start)); };

test("Home lists its open games through renderOpenGames, drawing each board with drawBoardPicture", () => {
	const body = bodyOf("listGames");
	assert.match(body, /return renderOpenGames\(/);
	assert.match(body, /draw:\s*drawBoardPicture/);
});

test("Home waits for the open games' boards, so an older redraw can't land over a newer one", () => {
	const body = bodyOf("drawHome");
	assert.match(body, /const gamesDrawn = listGames\(/);
	assert.match(body, /await gamesDrawn;/);
});

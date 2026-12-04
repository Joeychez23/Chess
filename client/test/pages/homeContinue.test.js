// HOME'S CONTINUE SECTION: ONE LINE PER OPEN GAME (WHOSE TURN, MOVE, OPENING, DEADLINE, RESUME). continue.js MIXES require & export
// FOR THE BUNDLER, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeOnline.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/continue.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const en = makeI18n({ lang: "en", words: {} });
const yourTurn = (full) => new Function("full", body("yourTurn"))(full);
const moveNumber = (full) => new Function("full", body("moveNumber"))(full);
const gameLines = (openGames, fullById, helpers) =>
	new Function("openGames", "fullById", "helpers", "yourTurn", "moveNumber", "t", `const { opponentText, timeLeftText } = helpers; ${body("gameLines")}`)(openGames, fullById, helpers, yourTurn, moveNumber, en.t);
const helpers = { opponentText: (game) => `vs ${game.opponent_name}`, timeLeftText: () => "2 days left" };

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BLACK_TO_MOVE = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

test("an AI game is always the player's turn", () => {
	assert.equal(yourTurn({ ai: true, game_board: BLACK_TO_MOVE, player_color: "w" }), true);
});

test("a cards game counts as the player's turn", () => {
	assert.equal(yourTurn({ mode: "cards", game_board: BLACK_TO_MOVE, player_color: "w" }), true);
});

test("a friend game is the player's turn when the FEN's side to move is their colour", () => {
	assert.equal(yourTurn({ game_board: BLACK_TO_MOVE, player_color: "w" }), false);
	assert.equal(yourTurn({ game_board: BLACK_TO_MOVE, player_color: "b" }), true);
});

test("the move number is the FEN's sixth field", () => {
	assert.equal(moveNumber({ game_board: START }), 1);
	assert.equal(moveNumber({ game_board: "8/8/8/8/8/8/8/K6k w - - 0 37" }), 37);
});

test("a line says whose turn, the move, the opening and the deadline", () => {
	const [line] = gameLines([{ game_id: "a/b", opponent_name: "Ada", opening: { eco: "C20", name: "King's Pawn Game" }, move_deadline: 1 }],
		{ "a/b": { game_board: BLACK_TO_MOVE, player_color: "b" } }, helpers);
	assert.deepEqual(line, { gameId: "a/b", href: "/play/a%2Fb", title: "vs Ada", meta: "your turn · move 1 · C20 King's Pawn Game · 2 days left", turn: true });
});

test("a cards game says in progress instead of whose turn", () => {
	const [line] = gameLines([{ game_id: "c", mode: "cards" }], { c: { mode: "cards", game_board: START, player_color: "w" } }, helpers);
	assert.match(line.meta, /^in progress · move 1$/);
});

test("a their-turn line sorts after a your-turn line, order otherwise kept", () => {
	const games = [{ game_id: "1" }, { game_id: "2" }, { game_id: "3" }, { game_id: "4" }];
	const fulls = { 1: { game_board: BLACK_TO_MOVE, player_color: "w" }, 2: { game_board: START, player_color: "w" }, 3: { game_board: START, player_color: "b" }, 4: { ai: true, game_board: START, player_color: "b" } };
	assert.deepEqual(gameLines(games, fulls, helpers).map((line) => line.gameId), ["2", "4", "1", "3"]);
});

test("a game with no full copy shows neither turn nor move", () => {
	const [line] = gameLines([{ game_id: "x", opponent_name: "Bo" }], {}, helpers);
	assert.equal(line.meta, "");
	assert.equal(line.turn, false);
	assert.doesNotMatch(line.meta, /turn/);
});

// A SMALL DOCUMENT STUB: ENOUGH FOR createElement & replaceChildren, AND IT FAILS IF ANY CODE WRITES innerHTML
function fakeDocument() {
	const make = (tag) => {
		const el = { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, className: "", innerText: "" };
		el.setAttribute = (name, value) => { el.attributes[name] = String(value); };
		el.append = (...kids) => { el.children.push(...kids); };
		el.replaceChildren = (...kids) => { el.children = kids; el.swaps = (el.swaps || 0) + 1; };
		Object.defineProperty(el, "innerHTML", { set() { throw new Error("innerHTML written"); } });
		return el;
	};
	return { createElement: make };
}
const drawGameLines = (list, lines, document) => new Function("list", "lines", "document", "t", body("drawGameLines"))(list, lines, document, en.t);
const walk = (el, out = []) => { out.push(el); el.children.forEach((kid) => walk(kid, out)); return out; };

test("each line is drawn per the markup contract, swapped in one step", () => {
	const document = fakeDocument();
	const list = document.createElement("ul");
	list.children = [document.createElement("li")];
	drawGameLines(list, [{ gameId: "g1", href: "/play/g1", title: "vs Ada", meta: "your turn · move 3", turn: true }], document);
	assert.equal(list.swaps, 1);
	assert.equal(list.children.length, 1);
	const li = list.children[0];
	assert.equal(li.tagName, "LI");
	assert.equal(li.className, "box ln");
	assert.equal(li.dataset.line, "game");
	assert.equal(li.dataset.gameId, "g1");
	assert.equal(li.attributes.tabindex, "-1");
	const all = walk(li);
	const head = all.find((el) => el.className === "lnHead");
	assert.equal(head.tagName, "BUTTON");
	assert.equal(head.attributes.type, "button");
	assert.equal(head.attributes["aria-expanded"], undefined); // NO SETTINGS: NOTHING TO EXPAND
	assert.equal(all.find((el) => el.className === "lnTitle").innerText, "vs Ada");
	assert.equal(all.find((el) => el.className === "lnMeta spec").innerText, "your turn · move 3");
	assert.ok(all.find((el) => el.className === "lnNo spec"));
	assert.ok(!all.some((el) => el.className === "lnSet"));
	assert.ok(all.some((el) => el.tagName === "A" && el.className.split(" ").includes("continueGame")), "Resume shows Loading through startGameLinks");
	const act = all.find((el) => el.className === "lnAct");
	assert.equal(act.children.length, 1);
	assert.equal(act.children[0].tagName, "A");
	assert.equal(act.children[0].href, "/play/g1");
	assert.equal(act.children[0].innerText, "Resume");
});

test("a name with markup is drawn as text", () => {
	const document = fakeDocument();
	const list = document.createElement("ul");
	drawGameLines(list, [{ gameId: "g1", href: "/play/g1", title: "vs <img src=x onerror=alert(1)>", meta: "", turn: false }], document);
	assert.equal(walk(list).find((el) => el.className === "lnTitle").innerText, "vs <img src=x onerror=alert(1)>");
});

test("a full game with no board (a failed load) is not the player's turn and has no move number", () => {
	assert.equal(yourTurn({ status: 404, player_color: "w" }), false);
	assert.ok(Number.isNaN(moveNumber({ status: 404 })));
});

test("an opening with no name shows only its code", () => {
	const [line] = gameLines([{ game_id: "g", opponent_name: "Ada", opening: { eco: "C20" } }], {}, helpers);
	assert.equal(line.meta, "C20");
});

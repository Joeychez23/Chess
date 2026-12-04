/*
 *  chatKeys.test.js  --  chess frontend tests
 *	Typing in the chat box (or any text box) never reaches the game: the board's promotion-card keys (input/keys.js), the hand's keys
 *	(input/index.js), remote-only mode's board keys (input/keys.js handleKeyPress), the 3D monitor's keys (three/pointer/index.js), the move box's / key (movebox/index.js) & the move list panel's
 *	keys (movelist/index.js, the chat pane sits inside it) each leave a keydown from a text box alone.
 *	Each handler is read from its file & run with stubs set so it WOULD act on the key (a promotion picker open, a card game, the
 *	monitor zoomed, the menu closed, the rows open): only the text box guard can stop it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const gameplay = path.join(__dirname, "../../src/js/gameplay");
const { typedIn } = loadNav();

/** A top-level function from a gameplay file, built with the given names in its scope */
function load(file, name, scope) {
	const source = fs.readFileSync(path.join(gameplay, file), "utf8");
	const start = source.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
	assert.notEqual(start, -1, `${name} is in ${file}`);
	const text = source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
	return new Function(...Object.keys(scope), `return ${text}`)(...Object.values(scope));
}

/** nav.js's typedIn, the real one (it needs no page) */
function loadNav() {
	const source = fs.readFileSync(path.join(gameplay, "../pages/utils/nav.js"), "utf8");
	const list = source.match(/const NOT_TYPED_IN = (\[[^\]]*\])/)[1];
	const grab = (name) => source.slice(source.search(new RegExp(`^export function ${name}\\(`, "m")), source.indexOf("\n}", source.search(new RegExp(`^export function ${name}\\(`, "m"))) + 2).replace(/^export /, "");
	return new Function(`const NOT_TYPED_IN = ${list}; ${grab("isMoving")} ${grab("typedIn")} return { typedIn };`)();
}

const KEYS = ["e", "4", "ArrowLeft", "ArrowUp", "Enter", " ", "Escape", "m", "w", "/"];
const TARGETS = [{ tagName: "INPUT", type: "text" }, { tagName: "TEXTAREA" }];

/** A keydown from a text box; records what a handler did to it */
function keydown(key, target) {
	const e = { key, target, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, keyCode: 0, prevented: false, stopped: false };
	e.preventDefault = () => { e.prevented = true; };
	e.stopPropagation = () => { e.stopped = true; };
	e.stopImmediatePropagation = () => { e.stopped = true; };
	return e;
}

/** Runs a handler for every key from both kinds of text box & checks nothing happened */
function checkUntouched(makeHandler) {
	for (const target of TARGETS) {
		for (const key of KEYS) {
			const acted = [];
			const handler = makeHandler(acted);
			const e = keydown(key, target);
			handler(e);
			const what = `${key} from ${target.tagName}`;
			assert.equal(e.prevented, false, `preventDefault on ${what}`);
			assert.deepEqual(acted, [], `the game acted on ${what}`);
		}
	}
}

test("the 3D promotion cards' keys leave typing alone", () => {
	checkUntouched((acted) => {
		const game = { currPromotion: true, cards3D: true, menuToggled: false, cardGame: null, cardFocus: 0, refresh: false };
		return load("input/keys.js", "handleCardKey", {
			game, isCameraGesture: () => false, CARD_ORDER: ["q", "r", "b", "n"],
			nextCard: () => { acted.push("nextCard"); return 1; },
			choosePromotion: (piece) => acted.push(`choose ${piece}`),
		});
	});
});

test("a card game's hand keys leave typing alone", () => {
	checkUntouched((acted) => {
		const game = { cardGame: {}, menuToggled: false };
		return load("input/index.js", "handleHandKey", {
			game, isCameraGesture: () => false, monitorState3D: () => "idle",
			require: () => ({ handKey: (key) => { acted.push(`handKey ${key}`); return true; } }),
		});
	});
});

test("the zoomed 3D monitor's keys leave typing alone", () => {
	checkUntouched((acted) => {
		const view = { monitor: { state: "zoomed", key: (key) => { acted.push(`monitor ${key}`); return true; } } };
		return load("three/pointer/index.js", "onKeyDown", { view });
	});
});

test("the move box's open key leaves typing alone", () => {
	checkUntouched((acted) => {
		const game = { menuToggled: false };
		return load("movebox/index.js", "handleOpenKey", { game, typedIn, openMoveBox: () => acted.push("openMoveBox") });
	});
});

test("the move list panel's keys leave the chat box alone", () => {
	checkUntouched((acted) => {
		const rowList = { hidden: false, children: [{}, {}], contains: () => false };
		const toggleBtn = { focus: () => acted.push("toggle focus") };
		const letters = { w: "ArrowUp", a: "ArrowLeft", s: "ArrowDown", d: "ArrowRight" };
		return load("movelist/index.js", "handlePanelKey", {
			rowList, toggleBtn, typedIn, inMenu: false, MOVE_KEYS: ["ArrowUp", "ArrowDown", "Home", "End"],
			arrowKey: (e) => letters[e.key] || e.key, // AS IF NOTHING TYPED: ONLY THE PANEL'S OWN GUARD MAY STOP IT
			itemForKey: () => ({ focus: () => acted.push("row focus") }),
			saveCollapsed: (collapsed) => acted.push(`collapsed ${collapsed}`),
			document: { activeElement: null },
		});
	});
});

test("remote-only mode's board keys leave typing alone", () => {
	checkUntouched((acted) => {
		const game = { menuToggled: false, tiles: [], refresh: false };
		return load("input/keys.js", "handleKeyPress", {
			game, typedIn, handleCardKey: () => false, LETTER_CODES: {}, remoteNavBox: { x: 0, y: 0 },
			clearPremove: () => acted.push("clearPremove"), canPremoveNow: () => false,
		});
	});
});

test("the handlers still act on a key from the page, so the stubs reach them", () => {
	const acted = [];
	const box = load("movebox/index.js", "handleOpenKey", { game: { menuToggled: false }, typedIn, openMoveBox: () => acted.push("open") });
	const e = keydown("/", { tagName: "CANVAS" });
	box(e);
	assert.deepEqual(acted, ["open"]);
	const monitor = load("three/pointer/index.js", "onKeyDown", { view: { monitor: { state: "zoomed", key: () => { acted.push("monitor"); return true; } } } });
	monitor(keydown("Enter", { tagName: "DIV" }));
	assert.deepEqual(acted, ["open", "monitor"]);
	const remote = load("input/keys.js", "handleKeyPress", { game: { menuToggled: false }, typedIn, handleCardKey: () => false, LETTER_CODES: {} });
	const key = keydown("ArrowUp", { tagName: "CANVAS" });
	remote(key);
	assert.equal(key.prevented, true, "remote-only mode takes a key from the page");
});

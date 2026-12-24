/*
 *  tableProps.test.js  --  chess frontend tests
 *	The candle, the deck & the coffee on an ultrawide's spare table (gameplay/layout/tableProps.js, css/tableProps.css): made once, the first
 *	time they show, in the device's theme; hidden without spots; decoration only, & still for a player who asks for less motion
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { readSrc, SRC } = require("../helpers/source.js");
const { withGlobals, memoryStorage } = require("../helpers/browserStubs.js");
const { element } = require("../helpers/element.js");

const FILE = path.join(SRC, "js/gameplay/layout/tableProps.js");
const SPOTS = { square: 170, leftMiddle: 260, rightMiddle: 3180, top: 69, height: 1359 };

/** A stand-in element whose style keeps the custom properties set on it (vars) & how many times one was set (sets) */
const fakeElement = () => Object.assign(element(), { style: { vars: {}, sets: 0, setProperty(name, value) { this.vars[name] = value; this.sets++; } } });

/** run gets placeTableProps on a fresh module, the elements put after the canvas & the pictures asked for */
function withProps(theme, run) {
	const placed = [], pictures = [];
	const Image = function () { pictures.push(this); };
	const state = path.join(SRC, "js/gameplay/state/index.js");
	const kept = require.cache[state];
	require.cache[state] = { id: state, filename: state, loaded: true, exports: { canvas: { after: (el) => placed.push(el) } } };
	try {
		withGlobals({ document: { createElement: fakeElement }, Image, localStorage: memoryStorage(theme ? { chess_theme: theme } : {}) }, () => run(require(FILE).placeTableProps, placed, pictures), { fresh: [FILE] });
	} finally { if (kept) { require.cache[state] = kept; } else { delete require.cache[state]; } }
}
const all = (el) => [el, ...el.children.flatMap(all)];
const images = (el) => all(el).map((part) => part.style.backgroundImage).filter(Boolean).join(" ");

test("nothing is made, & so nothing downloads, until there is room for the props", () => {
	withProps(null, (placeTableProps, placed) => {
		placeTableProps(null);
		placeTableProps(null);
		assert.equal(placed.length, 0);
		placeTableProps(SPOTS);
		assert.equal(placed.length, 1);
	});
});

test("the spots become the layer's sizes, written once while they stay the same", () => {
	withProps(null, (placeTableProps, placed) => {
		placeTableProps(SPOTS);
		const [layer] = placed;
		assert.deepEqual(layer.style.vars, { "--square": "170px", "--left-middle": "260px", "--right-middle": "3180px", "--top": "69px", "--height": "1359px" });
		placeTableProps({ ...SPOTS }); // renderBoard() CALLS EVERY FRAME
		assert.equal(layer.style.sets, 5);
		placeTableProps({ ...SPOTS, square: 160 });
		assert.equal(layer.style.vars["--square"], "160px");
	});
});

test("no spots hides the layer, room again shows the same one", () => {
	withProps(null, (placeTableProps, placed) => {
		placeTableProps(SPOTS);
		placeTableProps(null);
		assert.equal(placed[0].hidden, true);
		placeTableProps(SPOTS);
		assert.equal(placed[0].hidden, false);
		assert.equal(placed.length, 1);
	});
});

test("each prop is its image over its shadow in the theme's folder, the flame & the steam are the same in every theme", () => {
	withProps("club", (placeTableProps, placed) => {
		placeTableProps(SPOTS);
		const used = images(placed[0]);
		for (const name of ["candle", "deck", "cup"]) { assert.match(used, new RegExp(`/images/themes/club/board/props/${name}\\.webp"\\), url\\("[^"]*/images/themes/club/board/props/${name}-shdw\\.webp`)); }
		for (const name of ["flame", "steam"]) { assert.match(used, new RegExp(`/images/board/props/${name}\\.webp`)); }
	});
	withProps(null, (placeTableProps, placed) => {
		placeTableProps(SPOTS);
		assert.doesNotMatch(images(placed[0]), /themes/);
	});
});

test("a prop shows once its picture is in, one that never loads leaves its spot bare: no glow, flame or steam", () => {
	withProps(null, (placeTableProps, placed, pictures) => {
		placeTableProps(SPOTS);
		const shown = () => placed[0].children.filter((prop) => !prop.hidden).map((prop) => prop.className);
		assert.deepEqual(shown(), []);
		pictures.filter(({ src }) => !src.endsWith("/candle.webp")).forEach((picture) => picture.onload());
		assert.deepEqual(shown(), ["tableProp propDeck", "tableProp propCup"]);
		pictures.find(({ src }) => src.endsWith("/candle.webp")).onload();
		assert.equal(shown().length, 3);
	});
});

test("the props are decoration: hidden from screen readers & clicks go through", () => {
	withProps(null, (placeTableProps, placed) => {
		placeTableProps(SPOTS);
		assert.equal(placed[0].attributes["aria-hidden"], "true");
	});
	assert.match(readSrc("css/tableProps.css"), /#tableProps \{[^}]*pointer-events: none;/);
});

test("reduced motion keeps a still flame & drops the steam", () => {
	const css = readSrc("css/tableProps.css");
	const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
	assert.match(reduced, /\.propFlame,\s*\.propGlow \{ animation: none; \}/);
	assert.match(reduced, /\.propSteam \{ display: none; \}/);
	assert.equal([...css.matchAll(/animation: prop/g)].length, 3, "a loop added here needs its still state too");
});

test("every board page loads the props' styles", () => {
	for (const page of ["play", "analysis", "puzzles"]) { assert.match(readSrc(`js/pages/${page}/index.js`), /import "\.\.\/\.\.\/\.\.\/css\/tableProps\.css";/); }
});

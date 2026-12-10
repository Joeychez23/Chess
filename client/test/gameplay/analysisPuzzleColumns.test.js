/*
 *  analysisPuzzleColumns.test.js  --  chess frontend tests
 *	The analysis & puzzle side panel in the board-on-the-left layout (css/boardLeft.css & play.html, read as text): from 500px wide
 *	(#moveList.twoColumns) two columns like a game's, the moves & the step keys on the left, the engine or the puzzle on the right with
 *	the folds under it; one column under 500px, never capped at 420px. The chat & bot-bio grid stays as it was
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CSS = fs.readFileSync(path.join(__dirname, "../../src/css/boardLeft.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const HTML = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/play.html"), "utf8");

/** Every rule as { selector, body }, @media blocks opened one level */
function rules(css) {
	const found = [];
	const walk = (text) => {
		let i = 0;
		while (i < text.length) {
			const open = text.indexOf("{", i);
			if (open === -1) { break; }
			const head = text.slice(i, open).trim();
			let depth = 1;
			let j = open + 1;
			while (depth && j < text.length) { depth += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0; j++; }
			const inner = text.slice(open + 1, j - 1);
			if (head.startsWith("@")) { walk(inner); } else { found.push({ selector: head, body: inner }); }
			i = j;
		}
	};
	walk(css);
	return found;
}

/** A selector list's selectors, split on the commas outside brackets (:has(a, b) is one) */
function selectors(list) {
	const parts = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		if (list[i] === "(") { depth++; } else if (list[i] === ")") { depth--; } else if (list[i] === "," && !depth) { parts.push(list.slice(start, i)); start = i + 1; }
	}
	return [...parts, list.slice(start)].map((part) => part.trim());
}

const RULES = rules(CSS);
const TOOLS = ":has(#analysisPanel:not([hidden]), #puzzlePanel:not([hidden]))";
const CHAT = ":has(#chatTab:not([hidden]), #botAboutTitle:not(:empty))";
const GRID = `body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu)${TOOLS}`;

/** The declarations of every rule with a selector that is exactly this */
const bodyOf = (selector) => RULES.filter((rule) => selectors(rule.selector).includes(selector)).map((rule) => rule.body).join("\n");

/** grid-template-areas as rows of names */
const areas = (body) => [...(body.match(/grid-template-areas:([^;]*);/) || ["", ""])[1].matchAll(/"([^"]*)"/g)].map((row) => row[1].trim().split(/\s+/));

/** The area a part of the panel takes in the analysis & puzzle grid */
const areaOf = (id) => (bodyOf(`${GRID} ${id}`).match(/grid-area:\s*([\w-]+)/) || [])[1];

/** The grid columns an area takes: "left", "right" or "both" */
function sideOf(name, grid) {
	const columns = new Set(grid.filter((row) => row.includes(name)).flatMap((row) => row.map((cell, i) => (cell === name ? i : -1)).filter((i) => i >= 0)));
	return columns.size === 2 ? "both" : columns.has(0) ? "left" : columns.has(1) ? "right" : undefined;
}

test("play.html: the step keys' slot sits directly after the moves, inside the panel", () => {
	assert.match(HTML, /<ol id="moveListRows"[^>]*><\/ol>\s*<div id="panelSteps" data-slot="steps"><\/div>/);
	const panel = HTML.slice(HTML.indexOf('<section id="moveList"'), HTML.indexOf('<div id="playerBottom"'));
	assert.ok(panel.includes('id="panelSteps"'), "#panelSteps is in #moveList");
});

test("two columns with the analysis or puzzle panel: a grid 5 to 6, like a game's", () => {
	const body = bodyOf(GRID);
	assert.match(body, /display:\s*grid/);
	assert.match(body, /grid-template-columns:\s*minmax\(0, 5fr\) minmax\(0, 6fr\)/);
});

test("the head, the top & bottom rows, the prompts & the status span both columns", () => {
	const grid = areas(bodyOf(GRID));
	for (const [id, side] of [["#panelHead", "both"], ["#playerTop", "both"], ["#playerBottom", "both"], ["#panelPrompts", "both"], ["#panelStatus", "both"]]) {
		assert.equal(sideOf(areaOf(id), grid), side, `${id} spans ${side}`);
	}
	const order = grid.map((row) => row[0]);
	assert.ok(order.indexOf(areaOf("#panelHead")) < order.indexOf(areaOf("#moveListRows")), "the head is over the columns");
});

test("the left column: the moves, then the step keys at its foot", () => {
	const grid = areas(bodyOf(GRID));
	assert.equal(sideOf(areaOf("#moveListRows"), grid), "left");
	assert.equal(sideOf(areaOf("#panelSteps"), grid), "left");
	const left = grid.map((row) => row[0]);
	assert.ok(left.lastIndexOf(areaOf("#moveListRows")) < left.indexOf(areaOf("#panelSteps")), "the steps are under the moves");
	assert.equal(left[left.indexOf(areaOf("#panelSteps")) + 1], areaOf("#panelStatus"), "nothing between the steps and the status");
});

test("the right column: the analysis or puzzle panel on top, the explorer then Load FEN or PGN at its foot", () => {
	const grid = areas(bodyOf(GRID));
	assert.equal(areaOf("#analysisPanel"), areaOf("#puzzlePanel"));
	for (const id of ["#analysisPanel", "#explorerBox", "#analysisLoadBox"]) { assert.equal(sideOf(areaOf(id), grid), "right", `${id} is on the right`); }
	const right = grid.map((row) => row[1]);
	assert.ok(right.indexOf(areaOf("#analysisPanel")) < right.indexOf(areaOf("#explorerBox")));
	assert.ok(right.indexOf(areaOf("#explorerBox")) < right.indexOf(areaOf("#analysisLoadBox")));
	assert.equal(right[right.indexOf(areaOf("#analysisLoadBox")) + 1], areaOf("#panelStatus"), "Load sits at the column's foot");
	assert.equal(right.indexOf(areaOf("#analysisLoadBox")), grid.map((row) => row[0]).indexOf(areaOf("#panelSteps")), "the steps & Load share the last row");
});

test("the moves show in two columns with no tabs, as in a game's two columns", () => {
	assert.match(bodyOf(`${GRID} #moveListTabs`), /display:\s*none/);
	assert.match(bodyOf(`${GRID} #moveListRows`), /display:\s*block/);
});

test("the same rule between the columns as the chat's: a hairline on the right column's left", () => {
	const chat = bodyOf(`body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu):has(#chatTab:not([hidden])) #chatPane`).match(/border-left:\s*([^;]+);/)[1];
	for (const id of ["#analysisPanel", "#puzzlePanel", "#explorerBox", "#analysisLoadBox"]) {
		assert.equal((bodyOf(`${GRID} ${id}`).match(/border-left:\s*([^;]+);/) || [])[1], chat, `${id} has the rule`);
	}
});

test("the analysis & puzzle panel is never capped at 420px, in one column or two", () => {
	const lifted = RULES.filter((rule) => /max-width:\s*none/.test(rule.body) && selectors(rule.selector).some((part) => part.endsWith(`#moveList:not(.below):not(.inMenu)${TOOLS}`) && !part.includes("twoColumns")));
	assert.ok(lifted.length > 0);
	assert.match(bodyOf("body.boardLeft #moveList:not(.below):not(.inMenu)"), /max-width:\s*420px/, "a game's one column keeps its 420px");
});

test("an empty step slot takes no room", () => {
	assert.match(bodyOf("body.boardLeft #panelSteps:empty"), /display:\s*none/);
});

test("the docked step bar is in the panel's flow, the column's width, the move centred between the keys", () => {
	const bar = bodyOf("body.boardLeft #panelSteps #replayBar");
	assert.match(bar, /position:\s*static/);
	assert.match(bar, /transform:\s*none/);
	assert.match(bar, /bottom:\s*auto/);
	assert.match(bar, /left:\s*auto/);
	assert.match(bar, /max-width:\s*none/);
	assert.match(bodyOf("body.boardLeft #panelSteps #replayMove"), /flex:\s*1/);
});

test("the docked keys keep style.css's 44px touch size", () => {
	for (const rule of RULES.filter((r) => r.selector.includes("#panelSteps"))) {
		assert.doesNotMatch(rule.body, /(min-)?(height|width):\s*([0-3]?\d|4[0-3])px/, `${rule.selector} shrinks the keys`);
	}
});

test("the chat & bot-bio grid is as it was", () => {
	const body = bodyOf(`body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu)${CHAT}`);
	assert.deepEqual(areas(body).map((row) => row.join(" ")), ["top top", "prompts prompts", "head head", "review review", "rows side", "explorer explorer", "status status", "bottom bottom"]);
	assert.match(body, /grid-template-rows:\s*auto auto auto auto minmax\(0, 1fr\) auto auto auto;/);
	for (const rule of RULES.filter((r) => r.selector.includes(TOOLS))) {
		for (const part of selectors(rule.selector)) { assert.ok(!part.includes(CHAT), `"${part}" changes the chat's grid`); }
	}
});

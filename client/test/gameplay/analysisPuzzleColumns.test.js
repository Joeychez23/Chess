/*
 *  analysisPuzzleColumns.test.js  --  chess frontend tests
 *	The analysis & puzzle side panel in the board-on-the-left layout (css/boardLeft.css & play.html, read as text): from 500px wide
 *	(#moveList.twoColumns) two columns like a game's, the moves & the step keys on the left, the engine or the puzzle on the right with
 *	the folds under it; one column under 500px, never capped at 420px. The chat & bot-bio grid stays as it was
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { stripComments, rules, selectorList } = require("../helpers/cssRules.js");

const CSS = stripComments(readSrc("css/boardLeft.css"));
const STYLE = stripComments(readSrc("css/style.css"));
const { PANEL_MIN, TWO_COLUMNS } = require("../../src/js/gameplay/layout/boardLeft.js");
const HTML = readSrc("js/pages/play/play.html");

const RULES = rules(CSS);
const TOOLS = ":has(#analysisPanel:not([hidden]), #puzzlePanel:not([hidden]))";
const CHAT = ":has(#chatTab:not([hidden]), #botAboutTitle:not(:empty))";
const GRID = `body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu)${TOOLS}`;

/** The declarations of every rule with a selector that is exactly this */
const bodyOf = (selector) => RULES.filter((rule) => selectorList(rule.selector).includes(selector)).map((rule) => rule.body).join("\n");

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
	assert.match(body, /grid-template-rows:\s*auto auto auto 1fr auto auto auto auto auto;/, "the tool's row is 1fr, never under its content (not the chat's minmax(0, 1fr))");
	assert.deepEqual(areas(body).map((row) => row.join(" ")), ["top top", "prompts prompts", "head head", "rows tool", "rows explorer", "rows load", "steps load", "status status", "bottom bottom"]);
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

test("the right column: the analysis or puzzle panel on top, the explorer then FEN and PGN at its foot", () => {
	const grid = areas(bodyOf(GRID));
	assert.equal(areaOf("#analysisPanel"), areaOf("#puzzlePanel"));
	for (const id of ["#analysisPanel", "#explorerBox", "#analysisLoadBox"]) { assert.equal(sideOf(areaOf(id), grid), "right", `${id} is on the right`); }
	const right = grid.map((row) => row[1]);
	assert.ok(right.indexOf(areaOf("#analysisPanel")) < right.indexOf(areaOf("#explorerBox")));
	assert.ok(right.indexOf(areaOf("#explorerBox")) < right.indexOf(areaOf("#analysisLoadBox")));
	assert.equal(right[right.lastIndexOf(areaOf("#analysisLoadBox")) + 1], areaOf("#panelStatus"), "Load sits at the column's foot");
	assert.equal(right.lastIndexOf(areaOf("#analysisLoadBox")), grid.map((row) => row[0]).indexOf(areaOf("#panelSteps")), "the steps & Load end on the same row");
});

test("the analysis or puzzle tool sits at the top of its cell at its height, not spread down the stretched row", () => {
	for (const id of ["#analysisPanel", "#puzzlePanel"]) { assert.match(bodyOf(`${GRID} ${id}`), /align-self:\s*start/, `${id} keeps its wrapped lines together`); }
	assert.match(bodyOf(`${GRID} #panelSteps`), /align-self:\s*end/, "the step keys stay at the foot");
});

test("an open Load fold leaves no blank band over the step keys: the moves run down beside Load, the keys sit at the foot", () => {
	const grid = areas(bodyOf(GRID));
	const left = grid.map((row) => row[0]);
	const right = grid.map((row) => row[1]);
	const steps = left.indexOf(areaOf("#panelSteps"));
	assert.equal(left[steps - 1], areaOf("#moveListRows"), "the moves reach the row over the steps");
	assert.equal(right[steps - 1], areaOf("#analysisLoadBox"), "that row is Load's: it takes the open fold's extra height");
	assert.match(bodyOf(`${GRID} #panelSteps`), /align-self:\s*end/, "the keys sit at the column's foot");
});

const KEYED = `${GRID}:has(#panelSteps > #replayBar:not([hidden]))`;

test("with the step keys shown, the moves run down to the keys' foot: no blank band by an open Load fold, the rule unbroken", () => {
	assert.match(bodyOf(`${KEYED} #moveListRows`), /grid-row-end:\s*steps/);
	assert.match(bodyOf(`${GRID} #panelSteps`), /grid-row-start:\s*rows/, "the keys span the same rows, so they sit over the moves' foot");
});

test("the last moves scroll clear of the stuck keys, and a step stops the move above them", () => {
	assert.match(bodyOf("body.boardLeft #moveList:not([hidden]):not(.inMenu)"), /--steps-h:\s*\d+px/, "one height for the docked keys");
	const rows = bodyOf(`${KEYED} #moveListRows`);
	assert.match(rows, /padding-bottom:\s*calc\(var\(--steps-h\) \+ 12px\)/, "the last row scrolls up over the keys, 12px clear as panel.css's padding");
	assert.match(rows, /scroll-padding-bottom:\s*var\(--steps-h\)/, "the moves' own scroll (scrollIntoView nearest, movelist setCurrentPly)");
	assert.match(bodyOf(KEYED), /scroll-padding-bottom:\s*calc\(var\(--steps-h\) \+ 3px\)/, "the panel's scroll too: the keys stick 10px up");
});

test("/puzzles' moves are as before: with no keys, no stretch and no padding for them", () => {
	assert.doesNotMatch(bodyOf(`${GRID} #moveListRows`), /grid-row-end|padding-bottom|scroll-padding/);
	assert.doesNotMatch(bodyOf(GRID), /scroll-padding/);
});

test("the stuck keys clear the slab's inlaid line: 10px up, opaque only right of the left strip, the column's rule on the right", () => {
	const steps = bodyOf(`${GRID} #panelSteps`);
	assert.match(steps, /position:\s*sticky/);
	assert.match(steps, /bottom:\s*3px/);
	assert.match(steps, /background-image:\s*linear-gradient\(var\(--walnut\), var\(--walnut\)\)/);
	assert.match(steps, /background-position:\s*left 10px top 0/);
	assert.match(steps, /background-size:\s*calc\(100% - 10px\) 100%/);
	assert.match(steps, /background-repeat:\s*no-repeat/);
	assert.doesNotMatch(steps, /background-color/, "no full-width fill over the line");
});

test("the moves show in two columns with no tabs, as in a game's two columns", () => {
	assert.match(bodyOf(`${GRID} #moveListTabs`), /display:\s*none/);
	assert.match(bodyOf(`${GRID} #moveListRows`), /display:\s*block/);
});

test("the same rule between the columns as the chat's, unbroken down the moves' column", () => {
	const chat = bodyOf(`body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu):has(#chatTab:not([hidden])) #chatPane`).match(/border-left:\s*([^;]+);/)[1];
	for (const id of ["#moveListRows", "#panelSteps"]) {
		assert.equal((bodyOf(`${GRID} ${id}`).match(/border-right:\s*([^;]+);/) || [])[1], chat, `${id} carries it`);
	}
	for (const id of ["#analysisPanel", "#puzzlePanel", "#explorerBox", "#analysisLoadBox"]) {
		assert.doesNotMatch(bodyOf(`${GRID} ${id}`), /border-left:/, `${id} has no second rule`);
	}
});

test("the analysis & puzzle panel is never capped at 420px, in one column or two", () => {
	const capped = "body.boardLeft #moveList:not(.below):not(.inMenu)";
	assert.match(bodyOf(capped), /max-width:\s*420px/, "a game's one column keeps its 420px");
	// THE CAP'S OWN SELECTOR PLUS THE :has: ALWAYS MORE SPECIFIC, SO IT WINS WHEREVER IT SITS
	assert.match(bodyOf(`${capped}${TOOLS}`), /max-width:\s*none/);
});

test("the step slot takes no room unless it holds a shown step bar (empty, or the bar docked while hidden)", () => {
	assert.match(bodyOf("body.boardLeft #panelSteps:not(:has(> #replayBar:not([hidden])))"), /display:\s*none/);
	for (const rule of RULES.filter((r) => r.selector.includes("#panelSteps") && !r.selector.includes(":not(:has("))) {
		assert.doesNotMatch(rule.body, /display:/, `${rule.selector} would show the slot`);
	}
});

test("the docked step bar is in the panel's flow, the column's width, the move centred between the keys", () => {
	const bar = bodyOf("body.boardLeft #panelSteps #replayBar");
	assert.match(bar, /position:\s*static/);
	assert.match(bar, /transform:\s*none/);
	assert.match(bar, /bottom:\s*auto/);
	assert.match(bar, /left:\s*auto/);
	assert.match(bar, /max-width:\s*none/);
	assert.match(bar, /height:\s*auto/, "not style.css's 56px strip: the label's line & the keys' row");
});

test("the docked bar: the move on its own centred line over the keys, the four keys sharing the row under it", () => {
	assert.match(bodyOf("body.boardLeft #panelSteps #replayBar"), /flex-wrap:\s*wrap/);
	const move = bodyOf("body.boardLeft #panelSteps #replayMove");
	assert.match(move, /order:\s*-1/, "the label first");
	assert.match(move, /flex:\s*1 0 100%/, "a line of its own");
	assert.match(move, /min-width:\s*0/, "not style.css's 104px");
	assert.match(move, /overflow:\s*hidden/);
	assert.match(move, /text-overflow:\s*ellipsis/);
	assert.match(STYLE.match(/#replayMove\s*{([^}]*)}/)[1], /white-space:\s*nowrap/, "one line");
	assert.match(STYLE.match(/#replayMove\s*{([^}]*)}/)[1], /text-align:\s*center/, "centred");
	assert.match(bodyOf("body.boardLeft #panelSteps #replayBar button"), /flex:\s*1;/, "the keys share the row");
});

test("the docked keys fit the narrowest column: two columns at 500px (5 of 11) and one column at the panel's minimum", () => {
	const px = (body, prop) => Number((body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`)) || [])[1]);
	const key = px(STYLE.match(/#replayBar button\s*{([^}]*)}/)[1], "min-width");
	const gap = px(bodyOf("body.boardLeft #panelSteps #replayBar"), "gap") || px(STYLE.match(/#replayBar\s*{([^}]*)}/)[1], "gap");
	const side = Number(bodyOf("body.boardLeft #panelSteps").match(/padding:\s*\d+px (\d+)px/)[1]);
	assert.equal(key, 44);
	const needs = 4 * key + 3 * gap + 2 * side;
	const scrollbar = 15; // A CLASSIC (NON-OVERLAY) SCROLLBAR TAKES THIS FROM THE PANEL'S WIDTH
	const narrowest = Math.min((TWO_COLUMNS - scrollbar) * 5 / 11, PANEL_MIN - scrollbar);
	assert.ok(needs <= narrowest, `the keys need ${needs}px, the narrowest column is ${narrowest.toFixed(1)}px`);
});

test("the docked keys keep style.css's 44px touch size", () => {
	for (const rule of RULES.filter((r) => r.selector.includes("#panelSteps"))) {
		assert.doesNotMatch(rule.body, /(min-)?(height|width):\s*([0-3]?\d|4[0-3])px/, `${rule.selector} shrinks the keys`);
	}
});

test("the chat & bot-bio grid keeps its own areas, and room for two lines of the bio", () => {
	const body = bodyOf(`body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu)${CHAT}`);
	assert.deepEqual(areas(body).map((row) => row.join(" ")), ["top top", "prompts prompts", "head head", "review review", "rows side", "explorer explorer", "status status", "bottom bottom"]);
	assert.match(body, /grid-template-rows:\s*max-content auto auto auto minmax\(84px, 1fr\) auto auto max-content;/, "a short window keeps the bio's name and two lines in view: 14px padding, 16px name, 10px gap, 2 x 21px");
	for (const rule of RULES.filter((r) => r.selector.includes(TOOLS))) {
		for (const part of selectorList(rule.selector)) { assert.ok(!part.includes(CHAT), `"${part}" changes the chat's grid`); }
	}
});

/* ---------------------------------------------------------------- */
// One column (the panel under 500px wide), and the moves' column title
/* ---------------------------------------------------------------- */

const ONE = "body.boardLeft:not(.boardSheet) #moveList:not(.twoColumns):not(.below):not(.inMenu):not(.peek):has(#replayAnalyze:not([hidden]), #analysisPanel:not([hidden]))";

test("/analysis in one column: the step keys stick to the panel's foot, so a short window (1366x768) still shows them", () => {
	const steps = bodyOf(`${ONE} #panelSteps`);
	assert.match(steps, /position:\s*sticky/);
	assert.match(steps, /bottom:\s*3px/);
	assert.match(steps, /background-image:\s*linear-gradient\(var\(--walnut\), var\(--walnut\)\)/, "opaque: the moves pass under them");
	assert.doesNotMatch(steps, /order:/, "they stay under the moves; only a replay moves them after the explorer");
});

test("/analysis in one column: a step stops the move above the stuck keys", () => {
	assert.match(bodyOf(`${ONE}:has(#panelSteps > #replayBar:not([hidden]))`), /scroll-padding-bottom:\s*calc\(var\(--steps-h\) \+ 3px\)/);
});

test("the moves' column title sticks over the list's 4px top padding, so no scrolled row shows above it", () => {
	const title = bodyOf("body.boardLeft #moveListRows[data-title]::before");
	assert.match(title, /position:\s*sticky/);
	assert.match(title, /top:\s*-4px/);
	assert.match(stripComments(readSrc("css/panelBase.css")), /\n#moveListRows\s*\{[^}]*padding:\s*4px /, "the 4px top padding it covers (panelBase.css)");
});

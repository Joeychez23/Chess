/*
 *  replaySheetMarkup.test.js  --  chess frontend tests
 *	A replay's panel (play.html & the CSS, read as text): the way to the Analysis board is a two-line link row straight after the
 *	review, not a sixth key in the step bar; the graph's heights; the replay's two columns from 500px; the open sheet shows the review
 *	first; and the link's Spanish
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { rulesNested: rules, stripComments: noComments } = require("../helpers/cssRules.js"); // rulesNested: EVERY @ BLOCK OPENED, SELECTORS' WHITESPACE SQUASHED

const read = readSrc;
const play = read("js/pages/play/play.html");
const game = require("../../src/js/i18n/es/game.json");
const STYLE = noComments(read("css/style.css"));
const LEFT = noComments(read("css/boardLeft.css"));
const PEEK = noComments(read("css/peekSheet.css"));
const REPLAY = "body.boardLeft #moveList.twoColumns:not([hidden]):not(.inMenu):has(#replayAnalyze:not([hidden]))";

/** The body of the rule whose selector list holds this selector (outside any @media unless one is named) */
function bodyOf(css, selector, media = "") {
	const rule = rules(css).find((r) => r.media === media && (r.selector.trim() === selector || r.selector.split(/,\s*(?![^(]*\))/).map((s) => s.trim()).includes(selector))); // WHOLE FIRST: THE SPLIT CUTS A COMMA INSIDE A NESTED :has(a, b)
	assert.ok(rule, `a rule for ${selector}${media ? ` in ${media}` : ""}`);
	return rule.body;
}

test("the link to the Analysis board sits straight after the review, inside the panel, with its title and its note", () => {
	const panel = play.match(/<section id="moveList"[\s\S]*\n\t<\/section>/)[0];
	const link = '<a id="replayAnalyze" hidden><span id="replayAnalyzeTitle">Try other moves from here</span> <span id="replayAnalyzeNote">Opens this position on the Analysis board</span></a>';
	const afterReview = panel.slice(panel.indexOf('<section id="reviewBox"'));
	assert.ok(afterReview.slice(afterReview.indexOf("</section>") + "</section>".length).trimStart().startsWith(link), "the pinned markup, right after </section> of #reviewBox");
	assert.equal(play.split('id="replayAnalyze"').length, 2, "one link");
});

test("the step bar is four keys and the move, nothing else", () => {
	const bar = play.match(/<div id="replayBar"[\s\S]*?<\/div>/)[0];
	assert.doesNotMatch(bar, /replayAnalyze/);
	assert.deepEqual([...bar.matchAll(/<button id="(\w+)"/g)].map((m) => m[1]), ["replayFirst", "replayBack", "replayForward", "replayLast"]);
	assert.match(bar, /<p id="replayMove"/);
});

test("the link's two lines have Spanish, and the old Analyze word is gone", () => {
	assert.equal(game["Try other moves from here"], "Probar otras jugadas desde aquí");
	assert.equal(game["Opens this position on the Analysis board"], "Abre esta posición en el tablero de análisis");
	assert.ok(!Object.hasOwn(game, "Analyze"), "nothing else says Analyze");
});

test("the link is a row: two lines, a hairline under it, a drawn gold arrow, 60px tall, and hidden while [hidden]", () => {
	const row = bodyOf(STYLE, "#replayAnalyze");
	assert.match(row, /display:\s*flex/);
	assert.match(row, /min-height:\s*60px/);
	assert.match(row, /border-bottom:\s*1px solid var\(--line\)/);
	assert.match(row, /text-decoration:\s*none/);
	assert.doesNotMatch(row, /font-weight|box-shadow/, "not a key any more");
	assert.match(bodyOf(STYLE, "#reviewBox[hidden] + #replayAnalyze"), /border-top:\s*1px solid var\(--line\)/, "its own line above when the review isn't there to draw it");
	assert.match(bodyOf(STYLE, "#replayAnalyzeTitle"), /font-size:\s*16px/);
	const note = bodyOf(STYLE, "#replayAnalyzeNote");
	assert.match(note, /font-size:\s*13px/);
	assert.match(note, /color:\s*var\(--muted\)/);
	const arrow = bodyOf(STYLE, "#replayAnalyze::after");
	assert.match(arrow, /background-color:\s*var\(--gold\)/);
	assert.match(arrow, /mask:\s*url\("data:image\/svg\+xml/, "drawn, not a glyph");
	assert.match(bodyOf(STYLE, "#replayAnalyze[hidden]"), /display:\s*none/);
	assert.match(bodyOf(STYLE, "#replayAnalyze:focus-visible"), /outline:\s*2px solid var\(--gold\)/);
	assert.doesNotMatch(STYLE, /#replayAnalyze:active/, "it doesn't sink like a key");
});

test("the graph: 96px in the sheet and the two-column side panel, 56px in a narrow panel beside the board and on a phone", () => {
	assert.match(bodyOf(STYLE, "#moveList.peek #reviewGraph"), /height:\s*96px/);
	assert.match(bodyOf(STYLE, "body.boardLeft #moveList.twoColumns:not(.inMenu) #reviewGraph"), /height:\s*96px/);
	assert.match(bodyOf(STYLE, "body.boardLeft #moveList:not(.twoColumns):not(.inMenu):not(.below):not(.peek) #reviewGraph"), /height:\s*56px/);
	assert.match(bodyOf(STYLE, "#reviewGraph", "@media (max-width: 700px)"), /height:\s*56px/);
	assert.match(bodyOf(STYLE, "#moveList.below #reviewGraph", "@media (min-width: 701px)"), /height:\s*96px/, "the tablet's panel under the board");
});

test("a replay from 500px: the moves and the keys left; the review, the link, the explorer and the bot right", () => {
	const grid = bodyOf(LEFT, REPLAY);
	assert.match(grid, /display:\s*grid/);
	const areas = [...grid.match(/grid-template-areas:([^;]*);/)[1].matchAll(/"([^"]*)"/g)].map((m) => m[1].trim().split(/\s+/));
	const left = areas.map((row) => row[0]);
	const right = areas.map((row) => row[1]);
	for (const name of ["top", "prompts", "head", "status", "bottom"]) { assert.ok(areas.some((row) => row[0] === name && row[1] === name), `${name} spans both columns`); }
	for (const name of ["tabs", "rows", "steps"]) { assert.ok(left.includes(name) && !right.includes(name), `${name} on the left`); }
	for (const name of ["review", "link", "explorer", "bot"]) { assert.ok(right.includes(name) && !left.includes(name), `${name} on the right`); }
	assert.ok(left.lastIndexOf("steps") > left.lastIndexOf("rows"), "the keys at the moves' foot");
	assert.ok(right.indexOf("review") < right.indexOf("link") && right.indexOf("link") < right.indexOf("explorer"), "review, link, explorer");
	assert.match(bodyOf(LEFT, `${REPLAY} #reviewBox`), /grid-area:\s*review/);
	assert.match(bodyOf(LEFT, `${REPLAY} #replayAnalyze`), /grid-area:\s*link/);
	assert.match(bodyOf(LEFT, `${REPLAY} #explorerBox`), /grid-area:\s*explorer/);
	assert.match(bodyOf(LEFT, `${REPLAY} #panelSteps`), /grid-area:\s*steps/);
	assert.match(bodyOf(LEFT, `${REPLAY} #moveListRows`), /grid-area:\s*rows/);
	assert.match(bodyOf(LEFT, `${REPLAY} #botAbout:has(#botAboutTitle:not(:empty))`), /grid-area:\s*bot/);
	assert.ok(LEFT.indexOf(`${REPLAY} {`) > LEFT.lastIndexOf("#botAboutTitle:not(:empty)) #playerBottom"), "after a game's grid, which an AI game's replay matches too: equal weight, so it wins");
	assert.doesNotMatch(read("css/boardLeft.css"), /#panelSteps #replayAnalyze/, "the link is no longer in the bar");
});

test("the phone's open sheet shows the review and the link first, before a game's tabs; the sheet beside the board keeps the top player's row first", () => {
	const order = bodyOf(PEEK, "body:not(.boardLeft) #moveList.peek > #reviewBox");
	assert.match(order, /order:\s*-1/);
	assert.equal(bodyOf(PEEK, "body:not(.boardLeft) #moveList.peek > #replayAnalyze"), order, "the same rule");
	assert.doesNotMatch(PEEK, /(^|[},]\s*)#moveList\.peek > #reviewBox/, "never unscoped: in the 480-799 sheet it would go above #playerTop");
});

test("a replay's link title: 16px, as the mockup, and sentence case", () => {
	assert.match(bodyOf(STYLE, "#replayAnalyzeTitle"), /font-size:\s*16px/);
	assert.match(play, /<span id="replayAnalyzeTitle">Try other moves from here<\/span>/);
	assert.ok(!Object.hasOwn(game, "Try Other Moves from Here"), "no Title Case key left");
});

test("a replay beside the board takes the layout's width, one column or two, not a game's 420px", () => {
	assert.match(bodyOf(LEFT, "body.boardLeft #moveList:not(.below):not(.inMenu):has(#replayAnalyze:not([hidden]))"), /max-width:\s*none/);
});

test("an AI game's replay in two columns: the moves start level with the review, so no blank band and one unbroken rule", () => {
	const grid = bodyOf(LEFT, REPLAY);
	const areas = [...grid.match(/grid-template-areas:([^;]*);/)[1].matchAll(/"([^"]*)"/g)].map((m) => m[1].trim().split(/\s+/));
	const firstRow = (name) => areas.findIndex((row) => row.includes(name));
	assert.equal(firstRow("tabs"), firstRow("review"), "the tabs' row is the review's first");
	const ai = bodyOf(LEFT, `${REPLAY}:has(#botAboutTitle:not(:empty)) #moveListRows`);
	assert.match(ai, /grid-row-start:\s*tabs/, "the tabs are hidden on an AI game (a game's grid): the moves take their row");
});

test("a replay in two columns keeps its moves shown when the Moves tab is collapsed, and the tab shows no collapse arrow", () => {
	assert.match(bodyOf(LEFT, `${REPLAY} #moveListRows`), /display:\s*block/);
	assert.match(bodyOf(LEFT, `${REPLAY} #moveListToggle::after`), /display:\s*none/);
});

test("the open sheet from 600px: the graph left, the table right, as under the board", () => {
	const media = "@media (min-width: 600px)";
	assert.match(bodyOf(STYLE, "#moveList.peek #reviewPanel:not([hidden])", media), /display:\s*grid/);
	assert.match(bodyOf(STYLE, "#moveList.peek #reviewTitle", media), /grid-column:\s*1 \/ -1/);
	assert.match(bodyOf(STYLE, "#moveList.peek #reviewPanel table", media), /grid-column:\s*2/);
});

const ONE = "body.boardLeft:not(.boardSheet) #moveList:not(.twoColumns):not(.below):not(.inMenu):not(.peek):has(#replayAnalyze:not([hidden]))";
const ONE_STUCK = "body.boardLeft:not(.boardSheet) #moveList:not(.twoColumns):not(.below):not(.inMenu):not(.peek):has(#replayAnalyze:not([hidden]), #analysisPanel:not([hidden])) #panelSteps"; // A REPLAY'S & /analysis' KEYS STICK ALIKE

test("a replay's opening name sits under the top player's row in every layout, not after the explorer", () => {
	assert.match(bodyOf(LEFT, "body.boardLeft #moveList:has(#replayAnalyze:not([hidden])) #panelHead"), /order:\s*0/);
	const game = LEFT.indexOf("body.boardLeft #moveList:not(:has(#panelTitle:not([hidden]))) #panelHead");
	assert.ok(LEFT.indexOf("body.boardLeft #moveList:has(#replayAnalyze:not([hidden])) #panelHead") > game, "after a game's order: 1, same weight, so it wins");
});

test("a replay in one column beside the board: the step keys held at the panel's foot, the explorer above them, status and bottom row below", () => {
	const steps = bodyOf(LEFT, ONE_STUCK);
	assert.match(steps, /position:\s*sticky/);
	assert.match(steps, /bottom:\s*3px/, "10px up with panel.css's 7px border: where they end scrolled to the end, over its spacer");
	assert.match(steps, /background-image:\s*linear-gradient\(var\(--walnut\), var\(--walnut\)\)/, "opaque: what scrolls passes under them");
	assert.match(bodyOf(LEFT, `${ONE} #panelSteps`), /order:\s*1/, "after the explorer (order 0, later in the markup)");
	assert.match(bodyOf(LEFT, `${ONE} #panelStatus`), /order:\s*1/, "the status after the keys (later in the markup), before the bottom row (order 2)");
	assert.ok(rules(LEFT).some((r) => r.selector === "body.boardLeft #playerBottom" && /order:\s*2/.test(r.body)), "the bottom row last");
});

const KEYED = `${REPLAY}:has(#panelSteps > #replayBar:not([hidden]))`;

test("a replay in two columns: the moves run down to the keys' foot, so the keys sit over the moves' own end", () => {
	assert.match(bodyOf(LEFT, `${KEYED} #moveListRows`), /grid-row-end:\s*steps/);
	assert.match(bodyOf(LEFT, `${REPLAY} #panelSteps`), /grid-row-start:\s*rows/);
});

test("a replay in two columns: the last moves scroll clear of the stuck keys, and a step stops the move above them", () => {
	const rows = bodyOf(LEFT, `${KEYED} #moveListRows`);
	assert.match(rows, /padding-bottom:\s*calc\(var\(--steps-h\) \+ 12px\)/);
	assert.match(rows, /scroll-padding-bottom:\s*var\(--steps-h\)/);
	assert.match(bodyOf(LEFT, KEYED), /scroll-padding-bottom:\s*calc\(var\(--steps-h\) \+ 3px\)/);
});

test("a replay in two columns: the bot's bio keeps its full height, the panel scrolls, not the bio", () => {
	const grid = bodyOf(LEFT, REPLAY);
	const rows = [...grid.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
	const tracks = grid.match(/grid-template-rows:\s*([^;]+);/)[1].split(" ");
	assert.equal(tracks.length, rows.length, "a track for each row");
	assert.equal(tracks[rows.indexOf("rows bot")], "max-content", "it scrolls (a game's rule), so auto or 1fr would let a short panel squeeze it to its padding");
	assert.equal(rows.filter((row) => row.endsWith(" bot")).length, 1, "its own row, not the 1fr one too");
	assert.equal(tracks[rows.indexOf("rows .")], "1fr", "the moves take what is left");
});

test("a replay in two columns: the stuck keys clear the slab's inlaid line, as in one column, the column's rule on the right", () => {
	const steps = bodyOf(LEFT, `${REPLAY} #panelSteps`);
	assert.match(steps, /position:\s*sticky/);
	assert.match(steps, /bottom:\s*3px/);
	assert.match(steps, /background-image:\s*linear-gradient\(var\(--walnut\), var\(--walnut\)\)/);
	assert.match(steps, /background-position:\s*left 10px top 0/);
	assert.match(steps, /background-size:\s*calc\(100% - 10px\) 100%/);
	assert.doesNotMatch(steps, /background-color/);
});

/*
 *  panels.js  --  chess frontend
 *	Monitor Panels
 *	The page panels of /puzzles, /analysis & a replay's explorer as the 3D room's monitor reads & presses them. The 2D panels stay the one source of truth
 *	(they leave the page with #moveList while the monitor is up, gameplay/monitor/index.js): this reads their text, hidden, disabled &
 *	chosen options into the monitor's data, & a monitor press clicks or changes the real control, so the puzzle & analysis rules run
 *	as they are. Every text is drawnText's (data.js), nothing timed is read: the data only changes when a panel does.
 *	The panels: #puzzlePanel (gameplay/puzzle/index.js, card.js), #analysisPanel (freeboard/index.js, enginePanel.js), #explorerBox
 *	(explorer/index.js) & #replayBar (replay/index.js), all in pages/play/play.html. Tests: client/test/monitor/monitorPanels.test.js
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js");
const { drawnText } = require("./data.js");

const ROOTS = ["puzzlePanel", "analysisPanel", "explorerBox", "replayBar"]; // THE PANELS WATCHED; A CONTROL'S hidden IS COUNTED UP TO ITS PANEL
// THE PUZZLE PANEL'S BUTTONS & LINKS, IN THE MONITOR'S ORDER
const PUZZLE_BUTTONS = ["puzzleShow", "puzzleRetry", "puzzleNext", "gauntletForfeit", "puzzleSource", "gauntletResume", "gauntletSignIn",
	"modeGauntlet", "modeUnlimited", "puzzleStart", "gauntletSave", "gauntletFeature", "gauntletNew"];
const PUZZLE_FIELDS = ["puzzleRange", "puzzleLength", "puzzleTheme"];
const BOX_STATES = ["solved", "missed", "forfeited"]; // A GAUNTLET BOX'S CLASS (card.js drawBoxes)
const CLICKS = new Set([...PUZZLE_BUTTONS, "replayFirst", "replayBack", "replayForward", "replayLast", "engineToggle", "engineSmaller", "analysisBotMove", "explorerLichess", "explorerMasters"]);
const CYCLES = new Set([...PUZZLE_FIELDS, "analysisBotSelect", "analysisSideSelect"]); // SELECTS: A MONITOR PRESS PICKS THE NEXT OPTION
const DEPTH = { engineDeeper: 1, engineShallower: -1 };
const WATCHED = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "aria-pressed", "aria-selected", "open", "data-sealed"] };

const el = (id) => document.getElementById(id);
const text = (node) => drawnText(node?.textContent);

/* ---------------------------------------------------------------- */
// Reading
/* ---------------------------------------------------------------- */
// Shown: neither it nor anything up to its panel is hidden
function shown(node) {
	for (let at = node; at; at = at.parentElement) {
		if (at.hidden) { return false; }
		if (ROOTS.includes(at.id)) { return true; }
	}
	return true;
}

// A node's text without its last child's (the "Accuracy" under 87%, a count's screen-reader word, the card's date)
function textBefore(node, selector) {
	const all = node?.textContent || "";
	const tail = node?.querySelector(selector)?.textContent || "";
	return drawnText(all.endsWith(tail) ? all.slice(0, all.length - tail.length) : all);
}

// A gauntlet's boxes from its <ol>: each one's result class & the one being played
function boxesOf(list) {
	return Array.from(list?.children || [], (li) => ({ state: BOX_STATES.find((state) => li.classList.contains(state)) || null, current: li.getAttribute("aria-current") === "step" }));
}

const selectedText = (select) => text(select.options[select.selectedIndex]);

// The finished gauntlet's card (card.js drawCard), while it shows
function cardOf() {
	if (!shown(el("gauntletCard"))) { return null; }
	const result = el("gauntletResult");
	const keep = el("gauntletKeep");
	return {
		name: text(result.querySelector(".name")),
		boxes: boxesOf(result.querySelector("ol")),
		accuracy: textBefore(result.querySelector(".acc"), "small"),
		length: textBefore(result.querySelector(".length"), "time"),
		date: text(result.querySelector("time")),
		keep: shown(keep) ? text(keep) : "",
	};
}

// The puzzle panel, null until the puzzle page shows it
function puzzleData() {
	if (el("puzzlePanel").hidden) { return null; }
	const card = cardOf();
	return {
		mode: card ? "card" : shown(el("gauntletHead")) ? "gauntlet" : "unlimited",
		status: text(el("puzzleStatus")),
		info: text(el("puzzleInfo")),
		count: text(el("gauntletCount")),
		line: text(el("gauntletLine")),
		note: text(el("gauntletNote")),
		showNote: shown(el("gauntletShowNote")),
		boxes: shown(el("gauntletBoxes")) ? boxesOf(el("gauntletBoxes")) : [],
		tab: el("modeGauntlet").getAttribute("aria-selected") === "true" ? "gauntlet" : "unlimited",
		buttons: PUZZLE_BUTTONS.map((id) => ({ id, label: text(el(id)), shown: shown(el(id)), enabled: !el(id).disabled })),
		fields: PUZZLE_FIELDS.map((id) => ({ id, label: text(el(id).parentElement.querySelector("span")), shown: shown(el(id)), text: selectedText(el(id)) })),
		card,
	};
}

// The bot's fields, null while the bots haven't loaded
function botOf() {
	if (el("analysisBot").hidden) { return null; }
	const act = el("analysisBotMove");
	return {
		level: selectedText(el("analysisBotSelect")),
		side: shown(el("analysisSideField")) ? selectedText(el("analysisSideSelect")) : null,
		note: text(el("analysisBotNote")),
		act: shown(act) ? text(act) : null,
	};
}

const percent = (row, side) => parseInt(row.querySelector(`.${side}`)?.style.width, 10) || 0;
const shownLines = () => Array.from(el("engineLines").querySelectorAll(".engineLine")).filter((line) => !line.hidden);

let heldEngine = null; // THE LAST ENGINE READ THAT HAD LINES

/**
 * @description The engine's part. A new search (a step, a depth change) blanks the panel for a moment before its first line: the 2D panel keeps
 * its lines' room meanwhile (enginePanel.js holdRoom), so the monitor keeps the last lines until the new ones come, instead of the window jumping
 */
function engineData() {
	const toggle = el("engineToggle"), slider = el("engineLimit");
	const engine = {
		score: text(el("engineScore")),
		depth: text(el("engineDepth")),
		toggle: toggle.hidden ? null : text(toggle),
		smaller: shown(el("engineSmaller")) ? text(el("engineSmaller")) : null,
		limit: Number(slider.value),
		min: Number(slider.min),
		max: Number(slider.max),
		lines: shownLines().map((line) => ({ score: text(line.querySelector(".lineScore")), moves: text(line.querySelector(".lineMoves")) })),
		sealed: drawnText(el("engineLines").getAttribute("data-sealed")) || null,
	};
	const starting = el("engineLines").classList.contains("thinking") && !engine.score && !engine.lines.length && !engine.sealed;
	if (starting && heldEngine) { return { ...heldEngine, toggle: engine.toggle, limit: engine.limit, min: engine.min, max: engine.max }; } // A PRESS ON A HELD LINE FINDS NO SHOWN LINE: NOTHING PLAYS
	heldEngine = engine.lines.length ? engine : null;
	return engine;
}

// The step bar: the move shown & which of its keys work
function stepData() {
	const enabled = (id) => shown(el(id)) && !el(id).disabled;
	return { label: text(el("replayMove")), first: enabled("replayFirst"), back: enabled("replayBack"), forward: enabled("replayForward"), last: enabled("replayLast") };
}

// The explorer. A row's play: its move is a button (on a replay only the game's own next move is one)
function explorerData() {
	return {
		open: Boolean(el("explorerBox").open),
		db: el("explorerMasters").getAttribute("aria-pressed") === "true" ? "masters" : "lichess",
		opening: shown(el("explorerOpening")) ? text(el("explorerOpening")) : "",
		status: text(el("explorerStatus")),
		rows: Array.from(el("explorerRows").children, function (row) {
			const move = row.querySelector(".explorerMove");
			return {
				san: textBefore(move, ".srOnly"),
				games: textBefore(row.querySelector(".explorerGames"), ".srOnly"),
				white: percent(row, "white"), draws: percent(row, "draws"), black: percent(row, "black"),
				play: move?.tagName === "BUTTON",
			};
		}),
	};
}

// The analysis panel, the step bar & the explorer, null until the analysis page shows the panel
function analysisData() {
	if (el("analysisPanel").hidden) { return null; }
	return { step: stepData(), engine: engineData(), bot: botOf(), explorer: explorerData() };
}

// A replay's step bar & explorer, null on a game page that shows no explorer (a game being played or watched, a Chess Cards replay)
function replayData() {
	if (el("explorerBox").hidden) { return null; }
	return { step: stepData(), explorer: explorerData() };
}

/**
 * @description The page panels as the monitor's data (merged into monitorData). A missing page is a game's
 * @return {[object]} { page: "game" | "puzzle" | "analysis", puzzle: null | {...}, analysis: null | {...}, replay: null | { step, explorer } }
 * (the shapes: docs specs, boards in the 3D room & explorer on 3D replays). A replay stays a "game" page
 */
function panelData() {
	const page = game.puzzle ? "puzzle" : game.freeBoard ? "analysis" : "game"; // /puzzles IS A FREE BOARD TOO
	return { page, puzzle: page === "puzzle" ? puzzleData() : null, analysis: page === "analysis" ? analysisData() : null, replay: page === "game" ? replayData() : null };
}

/* ---------------------------------------------------------------- */
// Pressing
/* ---------------------------------------------------------------- */

// The next option, the last wrapping to the first, heard as the player's own pick
function cycle(select) {
	if (!select.options.length) { return; }
	select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
	select.dispatchEvent(new Event("change", { bubbles: true }));
}

// The depth slider one step, inside its bounds, heard as a drag & its release (enginePanel.js repaints on input, asks again on change)
function deepen(slider, by) {
	const next = Number(slider.value) + by;
	if (next < Number(slider.min) || next > Number(slider.max)) { return; }
	slider.value = String(next);
	["input", "change"].forEach((type) => slider.dispatchEvent(new Event(type, { bubbles: true })));
}

const click = (node) => node.click();
const nth = (list, i) => (Number.isInteger(i) ? list[i] : null); // A LINE OR ROW BY ITS INDEX: "toString" IS NO INDEX

// The explorer opened or closed, heard as the player's own toggle
function flip(box) {
	box.open = !box.open; // THE EXPLORER ONLY ASKS WHILE IT IS OPEN, AS ON 2D
	box.dispatchEvent(new Event("toggle"));
}

// The control an id presses & what the press does to it; no control for an unknown id
function controlOf(id, value) {
	if (id === "engineLine") { return [nth(shownLines(), value), click]; }
	if (id === "explorerRow") { return [nth(el("explorerRows").children, value)?.querySelector(".explorerMove"), click]; }
	if (Object.hasOwn(DEPTH, id)) { return [el("engineLimit"), (slider) => deepen(slider, DEPTH[id])]; } // NOT `in`: "toString" WOULD MATCH
	if (id === "explorerOpen") { return [el("explorerBox"), flip]; }
	if (CYCLES.has(id)) { return [el(id), cycle]; }
	return [CLICKS.has(id) ? el(id) : null, click];
}

/**
 * @description A monitor press on a page panel: clicks or changes the real control, so its own listener runs; a select steps to its
 * next option. Unknown ids & hidden or disabled controls do nothing (the monitor's copy can be a frame old)
 * @param  {[string]} id [a puzzle button's id, puzzleRange/Length/Theme, replayFirst/Back/Forward/Last, engineToggle, engineSmaller, engineDeeper,
 * engineShallower, engineLine, analysisBotSelect, analysisSideSelect, analysisBotMove, explorerOpen, explorerLichess, explorerMasters, explorerRow]
 * @param  {[number]} value [the line's or row's index for engineLine & explorerRow; unused for the rest]
 */
function panelPress(id, value) {
	const [target, act] = controlOf(id, value);
	if (target && shown(target) && !target.disabled) { act(target); }
}

/**
 * @description Tells onChange whenever a page panel changes: its text, a part shown or hidden, a button turned off, a database or tab
 * picked, the explorer opened, a select or the depth changed
 * @param  {[function]} onChange []
 */
function watchPanels(onChange) {
	const observer = new MutationObserver(function () { onChange(); });
	ROOTS.map(el).forEach(function (root) {
		observer.observe(root, WATCHED);
		["change", "input", "toggle"].forEach((type) => root.addEventListener(type, function () { onChange(); }));
	});
}

module.exports = { panelData, panelPress, watchPanels };

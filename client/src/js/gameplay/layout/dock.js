/*
 *  dock.js  --  chess frontend
 *	The Dock
 *	Board on the left (body.boardLeft, css/boardLeft.css): the clocks, the draw & takeback prompts & the status lines that sit around
 *	the board move into the side panel's slots (play.html #playerTop, #panelPrompts, #panelStatus, #playerBottom), & go back to their
 *	old place when the layout ends. placeClocks (gameplay/clock/index.js) calls syncDock() every frame. In two columns it also titles the
 *	moves & the chat from their tabs' words (css/boardLeft.css draws them). On /analysis & a replay (body.stepsInPanel) the step bar (#replayBar) docks
 *	into the panel's #panelSteps in the side panel layout only. The DOM is read at call time, so the tests load it in Node with stand-ins
 *
 */

const DOCK_STYLE = ["left", "right", "top", "bottom"]; // placeClocks' INLINE PLACE, CLEARED ON THE WAY BACK
const PAGE_DOCK = [ // SLOT, THEN THE IDS THAT GO IN IT, IN ORDER
	["#playerTop [data-slot=clock]", ["clockTop"]],
	["#playerBottom [data-slot=clock]", ["clockBottom"]],
	["#panelPrompts", ["drawPrompt", "takebackPrompt"]],
	["#panelStatus", ["gameStatus", "moveDeadline", "watcherDisplay"]],
];

const SHEET_DOCK = [["#panelPeekClocks", ["clockTop", "clockBottom"]]]; // THE SHEET LAYOUT (body.boardSheet): THE CLOCKS SHOW IN THE CLOSED SHEET'S PEEK. THE PROMPTS & STATUS LINES KEEP THEIR OWN PLACE, THE CLOSED SHEET WOULD HIDE THEM

const STEPS_SLOT = "#panelSteps"; // THE STEP BAR OF /analysis & A REPLAY, IN THE SIDE PANEL LAYOUT ONLY (body.stepsInPanel)

const COLUMNS = [["moveListRows", "moveListToggle"], ["chatPane", "chatTab"]]; // EACH LIST & THE TAB THAT NAMES IT

let docked = []; // { el, slot, parent, next } OF EACH DOCKED ELEMENT, IN THE ORDER IT WAS DOCKED
let added = []; // setDock'S PAIRS, [slot, element]
const labelledBy = new Map(); // EACH LIST'S aria-labelledby BEFORE TWO COLUMNS, PUT BACK AFTER. ITS role COMES BACK FROM ITS TAB'S: A tabpanel ONLY UNDER A tab
let pageMaps = {}; // syncDock'S MAP FOR EACH LAYOUT, MADE ON ITS FIRST DOCK
let dockedFor = null; // THE LAYOUT THE DOCKED ELEMENTS WERE PLACED FOR: "left" OR "sheet"

/**
 * @description Moves each element into its slot & remembers where it was. An element already docked & a slot that isn't on the page are skipped, so it is safe to call again
 * @param  {[object]} map [{ slotSelector: [elements] }]
 */
function dock(map) {
	for (const [slotSelector, elements] of Object.entries(map)) {
		const waiting = elements.filter((el) => el && !docked.some((entry) => entry.el === el));
		if (!waiting.length) { continue; }
		const slot = document.querySelector(slotSelector);
		if (!slot) { continue; }
		for (const el of waiting) {
			docked.push({ el, slot: slotSelector, parent: el.parentNode, next: el.nextSibling });
			keepFocus(el, () => slot.append(el));
		}
	}
}

/**
 * @description Puts every docked element back before the sibling it had, the last docked first so docked neighbours keep their order. Clears placeClocks' inline place. Safe to call again
 */
function undock() {
	for (const entry of docked.reverse()) { putBack(entry); }
	docked = [];
}

/**
 * @description One docked element back before the sibling it had, without placeClocks' inline place
 * @param  {[object]} entry [{ el, parent, next }]
 */
function putBack({ el, parent, next }) {
	if (parent) { keepFocus(el, () => parent.insertBefore(el, next && next.parentNode === parent ? next : null)); }
	for (const side of DOCK_STYLE) { el.style[side] = ""; }
}

/**
 * @description Moves an element & gives the focus back to what had it inside it: a moved node loses the focus (a step key, on a resize)
 * @param  {[object]} el [what moves]
 * @param  {[function]} move [moves it]
 */
function keepFocus(el, move) {
	const focused = document.activeElement;
	const had = Boolean(focused) && Boolean(el.contains?.(focused));
	move();
	if (had && document.activeElement !== focused) { focused.focus({ preventScroll: true }); }
}

/**
 * @description Where one more element docks (the bot's tag: the avatar slot of the row with the bot's name, movelist/players.js).
 * A new slot moves it there now, a null slot sends it home & it stays there
 * @param  {[string]} slotSelector [where it goes, null: nowhere]
 * @param  {[object]} element [left out (null) on a page without it]
 */
function setDock(slotSelector, element) {
	if (!element) { return; }
	added = added.filter(([, el]) => el !== element);
	if (slotSelector) { added.push([slotSelector, element]); }
	const entry = docked.find((item) => item.el === element);
	if (entry && entry.slot !== slotSelector) {
		docked = docked.filter((item) => item !== entry);
		putBack(entry);
	}
	syncDock();
}

/**
 * @description Two columns (css/boardLeft.css: #moveList.twoColumns with the chat tab, the bot's bio, or the analysis or puzzle panel, shown & not in the menu) have no
 * tabs, so each list is a titled group: its tab's own words (not the chat's unread count), which follow the language. Its tab role comes back after
 */
function syncColumns() {
	const list = document.getElementById("moveList");
	const chatTab = document.getElementById("chatTab");
	const two = Boolean(list) && document.body.classList.contains("boardLeft") && list.classList.contains("twoColumns") && !list.hidden && !list.classList.contains("inMenu")
		&& ((chatTab && !chatTab.hidden) || Boolean(document.getElementById("botAboutTitle")?.textContent)
			|| ["analysisPanel", "puzzlePanel"].some((id) => { const panel = document.getElementById(id); return Boolean(panel) && !panel.hidden; }));
	for (const [paneId, tabId] of COLUMNS) {
		const pane = document.getElementById(paneId);
		const tab = document.getElementById(tabId);
		if (!pane || !tab) { continue; }
		if (two) {
			const title = [...tab.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join("").trim();
			if (!labelledBy.has(pane)) { labelledBy.set(pane, pane.getAttribute("aria-labelledby")); }
			for (const [name, value] of [["data-title", title], ["role", "group"], ["aria-label", title]]) {
				if (pane.getAttribute(name) !== value) { pane.setAttribute(name, value); } // EVERY FRAME: ONLY WHAT CHANGED
			}
			pane.removeAttribute("aria-labelledby");
		} else if (labelledBy.has(pane)) {
			pane.removeAttribute("data-title");
			pane.removeAttribute("aria-label");
			for (const [name, value] of [["role", tab.getAttribute("role") === "tab" ? "tabpanel" : null], ["aria-labelledby", labelledBy.get(pane)]]) {
				if (value === null) { pane.removeAttribute(name); } else { pane.setAttribute(name, value); }
			}
			labelledBy.delete(pane);
		}
	}
}

/**
 * @description Docks while body.boardLeft is on (the side panel's slots, or the sheet's peek with body.boardSheet), undocks once it is off.
 * The step bar docks only in the side panel layout with body.stepsInPanel. Called every frame, it only moves what isn't where it should be
 */
function syncDock() {
	syncColumns();
	if (!document.body.classList.contains("boardLeft")) {
		if (docked.length) { undock(); }
		return;
	}
	const layout = document.body.classList.contains("boardSheet") ? "sheet" : "left";
	if (dockedFor && dockedFor != layout && docked.length) { undock(); } // THE WINDOW CROSSED BETWEEN THE SIDE PANEL & THE SHEET: EVERYTHING HOME FIRST, THEN INTO THE NEW SLOTS
	dockedFor = layout;
	pageMaps[layout] ||= Object.fromEntries((layout == "sheet" ? SHEET_DOCK : PAGE_DOCK).map(([slot, ids]) => [slot, ids.map((id) => document.getElementById(id)).filter(Boolean)]));
	const map = { ...pageMaps[layout] };
	for (const [slot, el] of added) { map[slot] = [...(map[slot] || []), el]; }
	const steps = layout == "left" && document.body.classList.contains("stepsInPanel") && document.getElementById("replayBar");
	if (steps) { map[STEPS_SLOT] = [steps]; }
	else { // body.stepsInPanel WENT IN THE SIDE PANEL LAYOUT: THE BAR HOME (THE SHEET CROSSING ALREADY SENT EVERYTHING HOME)
		const entry = docked.find((item) => item.slot === STEPS_SLOT);
		if (entry) { docked = docked.filter((item) => item !== entry); putBack(entry); }
	}
	dock(map);
}

module.exports = { dock, undock, setDock, syncDock };

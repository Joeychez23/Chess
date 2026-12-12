/*
 *  peekSheet.js  --  chess frontend
 *	Side panel peek sheet
 *	On phones (body.panelPeek: /puzzles, /analysis, a game & a replay, the tab bar showing) the side panel is a sheet docked above the tab bar: closed it peeks one
 *	line (#panelPeek: a title, a detail & the page's main button), a tap or a drag opens it. CSS decides when: --panel-peek is above 0
 *
 */

/**
 * @description The sheet's state on its elements
 * @param  {[Object]} els [panel (#moveList), row (#panelPeek), toggle, title, detail, act, live: the hidden status line, unread: a friend game's unread chat (both optional)]
 * @return {[Object]} setActive, isActive, setOpen, isOpen, setText, setAct, say, handleKey
 */
function createPeekSheet({ panel, row, toggle, title, detail, act, live, unread }) {
	let active = false;
	let open = false;
	let said = "";
	function setOpen(on) {
		if (!active) { return; }
		open = !!on;
		panel.classList.toggle("open", open);
		toggle.setAttribute("aria-expanded", String(open));
	}
	function setActive(on) {
		if (!on) { setOpen(false); }
		const arriving = !!on && !active;
		active = !!on;
		panel.classList.toggle("arriving", arriving); // css/peekSheet.css: NO HEIGHT TRANSITION WHILE IT BECOMES THE SHEET, IT WOULD SHRINK FROM THE SIDE PANEL'S HEIGHT OVER THE STEP KEYS
		panel.classList.toggle("peek", active);
		if (arriving) {
			panel.getBoundingClientRect?.(); // ITS STYLE IS WORKED OUT NOW, AT THE PEEK HEIGHT: THE TRANSITION ONLY SEES OPEN & CLOSE
			panel.classList.toggle("arriving", false);
		}
		row.hidden = !active;
	}
	return {
		setActive, setOpen,
		isActive: () => active,
		isOpen: () => open,
		setText(text) { title.textContent = text.title; detail.textContent = text.detail; },
		setUnread(text) { // A FRIEND GAME'S CHAT IS IN THE CLOSED SHEET: ITS UNREAD COUNT SHOWS IN THE PEEK, & IS PART OF THE TOGGLE'S NAME
			if (!unread) { return; }
			unread.textContent = text;
			unread.hidden = !text;
		},
		setAct(button) {
			if (!button && globalThis.document?.activeElement === act) { toggle.focus(); } // HIDING THE FOCUSED BUTTON WOULD DROP FOCUS TO THE PAGE
			act.hidden = !button;
			if (button) { act.textContent = button.label; act.dataset.target = button.target; }
		},
		say(text) { // THE CLOSED SHEET'S STATUS LINES ARE HIDDEN, SO NOT READ: THE RESULT IS SAID HERE, ONCE PER CHANGE
			if (!active || open || !live || text == said) { return; } // OPEN: THE PANEL'S OWN STATUS LINE IS READ, NOT TWICE
			said = text;
			live.textContent = text;
		},
		handleKey(e) {
			if (e.key != "Escape" || !open) { return; }
			setOpen(false);
			e.stopPropagation(); // THE MENU'S ESCAPE ONLY RUNS WHEN THE SHEET IS ALREADY CLOSED
			toggle.focus(); // THE ROWS & BUTTONS INSIDE JUST WENT HIDDEN, THAT WOULD DROP FOCUS TO THE PAGE
		},
	};
}

let page = null;

/** @return {[Object]} the page's sheet, from #moveList & #panelPeek's ids, built on the first call */
function peekSheet() {
	const byId = (id) => document.getElementById(id);
	page = page || createPeekSheet({ panel: byId("moveList"), row: byId("panelPeek"), toggle: byId("panelPeekToggle"), title: byId("panelPeekTitle"), detail: byId("panelPeekDetail"), act: byId("panelPeekAct"), live: byId("panelPeekLive"), unread: byId("panelPeekUnread") });
	return page;
}

/** @return {[boolean]} does the CSS want the sheet (css/peekSheet.css: --panel-peek above 0 on a peek page with the tab bar) */
function peekWanted() {
	return parseFloat(getComputedStyle(document.body).getPropertyValue("--panel-peek")) > 0;
}

const DRAG_SLOP = 6; // PX A PRESS MOVES BEFORE IT'S A DRAG, NOT A TAP
const FLICK = 0.5; // PX PER MS: A FASTER RELEASE GOES THE WAY IT WAS MOVING, WHEREVER IT IS

/**
 * @description Where a drag lets go: open or closed
 * @param  {[Object]} drag [height: the sheet's now, min: closed, max: open, velocity: px per ms, up is positive]
 * @return {[boolean]} open
 */
function dragOpens({ height, min, max, velocity }) {
	if (Math.abs(velocity) >= FLICK) { return velocity > 0; }
	return height > (min + max) / 2;
}

/** @return {[Array]} [closed, open] heights of the sheet, measured (its transition is off while it's dragged) */
function sheetHeights(panel) {
	const wasOpen = panel.classList.contains("open");
	panel.classList.toggle("open", false);
	const min = panel.offsetHeight;
	panel.classList.toggle("open", true);
	const max = panel.offsetHeight;
	panel.classList.toggle("open", wasOpen);
	return [min, max];
}

/**
 * @description The peek row, pressed with a finger, a pen or the mouse (pointer events): a press & release opens or closes the
 * sheet, a press held as long as a piece is before it drags (holdMs), then moved, drags it. A tap is read here, not from the
 * toggle's click: a finger that moved a little sends no click
 * @param  {[Object]} els [sheet: createPeekSheet's, panel (#moveList), row (#panelPeek), holdMs: the board's DRAG_HOLD_MS]
 */
function addDrag({ sheet, panel, row, holdMs }) {
	let drag = null;
	row.addEventListener("pointerdown", (e) => {
		if (!sheet.isActive() || e.button > 0 || e.target.closest?.("#panelPeekAct")) { return; } // THE MAIN BUTTON IS ONLY PRESSED
		row.setPointerCapture?.(e.pointerId); // A QUICK FINGER CAN LEAVE THE ROW BEFORE IT'S A DRAG
		drag = { id: e.pointerId, y: e.clientY, t: e.timeStamp, start: panel.offsetHeight, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, moved: false };
	});
	row.addEventListener("pointermove", (e) => {
		if (!drag || e.pointerId != drag.id) { return; }
		const dy = drag.y - e.clientY; // UP IS POSITIVE
		if (!drag.moved) {
			if (e.timeStamp - drag.t < holdMs || Math.abs(dy) < DRAG_SLOP) { return; } // NOT HELD LONG ENOUGH YET, OR STILL WHERE IT WAS PRESSED: A TAP SO FAR
			drag.moved = true;
			panel.classList.add("dragging"); // NO TRANSITION, THE INSIDE SHOWS AS IT OPENS (css/peekSheet.css)
			[drag.min, drag.max] = sheetHeights(panel);
		}
		if (e.timeStamp > drag.lastT) { drag.velocity = (drag.lastY - e.clientY) / (e.timeStamp - drag.lastT); }
		drag.lastY = e.clientY;
		drag.lastT = e.timeStamp;
		panel.style.height = `${Math.min(drag.max, Math.max(drag.min, drag.start + dy))}px`;
	});
	const end = (e) => {
		if (!drag || e.pointerId != drag.id) { return; }
		const done = drag;
		drag = null;
		if (!done.moved) { // A TAP, HOWEVER LONG IT WAS HELD: OPEN OR CLOSE. CANCELLED (THE BROWSER TOOK THE TOUCH): NOTHING
			if (e.type == "pointerup") { sheet.setOpen(!sheet.isOpen()); }
			return;
		}
		const height = panel.offsetHeight;
		panel.classList.remove("dragging");
		panel.style.height = ""; // THE CLASS'S HEIGHT AGAIN, THE TRANSITION FINISHES THE WAY
		sheet.setOpen(e.type == "pointercancel" ? sheet.isOpen() : dragOpens({ height, min: done.min, max: done.max, velocity: done.velocity })); // CANCELLED: BACK AS IT WAS
	};
	row.addEventListener("pointerup", end);
	row.addEventListener("pointercancel", end);
}

const STILL_WORKS = "a, button, input, select, textarea, label, summary, [role=tab], [role=button]"; // A CONTROL OUTSIDE THE SHEET: THE TAP CLOSES IT & STILL DOES ITS JOB

/**
 * @description A tap or a click outside the open sheet closes it. On the board the tap only closes: it doesn't pick up a piece
 * (the board listens to mouse & touch events, gameplay/renderer addBoardListener: they're stopped before they reach it)
 * @param  {[Object]} els [sheet: createPeekSheet's, panel (#moveList), win: where the events are caught first (window)]
 */
function addOutsideClose({ sheet, panel, win }) {
	let swallow = false;
	win.addEventListener("pointerdown", (e) => {
		swallow = false;
		if (!sheet.isOpen() || panel.contains(e.target)) { return; }
		sheet.setOpen(false);
		swallow = !e.target.closest?.(STILL_WORKS);
	}, true);
	const eat = (e) => {
		if (!swallow) { return; }
		e.stopPropagation();
		if (e.cancelable) { e.preventDefault(); } // A STOPPED touchstart SENDS NO MOUSE EVENTS OR CLICK AFTER IT
		if (e.type == "click" || e.type == "touchend") { swallow = false; } // THE TAP'S LAST EVENT
	};
	for (const type of ["mousedown", "mouseup", "touchstart", "touchend", "click"]) { win.addEventListener(type, eat, { capture: true, passive: false }); }
}

/**
 * @description A game's peek line: "Moves" & its latest row ("24. Nf3 Nc6"), no DOM
 * @param  {[array]} rows [movelist/rows.js moveRows: { number, white, black }]
 * @param  {[function]} t [i18n]
 * @return {[Object]} { title, detail }
 */
function movesPeek(rows, t) {
	const last = rows[rows.length - 1];
	return { title: t("Moves"), detail: last ? [`${last.number}.`, last.white, last.black].filter(Boolean).join(" ") : "" };
}

/** @description Lays the board out again next frame (gameplay/layout handleWindowResize, on the window's resize): the sheet's room changed */
function relayout() {
	requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

/**
 * @description The toggle opens & closes (a tap or a click), the peek row drags it once held, a tap outside closes, the button clicks its target, Escape closes
 * @param  {[number]} holdMs [how long a press waits before it drags: the board's piece pickup (three/constants.js DRAG_HOLD_MS)]
 */
function addPeekListeners(holdMs) {
	const sheet = peekSheet();
	const panel = document.getElementById("moveList");
	addDrag({ sheet, panel, row: document.getElementById("panelPeek"), holdMs });
	addOutsideClose({ sheet, panel, win: window });
	document.getElementById("panelPeekToggle").addEventListener("click", (e) => { if (e.detail === 0) { sheet.setOpen(!sheet.isOpen()); } }); // THE KEYBOARD'S ENTER OR SPACE (NO PRESS): A PRESS IS addDrag'S
	const act = document.getElementById("panelPeekAct");
	act.addEventListener("click", () => document.getElementById(act.dataset.target)?.click()); // NO TARGET (UNSET OR GONE): NOTHING
	panel.addEventListener("keydown", sheet.handleKey);
}

module.exports = { createPeekSheet, peekSheet, peekWanted, addPeekListeners, addDrag, dragOpens, addOutsideClose, relayout, movesPeek };

/*
 *  peekSheet.js  --  chess frontend
 *	Side panel peek sheet
 *	On phones (/puzzles & /analysis, the tab bar showing) the side panel is a sheet docked above the tab bar: closed it peeks one
 *	line (#panelPeek: a title, a detail & the page's main button), a tap opens it. CSS decides when: --panel-peek is above 0
 *
 */

/**
 * @description The sheet's state on its elements
 * @param  {[Object]} els [panel (#moveList), row (#panelPeek), toggle, title, detail, act, live: the hidden status line (optional)]
 * @return {[Object]} setActive, isActive, setOpen, isOpen, setText, setAct, say, handleKey
 */
function createPeekSheet({ panel, row, toggle, title, detail, act, live }) {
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
		active = !!on;
		panel.classList.toggle("peek", active);
		row.hidden = !active;
	}
	return {
		setActive, setOpen,
		isActive: () => active,
		isOpen: () => open,
		setText(text) { title.textContent = text.title; detail.textContent = text.detail; },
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
	page = page || createPeekSheet({ panel: byId("moveList"), row: byId("panelPeek"), toggle: byId("panelPeekToggle"), title: byId("panelPeekTitle"), detail: byId("panelPeekDetail"), act: byId("panelPeekAct"), live: byId("panelPeekLive") });
	return page;
}

/** @return {[boolean]} does the CSS want the sheet (css/peekSheet.css: --panel-peek above 0 on a peek page with the tab bar) */
function peekWanted() {
	return parseFloat(getComputedStyle(document.body).getPropertyValue("--panel-peek")) > 0;
}

/** @description The toggle opens & closes, the button clicks its target, Escape closes */
function addPeekListeners() {
	const sheet = peekSheet();
	document.getElementById("panelPeekToggle").addEventListener("click", () => sheet.setOpen(!sheet.isOpen()));
	const act = document.getElementById("panelPeekAct");
	act.addEventListener("click", () => document.getElementById(act.dataset.target)?.click()); // NO TARGET (UNSET OR GONE): NOTHING
	document.getElementById("moveList").addEventListener("keydown", sheet.handleKey);
}

module.exports = { createPeekSheet, peekSheet, peekWanted, addPeekListeners };

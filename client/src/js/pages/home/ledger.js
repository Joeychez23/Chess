/*
 *  ledger.js  --  chess frontend
 *	Home's ledger lines: one line open at a time (click or tap its head), a tap outside closes it, hover & focus preview a line
 *	without opening it, lines numbered No. 01... (Exp. 01... for experimental ones), empty sections hidden, the open line kept across a redraw
 *
 */
import { disarmConfirm } from "../utils/confirm.js";
import { t } from "../../i18n/index.js";

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */
/**
 * @description No element between el & stop (stop itself not counted) has the hidden attribute
 * @param  {[object]} el [the element]
 * @param  {[object]} stop [where to stop looking, null for the whole page]
 * @return {[boolean]} shown
 */
function shown(el, stop = null) {
	for (let n = el; n && n !== stop && n.hasAttribute; n = n.parentNode) {
		if (n.hidden) { return false; }
	}
	return true;
}

// INVITE & GAME LINES SHARE data-game-id, SO ITS KEY CARRIES data-line TOO
const lineKey = (line) => (line ? line.id || (line.getAttribute("data-game-id") ? `${line.getAttribute("data-line")}:${line.getAttribute("data-game-id")}` : null) : null);
const openNow = () => document.querySelector(".ln.on");


/* ---------------------------------------------------------------- */
// Lines
/* ---------------------------------------------------------------- */
/**
 * @description Which line is open after a tap on a line's head
 * @param  {[any]} currentId [the open line, null for none]
 * @param  {[any]} tappedId [the line tapped]
 * @return {[any]} open [the tapped line, or null when it was the open one]
 */
export function nextOpen(currentId, tappedId) {
	return currentId === tappedId ? null : tappedId;
}

/**
 * @description Numbers the visible lines in page order: No. 01, No. 02... & Exp. 01... for data-exp lines
 * @param  {[object]} root [the ledger]
 */
export function numberLines(root) {
	let no = 0, exp = 0;
	for (const line of root.querySelectorAll(".ln")) {
		const label = line.querySelector(".lnNo");
		if (!label || !shown(line)) { continue; }
		const isExp = line.hasAttribute("data-exp");
		const n = String(isExp ? ++exp : ++no).padStart(2, "0");
		label.textContent = isExp ? t("Exp. {n}", { n }) : t("No. {n}", { n });
	}
}

/**
 * @description Hides each [data-hide-empty] element holding no visible line, no visible li & no visible [role=status] with text, shows it again once it does
 * @param  {[object]} root [the page or the ledger]
 */
export function hideEmptySections(root) {
	for (const sec of root.querySelectorAll("[data-hide-empty]")) {
		const message = [...sec.querySelectorAll("[role=status]")].some((n) => n.textContent.trim() && shown(n, sec)); // A NOTE MUST NOT VANISH WITH ITS SECTION
		sec.hidden = !message && ![...sec.querySelectorAll(".ln, li")].some((n) => shown(n, sec));
	}
}

/**
 * @description Opens one line (its settings shown, aria-expanded true) & closes every other; null closes them all.
 *	A line closing puts back any button asking "Are you sure?"
 * @param  {[object|null]} line [the line to open]
 */
export function openLine(line) {
	let closed = false;
	for (const ln of document.querySelectorAll(".ln")) {
		const on = ln === line;
		if (!on && ln.classList.contains("on")) { closed = true; }
		ln.classList.toggle("on", on);
		const head = ln.querySelector(".lnHead");
		if (head && head.hasAttribute("aria-expanded")) { head.setAttribute("aria-expanded", String(on)); }
		const set = ln.querySelector(".lnSet");
		if (set) { set.hidden = !on; }
	}
	if (closed) { disarmConfirm(); }
}

/**
 * @description The open line's key (its id, or <data-line>:<data-game-id>), null with none open
 * @return {[string|null]} key
 */
export function selectedKey() {
	return lineKey(openNow());
}

/**
 * @description Re-opens the line with this key after a redraw; nothing changes when it is gone or there is no key
 * @param  {[string|null]} key [from selectedKey]
 */
export function restoreSelected(key) {
	if (!key) { return; }
	const line = [...document.querySelectorAll(".ln")].find((ln) => lineKey(ln) === key);
	if (line) { openLine(line); }
}


/**
 * @description Opens a line & keeps it where it was on screen: closing a line above it would pull it up under the pointer
 * @param  {[object]} line [the line to open]
 */
function openInPlace(line) {
	const top = line.getBoundingClientRect().top;
	openLine(line);
	const shift = line.getBoundingClientRect().top - top;
	if (shift) { window.scrollBy({ top: shift, behavior: "instant" }); } // NEVER SMOOTH: THE LINE MUST NOT MOVE, REDUCED MOTION OR NOT
}


/* ---------------------------------------------------------------- */
// Events
/* ---------------------------------------------------------------- */
/**
 * @description Wires the ledger once: clicks open & close (& preview the line opened), hover (mouse only) & focus preview, a tap outside the open line closes it, Escape on a head closes its line
 * @param  {[object]} options [root: the ledger, onPreview(line): shows a line in the preview]
 */
export function startLedger({ root, onPreview }) {
	let entered = null; // pointerover & focusin BUBBLE FROM EVERY CHILD, SO ONE PREVIEW PER LINE ENTERED
	let touched = false; // THE LAST pointerdown WAS A FINGER (click.pointerType ISN'T SET IN EVERY BROWSER)
	const preview = (line) => { entered = line; onPreview(line); };

	root.addEventListener("click", (e) => {
		const opener = e.target.closest("[data-open]");
		if (opener && opener.closest(".lnAct") && root.contains(opener)) {
			const line = opener.closest(".ln");
			if (!line) { openLine(null); return; }
			openInPlace(line);
			preview(line); // SAFARI DOESN'T FOCUS A TAPPED BUTTON, SO focusin CAN'T BE RELIED ON
			const set = line.querySelector(".lnSet");
			const field = set && [...set.querySelectorAll("input, select, textarea, button")].find((el) => !el.disabled && el.type !== "hidden" && shown(el, set));
			if (field) { field.focus(); }
			return;
		}
		const head = e.target.closest(".lnHead");
		if (!head || !root.contains(head)) { return; }
		const line = head.closest(".ln");
		const next = nextOpen(openNow(), line);
		if (next) { openInPlace(next); preview(next); } else { openLine(null); }
	});

	root.addEventListener("pointerover", (e) => {
		if (e.pointerType !== "mouse") { return; }
		const line = e.target.closest(".ln");
		if (line && line !== entered) { preview(line); }
	});

	root.addEventListener("focusin", (e) => {
		const line = e.target.closest(".ln");
		if (line && line !== entered) { preview(line); }
	});

	root.addEventListener("pointerleave", (e) => {
		if (e.pointerType !== "mouse") { return; } // A TAP SENDS pointerleave BEFORE ITS click, WHICH WOULD RESET THE LINE BEING OPENED
		entered = null;
		const open = openNow();
		const line = open && root.contains(open) ? open : [...root.querySelectorAll(".ln")].find((ln) => shown(ln));
		if (line) { onPreview(line); }
	});

	root.addEventListener("keydown", (e) => {
		if (e.key !== "Escape") { return; }
		const head = e.target.closest(".lnHead");
		const line = head && head.closest(".ln");
		if (line && line.classList.contains("on")) { openLine(null); }
	});

	// A TAP OUTSIDE CLOSES ON ITS click, NOT pointerdown: A SCROLL SENDS NO click, & THE TAP LANDS BEFORE THE LINE COLLAPSES.
	// root's HANDLER RUNS FIRST, SO A TAP ON ANOTHER HEAD HAS ALREADY OPENED THAT LINE HERE
	document.addEventListener("pointerdown", (e) => { touched = e.pointerType === "touch"; });
	document.addEventListener("pointercancel", () => { touched = false; }); // A FINGER SCROLL: NO click FOLLOWS
	document.addEventListener("click", (e) => {
		const wasTouch = touched;
		touched = false;
		const open = openNow();
		// THE PATH, NOT open.contains: A DROPDOWN OPTION'S OWN click DETACHES IT BEFORE THE click REACHES document
		if (wasTouch && open && !e.composedPath().includes(open)) { openLine(null); }
	});
}

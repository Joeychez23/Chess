/*
 *  toggleLabel.js  --  chess frontend
 *	A menu item that has a state (sound on, view 3D): its name on the left & the state it's in on the right (span.menuState, nav.css)
 *
 */

/**
 * @description Writes the item's name & its current state. A two-state item (pressed given) is a toggle button: aria-pressed says the state.
 * A choice item (no pressed) hears its state in its name through hidden text, since the shown state is aria-hidden
 * @param {HTMLElement} button the menu item
 * @param {string} name what the item is, translated
 * @param {string} state the state it's in now, translated
 * @param {boolean} [pressed] on or off, for a two-state item only
 */
function setToggleLabel(button, name, state, pressed) {
	const shown = document.createElement("span");
	shown.className = "menuState";
	shown.setAttribute("aria-hidden", "true"); // SHOWN ONLY: aria-pressed OR THE HIDDEN TEXT SAYS IT, NOT TWICE
	shown.textContent = state;
	const kids = [document.createTextNode(name), shown];
	if (typeof pressed === "boolean") {
		button.setAttribute("aria-pressed", pressed);
	} else {
		button.removeAttribute("aria-pressed");
		const said = document.createElement("span");
		said.className = "srOnly"; // style.css: HEARD, NOT SEEN, SO "View 3D" IS THE NAME
		said.textContent = ` ${state}`;
		kids.push(said);
	}
	button.replaceChildren(...kids);
}

module.exports = { setToggleLabel };

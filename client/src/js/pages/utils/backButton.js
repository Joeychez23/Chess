/*
 *  backButton.js  --  chess frontend
 *	Back Button
 *	The installed app (manifest display: standalone) has no browser back button, so #siteBack in the top bar stands in for it.
 *	Hidden in a browser tab. Installed: shown, & dimmed (aria-disabled, still focusable) when there is nowhere to go back to
 *
 */

/**
 * @description What the button shows for where the page runs
 * @param  {[object]} where [{ standalone: running as the installed app, canGoBack: there is a page to go back to }]
 * @return {[object]} state [{ hidden: true in a browser tab, disabled: true with nowhere to go }]
 */
export function backState({ standalone, canGoBack }) {
	return { hidden: !standalone, disabled: !canGoBack };
}

/**
 * @description Shows & runs #siteBack. Does nothing on a page without one
 * @param  {[object]} opts [{ doc, win: the document & window (stubs in tests), beforeLeave: optional, the page's leave steps run before going back }]
 */
const started = new WeakSet(); // THE BUTTONS ALREADY WIRED

export function startBackButton({ doc = globalThis.document, win = globalThis.window, beforeLeave } = {}) {
	const btn = doc?.getElementById?.("siteBack");
	if (!btn || !win?.history || started.has(btn)) { return; } // NO BUTTON, OR NO BROWSER HISTORY TO GO BACK IN // THE MENU'S START RUNS ON EVERY PAGE, A PAGE THAT STARTS IT TWICE MUST NOT GO BACK TWICE
	started.add(btn);
	const mode = win.matchMedia?.("(display-mode: standalone)");
	const canGoBack = () => (typeof win.navigation?.canGoBack == "boolean" ? win.navigation.canGoBack : win.history.length > 1);
	let leaving = false; // A PRESS IS TAKING THE PAGE BACK: A SECOND TAP MUST NOT GO BACK TWICE
	const update = () => {
		leaving = false; // SHOWN AGAIN (pageshow): THE BUTTON WORKS AGAIN
		const state = backState({ standalone: win.navigator?.standalone === true || Boolean(mode?.matches), canGoBack: canGoBack() });
		btn.hidden = state.hidden;
		if (state.disabled) { btn.setAttribute("aria-disabled", "true"); } else { btn.removeAttribute("aria-disabled"); }
	};
	update();
	btn.addEventListener("click", () => {
		if (leaving || btn.getAttribute("aria-disabled") == "true") { return; }
		leaving = true;
		try { beforeLeave?.(); } finally { win.history.back(); } // LEAVE STEPS THAT THROW DON'T KEEP THE PAGE HERE
	});
	win.addEventListener?.("pageshow", update); // A PAGE RESTORED FROM THE BACK/FORWARD CACHE KEEPS ITS OLD STATE
	win.navigation?.addEventListener?.("currententrychange", update); // HISTORY CHANGED UNDER THE PAGE (WHERE THE BROWSER SAYS SO)
	mode?.addEventListener?.("change", update); // INSTALLED OR OPENED IN A TAB WHILE OPEN
}

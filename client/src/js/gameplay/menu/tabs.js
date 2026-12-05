/*
 *  tabs.js  --  chess frontend
 *	The board menu's tabs: on a phone the side panel (#moveList) has no room next to a 2D board & is hidden, so the menu opens as two
 *	tabs, the panel first (Moves, Analysis or Puzzle) & the menu's list second (Menu). It opens on the tab used last, the panel the
 *	first time, for this page load only. Left & Right on a tab switch tabs. Everywhere else, the menu is its plain list.
 *	No DOM lookups: gameplay/menu/index.js passes the elements & the panel's functions (movelist/index.js)
 *
 */

const PANEL_ITEMS = "a[href], button, select, textarea, input, summary"; // WHAT TAB REACHES IN THE PANEL

/**
 * @description How the menu opens: as tabs when the panel was hidden for lack of room, not when the 3D room's monitor shows it
 * @param  {[object]} where [{ outOfRoom, onMonitor }]
 * @return {[string]} mode ["tabs" or "plain"]
 */
function menuMode({ outOfRoom, onMonitor }) {
	return outOfRoom && !onMonitor ? "tabs" : "plain";
}

/**
 * @description The panel tab's name, an English key the caller passes through t()
 * @param  {[object]} shown [{ analysisShown, puzzleShown }: #analysisPanel or #puzzlePanel is shown]
 * @return {[string]} name ["Analysis", "Puzzle" or "Moves"]
 */
function panelTabName({ analysisShown, puzzleShown }) {
	if (analysisShown) { return "Analysis"; }
	return puzzleShown ? "Puzzle" : "Moves";
}

/**
 * @description The menu's tabs. Call onOpen & onClose from the menu's own hooks (pages/utils/nav.js createNav)
 * @param  {[object]} parts [menu: #menuContainer, tabs: #menuTabs, panelTab: #menuPanelTab, listTab: #menuListTab, list: #menuButtonList,
 * panel: #moveList, panelOutOfRoom() & setInMenu(on) from movelist/index.js, t: i18n]
 * @return {[object]} { onOpen(byKey), onClose(), showTab("panel" | "list"), panelItems(), isPanel(el) }
 */
function createMenuTabs({ menu, tabs, panelTab, listTab, list, panel, panelOutOfRoom, setInMenu, t }) {
	let lastTab = "panel"; // THE TAB THE MENU OPENS ON, THIS PAGE LOAD ONLY

	function shown(selector) {
		const part = panel.querySelector(selector);
		return Boolean(part && !part.hidden);
	}

	function showTab(which) {
		const onPanel = which == "panel";
		menu.dataset.tab = which;
		list.hidden = onPanel;
		setInMenu(onPanel);
		panelTab.setAttribute("aria-selected", String(onPanel));
		listTab.setAttribute("aria-selected", String(!onPanel));
		panelTab.tabIndex = onPanel ? 0 : -1; // ONE TAB STOP FOR THE ROW, THE ARROWS MOVE BETWEEN THEM
		listTab.tabIndex = onPanel ? -1 : 0;
		lastTab = which;
	}

	function onOpen(byKey) {
		const mode = menuMode({ outOfRoom: panelOutOfRoom(), onMonitor: panel.hasAttribute("data-on-monitor") });
		if (mode == "plain") {
			if (menu.classList.contains("tabs")) { onClose(); } // REOPENED AFTER THE MODE TURNED PLAIN (A SWITCH TO 3D): THE PANEL GOES BACK
			tabs.hidden = true;
			list.hidden = false;
			return;
		}
		menu.classList.add("tabs");
		tabs.hidden = false;
		panelTab.textContent = t(panelTabName({ analysisShown: shown("#analysisPanel"), puzzleShown: shown("#puzzlePanel") }));
		showTab(lastTab);
		if (byKey) { (lastTab == "panel" ? panelTab : listTab).focus(); }
	}

	function onClose() {
		setInMenu(false);
		menu.classList.remove("tabs");
		delete menu.dataset.tab;
		list.hidden = false;
	}

	function panelItems() {
		if (!menu.classList.contains("tabs") || menu.dataset.tab != "panel") { return []; }
		return [...panel.querySelectorAll(PANEL_ITEMS)].filter((item) => !item.disabled && !item.closest("[hidden]") && item.getClientRects().length > 0);
	}

	function isPanel(el) {
		return panel.contains(el);
	}

	function handleTabKey(e) {
		if (e.key != "ArrowLeft" && e.key != "ArrowRight") { return; }
		e.preventDefault();
		e.stopPropagation(); // THE MENU'S OWN LEFT & RIGHT (pages/utils/nav.js) WOULD MOVE THE FOCUS TOO
		const next = lastTab == "panel" ? "list" : "panel"; // TWO TABS: EITHER KEY GOES TO THE OTHER
		showTab(next);
		(next == "panel" ? panelTab : listTab).focus();
	}

	panelTab.addEventListener("click", () => showTab("panel"));
	listTab.addEventListener("click", () => showTab("list"));
	panelTab.addEventListener("keydown", handleTabKey);
	listTab.addEventListener("keydown", handleTabKey);

	return { onOpen, onClose, showTab, panelItems, isPanel };
}

module.exports = { menuMode, panelTabName, createMenuTabs };

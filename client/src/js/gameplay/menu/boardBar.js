/*
 *  boardBar.js  --  chess frontend
 *	The Board Pages' Bar & The Menu (#siteBar.js boardBar)
 *	In 2D the board pages carry Home's bar, so the menu no longer repeats its pages. In 3D there is no bar (css/nav.css hides it) &
 *	the menu keeps them all. These decide what shows; gameplay/index.js puts it on the page. No DOM here, the tests load it in Node
 *
 */

/**
 * @description Which of the menu's "Go to" items show, & the group's name
 * @param  {[object]} page [{ threeD: the 3D board is on (no bar), narrow: under 800px (the links are the 4 tabs at the foot), signedIn }]
 * @return {[object]} shows [{ home, analysis, leaderboard, settings: booleans, name: "Go to" | "More" }]
 */
function goToItems({ threeD, narrow, signedIn }) {
	if (threeD) { return { home: true, analysis: true, leaderboard: !!signedIn, settings: !!signedIn, name: "Go to" }; } // NO BAR: AS BEFORE THE BAR
	if (!narrow) { return { home: false, analysis: false, leaderboard: false, settings: false, name: "Go to" }; } // ALL FOUR ARE IN THE BAR: THE GROUP IS EMPTY & HIDES
	// THE 4 TABS HAVE NO ROOM FOR A MEMBER'S ANALYSIS & LEADERBOARD (A GUEST'S ANALYSIS IS A TAB); HOME IS A TAB, SETTINGS IS IN THE TOP BAR
	return { home: false, analysis: !!signedIn, leaderboard: !!signedIn, settings: false, name: "More" };
}

/**
 * @description The open menu's title while a game is going: who is playing. The bar's wordmark already says "Chess"
 * @param  {[string]} opponent [the bot's name or the friend's username, empty when it isn't known]
 * @param  {[function]} t [i18n]
 * @return {[string]} title ["You vs Ada", "Chess" without a name]
 */
function gameTitle(opponent, t) {
	return opponent ? t("You vs {name}", { name: opponent }) : t("Chess");
}

/**
 * @description Shows a signed-in player the member's links in the bar & a guest the guest's (siteBar.js prints both sets)
 * @param  {[array]} items [the bar's elements with data-member or data-guest]
 * @param  {[boolean]} signedIn
 */
function showFor(items, signedIn) {
	for (const item of items) {
		if ("member" in item.dataset) { item.hidden = !signedIn; }
		if ("guest" in item.dataset) { item.hidden = !!signedIn; }
	}
}

/**
 * @description Puts the bar & the menu's "Go to" group on the page for this visitor: the member's or the guest's links, their profile
 * link, & the four Go to items (goToItems). Every board page runs it once the session is known, a game that never starts too
 * @param  {[object]} visitor [{ signedIn, username, threeD: the 3D board is on, narrow: under 800px }]
 * @param  {[object]} doc [the page's document]
 * @param  {[function]} t [i18n]
 */
function setUpBar({ signedIn, username, threeD = false, narrow }, doc = document, t) {
	const bar = doc.querySelector(".boardBar");
	if (!bar) { return; } // NOT A BOARD PAGE
	showFor(bar.querySelectorAll("[data-member], [data-guest]"), !!signedIn);
	if (username) { doc.getElementById("barProfile").href = `/u/${encodeURIComponent(username)}`; } // Their public profile, as Home's bar (siteBarSession.js)
	// hidden attributes, not CSS: the menu's keys skip hidden items & its grid counts only what shows
	const shows = goToItems({ threeD, narrow, signedIn });
	doc.getElementById("optHome").parentElement.hidden = !shows.home;
	doc.getElementById("optAnalysis").parentElement.hidden = !shows.analysis;
	doc.getElementById("optLeaderboard").parentElement.hidden = !shows.leaderboard;
	doc.getElementById("optSettings").parentElement.hidden = !shows.settings;
	doc.getElementById("menuNavName").textContent = t(shows.name);
}

module.exports = { goToItems, gameTitle, showFor, setUpBar };

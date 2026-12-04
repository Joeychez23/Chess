/*
 *  index.js  --  chess frontend
 *	Unsubscribe Page (/unsubscribe?t=<token>, anyone: a notification email's link)
 *	One button: it posts the link's token (POST /api/notify/unsubscribe), which turns the three email switches off. Nothing is sent on load,
 *	so a mail scanner opening the link changes nothing. Signed out works: no signed-in route and no account menu
 *
 */

import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { startNav, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav } = require("../utils/siteNav.js");
const { t, startLanguage } = require("../../i18n/index.js"); // THE LANGUAGE ONLY: NOTHING HERE IS SIGNED IN

const UNSUBSCRIBE_URL = "/api/notify/unsubscribe"; // server/routes/api/notifyRoutes.js, THE TOKEN IS ITS PROOF
const unsubscribeBtn = document.getElementById("unsubscribeBtn");
const unsubscribeNote = document.getElementById("unsubscribeNote"); // "EMAIL NOTIFICATIONS ARE OFF", OR WHY NOT
const token = new URLSearchParams(window.location.search).get("t") || ""; // NEVER SHOWN ON THE PAGE

renderSiteNav({ signedIn: false }); // ONCE, BEFORE startLanguage & THE MENU WIRING
startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startNav();
unsubscribeBtn.addEventListener("click", handleUnsubscribe);
if (!token) { // A LINK CUT SHORT: NOTHING TO SEND
	unsubscribeBtn.disabled = true;
	unsubscribeNote.textContent = t("That link isn't valid");
}
showPageWhenDrawn([]);

/**
 * @description Posts the link's token. 200: email is off & the button stays disabled. 400: the link isn't valid. No answer: try again
 */
async function handleUnsubscribe(e) {
	e.preventDefault();
	unsubscribeBtn.disabled = true; // ONE POST PER PRESS
	unsubscribeNote.textContent = "";
	let status = 0;
	try {
		const res = await fetch(UNSUBSCRIBE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: token }) }); // NOT validate's request(): IT TRIES A SIGNED-IN REFRESH ON 401
		status = res.status;
	} catch {
		status = 0; // OFFLINE
	}
	if (status === 200) { return unsubscribeNote.textContent = t("Email notifications are off"); }
	unsubscribeBtn.disabled = false;
	unsubscribeNote.textContent = status === 400 ? t("That link isn't valid") : status === 429 ? t("Too many tries. Try again in a few minutes.") : t("Couldn't reach the server. Try again.");
}

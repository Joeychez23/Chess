/*
 *  index.js  --  chess frontend
 *	Reports Page (/reports, admins only: the server sends anyone else Home)
 *	One box, Reports: the newest 100 chat reports, newest first. Each one says who reported whom, why & when, the reporter's note,
 *	the messages saved with it (the reported one marked with >) & a link to the reported player's profile. Read only, no actions.
 *	Everything from the server is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { request } = require("../../gameplay/validate/index.js");
const { startBoxNav, startLogoutButtons, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav, fillSiteNav } = require("../utils/siteNav.js");
const { startLanguage } = require("../../i18n/index.js"); // ONLY FOR THE MENU'S #langBtn: FILLS IT, OR HIDES IT WHILE SPANISH IS OFF

const ADMIN_URL = "/api/admin"; // ADMIN ROUTES (server/controllers/adminController.js): THE REPORTS

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const noReports = document.getElementById("noReports"); // "LOADING...", THE EMPTY TEXT OR THE NO-ANSWER TEXT
const reportList = document.getElementById("reportList");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

renderSiteNav({ signedIn: true }); // ONCE, BEFORE startLanguage & THE LOGOUT WIRING: THEY ATTACH TO ITS BUTTONS
startLanguage();
startBoxNav();
startLogoutButtons(auth); // LOGOUT IN THE MENU IS A POST (#332)

startReports();

/* ---------------------------------------------------------------- */
// Start Reports
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then the reports, & shows the page once it's drawn (showPageWhenDrawn)
 */
async function startReports() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/reports"); } // THE SERVER ONLY SENDS THIS PAGE TO ADMINS, THIS CATCHES A SESSION THAT ENDED SINCE
	fillSiteNav(sessionUser); // NOT AWAITED
	if (sessionUser.email) { signedInAs.innerText = `Signed in // ${sessionUser.email}`; }
	showPageWhenDrawn([loadReports()]);
}

/**
 * @description GETs the reports & lists them. A 403 (no longer an admin) goes Home
 */
async function loadReports() {
	const response = await request(`${ADMIN_URL}/reports`, { method: "GET" });
	if (response?.status == 403) { return window.location.href = "/"; }
	if (response?.status != 200) {
		noReports.innerText = "Couldn't load the reports. Try again.";
		return;
	}
	const reports = response.reports || [];
	const rows = reportRows(reports).map(function (row, index) {
		const listElement = document.createElement("li");
		const head = document.createElement("p");
		const info = document.createElement("p");
		const lines = document.createElement("pre");
		const profile = document.createElement("a");
		head.className = "label";
		info.className = "spec";
		lines.className = "reportLines";
		head.innerText = row.who;
		info.innerText = `${row.reason} // ${row.when}`;
		lines.textContent = row.lines.join("\n");
		profile.href = `/u/${encodeURIComponent(reports[index].reported || "")}`;
		profile.innerText = `${reports[index].reported || "Player"}'s profile`;
		listElement.append(head, info);
		if (row.note) {
			const note = document.createElement("p");
			note.className = "boxText";
			note.innerText = row.note;
			listElement.append(note);
		}
		listElement.append(lines, profile);
		return listElement;
	});
	reportList.replaceChildren(...rows);
	noReports.hidden = reports.length > 0;
	if (!reports.length) { noReports.innerText = "No reports."; }
}

/**
 * @description What each report shows. A line's speaker is the reported player when its color is reported_color, else the reporter
 * @param  {[array]} reports [GET /api/admin/reports' reports: { created_at (epoch ms), reason, note, reporter, reported, reported_color, message_at (null for a player report), messages: [{ color, at, text }] }]
 * @return {[array]} rows [{ when: "2026-11-30 14:05 UTC", reason, who: "alice reported bob", note ("" when none), lines: ["alice: hi", "> bob: the reported message"] }]
 */
export function reportRows(reports) {
	return (reports || []).map(function (report) {
		const name = (color) => (color == report.reported_color ? report.reported : report.reporter) || "Player";
		const date = new Date(report.created_at);
		return {
			when: isNaN(date) ? "" : `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`, // UTC: THE SAME FOR EVERY ADMIN; A BAD DATE WOULD THROW
			reason: report.reason,
			who: `${report.reporter || "Player"} reported ${report.reported || "Player"}`,
			note: report.note || "",
			lines: (report.messages || []).map((message) => `${report.message_at != null && message.at == report.message_at ? "> " : ""}${name(message.color)}: ${message.text}`)
		};
	});
}

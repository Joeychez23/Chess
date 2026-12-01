/*
 *  adminController.js  --  chess server
 *	Admin Routes (#110)
 *  The chat reports, read-only, & the /reports page that shows them. Only the player ids in ADMIN_PLAYER_IDS (config.adminPlayerIds) get either;
 *  the data service checks the list again. A report names players by username, never by id
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const path = require("path");
const config = require("../config");
const { readSessionUser } = require("../middleware/auth.js");
const { retrieveReports } = require("../dataClient.js");
const { userPlayerId, reply } = require("./chess/index.js");

const BUILD_DIR = path.join(__dirname, "../../client/dist"); // SAME FOLDER pageController.js SENDS ITS PAGES FROM

/**
 * @description Whether a session user is an admin
 * @param  {[object]} user [session user, or null]
 * @return {[boolean]} admin
 */
function isAdmin(user) {
	return !!user && config.adminPlayerIds.includes(userPlayerId(user));
}

/* ---------------------------------------------------------------- */
// Reports (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The newest open reports (at most 100), for an admin
 * @return {[object]} response [{ status: 200, reports: [{ report_id, created_at (epoch ms), reason, note, game_id, reporter, reported, reported_color, message_at, messages: [{ color, at, text }] }] }
 * | { status: 403, message: "Not allowed" }]
 */
async function getReports(req, res) {
	if (!isAdmin(req.user)) { return res.status(403).json({ status: 403, message: "Not allowed" }); }
	const response = await retrieveReports();
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	return res.json({
		status: 200,
		reports: response.reports.map(({ report_id, created_at, reason, note, game_id, reporter, reported, reported_color, message_at, messages }) => ({
			report_id, created_at, reason, note, game_id, reporter, reported, reported_color, message_at,
			messages: messages.map(({ color, at, text }) => ({ color, at, text })),
		})),
	});
}

/* ---------------------------------------------------------------- */
// Reports Page
/* ---------------------------------------------------------------- */
/**
 * @description /reports -> reports.html for an admin. Signed out players sign in first, anyone else goes Home
 */
function reportsPage(req, res) {
	const user = readSessionUser(req);
	if (!user) { return res.redirect(`/api/auth/resume?returnTo=${encodeURIComponent("/reports")}`); }
	if (!isAdmin(user)) { return res.redirect("/"); }
	return res.sendFile(path.join(BUILD_DIR, "reports.html"));
}


module.exports = { getReports, reportsPage };

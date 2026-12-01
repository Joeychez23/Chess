/*
 *  reportController.js  --  data service
 *	Report Routes (#110)
 *  The newest chat reports, for the players in ADMIN_PLAYER_IDS only. Read only: no action on a report here
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../config");
const { listReports } = require("../db/index.js");
const { refuse } = require("../utils/refuse.js");

/* ---------------------------------------------------------------- */
// Reports (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The newest reports, names only (db/db.reports.js listReports)
 * @return {[object]} response [{ status: 200, reports, message } | { status: 403, message } for anyone not in config.adminPlayerIds]
 */
async function getReports(req, res) {
	if (!config.adminPlayerIds.includes(req.player.id)) { return refuse(req, res, 403, "Not allowed"); }
	return res.json({ status: 200, reports: await listReports(), message: "Reports" });
}


module.exports = { getReports };

/*
 *  db.reports.js  --  data service
 *	Chat Reports (#110)
 *  A player's report of a chat message or of the other player, saved to report_db with the messages around it, & the newest ones for /reports.
 *  Reports expire after REPORT_TTL (DynamoDB TTL on expires_at)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dbClient = require("./db.client.js");
const { pages } = require("../utils/dynamo.js");

const REPORT_TTL = 90 * 24 * 60 * 60; // Seconds a report is kept
const LISTED_REPORTS = 100; // The newest reports /reports shows
const PROJECTED = ["report_id", "created_at", "reason", "note", "game_id", "reporter", "reported", "reported_color", "message_at", "messages"]; // What listReports reads

/* ---------------------------------------------------------------- */
// Save
/* ---------------------------------------------------------------- */
/**
 * @description Saves a report once: a second report with the same report_id (the same reporter & message, or player) is refused
 * @param  {[object]} report [{ report_id, game_id, reporter, reporter_id, reported, reported_id, reported_color, reason, note, message_at (null for a player),
 * messages: [{ color, at, text }] }]. The ids stay in this table, listReports never answers them
 * @return {[object]} response [{ status: 200, message } | { status: 409, message: "Already reported" }]
 */
async function saveReport(report) {
	const now = Date.now();
	const text = (value) => ({ S: `${value ?? ""}` });
	const Item = {
		report_id: text(report.report_id),
		created_at: { N: `${now}` },
		expires_at: { N: `${Math.floor(now / 1000) + REPORT_TTL}` },
		game_id: text(report.game_id),
		reporter: text(report.reporter),
		reporter_id: text(report.reporter_id),
		reported: text(report.reported),
		reported_id: text(report.reported_id),
		reported_color: text(report.reported_color),
		reason: text(report.reason),
		note: text(report.note),
		messages: { S: JSON.stringify(report.messages) },
		...(report.message_at != null ? { message_at: { N: `${report.message_at}` } } : {})
	};
	const saved = await dbClient.conditional("putItem", { TableName: dbClient.REPORT_TABLE, Item, ConditionExpression: "attribute_not_exists(report_id)" });
	return saved === null ? { status: 409, message: "Already reported" } : { status: 200, message: "Report saved" };
}

/* ---------------------------------------------------------------- */
// List
/* ---------------------------------------------------------------- */
/**
 * @description The newest reports, names only
 * @return {[array]} reports [{ report_id, created_at, reason, note, game_id, reporter, reported, reported_color, message_at (null for a player),
 * messages: [{ color, at, text }] }, newest first, at most LISTED_REPORTS]
 */
async function listReports() {
	// shortcut: a Scan of the whole table, fine for a few thousand reports; add an index on created_at when it grows past that
	const items = [];
	for await (const page of pages(dbClient.connection, "scan", {
		TableName: dbClient.REPORT_TABLE,
		ProjectionExpression: PROJECTED.map((field) => `#${field}`).join(", "), // Aliased like the rest of db/, so a reserved word can't break the Scan
		ExpressionAttributeNames: Object.fromEntries(PROJECTED.map((field) => [`#${field}`, field]))
	})) {
		items.push(...(page.Items || []));
	}
	return items
		.sort((a, b) => Number(b.created_at.N) - Number(a.created_at.N))
		.slice(0, LISTED_REPORTS)
		.map((item) => ({
			report_id: item.report_id.S,
			created_at: Number(item.created_at.N),
			reason: item.reason.S,
			note: item.note?.S || "",
			game_id: item.game_id.S,
			reporter: item.reporter.S,
			reported: item.reported.S,
			reported_color: item.reported_color.S,
			message_at: item.message_at ? Number(item.message_at.N) : null,
			messages: JSON.parse(item.messages.S)
		}));
}

/* ---------------------------------------------------------------- */
// Delete (Delete my account)
/* ---------------------------------------------------------------- */
/**
 * @description Deletes every report a player made or that is about them, so their id & name leave report_db
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @throws when the table can't be read or a report can't be deleted, before the row is gone so Delete my account can run again
 */
async function deleteReportsOf(userId) {
	for await (const page of pages(dbClient.connection, "scan", { TableName: dbClient.REPORT_TABLE, ProjectionExpression: "report_id, reporter_id, reported_id" })) {
		for (const item of (page.Items || []).filter((report) => report.reporter_id?.S == userId || report.reported_id?.S == userId)) {
			await dbClient.connection.deleteItem({ TableName: dbClient.REPORT_TABLE, Key: { report_id: item.report_id } });
		}
	}
}


module.exports = { saveReport, listReports, deleteReportsOf };

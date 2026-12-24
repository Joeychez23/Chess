// THE REPORTS PAGE (/reports, ADMINS ONLY): A REPORT'S ROW, ITS MESSAGE LINES, THE EMPTY TEXT & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO reportRows' SOURCE IS RUN ON ITS OWN (AS livePage.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, HTML_WRITES, functionBody, strictFunction } = require("../helpers/source.js");

const source = readSrc("js/pages/reports/index.js");
const body = functionBody(source, "reportRows");
const reportRows = (reports) => strictFunction("reports", body)(reports);

const at = Date.UTC(2026, 10, 30, 14, 5);
const report = (fields) => ({
	report_id: "g1#w#3", created_at: at, reason: "abuse", note: "rude", game_id: "g1", reporter: "alice", reported: "bob", reported_color: "b", message_at: 3,
	messages: [{ color: "w", at: 1, text: "hi" }, { color: "b", at: 3, text: "<b>go away</b>" }, { color: "w", at: 4, text: "ok" }],
	...fields
});

test("a report row says who reported whom, the reason and when", () => {
	const [row] = reportRows([report()]);
	assert.equal(row.who, "alice reported bob");
	assert.equal(row.reason, "abuse");
	assert.equal(row.note, "rude");
	assert.equal(row.when, "2026-11-30 14:05 UTC");
});

test("a report's lines name the speaker and mark the reported message", () => {
	assert.deepEqual(reportRows([report()])[0].lines, ["alice: hi", "> bob: <b>go away</b>", "alice: ok"]);
});

test("a player report marks no line", () => {
	assert.deepEqual(reportRows([report({ message_at: null })])[0].lines, ["alice: hi", "bob: <b>go away</b>", "alice: ok"]);
});

test("an empty list shows No reports", async () => {
	assert.deepEqual(reportRows([]), []);
	assert.deepEqual(reportRows(undefined), []);
	for (const reports of [[], undefined]) {
		const noReports = { hidden: false, innerText: "Loading..." };
		const reportList = { children: ["old"], replaceChildren(...kids) { this.children = kids; } };
		const scope = { getReports: async () => ({ status: 200, reports }), ADMIN_URL: "/api/admin", noReports, reportList, reportRows, document: {}, window: {} };
		await strictFunction(...Object.keys(scope), `return (async () => {${functionBody(source, "loadReports")}\n})();`)(...Object.values(scope));
		assert.deepEqual([noReports.hidden, noReports.innerText, reportList.children], [false, "No reports.", []]);
	}
});

test("a report with no note or messages still makes a row", () => {
	const [row] = reportRows([report({ note: undefined, messages: undefined })]);
	assert.equal(row.note, "");
	assert.deepEqual(row.lines, []);
});

test("the page never writes server text as HTML", () => {
	assert.doesNotMatch(source, HTML_WRITES);
});

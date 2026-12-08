// THE PROFILE PAGE'S MARKUP (client/src/js/pages/profile/profile.html): THE NAME BESIDE THE RATING, THE BOXES' ORDER, THE CHART & SHOW ALL

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/profile/profile.html"), "utf8");
const tag = (id) => new RegExp(`<[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0] || "";
const at = (id) => html.indexOf(`id="${id}"`);

test("the name comes before the signed-in line, and the rating sits beside them", () => {
	assert.ok(at("profileTitle") < at("signedInAs"));
	assert.ok(at("signedInAs") < at("profileActions"));
	assert.ok(at("profileActions") < at("profileRating"));
	for (const id of ["signedInAs", "friendStatus", "profileRating"]) { assert.match(tag(id), /\bhidden\b/, id); }
});

test("the boxes run record, chart, recent games, gauntlets", () => {
	assert.ok(at("recordBox") < at("historyBox"));
	assert.ok(at("historyBox") < at("recentBox"));
	assert.ok(at("recentBox") < at("gauntletsBox"));
	assert.match(tag("gauntletsBox"), /\bhidden\b/);
});

test("recent games sits on walnut", () => {
	assert.match(tag("recentBox"), /\bboxWalnut\b/);
	assert.doesNotMatch(tag("recentBox"), /\bboxMaple\b/);
});

test("no box is numbered", () => {
	assert.ok(!html.includes("No. 0"));
});

test("the chart scales to its box and hides its drawing from screen readers", () => {
	const svg = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
	assert.match(svg, /viewBox="0 0 600 180"/);
	assert.match(svg, /preserveAspectRatio="none"/);
	assert.match(svg, /aria-hidden="true"/);
	assert.match(tag("ratingChart"), /role="img"/);
	assert.ok(at("ratingWash") < at("ratingLine"));
});

test("the record bars are hidden from screen readers, the counts under them say it", () => {
	assert.match(tag("friendBar"), /aria-hidden="true"/);
	assert.match(tag("aiBar"), /aria-hidden="true"/);
});

test("Show all says what it controls", () => {
	assert.match(tag("moreGames"), /aria-controls="recentList"/);
	assert.match(tag("moreGames"), /aria-expanded="false"/);
	assert.match(tag("moreGames"), /\bhidden\b/);
});

test("every id the page draws into is there once", () => {
	const ids = ["profileTitle", "signedInAs", "friendStatus", "profileActions", "challengeLink", "watchLink", "friendBtn", "blockBtn", "profileNote",
		"profileRating", "ratingNumber", "ratingCaption", "ratingTrend", "profileBoxes", "recordBox", "friendRow", "friendScore", "friendBar", "friendCounts",
		"aiRow", "aiScore", "aiBar", "aiCounts", "historyBox", "chartRange", "ratingChart", "ratingWash", "ratingLine", "chartTicks", "chartDot", "chartStart", "chartEnd",
		"chartTip", "chartText", "recentBox", "formStrip", "noRecent", "recentList", "moreGames", "gauntletsBox", "featuredWrap", "featuredCard",
		"recentGauntlets", "noGauntlets", "gauntletList"];
	for (const id of ids) { assert.equal(html.split(`id="${id}"`).length - 1, 1, id); }
	for (const gone of ["gauntletBox", "recentGauntletsBox", "friendRecord", "aiRecord"]) { assert.equal(at(gone), -1, gone); }
});

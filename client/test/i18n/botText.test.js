// THE BOTS' BIOS & LINES IN SPANISH (i18n/es/bots.json, READ THROUGH localBot IN i18n/bots.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { BOTS } = require("../../../server/utils/bots.js");
const SPANISH = require("../../src/js/i18n/es/bots.json");
const { localBot } = require("../../src/js/i18n/bots.js");

test("every bot has a Spanish bio and the same number of lines for each moment", () => {
	for (const [level, bot] of Object.entries(BOTS)) {
		const es = SPANISH[level];
		assert.ok(es && es.bio && es.bio.trim(), `${level} has no Spanish bio`);
		assert.deepEqual(Object.keys(es.lines).sort(), Object.keys(bot.lines).sort(), `${level} moments`);
		for (const [moment, lines] of Object.entries(bot.lines)) {
			assert.equal(es.lines[moment].length, lines.length, `${level} ${moment}`);
			for (const line of es.lines[moment]) assert.ok(line.trim(), `${level} ${moment} has an empty line`);
		}
	}
});

test("bios stay under 120 characters and lines under 80", () => {
	for (const [level, es] of Object.entries(SPANISH)) {
		assert.ok(es.bio.length <= 120, `${level} bio is ${es.bio.length} characters`);
		for (const [moment, lines] of Object.entries(es.lines)) {
			for (const line of lines) assert.ok(line.length <= 80, `${level} ${moment}: ${line}`);
		}
	}
});

test("a bot reads in Spanish with its own name, and English is untouched", () => {
	const bot = BOTS[600];
	const before = structuredClone(bot);
	const es = localBot(600, bot, "es");
	assert.equal(es.name, bot.name);
	assert.equal(es.bio, SPANISH[600].bio);
	assert.deepEqual(es.lines.start, SPANISH[600].lines.start);
	assert.equal(localBot(600, bot, "en"), bot);
	assert.deepEqual(localBot(9999, bot, "es"), bot);
	assert.deepEqual(bot, before, "the English bot was changed");
});

test("a moment the Spanish file lacks falls back to the English lines", () => {
	const bot = { name: "Test", bio: "English bio", lines: { start: ["Hi"], brandNew: ["New moment"] } };
	const es = localBot(600, bot, "es");
	assert.deepEqual(es.lines.brandNew, ["New moment"]);
	assert.deepEqual(es.lines.start, SPANISH[600].lines.start);
});

test("a bot that is not an object comes back unchanged", () => {
	assert.equal(localBot(600, undefined, "es"), undefined);
	assert.equal(localBot(600, null, "es"), null);
});

test("changing a Spanish bot leaves the Spanish file as it was", () => {
	const before = structuredClone(SPANISH);
	const es = localBot(600, BOTS[600], "es");
	for (const lines of Object.values(es.lines)) lines.push("X");
	es.lines.start[0] = "Y";
	assert.deepEqual(SPANISH, before);
	assert.deepEqual(localBot(600, BOTS[600], "es").lines.start, before[600].lines.start);
});

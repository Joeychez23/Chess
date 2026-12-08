// CREATE ACCOUNT'S USERNAME CHECK (username.js): THE SAME RULE AS THE INPUT'S pattern, minlength & maxlength, SAID IN WORDS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { USERNAME_HINT, usernameProblem } = require("../../src/js/pages/login/username.js");

test("the hint is the pinned text", () => {
	assert.equal(USERNAME_HINT, "3 to 20 letters, numbers, _ or -. Friends see it on invites and games.");
});

test("an empty username has no problem yet", () => {
	assert.equal(usernameProblem(""), null);
});

test("too short and too long are named", () => {
	assert.equal(usernameProblem("ab"), "At least 3 characters.");
	assert.equal(usernameProblem("a".repeat(21)), "20 characters at most.");
});

test("spaces and accented letters are not allowed", () => {
	assert.equal(usernameProblem("joe smith"), "Only letters, numbers, _ and -.");
	assert.equal(usernameProblem("josé"), "Only letters, numbers, _ and -.");
});

test("letters, numbers, _ and - pass, and spaces anywhere are refused like the browser's pattern", () => {
	assert.equal(usernameProblem("jo-e_9"), null);
	assert.equal(usernameProblem("  joe  "), "Only letters, numbers, _ and -."); // THE BROWSER'S pattern REFUSES SPACES TOO
});

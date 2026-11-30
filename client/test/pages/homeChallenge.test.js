// A PROFILE'S CHALLENGE BUTTON OPENS HOME AT /?challenge=<username>: HOME READS THE NAME FROM THE URL & FILLS ITS INVITE FORM WITH IT.
// HOME NEEDS ITS DOM AS IT LOADS, SO THE FUNCTION'S SOURCE IS RUN ON STUBS (AS homeCards.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const validateUsername = (username) => new Function("username", body("validateUsername"))(username);
const challengeName = (search) => new Function("search", "validateUsername", body("challengeName"))(search, validateUsername);

test("the name comes from ?challenge=, decoded", () => {
	assert.equal(challengeName("?challenge=Bob"), "Bob");
	assert.equal(challengeName("?x=1&challenge=Bob_2"), "Bob_2");
});

test("no name, or one no username could be, challenges nobody", () => {
	assert.equal(challengeName(""), null);
	assert.equal(challengeName("?challenge="), null);
	assert.equal(challengeName("?challenge=a%20b"), null);
	assert.equal(challengeName("?challenge=%3Cscript%3E"), null);
});

test("Home fills the invite form with it once it's drawn", () => {
	assert.match(source, /challengeFriend\(challenged\)/);
});

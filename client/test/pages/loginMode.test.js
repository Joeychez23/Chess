// ONE DOOR (mode.js): /login & /signup SHARE ONE PAGE; THE MODE PICKS THE FORM, TITLE, TABS & URL
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PATHS, TITLES, modeFromPath, pathFor, showMode } = require("../../src/js/pages/login/mode.js");

const stub = () => ({ hidden: false, textContent: "", setAttribute(k, v) { this[k] = v; } });
const page = () => ({
	forms: { signin: stub(), signup: stub(), forgot: stub() },
	title: stub(), lead: stub(), switcher: stub(),
	tabs: { signin: stub(), signup: stub() },
});
const t = (s) => "<" + s + ">";

test("paths and titles are the pinned values", () => {
	assert.deepEqual(PATHS, { signin: "/login", signup: "/signup" });
	assert.deepEqual(TITLES, { signin: "Sign In", signup: "Create Account", forgot: "Reset Password" });
});

test("the path picks the mode, signup with or without a trailing slash", () => {
	assert.equal(modeFromPath("/signup"), "signup");
	assert.equal(modeFromPath("/signup/"), "signup");
	assert.equal(modeFromPath("/Signup"), "signup");
	assert.equal(modeFromPath("/login"), "signin");
	assert.equal(modeFromPath("/"), "signin");
});

test("the mode's path keeps the query string", () => {
	assert.equal(pathFor("signup", "?returnTo=%2Fplay%2Fabc"), "/signup?returnTo=%2Fplay%2Fabc");
	assert.equal(pathFor("signin", ""), "/login");
});

test("create account shows only its form, its title and selects its tab", () => {
	const els = page();
	showMode("signup", els, t);
	assert.deepEqual([els.forms.signin.hidden, els.forms.signup.hidden, els.forms.forgot.hidden], [true, false, true]);
	assert.equal(els.title.textContent, "<Create Account>");
	assert.equal(els.tabs.signup["aria-selected"], "true");
	assert.equal(els.tabs.signin["aria-selected"], "false");
	assert.equal(els.lead.hidden, false);
	assert.equal(els.switcher.hidden, false);
});

test("reset password hides the lead and the switch, and sign in brings them back", () => {
	const els = page();
	showMode("forgot", els, t);
	assert.deepEqual([els.forms.signin.hidden, els.forms.signup.hidden, els.forms.forgot.hidden], [true, true, false]);
	assert.equal(els.lead.hidden, true);
	assert.equal(els.switcher.hidden, true);
	assert.equal(els.title.textContent, "<Reset Password>");
	showMode("signin", els, t);
	assert.deepEqual([els.forms.signin.hidden, els.forms.signup.hidden, els.forms.forgot.hidden], [false, true, true]);
	assert.equal(els.lead.hidden, false);
	assert.equal(els.switcher.hidden, false);
	assert.equal(els.title.textContent, "<Sign In>");
	assert.equal(els.tabs.signin["aria-selected"], "true");
	assert.equal(els.tabs.signup["aria-selected"], "false");
});

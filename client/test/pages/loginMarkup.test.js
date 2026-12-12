// THE ONE SIGN-IN PAGE: SIGN IN, CREATE ACCOUNT & RESET PASSWORD FORMS IN login.html, A TAB SWITCH BETWEEN THEM, signup.html GONE
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SRC, readSrc } = require("../helpers/source.js");

const dir = path.join(SRC, "js/pages/login");
const html = readSrc("js/pages/login/login.html");
const tag = (id) => { const m = new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`).exec(html); assert.ok(m, `#${id} exists`); return m[0]; };
const formBody = (id) => new RegExp(`<form\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</form>`).exec(html)[1];

test("the three forms are on the page, sign in shown and the other two hidden", () => {
	for (const id of ["loginForm", "signupForm", "forgotForm"]) {
		assert.match(tag(id), /^<form\b[^>]*\bclass="box authForm"/, id); // box: ARROW-KEY NAVIGATION IN boxNav.js
	}
	assert.doesNotMatch(tag("loginForm"), /\shidden\b/);
	assert.match(tag("signupForm"), /\shidden\b/);
	assert.match(tag("forgotForm"), /\shidden\b/);
});

test("each field keeps its name and autocomplete on the right input", () => {
	const inputs = {
		loginForm: { loginEmail: ["email", "email"], loginPassword: ["password", "current-password"] },
		forgotForm: { forgotEmail: ["email", "email"] },
		signupForm: {
			signupEmail: ["email", "email"], signupPassword: ["password", "new-password"], signupScreenname: ["screenname", "username"],
			signupFirstName: ["first_name", "given-name"], signupLastName: ["last_name", "family-name"],
		},
	};
	for (const [form, fields] of Object.entries(inputs)) {
		const body = formBody(form);
		for (const [id, [name, autocomplete]] of Object.entries(fields)) {
			const input = new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`).exec(body);
			assert.ok(input, `#${id} is inside #${form}`);
			assert.match(input[0], new RegExp(`\\bname="${name}"`), id);
			assert.match(input[0], new RegExp(`\\bautocomplete="${autocomplete}"`), id);
		}
	}
	const user = tag("signupScreenname");
	for (const attr of ['minlength="3"', 'maxlength="20"', 'pattern="[A-Za-z0-9_\\-]+"', "required", 'aria-describedby="usernameMsg"']) assert.ok(user.includes(attr), attr);
});

test("the switch sits inside the hero, so the arrow keys reach it", () => {
	const hero = /<section\b[^>]*\bclass="[^"]*\bhero\b[^"]*"[^>]*>([\s\S]*?)<\/section>/.exec(html); // boxNav.js STOPS ON .hero & .box ONLY
	assert.ok(hero, "the hero section exists");
	assert.match(hero[1], /<div\b[^>]*\bid="authSwitch"/);
});

test("the switch is a tablist of two tabs, each naming a form on the page", () => {
	assert.match(tag("authSwitch"), /\brole="tablist"/);
	const sw = /<div\b[^>]*\bid="authSwitch"[^>]*>([\s\S]*?)<\/div>/.exec(html)[1];
	const tabs = sw.match(/<button\b[^>]*\brole="tab"[^>]*>/g) || [];
	assert.equal(tabs.length, 2);
	for (const t of tabs) {
		const controls = /\baria-controls="([^"]+)"/.exec(t)[1];
		assert.match(tag(controls), /^<form\b/, controls);
	}
	assert.match(tag("tabSignin"), /aria-selected="true"/);
	assert.match(tag("tabSignup"), /aria-selected="false"/);
});

test("the forgot link, back button, username message and name preview exist", () => {
	for (const id of ["forgotLink", "forgotBack", "usernameMsg", "nameTagInitial", "nameTagName"]) tag(id);
});

test("the two tabbed forms are tabpanels named by their tabs, and each note is a live status", () => {
	assert.match(tag("loginForm"), /\brole="tabpanel"[^>]*\baria-labelledby="tabSignin"/);
	assert.match(tag("signupForm"), /\brole="tabpanel"[^>]*\baria-labelledby="tabSignup"/);
	for (const id of ["loginNote", "forgotNote", "signupNote"]) {
		assert.match(tag(id), /\brole="status"/, id);
		assert.match(tag(id), /\baria-live="polite"/, id);
	}
});

test("the old page's leftovers are gone", () => {
	for (const text of ["No. 0", "Your account", "Auth0", "keepReturnTo", "Already have an account"]) assert.ok(!html.includes(text), text);
});

test("signup.html no longer exists", () => {
	assert.equal(fs.existsSync(path.join(dir, "signup.html")), false);
});

/*
 *  siteBar.test.js  --  chess server tests
 *	The site bar on every regular page (client/src/js/pages/<page>/*.html): its links, the account link & the current page
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const pages = path.join(__dirname, "../../../client/src/js/pages");
const FOLDERS = { signup: "login", privacy: "legal", terms: "legal", licenses: "legal" };
const read = (page) => fs.readFileSync(path.join(pages, FOLDERS[page] || page, `${page}.html`), "utf8");

const SIGNED_IN = ["home", "join", "leaderboard", "live", "profile", "reports", "settings"];
const SIGNED_OUT = ["guest", "login", "signup", "privacy", "terms", "licenses", "unsubscribe"];
const bar = (page) => (read(page).match(/<header class="siteBar">([\s\S]*?)<\/header>/) || [])[1];
const siteLinks = (page) => [...bar(page).match(/<nav class="siteLinks" aria-label="Site">([\s\S]*?)<\/nav>/)[1].matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);

describe("the site bar", () => {
	test("every regular page has the site bar", () => {
		for (const page of [...SIGNED_IN, ...SIGNED_OUT]) {
			const html = read(page);
			assert.equal(html.match(/<header class="siteBar">/g)?.length, 1, page);
			assert.match(html, /<body[^>]*>\s*<header class="siteBar">/, `${page}: the bar is the first thing in <body>`);
			assert.match(bar(page), /^\s*<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer">/, page);
			assert.match(html, /<\/header>\s*<nav id="menuContainer" aria-label="Menu">/, page);
			assert.match(bar(page), /<a class="siteMark" href="\/"( aria-current="page")?>Chess<\/a>/, page);
		}
	});

	test("signed-in pages link Puzzles, Analysis, Watch and Leaderboard", () => {
		for (const page of SIGNED_IN) {
			assert.deepEqual(siteLinks(page), ["/puzzles", "/analysis", "/live", "/leaderboard"], page);
			assert.match(bar(page), /<a class="siteAccount" id="menuProfile" href="\/settings">Profile<\/a>/, page);
		}
	});

	test("signed-out pages link Puzzles and Analysis", () => {
		for (const page of SIGNED_OUT) { assert.deepEqual(siteLinks(page), ["/puzzles", "/analysis"], page); }
		assert.match(bar("guest"), /<a class="siteAccount" href="\/login">Log in<\/a>/);
		for (const page of SIGNED_OUT.filter((p) => p !== "guest")) { assert.doesNotMatch(read(page), /siteAccount/, page); }
	});

	test("the current page is marked", () => {
		assert.match(bar("leaderboard"), /<a href="\/leaderboard" aria-current="page">Leaderboard<\/a>/);
		assert.match(bar("live"), /<a href="\/live" aria-current="page">Watch<\/a>/);
		assert.match(bar("home"), /<a class="siteMark" href="\/" aria-current="page">Chess<\/a>/);
		const marks = { leaderboard: 1, live: 1, home: 1 };
		for (const page of [...SIGNED_IN, ...SIGNED_OUT]) {
			assert.equal(read(page).match(/aria-current/g)?.length ?? 0, marks[page] ?? 0, page);
		}
	});

	test("the board page has no site bar", () => {
		assert.doesNotMatch(read("play"), /siteBar/);
	});

	test("no page has two menuProfile ids", () => {
		for (const page of [...SIGNED_IN, ...SIGNED_OUT, "play"]) {
			assert.ok((read(page).match(/id="menuProfile"/g)?.length ?? 0) <= 1, page);
		}
	});
});

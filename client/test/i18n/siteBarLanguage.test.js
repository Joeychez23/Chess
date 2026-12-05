/*
 *  siteBarLanguage.test.js  --  chess frontend
 *	Site bar language
 *	Every string the site bar & the menu foot print has its Spanish, and the shortcut hints keep their letters
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const { SITE_BAR_STRINGS } = require("../../src/js/pages/utils/siteBar.js");
const pages = require("../../src/js/i18n/es/pages.json");
const STAYS_ENGLISH = new Set(["Chess"]); // BRAND, AS IN coverage.test.js

test("every site bar string and Signing out has a Spanish key", () => {
	for (const text of [...SITE_BAR_STRINGS, "Signing out"]) {
		if (STAYS_ENGLISH.has(text)) continue;
		assert.ok(Object.hasOwn(pages, text), `missing: ${text}`);
	}
});

test("the shortcut hints keep their key letters", () => {
	const letters = (s) => s.replace(/^[^:]*:/, "").match(/\b[A-Z]\b(?= [A-ZÁ-Úa-zá-ú])|\b[GHPALRS]\b/g).join("");
	for (const text of SITE_BAR_STRINGS.filter((s) => s.startsWith("Shortcuts:"))) {
		assert.equal(letters(pages[text]), letters(text));
	}
});

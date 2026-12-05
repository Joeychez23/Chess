/*
 *  siteBarSession.test.js  --  chess server tests
 *	The site bar's Profile link once the session is known (client/src/js/pages/utils/siteBarSession.js), with a stand-in document
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { fillSiteBar } = require("../../../client/src/js/pages/utils/siteBarSession.js");

function fakeDoc(withLink = true) {
	const link = { href: "/settings", attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
	return { link, getElementById: (id) => (withLink && id === "menuProfile" ? link : null) };
}

describe("fillSiteBar", () => {
	test("points Profile at the player's public profile, encoded", () => {
		const doc = fakeDoc();
		fillSiteBar({ username: "a b/ñ" }, doc, "/");
		assert.equal(doc.link.href, "/u/a%20b%2F%C3%B1");
		assert.equal(doc.link.attributes["aria-current"], undefined);
	});

	test("marks Profile current on the player's own profile", () => {
		const doc = fakeDoc();
		fillSiteBar({ username: "José" }, doc, "/u/Jos%C3%A9");
		assert.equal(doc.link.attributes["aria-current"], "page");
	});

	test("marks Profile current whatever the case or a trailing slash", () => {
		for (const path of ["/u/joe", "/u/JOE/", "/u/Joe"]) {
			const doc = fakeDoc();
			fillSiteBar({ username: "Joe" }, doc, path);
			assert.equal(doc.link.attributes["aria-current"], "page", path);
		}
	});

	test("leaves Profile unmarked on another player's profile", () => {
		const doc = fakeDoc();
		fillSiteBar({ username: "ana" }, doc, "/u/bob");
		assert.equal(doc.link.href, "/u/ana");
		assert.equal(doc.link.attributes["aria-current"], undefined);
	});

	test("does nothing without a username or without the link", () => {
		const doc = fakeDoc();
		fillSiteBar({ screenname: "x" }, doc, "/u/x");
		fillSiteBar(null, doc, "/");
		assert.equal(doc.link.href, "/settings");
		assert.deepEqual(doc.link.attributes, {});
		assert.doesNotThrow(() => fillSiteBar({ username: "ana" }, fakeDoc(false), "/u/ana"));
	});
});

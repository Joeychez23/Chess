/*
 *  pages.js  --  chess server tests
 *	Page Stand-in
 *  The server tests don't build client/dist, so a page route's sendFile is stubbed for the file (or describe) that calls stubPages():
 *  it answers 200 and remembers which page it sent
 *
 */

const { before, after, beforeEach } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

const realSendFile = express.response.sendFile;

/**
 * @description Stubs sendFile before the tests & puts it back after them
 * @return {[object]} pages [{ sent: the page the last route sent this test (null = none), useRealPage(t): this test's routes send a real
 * stand-in page file through the real sendFile (its headers & caching), the stub comes back when the test ends }]
 */
function stubPages() {
	const pages = { sent: null, useRealPage };
	const stub = function (file) { pages.sent = path.basename(file); return this.status(200).end(); };
	before(() => { express.response.sendFile = stub; });
	after(() => { express.response.sendFile = realSendFile; });
	beforeEach(() => { pages.sent = null; });

	function useRealPage(t) {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
		const file = path.join(dir, "page.html");
		fs.writeFileSync(file, "<!doctype html>");
		express.response.sendFile = function (_, options, done) { return realSendFile.call(this, file, options, done); }; // THE REAL sendFile, ON A STAND-IN PAGE
		t.after(() => {
			express.response.sendFile = stub;
			fs.rmSync(dir, { recursive: true, force: true });
		});
	}

	return pages;
}

module.exports = { stubPages };

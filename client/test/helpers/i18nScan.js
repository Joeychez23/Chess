/*
 *  i18nScan.js  --  chess frontend tests
 *	What the translation scanners share: the files under a folder, & the texts that stay English by decision
 *
 */

const fs = require("node:fs");
const path = require("node:path");

const STAYS_ENGLISH = new Set(["Chess", "Chess Cards", "Elo"]);

/** Every file under dir whose name ends with ext, in readdir order, skipping any entry named in skip (a folder's whole tree) */
function walk(dir, ext, skip = []) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (skip.includes(entry.name)) { return []; }
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) { return walk(full, ext, skip); }
		return entry.name.endsWith(ext) ? [full] : [];
	});
}

module.exports = { STAYS_ENGLISH, walk };

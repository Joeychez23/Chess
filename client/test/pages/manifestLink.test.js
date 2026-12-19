/*
 *  manifestLink.test.js  --  client tests
 *	Every page links the web manifest: without it a Home Screen icon opens a browser tab, where iOS allows no push
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SRC } = require("../helpers/source.js");

const pages = path.join(SRC, "js/pages");

test("every page links /manifest.json", () => {
	const files = fs.readdirSync(pages).flatMap((dir) => fs.readdirSync(path.join(pages, dir)).filter((name) => name.endsWith(".html")).map((name) => path.join(pages, dir, name)));
	assert.ok(files.length >= 14);
	for (const file of files) {
		assert.match(fs.readFileSync(file, "utf8"), /<link rel="manifest" href="\/manifest\.json" \/>/, file);
	}
});

test("the manifest opens the site as an app, in any orientation", () => {
	const config = fs.readFileSync(path.join(__dirname, "../../webpack.config.js"), "utf8");
	assert.match(config, /display: 'standalone'/);
	assert.match(config, /orientation: 'any'/);
});

test("the manifest lists a 192 and a 512 icon from the assets domain, which Chrome needs before it offers Install", () => {
	const config = fs.readFileSync(path.join(__dirname, "../../webpack.config.js"), "utf8");
	assert.match(config, /icons: \[192, 512\]\.map\(\(size\) => \(\{ src: `\$\{ASSETS_URL\}\/images\/icon\/bishop-\$\{size\}\.png`, sizes: `\$\{size\}x\$\{size\}`/);
	assert.doesNotMatch(config, /webpack-pwa-manifest/); // IT ONLY TAKES LOCAL ICON FILES
});

test("every page draws under the iOS status bar when opened from the Home Screen", () => {
	const files = fs.readdirSync(pages).flatMap((dir) => fs.readdirSync(path.join(pages, dir)).filter((name) => name.endsWith(".html")).map((name) => path.join(pages, dir, name)));
	for (const file of files) {
		const html = fs.readFileSync(file, "utf8");
		assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" \/>/, file); // WITHOUT IT THE STATUS BAR IS AN OPAQUE STRIP OVER NO PAGE
		assert.match(html, /viewport-fit=cover/, file); // SO env(safe-area-inset-top) IS THE STATUS BAR'S HEIGHT
	}
});

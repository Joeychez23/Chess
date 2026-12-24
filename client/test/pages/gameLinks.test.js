// EVERY LINK THE CLIENT BUILDS TO A GAME'S PAGE (/play, /watch, /replay OR /analysis AND THE GAME'S ID) ENCODES THE ID
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { SRC, readSrc } = require("../helpers/source.js");

const LINK = /\/(?:play|watch|replay|analysis)\/(?:\$\{|["'`]\s*\+\s*)(.{0,60})/g; // `/play/${id}` OR "/play/" + id: WHAT COMES AFTER THE PATH

test("every built link to a game encodes the game's id", () => {
	const files = fs.readdirSync(`${SRC}/js`, { recursive: true }).filter((file) => file.endsWith(".js"));
	const links = files.flatMap((file) => [...readSrc(`js/${file}`).matchAll(LINK)].map(([, id]) => ({ file, id })));
	assert.ok(links.length > 10, `found only ${links.length} links: the pattern no longer matches how they are written`);
	assert.deepEqual(links.filter(({ id }) => !id.startsWith("encodeURIComponent(")), []);
});

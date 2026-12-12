/*
 *  html.js  --  chess frontend tests
 *	A page's markup as webpack builds it (lodash/template & the generated site bar), & a small tree from that well-formed markup:
 *	comments, <style> & <head> dropped, void tags close themselves. Two trees, as the tests had them: parseTree, & parseTreeWithText
 *	that also keeps each node's own text & treats svg's rect, path & circle as void
 *
 */

const assert = require("node:assert/strict");
const template = require("lodash/template");
const { readSrc } = require("./source.js");
const { siteBar, siteMenuFoot } = require("../../src/js/pages/utils/siteBar.js");

/** The page at client/src/<rel> as webpack builds it, signed in, with current as the site bar's current page */
const renderPage = (rel, current) => template(readSrc(rel))({ process, siteBar, siteMenuFoot, signedIn: true, current });

/** The markup with every comment dropped (until none is left: one pass can join the ends of two into a new <!--, CodeQL js/incomplete-multi-character-sanitization) & its <head> */
function bodyMarkup(source) {
	let text = source;
	let previous;
	do {
		previous = text;
		text = text.replace(/<!--[\s\S]*?-->/g, "");
	} while (text !== previous);
	return text.replace(/<head>[\s\S]*?<\/head>/, "");
}

/** The tree walk both parsers share: voids close themselves, a close tag climbs to its open one; withText adds each node's own text */
function build(source, voids, withText) {
	const text = bodyMarkup(source);
	const root = { tag: "#root", attrs: {}, children: [], parent: null, ...(withText && { text: "" }) };
	let node = root;
	let last = 0;
	for (const match of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const [whole, close, tag, rest] = match;
		if (withText) { node.text += text.slice(last, match.index); }
		last = match.index + whole.length;
		const name = tag.toLowerCase();
		if (close) {
			while (node !== root && node.tag !== name) { node = node.parent; }
			if (node !== root) { node = node.parent; }
			continue;
		}
		const attrs = {};
		for (const [, key, , value] of rest.matchAll(/([\w:-]+)(="([^"]*)")?/g)) { attrs[key] = value ?? ""; }
		const el = { tag: name, attrs, children: [], parent: node, ...(withText && { text: "" }) };
		node.children.push(el);
		if (!voids.has(name) && !rest.trim().endsWith("/")) { node = el; }
	}
	return root;
}

const VOID = new Set(["meta", "link", "input", "br", "img", "hr"]);
const VOID_SVG = new Set([...VOID, "rect", "path", "circle"]);

/** The tree: { tag, attrs, children, parent } */
const parseTree = (source) => build(source, VOID, false);

/** The tree with each node's own text (not its children's) in text, svg's rect, path & circle void too */
const parseTreeWithText = (source) => build(source, VOID_SVG, true);

/** Every node under node, in document order */
const allNodes = (node, out = []) => { for (const c of node.children) { out.push(c); allNodes(c, out); } return out; };

/** A node's text with its children's, from parseTreeWithText */
const textOf = (el) => el.text + el.children.map(textOf).join("");

/** A node's classes */
const classes = (el) => (el.attrs.class || "").split(/\s+/);

/** Whether ancestor holds el */
const inside = (el, ancestor) => { for (let p = el.parent; p; p = p.parent) { if (p === ancestor) { return true; } } return false; };

/** Lookups by id over a node list: byId(id) every node with it, one(id) the one node, asserted alone */
function idLookups(els) {
	const byId = (id) => els.filter((el) => el.attrs.id === id);
	const one = (id) => { const found = byId(id); assert.equal(found.length, 1, id); return found[0]; };
	return { byId, one };
}

module.exports = { renderPage, parseTree, parseTreeWithText, allNodes, textOf, classes, inside, idLookups };

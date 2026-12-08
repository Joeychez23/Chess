/*
 *  barInsets.test.js  --  chess frontend tests
 *	The board pages' bars in pixels (gameplay/layout/bars.js), for the pieces JavaScript places: the top bar, the phone's tab bar & the
 *	home indicator's inset the tab bar stands on
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");

/** A document whose body has these CSS variables, & a probe that reads this bottom inset */
function page(vars, inset = "0px") {
	const made = [];
	const doc = { body: { appendChild(node) { made.push(node); } }, createElement: () => ({ style: {} }) };
	const read = (node) => (node === doc.body ? { getPropertyValue: (name) => vars[name] || "" } : { paddingBottom: inset });
	return { doc, read, made };
}
const fresh = () => { delete require.cache[require.resolve("../../src/js/gameplay/layout/bars.js")]; return require("../../src/js/gameplay/layout/bars.js").barInsets; };

test("a page without the bar, and the 3D view, take nothing off the screen", () => {
	const { doc, read, made } = page({});
	assert.deepEqual(fresh()(doc, read), { top: 0, bottom: 0, safeBottom: 0 });
	const threeD = page({ "--bar-top": "0px", "--bar-bottom": "0px" }, "34px");
	assert.deepEqual(fresh()(threeD.doc, threeD.read), { top: 0, bottom: 0, safeBottom: 0 });
	assert.equal(made.length + threeD.made.length, 0, "no probe is made when there is no tab bar");
});

test("a wide 2D board page has the top bar only", () => {
	const { doc, read } = page({ "--bar-top": "57px", "--bar-bottom": "0px" }, "34px");
	assert.deepEqual(fresh()(doc, read), { top: 57, bottom: 0, safeBottom: 0 });
});

test("a phone has the tab bar too, standing on the home indicator's inset", () => {
	const { doc, read, made } = page({ "--bar-top": "57px", "--bar-bottom": "57px" }, "34px");
	const barInsets = fresh();
	assert.deepEqual(barInsets(doc, read), { top: 57, bottom: 57, safeBottom: 34 });
	barInsets(doc, read);
	assert.equal(made.length, 1, "one probe, made once");
	assert.match(made[0].style.cssText, /padding-bottom: env\(safe-area-inset-bottom, 0px\)/);
});

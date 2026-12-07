/*
 *  confirmPress.test.js  --  chess frontend tests
 *	Two Press Confirm (pages/utils/confirm.js): closing a menu puts back only a button inside it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");

test("closing something unasks only a button inside it, so a click outside the menu can't reset the puzzle panel's Forfeit", async () => {
	const { confirmPress, disarmConfirm } = await import("../../src/js/pages/utils/confirm.js");
	const forfeit = { textContent: "Forfeit" };
	assert.equal(confirmPress(forfeit), false);
	assert.notEqual(forfeit.textContent, "Forfeit");
	disarmConfirm((btn) => btn !== forfeit); // THE MENU CLOSING, FORFEIT ISN'T IN IT
	assert.notEqual(forfeit.textContent, "Forfeit");
	assert.equal(confirmPress(forfeit), true); // THE SECOND PRESS STILL ACTS
	assert.equal(forfeit.textContent, "Forfeit");
	confirmPress(forfeit);
	disarmConfirm((btn) => btn === forfeit); // WHAT'S CLOSING HOLDS IT
	assert.equal(forfeit.textContent, "Forfeit");
	confirmPress(forfeit);
	disarmConfirm(); // NO SCOPE: ANY BUTTON (THE GAME ENDED)
	assert.equal(forfeit.textContent, "Forfeit");
});

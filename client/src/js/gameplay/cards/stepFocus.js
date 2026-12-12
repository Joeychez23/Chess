/*
 *  stepFocus.js  --  chess frontend
 *	How the arrow keys walk a list: the Chess Cards hand and glowing squares (select.js) and the promotion cards (three/cardLayout.js
 *	nextCard). Imports nothing, so input/keys.js loads it eagerly without loading select.js.
 *
 */

/**
 * @description The arrows step through a list (the hand, or the squares that glow) and stop at its ends. Nothing
 * focused yet: the first.
 * @param  {[number]} count [the list's length]
 * @param  {[number|null]} index [the focused one]
 * @param  {[string]} key [a KeyboardEvent.key]
 * @return {[number|null]} index [null for an empty list; index itself for other keys]
 */
function stepFocus(count, index, key) {
	if (!count) { return null; }
	const isBack = key === "ArrowUp" || key === "ArrowLeft";
	const isOn = key === "ArrowDown" || key === "ArrowRight";
	if (!isBack && !isOn) { return index; }
	if (index === null || index === undefined) { return 0; }
	return Math.min(count - 1, Math.max(0, index + (isOn ? 1 : -1)));
}

module.exports = { stepFocus };

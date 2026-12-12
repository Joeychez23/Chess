// A tap or a drag: the pointer's press-to-release threshold (pointer/index.js, pointer.cards.js). No imports

/**
 * @description Whether a press & its release were a tap rather than a drag
 * @param  {[object]} press [{ x, y } in screen pixels]
 * @param  {[object]} release [{ x, y }]
 * @param  {[string]} type [the pointer type: mouse, pen or touch]
 * @return {[boolean]}
 */
export function isTap(press, release, type) {
	// Fingers wobble more than a mouse or a pen, so touch gets a wider margin.
	return Math.hypot(release.x - press.x, release.y - press.y) < (type === "touch" ? 10 : 4);
}

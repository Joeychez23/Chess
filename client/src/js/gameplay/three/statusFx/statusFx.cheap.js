// The status frame's cheap switch (statusFx/index.js re-exports SLOW_MS & decideCheap): decided once a mount from the phone profile,
// then turned on if the frame rate collapses while the effects animate. index.js applies a switch (the effects hear it, the bloom follows)

// A median frame slower than this (under 20 fps while the frame asks for FX_FPS) is a collapse
export const SLOW_MS = 50;
// How long a collapse must last
const WINDOW_MS = 2000;
// A window decides from at least 8 gaps; a gap over 1 s is a hidden tab or a stall, not a frame rate
const MIN_GAPS = 8;
const MAX_GAP_MS = 1000;
// The window's frame gaps, preallocated: no per-frame allocation
const gaps = new Float64Array(512);
// null until the first status of a mount decides it
let cheap = null;
let gapCount = 0;
let gapStart = null;

/**
 * @description Whether the effects use their cheap look: on the phone profile, or when the median frame of a timed window is slower
 * than SLOW_MS
 * @param  {[object]} o [{ coarse: (pointer: coarse) matches, frameMs: the median frame in ms, null/undefined: not timed }]
 * @return {[boolean]}
 */
export function decideCheap({ coarse, frameMs }) {
	return Boolean(coarse) || (frameMs != null && frameMs > SLOW_MS);
}

/**
 * @description The switch now: null until a mount's first status decides it
 * @return {[boolean|null]}
 */
export const cheapNow = () => cheap;

/**
 * @description Sets the switch
 * @param  {[boolean]} on
 * @return {[boolean]} false when it already was so (nothing to apply)
 */
export function switchCheap(on) {
	if (on === cheap) { return false; }
	cheap = on;
	return true;
}

/**
 * @description One frame gap while the effects ask for frames; a window of 2 s and 8 gaps (or a full buffer) decides. It only ever turns
 * cheap on: it backs off only on the next mount (no flip-flopping)
 * @param  {[number]} gap [ms since the last frame]
 * @param  {[number]} now [the frame's time, ms]
 * @param  {[function]} apply [(on): index.js's switch, when a window decides]
 */
export function timeFrame(gap, now, apply) {
	if (cheap) { return; }
	// A hidden tab or a stall: start a fresh window, so a few janky frames on return can't decide it
	if (gap > MAX_GAP_MS) {
		resetWindow();
		return;
	}
	if (gapStart === null) { gapStart = now; }
	gaps[gapCount++] = gap;
	if ((now - gapStart < WINDOW_MS || gapCount < MIN_GAPS) && gapCount < gaps.length) { return; }
	const sorted = gaps.subarray(0, gapCount).sort();
	apply(decideCheap({ coarse: false, frameMs: sorted[gapCount >> 1] }));
	resetWindow();
}

/**
 * @description Drops the window's gaps (the effects stopped asking for frames, or a stall)
 */
export function resetWindow() {
	gapCount = 0;
	gapStart = null;
}

/**
 * @description The next mount decides cheap again
 */
export function resetCheap() {
	cheap = null;
	resetWindow();
}

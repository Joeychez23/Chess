// Shaken's timing & cage layout, shared by the cages (shaken.js) and the strike flash (shakenFlash.js). A leaf: it imports no effect
import { CELL_SIZE } from "../../constants.js";

// Seconds between bolt strikes (the cages take turns)
export const STRIKE_SECONDS = 1;
// Seconds a strike's flash takes to fade
export const FLASH_SECONDS = 0.25;
// Seconds a bursting cage plays: it swells and fades
export const BURST_SECONDS = 0.45;
// A cage's height on the board (world units) at 1-2 cages: about 32 px from the Chess Cards opening camera on a
// 1440x900 window (it was 0.32, about 24 px)
export const CAGE_HEIGHT = CELL_SIZE * 0.44;
// Cages side by side, in cage sizes from one's middle to the next's
export const CAGE_SPACING = 0.9;
// How far over the piece's top the cages float (piece units)
export const CAGE_LIFT = 0.1;
// A row of cages is never wider than this, so the row stays over its own square
const ROW_MAX_WIDTH = CELL_SIZE * 0.95;
// A cage's width in cage sizes: the bolts bow out 0.48 either side, the halo dots 0.08 more
const CAGE_WIDTH = 1.12;
// Cages drawn at most: a longer Shaken still shows 3, the hover text has the number
const MAX_CAGES = 3;
// Side branches a strike throws off, 2 jagged steps each: the same geometry and draw call as the bolts, shown by its draw range
export const STRIKE_FORKS = 4;
// Seconds a strike's forks last (under FLASH_SECONDS: they flicker out first)
export const FORK_S = 0.12;

/**
 * @description How many cages Shaken shows: one per turn left, up to MAX_CAGES, and one for a permanent status (left null)
 * @param  {[number|null]} left
 * @return {[number]}
 */
export function cageCount(left) {
	return left === null || left === undefined ? 1 : Math.min(MAX_CAGES, Math.max(0, left));
}

/**
 * @description A bolt strike's flash, t seconds after it: 1 at the strike, down to 0 at FLASH_SECONDS, a straight fade
 * @param  {[number]} t
 * @return {[number]} 0..1
 */
export function flash(t) {
	return Math.max(0, 1 - t / FLASH_SECONDS);
}

/**
 * @description The cage row's layout for n cages: a cage's size (world units) and cage i's x off the row's middle (world units).
 * CAGE_HEIGHT until n cages would be wider than ROW_MAX_WIDTH, then smaller so they fit
 * @param  {[number]} n
 * @param  {[number]} i
 * @return {[object]} { size, x }
 */
export function cageLayout(n, i = 0) {
	const size = Math.min(CAGE_HEIGHT, ROW_MAX_WIDTH / (Math.max(0, n - 1) * CAGE_SPACING + CAGE_WIDTH));
	return { size, x: (i - (n - 1) / 2) * CAGE_SPACING * size };
}

/**
 * @description How many forks a cage draws t seconds after its strike: all STRIKE_FORKS until FORK_S (half, rounded up, when cheap), then none
 * @param  {[number]} t
 * @param  {[boolean]} cheap [opts.cheap]
 * @return {[number]}
 */
export function forks(t, cheap) {
	return t < FORK_S ? (cheap ? Math.ceil(STRIKE_FORKS / 2) : STRIKE_FORKS) : 0;
}

/**
 * @description A bursting cage's look t seconds in: it swells to 1.8 times its size and fades out by BURST_SECONDS
 * @param  {[number]} t
 * @return {[object]} { scale, opacity }
 */
export function burstLook(t) {
	const progress = Math.min(1, t / BURST_SECONDS);
	return { scale: 1 + 0.8 * progress, opacity: 1 - progress };
}


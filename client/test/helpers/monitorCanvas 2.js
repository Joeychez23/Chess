/*
 *  monitorCanvas.js  --  chess frontend test helper
 *	The terminal drawing tests' theme & recording 2D context, and the rectangle checks they share.
 *
 */

// EVERY COLOUR DIFFERENT, SO A TEST CAN TELL WHICH ONE A PART USED
const T = { id: "t", label: "Test", bg: "#000001", ink: "#000002", dim: "#000003", faint: "#000004", hot: "#000005", bar: "#000006", brand: "#000007", splash: "#000008", glow: false };
const testTheme = (over = {}) => ({ ...T, ...over });

// A 2D context that records every fillRect with the colour it used
function fakeCtx() {
	const calls = [];
	return { calls, fillStyle: "", fillRect(x, y, w, h) { calls.push({ x, y, w, h, color: this.fillStyle }); } };
}

const inside = (c, r) => c.x >= r.x && c.y >= r.y && c.x + c.w <= r.x + r.w && c.y + c.h <= r.y + r.h;
const whole = (c) => [c.x, c.y, c.w, c.h].every(Number.isInteger);
const overlaps = (c, r) => c.x < r.x + r.w && r.x < c.x + c.w && c.y < r.y + r.h && r.y < c.y + c.h;
const same = (c, r) => c.x === r.x && c.y === r.y && c.w === r.w && c.h === r.h;

module.exports = { testTheme, fakeCtx, inside, whole, overlaps, same };

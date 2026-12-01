/*
 *  rules.js  --  chess frontend
 *	Clock Rules
 *	The chess clocks' text, the running side's time & low time, for a friend game with a time control (#127). No DOM, the tests require it
 *
 */

const LOW_TIME_MS = 10000; // UNDER THIS: TENTHS, THE LOW-TIME COLOUR & ONE BEEP

/**
 * @description A clock's time as it's shown. Whole seconds round up above 10 s, so 5:00 shows for the first second, & tenths from 10.0 s down,
 * so the display never skips a second. A time that isn't a number shows 0
 * @param  {[number]} ms [time left, ms]
 * @return {[string]} text ["1:05:00", "5:00", "0:11", "0:10.0", "0:09.9", "0:00.0"]
 */
function clockText(ms) {
	ms = Number.isFinite(ms) ? Math.max(ms, 0) : 0;
	const pad = (n) => String(n).padStart(2, "0");
	if (ms <= LOW_TIME_MS) {
		const tenths = Math.ceil(ms / 100); // UP, LIKE THE SECONDS ABOVE: 0:11 -> 0:10.0 -> 0:09.9, & 0:00.0 ONLY AT ZERO
		return `0:${pad(Math.floor(tenths / 10))}.${tenths % 10}`;
	}
	const seconds = Math.ceil(ms / 1000);
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor(seconds / 60) % 60;
	return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
}

/**
 * @description Both clocks now: the running side less the time since the response, never below 0, the other as sent
 * @param  {[object]} clock [{ white_ms, black_ms, running: "w" | "b" | null }, from the server]
 * @param  {[number]} elapsedMs [ms since the response]
 * @return {[object]} { w, b } [ms left]
 */
function liveClocks(clock, elapsedMs) {
	const run = (side, ms) => clock.running == side ? Math.max(ms - elapsedMs, 0) : ms;
	return { w: run("w", clock.white_ms), b: run("b", clock.black_ms) };
}

/**
 * @description The clock stopped where it is now: both times as they show, neither running (the game ended)
 * @param  {[object]} clock [{ white_ms, black_ms, running: "w" | "b" | null }, from the server]
 * @param  {[number]} elapsedMs [ms since the response]
 * @return {[object]} clock [{ white_ms, black_ms, running: null }]
 */
function stoppedClock(clock, elapsedMs) {
	const live = liveClocks(clock, elapsedMs);
	return { white_ms: live.w, black_ms: live.b, running: null };
}

/**
 * @description Low time
 * @param  {[number]} ms [time left, ms]
 * @return {[boolean]} low [under LOW_TIME_MS]
 */
function isLow(ms) {
	return ms < LOW_TIME_MS;
}

module.exports = { LOW_TIME_MS, clockText, liveClocks, stoppedClock, isLow };

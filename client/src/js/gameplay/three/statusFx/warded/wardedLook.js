// Warded's timing & pulse, shared by the body (warded.js), the motes (wardedMotes.js) & the light (wardLight.js). A leaf: it imports nothing

export const PULSE_S = 2.4; // ONE GENTLE PULSE, SECONDS
export const RISE_S = 2.8; // A MOTE'S CLIMB FROM THE FOOT TO OVER THE TOP, SECONDS
export const BAND_S = 3.2; // ONE SHIMMER SWEEP UP THE PIECE (WITH A GAP BEFORE THE NEXT), SECONDS
export const MOTE_SIZE = 0.06; // PIECE UNITS ACROSS

/**
 * @description The pulse, 0 (at t 0) up to 1 (half a period) & back
 * @param  {[number]} t [seconds]
 * @return {[number]} 0..1
 */
export const pulse = (t) => (1 - Math.cos((2 * Math.PI * t) / PULSE_S)) / 2;

/**
 * @description Mote i of n at time t: how far up its climb (0 the foot, 1 the top) & how bright (in & out over the climb). The motes are spread evenly through the climb & loop
 * @param  {[number]} t [seconds]
 * @param  {[number]} i
 * @param  {[number]} n
 * @return {[object]} { h, a }
 */
export function mote(t, i, n) {
	const h = (t / RISE_S + i / n) % 1;
	return { h, a: Math.sin(Math.PI * h) };
}

/**
 * @description The shimmer band's height at time t, as a fraction of the piece (0 the foot, 1 the top): from under the foot up past the top over BAND_S, then again
 * @param  {[number]} t [seconds]
 * @return {[number]} -0.3..1.3
 */
export const bandY = (t) => -0.3 + 1.6 * ((t % BAND_S) / BAND_S);

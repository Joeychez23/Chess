/*
 *  delays.js  --  chess server
 *	Turn Email Timing (#84)
 *  How long a turn email waits & how often one may go. A leaf: socket.js keeps last-seen marks this long, notify/index.js sends by them
 *
 */

const TURN_EMAIL_DELAY = 15 * 60 * 1000; // ms AFTER A MOVE BEFORE ITS TURN EMAIL GOES
const TURN_EMAIL_GAP = 6 * 60 * 60 * 1000; // ms: AT MOST ONE TURN EMAIL PER GAME & PLAYER IN THIS TIME


module.exports = { TURN_EMAIL_DELAY, TURN_EMAIL_GAP };

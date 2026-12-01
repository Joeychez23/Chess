/*
 *  deadlines.js  --  chess server
 *	Deadline Warnings (#121)
 *  Every 10 minutes the server claims the friend games whose move deadline is near (the data service's due-games index hands each
 *  one out once, across restarts & overlapping polls) & warns the side to move through notify()
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const POLL_EVERY = 10 * 60 * 1000; // ms BETWEEN CLAIMS
const CLAIM_PAGE = 25; // THE MOST ONE CLAIM RETURNS, A FULL PAGE MEANS THERE MAY BE MORE
const MAX_PAGES = 20; // CLAIMS PER POLL AT MOST, SO A BROKEN ANSWER CAN'T LOOP

// REQUIRED ON FIRST USE, LIKE notify/index.js
const realDeps = {
	claimDueWarnings: (...args) => require("../../dataClient.js").claimDueWarnings(...args),
	notify: (...args) => require("./index.js").notify(...args),
};

/* ---------------------------------------------------------------- */
// Poll
/* ---------------------------------------------------------------- */
/**
 * @description Claims the due warnings & notifies each game's side to move. Never throws
 * @param  {[object]} deps [{ claimDueWarnings, notify }, fakes in tests]
 */
async function pollDeadlines(deps = realDeps) {
	try {
		for (let page = 0; page < MAX_PAGES; page++) {
			const response = await deps.claimDueWarnings(Math.floor(Date.now() / 1000));
			const games = response?.status == 200 && Array.isArray(response.games) ? response.games : [];
			// A PAGE AT A TIME (25 AUTH0 LOOKUPS AT MOST AT ONCE)
			await Promise.allSettled(games.map((game) => deps.notify("deadline", { toPlayerId: game.player_id, fromPlayerId: game.opponent_id, gameId: game.game_id, opponentName: game.opponent_name, moveDeadline: game.move_deadline })));
			if (games.length < CLAIM_PAGE) { return; }
		}
	} catch (err) {
		console.log(`Deadline warnings failed: ${err?.message}`);
	}
}

/**
 * @description Polls now & every 10 minutes. The timer is unref'd, so it never keeps the process up. Called from index.js's listen
 * @param  {[object]} deps [as pollDeadlines]
 * @return {[object]} timer [the interval, clearInterval stops it]
 */
function startDeadlineWarnings(deps = realDeps) {
	void pollDeadlines(deps);
	const timer = setInterval(() => void pollDeadlines(deps), POLL_EVERY);
	timer.unref?.();
	return timer;
}


module.exports = { startDeadlineWarnings, pollDeadlines, POLL_EVERY };

/*
 *  connection.js  --  chess frontend
 *	A Friend Game's Connection
 *	What a player's board (menu/index.js socketHandlers) & a spectator's (watch/index.js) do when the game's socket drops & comes back
 *
 */

const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { showStatus, retrying } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE & WHETHER A FAILED READ WAITS FOR ITS NEXT TRY
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)

const OFFLINE_POLL = 5000; // HOW OFTEN THE GAME IS READ WHILE THE SOCKET IS DOWN (ms)

/**
 * @description The socket's three connection handlers, a player's (menu/index.js socketHandlers) & a spectator's (watch/index.js): each says so in the message
 * area & marks the socket up or down, the next frame sends that to the 3D monitor (renderer/index.js). With it down nothing says a player
 * moved, forfeited or ran out of time, so the game is read every OFFLINE_POLL instead (#567). Not once the game is over, nor while a failed
 * read waits for its own next try
 * @param  {[function]} read [reads the game again]
 * @return {[object]} handlers [{ connectionLost, reconnected, connectionFailed }]
 */
export function connectionHandlers(read) {
	let poll = null;
	const setOffline = function (lost) { // true WHILE IT'S TRYING TO RECONNECT, OR WON'T WITHOUT A RELOAD
		game.offline = lost;
		game.refresh = true;
		clearInterval(poll);
		poll = lost ? setInterval(() => { if (!game.gameOver && !retrying("server")) { read(); } }, OFFLINE_POLL) : null;
	};
	return {
		connectionLost: function () { setOffline(true); showStatus("connection", t("Connection lost. Reconnecting…")); },
		reconnected: function () { setOffline(false); showStatus("connection", t("Reconnected"), 3000); },
		connectionFailed: function () { setOffline(true); showStatus("connection", t("Connection lost. Reload the page to reconnect.")); },
	};
}

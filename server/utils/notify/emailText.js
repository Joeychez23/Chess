/*
 *  emailText.js  --  chess server
 *	Notification Text
 *  The one line each event says (push uses it too) and the email built around it. Pure: no config, no I/O.
 *
 */

/* ---------------------------------------------------------------- */
// Line
/* ---------------------------------------------------------------- */
/**
 * @description The line for an event, plain text (the caller escapes it for HTML)
 * @param  {[string]} event ["invite", "turn" or "deadline"]
 * @param  {[object]} details [{ opponentName, hoursLeft: hours until the move deadline, deadline only }]
 * @return {[string]} line [e.g. "It's your move against Bob"]
 */
function notifyLine(event, { opponentName, hoursLeft } = {}) {
	const name = String(opponentName ?? "");
	if (event === "invite") { return `${name} invited you to a game`; }
	if (event === "deadline") {
		const hours = Math.round(hoursLeft);
		const left = !(hoursLeft >= 1) ? "less than an hour" : `about ${hours} ${hours === 1 ? "hour" : "hours"}`;
		return `Your move against ${name} runs out in ${left}`;
	}
	return `It's your move against ${name}`;
}

/* ---------------------------------------------------------------- */
// Email
/* ---------------------------------------------------------------- */
/**
 * @description Escapes text for HTML, attribute values included
 * @param  {[string]} value [text]
 * @return {[string]} escaped
 */
function escapeHtml(value) {
	return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
}

/**
 * @description The email for an event: the line as subject, then one "Open the game" link and the unsubscribe line
 * @param  {[string]} event ["invite", "turn" or "deadline"]
 * @param  {[object]} details [{ opponentName, gameUrl: the game, or Home for an invite, hoursLeft, unsubscribeUrl }]
 * @return {[object]} email [{ subject: no CR/LF, text, html: names & links escaped }]
 */
function emailFor(event, { opponentName, gameUrl, hoursLeft, unsubscribeUrl } = {}) {
	const line = notifyLine(event, { opponentName, hoursLeft });
	const subject = line.replace(/[\r\n]+/g, " "); // A NAME CAN'T START A NEW HEADER
	const text = `${line}\n\nOpen the game: ${gameUrl}\n\nTo stop these emails, unsubscribe: ${unsubscribeUrl}\n`;
	const html = `<p>${escapeHtml(line)}</p>\n<p><a href="${escapeHtml(gameUrl)}">Open the game</a></p>\n`
		+ `<p style="font-size:12px;color:#666">To stop these emails, <a href="${escapeHtml(unsubscribeUrl)}">unsubscribe</a>.</p>\n`;
	return { subject, text, html };
}


module.exports = { emailFor, notifyLine };

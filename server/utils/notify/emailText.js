/*
 *  emailText.js  --  chess server
 *	Notification Text
 *  The one line each event says (push uses it too) and the email built around it, in English or Spanish (#71). Pure: no config, no I/O.
 *
 */

/* ---------------------------------------------------------------- */
// Words
/* ---------------------------------------------------------------- */

const WORDS = {
	en: {
		invite: (name) => `${name} invited you to a game`,
		turn: (name) => `It's your move against ${name}`,
		deadline: (name, left) => `Your move against ${name} runs out in ${left}`,
		underAnHour: "less than an hour",
		about: (hours) => `about ${hours} ${hours === 1 ? "hour" : "hours"}`,
		open: "Open the game",
		stop: "To stop these emails",
		unsubscribe: "unsubscribe",
	},
	es: {
		invite: (name) => `${name} te invitó a una partida`,
		turn: (name) => `Te toca mover contra ${name}`,
		deadline: (name, left) => `Tu jugada contra ${name} vence en ${left}`,
		underAnHour: "menos de una hora",
		about: (hours) => `aproximadamente ${hours} ${hours === 1 ? "hora" : "horas"}`,
		open: "Abrir la partida",
		stop: "Para dejar de recibir estos correos",
		unsubscribe: "cancela la suscripción",
	},
};

/**
 * @description The words for a language, English for anything that isn't "es"
 * @param  {[string]} lang [the player's language setting]
 * @return {[object]} words [one of WORDS]
 */
function wordsFor(lang) {
	return lang === "es" ? WORDS.es : WORDS.en;
}

/* ---------------------------------------------------------------- */
// Line
/* ---------------------------------------------------------------- */
/**
 * @description The line for an event, plain text (the caller escapes it for HTML)
 * @param  {[string]} event ["invite", "turn" or "deadline"]
 * @param  {[object]} details [{ opponentName, hoursLeft: hours until the move deadline, deadline only, lang: "es" = Spanish, anything else English }]
 * @return {[string]} line [e.g. "It's your move against Bob", null for any other event]
 */
function notifyLine(event, { opponentName, hoursLeft, lang } = {}) {
	const name = String(opponentName ?? "");
	const words = wordsFor(lang);
	if (event === "invite") { return words.invite(name); }
	if (event === "turn") { return words.turn(name); }
	if (event === "deadline") { return words.deadline(name, !(hoursLeft >= 1) ? words.underAnHour : words.about(Math.round(hoursLeft))); }
	return null; // AN UNKNOWN EVENT SAYS NOTHING, IT IS NOT SENT AS A TURN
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
 * @param  {[object]} details [{ opponentName, gameUrl: the game, or Home for an invite, hoursLeft, unsubscribeUrl, lang: "es" = Spanish, anything else English }]
 * @return {[object]} email [{ subject: no CR/LF, text, html: names & links escaped }, null for an event with no line]
 */
function emailFor(event, { opponentName, gameUrl, hoursLeft, unsubscribeUrl, lang } = {}) {
	const words = wordsFor(lang);
	const line = notifyLine(event, { opponentName, hoursLeft, lang });
	if (line === null) { return null; }
	const subject = line.replace(/[\r\n]+/g, " "); // A NAME CAN'T START A NEW HEADER
	const text = `${line}\n\n${words.open}: ${gameUrl}\n\n${words.stop}, ${words.unsubscribe}: ${unsubscribeUrl}\n`;
	const html = `<p>${escapeHtml(line)}</p>\n<p><a href="${escapeHtml(gameUrl)}">${words.open}</a></p>\n`
		+ `<p style="font-size:12px;color:#666">${words.stop}, <a href="${escapeHtml(unsubscribeUrl)}">${words.unsubscribe}</a>.</p>\n`;
	return { subject, text, html };
}


module.exports = { emailFor, notifyLine };

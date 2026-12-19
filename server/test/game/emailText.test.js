/*
 *  emailText.test.js  --  chess server tests
 *	Notification Text (utils/notify/emailText.js)
 *  The line each event says, and the email built around it: the game link, the unsubscribe link, escaping
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { emailFor, notifyLine } = require("../../utils/notify/emailText.js");

const details = { opponentName: "Bob", gameUrl: "https://chess.test/play/game-1", hoursLeft: 11.6, unsubscribeUrl: "https://chess.test/unsubscribe?t=abc.def" };

test("an invite email names the inviter in its subject", () => {
	assert.equal(emailFor("invite", details).subject, "Bob invited you to a game");
	assert.equal(notifyLine("invite", details), "Bob invited you to a game");
});

test("a turn email: It's your move against Bob", () => {
	assert.equal(emailFor("turn", details).subject, "It's your move against Bob");
	assert.equal(notifyLine("turn", details), "It's your move against Bob");
});

test("an unknown or missing event has no line and no email", () => {
	for (const event of ["move", "", undefined, null, "Turn", "toString"]) {
		assert.equal(notifyLine(event, details), null, String(event));
		assert.equal(notifyLine(event, { ...details, lang: "es" }), null, String(event));
		assert.equal(emailFor(event, details), null, String(event));
	}
	assert.equal(notifyLine("turn", details), "It's your move against Bob");
});

test("a deadline email rounds the hours left", () => {
	assert.equal(emailFor("deadline", details).subject, "Your move against Bob runs out in about 12 hours");
	assert.equal(notifyLine("deadline", { opponentName: "Bob", hoursLeft: 1.2 }), "Your move against Bob runs out in about 1 hour");
	assert.equal(notifyLine("deadline", { opponentName: "Bob", hoursLeft: 0.4 }), "Your move against Bob runs out in less than an hour");
	assert.equal(notifyLine("deadline", { opponentName: "Bob", hoursLeft: 0 }), "Your move against Bob runs out in less than an hour");
});

test("both parts hold the game link and the unsubscribe link", () => {
	for (const event of ["invite", "turn", "deadline"]) {
		const { text, html } = emailFor(event, details);
		for (const part of [text, html]) {
			assert.ok(part.includes(details.gameUrl), `${event}: ${part}`);
			assert.ok(part.includes(details.unsubscribeUrl), `${event}: ${part}`);
			assert.ok(part.includes("Open the game"), `${event}: ${part}`);
		}
		assert.ok(text.includes(notifyLine(event, details)));
	}
});

test("a name with HTML is escaped in the HTML part and left as typed in the text part", () => {
	const { text, html, subject } = emailFor("turn", { ...details, opponentName: "<b>x</b>" });
	assert.ok(!html.includes("<b>x</b>"), html);
	assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"), html);
	assert.ok(text.includes("It's your move against <b>x</b>"), text);
	assert.equal(subject, "It's your move against <b>x</b>");
	const quoted = emailFor("turn", { ...details, gameUrl: "https://chess.test/play/\"onclick=x" }).html;
	assert.ok(!quoted.includes("\"onclick"), quoted);
});

test("a name with a line break cannot add a header to the subject", () => {
	for (const event of ["invite", "turn", "deadline"]) {
		const { subject } = emailFor(event, { ...details, opponentName: "Bob\r\nBcc: eve@evil.example\nX" });
		assert.ok(!/[\r\n]/.test(subject), JSON.stringify(subject));
	}
});

/* ---------------------------------------------------------------- */
// Spanish
/* ---------------------------------------------------------------- */

const ana = { ...details, opponentName: "Ana", lang: "es" };

test("in Spanish, each event's line names the other player", () => {
	assert.equal(notifyLine("invite", ana), "Ana te invitó a una partida");
	assert.equal(notifyLine("turn", ana), "Te toca mover contra Ana");
	assert.equal(emailFor("invite", ana).subject, "Ana te invitó a una partida");
	assert.equal(emailFor("turn", ana).subject, "Te toca mover contra Ana");
});

test("in Spanish, a deadline says less than an hour, 1 hour or the hours left", () => {
	assert.equal(notifyLine("deadline", { ...ana, hoursLeft: 0.5 }), "Tu jugada contra Ana vence en menos de una hora");
	assert.equal(notifyLine("deadline", { ...ana, hoursLeft: 1 }), "Tu jugada contra Ana vence en aproximadamente 1 hora");
	assert.equal(notifyLine("deadline", { ...ana, hoursLeft: 5 }), "Tu jugada contra Ana vence en aproximadamente 5 horas");
	assert.equal(emailFor("deadline", { ...ana, hoursLeft: 5 }).subject, "Tu jugada contra Ana vence en aproximadamente 5 horas");
});

test("a Spanish email's links read Abrir la partida and cancela la suscripción", () => {
	for (const event of ["invite", "turn", "deadline"]) {
		const { text, html } = emailFor(event, ana);
		assert.ok(text.includes(`Abrir la partida: ${details.gameUrl}`), text);
		assert.ok(text.includes(`Para dejar de recibir estos correos, cancela la suscripción: ${details.unsubscribeUrl}`), text);
		assert.ok(text.startsWith(notifyLine(event, ana)), text);
		assert.ok(html.includes(`<a href="${details.gameUrl}">Abrir la partida</a>`), html);
		assert.ok(html.includes(`<a href="${details.unsubscribeUrl}">cancela la suscripción</a>`), html);
		assert.ok(!/Open the game|unsubscribe<\/a>|To stop/.test(text + html), `${event}: English left`);
	}
});

test("a Spanish email escapes a name with HTML and strips a line break from the subject", () => {
	const { html, text, subject } = emailFor("turn", { ...ana, opponentName: "<b>x</b>" });
	assert.ok(!html.includes("<b>x</b>"), html);
	assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"), html);
	assert.ok(text.includes("Te toca mover contra <b>x</b>"), text);
	assert.equal(subject, "Te toca mover contra <b>x</b>");
	for (const event of ["invite", "turn", "deadline"]) {
		assert.ok(!/[\r\n]/.test(emailFor(event, { ...ana, opponentName: "Ana\r\nBcc: eve@evil.example\nX" }).subject), event);
	}
});

test("English, a missing language and an unlisted one give the same English text", () => {
	for (const event of ["invite", "turn", "deadline"]) {
		for (const hoursLeft of [0.5, 1, 5, 11.6]) {
			const english = emailFor(event, { ...details, hoursLeft });
			const line = notifyLine(event, { ...details, hoursLeft });
			for (const lang of ["en", undefined, "fr"]) {
				assert.deepEqual(emailFor(event, { ...details, hoursLeft, lang }), english, `${event} ${lang}`);
				assert.equal(notifyLine(event, { ...details, hoursLeft, lang }), line, `${event} ${lang}`);
			}
		}
	}
	assert.equal(emailFor("turn", details).text, "It's your move against Bob\n\nOpen the game: https://chess.test/play/game-1\n\nTo stop these emails, unsubscribe: https://chess.test/unsubscribe?t=abc.def\n");
});

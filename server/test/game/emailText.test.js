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
			assert.ok(part.includes("https://chess.test/play/game-1"), `${event}: ${part}`);
			assert.ok(part.includes("https://chess.test/unsubscribe?t=abc.def"), `${event}: ${part}`);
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

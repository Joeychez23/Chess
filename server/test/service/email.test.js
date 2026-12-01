/*
 *  email.test.js  --  chess server tests
 *	Sending Email (utils/notify/email.js)
 *  A fake SES client records the command; nothing reaches SES. Email is turned on per test through config
 *
 */

require("../helpers/env.js");
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { SendEmailCommand } = require("@aws-sdk/client-sesv2");
const config = require("../../config");
const email = require("../../utils/notify/email.js");

const FROM = "Chess <notify@chess.test>";
const TO = "bob@player.test";
const message = { to: TO, subject: "It's your move against Alice", text: "text part", html: "<p>html part</p>", unsubscribeUrl: "https://chess.test/unsubscribe?t=abc.def" };

let saved;
beforeEach(() => {
	saved = { emailFrom: config.emailFrom, notifySecret: config.notifySecret, emailEnabled: config.emailEnabled, send: email.timeouts.send };
	Object.assign(config, { emailFrom: FROM, notifySecret: "test-notify-secret-0123456789abcdef0123456789", emailEnabled: true });
});
afterEach(() => {
	Object.assign(config, { emailFrom: saved.emailFrom, notifySecret: saved.notifySecret, emailEnabled: saved.emailEnabled });
	email.timeouts.send = saved.send;
});

/**
 * @description A stand-in SES client that records each command and answers with answer()
 */
function fakeClient(answer = async () => ({ MessageId: "m-1" })) {
	const sent = [];
	return { sent, send: (command, options) => { sent.push({ command, options }); return answer(command, options); } };
}

/**
 * @description Every console.error line while run() goes
 */
async function logged(t, run) {
	const lines = [];
	t.mock.method(console, "error", (...args) => lines.push(args.join(" ")));
	t.mock.method(console, "log", (...args) => lines.push(args.join(" ")));
	t.mock.method(console, "warn", (...args) => lines.push(args.join(" ")));
	const result = await run();
	return { result, lines };
}

test("the send timeout is 5 seconds", () => {
	assert.equal(saved.send, 5000);
});

test("the message goes from EMAIL_FROM to the one address, with both parts", async () => {
	const client = fakeClient();
	assert.equal(await email.sendEmail(message, client), true);
	assert.equal(client.sent.length, 1);
	const { command, options } = client.sent[0];
	assert.ok(command instanceof SendEmailCommand);
	const input = command.input;
	assert.equal(input.FromEmailAddress, FROM);
	assert.deepEqual(input.Destination, { ToAddresses: [TO] });
	assert.equal(input.Content.Simple.Subject.Data, message.subject);
	assert.equal(input.Content.Simple.Body.Text.Data, "text part");
	assert.equal(input.Content.Simple.Body.Html.Data, "<p>html part</p>");
	for (const part of [input.Content.Simple.Subject, input.Content.Simple.Body.Text, input.Content.Simple.Body.Html]) { assert.equal(part.Charset, "UTF-8"); }
	assert.ok(options.abortSignal instanceof AbortSignal);
});

test("it carries List-Unsubscribe with the link and the one-click header", async () => {
	const client = fakeClient();
	await email.sendEmail(message, client);
	assert.deepEqual(client.sent[0].command.input.Content.Simple.Headers, [
		{ Name: "List-Unsubscribe", Value: "<https://chess.test/unsubscribe?t=abc.def>" },
		{ Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }
	]);
});

test("SES refusing or timing out answers false and logs no address", async (t) => {
	const refused = fakeClient(async () => {
		const err = new Error(`Email address is not verified. The following identities failed the check in region US-EAST-1: ${TO}`);
		err.name = "MessageRejected";
		throw err;
	});
	const first = await logged(t, () => email.sendEmail(message, refused));
	assert.equal(first.result, false);
	assert.equal(first.lines.length, 1);
	assert.ok(first.lines[0].includes("MessageRejected"), first.lines[0]);
	assert.ok(!first.lines[0].includes(TO) && !first.lines[0].includes("player.test"), first.lines[0]);

	email.timeouts.send = 30;
	const hangs = fakeClient(() => new Promise(() => {})); // IGNORES THE SIGNAL: THE TIMEOUT STILL ANSWERS
	const started = Date.now();
	const second = await logged(t, () => email.sendEmail(message, hangs));
	assert.equal(second.result, false);
	assert.ok(Date.now() - started < 1000);
	assert.equal(second.lines.length, 1);
	assert.ok(!second.lines[0].includes(TO));
	assert.ok(hangs.sent[0].options.abortSignal.aborted);
});

test("with email off nothing is sent and the answer is false", async () => {
	const client = fakeClient();
	config.emailEnabled = false;
	assert.equal(await email.sendEmail(message, client), false);
	config.emailEnabled = true;
	for (const to of ["", null, undefined]) { assert.equal(await email.sendEmail({ ...message, to }, client), false); }
	assert.equal(client.sent.length, 0);
});

test("a client that fails with nothing still answers false", async (t) => {
	const { result } = await logged(t, () => email.sendEmail(message, fakeClient(() => Promise.reject(undefined))));
	assert.equal(result, false);
});

test("a message with no unsubscribe link is not sent", async () => {
	const client = fakeClient();
	assert.equal(await email.sendEmail({ ...message, unsubscribeUrl: undefined }, client), false);
	assert.equal(client.sent.length, 0);
});

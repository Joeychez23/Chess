/*
 *  email.js  --  chess server
 *	Sending Email
 *  One notification email through SES (v2, simple content with List-Unsubscribe headers). The real client is made on the
 *  first send, never at require time; tests pass their own. Never throws, and never logs the address (SES errors can hold it).
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { SESv2Client, SendEmailCommand } = require("@aws-sdk/client-sesv2");
const config = require("../../config");

const timeouts = { send: 5000 }; // AN SES THAT TAKES LONGER IS TREATED AS DOWN

let sesClient = null;
const defaultClient = () => (sesClient ??= new SESv2Client({ region: config.sesRegion }));

/* ---------------------------------------------------------------- */
// Send
/* ---------------------------------------------------------------- */
/**
 * @description Sends one email from EMAIL_FROM, with List-Unsubscribe & one-click headers
 * @param  {[object]} message [{ to: one verified address, subject, text, html, unsubscribeUrl }]
 * @param  {[object]} client [an SESv2Client, or anything with send(command, { abortSignal })]
 * @return {[boolean]} sent [false with email off, no address, no unsubscribe link, SES refusing or timing out]
 */
async function sendEmail({ to, subject, text, html, unsubscribeUrl }, client) {
	if (!config.emailEnabled || !config.emailFrom || !to || !unsubscribeUrl) { return false; } // NO EMAIL WITHOUT ITS WAY OUT

	const signal = AbortSignal.timeout(timeouts.send);
	try {
		const command = new SendEmailCommand({
			FromEmailAddress: config.emailFrom,
			Destination: { ToAddresses: [to] },
			Content: {
				Simple: {
					Subject: { Data: subject, Charset: "UTF-8" },
					Body: { Text: { Data: text, Charset: "UTF-8" }, Html: { Data: html, Charset: "UTF-8" } },
					Headers: [
						{ Name: "List-Unsubscribe", Value: `<${unsubscribeUrl}>` },
						{ Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }
					]
				}
			}
		});
		const timedOut = new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
		await Promise.race([(client || defaultClient()).send(command, { abortSignal: signal }), timedOut]);
		return true;
	} catch (err) {
		console.error(`EMAIL send failed: ${err?.name}${err?.$metadata?.httpStatusCode ? ` ${err.$metadata.httpStatusCode}` : ""}`); // NAME & STATUS ONLY: THE MESSAGE CAN HOLD THE ADDRESS
		return false;
	}
}


module.exports = { timeouts, sendEmail };

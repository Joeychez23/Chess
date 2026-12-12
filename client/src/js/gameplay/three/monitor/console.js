/*
 *  console.js  --  chess frontend
 *	The Terminal's Console
 *	The typed input & what the Session window prints: a line run as a command (commands.js), the session's events recorded to the lines, the
 *	log & the mail, & the emptied console's one hint line. Made once per monitor (monitor.js), which owns the focus & the redraw.
 *	No DOM, no three.js & no timers here, so the tests load it in Node (through monitor.js, client/test/monitor/monitor-startAndConsole.test.js)
 *
 */

import { LINES_MAX, LOG_MAX, MAIL_MAX } from "./store.js";
import { INPUT_MAX, run } from "./commands.js";
import { t } from "../../../i18n/index.js";

const HINT = [t("Type help for commands."), "dim"]; // THE ONE LINE OF A BLANK OR EMPTIED CONSOLE

/**
 * @description Makes the console
 * @param  {[object]} deps [term (the kept state, changed in place), cmd ({ flipped, confirm }, what the commands keep), handlers (the monitor's),
 *                          data() the game data, now() ms, save() keeps the term, say(text) for the screen reader]
 * @return {[object]} { input, record, clear, drop, key }
 */
export function createConsole({ term, cmd, handlers, data, now, save, say }) {
	let input = "";

	const stamp = () => {
		const d = new Date(now());
		return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
	};

	// Runs the typed line
	function runInput() {
		if (!input) { return; }
		const line = input;
		input = "";
		term.lines = [...term.lines, ["> " + line, "dim"]];
		const reply = run(line, { data: data() || {}, handlers, term: cmd });
		term.lines = [...term.lines, ...reply].slice(-LINES_MAX);
		term.flipped = cmd.flipped;
		save();
		say(reply.map((l) => l[0]).join(" "));
	}

	return {
		/** @description What is typed so far */
		get input() { return input; },

		/**
		 * @description Prints a line, logs it & mails it when it has a kind; all capped
		 * @param  {[string]} text
		 * @param  {[string]} tone
		 * @param  {[string|null]} kind [a mail kind, events.js]
		 */
		record(text, tone, kind) {
			const time = stamp();
			term.lines = [...term.lines, [`${time} ${text}`, tone]].slice(-LINES_MAX);
			term.log = [...term.log, [time, text, tone]].slice(-LOG_MAX);
			if (kind) { term.mail = [...term.mail, { kind, at: time, text, read: false }].slice(-MAIL_MAX); }
		},

		/** @description Empties the console to its one hint line */
		clear() { term.lines = [HINT]; },

		/** @description The link dropped: the lines, the input & a waiting question all go */
		drop() {
			term.lines = [HINT];
			input = "";
			cmd.confirm = null;
		},

		/**
		 * @description A key while typing: a letter, erase, cancel (Control + C) or run (controls.js keyAction; a move is the monitor's)
		 * @param  {[object]} action
		 */
		key(action) {
			if (action.type === "char") { if (input.length < INPUT_MAX) { input += action.char; } }
			else if (action.type === "erase") { input = input.slice(0, -1); }
			else if (action.type === "cancel") { // CONTROL + C: THE LINE IS DROPPED & A QUESTION WAITING FOR ITS ANSWER WITH IT. WHAT WAS TYPED STAYS IN THE CONSOLE AS A LINE (NO ^C), KEPT UNTIL CLEARED
				if (input) {
					term.lines = [...term.lines, ["> " + input, "dim"]].slice(-LINES_MAX);
					save();
				}
				input = "";
				cmd.confirm = null;
				say(t("Cancelled."));
			}
			else { runInput(); }
		},
	};
}

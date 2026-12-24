/*
 *  monitorSpanish.test.js  --  chess frontend tests
 *	The monitor's Spanish (client/src/js/i18n/es/monitor.json): every text fits where its English fits, & the font draws all of it,
 *	the page texts the board windows share with 2D included.
 *	Run with npm run test:client
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const words = require("../../src/js/i18n/es/monitor.json");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { textWidth, drawable, ADVANCE } = require("../../src/js/gameplay/three/pixelFont.js");
const { FOOT, BAR } = require("../../src/js/gameplay/three/monitor/kit.js");
const { defaults } = require("../../src/js/gameplay/three/monitor/windows.js");
const { tabButtons } = require("../../src/js/gameplay/three/monitor/controls.js");
const { SCREEN } = require("../../src/js/gameplay/three/monitor/screens/index.js");
const { analysisPanel } = require("../helpers/monitorHarness.js");

const es = makeI18n({ lang: "es", words });
const en = makeI18n({ lang: "en" });

// SAMPLE VALUES FOR THE {slots}, THE SAME IN BOTH LANGUAGES: A 12-LETTER NAME (THE LONGEST THE BOOT KEEPS WHOLE), A TAG, A MOVE NUMBER...
const NAME = "W".repeat(12);
const VARS = { name: NAME, tag: "[REMOTE]", n: 99, move: "e2e4", from: "e2", to: "e4", count: 199, command: "help move", subject: "Reversal" };

// THE WIDTH EACH TEXT IS DRAWN IN (font pixels), FROM THE SCREENS' OWN CONSTANTS
const winW = (id) => defaults().find((w) => w.id === id).w;
const TITLE = (id) => winW(id) - 26; // kit.js chrome(): fitText(title, sw - 8), sw = w - 18
const TAB = FOOT.tabW - 10; // kit.js footer()
const CONSOLE = 250 - 2 * 6; // session.js DEFAULT_BOX.w - 2 * MARGIN
const EVENT = Math.min(CONSOLE - 6 * ADVANCE, 278 - 81 - 6); // AN EVENT LINE: THE CONSOLE AFTER ITS "12:01 " STAMP, & THE LOG'S ENTRY COLUMN (log.js W - COL.entry - 6)
const BOOT = 242; // boot.js BOOT_W
const FAULT = 426 - 2 * 113; // boot.js FAULT: TYPED AT x 113, KEPT AS CENTRED AS THE ENGLISH
const ADMIN_LINE = 206 - 2 * 6 - 28, ADMIN_NAME = 206 - 2 * 6 - 34; // admin.js W, PAD; draw()
const MAIL_ROW = 74 - 14, MAIL_REQ = 74 - 4, MAIL_ANSWER = 70 - 4, MAIL_PANE = 278 - 123, MAIL_REQUEST = 91 - 6 - 1; // mail.js ROW, REQ, buttons(), pane() (THE SUBJECT BAR HAS MORE ROOM THAN THE LIST ROW); "REQUEST" BEFORE THE DIVIDER AT x 91
const SYS_BTN = 119 - 4, SYS_SOUND = 119 - 24, SYS_DIAG = 84 - 4; // systems.js COL; sound carries its on box; diag's own width
const METER = 6 + 24 * 5 - 1 - 6 - 4; // systems.js draw(): right - PAD, less the 4 px between label & value
const READOUT = 122 - 9 - 6, GRAPH = 122 - 10, LAMP = 42 - 9 - 1; // systems.js SIDE: room, less the 6 px between label & value; the graph; a lamp's label before the next lamp
const LOG = { no: 39 - 9 - 1, time: 81 - 39 - 1, entry: 278 - 81 - 6, line: 278 - 9 - 6 }; // log.js COL & W
const DIAG = { text: 266 - 3 - 45, plate: 122 - 8 }; // diagnostics.js W, TEXT_X; the header plates
const THEME_BTN = 158 - 2 * 6 - 24; // theme.js W, PAD; the current theme carries the box
const PAGE_TAB = tabButtons("puzzle")[4].w - 10; // controls.js: the page window's wider tab; kit.js footer()
const firstBtn = (id) => SCREEN[id].buttons({ box: { w: winW(id) - 9 }, analysis: analysisPanel() })[0].w; // A BOARD WINDOW'S FIRST BUTTON AS DRAWN AT ITS START WIDTH, BESIDE THE SCROLL BAR
const STEP_BTN = firstBtn("analysis") - 4; // First, Back, Forward & Last share a row; kit.js btn() keeps 4
const LOOK_UP = firstBtn("explorer") - 24; // btn() keeps 24 for the on box
const PLAYED = winW("explorer") - 9 - 2 * 6 - 4 - textWidth("exd8=Q+  999.9K  33/33/34  "); // AFTER A LONG MOVE ON A REPLAY'S ROW, kit.js flow() & btn()

// [texts drawn on one row (their widths summed), width, gap between them]
const FIT = [
	...["SESSION", "LOG", "MAIL", "SYSTEMS"].map((k) => [[k], TAB]), // ALSO THE WINDOW TITLES, WHICH HAVE MORE ROOM
	[["DIAGNOSTICS"], Math.min(TITLE("diag"), DIAG.plate)], [["THEME"], TITLE("theme")], [["ADMIN CONTROL"], TITLE("admin")],
	[["TERMINAL 03 - READING ROOM"], BAR.w - 40],
	...["A fault has occurred.", "The session will resume shortly."].map((k) => [[k], FAULT]),
	...["Connecting to terminal 03.", "Connection established.", "Validating user.", "User: {name} [clearance: standard]", "User: {name} [clearance: none]", "Session opened.",
		"All activity is recorded.", "Session restored at move {n}."].map((k) => [[k], BOOT]),
	...["Type help for commands.", "Unknown command. Type help.", "Session closed. Type init.", "Watching only.", "board     print the board", "Prints the board as it stands.",
		"move e2e4 or just e2e4, Nf3", "Plays a move by squares or by name.", "moves     the moves so far", "Lists the moves of this session.", "status    whose turn it is",
		"Shows the move and whose turn it is.", "hint      request guidance", "Asks for guidance on a move.", "takeback  request a reversal", "Asks to take back the last move.",
		"draw      propose terms", "Proposes terms, or accepts them.", "resign    end the session", "Ends the session. Asks to confirm.", "init      open a new session",
		"Opens a new session once closed.", "flip      turn the printed board", "Turns the printed board around.", "clock     both players' time", "Shows both players' time.",
		"whoami    who is seated", "Shows who is seated.", "clear     wipe this window", "Wipes this window.", "explorer  openings from here", "Opens the opening explorer.", "Opens the log.", "Opens the mail.", "Opens the systems readout.",
		"Leaves the terminal.", "Lists the commands, or explains one.", "No moves yet.", "Move {n}. Awaiting {tag}.", "White: {name}", "Black: {name}", "Remote: {name}",
		"Usage: move e2e4", "Awaiting {tag}.", "Moves are made on the board here.", "Rejected: {move} is not legal.", "Example: {command}", "Also: log mail systems exit help [cmd]",
		"No guidance available.", "Guidance requested.", "Reversal not permitted.", "Reversal granted.", "Reversal requested.", "Terms not available.", "Terms accepted.",
		"Propose a draw? Type draw again to confirm.", "Terms sent.", "End the session? Type resign again to confirm.", "Session open. Type resign first.", "Rematch requested.",
		"No clock in this session.", "{name} [clearance: standard]", "GUEST [clearance: none]"].map((k) => [[k], CONSOLE]),
	...["Session closed.", "Notice: check.", "New session opened.", "Puzzle loaded.", "Asset lost.", "Moves taken back. Noted.", "Reversal granted. Noted.", "Line fault.", "Link restarted.",
		"{tag} proposes terms.", "Terms sent. {tag} declines.", "Terms sent to {tag}.", "{tag} requests a reversal.", "Guidance: {move}"].map((k) => [[k], EVENT]),
	[["[UNIT]"], EVENT], [["[REMOTE]"], EVENT], [["GUEST"], MAIL_PANE - 6 * ADVANCE], [["Player"], MAIL_PANE - 6 * ADVANCE],
	...["Reversal - under review", "Reversal - answer in Mail", "Reversal - granted. Noted.", "Reversal - press to request", "Reversal - not permitted", "End session - confirm?",
		"End session"].map((k) => [[k], ADMIN_LINE]),
	[["REQUEST"], Math.min(ADMIN_NAME, MAIL_REQUEST)], [["OVERRIDE"], ADMIN_NAME],
	...["LINK_UNSTABLE", "GUIDANCE_LIMIT_REACHED", "REVERSAL_NOT_PERMITTED", "No action required.", "Session may continue."].map((k) => [[k], DIAG.text]),
	[["FAULT CODES"], DIAG.plate],
	...["Slate / Amber", "Base", "Black on white", "Contrast: yellow", "Contrast: green"].map((k) => [[k], THEME_BTN]),
	[["NO."], LOG.no], [["TIME"], LOG.time], [["ENTRY"], LOG.entry], [["No entries yet."], LOG.line], [["{count} entries. Recording."], LOG.line],
	...["Check", "Asset lost", "Terms", "Reversal", "Guidance", "Line fault", "Notice"].map((k) => [[k], MAIL_ROW]),
	...["Guidance", "Reversal", "Terms"].map((k) => [[k], MAIL_REQ]), [["Accept"], MAIL_ANSWER], [["Decline"], MAIL_ANSWER],
	...["Respond below.", "Your king is attacked.", "One of yours was taken.", "Awaiting your answer.", "No longer open.", "Move {from} to {to}.", "No move on record.",
		"The session was kept.", "From: {name}", "To: {name}", "Re: {subject}", "No mail."].map((k) => [[k], MAIL_PANE]),
	[["Sound"], SYS_SOUND], [["Theme"], SYS_BTN], [["Administration"], SYS_BTN], [["Diagnostics"], SYS_DIAG],
	[["Core load", "busy"], METER], [["Core load", "idle"], METER], [["Move time"], METER - textWidth("0:00")],
	[["Session"], READOUT - textWidth("1:00:00")], [["Moves"], READOUT - textWidth("999")], [["Lost: unit"], READOUT - textWidth("15")], [["Lost: remote"], READOUT - textWidth("15")], [["Not available."], CONSOLE],
	[["Material", "even"], READOUT], [["Link", "down"], READOUT], [["Link", "stable"], READOUT], [["Record|recording", "saving"], READOUT], [["Record|recording", "idle"], READOUT],
	[["READOUT"], GRAPH], [["Evaluation"], GRAPH - textWidth("100%") - 4], [["Not available."], GRAPH], [["No signal."], GRAPH], [["Standing by."], GRAPH],
	[["LINK"], LAMP], [["REC"], LAMP], [["CHECK"], LAMP],
	[["PUZZLE"], Math.min(PAGE_TAB, TITLE("puzzle"))], [["ANALYSIS"], Math.min(PAGE_TAB, TITLE("analysis"))], [["EXPLORER"], Math.min(PAGE_TAB, TITLE("explorer"))],
	...["First", "Forward", "Last"].map((k) => [[k], STEP_BTN]), [["Look up"], LOOK_UP], [["played"], PLAYED],
];

// THE ENGLISH IS ALREADY CUT HERE (THE CONSOLE DROPS "...to confirm."); THE SPANISH IS WRITTEN TO FIT WHOLE
const CUT_IN_ENGLISH = new Set(["Propose a draw? Type draw again to confirm.", "End the session? Type resign again to confirm."]);

// NOT HELD TO A WIDTH, EACH WITH WHY
const EXEMPT = {
	"VERSION 4.02": "alone on the splash screen, right-aligned with the whole block to its left",
	"Opening: {name}": "the opening's name is any length; the console cuts it as it cuts the English",
	"Rejected: {reason}": "the reason comes from the game and is any length; cut like the English",
	"Lost: {name}": "systems.js cut() keeps the label and cuts the name; the lost line test checks the fallback names fit whole",
	"{result}. Session closed.": "the result comes from the game and is any length; cut like the English",
	"Propose to end the session as a draw.": "the mail body wraps (mail.js wrap)",
	"Close": "spoken only (the close box draws a cross)",
	"Console": "spoken only", "No output yet.": "spoken only", "Cancelled.": "spoken only", "{name} window. {text}": "spoken only", "{name} closed.": "spoken only",
	"Back, button": "spoken only", "{label}, tab, {n} of {total}": "spoken only", "{text}, selected": "spoken only", "{label}, button, {n} of {total}": "spoken only",
	"{text}, unavailable": "spoken only", "Session": "spoken only as a window name (its readout label is checked above)",
	"Log": "spoken only", "Mail": "spoken only", "Systems": "spoken only", "Administrative control": "spoken only", "Diagnostics.": "spoken only",
	"Theme. Current: {theme}.": "spoken only", "Request: {line}": "spoken only (the panel draws REQUEST and the line apart)", "Override: {line}": "spoken only",
	"Your terms: a draw. Accept sends them, Decline drops them.": "spoken only", "{count} messages, {unread} unread. {subject}.": "spoken only",
	"Link {link}, {moves} moves played, material {material}.": "spoken only",
	"Explorer": "spoken only", "Less depth": "spoken only (the button draws -)", "More depth": "spoken only (the button draws +)",
	"Waiting for the puzzle.": "the board windows wrap their text (kit.js wrapText)", "Waiting for the board.": "wraps (kit.js wrapText)",
	"To load or copy a FEN or PGN, switch to 2D.": "wraps (kit.js wrapText)", "Accuracy {value}": "wraps with the card's line (kit.js wrapText)",
};

const spanish = (key) => { const v = words[key]; return typeof v === "object" ? v.other : v; };
const fill = (text) => text.replace(/\{(\w+)\}/g, (slot, name) => (name in VARS ? String(VARS[name]) : slot));
const english = (key) => fill(key.split("|")[0]);
const rowWidth = (texts, gap) => texts.reduce((sum, text) => sum + textWidth(text), 0) + gap * (texts.length - 1);

test("every Spanish monitor text fits where its English fits", () => {
	const misses = [];
	for (const [keys, width, gap = 0] of FIT) {
		const en = rowWidth(keys.map(english), gap), es = rowWidth(keys.map((k) => fill(spanish(k))), gap);
		assert.equal(en <= width, !CUT_IN_ENGLISH.has(keys[0]), `the English ${keys.join(" + ")} fits its ${width} (${en}) unless listed as cut`);
		if (es > width) { misses.push(`${keys.map((k) => fill(spanish(k))).join(" + ")}: ${es} > ${width}`); }
	}
	assert.deepEqual(misses, []);
});

test("the readout's lost line keeps a player's name whole as long as the English does", () => {
	const room = READOUT - textWidth("15"); // systems.js cut() KEEPS THE LABEL & CUTS THE NAME TO WHAT'S LEFT
	for (const [enName, esName] of [["Player", "Jugador"], ["GUEST", "INVITADO"]]) {
		assert.ok(textWidth(es.t("Lost: {name}", { name: esName })) <= room, `${esName} whole`);
		assert.ok(textWidth(en.t("Lost: {name}", { name: enName })) <= room, `${enName} whole`);
	}
	const label = (i18n) => textWidth(i18n.t("Lost: {name}", { name: "" }));
	assert.ok(label(es) <= label(en) + ADVANCE, "the Spanish label leaves the name at most one letter less than the English");
});

test("every monitor.json entry is checked for width or listed as exempt", () => {
	const fitted = new Set(FIT.flatMap(([keys]) => keys));
	const unchecked = Object.keys(words).filter((k) => !fitted.has(k) && !Object.hasOwn(EXEMPT, k));
	assert.deepEqual(unchecked, []);
	for (const k of [...fitted, ...Object.keys(EXEMPT)]) { assert.ok(Object.hasOwn(words, k), `${k} is in monitor.json`); }
});

test("the font draws every Spanish monitor text and its upper case, with no box", () => {
	for (const value of Object.values(words)) {
		for (const text of typeof value === "object" ? Object.values(value) : [value]) {
			const filled = text.replace(/\{\w+\}/g, ""); // A SLOT IS FILLED WITH SOMEONE ELSE'S TEXT
			for (const form of [filled, filled.toUpperCase()]) {
				const missing = [...form.normalize("NFC")].filter((c) => !drawable(c));
				assert.deepEqual(missing, [], form);
			}
		}
	}
});

test("the page texts the board windows share with 2D have Spanish the font draws", () => {
	const page = makeI18n({ lang: "es", words: { ...require("../../src/js/i18n/es/pages.json"), ...require("../../src/js/i18n/es/game.json") } });
	for (const k of ["Puzzle", "Analysis", "Back", "Masters", "Opening explorer", "Max depth", "Depth {depth}", "Play against", "You play", "Seeing the move marks the box missed."]) {
		const text = page.t(k);
		assert.notEqual(text, k, k);
		assert.deepEqual([...text.replace(/\{\w+\}/g, "").toUpperCase()].filter((c) => !drawable(c)), [], k);
	}
});

test("the Spanish fills its slots like the English", () => {
	assert.equal(es.t("Move {n}. Awaiting {tag}.", { n: 3, tag: "[REMOTE]" }), "Jugada 3. Esperando a [REMOTE].");
	assert.equal(es.tn("{count} entry. Recording.", "{count} entries. Recording.", 1), "1 entrada. Grabando.");
	assert.equal(es.tn("{count} entry. Recording.", "{count} entries. Recording.", 2), "2 entradas. Grabando.");
	assert.equal(es.t("Record", null, "recording"), "Grabación");
	assert.equal(en.t("Record", null, "recording"), "Record");
});

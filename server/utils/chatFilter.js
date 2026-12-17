/*
 *  chatFilter.js  --  chess server
 *	Chat Filter
 *  Cleans a chat message before the data service saves it: invisible characters out, whitespace collapsed, the length checked,
 *  links turned into [link] & listed words (utils/chatWords.js) masked with *. A quick message is taken as it is
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { CHAT_MAX_LENGTH, QUICK_MESSAGES } = require("./games.js");
const { CHAT_WORDS } = require("./chatWords.js");
const { tidyChat } = require("./chatTidy.js");

const FOLD = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" }; // LEETSPEAK, ONE CHARACTER TO ONE SO A MATCH'S INDEXES FIT THE CLEANED TEXT
const LINK = /(?:https?:\/\/|\bwww\.)\S+/gi;
const patterns = new Map(); // WORD LIST -> ITS REGEX, BUILT ONCE PER LIST
const MAX_RAW = CHAT_MAX_LENGTH * 20; // UTF-16 UNITS, REFUSED BEFORE ANY REGEX WORK SO A HUGE STRING COSTS NOTHING
const BLANK = /[\s\p{Default_Ignorable_Code_Point}\u2800]/gu; // LOOKS EMPTY ON SCREEN (HANGUL FILLERS, BRAILLE BLANK)

/* ---------------------------------------------------------------- */
// Clean Chat
/* ---------------------------------------------------------------- */
/**
 * @description Cleans a message a player typed: tidied first (utils/chatTidy.js), so format characters can't split a listed word
 * @param  {[string]} text [the message as sent]
 * @param  {[array]} words [the lowercase words to mask, CHAT_WORDS unless a test passes its own]
 * @return {[object]} result [{ text } the cleaned message | { status: 400, message } why it can't be sent]
 */
function cleanChat(text, words = CHAT_WORDS) {
	if (typeof text !== "string") { return { status: 400, message: "Empty message" }; }
	if (text.length > MAX_RAW) { return { status: 400, message: "Message too long" }; }
	const cleaned = tidyChat(text);
	if (!cleaned.replace(BLANK, "")) { return { status: 400, message: "Empty message" }; }
	if (QUICK_MESSAGES.includes(cleaned)) { return { text: cleaned }; }
	const linked = cleaned.replace(LINK, "[link]"); // CHECKED AFTER: "www.a" (5) GROWS INTO "[link]" (6)
	if ([...linked].length > CHAT_MAX_LENGTH) { return { status: 400, message: "Message too long" }; }
	return { text: maskWords(linked, words) };
}

/* ---------------------------------------------------------------- */
// Mask Words
/* ---------------------------------------------------------------- */
/**
 * @description Replaces each listed word with * of the same length, matched as a whole word in a folded copy (lowercase, leetspeak undone)
 * @param  {[string]} text [a cleaned message]
 * @param  {[array]} words [the lowercase words to mask]
 * @return {[string]} text [the message with listed words masked]
 */
function maskWords(text, words) {
	if (!words.length) { return text; }
	if (!patterns.has(words)) {
		const list = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
		patterns.set(words, new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "gu"));
	}
	// PER UTF-16 UNIT, SO THE FOLDED COPY KEEPS THE ORIGINAL'S LENGTH & INDEXES (A LOWERCASE THAT GROWS, LIKE "İ", IS LEFT AS IT IS)
	const lowered = text.split("").map((char) => { const lower = char.toLowerCase(); return lower.length === 1 ? lower : char; });
	let masked = text;
	// TWICE: WITH LEETSPEAK UNDONE ("d4rn"), & AS TYPED, WHERE "@" & "$" ARE SYMBOLS NEXT TO THE WORD ("@darn"), NOT LETTERS OF IT
	for (const copy of [lowered.map((char) => FOLD[char] || char).join(""), lowered.join("")]) {
		for (const match of copy.matchAll(patterns.get(words))) {
			masked = masked.slice(0, match.index) + "*".repeat(match[0].length) + masked.slice(match.index + match[0].length);
		}
	}
	return masked;
}

module.exports = { cleanChat };

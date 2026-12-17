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

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };
// CYRILLIC & GREEK LETTERS DRAWN LIKE LATIN ONES, SO "dаrn" WITH A CYRILLIC а IS STILL "darn"
const LOOKALIKE = { а: "a", е: "e", о: "o", р: "p", с: "c", х: "x", у: "y", і: "i", ј: "j", ѕ: "s", к: "k", α: "a", ο: "o", ι: "i", κ: "k", ρ: "p", ν: "v" };
const SPELLED = /(?<![\p{L}\p{N}])\p{L}(?:[ .\-_]\p{L}(?![\p{L}\p{N}]))+/gu; // SINGLE LETTERS WITH ONE SEPARATOR BETWEEN: "d a r n", "d.a.r.n"
const LINK = /(?:https?:\/\/|\bwww\.)\S+/gi;
const patterns = new Map(); // WORD LIST ("|" JOINED) -> ITS REGEX, BUILT ONCE PER LIST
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
 * @description Replaces each listed word with *, one per character, matched as a whole word in a folded copy: lowercase, accents off (ñ kept),
 * look-alike letters made Latin, spelled-out letters joined ("d a r n") & any letter repeated ("daaarn")
 * @param  {[string]} text [a cleaned message]
 * @param  {[array]} words [the lowercase words to mask]
 * @return {[string]} text [the message with listed words masked]
 */
function maskWords(text, words) {
	if (!words.length) { return text; }
	const pattern = wordPattern(words);
	const hidden = new Array(text.length).fill(false); // PER UTF-16 UNIT OF THE MESSAGE
	// TWICE: WITH LEETSPEAK UNDONE ("d4rn"), & AS TYPED, WHERE "@" & "$" ARE SYMBOLS NEXT TO THE WORD ("@darn"), NOT LETTERS OF IT
	for (const leet of [true, false]) {
		const { folded, starts, ends } = foldText(text, leet);
		for (const match of folded.matchAll(pattern)) {
			const from = starts[match.index];
			const to = ends[match.index + match[0].length - 1];
			if (/^[\p{N} .\-_]+$/u.test(text.slice(from, to))) { continue; } // A NUMBER THAT FOLDS INTO A WORD ("455") IS A NUMBER
			hidden.fill(true, from, to);
		}
	}
	let masked = "";
	let at = 0;
	for (const char of text) {
		masked += hidden[at] ? "*" : char;
		at += char.length;
	}
	return masked;
}

/**
 * @description The regex for a word list: each word folded like the message, each run of one letter matching that many or more ("ass" is
 * a+s{2,}, so "asss" is masked & "as" isn't), only as a whole word
 * @param  {[array]} words [the lowercase words]
 * @return {[RegExp]} pattern
 */
function wordPattern(words) {
	const key = words.join("|");
	if (!patterns.has(key)) {
		const list = words.map((word) => [...word].map((char) => foldChar(char, false)).join("").match(/(.)\1*/gu)
			.map((run) => run[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (run.length > 1 ? `{${run.length},}` : "+")).join("")).join("|");
		patterns.set(key, new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "gu"));
	}
	return patterns.get(key);
}

/**
 * @description One character folded: lowercase, accents off (not ñ, "año" isn't "ano"), a look-alike made Latin, & leetspeak undone when asked
 * @param  {[string]} char [one code point]
 * @param  {[boolean]} leet [undo leetspeak]
 * @return {[string]} folded [can be longer or shorter than char]
 */
function foldChar(char, leet) {
	let folded = char.toLowerCase();
	if (folded !== "ñ") { folded = folded.normalize("NFD").replace(/\p{M}/gu, ""); }
	folded = LOOKALIKE[folded] || folded;
	return leet ? LEET[folded] || folded : folded;
}

/**
 * @description The message folded (foldChar) with spelled-out letters joined, & where each folded unit came from in the message, so a
 * match masks the right characters however the folding changed the length
 * @param  {[string]} text [a cleaned message]
 * @param  {[boolean]} leet [undo leetspeak]
 * @return {[object]} { folded, starts, ends } [starts[i] & ends[i]: the message's UTF-16 span folded unit i came from]
 */
function foldText(text, leet) {
	const units = [];
	let at = 0;
	for (const char of text) {
		for (const unit of foldChar(char, leet).split("")) { units.push({ unit, start: at, end: at + char.length }); }
		at += char.length;
	}
	const joined = units.map(({ unit }) => unit).join("");
	const dropped = new Set(); // THE SEPARATORS INSIDE A SPELLED-OUT WORD
	for (const match of joined.matchAll(SPELLED)) {
		for (let i = match.index; i < match.index + match[0].length; i++) { if (/[ .\-_]/.test(joined[i])) { dropped.add(i); } }
	}
	const kept = units.filter((_, i) => !dropped.has(i));
	return { folded: kept.map(({ unit }) => unit).join(""), starts: kept.map(({ start }) => start), ends: kept.map(({ end }) => end) };
}

module.exports = { cleanChat };

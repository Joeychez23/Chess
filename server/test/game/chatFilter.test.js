/*
 *  chatFilter.test.js  --  chess server tests
 *	Cleaning a chat message before it is saved: whitespace, invisible characters, length, links & the word list (utils/chatFilter.js)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { cleanChat } = require("../../utils/chatFilter.js");
const { CHAT_WORDS } = require("../../utils/chatWords.js");

const words = ["darn"];

test("whitespace is collapsed and trimmed", () => assert.deepEqual(cleanChat("  hi \n\n there\t", words), { text: "hi there" }));
test("control and zero-width characters are dropped", () => assert.deepEqual(cleanChat("h\u200bi\u0007", words), { text: "hi" }));
test("an empty message is refused", () => assert.deepEqual(cleanChat(" \u200b ", words), { status: 400, message: "Empty message" }));
test("a message of only spaces is refused", () => assert.deepEqual(cleanChat(" ".repeat(300), words), { status: 400, message: "Empty message" }));
test("a message over 200 characters is refused", () => assert.deepEqual(cleanChat("a".repeat(201), words), { status: 400, message: "Message too long" }));
test("a message of exactly 200 characters is kept", () => assert.equal(cleanChat("a".repeat(200), words).text, "a".repeat(200)));
test("a message of 200 emoji is kept", () => assert.equal(cleanChat("😀".repeat(200), words).text, "😀".repeat(200)));
test("the length is counted after cleaning", () => assert.equal(cleanChat(` ${"a".repeat(200)}\u200b\u200b `, words).text, "a".repeat(200)));
test("a newline flood is collapsed, then counted", () => {
	assert.equal(cleanChat("a\n".repeat(100), words).text, Array(100).fill("a").join(" "));
	assert.equal(cleanChat("a\n".repeat(101), words).message, "Message too long");
});
test("a non-string is refused", () => {
	for (const value of [{}, undefined, null, 5, ["hi"]]) { assert.equal(cleanChat(value, words).status, 400); }
});
test("links become [link]", () => assert.deepEqual(cleanChat("see https://x.io/a?b=1 and www.y.com now", words), { text: "see [link] and [link] now" }));
test("http links and upper case links become [link]", () => assert.deepEqual(cleanChat("HTTP://X.IO WWW.Y.COM", words), { text: "[link] [link]" }));
test("www inside a word is not a link", () => assert.deepEqual(cleanChat("awww.nice", words), { text: "awww.nice" }));
test("a listed word is masked, whatever its case", () => assert.deepEqual(cleanChat("Darn it DARN", words), { text: "**** it ****" }));
test("leetspeak is masked", () => assert.deepEqual(cleanChat("d4rn", words), { text: "****" }));
test("every folded character is masked", () => assert.deepEqual(cleanChat("t35t 4b0ut @$$ 1t", ["test", "about", "ass", "it"]), { text: "**** ***** *** **" }));
test("a zero-width character inside a listed word doesn't save it", () => assert.deepEqual(cleanChat("da\u200brn", words), { text: "****" }));
test("a byte order mark inside a listed word doesn't save it", () => assert.deepEqual(cleanChat("da﻿rn", words), { text: "****" }));
test("full-width letters are masked", () => assert.deepEqual(cleanChat("\uff44\uff41\uff52\uff4e", words), { text: "****" }));
test("punctuation around a listed word stays", () => assert.deepEqual(cleanChat("(darn!) darn.", words), { text: "(****!) ****." }));
test("a word that only contains a listed word is left alone", () => assert.deepEqual(cleanChat("darning undarn darn1 4darn", words), { text: "darning undarn darn1 4darn" }));
test("a listed word next to an emoji is masked", () => assert.deepEqual(cleanChat("😀darn😀", words), { text: "😀****😀" }));
test("a quick message skips the word list", () => assert.deepEqual(cleanChat("Good game", ["good"]), { text: "Good game" }));
test("a quick message with spaces around it still skips the word list", () => assert.deepEqual(cleanChat("  Good game ", ["good"]), { text: "Good game" }));
test("only an exact quick message skips the word list", () => assert.deepEqual(cleanChat("good game", ["good"]), { text: "**** game" }));
test("tags stay text", () => assert.deepEqual(cleanChat("<b>hi</b>", words), { text: "<b>hi</b>" }));
test("the shipped list is used when no list is given", () => assert.deepEqual(cleanChat(`hi ${CHAT_WORDS[0]}`), { text: `hi ${"*".repeat(CHAT_WORDS[0].length)}` }));
test("the shipped list is lowercase words with no repeats", () => {
	assert.ok(CHAT_WORDS.length > 0);
	for (const word of CHAT_WORDS) { assert.match(word, /^[a-z]+$/); }
	assert.equal(new Set(CHAT_WORDS).size, CHAT_WORDS.length);
});
test("links that grow into [link] can't push a message over 200 characters", () => assert.deepEqual(cleanChat(Array(33).fill("www.a").join(" "), words), { status: 400, message: "Message too long" }));
test("a control character inside a listed word doesn't save it", () => assert.deepEqual(cleanChat("da\u0001rn", words), { text: "****" }));
test("blank-looking characters count as an empty message", () => {
	for (const value of ["ㅤ", "ᅟ", "⠀⠀", "ㅤ ⠀"]) { assert.deepEqual(cleanChat(value, words), { status: 400, message: "Empty message" }, value); }
});
test("a raw input over 4000 characters is refused before cleaning", () => assert.deepEqual(cleanChat(`${" ".repeat(4000)}a`, words), { status: 400, message: "Message too long" }));
test("a lowercase that grows doesn't shift the mask", () => assert.deepEqual(cleanChat("İ darn", words), { text: "İ ****" }));
test("a digit before a listed word keeps it a different word", () => assert.deepEqual(cleanChat("2darn", words), { text: "2darn" }));

test("a listed word with a symbol stuck to it is still masked", () => {
	assert.deepEqual(cleanChat("@darn $darn darn$", ["darn"]), { text: "@**** $**** ****$" });
});

test("an invisible filler stuck to a listed word doesn't save it", () => {
	assert.deepEqual(cleanChat("darnㅤ daᅟrn", ["darn"]), { text: "**** ****" });
});

test("an emoji keeps its variation selector", () => {
	assert.deepEqual(cleanChat("❤️", ["darn"]), { text: "❤️" });
});

test("a listed word spelled out with spaces, dots, dashes or underscores is masked", () => {
	for (const value of ["d a r n", "d.a.r.n", "d-a_r n", "D A R N"]) { assert.deepEqual(cleanChat(value, ["darn"]), { text: "*******" }, value); }
});
test("a listed word with letters repeated is masked", () => {
	assert.deepEqual(cleanChat("daaarn ddarnnn d a a r n", ["darn"]), { text: "****** ******* *********" });
	assert.deepEqual(cleanChat("asss", ["ass"]), { text: "****" });
});
test("a word with fewer of a doubled letter than the listed word is left alone", () => assert.deepEqual(cleanChat("as a s", ["ass"]), { text: "as a s" }));
test("look-alike letters from other scripts and accents don't save a listed word", () => {
	assert.deepEqual(cleanChat("dаrn dαrn dárn DÁRN", ["darn"]), { text: "**** **** **** ****" });
});
test("ñ is its own letter, not n", () => assert.deepEqual(cleanChat("año", ["ano"]), { text: "año" }));
test("an accented word in the list matches with or without its accent", () => assert.deepEqual(cleanChat("dárn darn", ["dárn"]), { text: "**** ****" }));
test("a number that folds into a listed word stays a number", () => assert.deepEqual(cleanChat("455 points, a55", ["ass"]), { text: "455 points, ***" }));
test("separate letters and words around a listed word are left alone", () => {
	for (const value of ["the s hit list", "plan a s soon", "d a rn", "b x c 4 then K x f 7", "1. e4 e5 2. Nf3 Nc6", "assess the class pass"]) {
		assert.deepEqual(cleanChat(value, ["shit", "ass", "darn"]), { text: value }, value);
	}
});
test("the same word list passed as a new array is still used", () => {
	assert.deepEqual(cleanChat("darn", ["darn"]), { text: "****" });
	assert.deepEqual(cleanChat("darn", ["darn"]), { text: "****" });
});
test("emoji joined by a zero-width joiner stay joined", () => {
	for (const value of ["\u{1f468}‍\u{1f469}‍\u{1f467}", "\u{1f3f3}️‍\u{1f308}", "\u{1f9d1}\u{1f3fd}‍\u{1f4bb}", "❤️‍\u{1f525}"]) {
		assert.deepEqual(cleanChat(value, ["darn"]), { text: value }, value);
	}
});
test("a zero-width joiner anywhere else is dropped", () => assert.deepEqual(cleanChat("da‍rn a‍\u{1f469}", ["darn"]), { text: "**** a\u{1f469}" }));

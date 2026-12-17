/*
 *  chatTidy.js  --  chess server
 *	Chat Tidy
 *  The first step of cleaning a chat message (utils/chatFilter.js): NFKC, invisible characters out, whitespace collapsed & trimmed.
 *  No requires: the client runs the same step before it counts a message's length or checks a repeat (client gameplay/chat/rules.js)
 *
 */

const JOINER = String.raw`(?<=\p{Extended_Pictographic}[\ufe0f\u{1f3fb}-\u{1f3ff}]?)\u200d(?=\p{Extended_Pictographic})`; // A ZERO-WIDTH JOINER BETWEEN TWO EMOJI MAKES THEM ONE (A FAMILY, THE RAINBOW FLAG), IT STAYS
const FORMAT = new RegExp(String.raw`(?!${JOINER})\p{Cf}`, "gu");
const INVISIBLE = new RegExp(String.raw`(?!${JOINER}|\ufe0f)[\p{Default_Ignorable_Code_Point}\u2800]`, "gu"); // DRAWN AS NOTHING (HANGUL FILLERS, BRAILLE BLANK). NOT U+FE0F, IT MAKES AN EMOJI AN EMOJI

/**
 * @description A message as the server compares & counts it. Format characters (zero-width ones too) go so they can't split a listed word,
 * except a joiner between two emoji
 * @param  {[string]} text [the message as typed]
 * @return {[string]} text [tidied]
 */
function tidyChat(text) {
	return text.normalize("NFKC").replace(FORMAT, "").replace(/(?!\s)\p{Cc}/gu, "").replace(INVISIBLE, "").replace(/\s+/gu, " ").trim(); // NFKC FIRST: IT TURNS U+3164 INTO U+1160, A "LETTER" THAT WOULD HIDE A LISTED WORD'S EDGE
}

module.exports = { tidyChat };

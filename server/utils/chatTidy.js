/*
 *  chatTidy.js  --  chess server
 *	Chat Tidy
 *  The first step of cleaning a chat message (utils/chatFilter.js): NFKC, invisible characters out, whitespace collapsed & trimmed.
 *  No requires: the client runs the same step before it counts a message's length or checks a repeat (client gameplay/chat/rules.js)
 *
 */

const INVISIBLE = /(?!️)[\p{Default_Ignorable_Code_Point}⠀]/gu; // DRAWN AS NOTHING (HANGUL FILLERS, BRAILLE BLANK). NOT U+FE0F, IT MAKES AN EMOJI AN EMOJI

/**
 * @description A message as the server compares & counts it. Format characters (zero-width ones too) go so they can't split a listed word
 * @param  {[string]} text [the message as typed]
 * @return {[string]} text [tidied]
 */
function tidyChat(text) {
	return text.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/(?!\s)\p{Cc}/gu, "").replace(INVISIBLE, "").replace(/\s+/gu, " ").trim(); // NFKC FIRST: IT TURNS U+3164 INTO U+1160, A "LETTER" THAT WOULD HIDE A LISTED WORD'S EDGE
}

module.exports = { tidyChat };

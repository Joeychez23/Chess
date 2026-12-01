/*
 *  bots.js  --  client
 *	Bot Text In The Player's Language
 *  The server sends each bot (server/utils/bots.js) in English; localBot swaps in its Spanish bio & lines from es/bots.json by level.
 *  The name is never translated. A level or a moment the file lacks stays in English.
 *
 */

const SPANISH = { es: require("./es/bots.json") };

/**
 * @description The page's language, read when a bot is shown (index.js loads after this file in some bundles & tests)
 */
function pageLanguage() {
	try {
		return require("./index.js").lang();
	} catch {
		return "en";
	}
}

/**
 * @description A bot in the given language
 * @param  {[number|string]} level [the bot's AI level, e.g. 600]
 * @param  {[object]} bot [{ name, bio, lines: { start, capture, check, win, lose } } as the server sent it]
 * @param  {[string]} language ["en" | "es", the page's language when left out]
 * @return {[object]} bot [the same object in English; a copy in Spanish, English for what the file lacks]
 */
function localBot(level, bot, language = pageLanguage()) {
	const local = SPANISH[language]?.[level];
	if (!local || !bot || typeof bot !== "object") { return bot; }
	const lines = Object.fromEntries(Object.entries(local.lines || {}).map(([moment, list]) => [moment, [...list]])); // COPIES: A CALLER THAT CHANGES THEM MUST NOT CHANGE THE CACHED bots.json
	return { ...bot, bio: local.bio || bot.bio, lines: { ...bot.lines, ...lines } };
}

module.exports = { localBot };

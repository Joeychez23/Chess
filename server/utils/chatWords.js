/*
 *  chatWords.js  --  chess server
 *	Chat Word List
 *  The words chat masks (utils/chatFilter.js), in lowercase, matched as whole words after folding 0 1 3 4 5 7 @ $, accents & look-alike
 *  letters, with spelled-out letters joined (d a r n) & repeated letters allowed (daaarn).
 *  A starter list: Joe reviews it before it is committed (the repo is public).
 *
 */

const CHAT_WORDS = [
	"fuck", "fucker", "fuckers", "fucking", "fucked", "motherfucker", "motherfuckers",
	"shit", "shitty", "bullshit", "asshole", "assholes", "ass",
	"bitch", "bitches", "bastard", "bastards", "dick", "dickhead", "cock", "cunt", "cunts",
	"pussy", "twat", "wanker", "prick", "slut", "sluts", "whore", "whores",
	"nigger", "niggers", "nigga", "niggas", "faggot", "faggots", "fag", "fags",
	"retard", "retards", "retarded", "spic", "spics", "chink", "chinks", "kike", "kikes",
	"tranny", "trannies", "dyke", "dykes", "wetback", "wetbacks", "gook", "gooks", "coon", "coons",
	"kys",
];

module.exports = { CHAT_WORDS };

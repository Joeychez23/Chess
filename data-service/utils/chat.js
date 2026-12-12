/*
 *  chat.js  --  data service
 *	In-Game Chat Settings (#108)
 *  The chat setting's values, checked on the settings save (userController.js) and read for each message (db/db.chat.js)
 *
 */

const CHAT_MODES = ["on", "quick", "off"]; // settings.chat, "on" when it's not set

module.exports = { CHAT_MODES };

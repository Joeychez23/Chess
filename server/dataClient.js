/*
 *  dataClient.js  --  chess server
 *	Data Service Client
 *  Every read and write of the games and players goes through the data service (data-service/, the only code with
 *  DynamoDB access). Each call is signed (utils/signature.js) and says who it is for: the signed in player's access
 *  token, or a guest's guest_game cookie, taken from the request being answered (playerContext). The data service checks
 *  all of it again and refuses what that player can't do.
 *  This file is the one way in: dataClient.call.js holds the call, dataClient.games.js, .users.js, .puzzles.js & .notify.js the
 *  data service's routes. The tests patch functions on this object, which the controllers destructure when they load.
 *
 */

const { timeouts, playerContext, withRequest, withAccessToken, ifSaved, dataServiceDown, down } = require("./dataClient.call.js");
const games = require("./dataClient.games.js");
const users = require("./dataClient.users.js");
const puzzles = require("./dataClient.puzzles.js");
const notify = require("./dataClient.notify.js");


module.exports = { timeouts, playerContext, withRequest, withAccessToken, ifSaved, dataServiceDown, down, ...games, ...users, ...puzzles, ...notify };

/*
 *  framework.js  --  chess cards engine tests
 *	Shared setup for the card framework tests in test/cards/framework/: game builders, test-card registration and action finders
 *
 */

const { other, fresh, onBoard, card, ofType, at } = require("./cardsKit.js");
const { legalActions } = require("../../../cards-engine/index.js");
const { register } = require("../../../cards-engine/cards/index.js");

const placed = (id, key, owner, placedAt) => ({ id, owner, card: { id, key }, placedAt });
const passive = (key, extra) => register({ key, kind: "passive", name: key, rarity: "common", text: "", ...extra });
const curse = (key, extra) => register({ key, kind: "curse", name: key, rarity: "common", text: "", ...extra });
const active = (key, play, extra) => register({ key, kind: "active", name: key, rarity: "common", text: "", targets: () => [null], play, ...extra });

const kingMove = (s, c, to) => legalActions(s, c).find((a) => a.card === "king" && a.to === to);
const rookMove = (s, c, from, to) => legalActions(s, c).find((a) => a.type === "move" && a.from === from && a.to === to && a.card !== "king");

module.exports = { other, fresh, onBoard, card, placed, passive, curse, active, ofType, at, kingMove, rookMove };

/*
 *  cardCatalog.js  --  chess cards engine test helper
 *	The card catalog (docs: chess-cards-catalog.md): every card's kind and rarity, and every version key's rarity. The one
 *	table cards-versions.test.js and framework/framework-registry.test.js check the built cards against.
 *
 */

const CATALOG = {
	active: { "all-or-nothing": "rare", cleanse: "common", conscription: "legendary", "double-time": "rare", "fog-of-war": "uncommon", foresight: "common", "heavy-cavalry": "epic",
		"heretical-subjection": "rare", hexcraft: "uncommon", "insidious-nullification": "rare", "last-stand": "uncommon", mulligan: "uncommon", "opposing-finality": "rare",
		pickpocket: "common", stronghold: "rare", swap: "rare", trapdoor: "uncommon" },
	passive: { "interdicted-foresight": "common", "peasant-immunity": "common", "unjust-retribution": "rare", "last-rites": "uncommon", "escape-artist": "uncommon", veto: "rare",
		reinforcements: "uncommon", retaliation: "uncommon", "bleeding-hand": "uncommon", hex: "uncommon", spite: "common", underdog: "rare", grace: "legendary", patience: "common",
		echo: "epic", witness: "common", "four-of-a-kind": "uncommon", bounty: "common", "pawn-storm": "common", phalanx: "uncommon", overwatch: "legendary", "unbroken-line": "uncommon",
		"bad-omen": "rare" },
	curse: { "dead-weight": "uncommon", "traitors-mark": "common", rust: "uncommon", tremor: "common", debt: "uncommon", shackles: "common", mirage: "uncommon", leech: "rare",
		"hollow-crown": "epic", hunger: "rare", pact: "uncommon" },
	versions: { "double-time-legendary": "legendary", "all-or-nothing-epic": "epic", "all-or-nothing-legendary": "legendary", "hexcraft-legendary": "legendary", "fog-of-war-rare": "rare",
		"fog-of-war-epic": "epic", "pickpocket-uncommon": "uncommon", "pickpocket-epic": "epic", "foresight-rare": "rare", "foresight-epic": "epic",
		"cleanse-rare": "rare", "swap-epic": "epic", "stronghold-common": "common", "interdicted-foresight-rare": "rare", "bad-omen-epic": "epic" },
};

module.exports = { CATALOG };

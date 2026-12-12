/*
 *  seenOnce.js  --  data service
 *	Seen Once
 *  A key that may be used once while it's fresh: replayed request ids (middleware/signature.js) & used id_tokens (sessionController.js).
 *  Each caller keeps its own instance
 *
 */

/**
 * @description An empty set of used keys, each forgotten once its time is past (a key that old would be refused anyway)
 * @return {[object]} seen [{ claim(key, until, now) -> true the first time, false when the key is already used }]
 */
function seenOnce() {
	const used = new Map(); // KEY -> WHEN IT CAN BE FORGOTTEN (EPOCH MS)
	return {
		claim(key, until, now) {
			for (const [old, forgetAt] of used) {
				if (forgetAt < now) { used.delete(old); }
			}
			if (used.has(key)) { return false; }
			used.set(key, until);
			return true;
		}
	};
}

module.exports = { seenOnce };

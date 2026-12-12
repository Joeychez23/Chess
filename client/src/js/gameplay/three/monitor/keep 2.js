/*
 *  keep.js  --  chess frontend
 *	The Monitor's localStorage Access
 *	One stored item as a load & save pair: every access is in a try, since storage can be blocked or full, & every value passes its clean()
 *	No DOM & no three.js here, so the tests load it in Node (through prefs.js & store.js, client/test/monitor/terminal-state.test.js)
 *
 */

/**
 * @description A stored item's load & save
 * @param  {[string]} key [the localStorage key]
 * @param  {[function]} clean [anything to a valid value]
 * @param  {[function]} fallback [the value when storage is blocked, empty or broken]
 * @return {[object]} { load(storage) value, save(value, storage) whether it was saved }, storage: anything with getItem & setItem, localStorage by default
 */
export function kept(key, clean, fallback) {
	return {
		load(storage) {
			try {
				const store = storage || globalThis.localStorage; // READ INSIDE THE TRY, THE ACCESSOR CAN THROW
				return clean(JSON.parse(store.getItem(key)));
			} catch {
				return fallback();
			}
		},
		save(value, storage) {
			try {
				const store = storage || globalThis.localStorage; // READ INSIDE THE TRY, THE ACCESSOR CAN THROW
				store.setItem(key, JSON.stringify(clean(value)));
				return true;
			} catch {
				return false;
			}
		},
	};
}

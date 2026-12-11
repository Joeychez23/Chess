/*
 *  browserStubs.js  --  chess frontend tests
 *	Stand-ins for the browser's storage, & a client module loaded fresh with stand-in globals that are put back after
 *
 */

/** A localStorage over a plain object: items is that object, read & written in place */
function memoryStorage(items = {}) {
	return {
		items,
		getItem: (key) => (Object.hasOwn(items, key) ? items[key] : null),
		setItem: (key, value) => { items[key] = String(value); },
		removeItem: (key) => { delete items[key]; },
		clear: () => { for (const key of Object.keys(items)) { delete items[key]; } },
	};
}

/** A localStorage whose every call throws, as a browser that blocks storage does */
function blockedStorage() {
	const fail = () => { throw new Error("blocked"); };
	return { getItem: fail, setItem: fail, removeItem: fail, clear: fail };
}

/**
 * @description run with globals set on globalThis & the fresh modules dropped from require.cache, then every global put back (one that was absent is
 * deleted) & the fresh modules dropped again, or with restoreCache their cached copies from before put back. An async run is put back once it settles
 * @param  {[object]} globals [name: value]
 * @param  {[function]} run [requires what it needs, so the fresh modules load on the stand-ins]
 * @param  {[object]} options [{ fresh: absolute paths of the modules to load fresh, restoreCache }]
 * @return {[*]} what run returns
 */
function withGlobals(globals, run, { fresh = [], restoreCache = false } = {}) {
	const before = Object.fromEntries(Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
	const kept = fresh.map((file) => require.cache[file]);
	for (const [name, value] of Object.entries(globals)) { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); }
	fresh.forEach((file) => delete require.cache[file]);
	const restore = () => {
		fresh.forEach((file, i) => { if (restoreCache && kept[i]) { require.cache[file] = kept[i]; } else { delete require.cache[file]; } });
		for (const [name, d] of Object.entries(before)) { if (d) { Object.defineProperty(globalThis, name, d); } else { delete globalThis[name]; } }
	};
	let out;
	try { out = run(); } catch (e) { restore(); throw e; }
	if (typeof out?.then === "function") { return out.finally(restore); }
	restore();
	return out;
}

module.exports = { memoryStorage, blockedStorage, withGlobals };

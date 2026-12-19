/*
 *  importStubs.js  --  chess frontend test helper
 *	Loads a client/src file that mixes require & export (it only loads in the browser) in node: a load hook turns its require lines into
 *	imports, a resolve hook swaps the imports named in stubs for data: modules. Call before the file is first required.
 *
 */

const { registerHooks } = require("node:module");

/**
 * @param  {[string]} fileEnding [how the file's path ends, "/gameplay/moves/index.js"]
 * @param  {[object]} stubs [{ specifier as the file writes it: the stub module's source }, an import left out loads the real file]
 */
function stubImportsOf(fileEnding, stubs) {
	const isFile = (url) => url && url.endsWith(fileEnding);
	registerHooks({
		resolve: (specifier, context, next) => (isFile(context.parentURL) && stubs[specifier]
			? { url: "data:text/javascript," + encodeURIComponent(stubs[specifier]), shortCircuit: true } : next(specifier, context)),
		load: (url, context, next) => {
			const out = next(url, context);
			if (!isFile(url)) { return out; }
			const source = String(out.source).replace(/^const (\{[^}]*\}) = require\(("[^"]+")\);/gm, "import $1 from $2;") // ESM CAN'T require. TOP LEVEL ONLY: AN IMPORT CAN'T SIT IN A FUNCTION
				.replace(/^const (\w+) = require\(("[^"]+")\);/gm, "import * as $1 from $2;"); // A WHOLE MODULE: ITS NAMES (CommonJS OR ESM)
			return { ...out, format: "module", source };
		},
	});
}

module.exports = { stubImportsOf };

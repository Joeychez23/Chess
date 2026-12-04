/*
 *  securityHeaders.js  --  chess server
 *	Security Headers (#191)
 *	Every response says what the pages may load (CSP), that no other site can put them in a frame (Forfeit / Accept clickjacking),
 *	not to guess content types, & how much of the URL other sites see. HSTS is only sent in production, where nginx is HTTPS-only
 *
 */

const path = require("path");
const config = require("../config");

/**
 * @description The origin of an absolute URL, null for a relative one (CHESS_ASSETS_URL="." serves the assets from this site)
 */
function originOf(url) {
	try { return new URL(url).origin; } catch { return null; }
}

/**
 * @description The Content-Security-Policy for the pages. Inline styles are allowed (each page's first-paint <style> & the
 * <style> tags style-loader adds), inline scripts aren't: every script is a bundle from this site
 */
function contentSecurityPolicy() {
	const assets = originOf(config.assetsUrl); // S3 / CLOUDFRONT: SPRITES, SOUNDS, FAVICONS, THE HOME PAGE BOARD
	const sources = (...list) => list.filter(Boolean).join(" ");
	const liveDev = !config.isProduction && process.env.IMPECCABLE_LIVE ? "http://localhost:8400" : null; // DEV ONLY: THE IMPECCABLE LIVE DESIGN PICKER, OFF UNLESS IMPECCABLE_LIVE IS SET
	return [
		"default-src 'self'",
		`script-src ${sources("'self'", "'wasm-unsafe-eval'", liveDev)}`, // WASM ONLY, STILL NO JS eval: THE 3D PIECES' MESHOPT DECODER (client/.../three/board/pieces.js)
		`style-src ${sources("'self'", "'unsafe-inline'", "https://fonts.googleapis.com")}`,
		`font-src ${sources("'self'", "https://fonts.gstatic.com")}`,
		`img-src ${sources("'self'", "data:", assets)}`,
		`media-src ${sources("'self'", assets)}`,
		`connect-src ${sources("'self'", assets, liveDev)}`, // fetch() & SOCKET.IO SAME ORIGIN, THE ASSETS DOMAIN FOR THE 3D PIECES' .glb (GLTFLoader FETCHES IT)
		"worker-src 'self'", // THE PUSH SERVICE WORKER, /sw.js (#122)
		"manifest-src 'self'", // THE HOME SCREEN APP'S MANIFEST
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'" // NOTHING FRAMES THE GAME SINCE #43
	].join("; ");
}

const csp = contentSecurityPolicy();

/**
 * @description Express middleware, sets the headers on every response
 */
function securityHeaders(req, res, next) {
	res.set({
		"Content-Security-Policy": csp,
		"X-Frame-Options": "DENY", // OLDER BROWSERS WITHOUT frame-ancestors
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "strict-origin-when-cross-origin",
		"Cross-Origin-Opener-Policy": "same-origin"
	});
	if (config.isProduction) { res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains"); } // ONE YEAR
	next();
}

/**
 * @description express.static's setHeaders for the folder given (client/dist): /sw.js is checked on every load (no-cache), so a new service worker
 * reaches the players on their next visit. With ANALYSIS_ISOLATED the engine files carry COEP like the analysis page (a worker's
 * script needs it too, #146), only the ones in its top-level engine/ folder. Everything else keeps express.static's own headers
 * @param  {[string]} root [the folder express.static serves]
 * @return {[function]} setHeaders [(res, filePath)]
 */
function staticHeaders(root) {
	return (res, filePath) => {
		if (path.basename(filePath) == "sw.js") { res.set("Cache-Control", "no-cache"); }
		if (config.analysisIsolated && path.relative(root, filePath).split(path.sep)[0] == "engine") { res.set(ISOLATED); }
	};
}

const ISOLATED = { "Cross-Origin-Embedder-Policy": "require-corp" }; // NOT credentialless: SAFARI ONLY ISOLATES WITH require-corp (COOP same-origin IS ON EVERY RESPONSE)

module.exports = { securityHeaders, contentSecurityPolicy, staticHeaders, ISOLATED };

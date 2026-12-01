/*
 *  sw.js  --  chess frontend
 *	The service worker, served at /sw.js with scope /, registered only when the player turns push on (js/notify/push.js).
 *	Push handlers only: no fetch listener & no cache, so the server still picks Home or the guest page on every load
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
let assetsUrl;
try { assetsUrl = process.env.CHESS_ASSETS_URL; } catch {} // WEBPACK'S DOTENV WRITES IT IN; WITHOUT IT THERE'S NO process HERE
const ICON = assetsUrl ? `${assetsUrl}/images/icon/bishop-192.png` : undefined;


/* ---------------------------------------------------------------- */
// Push
/* ---------------------------------------------------------------- */
/**
 * @description A path on this site, else Home. Parsed, not pattern-matched: the URL parser drops tab, CR & LF and reads
 * "//host" & "/\host" as other sites, so only the parsed origin can say where it goes
 * @param  {[any]} url [the payload's url]
 */
function sitePath(url) {
	if (typeof url !== "string" || !url.startsWith("/")) { return "/"; }
	try {
		const target = new URL(url, self.location.origin);
		return target.origin === self.location.origin && !target.pathname.startsWith("//") ? target.pathname + target.search + target.hash : "/"; // "/.//host" PARSES TO THE PATH "//host", WHICH WOULD READ AS ANOTHER SITE THE NEXT TIME
	} catch { return "/"; }
}

/**
 * @description The push's JSON ({ title, body, url, tag }), {} when it has none or it isn't an object
 * @param  {[object]} data [the event's PushMessageData, null without a payload]
 */
function readPayload(data) {
	try {
		const payload = data ? data.json() : null;
		return payload && typeof payload === "object" ? payload : {};
	} catch { return {}; }
}

self.addEventListener("push", (event) => {
	const payload = readPayload(event.data);
	const options = {
		body: typeof payload.body === "string" ? payload.body : "",
		data: { url: sitePath(payload.url) },
		icon: ICON
	};
	if (typeof payload.tag === "string" && payload.tag) { options.tag = payload.tag; } // A NEWER ONE FOR THE SAME GAME REPLACES IT
	const title = typeof payload.title === "string" && payload.title ? payload.title : "Chess";
	event.waitUntil(self.registration.showNotification(title, options));
});


/* ---------------------------------------------------------------- */
// Click
/* ---------------------------------------------------------------- */
/**
 * @description Focuses a tab already on this path, else opens it
 * @param  {[string]} url [a path on this site]
 */
async function openPage(url) {
	const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	const tab = tabs.find((client) => new URL(client.url).pathname === url);
	return tab ? tab.focus() : self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(openPage(sitePath(event.notification.data?.url)));
});

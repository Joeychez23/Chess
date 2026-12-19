/*
 *  pushHosts.js  --  chess server & data service (the same file in both, data-service/test/service/shared.test.js)
 *	Push Services
 *  The only push services a subscription may point at, so neither service can be told to save or POST to an arbitrary address
 *
 */

const PUSH_HOSTS = ["fcm.googleapis.com"]; // EXACT
const PUSH_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"]; // ANY SUBDOMAIN

/**
 * @description Whether an endpoint is https on a known push service, with no credentials and the default port
 * @param  {[string]} endpoint [the subscription's endpoint]
 * @return {[boolean]} allowed
 */
function pushAllowed(endpoint) {
	if (typeof endpoint !== "string") { return false; }
	let url;
	try { url = new URL(endpoint); } catch { return false; }
	if (url.protocol !== "https:" || url.username || url.password || url.port) { return false; }
	const host = url.hostname;
	return PUSH_HOSTS.includes(host) || PUSH_SUFFIXES.some(suffix => host.endsWith(suffix));
}

module.exports = { pushAllowed };

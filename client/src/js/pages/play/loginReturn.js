/*
 *  loginReturn.js  --  chess frontend
 *	Where login brings a signed-out visitor back to from a game link (pages/play/index.js)
 *
 */

/**
 * @description The page to come back to after login: the path, with its query only when that's just a review link's ?review=1 (#589)
 * @param  {[object]} location [{ pathname, search }, the page's window.location]
 * @return {[string]} path ["/replay/g1?review=1", "/play/g1"]
 */
function loginReturnPath({ pathname, search }) {
	const onlyReview = [...new URLSearchParams(search).keys()].join() === "review"; // NO OTHER QUERY COMES BACK
	return pathname + (onlyReview ? search : "");
}

module.exports = { loginReturnPath };

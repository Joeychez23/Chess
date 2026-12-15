/*
 *  ratingText.js  --  chess frontend
 *	Rating Text
 *	A rating as every page writes it: Home, the profile, the game menu & the names by the clocks. No page state, the client tests run it
 *
 */

/**
 * @description A rating's number, with a ? while it's provisional (the player's first 10 rated games)
 * @param  {[object]} rating [{ rating, provisional }]
 * @return {[string]} "1520" or "1520?"
 */
function ratingText(rating) {
	return `${rating.rating}${rating.provisional ? "?" : ""}`;
}

module.exports = { ratingText };

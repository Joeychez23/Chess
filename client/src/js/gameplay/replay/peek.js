/*
 *  peek.js  --  chess frontend
 *	Replay Peek
 *	What a replay's peek sheet line does (replay/index.js): a step, a line from the review (review/index.js onPeek, its kind) or the review
 *	stopped before it was shown. The closed sheet hides #reviewStatus, so a failure & the first line of the review shown are said, a
 *	progress line & later steps are not. No page state, the tests run it
 *
 */

/**
 * @description What one peek event sets & says
 * @param  {[object]} state [{ review, saidShown }]: review, the review is running or shown & owns the line; saidShown, its first line was said
 * @param  {[object]} event [{ kind: "step" }, { kind: "idle" } (stopped before shown), or onPeek's { kind: "running" | "failed" | "shown", title, detail, act }]
 * @return {[object]} [{ review, saidShown, idle, line, act, say }]: idle, set the idle line; line, { title, detail } to set, null for none; act,
 * the Review button with line; say, the text to say, "" for none
 */
function peekEvent(state, event) {
	const out = { review: state.review, saidShown: state.saidShown, idle: false, line: null, act: false, say: "" };
	if (event.kind === "step") { return { ...out, idle: !state.review }; } // THE IDLE LINE FOLLOWS THE MOVE, THE REVIEW SETS ITS OWN
	if (event.kind === "idle") { return { ...out, review: false, idle: true }; }
	const said = [event.title, event.detail].filter(Boolean).join(". ");
	out.line = { title: event.title, detail: event.detail };
	if (event.kind === "failed") { return { ...out, review: false, act: true, say: said }; } // THE STEPS GET THE IDLE LINE AGAIN
	if (event.kind === "shown") { return { ...out, review: true, saidShown: true, say: state.saidShown ? "" : said }; }
	return { ...out, review: true }; // running: NEVER SAID
}

/**
 * @description The idle line's title: the result of a finished game (#resultDisplay, filled by showReadOnlyMenu only for a CLOSED game),
 * else "" (reviewPeek gives Moves): the menu's default title ("Chess", a name) is not a result
 * @param  {[object]} response [the game, from renderCanvas()]
 * @param  {[string]} shown [#resultDisplay's text]
 * @return {[string]}
 */
function idleResult(response, shown) {
	return response?.state === "CLOSED" ? shown : "";
}


module.exports = { peekEvent, idleResult };

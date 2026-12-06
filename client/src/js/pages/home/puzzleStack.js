/*
 *  puzzleStack.js  --  chess frontend
 *	Puzzle Start Stack
 *	The Puzzles box's theme & Start sit side by side. When the rail has room under it (from 1100px, a main column taller than the
 *	rail), they stack like the Analysis box's Open the board, Start the box's full width, without making the page any taller
 *
 */

/**
 * @description Whether the stacked form fits, with a gap so a stack that just fits doesn't flip back & forth
 * @param  {[number]} free    [px between the rail's foot & the main column's foot, < 0: the rail is longer or it's one column]
 * @param  {[number]} growth  [px stacking adds: the theme's row & the gap]
 * @param  {[boolean]} stacked [stacked now: free already counts the growth]
 * @return {[boolean]}
 */
export function stackFits(free, growth, stacked) {
	return stacked ? free >= 0 : free >= growth;
}

/**
 * @description Stacks the Puzzles box's form (.fieldStack) while the rail has room for it & keeps it so as the boxes change size
 * @param  {[Document]} doc
 */
export function startPuzzleStack(doc = document) {
	const form = doc.getElementById("puzzleStart");
	const main = doc.querySelector(".homeMain");
	const rail = doc.querySelector(".homeRailBottom");
	if (!form || !main || !rail || typeof ResizeObserver !== "function") { return; }
	const fit = () => {
		const mainFoot = Math.max(...[...main.children].map((box) => box.getBoundingClientRect().bottom)); // ITS BOXES, THE GRID STRETCHES main ITSELF
		const free = mainFoot - rail.getBoundingClientRect().bottom;
		const growth = form.querySelector(".btn").offsetHeight + (parseFloat(getComputedStyle(form).rowGap) || 0);
		const stacked = form.classList.contains("fieldStack");
		if (stackFits(free, growth, stacked) !== stacked) { form.classList.toggle("fieldStack"); }
	};
	let frame = 0;
	const watch = new ResizeObserver(() => { // NEXT FRAME: STACKING INSIDE THE CALLBACK RESIZES WHAT IT WATCHES ("ResizeObserver loop completed")
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(fit);
	});
	for (const box of [main, rail, ...main.children]) { watch.observe(box); }
}

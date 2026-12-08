/*
 *  autosave.js  --  chess frontend
 *	Settings Autosave
 *	A setting saves as soon as it changes: wait out quick changes, send one request at a time, then show "Saved" by the field or the reason it didn't stay
 *
 */

import { t } from "../../i18n/index.js";

const SAVED_TIME = 1600; // HOW LONG "Saved" STAYS (ms)

/**
 * @description Save one setting whenever its control changes; no DOM lookups of its own, everything comes through the options
 * @param  {[object]} options [read() -> value, write(v), send(v) -> Promise of { status, ... } | null, note() -> the p.saveNote,
 *                             wait (ms, 0 = next macrotask), accept(response, value) -> saved value, refused(response) -> text,
 *                             revert (put the saved value back on a refusal), onSettled(savedValue)]
 * @return {[object]} saver [{ changed, setSaved, saved }]
 */
export function saveOnChange({ read, write, send, note, wait = 0, accept, refused, revert = true, onSettled }) {
	let saved = null;
	let timer = null;
	let flying = false;
	let again = false; // A SAVE CAME DUE DURING THE FLIGHT
	let changes = 0; // COUNTS CHANGES, SO A LATE ANSWER CAN TELL THE CONTROL MOVED ON
	let errorNote = null;
	const savedTimers = new Map(); // ONE CLEAR PER NOTE, SO A SAVE BY ANOTHER FIELD (START SETTINGS) CAN'T STRAND THIS ONE'S MARK

	/**
	 * @description Show text in a note with a state class; "Saved" clears itself, a reason stays until the next change
	 */
	function show(el, text, cls) {
		if (!el) return;
		el.textContent = text;
		el.classList.remove("isSaved", "isError");
		el.classList.add(cls);
	}

	/**
	 * @description Send the control's value if it isn't the saved one; during a flight, mark one more save for after it
	 */
	async function flush() {
		if (flying) { again = true; return; }
		const value = read();
		if (value === saved) { clearError(); return; } // BACK ON THE SAVED VALUE: AN OLD REASON NO LONGER APPLIES
		flying = true;
		const start = changes;
		let res = null;
		try { res = await send(value); } catch (e) { res = null; } // OFFLINE OR A THROW IS A REFUSAL TOO
		flying = false;
		const meanwhile = changes !== start;
		try {
			const el = note(); // READ AFTER THE ANSWER: WITH THE START SETTINGS' ONE SAVER THE MARK LANDS BY THE FIELD PICKED LAST, THE FOLLOW-UP SAVE CARRIES IT TOO
			if (res && res.status === 200) {
				saved = accept ? accept(res, value) : value;
				if (!meanwhile) write(saved);
				if (errorNote === el) { errorNote = null; } // THIS NOTE NOW SAYS "Saved", THE NEXT CHANGE MUSTN'T BLANK IT AS AN ERROR
				show(el, t("Saved"), "isSaved");
				clearTimeout(savedTimers.get(el));
				savedTimers.set(el, setTimeout(() => {
					savedTimers.delete(el);
					if (el && el.classList.contains("isSaved")) { el.textContent = ""; el.classList.remove("isSaved"); }
				}, SAVED_TIME));
			} else if (!meanwhile) { // A REFUSAL OF A VALUE THE PLAYER ALREADY MOVED ON FROM SAYS NOTHING: THE NEWER ONE SAVES NEXT
				if (revert) write(saved);
				show(el, refused(res), "isError");
				errorNote = el;
			}
			if (onSettled) onSettled(saved);
		} finally {
			if (again) { again = false; clearTimeout(timer); timer = setTimeout(flush, wait); } // THE CHANGES MADE DURING THE FLIGHT WAIT OUT THE DEBOUNCE TOO, QUICK FLIPS STILL SEND ONCE
		}
	}

	/**
	 * @description Takes a shown reason away
	 */
	function clearError() {
		if (errorNote) { errorNote.textContent = ""; errorNote.classList.remove("isError"); errorNote = null; }
	}

	return {
		changed() {
			changes++;
			clearError();
			clearTimeout(timer);
			timer = setTimeout(flush, wait);
		},
		setSaved(v) { saved = v; },
		saved: () => saved,
	};
}

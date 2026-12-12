/* ---- Promotion cards: four cards on the deck on the desk, dealt into the green strip when a pawn promotes. Their look & timings are cardKit.js's, which the Chess Cards table (cardTable/index.js) shares ---- */

import { MeshBasicMaterial, PlaneGeometry, Mesh } from "three";
import { CARD_ORDER, CARD_SIZE, DECK, CARD_Y, cardSpots, drawCardFace } from "../cardLayout.js";
import { blob } from "../materials.js";
import {
	CARD_LIGHT, CARD_BACK, HOVER_LIGHT, SHADOW_SCALE, SHADOW_OPACITY, SHADOW_DROP, FRAME_DROP, LIFT, LIFT_MS, DEAL_MS, DEAL_STAGGER_MS,
	STACK_STEP, FACE_W, FACE_H, lerp, findParts, focusFrame, giveFace
} from "./cardKit.js";

const BACK_MS = 200;

/**
 * @description Four promotion cards, hidden on the deck until dealt. They are children of the room, so they turn with it.
 * @param {{ template: Object3D, room: Group, animations: object, requestRender: () => void, still?: () => boolean }} options the room's hidden "card" (a Group of a face & a back mesh), the room group, the animation runner (animation.js), the frame request & whether reduced motion is on (a lift is then set at once)
 * @returns {{ deal: Function, putBack: Function, dealt: Function, hit: Function, hover: Function, focus: Function, dispose: Function }|null} the cards, null when the template can't be used
 */
export function createCards({ template, room, animations, requestRender, still = () => false }) {
	if (!findParts(template)) { return null; } // AN OLD OR ODD library.glb: THE FLAT PICKER STAYS. BEFORE ANYTHING IS MADE, SO THERE IS NOTHING TO DISPOSE
	const spots = cardSpots();
	const backMaterial = new MeshBasicMaterial({ color: CARD_BACK });
	const shadowGeometry = new PlaneGeometry(CARD_SIZE.w * SHADOW_SCALE, CARD_SIZE.h * SHADOW_SCALE).rotateX(-0.5 * Math.PI);
	const { mesh: frame, material: frameMaterial } = focusFrame();
	const cards = [];
	for (let i = 0; i < CARD_ORDER.length; i++) {
		const root = template.clone(true);
		const parts = findParts(root); // THE CLONE HAS THE TEMPLATE'S PARTS (CHECKED ABOVE)
		const card = { root, face: parts.face, p: 0, lift: 0, liftTo: 0, slideToken: 0, liftToken: 0, landed: false };
		giveFace(card); // ITS canvas, texture & faceMaterial
		parts.back.material = backMaterial;
		root.visible = false;
		const shadow = new Mesh(shadowGeometry, new MeshBasicMaterial({ map: blob, transparent: true, opacity: SHADOW_OPACITY, depthWrite: false }));
		shadow.visible = false;
		shadow.position.set(spots[i].x, CARD_Y - SHADOW_DROP, spots[i].z);
		room.add(root, shadow);
		card.shadow = shadow;
		cards.push(card);
	}
	room.add(frame);
	let isDealt = false;
	let hovered = null;
	let focused = null;
	const faceMeshes = cards.map((c) => c.face);

	const stackY = (i) => DECK.y + (CARD_ORDER.length - 1 - i) * STACK_STEP; // THE QUEEN ON TOP

	// PUTS CARD i WHERE ITS PROGRESS (0 DECK, 1 ITS SPOT) & LIFT SAY
	function place(i) {
		const c = cards[i];
		c.root.position.set(lerp(DECK.x, spots[i].x, c.p), lerp(stackY(i), CARD_Y, c.p) + c.lift, lerp(DECK.z, spots[i].z, c.p));
	}

	// THE FRAME GOES ROUND THE FOCUSED CARD, ONCE IT'S ON THE BAIZE
	function placeFrame() {
		const on = isDealt && focused !== null && cards[focused].landed;
		frame.visible = on;
		if (on) { frame.position.set(spots[focused].x, CARD_Y - FRAME_DROP, spots[focused].z); }
	}

	// EACH CARD'S LIFT & LIGHT FROM WHAT IS HOVERED OR FOCUSED
	function refreshLift() {
		cards.forEach(function (c, i) {
			const up = isDealt && (i === hovered || i === focused);
			c.faceMaterial.color.setHex(up ? HOVER_LIGHT : CARD_LIGHT);
			const target = up ? LIFT : 0;
			if (target === c.liftTo) { return; }
			c.liftTo = target;
			const token = ++c.liftToken;
			const from = c.lift;
			if (still()) { c.lift = target; place(i); return; } // REDUCED MOTION: NO EASE
			animations.add({
				duration: LIFT_MS,
				update(k) { if (token !== c.liftToken) { return; } c.lift = lerp(from, target, k); place(i); },
			});
		});
		placeFrame();
		requestRender();
	}

	// DRAWS THE FOUR FACES FOR color
	function paint(color) {
		cards.forEach(function (c, i) {
			const ctx = c.canvas.getContext("2d");
			ctx.clearRect(0, 0, FACE_W, FACE_H);
			drawCardFace(ctx, CARD_ORDER[i], color, FACE_W, FACE_H);
			c.texture.needsUpdate = true;
		});
	}

	// MOVES CARD i TO PROGRESS target ON ITS OWN, animate FALSE JUMPS. onEnd RUNS WHEN IT ARRIVES (OR AT ONCE)
	function slide(i, target, animate, duration, delay, onEnd) {
		const c = cards[i];
		const token = ++c.slideToken;
		const from = c.p;
		if (!animate) { c.p = target; place(i); onEnd(); return; }
		animations.add({
			duration, delay,
			update(k) { if (token !== c.slideToken) { return; } c.p = lerp(from, target, k); place(i); },
			onEnd() { if (token === c.slideToken) { onEnd(); } },
		});
	}

	return {
		/**
		 * @description Deals the four cards from the deck to the strip, queen first. The faces are drawn for color.
		 * @param {string} color "w" (outlined symbols) or "b" (solid), the player's colour
		 * @param {boolean} animate false sets them in place at once
		 */
		deal(color, animate) {
			paint(color);
			isDealt = true;
			cards.forEach(function (c, i) {
				c.root.visible = true;
				c.landed = false;
				c.shadow.visible = false;
				slide(i, 1, animate, DEAL_MS, i * DEAL_STAGGER_MS, function () {
					c.landed = true;
					c.shadow.visible = true;
					placeFrame();
					requestRender();
				});
			});
			refreshLift();
		},
		/**
		 * @description Slides the cards back to the deck & hides them there.
		 * @param {boolean} animate false hides them at once
		 */
		putBack(animate) {
			isDealt = false;
			cards.forEach(function (c, i) {
				c.landed = false;
				c.shadow.visible = false;
				slide(i, 0, animate, BACK_MS, 0, function () { c.root.visible = false; requestRender(); });
			});
			refreshLift();
		},
		/**
		 * @description Whether the cards are out, or on their way (the pointer can pick them).
		 * @returns {boolean} true from deal() until putBack()
		 */
		dealt() {
			return isDealt;
		},
		/**
		 * @description The card under a ray.
		 * @param {Raycaster} raycaster already set from the camera & pointer
		 * @returns {number|null} the card's index in CARD_ORDER, null for none or when the cards aren't out
		 */
		hit(raycaster) {
			if (!isDealt) { return null; }
			const first = raycaster.intersectObjects(faceMeshes.filter((m, i) => cards[i].root.visible), false)[0];
			return first ? faceMeshes.indexOf(first.object) : null;
		},
		/**
		 * @description Lifts the card under the pointer (& lights its face), the others go back down.
		 * @param {number|null} index the card, null for none
		 */
		hover(index) {
			if (index === hovered) { return; }
			hovered = index;
			refreshLift();
		},
		/**
		 * @description Lifts the keyboard's card & frames it in gold on the baize.
		 * @param {number|null} index the card, null for none
		 */
		focus(index) {
			if (index === focused) { return; }
			focused = index;
			refreshLift();
		},
		/**
		 * @description Takes the cards, their shadows & the frame out of the room & frees what they own. The template's geometry is the room's to free.
		 */
		dispose() {
			cards.forEach(function (c) {
				c.slideToken++;
				c.liftToken++;
				room.remove(c.root, c.shadow);
				c.texture.dispose();
				c.faceMaterial.dispose();
				c.shadow.material.dispose();
			});
			room.remove(frame);
			backMaterial.dispose();
			shadowGeometry.dispose();
			frame.geometry.dispose();
			frameMaterial.dispose();
		},
	};
}

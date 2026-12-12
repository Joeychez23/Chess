// The glyph brush (art/Glyphs/simple/good-glyphs.html's, design N1's): a filled ribbon in three glow layers on a roughened path,
// with ember sparks. The sigil rings (sigils.js) and Shaken's cage core (shaken/shaken.js) paint with it. A leaf: it imports nothing

export function rnd(a, b) {
	return a + Math.random() * (b - a);
}

export function sample(fn, n) {
	return Array.from({ length: n + 1 }, (_, i) => fn(i / n));
}

export function arc(cx, cy, r, a0, a1, n) {
	return sample((t) => [cx + Math.cos(a0 + (a1 - a0) * t) * r, cy + Math.sin(a0 + (a1 - a0) * t) * r], n);
}

export function seg(ax, ay, bx, by, n) {
	return sample((t) => [ax + (bx - ax) * t, ay + (by - ay) * t], n);
}

// A cubic Bézier from p0 to p3
export function bez(p0, p1, p2, p3, n) {
	return sample(function (t) {
		const u = 1 - t;
		return [0, 1].map((axis) => u * u * u * p0[axis] + 3 * u * u * t * p1[axis] + 3 * u * t * t * p2[axis] + t * t * t * p3[axis]);
	}, n);
}

function normal(pts, i) {
	const a = pts[Math.max(0, i - 1)];
	const b = pts[Math.min(pts.length - 1, i + 1)];
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const length = Math.hypot(dx, dy) || 1;
	return [-dy / length, dx / length];
}

// A hand's wobble: a slow drift along the normal and a little jitter
export function rough(pts, amount) {
	const phase1 = rnd(0, 6);
	const phase2 = rnd(0, 6);
	const waves1 = rnd(2, 4);
	const waves2 = rnd(5, 9);
	return pts.map(([x, y], i) => {
		const t = i / pts.length;
		const drift = amount * (0.7 * Math.sin(t * waves1 * Math.PI + phase1) + 0.3 * Math.sin(t * waves2 * Math.PI + phase2));
		const [nx, ny] = normal(pts, i);
		return [x + nx * drift + rnd(-0.4, 0.4), y + ny * drift + rnd(-0.4, 0.4)];
	});
}

// A zigzag from a to b in `legs` legs, amp out to either side
export function jag(ax, ay, bx, by, legs, amp) {
	const dx = bx - ax;
	const dy = by - ay;
	const length = Math.hypot(dx, dy);
	const nx = -dy / length;
	const ny = dx / length;
	const corners = [[ax, ay]];
	for (let i = 1; i < legs; i++) {
		const side = (i % 2 ? 1 : -1) * amp * rnd(0.5, 1.2);
		corners.push([ax + dx * i / legs + nx * side, ay + dy * i / legs + ny * side]);
	}
	corners.push([bx, by]);
	return corners.slice(1).flatMap((c, i) => seg(...corners[i], ...c, 6));
}

function ribbon(ctx, pts, width, taper) {
	const left = [];
	const right = [];
	const n = pts.length;
	pts.forEach((p, i) => {
		const t = i / (n - 1);
		const swell = taper ? Math.pow(Math.sin(Math.PI * t), 0.55) : 1;
		const halfWidth = width * (0.35 + 0.65 * swell) * (0.85 + 0.3 * Math.sin(t * 9 + width));
		const [nx, ny] = normal(pts, i);
		left.push([p[0] + nx * halfWidth, p[1] + ny * halfWidth]);
		right.push([p[0] - nx * halfWidth, p[1] - ny * halfWidth]);
	});
	ctx.beginPath();
	ctx.moveTo(...left[0]);
	left.forEach((p) => ctx.lineTo(...p));
	right.reverse().forEach((p) => ctx.lineTo(...p));
	ctx.closePath();
	ctx.fill();
}

// Knock out of what is drawn whatever draw() paints (it sets its own styles): a gap where a strand passes over, worn bites
export function cutOut(ctx, draw) {
	ctx.save();
	ctx.globalCompositeOperation = "destination-out";
	draw();
	ctx.restore();
}

/**
 * @description A brush in one palette
 * @param  {[object]} options [colors: { halo, body, core, spark }, each an "rgba(r,g,b," prefix; blurScale: the canvas over the mockup's,
 * as shadowBlur ignores the transform; sparkCount(points): how many sparks a stroke throws]
 * @return {[object]} { stroke(ctx, pts, width, hair, taper = !hair), dots(ctx, pts, n, spread, r0, r1) }
 */
export function createBrush({ colors, blurScale, sparkCount }) {
	// One stroke: a wide halo, the body, a hot core, an engraved line on a heavy one, ember sparks.
	// hair: a hairline (no taper, no engraving); taper: false for a closed loop
	function stroke(ctx, pts, width, hair, taper = !hair) {
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		ctx.shadowColor = colors.halo + "1)";
		ctx.shadowBlur = 34 * blurScale;
		ctx.fillStyle = colors.halo + "0.35)";
		ribbon(ctx, pts, width * 2.6, taper);
		ctx.shadowBlur = 14 * blurScale;
		ctx.fillStyle = colors.body + "0.85)";
		ribbon(ctx, pts, width, taper);
		ctx.shadowBlur = 6 * blurScale;
		ctx.shadowColor = colors.core + "1)";
		ctx.fillStyle = colors.core + "0.95)";
		ribbon(ctx, pts, width * 0.38, taper);
		ctx.restore();
		if (!hair && width > 4) {
			ctx.save();
			ctx.globalCompositeOperation = "destination-out";
			ctx.lineWidth = 1.1;
			ctx.strokeStyle = "rgba(0,0,0,0.55)";
			const offset = pts.map((p, i) => {
				const [nx, ny] = normal(pts, i);
				return [p[0] + nx * width * 0.55, p[1] + ny * width * 0.55];
			});
			ctx.beginPath();
			ctx.moveTo(...offset[2]);
			offset.slice(3, -3).forEach((p) => ctx.lineTo(...p));
			ctx.stroke();
			ctx.restore();
		}
		dots(ctx, pts, sparkCount(pts.length), width * 2, 0.6, 2.2);
	}

	function dots(ctx, pts, n, spread, r0, r1) {
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		for (let i = 0; i < n; i++) {
			const p = pts[Math.floor(rnd(0, pts.length))];
			ctx.fillStyle = colors.spark + rnd(0.3, 0.9) + ")";
			ctx.beginPath();
			ctx.arc(p[0] + rnd(-spread, spread), p[1] + rnd(-spread, spread), rnd(r0, r1), 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}

	return { stroke, dots };
}

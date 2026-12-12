// The halving search the camera fits use (camera/index.js, openingCamera.js). No imports: openingCamera.js stays three-free

/**
 * @description The closest value between near and far where ok() holds (it must hold at far and fail at near), found by
 * halving steps times
 * @param  {[number]} near
 * @param  {[number]} far
 * @param  {[number]} steps
 * @param  {[function]} ok [(value) => truthy]
 * @return {[number]} [the last value ok() held at, far when it never did]
 */
export function bisect(near, far, steps, ok) {
	for (let i = 0; i < steps; i++) {
		const mid = (near + far) / 2;
		if (ok(mid)) { far = mid; } else { near = mid; }
	}
	return far;
}

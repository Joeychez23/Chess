// How far the camera stands from the monitor's glass when zoomed in (camera/index.js zoomSpot). No imports

/**
 * @description The camera distance at which a glass fills part of the view in its tighter dimension
 * @param  {[number]} w [the glass's width]
 * @param  {[number]} h [the glass's height]
 * @param  {[number]} fovDeg [the camera's vertical field of view]
 * @param  {[number]} aspect [the view's width over its height]
 * @param  {[number]} fill [the part of the view to fill]
 * @return {[number]} distance
 */
export function zoomDistance(w, h, fovDeg, aspect, fill = 0.8) {
	const tan = Math.tan((fovDeg * Math.PI) / 360);
	// The farther of the two distances keeps both sides in view.
	return Math.max(h / (2 * tan * fill), w / (2 * tan * aspect * fill));
}

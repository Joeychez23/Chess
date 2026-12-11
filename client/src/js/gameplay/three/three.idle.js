// monitorIdle on its own: pointer/ and camera/ use it, and their tests load this real one over a stubbed three.mount.js
import { view } from "./three.mount.js";

// The monitor is on the desk (or there is none): the board and the camera controls are the player's
export function monitorIdle() {
	return !view.monitor || view.monitor.state === "idle";
}

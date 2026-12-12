// THE NAMES three/camera/ IMPORTS FROM three.mount.js, three.idle.js, board.js, three.table.js, room.js, zoom.js & autoLean.js, FOR THE CAMERA TESTS (A RESOLVE HOOK SWAPS THEM ALL FOR THIS FILE):
// NO WebGL, NO ROOM, NO MONITOR. camera.scratch.js STAYS REAL

export let view = null;
export function setView(v) { view = v; }
export function requestRender() {}
export function setLabels() {}
let relay = () => {};
export function relayPlaques() { relay(); } // index.js's: THE TEST SAYS WHAT A RELAY DOES
export function setRelay(f) { relay = f; }
let idle = true;
export const monitorIdle = () => idle;
export function setIdle(value) { idle = value; } // false: AT THE MONITOR
export function stopGlide() {} // camera.glide.js's (cameraStubHook.js wraps it): NO DAMPED GLIDE HERE

export function turnRoom(group, angle) { group.rotation.y = angle; }
export const zoomDistance = () => 10;
export function setLeanCamera() {}
export const leanSpot = () => null;
export function retryLean() {}

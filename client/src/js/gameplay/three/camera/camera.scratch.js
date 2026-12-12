// The camera code's scratch objects (camera/index.js). A leaf of their own keeps when they are made in the chunk's load (before
// pieces.js's models): fitCamera, an Object3D, takes an id and a uuid as it is made
import { Vector3, Spherical, PerspectiveCamera } from "three";

export const offset = new Vector3(); // Camera position minus what it looks at
export const spherical = new Spherical(); // offset as distance, tilt and angle around the board
export const fitCamera = new PerspectiveCamera(); // smallScreenCamera()'s stand-in, the real one stays where the player put it
export const corner = new Vector3();
export const UP = new Vector3(0, 1, 0);
export const glassCentre = new Vector3(); // zoomSpot()'s scratch
export const glassNormal = new Vector3();
export const glassSize = new Vector3();
export const glassScale = new Vector3();
export const dealShift = new Vector3(); // framedSpot()'s scratch

// Layout of the 3D letter skyline, kept apart from the rendering so it can be
// tested. It mirrors the heat map: the five letter positions are columns that
// run 1-2-3-4-5 from left to right, and the 26 letters are rows running from
// A at the back to Z at the front.

export const SPACING_POS = 3.2; // between position columns (x)
export const SPACING_LETTER = 1.5; // between letter rows (z)
export const TOWER = { width: 2.4, depth: 1.1, maxHeight: 22 };

const cx = (4 * SPACING_POS) / 2;
const cz = (25 * SPACING_LETTER) / 2;
export const HALF = { x: cx, z: cz };

/** Floor position (x, z) of the tower for letter index l (0 = A) and position p (0 = #1). */
export function towerPosition(l, p) {
  return { x: p * SPACING_POS - cx, z: l * SPACING_LETTER - cz };
}

/**
 * Camera: in front of the skyline, above it, looking down the columns.
 * Orbiting is limited to the front half (azimuth within ±MAX_AZIMUTH of
 * straight-on), so the columns can never be seen mirrored as 5-4-3-2-1.
 */
export const CAMERA = {
  position: [0, 40, 38],
  target: [0, 2, 0],
  maxAzimuth: 1.05, // radians, about 60 degrees either side
  maxPolar: 1.35, // radians from straight down; stops the view going under the floor
};

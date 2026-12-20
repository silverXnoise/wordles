import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA, towerPosition } from '../src/explore/skyline-layout.js';

// Screen x (-1 left … 1 right) of a tower seen from a camera orbited by
// `azimuth` radians around the target, the way OrbitControls moves it.
function screenX(l, p, azimuth, polar) {
  const target = new THREE.Vector3(...CAMERA.target);
  const sph = new THREE.Spherical().setFromVector3(new THREE.Vector3(...CAMERA.position).sub(target));
  sph.theta = azimuth;
  if (polar !== undefined) sph.phi = polar;
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
  cam.position.setFromSpherical(sph).add(target);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  const { x, z } = towerPosition(l, p);
  return new THREE.Vector3(x, 5, z).project(cam).x;
}

describe('letter skyline layout', () => {
  it('puts positions 1 to 5 left to right and A at the back', () => {
    for (let p = 1; p < 5; p++) expect(towerPosition(0, p).x).toBeGreaterThan(towerPosition(0, p - 1).x);
    expect(towerPosition(0, 0).z).toBeLessThan(towerPosition(25, 0).z); // A further from the camera than Z
  });

  it.each([0, -CAMERA.maxAzimuth, CAMERA.maxAzimuth, 0.45, -0.45])('reads 1-2-3-4-5 from an azimuth of %s rad', (az) => {
    for (const l of [0, 12, 25]) {
      for (const polar of [undefined, 0.3, CAMERA.maxPolar]) {
        const xs = [0, 1, 2, 3, 4].map((p) => screenX(l, p, az, polar));
        for (let p = 1; p < 5; p++) expect(xs[p]).toBeGreaterThan(xs[p - 1]);
      }
    }
  });
});

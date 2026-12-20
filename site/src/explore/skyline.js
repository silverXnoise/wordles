// 3D "letter skyline": 26 letters x 5 positions, tower height = how many
// answers have that letter in that position.
import { ABC, cssVar, el, fmt, pct } from '../ui/common.js';
import { CAMERA, HALF, TOWER, towerPosition } from './skyline-layout.js';
import { ndc, onTap, stage, textSprite, webglAvailable } from './three-stage.js';

export function skyline(container, A, onPick) {
  if (!webglAvailable()) {
    container.append(el('p', { class: 'empty' }, 'This 3D view needs WebGL, which this browser does not offer. The heat map above shows the same data.'));
    return;
  }
  // No free auto-rotate: a full turn would show the columns mirrored.
  const S = stage(container, { position: CAMERA.position, bloom: 0.75, autoRotate: 0 });
  const { THREE, scene, camera, controls } = S;
  const pos = A.letters.answers.positional;
  const n = A.letters.answers.n;
  const max = Math.max(...pos.flat());
  const cx = HALF.x;
  const cz = HALF.z;

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(20, 40, 25);
  scene.add(key);
  const rim = new THREE.PointLight(0x7c8cff, 180, 120);
  rim.position.set(-30, 18, -20);
  scene.add(rim);

  const grid = new THREE.GridHelper(60, 30, 0x2a3142, 0x1a1f2b);
  grid.position.y = -0.01;
  scene.add(grid);

  const green = new THREE.Color(cssVar('--green'));
  const yellow = new THREE.Color(cssVar('--yellow'));
  const geo = new THREE.BoxGeometry(TOWER.width, 1, TOWER.depth);
  geo.translate(0, 0.5, 0);
  const towers = [];
  const group = new THREE.Group();
  for (let p = 0; p < 5; p++) {
    for (let l = 0; l < 26; l++) {
      const v = pos[p][l];
      const h = Math.max(0.05, (v / max) * TOWER.maxHeight);
      const t = v / max;
      const col = yellow.clone().lerp(green, Math.min(1, t * 1.6));
      const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15 + t * 0.9, roughness: 0.35, metalness: 0.1 });
      const m = new THREE.Mesh(geo, mat);
      const { x, z } = towerPosition(l, p);
      m.position.set(x, 0, z);
      m.scale.y = 0.001;
      m.userData = { p, l, v, h };
      group.add(m);
      towers.push(m);
    }
  }
  scene.add(group);
  // Letter labels down both sides, position labels across the front and back.
  // A soft glow and slightly dimmed colour keep them from blooming too hard.
  const LABEL = { glow: 3, brightness: 0.62 };
  for (let l = 0; l < 26; l++) {
    const { z } = towerPosition(l, 0);
    for (const side of [-1, 1]) {
      const s = textSprite(ABC[l].toUpperCase(), { ...LABEL, color: '#e8ecf5', scale: 1 });
      s.position.set(side * (cx + 2.6), 0.6, z);
      scene.add(s);
    }
  }
  for (let p = 0; p < 5; p++) {
    const { x } = towerPosition(0, p);
    for (const [z, col] of [[cz + 2.4, '#e8ecf5'], [-cz - 2.4, '#a3acbf']]) {
      const s = textSprite(`#${p + 1}`, { ...LABEL, color: col, scale: 1.3 });
      s.position.set(x, 0.7, z);
      scene.add(s);
    }
  }
  controls.target.set(...CAMERA.target);
  controls.maxDistance = 120;
  controls.minDistance = 8;
  controls.minAzimuthAngle = -CAMERA.maxAzimuth;
  controls.maxAzimuthAngle = CAMERA.maxAzimuth;
  controls.maxPolarAngle = CAMERA.maxPolar;

  // A gentle sway from side to side (never round the back) until the user
  // takes over, unless they prefer reduced motion.
  let interacted = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.addEventListener('start', () => { interacted = true; });
  const base = new THREE.Vector3(...CAMERA.position).sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(base);
  let clock = 0;
  S.onFrame((dt) => {
    if (interacted) return;
    clock += dt;
    const s2 = sph.clone();
    s2.theta = 0.45 * Math.sin(clock * 0.25);
    camera.position.setFromSpherical(s2).add(controls.target);
  });

  // Rise animation
  let t = 0;
  S.onFrame((dt) => {
    if (t < 1) {
      t = Math.min(1, t + dt * 0.6);
      for (const m of towers) {
        const delay = (m.userData.p / 5) * 0.4;
        const k = Math.max(0, Math.min(1, (t - delay) / 0.6));
        const e = 1 - (1 - k) ** 3;
        m.scale.y = Math.max(0.001, m.userData.h * e);
      }
    }
  });

  const hud = el('div', { class: 'canvas-hud' }, el('span', { class: 'pill', id: 'sky-info', 'aria-live': 'polite' }, 'Tap a tower'), el('span', { class: 'pill' }, 'Drag · pinch · tap'));
  container.append(hud);
  const info = hud.querySelector('#sky-info');
  const ray = new THREE.Raycaster();
  let selected = null;
  onTap(S.renderer.domElement, (e) => {
    ray.setFromCamera(ndc(e, S.renderer.domElement), camera);
    const hit = ray.intersectObjects(towers)[0];
    if (selected) selected.material.emissiveIntensity = selected.userData.prevE;
    if (!hit) return;
    selected = hit.object;
    selected.userData.prevE = selected.material.emissiveIntensity;
    selected.material.emissiveIntensity = 2.2;
    const { p, l, v } = selected.userData;
    info.textContent = `${ABC[l].toUpperCase()} in position ${p + 1}: ${fmt(v)} answers (${pct(v / n)})`;
    onPick?.(l, p);
  });
}

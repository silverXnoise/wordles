// 3D "letter skyline": 26 letters x 5 positions, tower height = how many
// answers have that letter in that position.
import { ABC, cssVar, el, fmt, pct } from '../ui/common.js';
import { ndc, onTap, stage, textSprite, webglAvailable } from './three-stage.js';

export function skyline(container, A, onPick) {
  if (!webglAvailable()) {
    container.append(el('p', { class: 'empty' }, 'This 3D view needs WebGL, which this browser does not offer. The heat map above shows the same data.'));
    return;
  }
  const S = stage(container, { position: [26, 30, 34], bloom: 0.75, autoRotate: 0.5 });
  const { THREE, scene, camera, controls } = S;
  const pos = A.letters.answers.positional;
  const n = A.letters.answers.n;
  const max = Math.max(...pos.flat());
  const spacingX = 1.6;
  const spacingZ = 2.4;
  const cx = (25 * spacingX) / 2;
  const cz = (4 * spacingZ) / 2;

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
  const geo = new THREE.BoxGeometry(1.1, 1, 1.6);
  geo.translate(0, 0.5, 0);
  const towers = [];
  const group = new THREE.Group();
  for (let p = 0; p < 5; p++) {
    for (let l = 0; l < 26; l++) {
      const v = pos[p][l];
      const h = Math.max(0.05, (v / max) * 22);
      const t = v / max;
      const col = yellow.clone().lerp(green, Math.min(1, t * 1.6));
      const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15 + t * 0.9, roughness: 0.35, metalness: 0.1 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(l * spacingX - cx, 0, p * spacingZ - cz);
      m.scale.y = 0.001;
      m.userData = { p, l, v, h };
      group.add(m);
      towers.push(m);
    }
  }
  scene.add(group);
  for (let l = 0; l < 26; l++) {
    const s = textSprite(ABC[l].toUpperCase(), { color: '#e8ecf5', scale: 1.1 });
    s.position.set(l * spacingX - cx, 0.6, cz + 2.4);
    scene.add(s);
  }
  for (let p = 0; p < 5; p++) {
    const s = textSprite(`#${p + 1}`, { color: '#a3acbf', scale: 1.1 });
    s.position.set(-cx - 2.6, 0.6, p * spacingZ - cz);
    scene.add(s);
  }
  controls.target.set(0, 4, 0);
  controls.maxDistance = 120;
  controls.minDistance = 8;

  // Rise animation
  let t = 0;
  S.onFrame((dt) => {
    if (t < 1) {
      t = Math.min(1, t + dt * 0.6);
      for (const m of towers) {
        const delay = (m.userData.l / 26) * 0.4;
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

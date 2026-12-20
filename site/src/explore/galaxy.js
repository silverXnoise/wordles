// 3D point cloud of all 12,947 accepted words, laid out by PCA of letter
// positions (computed in analysis/analyze.py).
import { cssVar, el, segmented, toast } from '../ui/common.js';
import { ndc, onTap, stage, textSprite, webglAvailable } from './three-stage.js';

const VERT = `
  attribute float size;
  attribute vec3 color;
  varying vec3 vColor;
  varying float vFade;
  uniform float uScale;
  uniform float uTime;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.85 + 0.15 * sin(uTime * 1.7 + position.x * 3.1 + position.y * 2.3);
    gl_PointSize = size * twinkle * uScale / -mv.z;
    vFade = clamp(1.0 - (-mv.z - 20.0) / 220.0, 0.25, 1.0);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  varying vec3 vColor;
  varying float vFade;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor * (0.35 + 0.65 * core), core * core * vFade * 0.85);
  }`;

export function galaxy(container, modeHost, form, words, coords, nA, difficulty) {
  if (!webglAvailable()) {
    container.append(el('p', { class: 'empty' }, 'The word galaxy needs WebGL, which this browser does not offer.'));
    return;
  }
  const S = stage(container, { position: [0, 20, 85], bloom: 0.55, autoRotate: 0.35, fov: 55 });
  const { THREE, scene, camera, controls } = S;
  const W = words.length;
  const SCALE = 42;
  const positions = new Float32Array(W * 3);
  const colors = new Float32Array(W * 3);
  const sizes = new Float32Array(W);
  for (let i = 0; i < W; i++) {
    positions[i * 3] = coords[i][0] * SCALE;
    positions[i * 3 + 1] = coords[i][1] * SCALE;
    positions[i * 3 + 2] = coords[i][2] * SCALE;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uScale: { value: 240 * S.renderer.getPixelRatio() }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);

  // A faint nebula of background dust for depth
  const dust = new THREE.BufferGeometry();
  const dp = new Float32Array(1500 * 3);
  for (let i = 0; i < dp.length; i++) dp[i] = (Math.random() - 0.5) * 400;
  dust.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  scene.add(new THREE.Points(dust, new THREE.PointsMaterial({ color: 0x334, size: 0.6, transparent: true, opacity: 0.6 })));

  const palette = (name) => new THREE.Color(cssVar(name));
  const rainbow = (k, n) => new THREE.Color().setHSL(k / n, 0.75, 0.6);
  let mode = 'type';
  function paint() {
    const g = palette('--green');
    const y = palette('--yellow');
    const dim = new THREE.Color(0x5a6378);
    const diffCols = [g, g, new THREE.Color(0x8fdc86), y, new THREE.Color(0xff9f5a), new THREE.Color(0xff5a7a), new THREE.Color(0xff2a55)];
    for (let i = 0; i < W; i++) {
      let c;
      const ans = i < nA;
      if (mode === 'type') c = ans ? g : dim;
      else if (mode === 'first') c = rainbow(words[i].charCodeAt(0) - 97, 26);
      else if (mode === 'last') c = rainbow(words[i].charCodeAt(4) - 97, 26);
      else c = ans ? diffCols[Math.min(6, difficulty[i] - 1)] : dim;
      const k = ans ? 1 : mode === 'type' || mode === 'difficulty' ? 0.45 : 0.6;
      colors[i * 3] = c.r * k;
      colors[i * 3 + 1] = c.g * k;
      colors[i * 3 + 2] = c.b * k;
      sizes[i] = ans ? 1.25 : 0.7;
    }
    geo.attributes.color.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  }
  paint();
  modeHost.append(segmented([['type', 'Answers vs guesses'], ['first', 'First letter'], ['last', 'Last letter'], ['difficulty', 'Difficulty']], mode, (v) => { mode = v; paint(); }, 'Colour stars by'));

  controls.maxDistance = 220;
  controls.minDistance = 3;
  let flyTo = null;
  S.onFrame((dt, t) => {
    mat.uniforms.uTime.value = t;
    if (flyTo) {
      flyTo.k = Math.min(1, flyTo.k + dt * 0.9);
      const e = 1 - (1 - flyTo.k) ** 3;
      controls.target.lerpVectors(flyTo.fromT, flyTo.toT, e);
      camera.position.lerpVectors(flyTo.fromC, flyTo.toC, e);
      if (flyTo.k >= 1) flyTo = null;
    }
  });

  const hud = el('div', { class: 'canvas-hud' }, el('span', { class: 'pill', 'aria-live': 'polite' }, 'Tap a star'), el('span', { class: 'pill' }, `${W.toLocaleString()} words`));
  container.append(hud);
  const info = hud.firstChild;
  let label = null;
  const marker = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 40), new THREE.MeshBasicMaterial({ color: 0xff7ab6, transparent: true, side: THREE.DoubleSide }));
  marker.visible = false;
  scene.add(marker);
  S.onFrame(() => { if (marker.visible) marker.lookAt(camera.position); });

  function select(i, fly) {
    const p = new THREE.Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    if (label) scene.remove(label);
    label = textSprite(words[i].toUpperCase(), { color: i < nA ? '#a8ff9e' : '#ffe9a0', scale: 2.2 });
    label.position.copy(p).add(new THREE.Vector3(0, 2.4, 0));
    scene.add(label);
    marker.position.copy(p);
    marker.visible = true;
    const neighbours = nearest(i, 6).map((j) => words[j].toUpperCase()).join(', ');
    info.textContent = `${words[i].toUpperCase()} · ${i < nA ? `answer #${i}` : 'accepted guess'} · near ${neighbours}`;
    if (fly) {
      controls.autoRotate = false;
      const dir = camera.position.clone().sub(controls.target).normalize().multiplyScalar(16);
      flyTo = { k: 0, fromT: controls.target.clone(), toT: p, fromC: camera.position.clone(), toC: p.clone().add(dir) };
    }
  }
  function nearest(i, k) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const best = [];
    for (let j = 0; j < W; j++) {
      if (j === i) continue;
      const d = (positions[j * 3] - x) ** 2 + (positions[j * 3 + 1] - y) ** 2 + (positions[j * 3 + 2] - z) ** 2;
      if (best.length < k || d < best[best.length - 1][1]) {
        best.push([j, d]);
        best.sort((a, b) => a[1] - b[1]);
        if (best.length > k) best.pop();
      }
    }
    return best.map((b) => b[0]);
  }
  const ray = new THREE.Raycaster();
  onTap(S.renderer.domElement, (e) => {
    ray.params.Points.threshold = Math.max(0.4, camera.position.distanceTo(controls.target) / 90);
    ray.setFromCamera(ndc(e, S.renderer.domElement), camera);
    const hits = ray.intersectObject(points);
    if (!hits.length) return;
    // Prefer answers, then the closest to the ray.
    hits.sort((a, b) => (b.index < nA) - (a.index < nA) || a.distanceToRay - b.distanceToRay);
    select(hits[0].index, false);
  });
  const index = new Map(words.map((w, i) => [w, i]));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = form.querySelector('input').value.trim().toLowerCase();
    if (!index.has(q)) { toast(`${q.toUpperCase() || 'That'} isn't an accepted word`); return; }
    select(index.get(q), true);
  });
}

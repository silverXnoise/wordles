// A small three.js "stage": renderer, camera, orbit controls and bloom,
// rendering only while the canvas is on screen.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { reducedMotion } from '../ui/common.js';

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

export function stage(container, { fov = 50, bloom = 0.9, position = [0, 30, 60], autoRotate = 0.6 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.append(renderer.domElement);
  renderer.domElement.setAttribute('tabindex', '0');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 2000);
  camera.position.set(...position);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = !reducedMotion() && autoRotate > 0;
  controls.autoRotateSpeed = autoRotate;
  controls.listenToKeyEvents(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), bloom, 0.5, 0.35);
  if (bloom > 0) composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const hooks = [];
  let running = false;
  let visible = false;
  const timer = new THREE.Timer();

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function loop() {
    if (!running) return;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    for (const h of hooks) h(dt, timer.getElapsed());
    controls.update();
    composer.render();
    requestAnimationFrame(loop);
  }
  const io = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible && !running && !document.hidden) {
      running = true;
      timer.update();
      loop();
    } else if (!visible) running = false;
  });
  io.observe(container);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else if (visible && !running) {
      running = true;
      loop();
    }
  });
  // Stop the slow spin once the user takes over.
  controls.addEventListener('start', () => { controls.autoRotate = false; });

  return { THREE, renderer, scene, camera, controls, composer, bloomPass, onFrame: (fn) => hooks.push(fn), resize };
}

/** Canvas text as a sprite texture, for labels in 3D scenes. */
// `glow` is the canvas shadow blur around the letters; `brightness` scales the
// sprite's colour, which also decides how much the scene's bloom picks it up.
export function textSprite(text, { color = '#ffffff', size = 64, font = '700 48px "Space Grotesk", sans-serif', scale = 2, glow = 8, brightness = 1 } = {}) {
  const c = document.createElement('canvas');
  const aspect = Math.max(2, text.length * 0.8);
  c.width = size * aspect;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fillText(text, c.width / 2, size / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  mat.color.setScalar(brightness);
  const s = new THREE.Sprite(mat);
  s.scale.set(scale * aspect, scale, 1);
  return s;
}

/** Translate a pointer event into normalised device coordinates. */
export function ndc(event, dom) {
  const r = dom.getBoundingClientRect();
  return new THREE.Vector2(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
}

/** Treat a pointerdown/up pair with little movement as a tap. */
export function onTap(dom, fn) {
  let sx = 0;
  let sy = 0;
  let t = 0;
  dom.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; t = performance.now(); });
  dom.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8 && performance.now() - t < 500) fn(e);
  });
}

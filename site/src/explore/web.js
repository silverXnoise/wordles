// The one-letter web: answers linked when they differ by exactly one letter.
// d3-force layout drawn on a canvas, with pan/zoom and tap-to-inspect.
import * as d3 from 'd3';
import { cssVar, el, toast } from '../ui/common.js';

export function web(container, info, form, answers, graph) {
  const nodesAll = answers.map((w, i) => ({ id: i, w, deg: graph.degree[i] }));
  const nodes = nodesAll.filter((n) => n.deg > 0);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const links = graph.edges.map(([a, b]) => ({ source: byId.get(a), target: byId.get(b) }));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const l of links) { adj.get(l.source.id).push(l.target); adj.get(l.target.id).push(l.source); }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = el('canvas', { role: 'img', 'aria-label': `Network of ${nodes.length} answers linked by one-letter differences` });
  container.append(canvas);
  const hud = el('div', { class: 'canvas-hud' }, el('span', { class: 'pill', 'aria-live': 'polite' }, 'Tap a word'), el('span', { class: 'pill' }, `${nodes.length.toLocaleString()} answers · ${links.length.toLocaleString()} links`));
  container.append(hud);
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let transform = d3.zoomIdentity;
  let selected = null;
  const colorOf = d3.scaleSequential(d3.interpolateRgbBasis([cssVar('--grey'), cssVar('--yellow'), cssVar('--green'), '#b8ffb0'])).domain([1, 10]);

  function size() {
    width = container.clientWidth;
    height = container.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    draw();
  }
  const sim = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(links).distance(14).strength(0.6))
    .force('charge', d3.forceManyBody().strength(-14).distanceMax(160))
    .force('x', d3.forceX(0).strength(0.035))
    .force('y', d3.forceY(0).strength(0.035))
    .alphaDecay(0.03)
    .on('tick', draw);

  function draw() {
    if (!width) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2 + transform.x, height / 2 + transform.y);
    ctx.scale(transform.k, transform.k);
    const sel = selected ? new Set([selected.id, ...adj.get(selected.id).map((n) => n.id)]) : null;
    ctx.lineWidth = 0.6 / transform.k;
    ctx.strokeStyle = 'rgba(160,175,210,0.18)';
    ctx.beginPath();
    for (const l of links) {
      if (sel && sel.has(l.source.id) && sel.has(l.target.id) && (l.source === selected || l.target === selected)) continue;
      ctx.moveTo(l.source.x, l.source.y);
      ctx.lineTo(l.target.x, l.target.y);
    }
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = cssVar('--accent-2');
      ctx.lineWidth = 1.8 / transform.k;
      ctx.beginPath();
      for (const n of adj.get(selected.id)) { ctx.moveTo(selected.x, selected.y); ctx.lineTo(n.x, n.y); }
      ctx.stroke();
    }
    for (const n of nodes) {
      const r = 1.6 + Math.sqrt(n.deg) * 0.9;
      ctx.globalAlpha = sel && !sel.has(n.id) ? 0.25 : 1;
      ctx.fillStyle = colorOf(n.deg);
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const showAll = transform.k > 2.2;
    ctx.font = `600 ${11 / transform.k}px "JetBrains Mono", monospace`;
    ctx.fillStyle = cssVar('--text') || '#fff';
    ctx.textAlign = 'center';
    for (const n of nodes) {
      if (showAll || n.deg >= 9 || (sel && sel.has(n.id))) ctx.fillText(n.w.toUpperCase(), n.x, n.y - (4 + Math.sqrt(n.deg)) );
    }
  }
  const zoom = d3.zoom().scaleExtent([0.3, 8]).on('zoom', (e) => { transform = e.transform; draw(); });
  d3.select(canvas).call(zoom).call(zoom.transform, d3.zoomIdentity.scale(0.9));

  function pick(px, py) {
    const [x, y] = transform.invert([px - width / 2, py - height / 2]);
    let best = null;
    let bd = (12 / transform.k) ** 2;
    for (const n of nodes) {
      const d = (n.x - x) ** 2 + (n.y - y) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function select(n) {
    selected = n;
    if (n) {
      const nb = adj.get(n.id).map((m) => m.w.toUpperCase()).sort().join(', ');
      hud.firstChild.textContent = `${n.w.toUpperCase()}: ${n.deg} neighbour${n.deg === 1 ? '' : 's'}`;
      info.textContent = `${n.w.toUpperCase()} is one letter away from ${nb}.`;
    }
    draw();
  }
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    select(pick(e.clientX - r.left, e.clientY - r.top));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = form.querySelector('input').value.trim().toLowerCase();
    const i = answers.indexOf(q);
    if (i < 0) { toast(`${q.toUpperCase() || 'That'} isn't an answer`); return; }
    const n = byId.get(i);
    if (!n) { info.textContent = `${q.toUpperCase()} has no one-letter neighbours among the answers. It's one of ${graph.isolated} loners.`; select(null); return; }
    select(n);
    const k = 2.4;
    d3.select(canvas).transition().duration(800).call(zoom.transform, d3.zoomIdentity.translate(-n.x * k, -n.y * k).scale(k));
  });
  new ResizeObserver(size).observe(container);
  size();
  return sim;
}

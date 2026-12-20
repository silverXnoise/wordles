// Shared page chrome: settings toggles, tooltips, data loading, helpers.

export const BASE = import.meta.env.BASE_URL;

const cache = new Map();
export function loadJSON(name) {
  if (!cache.has(name)) cache.set(name, fetch(`${BASE}data/${name}.json`).then((r) => r.json()));
  return cache.get(name);
}

export const fmt = (n, d = 0) =>
  Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
/** Fill every element marked data-count="answers|guesses|total" with the live list sizes. */
export function fillCounts(words) {
  const n = { answers: words.answers.length, guesses: words.guesses.length, total: words.answers.length + words.guesses.length };
  for (const node of document.querySelectorAll('[data-count]')) {
    if (node.dataset.count in n) node.textContent = fmt(n[node.dataset.count]);
  }
}
export const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
export const ABC = 'abcdefghijklmnopqrstuvwxyz';
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}

/** A row of Wordle tiles for a word, optionally coloured by tile states. */
export function tiles(word, states = null, size = '') {
  const wrap = el('span', { class: 'tiles', role: 'img', 'aria-label': describeTiles(word, states) });
  for (let i = 0; i < 5; i++) {
    const t = el('span', { class: `tile ${size}`, 'aria-hidden': 'true', text: word[i] || '' });
    if (states && states[i] !== undefined && states[i] !== null) t.dataset.s = states[i];
    wrap.append(t);
  }
  return wrap;
}

const STATE_NAMES = ['grey', 'yellow', 'green'];
export function describeTiles(word, states) {
  if (!states) return word.toUpperCase();
  return `${word.toUpperCase()}: ${[...word].map((c, i) => `${c.toUpperCase()} ${STATE_NAMES[states[i]] ?? ''}`).join(', ')}`;
}

// --------------------------------------------------------------- tooltip
let tipEl;
export function tip(html, evt) {
  if (!tipEl) {
    tipEl = el('div', { class: 'tooltip', role: 'status', 'aria-live': 'polite' });
    document.body.append(tipEl);
  }
  if (!html) {
    tipEl.classList.remove('show');
    return;
  }
  tipEl.innerHTML = html;
  tipEl.classList.add('show');
  const x = evt.clientX ?? evt.touches?.[0]?.clientX ?? 0;
  const y = evt.clientY ?? evt.touches?.[0]?.clientY ?? 0;
  const r = tipEl.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
  const top = y + r.height + 24 > window.innerHeight ? y - r.height - 14 : y + 16;
  tipEl.style.left = `${left}px`;
  tipEl.style.top = `${top}px`;
}

// ------------------------------------------------------------- settings
const SETTINGS_KEY = 'wordles-explorer-settings';
export const settings = Object.assign({ hc: false, light: false }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
const listeners = new Set();
export function onSettings(fn) {
  listeners.add(fn);
}
function applySettings() {
  document.documentElement.classList.toggle('hc', settings.hc);
  document.documentElement.classList.toggle('light', settings.light);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  listeners.forEach((fn) => fn(settings));
}
applySettings();

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const ICONS = {
  contrast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
};

/** Header with page links and the colour toggles. */
export function header(current) {
  const bar = el(
    'header',
    { class: 'topbar' },
    el('a', { class: 'skip', href: '#main' }, 'Skip to content'),
    el(
      'a',
      { class: 'brand', href: `${BASE}` },
      el('span', { class: 'mini-tiles', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
      el('span', { class: 'name' }, 'Wordle, Decoded'),
    ),
    el(
      'nav',
      { class: 'topnav', 'aria-label': 'Pages' },
      el('a', { href: `${BASE}`, 'aria-current': current === 'explore' ? 'page' : null }, 'Explore'),
      el('a', { href: `${BASE}bot.html`, 'aria-current': current === 'bot' ? 'page' : null }, 'Bot & Lab'),
    ),
  );
  const hc = el('button', { class: 'icon-btn', 'aria-pressed': String(settings.hc), title: 'High-contrast colours (orange and blue)', html: `${ICONS.contrast}<span class="sr-only">High-contrast colours</span>` });
  hc.addEventListener('click', () => {
    settings.hc = !settings.hc;
    hc.setAttribute('aria-pressed', String(settings.hc));
    applySettings();
  });
  const lt = el('button', { class: 'icon-btn', 'aria-pressed': String(settings.light), title: 'Light theme', html: `${ICONS.sun}<span class="sr-only">Light theme</span>` });
  lt.addEventListener('click', () => {
    settings.light = !settings.light;
    lt.setAttribute('aria-pressed', String(settings.light));
    applySettings();
  });
  bar.append(hc, lt);
  document.body.prepend(bar);
}

export function footer() {
  document.body.append(
    el(
      'footer',
      { class: 'site' },
      el('p', {}, 'Word lists from the original Wordle game code, brought up to date from the answer archives listed in the ', el('a', { href: 'https://github.com/silverXnoise/wordles/blob/data-analysis/CREDITS.md' }, 'credits'), ' (', el('a', { href: 'https://github.com/silverXnoise/wordles' }, 'repository'), '). Wordle is a trademark of The New York Times Company; this is an independent fan analysis and is not affiliated with or endorsed by the NYT.'),
      el('p', {}, 'Dates follow the original schedule baked into the game. The NYT has since edited the list and now picks answers by hand, so recent and future dates may differ from what the NYT shows, and answers it added later have no date here.'),
    ),
  );
}

/** Fade sections in as they scroll into view; run callbacks once visible. */
export function onVisible(node, fn, margin = '200px') {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          io.disconnect();
          fn();
        }
    },
    { rootMargin: margin },
  );
  io.observe(node);
}

export function revealAll() {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  document.querySelectorAll('.reveal').forEach((n) => io.observe(n));
}

export function segmented(options, value, onChange, label) {
  const g = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  const btns = options.map(([v, text]) => {
    const b = el('button', { type: 'button', 'aria-pressed': String(v === value), text });
    b.addEventListener('click', () => {
      btns.forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onChange(v);
    });
    return b;
  });
  g.append(...btns);
  return g;
}

export function toast(msg, ms = 1600) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = el('div', { class: 'toast', role: 'alert' });
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

import '../styles/main.css';
import * as d3 from 'd3';
// Adds selection.transition(); imported explicitly so the bundler keeps it.
import 'd3-transition';
import { ALL_GREEN, keyStates, patternToEmoji, patternToTiles, puzzleDate, score, tilesToPattern } from '../core/wordle.js';
import { BASE, cssVar, el, fillCounts, fmt, footer, header, loadJSON, onSettings, settings, tiles, tip, toast } from '../ui/common.js';
import BotWorker from './bot.worker.js?worker';

header('bot');
footer();
const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------ worker RPC
const worker = new BotWorker();
let seq = 0;
const pending = new Map();
worker.onmessage = (e) => {
  const { type, id } = e.data;
  const p = pending.get(id);
  if (!p) return;
  if (type === 'progress') p.progress?.(e.data);
  else {
    pending.delete(id);
    if (type === 'error') p.reject(new Error(e.data.error));
    else p.resolve(e.data.result);
  }
};
function call(type, args, progress) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, progress });
    worker.postMessage({ type, id, args });
  });
}

const [words, strategies] = await Promise.all([loadJSON('words'), loadJSON('strategies')]);
await call('init', { base: BASE });
const answers = words.answers;
const valid = new Set([...answers, ...words.guesses]);
const nA = answers.length;
fillCounts(words);
// history[n] is the index of the answer played as Wordle #n, one a day from
// the epoch. Without it, fall back to the original schedule.
const history = words.history ?? answers.slice(0, Math.min(words.scheduled ?? nA, nA)).map((_, i) => i);
const played = history.length;
const todayIndex = (() => {
  const [y, m, d] = words.epoch.split('-').map(Number);
  const now = new Date();
  return Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86400000);
})();
$('game-number').max = played - 1;
$('game-date').max = puzzleDate(words.epoch, played - 1).toISOString().slice(0, 10);
const opener = await loadJSON('openers');
$('cost-formula').textContent = `h(n) = 1 + ${opener.costA.toFixed(3)}·ln n ${opener.costB < 0 ? '−' : '+'} ${Math.abs(opener.costB).toFixed(3)}·ln² n`;

// ------------------------------------------------------------------ tabs
const tabs = ['play', 'lab', 'how'];
function selectTab(name) {
  for (const t of tabs) {
    const on = t === name;
    $(`tab-${t}`).setAttribute('aria-selected', String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  if (name === 'lab') drawLeaderboard();
}
tabs.forEach((t, i) => {
  $(`tab-${t}`).addEventListener('click', () => { selectTab(t); history.replaceState(null, '', t === 'play' ? location.pathname : `#${t}`); });
  $(`tab-${t}`).addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length];
    selectTab(n);
    $(`tab-${n}`).focus();
  });
});

// ------------------------------------------------------------ game state
const game = {
  mode: 'random',
  answer: null, // null in analyse mode
  label: '',
  history: [], // {guess, pattern}
  input: '',
  coloring: null, // analyse mode: tile states being set for the typed row
  done: false,
  hard: false,
  clues: true,
  pool: 'answers',
  analysis: null,
};

const HELP = {
  random: 'A random word from the answer list, played already or not yet. Type guesses with your keyboard or the one below.',
  today: "Today's puzzle, or the latest one in this site's answer history if today's isn't in it yet.",
  number: 'Replay any puzzle played so far by its number.',
  date: 'Replay the puzzle played on a date.',
  secret: 'Type any accepted word, press New game, and hand the device to a friend. The word stays hidden.',
  analyze: 'Replay a game you played elsewhere: type each guess, press Enter, tap the tiles to match the colours you got, then press Enter again.',
};

function newGame() {
  const mode = $('mode').value;
  game.mode = mode;
  game.history = [];
  game.input = '';
  game.coloring = null;
  game.done = false;
  game.hard = $('hard').checked;
  game.clues = $('clues').checked;
  game.pool = $('pool').value;
  game.answer = null;
  game.label = '';
  $('summary').hidden = true;
  if (mode === 'random') {
    const i = Math.floor(Math.random() * nA);
    game.answer = answers[i];
    game.label = 'a random answer';
  } else if (mode === 'today') {
    const n = Math.min(Math.max(todayIndex, 0), played - 1);
    game.answer = answers[history[n]];
    game.label = `Wordle #${n} (${fmtDate(n)})`;
  } else if (mode === 'number') {
    const n = Math.min(Math.max(parseInt($('game-number').value || '0', 10), 0), played - 1);
    $('game-number').value = n;
    game.answer = answers[history[n]];
    game.label = `Wordle #${n} (${fmtDate(n)})`;
  } else if (mode === 'date') {
    const v = $('game-date').value;
    if (v) {
      const [y, m, d] = v.split('-').map(Number);
      const [ey, em, ed] = words.epoch.split('-').map(Number);
      const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / 86400000);
      if (n < 0 || n >= played) { toast(`Pick a date from ${fmtDate(0)} to ${fmtDate(played - 1)}`); return; }
      game.answer = answers[history[n]];
      game.label = `Wordle #${n} (${fmtDate(n)})`;
    } else { toast('Pick a date first'); return; }
  } else if (mode === 'secret') {
    const s = $('secret').value.trim().toLowerCase();
    if (!valid.has(s)) { toast('Type an accepted five-letter word first'); return; }
    game.answer = s;
    game.label = 'a secret word';
    $('secret').value = '';
    if (!answers.includes(s) && game.pool === 'answers') toast('That word is not on the answer list, so the bot will assume any word could be the answer', 3000);
    if (!answers.includes(s)) { game.pool = 'all'; $('pool').value = 'all'; }
  }
  $('hard').disabled = false;
  $('pool').disabled = false;
  render();
  refresh();
}
const fmtDate = (i) => puzzleDate(words.epoch, i).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

function updateModeFields() {
  const m = $('mode').value;
  $('number-field').hidden = m !== 'number';
  $('date-field').hidden = m !== 'date';
  $('secret-field').hidden = m !== 'secret';
  $('mode-help').textContent = HELP[m];
}
$('mode').addEventListener('change', () => { updateModeFields(); if (['random', 'today', 'analyze'].includes($('mode').value)) newGame(); });
$('new-game').addEventListener('click', newGame);
$('hard').addEventListener('change', () => {
  if (game.history.length) { $('hard').checked = game.hard; toast('Hard mode can only be changed before the first guess'); return; }
  game.hard = $('hard').checked;
  refresh();
});
$('pool').addEventListener('change', () => { game.pool = $('pool').value; refresh(); });
$('clues').addEventListener('change', () => { game.clues = $('clues').checked; refresh(); });
$('game-number').addEventListener('change', () => { $('mode').value = 'number'; newGame(); });
$('game-date').addEventListener('change', () => { $('mode').value = 'date'; newGame(); });

// ---------------------------------------------------------------- board
const board = $('board');
function render() {
  board.innerHTML = '';
  board.classList.toggle('edit', !!game.coloring);
  const rows = Math.max(6, game.history.length + (game.done ? 0 : 1));
  for (let r = 0; r < rows; r++) {
    const row = el('div', { class: 'row', role: 'row' });
    const h = game.history[r];
    const isCurrent = r === game.history.length && !game.done;
    for (let i = 0; i < 5; i++) {
      const t = el('span', { class: 'tile', role: 'gridcell' });
      if (h) {
        t.textContent = h.guess[i];
        t.dataset.s = patternToTiles(h.pattern)[i];
        t.setAttribute('aria-label', `${h.guess[i]} ${['grey', 'yellow', 'green'][patternToTiles(h.pattern)[i]]}`);
      } else if (isCurrent) {
        const ch = game.input[i] || '';
        t.textContent = ch;
        if (ch) t.classList.add('filled');
        if (game.coloring) {
          t.dataset.s = game.coloring[i];
          t.tabIndex = 0;
          t.setAttribute('role', 'button');
          t.setAttribute('aria-label', `${ch}, ${['grey', 'yellow', 'green'][game.coloring[i]]}. Tap to change colour`);
          const cycle = () => { game.coloring[i] = (game.coloring[i] + 1) % 3; render(); board.querySelectorAll('.row')[r].children[i].focus(); };
          t.addEventListener('click', cycle);
          t.addEventListener('keydown', (e) => { if (e.key === ' ' ) { e.preventDefault(); cycle(); } });
        }
      }
      row.append(t);
    }
    if (isCurrent) row.classList.add('current');
    board.append(row);
  }
  paintKeyboard();
}
function animateLastRow(win) {
  const r = board.querySelectorAll('.row')[game.history.length - 1];
  if (!r) return;
  [...r.children].forEach((t, i) => {
    const s = t.dataset.s;
    delete t.dataset.s;
    setTimeout(() => { t.classList.add('flip'); setTimeout(() => { t.dataset.s = s; }, 270); if (win) setTimeout(() => t.classList.add('win'), 700 + i * 90); }, i * 170);
  });
}
function shakeRow() {
  const r = board.querySelectorAll('.row')[game.history.length];
  r?.classList.add('shake');
  setTimeout(() => r?.classList.remove('shake'), 400);
}

// ------------------------------------------------------------- keyboard
const KEYS = ['qwertyuiop', 'asdfghjkl', '↵zxcvbnm⌫'];
const kb = $('keyboard');
for (const row of KEYS) {
  const r = el('div', { class: 'krow' });
  for (const k of row) {
    const label = k === '↵' ? 'Enter' : k === '⌫' ? 'Delete' : k;
    const b = el('button', { type: 'button', class: k === '↵' || k === '⌫' ? 'wide' : '', 'data-key': label, 'aria-label': label, text: k === '↵' ? 'Enter' : k === '⌫' ? '⌫' : k });
    b.addEventListener('click', () => press(label));
    r.append(b);
  }
  kb.append(r);
}
const KEY_STATE = ['not in the word', 'in the word, wrong spot', 'in the right spot'];
function paintKeyboard() {
  const best = keyStates(game.history);
  kb.querySelectorAll('button[data-key]').forEach((b) => {
    const k = b.dataset.key;
    if (k.length === 1 && best[k] !== undefined) {
      b.dataset.s = best[k];
      b.setAttribute('aria-label', `${k}, ${KEY_STATE[best[k]]}`);
    } else {
      delete b.dataset.s;
      if (k.length === 1) b.setAttribute('aria-label', k);
    }
  });
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const a = document.activeElement;
  // Let text fields and menus have their keys; switches (checkboxes) don't need them.
  if (a && (a.tagName === 'SELECT' || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox'))) return;
  if ($('panel-play').hidden) return;
  if (e.key === 'Enter') { if (document.activeElement?.tagName === 'BUTTON' && !document.activeElement.dataset.key) return; e.preventDefault(); press('Enter'); }
  else if (e.key === 'Backspace') press('Delete');
  else if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
});

function press(k) {
  if (game.done) return;
  if (game.coloring) {
    if (k === 'Enter') {
      commit(tilesToPattern(game.coloring));
    } else if (k === 'Delete') {
      game.coloring = null;
      render();
      preview();
    }
    return;
  }
  if (k === 'Enter') submit();
  else if (k === 'Delete') { game.input = game.input.slice(0, -1); render(); preview(); }
  else if (game.input.length < 5) { game.input += k; render(); preview(); }
}

function submit() {
  const g = game.input;
  if (g.length < 5) { toast('Not enough letters'); shakeRow(); return; }
  if (!valid.has(g)) { toast('Not in word list'); shakeRow(); return; }
  if (game.hard) {
    const v = hardViolation(g);
    if (v) { toast(v); shakeRow(); return; }
  }
  if (game.mode === 'analyze') {
    game.coloring = [0, 0, 0, 0, 0];
    render();
    $('preview').innerHTML = '<span>Tap each tile until it matches the colours you got, then press <b>Enter</b>.</span>';
    return;
  }
  commit(score(g, game.answer));
}
function hardViolation(g) {
  for (const { guess, pattern } of game.history) {
    const t = patternToTiles(pattern);
    const need = {};
    for (let i = 0; i < 5; i++) {
      if (t[i] === 2 && g[i] !== guess[i]) return `${['1st', '2nd', '3rd', '4th', '5th'][i]} letter must be ${guess[i].toUpperCase()}`;
      if (t[i] >= 1) need[guess[i]] = (need[guess[i]] || 0) + 1;
    }
    for (const [c, n] of Object.entries(need)) if ([...g].filter((x) => x === c).length < n) return `Guess must contain ${c.toUpperCase()}`;
  }
  return null;
}

async function commit(pattern) {
  game.history.push({ guess: game.input, pattern });
  game.input = '';
  game.coloring = null;
  const win = pattern === ALL_GREEN;
  if (win || game.history.length >= 6) game.done = true;
  $('hard').disabled = true;
  $('pool').disabled = true;
  render();
  animateLastRow(win);
  if (win) setTimeout(() => toast(['Genius', 'Magnificent', 'Impressive', 'Splendid', 'Great', 'Phew'][game.history.length - 1] || 'Solved'), 1100);
  else if (game.done && game.answer) setTimeout(() => toast(game.answer.toUpperCase(), 4000), 1100);
  await refresh();
}

// ----------------------------------------------------- analysis display
let previewTimer;
async function preview() {
  const host = $('preview');
  clearTimeout(previewTimer);
  if (game.input.length < 5) {
    host.innerHTML = game.history.length || game.input ? '' : '<span class="muted">Start typing a guess for live feedback.</span>';
    return;
  }
  const g = game.input;
  if (!valid.has(g)) { host.innerHTML = '<span class="badge bad">Not in word list</span>'; return; }
  host.innerHTML = '<span class="spinner"></span>';
  previewTimer = setTimeout(async () => {
    const m = await call('metrics', { history: game.history, hard: game.hard, pool: game.pool, guess: g, clues: game.clues });
    if (game.input !== g) return;
    if (m.error) { host.innerHTML = `<span class="badge bad">${m.error}</span>`; return; }
    host.innerHTML = '';
    host.append(
      m.hardViolation ? el('span', { class: 'badge bad', text: m.hardViolation }) : '',
      el('span', {}, 'Skill if played ', el('span', { class: 'k', style: { color: skillColour(m.skill) }, text: m.skill ?? '–' })),
      el('span', {}, '· leaves ~', el('span', { class: 'k', text: m.expected < 10 ? m.expected.toFixed(1) : fmt(m.expected) }), ` of ${fmt(m.before)}`),
      el('span', { class: 'muted', text: `· ${m.entropy.toFixed(2)} bits` }),
      m.isCandidate ? el('span', { class: 'badge ok', text: 'could be it' }) : el('span', { class: 'badge', text: "can't be it" }),
      game.history.length && !m.fitsClues ? el('span', { class: 'badge warn', text: 'ignores a clue' }) : '',
      m.best && m.best.word !== g ? el('span', { class: 'muted small', html: `Bot: <b>${m.best.word.toUpperCase()}</b>` }) : el('span', { class: 'badge ok', text: "bot's pick" }),
    );
  }, 120);
}

function skillColour(v) {
  if (v === null || v === undefined) return 'var(--muted)';
  return v >= 85 ? 'var(--green-glow)' : v >= 60 ? 'var(--yellow-glow)' : '#ff8a8a';
}

function gauge(value, label) {
  const w = 90;
  const r = 38;
  const g = el('div', { class: 'gauge', role: 'img', 'aria-label': `${label} ${value ?? 'not scored'}` });
  const svg = d3.create('svg').attr('viewBox', `0 0 ${w} 52`);
  const arc = d3.arc().innerRadius(r - 7).outerRadius(r).startAngle(-Math.PI / 2).cornerRadius(4);
  svg.append('path').attr('transform', `translate(${w / 2},46)`).attr('d', arc({ endAngle: Math.PI / 2 })).attr('fill', 'var(--bg-2)');
  const p = svg.append('path').attr('transform', `translate(${w / 2},46)`).attr('fill', skillColour(value)).style('filter', `drop-shadow(0 0 6px ${skillColour(value)})`);
  const target = value === null || value === undefined ? 0 : value / 99;
  p.transition().duration(900).attrTween('d', () => (t) => arc({ endAngle: -Math.PI / 2 + Math.PI * target * t }));
  g.append(svg.node(), el('span', { class: 'v', style: { color: skillColour(value) }, text: value ?? '–' }), el('span', { class: 'l', text: label }));
  return g;
}

/** One line on information: bits the colours gave against what the guess was worth. */
function bitsLine(s) {
  const diff = s.bits - s.user.entropy;
  const verdict = Math.abs(diff) < 0.05 ? 'about what it was worth' : diff > 0 ? `${diff.toFixed(2)} more than average` : `${(-diff).toFixed(2)} less than average`;
  const left = s.after <= 1 ? 'nothing left to learn' : `${s.bitsAfter.toFixed(2)} bits still to learn`;
  return `<b>Information:</b> these colours told you <b>${s.bits.toFixed(2)} bits</b> (${verdict}), taking you from ${s.bitsBefore.toFixed(2)} to ${left}.`;
}

function stepCard(s, turn) {
  const card = el('article', { class: 'card step-card', 'aria-label': `Guess ${turn}` });
  const head = el('div', { class: 'step-head' }, el('span', { class: 'turn', text: `#${turn}` }), tiles(s.guess, patternToTiles(s.pattern), 'sm'));
  if (s.impossible) {
    card.append(head, el('p', { class: 'muted', text: 'No possible answers were left before this guess. Check the colours in the rows above.' }));
    return card;
  }
  head.append(el('div', { class: 'funnel', 'aria-label': `${s.before} possible answers before, ${s.after} after` }, el('b', { text: fmt(s.before) }), el('span', { class: 'arrow', text: '→' }), el('b', { style: { color: s.after <= 1 ? 'var(--green-glow)' : 'var(--text)' }, text: fmt(s.after) }), el('span', { class: 'small muted', text: s.after === 1 ? 'answer left' : 'answers left' })));
  card.append(head);
  const gauges = el('div', { class: 'gauges' }, gauge(s.skill, 'Skill'), gauge(s.pattern === ALL_GREEN && s.before === 1 ? null : s.luck, 'Luck'));
  const best = s.best[0];
  const same = best && best.word === s.guess;
  const info = el('div', { style: { flex: '1', minWidth: '14rem' } },
    el('p', { style: { margin: 0 }, html: same ? `<b>You matched the bot.</b>` : `The bot would have played <b>${best ? best.word.toUpperCase() : '—'}</b>${best ? ` (about ${best.expected < 10 ? best.expected.toFixed(1) : fmt(best.expected)} left on average, ${best.steps.toFixed(2)} steps).` : '.'}` }),
    el('p', { class: 'small muted', style: { margin: '.3rem 0 0' }, text: `Your guess: about ${s.user.expected < 10 ? s.user.expected.toFixed(1) : fmt(s.user.expected)} left on average, ${s.user.steps.toFixed(2)} steps, ${s.user.entropy.toFixed(2)} bits, ${s.nGroups} colour patterns.${s.isCandidate ? ' It could have been the answer.' : ''}` }),
    s.bits !== null && s.bits !== undefined && s.before > 1 ? el('p', { class: 'small', style: { margin: '.3rem 0 0' }, html: bitsLine(s) }) : '',
    s.hardViolation ? el('p', { class: 'small', style: { color: 'var(--danger)', margin: '.3rem 0 0' }, text: `Not allowed in hard mode: ${s.hardViolation}.` }) : '',
  );
  card.append(el('div', { style: { display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' } }, gauges, info));
  // Distribution of groups: which outcome did you get?
  if (s.groups.length > 1) {
    const max = s.groups[0][1];
    const bars = el('div', { class: 'group-bars', role: 'img', 'aria-label': `Your guess could split the answers into ${s.nGroups} groups; the biggest has ${max}. You got a group of ${s.after}.` });
    for (const [p, c] of s.groups) {
      const b = el('span', { class: p === s.pattern ? 'mine' : '', style: { height: `${Math.max(4, Math.sqrt(c / max) * 100)}%` } });
      b.addEventListener('pointerenter', (e) => tip(`${patternToEmoji(p, settings.hc)}<br>${c} answer${c === 1 ? '' : 's'}${p === s.pattern ? ' (what you got)' : ''}`, e));
      b.addEventListener('pointerleave', () => tip(null));
      bars.append(b);
    }
    card.append(el('div', {}, el('div', { class: 'small muted', style: { marginBottom: '.25rem' }, text: `Every outcome your guess could have had, biggest first. Yours is highlighted.${s.nGroups > s.groups.length ? ` (${s.groups.length} of ${s.nGroups} shown)` : ''}` }), bars));
  }
  if (s.best.length > 1) {
    card.append(el('div', { class: 'small' }, el('span', { class: 'muted', text: 'Other strong options: ' }), ...s.best.slice(1, 5).map((b) => el('span', { class: `chip ${b.isCandidate ? 'g' : ''}`, style: { marginRight: '.25rem' }, title: `${b.steps.toFixed(2)} steps`, text: b.word }))));
  }
  return card;
}

async function refresh() {
  $('suggestions').innerHTML = '<span class="spinner"></span> <span class="muted small">Thinking…</span>';
  const res = await call('analyze', { history: game.history, hard: game.hard, pool: game.pool, clues: game.clues });
  game.analysis = res;
  // Steps, newest first
  const steps = $('steps');
  steps.innerHTML = '';
  res.steps.map((s, i) => stepCard(s, i + 1)).reverse().forEach((c) => steps.append(c));
  if (!res.steps.length) steps.append(el('div', { class: 'card' }, el('p', { class: 'empty', text: 'Each guess you make gets a card here with its skill and luck scores, what the bot would have done, and how the answers split.' })));
  // Remaining
  $('remaining-count').textContent = fmt(res.nRemaining);
  const rem = $('remaining');
  rem.innerHTML = '';
  rem.append(...res.remaining.map((w) => el('button', { class: 'chip', type: 'button', text: w, onclick: () => { if (!game.done) { game.input = w; game.coloring = null; render(); preview(); } } })));
  if (res.nRemaining > res.remaining.length) rem.append(el('span', { class: 'small muted', text: `…and ${fmt(res.nRemaining - res.remaining.length)} more` }));
  // Suggestions
  const sug = $('suggestions');
  sug.innerHTML = '';
  if (game.done) {
    sug.append(el('p', { class: 'muted small', text: 'Game over. Start a new one to see fresh picks.' }));
  } else if (!res.nRemaining) {
    sug.append(el('p', { class: 'empty', text: 'No possible answer fits these colours. If you are analysing a game, check the tile colours.' }));
  } else {
    sug.append(...res.suggestions.map((s, i) => el('button', { type: 'button', onclick: () => { game.input = s.word; game.coloring = null; render(); preview(); } },
      el('span', { class: 'mono faint', text: `${i + 1}` }),
      el('span', {}, el('b', { class: 'mono', text: s.word.toUpperCase() }), ' ', s.isCandidate ? el('span', { class: 'badge ok', text: 'possible' }) : ''),
      el('span', { class: 'meta', text: `${s.steps.toFixed(2)} steps · ~${s.expected < 10 ? s.expected.toFixed(1) : fmt(s.expected)} left · ${s.entropy.toFixed(2)} bits` }))));
    const from = !game.history.length ? 'all accepted words' : game.clues ? 'words that fit every clue so far' : game.hard ? 'hard-mode-legal words, including probes with ruled-out letters' : 'all accepted words, including probes with ruled-out letters';
    $('suggest-note').textContent = res.nRemaining <= 2 ? 'Down to one or two: just guess a possible answer.' : `Ranked from ${from}. Tap one to try it.`;
  }
  if (game.done) showSummary(res);
  preview();
}

async function showSummary(res) {
  const box = $('summary');
  box.hidden = false;
  box.innerHTML = '';
  const won = game.history.at(-1)?.pattern === ALL_GREEN;
  const scored = res.steps.filter((s) => s.skill !== null && s.skill !== undefined);
  const lucky = res.steps.filter((s) => s.luck !== null && s.luck !== undefined && s.pattern !== ALL_GREEN);
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const skill = avg(scored.map((s) => s.skill));
  const luck = avg(lucky.map((s) => s.luck));
  const answer = game.answer || (won ? game.history.at(-1).guess : null);
  box.append(
    el('h3', { text: won ? `Solved in ${game.history.length}` : game.answer ? `The answer was ${game.answer.toUpperCase()}` : 'Game over' }),
    el('div', { class: 'gauges' }, gauge(skill, 'Avg skill'), gauge(luck, 'Avg luck')),
  );
  const gained = res.steps.filter((x) => x.bits !== null && x.bits !== undefined && x.before > 1);
  if (won && gained.length && res.steps[0]?.before > 1) {
    const total = res.steps[0].bitsBefore;
    box.append(el('p', { class: 'small', style: { margin: '.6rem 0 0' }, html: `Finding one answer out of ${fmt(res.steps[0].before)} takes <b>${total.toFixed(2)} bits</b>. Your guesses collected them like this: ${gained.map((x) => `<span class="mono">${x.guess.toUpperCase()}</span> ${x.bits.toFixed(2)}`).join(' · ')}.` }));
  }
  if (answer) {
    const path = (await call('botPath', { answer, hard: game.hard, pool: game.pool, clues: game.clues })).path;
    const pathOpen = (await call('botPath', { answer, hard: game.hard, pool: game.pool, clues: game.clues, opener: game.history[0].guess })).path;
    const row = (p) => el('div', { style: { display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginTop: '.3rem' } }, ...p.map((x) => tiles(x.guess, patternToTiles(x.pattern), 'xs')));
    box.append(
      el('p', { style: { margin: '.8rem 0 0' }, html: `The bot solves ${game.label ? game.label : 'this'} in <b>${path.length}</b>:` }), row(path),
      game.history[0].guess !== path[0].guess ? el('p', { class: 'small muted', style: { margin: '.6rem 0 0' }, html: `Starting from your ${game.history[0].guess.toUpperCase()}, it takes <b>${pathOpen.length}</b>:` }) : '',
      game.history[0].guess !== path[0].guess ? row(pathOpen) : '',
    );
  }
  const share = `Wordle, Decoded ${won ? game.history.length : 'X'}/6${game.hard ? '*' : ''}\nSkill ${skill ?? '–'} · Luck ${luck ?? '–'}\n${game.history.map((h) => patternToEmoji(h.pattern, settings.hc)).join('\n')}`;
  const btn = el('button', { class: 'btn', type: 'button', text: 'Copy result' });
  btn.addEventListener('click', async () => { try { await navigator.clipboard.writeText(share); toast('Copied'); } catch { toast('Could not copy'); } });
  box.append(el('div', { style: { display: 'flex', gap: '.6rem', marginTop: '1rem', flexWrap: 'wrap' } }, btn, el('button', { class: 'btn ghost', type: 'button', text: 'New game', onclick: newGame })));
}

$('show-remaining').addEventListener('click', () => {
  const r = $('remaining');
  r.hidden = !r.hidden;
  $('show-remaining').setAttribute('aria-expanded', String(!r.hidden));
  $('show-remaining').textContent = r.hidden ? 'Show them (spoilers)' : 'Hide them';
});

// ---------------------------------------------------------------- lab
const labRuns = [];
$('lab-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const op = $('lab-opener').value.trim().toLowerCase();
  if (!valid.has(op)) { toast('The opener has to be an accepted word'); return; }
  const heuristic = $('lab-heuristic').value;
  const hard = $('lab-hard').checked;
  const clues = $('lab-clues').checked;
  $('lab-run').disabled = true;
  $('lab-progress').hidden = false;
  const bar = $('lab-progress').querySelector('span');
  bar.style.width = '0';
  $('lab-phase').textContent = 'Starting…';
  try {
    const res = await call('simulate', { opener: op, heuristic, hard, clues }, (p) => {
      $('lab-phase').textContent = `${p.phase}… ${Math.round(p.value * 100)}%`;
      bar.style.width = `${p.value * 100}%`;
    });
    bar.style.width = '100%';
    $('lab-phase').textContent = `Done in ${res.seconds.toFixed(1)} s.`;
    labRuns.push(res);
    showLab(res);
    drawLeaderboard();
  } catch (err) {
    toast(err.message);
  } finally {
    $('lab-run').disabled = false;
  }
});

const HEUR = { steps: 'fewest steps', entropy: 'most information', information: 'information + chance', expected: 'smallest groups' };
function showLab(r) {
  const host = $('lab-results');
  host.innerHTML = '';
  const c1 = el('div', { class: 'card' },
    el('h3', { html: `${r.opener.toUpperCase()} <span class="badge">${HEUR[r.heuristic]}</span> ${r.hard ? '<span class="badge warn">hard</span>' : ''} ${r.clues ? '<span class="badge ok">fits clues</span>' : ''}` }),
    el('div', { class: 'stats', style: { margin: '.4rem 0 1rem' } },
      el('div', { class: 'stat' }, el('b', { text: r.mean.toFixed(3) }), el('span', { text: 'average guesses' })),
      el('div', { class: 'stat' }, el('b', { text: r.max }), el('span', { text: 'worst game' })),
      el('div', { class: 'stat' }, el('b', { text: r.fails }), el('span', { text: 'games over 6' }))),
    el('div', { class: 'chart', id: 'lab-hist' }),
    el('p', { class: 'small muted', html: `Toughest: ${r.worst.filter((w) => w[1] >= 5).slice(0, 12).map(([w, n]) => `${w} (${n})`).join(', ') || 'nothing took more than 4'}` }),
    el('form', { class: 'form-row', id: 'lab-lookup' },
      el('label', { class: 'field' }, 'How long does this strategy take on…', el('input', { type: 'text', maxlength: '5', placeholder: 'an answer', style: { width: '8rem' }, autocapitalize: 'none', spellcheck: 'false' })),
      el('button', { class: 'btn ghost', type: 'submit', text: 'Look up' }),
      el('span', { class: 'small', 'aria-live': 'polite' })));
  host.append(c1);
  const lf = c1.querySelector('#lab-lookup');
  lf.addEventListener('submit', (e) => {
    e.preventDefault();
    const w = lf.querySelector('input').value.trim().toLowerCase();
    const i = answers.indexOf(w);
    lf.querySelector('span').textContent = i < 0 ? `${w.toUpperCase()} is not an answer.` : `${w.toUpperCase()}: ${r.perAnswer[i]} guesses.`;
  });
  // Decision tree
  const tree = el('div', { class: 'card tree' }, el('h3', { text: 'What the bot plays next' }), el('p', { class: 'small muted', text: `After ${r.opener.toUpperCase()}, each colour pattern leads to a different second guess. Open a branch to see the third.` }));
  for (const ch of r.tree.children.slice(0, 40)) tree.append(branch(ch, r.opener));
  if (r.tree.children.length > 40) tree.append(el('p', { class: 'small muted', text: `…and ${r.tree.children.length - 40} rarer patterns.` }));
  host.append(tree);
  // Draw once both cards are in place, so the chart measures its final width.
  requestAnimationFrame(() => histogram($('lab-hist'), r.distribution));
}
function branch(node, prevGuess) {
  const summary = el('summary', {}, tiles(prevGuess, patternToTiles(node.pattern), 'xs'), node.solved ? el('b', { text: 'solved' }) : el('span', { html: `${node.size} left → <b class="mono">${node.guess.toUpperCase()}</b>` }));
  if (node.solved || !node.children?.length) return el('div', { class: 'small', style: { display: 'flex', gap: '.5rem', alignItems: 'center', padding: '.15rem 0 .15rem .9rem' } }, ...summary.childNodes);
  const d = el('details', {}, summary);
  d.addEventListener('toggle', () => {
    if (d.open && d.children.length === 1) for (const ch of node.children) d.append(branch(ch, node.guess));
  }, { once: false });
  return d;
}
function histogram(container, dist) {
  const w = container.clientWidth || 400;
  const h = 200;
  container.innerHTML = '';
  const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', `Guess distribution: ${dist.map((v, i) => `${i < 6 ? i + 1 : 'over 6'}: ${v}`).join(', ')}`);
  const x = d3.scaleBand(d3.range(7), [10, w - 10]).padding(0.15);
  const y = d3.scaleLinear([0, d3.max(dist)], [h - 28, 14]);
  const g = svg.selectAll('g').data(dist).join('g');
  g.append('rect').attr('x', (d, i) => x(i)).attr('width', x.bandwidth()).attr('rx', 4).attr('y', h - 28).attr('height', 0)
    .attr('fill', (d, i) => (i < 3 ? cssVar('--green') : i < 5 ? cssVar('--yellow') : '#ff5a7a'))
    .transition().duration(800).delay((d, i) => i * 60).attr('y', (d) => y(d)).attr('height', (d) => h - 28 - y(d));
  g.append('text').attr('x', (d, i) => x(i) + x.bandwidth() / 2).attr('y', (d) => y(d) - 4).attr('text-anchor', 'middle').attr('fill', 'var(--text)').style('font-size', '11px').text((d) => (d ? fmt(d) : ''));
  g.append('text').attr('x', (d, i) => x(i) + x.bandwidth() / 2).attr('y', h - 8).attr('text-anchor', 'middle').attr('fill', 'var(--muted)').style('font-weight', 700).text((d, i) => (i < 6 ? i + 1 : '7+'));
}
function drawLeaderboard() {
  const host = $('lab-board');
  if (!host || $('panel-lab').hidden) return;
  const rows = [...strategies.simulations.map((s) => ({ ...s, mine: false })), ...labRuns.map((s) => ({ ...s, mine: true }))].sort((a, b) => a.mean - b.mean);
  const w = host.clientWidth || 600;
  const rowH = 26;
  const m = { l: 230, r: 70 };
  host.innerHTML = '';
  const svg = d3.select(host).append('svg').attr('viewBox', `0 0 ${w} ${rows.length * rowH + 8}`).attr('role', 'img').attr('aria-label', rows.map((r) => `${r.opener} ${HEUR[r.heuristic]}${r.hard ? ' hard' : ''}${r.clues ? ' fits clues' : ''}: ${r.mean.toFixed(3)}`).join('; '));
  const x = d3.scaleLinear([3.3, d3.max(rows, (r) => r.mean) + 0.05], [m.l, w - m.r]);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${i * rowH + 4})`);
  g.append('text').attr('x', m.l - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').attr('fill', (d) => (d.mine ? cssVar('--accent-2') : cssVar('--text'))).style('font-size', '12px').style('font-family', 'var(--font-mono)')
    .text((d) => `${d.mine ? '★ ' : ''}${d.opener.toUpperCase()} · ${HEUR[d.heuristic]}${d.hard ? ' · hard' : ''}${d.clues ? ' · clues' : ''}`);
  g.append('rect').attr('x', m.l).attr('y', 4).attr('height', rowH - 8).attr('rx', 4).attr('fill', (d) => (d.mine ? cssVar('--accent-2') : d.hard ? cssVar('--yellow') : cssVar('--green'))).attr('width', (d) => Math.max(2, x(d.mean) - m.l));
  g.append('text').attr('x', (d) => x(d.mean) + 6).attr('y', rowH / 2).attr('dy', '0.35em').attr('fill', 'var(--muted)').style('font-size', '11px').text((d) => `${d.mean.toFixed(3)}${d.fails ? ` · ${d.fails}✗` : ''}`);
}
onSettings(() => { render(); drawLeaderboard(); });

// --------------------------------------------------------------- start
updateModeFields();
const hash = location.hash.slice(1);
if (hash.startsWith('play=')) {
  $('mode').value = 'number';
  $('game-number').value = parseInt(hash.slice(5), 10) || 0;
  updateModeFields();
} else if (tabs.includes(hash)) selectTab(hash);
newGame();

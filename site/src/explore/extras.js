// Hero animation, heat map, families, calendar and fact cards.
import { costTable } from '../core/wordle.js';
import { ABC, cssVar, el, fmt, pct, reducedMotion, segmented, tiles } from '../ui/common.js';

// ------------------------------------------------------------------ hero
export function hero(tileHost, canvas, statsHost, A) {
  const words = ['wordle', 'crane', 'ghost', 'jazzy', 'salet', 'nymph', 'eerie', 'kayak', 'crypt', 'fuzzy', 'abhor', 'queue'].filter((w) => w.length === 5);
  let k = 0;
  const show = () => {
    const w = words[k++ % words.length];
    const states = [...w].map((_, i) => (i + k) % 3);
    tileHost.innerHTML = '';
    tileHost.append(...[...w].map((ch, i) => {
      const t = el('span', { class: 'tile glow', text: ch });
      setTimeout(() => { t.classList.add('flip'); setTimeout(() => (t.dataset.s = states[i]), 260); }, i * 140);
      return t;
    }));
  };
  show();
  if (!reducedMotion()) setInterval(show, 3600);

  const stats = [
    [A.counts.answers, 'possible answers'],
    [A.counts.guesses, 'extra accepted guesses'],
    [243, 'colour patterns per guess'],
  ];
  for (const [n, label] of stats) {
    const b = el('b', { text: '0' });
    statsHost.append(el('div', { class: 'stat' }, b, el('span', { text: label })));
    const t0 = performance.now();
    const step = (t) => {
      const k2 = Math.min(1, (t - t0) / 1400);
      b.textContent = fmt(Math.round(n * (1 - (1 - k2) ** 3)));
      if (k2 < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Background: drifting glowing tiles with letters.
  const ctx = canvas.getContext('2d');
  const tilesBg = Array.from({ length: 34 }, () => ({
    x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.9, ch: ABC[Math.floor(Math.random() * 26)], s: Math.floor(Math.random() * 3), r: Math.random() * Math.PI,
  }));
  let mx = 0;
  let my = 0;
  window.addEventListener('pointermove', (e) => { mx = e.clientX / window.innerWidth - 0.5; my = e.clientY / window.innerHeight - 0.5; }, { passive: true });
  let running = true;
  new IntersectionObserver((en) => { running = en[0].isIntersecting; if (running) requestAnimationFrame(frame); }).observe(canvas);
  function frame(t) {
    if (!running) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cols = [cssVar('--grey'), cssVar('--yellow'), cssVar('--green')];
    for (const p of tilesBg) {
      const sz = 26 * p.z + 8;
      if (!reducedMotion()) p.y -= 0.00012 * p.z * 16;
      if (p.y < -0.1) { p.y = 1.1; p.x = Math.random(); }
      const x = p.x * w + mx * 40 * p.z;
      const y = p.y * h + my * 30 * p.z;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.r + (reducedMotion() ? 0 : t / 9000) * p.z);
      ctx.globalAlpha = 0.12 + p.z * 0.22;
      ctx.shadowColor = cols[p.s];
      ctx.shadowBlur = 18;
      ctx.fillStyle = cols[p.s];
      ctx.beginPath();
      ctx.roundRect(-sz / 2, -sz / 2, sz, sz, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${sz * 0.55}px "Space Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.ch.toUpperCase(), 0, 1);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// --------------------------------------------------------------- heatmap
export function heatmap(host, controls, detail, A, words) {
  let list = 'answers';
  let sel = [ABC.indexOf('s'), 0];
  const answers = words.answers;
  const guesses = words.guesses;
  function render() {
    host.innerHTML = '';
    const s = A.letters[list];
    const max = Math.max(...s.positional.flat());
    host.append(el('span'), ...[1, 2, 3, 4, 5].map((p) => el('span', { class: 'h', text: `#${p}` })));
    const g = cssVar('--green');
    for (let l = 0; l < 26; l++) {
      host.append(el('span', { class: 'rowlab', text: ABC[l] }));
      for (let p = 0; p < 5; p++) {
        const v = s.positional[p][l];
        const t = Math.sqrt(v / max);
        const b = el('button', {
          type: 'button',
          'aria-pressed': String(sel[0] === l && sel[1] === p),
          'aria-label': `${ABC[l].toUpperCase()} in position ${p + 1}: ${v} words`,
          style: { background: `color-mix(in srgb, ${g} ${Math.round(t * 100)}%, var(--bg-2))`, color: t > 0.55 ? '#08110a' : 'var(--muted)' },
          text: v > max * 0.25 ? String(v) : '',
          onclick: () => { sel = [l, p]; render(); },
        });
        host.append(b);
      }
    }
    showDetail();
  }
  function showDetail() {
    const [l, p] = sel;
    const ch = ABC[l];
    const s = A.letters[list];
    const v = s.positional[p][l];
    const [gp, yp] = A.tileOdds[l][p];
    const pool = list === 'answers' ? answers : guesses;
    const examples = pool.filter((w) => w[p] === ch);
    const pick = examples.slice().sort(() => Math.random() - 0.5).slice(0, 18);
    const bestPos = [0, 1, 2, 3, 4].sort((a, b) => s.positional[b][l] - s.positional[a][l])[0];
    detail.innerHTML = '';
    detail.append(
      el('div', { style: { display: 'flex', gap: '1rem', alignItems: 'center' } },
        tiles([0, 1, 2, 3, 4].map((i) => (i === p ? ch : ' ')).join(''), [0, 1, 2, 3, 4].map((i) => (i === p ? 2 : null))),
        el('div', {}, el('div', { class: 'big', text: fmt(v) }), el('div', { class: 'muted small', text: `${list === 'answers' ? 'answers' : 'other guesses'} with ${ch.toUpperCase()} in position ${p + 1} (${pct(v / s.n)})` }))),
      el('h4', { style: { marginTop: '1rem' }, text: `Guess ${ch.toUpperCase()} in position ${p + 1}, and against a random answer it turns…` }),
      el('div', { class: 'bar-mini', style: { height: '1.1rem', borderRadius: '6px' } },
        el('span', { style: { width: pct(gp), background: 'var(--green)' }, title: 'green' }),
        el('span', { style: { width: pct(yp), background: 'var(--yellow)' }, title: 'yellow' }),
        el('span', { style: { width: pct(1 - gp - yp), background: 'var(--grey)' }, title: 'grey' })),
      el('p', { class: 'small muted', style: { marginTop: '.4rem' }, html: `<b style="color:var(--green-glow)">green ${pct(gp)}</b> · <b style="color:var(--yellow-glow)">yellow ${pct(yp)}</b> · grey ${pct(1 - gp - yp)}` }),
      el('p', { class: 'small', text: `${ch.toUpperCase()}'s favourite seat is position ${bestPos + 1}.` }),
      el('div', { class: 'wordcloud' }, ...pick.map((w) => el('span', { class: 'chip', html: [...w].map((c, i) => (i === p ? `<b style="color:var(--green-glow)">${c}</b>` : c)).join('') }))),
    );
  }
  controls.append(segmented([['answers', 'Answers'], ['guesses', 'Other guesses']], list, (v) => { list = v; render(); }, 'Word list'));
  render();
  return (l, p) => { sel = [l, p]; render(); };
}

// -------------------------------------------------------------- families
export function families(host, A) {
  for (const f of A.families.slice(0, 9)) {
    const mask = f.mask;
    const states = [...mask].map((c) => (c === '_' ? null : 2));
    host.append(
      el('div', { class: 'card reveal family' },
        el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' } },
          tiles(mask.replace('_', '?'), states, 'sm'),
          el('span', { class: 'badge warn', text: `${f.words.length} answers` })),
        el('div', { class: 'members' }, ...f.words.map((w) => el('span', { class: 'chip', html: [...w].map((c, i) => (mask[i] === '_' ? `<b style="color:var(--yellow-glow)">${c}</b>` : c)).join('') }))),
        el('p', { class: 'small muted', style: { margin: 0 }, text: f.words.length > 6 ? `Guessing them one by one could take ${f.words.length} tries. A guess that tests several of the swap letters at once is the way out.` : 'Each guess can only rule out one at a time if you stick to the pattern.' })),
    );
  }
  const big = A.familiesAll[0];
  host.append(el('div', { class: 'card reveal family' },
    el('h3', { text: 'Counting every accepted word' }),
    el('p', { class: 'small', html: `The biggest family among all ${fmt(A.counts.total)} accepted words is <b>${big.mask.toUpperCase().replace('_', '?')}</b>, with ${big.size} members (${big.answers} of them answers):` }),
    el('div', { class: 'members' }, ...big.words.map((w) => el('span', { class: 'chip', text: w })))));
}

// -------------------------------------------------------------- calendar
export function calendar(host, modeHost, detail, words, S, A) {
  const answers = words.answers;
  // history[n] is the index (in answers) of the word played as Wordle #n, one
  // puzzle a day from the epoch. Older data without it falls back to the
  // original schedule.
  const history = words.history ?? answers.slice(0, words.scheduled ?? answers.length).map((_, i) => i);
  const [ey, em, ed] = words.epoch.split('-').map(Number);
  const epoch = Date.UTC(ey, em - 1, ed);
  const latest = history.length - 1;
  const SCR = [1, 3, 3, 2, 1, 4, 2, 4, 1, 8, 5, 1, 3, 1, 1, 3, 10, 1, 1, 1, 1, 4, 4, 8, 4, 10];
  const scrabble = answers.map((w) => [...w].reduce((s, c) => s + SCR[c.charCodeAt(0) - 97], 0));
  const firstPlayed = new Map();
  history.forEach((a, n) => { if (!firstPlayed.has(a)) firstPlayed.set(a, n); });
  const repeatOf = (n) => (firstPlayed.get(history[n]) < n ? firstPlayed.get(history[n]) : null);
  const editorFrom = A.counts.editorFrom ?? history.length;
  let mode = 'difficulty';
  let selected = null;
  const colorFor = (n) => {
    const a = history[n];
    if (mode === 'difficulty' || mode === 'hard') {
      const d = S.difficulty[mode === 'hard' ? 'hard' : 'normal'][a];
      return ['', 'var(--green)', 'var(--green)', 'color-mix(in srgb, var(--green) 55%, var(--yellow))', 'var(--yellow)', '#ff9f5a', '#ff5a7a', '#ff2a55'][Math.min(7, d)];
    }
    if (mode === 'scrabble') {
      const t = Math.min(1, (scrabble[a] - 5) / 15);
      return `color-mix(in srgb, var(--accent-2) ${Math.round(t * 100)}%, var(--bg-2))`;
    }
    if (mode === 'source') {
      if (repeatOf(n) !== null) return 'var(--accent-2)';
      return n < editorFrom ? 'var(--grey)' : 'var(--green)';
    }
    const repeats = new Set(answers[a]).size < 5;
    return repeats ? 'var(--yellow)' : 'var(--grey)';
  };
  const dateOf = (n) => new Date(epoch + n * 86400000);
  function render() {
    host.innerHTML = '';
    const byYear = new Map();
    history.forEach((a, n) => {
      const d = dateOf(n);
      const y = d.getUTCFullYear();
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push([n, d]);
    });
    // Each year is a grid of weeks (columns) by weekdays (rows). Every square is
    // placed explicitly twice: --c/--r for one row of weeks, and --c2/--r2 for
    // narrow screens, where the year is split into two halves stacked one above
    // the other so it fits a phone without scrolling.
    let cols = 0;
    for (const days of byYear.values()) cols = Math.max(cols, Math.ceil((days[0][1].getUTCDay() + days.length) / 7));
    const half = Math.ceil(cols / 2);
    host.style.setProperty('--cols', cols);
    host.style.setProperty('--half', half);
    for (const [y, days] of byYear) {
      const grid = el('div', { class: 'cal-days', role: 'group', 'aria-label': String(y) });
      const pad = days[0][1].getUTCDay();
      days.forEach(([n, d], i) => {
        const week = Math.floor((pad + i) / 7);
        const day = (pad + i) % 7;
        const second = week >= half;
        const place = { '--c': week + 1, '--r': day + 1, '--c2': (second ? week - half : week) + 1, '--r2': day + 1 + (second ? 8 : 0) };
        const label = `${d.toISOString().slice(0, 10)}, Wordle #${n}: ${answers[history[n]]}`;
        const b = el('button', { type: 'button', 'aria-label': label, title: label, class: n === latest ? 'today' : '', 'aria-pressed': String(selected === n), style: { background: colorFor(n) } });
        for (const [k, v] of Object.entries(place)) b.style.setProperty(k, v);
        b.addEventListener('click', () => { selected = n; show(n); host.querySelectorAll('[aria-pressed="true"]').forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); });
        grid.append(b);
      });
      host.append(el('div', { class: 'cal-year' }, el('span', { class: 'y', text: y }), grid));
    }
    const legend = {
      difficulty: 'Green: the bot needed 2–3 guesses. Yellow: 4. Orange to red: 5 or more.',
      hard: 'Hard mode. Green: 2–3 guesses. Yellow: 4. Orange to red: 5 or more (red past 6 is a loss).',
      scrabble: 'Brighter pink means a higher Scrabble score.',
      source: `Grey: the original schedule, followed until ${fmtDay(editorFrom - 1)}. Green: chosen by the NYT's editor. Pink: a word used before.`,
      repeats: 'Yellow days have a repeated letter in the answer.',
    }[mode];
    host.append(el('p', { class: 'small muted', text: legend }));
  }
  function fmtDay(n) {
    return dateOf(n).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }
  function show(n) {
    const a = history[n];
    detail.innerHTML = '';
    const word = el('span', { class: 'chip g', style: { fontSize: '1.1rem' }, text: answers[a] });
    const again = repeatOf(n);
    detail.append(
      el('b', { text: dateOf(n).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) }),
      ` · Wordle #${n} · `, word,
      el('span', { class: 'muted', text: ` · bot: ${S.difficulty.normal[a]} guesses (hard mode ${S.difficulty.hard[a]}) · Scrabble ${scrabble[a]}${again !== null ? ` · also played as Wordle #${again}` : ''}` }),
      el('a', { href: `./bot.html#play=${n}`, style: { marginLeft: '.6rem' }, text: 'Play it →' }),
    );
  }
  modeHost.append(segmented([['difficulty', 'Bot difficulty'], ['hard', 'Hard mode'], ['scrabble', 'Scrabble score'], ['source', 'Who picked it'], ['repeats', 'Repeated letters']], mode, (v) => { mode = v; render(); }, 'Colour days by'));
  render();
  if (history.length) {
    detail.innerHTML = '';
    detail.append(`${fmt(history.length)} puzzles so far, from cigar on ${fmtDay(0)} to ${fmtDay(history.length - 1)}. `,
      el('span', { class: 'muted', text: `${fmt(firstPlayed.size)} different words; ${fmt(history.length - firstPlayed.size)} have been used twice.` }));
  }
}

// ------------------------------------------------------------------ facts
export function facts(host, A, S, words) {
  const f = A.facts;
  const L = A.likeness;
  const lst = (arr, n = 40) => el('div', { class: 'wordcloud' }, ...arr.slice(0, n).map((w) => el('span', { class: 'chip', text: Array.isArray(w) ? w.join(' ↔ ') : w })));
  const plural = A.suffixes[0];
  const cards = [
    [f.palindromesAnswers.length, 'answers read the same backwards', lst(f.palindromesAnswers), `Among all accepted words there are ${f.palindromesAll.length}.`],
    [f.noVowels.length, 'answers have no A, E, I, O or U', lst(f.noVowels), `Y does the heavy lifting. Accepted words with no vowels at all, Y included: ${f.noVowelsNoY.slice(0, 8).join(', ')}.`],
    [f.alphabetical.length, 'answers have their letters in alphabetical order', lst(f.alphabetical), `Allowing a repeated letter adds ${f.alphabeticalLoose.length - f.alphabetical.length} more, like ${f.alphabeticalLoose.filter((w) => !f.alphabetical.includes(w)).slice(0, 4).join(', ')}. Reverse order: ${f.reverseAlphabetical.join(', ')}.`],
    [f.triplesAnswers.length, 'answers use one letter three times', lst(f.triplesAnswers), 'Wordle gives no hint about how many copies a letter has until you guess them.'],
    [f.oneRow.qwertyuiop.length, 'answers can be typed on the top keyboard row', lst(f.oneRow.qwertyuiop, 30), `Middle row only: ${f.oneRow.asdfghjkl.join(', ') || 'none'}. Bottom row: none, as it has no vowels.`],
    [f.leftHand.length, 'answers can be typed with only your left hand', lst(f.leftHand, 24), `Right hand only: ${f.rightHand.length}, such as ${f.rightHand.slice(0, 6).join(', ')}.`],
    [pct(plural.answerShare), 'of answers end in a single S', el('p', {}, `Against ${pct(plural.guessShare)} of the other accepted words. The original creator left plurals out of the answers on purpose, so an S at the end is rarely worth guessing.`), `${plural.answers} answers still end in S, words like ${words.answers.filter((w) => w.endsWith('s') && !w.endsWith('ss')).slice(0, 6).join(', ')}.`],
    [`${f.absentByPosition.join('').length}`, 'letters never sit in certain positions of any answer', el('div', {}, ...f.absentByPosition.map((s, i) => el('p', { class: 'small', style: { margin: '0.1rem 0' }, html: `Position ${i + 1}: <b>${s ? s.toUpperCase().split('').join(', ') : 'everything shows up'}</b>` }))), 'No answer starts with X, and none ends with J, Q or V.'],
    [f.biggestAnagramSets[0].length, 'accepted words share the same five letters', lst(f.biggestAnagramSets[0]), `Among answers, the biggest anagram sets: ${f.answerAnagramSets.slice(0, 4).map((s) => s.join('/')).join('; ')}.`],
    [f.topScrabble[0].toUpperCase(), 'is the highest-scoring answer in Scrabble', lst(f.topScrabble), `Lowest: ${f.lowScrabble.slice(0, 6).join(', ')}. Highest of all accepted words: ${f.topScrabbleAll.slice(0, 4).join(', ')}.`],
    [f.rareLetters.q.length, 'answers contain a Q, and every one has a U', lst(f.rareLetters.q), `J: ${f.rareLetters.j.length} answers. X: ${f.rareLetters.x.length}. Z: ${f.rareLetters.z.length}.`],
    [L.leastAnswerLike[0].toUpperCase(), 'is the least answer-like word Wordle accepts', lst(L.leastAnswerLike, 16), 'Scored by how unusual each letter is in its position, compared with real answers.'],
    [L.mostAnswerLikeGuesses[0].toUpperCase(), 'looks the most like an answer, but never will be', lst(L.mostAnswerLikeGuesses, 16), 'These accepted words have the most typical letters in the most typical places, yet are not on the answer list.'],
    [f.semordnilapsBothAnswers.length, 'pairs of answers are each other backwards', lst(f.semordnilapsBothAnswers, 30), `Counting all accepted words as the reversed half gives ${f.semordnilaps.length} pairs.`],
    [A.graph.isolated, 'answers have no neighbour one letter away', el('p', {}, `They are the loners of the one-letter web. The most connected answer is ${A.graph.mostConnected[0][0].toUpperCase()}, with ${A.graph.mostConnected[0][1]} neighbours.`), 'Loners are easier to pin down once you have a few greens.'],
    [S.simulations.find((s) => s.hard)?.fails ?? 0, 'answers beat the bot in hard mode', lst(A.difficultySummary.hardestHard.filter((x) => x[1] > 6).map((x) => x[0])), 'With greens locked in, the bot can\'t play a probing guess, so families like ?OUND and ?IGHT can run it out of turns.'],
  ];
  for (const [num, title, body, extra] of cards) {
    const card = el('div', { class: 'fact reveal', role: 'button', tabindex: '0', 'aria-expanded': 'false' },
      el('div', { class: 'inner' },
        el('div', { class: 'face front' }, el('div', { class: 'num', text: String(num) }), el('div', { style: { fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: '1.1rem' }, text: title }), el('div', { class: 'hint', text: 'Tap to flip ↻' })),
        el('div', { class: 'face back' }, el('div', { style: { fontWeight: 700 }, text: title }), body, el('p', { class: 'small muted', style: { margin: 0 }, text: extra }))));
    const flip = () => { card.classList.toggle('flipped'); card.setAttribute('aria-expanded', String(card.classList.contains('flipped'))); };
    card.addEventListener('click', flip);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    host.append(card);
  }
}

export { costTable };

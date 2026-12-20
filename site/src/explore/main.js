import '../styles/main.css';
import { ALL_GREEN, encodeWords, patternToTiles, scoreCodes } from '../core/wordle.js';
import { el, fillCounts, fmt, footer, header, loadJSON, onSettings, onVisible, pct, revealAll, segmented, tiles, toast } from '../ui/common.js';
import * as C from './charts.js';
import { calendar, facts, families, heatmap, hero } from './extras.js';
import { bitsPerTurn, botsAndPeople, informationIntro, letterBits, twoStepTable } from './information.js';

header('explore');
footer();
const $ = (id) => document.getElementById(id);

const [A, words, S] = await Promise.all([loadJSON('analysis'), loadJSON('words'), loadJSON('strategies')]);
const all = [...words.answers, ...words.guesses];
const nA = words.answers.length;
const index = new Map(all.map((w, i) => [w, i]));
fillCounts(words);

hero($('hero-tiles'), $('hero-bg'), $('hero-stats'), A);

// Redraw colour-dependent charts when the theme changes.
const redraws = [];
onSettings(() => redraws.forEach((fn) => fn()));
const lazy = (id, fn) => onVisible($(id), () => { const r = fn(); if (typeof r === 'function') redraws.push(r); });

// Chapter 1
lazy('alpha-chart', () => C.alphabet(A, $('alpha-controls'), $('alpha-chart'), $('alpha-note')));
{
  const a = A.letters.answers;
  const g = A.letters.guesses;
  const top = [...a.containing.keys()].sort((x, y) => a.containing[y] - a.containing[x]);
  const ab = 'abcdefghijklmnopqrstuvwxyz';
  const sRatio = g.containing[18] / g.n / (a.containing[18] / a.n);
  $('alpha-insight').innerHTML = `<strong>${top.slice(0, 5).map((i) => ab[i].toUpperCase()).join(', ')}</strong> are the workhorses: E alone is in ${pct(a.containing[4] / a.n, 0)} of answers. The surprise is <strong>S</strong>: common in the accepted words (${pct(g.containing[18] / g.n, 0)}) but far less so in answers (${pct(a.containing[18] / a.n, 0)}), about ${sRatio.toFixed(1)}× rarer. Chapter 4 explains why.`;
}

// Chapter 2
let pickHeat;
lazy('heat', () => { pickHeat = heatmap($('heat'), $('heat-controls'), $('heat-detail'), A, words); });
lazy('skyline', () => {
  import('./skyline.js').then((m) => m.skyline($('skyline'), A, (l, p) => pickHeat?.(l, p)));
});

// Chapter 3
lazy('vowel-chart', () => C.vowels(A, $('vowel-chart'), $('vowel-controls')));
lazy('unique-chart', () => C.unique(A, $('unique-chart'), $('unique-note')));
lazy('cv-chart', () => C.cvShapes(A, $('cv-chart')));

// Chapter 4
lazy('suffix-chart', () => C.suffixes(A, $('suffix-chart')));
{
  const s = A.suffixes;
  const get = (p) => s.find((x) => x.label.startsWith(p));
  const pl = get('ends in S (not');
  const ed = get('ends in ED');
  $('rules-insight').innerHTML = `<strong>No plurals, almost no past tenses.</strong> ${pct(pl.guessShare, 0)} of the accepted words end in a single S, but only ${pl.answers} answers do (${pct(pl.answerShare)}), and those are words like <em>focus</em> or <em>truss</em>, not plurals. Words ending in ED make up ${pct(ed.guessShare)} of the accepted words and ${pct(ed.answerShare)} of answers. The answer list was curated from common, “base form” words, so a trailing S or ED is almost never the answer.`;
}

// Chapter 5
lazy('chord', () => C.chord(A, $('chord'), $('chord-note')));
lazy('bigram-chart', () => C.bigrams(A, $('bigram-chart'), $('starts'), $('ends')));

// Chapter 6
lazy('galaxy-view', () => {
  Promise.all([import('./galaxy.js'), loadJSON('galaxy')]).then(([m, coords]) =>
    m.galaxy($('galaxy-view'), $('galaxy-mode'), $('galaxy-search'), all, coords, nA, S.difficulty.normal));
});

// Chapter 7
let scatter;
let O;
const codes = encodeWords(all);
function openerDetail(word) {
  const i = index.get(word);
  const host = $('opener-detail');
  host.innerHTML = '';
  if (i === undefined) {
    host.append(el('p', { class: 'empty' }, `${word.toUpperCase() || 'That'} isn't a word Wordle accepts.`));
    return;
  }
  const rankBy = (arr, better) => 1 + arr.reduce((n, v) => n + (better(v, arr[i]) ? 1 : 0), 0);
  const rank = rankBy(O.steps, (a, b) => a < b);
  const rankE = rankBy(O.entropy, (a, b) => a > b);
  const groups = new Map();
  for (let a = 0; a < nA; a++) {
    const p = scoreCodes(codes, i, a);
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(a);
  }
  const dist = [...groups.entries()].map(([p, arr]) => [p, arr.length]).sort((x, y) => y[1] - x[1]);
  const biggest = dist[0];
  const exampleBig = groups.get(biggest[0]).slice(0, 8).map((a) => all[a]);
  host.append(
    el('div', { style: { display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' } }, tiles(word, null), el('span', { class: `badge ${i < nA ? 'ok' : ''}`, text: i < nA ? 'possible answer' : 'accepted guess' })),
    el('table', { class: 'data', style: { marginTop: '.8rem' } },
      el('tbody', {},
        el('tr', {}, el('td', { text: 'Rank (fewest steps)' }), el('td', { class: 'num', html: `<b>#${fmt(rank)}</b> of ${fmt(all.length)}` })),
        el('tr', {}, el('td', { text: 'Rank (information)' }), el('td', { class: 'num', text: `#${fmt(rankE)}` })),
        el('tr', {}, el('td', { text: 'Estimated guesses to solve' }), el('td', { class: 'num', text: O.steps[i].toFixed(3) })),
        el('tr', {}, el('td', { text: 'Information' }), el('td', { class: 'num', text: `${O.entropy[i].toFixed(2)} bits` })),
        el('tr', {}, el('td', { text: 'Answers left on average' }), el('td', { class: 'num', text: O.expected[i].toFixed(1) })),
        el('tr', {}, el('td', { text: 'Different colour patterns' }), el('td', { class: 'num', text: `${dist.length} of 243` })),
        el('tr', {}, el('td', { text: 'Worst case' }), el('td', { class: 'num', text: `${biggest[1]} answers left` })))),
    el('h4', { class: 'small muted', style: { margin: '1rem 0 .3rem' }, text: 'Every colour pattern it can produce, biggest group first' }),
    el('div', { class: 'chart', id: 'opener-bars' }),
    el('p', { class: 'small muted', html: `Worst case ${C.patternEmoji(biggest[0])} leaves ${biggest[1]} answers, such as ${exampleBig.join(', ')}.` }),
  );
  C.patternBars($('opener-bars'), dist, nA);
  scatter?.highlight(i);
}
lazy('opener-scatter', () => {
  loadJSON('openers').then((o) => {
    O = o;
    scatter = C.openerScatter($('opener-scatter'), all, O, nA, (w) => { $('opener-q').value = w; openerDetail(w); });
    openerDetail('salet');
    redraws.push(() => scatter.draw());
  });
});
$('opener-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const w = $('opener-q').value.trim().toLowerCase();
  if (!O) return;
  openerDetail(w);
});
function openerTable(rows, host) {
  host.innerHTML = '';
  host.append(el('table', { class: 'data' },
    el('thead', {}, el('tr', {}, el('th', { text: 'Word' }), el('th', { class: 'num', text: 'Rank' }), el('th', { class: 'num', text: 'Steps' }), el('th', { class: 'num', text: 'Bits' }), el('th', { class: 'num', text: 'Avg left' }))),
    el('tbody', {}, ...rows.map((r) => el('tr', {},
      el('td', {}, el('button', { class: 'chip ' + (r.answer ? 'g' : ''), type: 'button', text: r.word, title: 'Score this opener', onclick: () => { $('opener-q').value = r.word; openerDetail(r.word); $('openers').scrollIntoView({ behavior: 'smooth' }); } })),
      el('td', { class: 'num', text: `#${fmt(r.rankSteps)}` }),
      el('td', { class: 'num', text: r.steps.toFixed(3) }),
      el('td', { class: 'num', text: r.entropy.toFixed(2) }),
      el('td', { class: 'num', text: r.expected.toFixed(1) }))))));
}
{
  const ops = A.openers;
  let which = 'bestSteps';
  const draw = () => openerTable(ops[which].slice(0, 12), $('best-table'));
  $('best-controls').append(segmented([['bestSteps', 'Fewest steps'], ['bestEntropy', 'Most bits'], ['bestAnswers', 'Possible answers'], ['worst', 'Worst']], which, (v) => { which = v; draw(); }, 'Rank by'));
  draw();
  openerTable(ops.famous.slice().sort((a, b) => a.rankSteps - b.rankSteps), $('famous-table'));
}

// Chapter 8: information
if (A.information) {
  informationIntro(A, $('info-stats'), $('info-example'));
  lazy('letter-bits', () => letterBits(A, $('letter-bits'), $('letter-bits-note')));
  lazy('turn-bits', () => bitsPerTurn(A, $('turn-bits'), $('luck-bits'), $('turn-bits-note')));
  lazy('bots-people', () => botsAndPeople(A, S, $('bots-people')));
  if (A.openers.bestTwoStep) twoStepTable(A, $('two-step'), (w) => { $('opener-q').value = w; if (O) openerDetail(w); $('openers').scrollIntoView({ behavior: 'smooth' }); });
}

// Chapter 9
families($('families'), A);
$('web-note').textContent = `${fmt(A.graph.edges.length)} links join answers that differ by a single letter. ${fmt(A.graph.isolated)} answers have no such neighbour and are left out. Bigger, brighter dots have more neighbours. Pinch or scroll to zoom; labels appear as you zoom in.`;
lazy('web', () => import('./web.js').then((m) => m.web($('web'), $('web-info'), $('web-search'), words.answers, A.graph)));

// Chapter 10
lazy('diff-chart', () => C.difficulty(S, $('diff-chart')));
lazy('strategy-chart', () => C.strategyBars(S, $('strategy-chart')));
{
  const rows = A.difficultySummary.hardest.slice(0, 12);
  $('hardest').append(el('table', { class: 'data' },
    el('thead', {}, el('tr', {}, el('th', { text: 'Answer' }), el('th', { class: 'num', text: 'Normal' }), el('th', { class: 'num', text: 'Hard' }), el('th', { text: '' }))),
    el('tbody', {}, ...rows.map(([w, n, h]) => el('tr', {},
      el('td', {}, el('span', { class: 'chip', text: w })),
      el('td', { class: 'num', text: n }),
      el('td', { class: 'num', text: h > 6 ? `${h} ✗` : h }),
      el('td', {}, el('a', { href: `./bot.html#play=${words.answers.indexOf(w)}`, text: 'Try it' })))))));
  $('hardest').append(el('p', { class: 'note', text: `Normal mode: the bot averaged ${A.difficultySummary.normal.mean.toFixed(2)} guesses and never needed more than ${A.difficultySummary.normal.max}. Hard mode: ${A.difficultySummary.hard.mean.toFixed(2)} on average, with ${A.difficultySummary.hard.fails} losses.` }));
}

// Chapter 11
lazy('calendar', () => calendar($('calendar'), $('cal-mode'), $('cal-detail'), $('spoilers'), words, S, A));

// Chapter 12
facts($('facts'), A, S, words);

revealAll();

// Highlight the chapter in view in the chapter bar.
const links = [...document.querySelectorAll('#chapnav a')];
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${e.target.id}`));
      const active = links.find((a) => a.classList.contains('active'));
      const bar = $('chapnav');
      // Scroll only the chip bar sideways; scrollIntoView would also move the page.
      if (active) bar.scrollTo({ left: active.offsetLeft - bar.clientWidth / 2 + active.clientWidth / 2, behavior: 'smooth' });
    }
  }
}, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('section.chapter').forEach((s) => io.observe(s));

export { ALL_GREEN, patternToTiles, toast };

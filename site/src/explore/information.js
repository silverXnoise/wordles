// Chapter: information. Bits, entropy and redundancy, following Cameron
// Abbasian's paper on information entropy in Wordle and the sources it cites
// (Shannon 1948, 3Blue1Brown 2022). The numbers come from
// analysis/information.py via analysis.json; docs/entropy.md explains them.
import * as d3 from 'd3';
import 'd3-transition';
import { cssVar, el, fmt, pct, reducedMotion, tip, tiles } from '../ui/common.js';
import { responsive } from './charts.js';

const T = () => (reducedMotion() ? 0 : 900);
const colors = () => ({
  green: cssVar('--green'), yellow: cssVar('--yellow'), grey: cssVar('--grey'),
  accent: cssVar('--accent'), pink: cssVar('--accent-2'), text: cssVar('--text'), muted: cssVar('--muted'), line: cssVar('--line'),
});

function svgFor(container, height) {
  container.innerHTML = '';
  const width = container.clientWidth || 600;
  const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${width} ${height}`).attr('role', 'img');
  return { svg, width };
}

/** Headline numbers and the paper's worked example. */
export function informationIntro(A, statsHost, exampleHost) {
  const I = A.information;
  const best = A.openers.bestEntropy[0];
  statsHost.append(
    el('div', { class: 'stat' }, el('b', { text: I.answers.bits.toFixed(2) }), el('span', { text: `bits to find one answer out of ${fmt(I.answers.words)}` })),
    el('div', { class: 'stat' }, el('b', { text: I.maxGuessBits.toFixed(2) }), el('span', { text: 'bits at most from one guess (243 colour patterns)' })),
    el('div', { class: 'stat' }, el('b', { text: best.entropy.toFixed(2) }), el('span', { text: `bits from the best first guess, ${best.word.toUpperCase()}` })),
    el('div', { class: 'stat' }, el('b', { text: pct(I.answers.redundancy, 0) }), el('span', { text: 'of a five-letter string is redundant in the answers' })),
  );
  const ex = I.paperExamples?.craneHurry;
  if (ex) {
    const toStates = (s) => [...s].map((c) => (c === 'G' ? 2 : c === 'Y' ? 1 : 0));
    exampleHost.append(
      el('div', { style: { display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' } },
        tiles('crane', toStates(ex.pattern)),
        el('p', { style: { margin: 0, flex: '1', minWidth: '14rem' }, html: `Against <b>HURRY</b>, CRANE turns up one yellow R. Only <b>${fmt(ex.after)}</b> of the ${fmt(ex.before)} answers fit, so those colours had a probability of ${ex.after}/${fmt(ex.before)} and told you <b>log<sub>2</sub>(${fmt(ex.before)} ÷ ${ex.after}) = ${ex.bits.toFixed(2)} bits</b>. The paper's version, on the old list of 2,315 answers, left 90 words and 4.68 bits.` })),
    );
  }
  const ray = I.paperExamples?.craneRayon;
  if (ray) {
    exampleHost.append(el('p', { class: 'small muted', style: { margin: '.8rem 0 0' }, html: `When CRANE instead shows a yellow R, A and N, ${ray.answers.length} answers fit (${ray.answers.join(', ')}). RAYON gives each of them a different colour pattern, so it is worth log<sub>2</sub> ${ray.answers.length} = ${ray.bestBits.toFixed(2)} bits, the most possible. ${ray.nBest > 1 ? `${ray.nBest - 1} other words do just as well, among them ${ray.bestWords.filter((w) => w !== 'rayon').slice(0, 4).join(', ')}.` : ''}` }));
  }
}

/** Bits carried by each letter: alone, and given the letters before it. */
export function letterBits(A, container, note) {
  const I = A.information;
  const draw = () => {
    const c = colors();
    const rows = d3.range(5).map((i) => ({ pos: i + 1, alone: I.positional.answers[i], given: I.chain.answers[i] }));
    const height = 250;
    const { svg, width } = svgFor(container, height);
    const m = { t: 18, r: 10, b: 36, l: 34 };
    const x0 = d3.scaleBand(rows.map((r) => r.pos), [m.l, width - m.r]).padding(0.22);
    const x1 = d3.scaleBand(['alone', 'given'], [0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear([0, Math.log2(26)], [height - m.b, m.t]);
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5)).call((g) => g.select('.domain').remove()).selectAll('text').attr('class', 'label');
    svg.append('line').attr('x1', m.l).attr('x2', width - m.r).attr('y1', y(Math.log2(26))).attr('y2', y(Math.log2(26))).attr('stroke', c.muted).attr('stroke-dasharray', '3 4');
    svg.append('text').attr('x', width - m.r).attr('y', y(Math.log2(26)) - 4).attr('text-anchor', 'end').attr('class', 'label').text('any letter, equally likely: 4.70 bits');
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d) => `translate(${x0(d.pos)},0)`);
    g.selectAll('rect').data((d) => [['alone', d.alone, d.pos], ['given', d.given, d.pos]]).join('rect')
      .attr('x', (d) => x1(d[0])).attr('width', x1.bandwidth()).attr('rx', 3).attr('fill', (d) => (d[0] === 'alone' ? c.accent : c.green))
      .attr('y', y(0)).attr('height', 0)
      .on('pointerenter pointermove', (e, d) => tip(`<b>Position ${d[2]}</b><br>${d[0] === 'alone' ? 'On its own' : 'Knowing the letters before it'}: ${d[1].toFixed(2)} bits`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).attr('y', (d) => y(d[1])).attr('height', (d) => y(0) - y(d[1]));
    g.append('text').attr('x', x0.bandwidth() / 2).attr('y', height - 14).attr('text-anchor', 'middle').attr('class', 'label-strong').text((d) => `${d.pos}`);
    svg.attr('aria-label', `Bits per letter position in the answers. On its own: ${rows.map((r) => r.alone.toFixed(2)).join(', ')}. Given the letters before it: ${rows.map((r) => r.given.toFixed(2)).join(', ')}.`);
  };
  const sum = I.chain.answers.reduce((a, b) => a + b, 0);
  note.innerHTML = `On its own each letter of an answer carries about 4 bits, ${I.independentBits.toFixed(1)} for the five together. But letters lean on each other: once you know the first four, the fifth is nearly settled (${I.chain.answers[4].toFixed(2)} bits). Given the letters before them the five add up to exactly ${sum.toFixed(2)} bits, log<sub>2</sub> of ${fmt(I.answers.words)}. Shannon called the unused share <b>redundancy</b>: ${pct(I.answers.redundancy, 0)} for the answers and ${pct(I.all.redundancy, 0)} for all ${fmt(I.all.words)} accepted words, close to his estimate of about 50% for written English, the level at which, he noted, crossword puzzles just become possible.`;
  return responsive(container, draw);
}

/** Bits learned per turn by the bot, and the luck of the first guess in bits. */
export function bitsPerTurn(A, container, luckHost, note) {
  const G = A.information.games;
  const draw = () => {
    const c = colors();
    const turns = G.turns.filter((t) => t.expected > 0.005);
    const height = 70 + 24;
    const { svg, width } = svgFor(container, height);
    const m = { l: 6, r: 6 };
    const x = d3.scaleLinear([0, G.totalBits], [m.l, width - m.r]);
    let acc = 0;
    const segs = turns.map((t) => {
      // Bits learned on this turn, averaged over every game (0 for games already won).
      const v = (t.expected * t.games) / A.counts.answers;
      const s = { ...t, v, x0: acc };
      acc += v;
      return s;
    });
    const pal = [c.green, c.yellow, c.accent, c.pink, c.muted, c.grey];
    svg.selectAll('rect').data(segs).join('rect').attr('y', 10).attr('height', 40).attr('rx', 4)
      .attr('x', (d) => x(d.x0)).attr('width', 0).attr('fill', (d, i) => pal[i % pal.length])
      .on('pointerenter pointermove', (e, d) => tip(`<b>Guess ${d.turn}</b><br>${d.expected.toFixed(2)} bits on average in the ${fmt(d.games)} games still going`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).delay((d, i) => i * 120).attr('width', (d) => Math.max(0, x(d.x0 + d.v) - x(d.x0) - 2));
    svg.selectAll('text.t').data(segs.filter((d) => x(d.x0 + d.v) - x(d.x0) > 34)).join('text').attr('class', 't label-strong')
      .attr('x', (d) => x(d.x0) + 6).attr('y', 35).style('fill', '#111').text((d) => `#${d.turn} ${d.v.toFixed(1)}`);
    svg.append('text').attr('class', 'label').attr('x', width - m.r).attr('y', 70 + 14).attr('text-anchor', 'end').text(`${G.totalBits.toFixed(2)} bits in total`);
    svg.attr('aria-label', `Bits learned per guess, averaged over all answers: ${segs.map((d) => `guess ${d.turn} ${d.v.toFixed(2)}`).join(', ')}.`);
  };
  const drawLuck = () => {
    const c = colors();
    const L = G.luckFirst;
    const bins = L.counts.map((n, i) => ({ a: L.edges[i], b: L.edges[i + 1], n })).filter((d, i, arr) => d.n || (arr.slice(0, i).some((x) => x.n) && arr.slice(i).some((x) => x.n)));
    const height = 170;
    const { svg, width } = svgFor(luckHost, height);
    const m = { t: 10, r: 10, b: 30, l: 10 };
    const x = d3.scaleLinear([bins[0].a, bins.at(-1).b], [m.l, width - m.r]);
    const y = d3.scaleLinear([0, d3.max(bins, (d) => d.n)], [height - m.b, m.t]);
    svg.selectAll('rect').data(bins).join('rect').attr('x', (d) => x(d.a) + 1).attr('width', (d) => Math.max(1, x(d.b) - x(d.a) - 2)).attr('rx', 2)
      .attr('fill', (d) => (d.b <= 0 ? c.pink : c.green)).attr('y', y(0)).attr('height', 0)
      .on('pointerenter pointermove', (e, d) => tip(`${d.a > 0 ? '+' : ''}${d.a} to ${d.b > 0 ? '+' : ''}${d.b} bits<br>${fmt(d.n)} answers`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).attr('y', (d) => y(d.n)).attr('height', (d) => y(0) - y(d.n));
    svg.append('g').attr('transform', `translate(0,${height - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat((v) => `${v > 0 ? '+' : ''}${v}`)).selectAll('text').attr('class', 'label');
    svg.attr('aria-label', `Histogram of first-guess luck in bits for ${G.opener.toUpperCase()}: mean ${L.mean.toFixed(2)}, spread ${L.sd.toFixed(2)}.`);
  };
  const t1 = G.turns[0];
  note.innerHTML = `Every game has to learn the same ${G.totalBits.toFixed(2)} bits. The bot, opening with <b>${G.opener.toUpperCase()}</b>, gets ${t1.expected.toFixed(2)} of them from its first guess and most of the rest from its second. Below: how much more or less than the expected ${t1.expected.toFixed(2)} bits the first guess actually told the bot, over all ${fmt(A.counts.answers)} answers. Averaged over every answer, what a guess tells you always equals what it was expected to tell you; the spread (±${G.luckFirst.sd.toFixed(1)} bits) is luck.`;
  const r1 = responsive(container, draw);
  const r2 = responsive(luckHost, drawLuck);
  return () => { r1(); r2(); };
}

/** Openers ranked by the information from two guesses (3Blue1Brown). */
export function twoStepTable(A, host, onPick) {
  const rows = A.openers.bestTwoStep.slice(0, 10);
  host.innerHTML = '';
  host.append(el('table', { class: 'data' },
    el('thead', {}, el('tr', {}, el('th', { text: 'Word' }), el('th', { class: 'num', text: '1st guess' }), el('th', { class: 'num', text: '+ 2nd' }), el('th', { class: 'num', text: 'Total bits' }), el('th', { class: 'num', text: 'Steps rank' }))),
    el('tbody', {}, ...rows.map((r) => el('tr', {},
      el('td', {}, el('button', { class: `chip ${r.answer ? 'g' : ''}`, type: 'button', text: r.word, title: 'Score this opener', onclick: () => onPick(r.word) })),
      el('td', { class: 'num', text: r.bits1.toFixed(2) }),
      el('td', { class: 'num', text: r.bits2.toFixed(2) }),
      el('td', { class: 'num', html: `<b>${r.total.toFixed(2)}</b>` }),
      el('td', { class: 'num', text: `#${fmt(r.rankSteps)}` }))))));
  host.append(el('p', { class: 'note', text: `For each of the ${A.openers.twoStepPool} openers with the most first-guess bits (plus a few famous ones), the second guess is the one with the most bits for whichever colours came up. The first guess with the most bits is not always the best pair: a slightly weaker opener can set up a much better second guess.` }));
}

/** Bots and people: average guesses. */
export function botsAndPeople(A, S, container) {
  const NAMES = { steps: 'fewest steps', entropy: 'most information', information: 'information + chance', expected: 'smallest groups' };
  const draw = () => {
    const c = colors();
    const sims = S.simulations.filter((s) => s.opener === 'salet' && !s.hard)
      .map((s) => ({ label: `Bot, SALET, ${NAMES[s.heuristic] || s.heuristic}`, mean: s.mean, kind: s.heuristic === 'entropy' || s.heuristic === 'information' ? 'entropy' : 'bot' }));
    const rows = [...sims, ...A.information.benchmarks.map((b) => ({ label: b.label, mean: b.mean, kind: b.kind, source: b.source }))].sort((a, b) => a.mean - b.mean);
    const narrow = container.clientWidth < 520;
    const rowH = narrow ? 44 : 30;
    const m = { t: 6, r: 52, b: 6, l: narrow ? 8 : 250 };
    const height = m.t + m.b + rows.length * rowH;
    const { svg, width } = svgFor(container, height);
    const x = d3.scaleLinear([3.2, d3.max(rows, (d) => d.mean) + 0.05], [m.l, width - m.r]);
    const fill = { human: c.pink, optimal: c.accent, entropy: c.yellow, bot: c.green };
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH})`);
    g.append('text').attr('x', narrow ? m.l : m.l - 8).attr('y', narrow ? 11 : rowH / 2).attr('dy', '0.35em').attr('text-anchor', narrow ? 'start' : 'end').attr('class', 'label-strong').text((d) => d.label);
    const barY = narrow ? 20 : 5;
    const barH = narrow ? rowH - 24 : rowH - 10;
    g.append('rect').attr('x', m.l).attr('y', barY).attr('height', barH).attr('rx', 5).attr('fill', (d) => fill[d.kind]).attr('width', 0)
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d.label}</b><br>${d.mean.toFixed(3)} guesses on average${d.source ? `<br><span class="small">${d.source}</span>` : ''}`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).delay((d, i) => i * 40).attr('width', (d) => x(d.mean) - m.l);
    g.append('text').attr('x', (d) => x(d.mean) + 6).attr('y', barY + barH / 2).attr('dy', '0.35em').text((d) => d.mean.toFixed(2));
    svg.attr('aria-label', rows.map((d) => `${d.label}: ${d.mean.toFixed(3)}`).join('; '));
  };
  return responsive(container, draw);
}

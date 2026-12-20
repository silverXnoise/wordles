// 2D charts for the exploration page (d3 + SVG/canvas).
import * as d3 from 'd3';
// Adds selection.transition(); imported explicitly so the bundler keeps it.
import 'd3-transition';
import { ABC, cssVar, el, fmt, pct, reducedMotion, segmented, tip, tiles } from '../ui/common.js';

const T = () => (reducedMotion() ? 0 : 900);
const colors = () => ({
  green: cssVar('--green'),
  yellow: cssVar('--yellow'),
  grey: cssVar('--grey'),
  accent: cssVar('--accent'),
  pink: cssVar('--accent-2'),
  text: cssVar('--text'),
  muted: cssVar('--muted'),
  line: cssVar('--line'),
});

function svgFor(container, height, width = container.clientWidth || 600) {
  container.innerHTML = '';
  const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${width} ${height}`).attr('role', 'img');
  return { svg, width, height };
}

/** Re-render on container resize (debounced). */
export function responsive(container, draw) {
  let w = 0;
  let h;
  const ro = new ResizeObserver(() => {
    const nw = container.clientWidth;
    if (Math.abs(nw - w) < 8) return;
    w = nw;
    clearTimeout(h);
    h = setTimeout(draw, 120);
  });
  ro.observe(container);
  draw();
  return draw;
}

// ------------------------------------------------------------- alphabet
export function alphabet(A, controls, container, note) {
  let mode = 'answers';
  const a = A.letters.answers;
  const g = A.letters.guesses;
  const draw = () => {
    const c = colors();
    const narrow = container.clientWidth < 560;
    const height = narrow ? 560 : 340;
    const { svg, width } = svgFor(container, height);
    let data;
    if (mode === 'compare') {
      data = ABC.split('').map((ch, i) => ({ ch, v: a.containing[i] / a.n - g.containing[i] / g.n }));
    } else {
      const s = mode === 'answers' ? a : g;
      data = ABC.split('').map((ch, i) => ({ ch, v: s.containing[i] / s.n }));
    }
    data.sort((x, y) => y.v - x.v);
    svg.attr('aria-label', `Bar chart: share of ${mode === 'compare' ? 'answers minus share of guesses' : mode} containing each letter. ` + data.slice(0, 5).map((d) => `${d.ch.toUpperCase()} ${pct(d.v)}`).join(', '));
    const m = { t: 10, r: 14, b: narrow ? 10 : 30, l: narrow ? 26 : 40 };
    const ext = d3.extent([0, ...data.map((d) => d.v)]);
    if (narrow) {
      const y = d3.scaleBand(data.map((d) => d.ch), [m.t, height - m.b]).padding(0.18);
      const x = d3.scaleLinear(ext, [m.l, width - m.r - 40]).nice();
      svg.append('g').selectAll('text').data(data).join('text').attr('x', m.l - 8).attr('y', (d) => y(d.ch) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end').attr('class', 'label-strong').text((d) => d.ch.toUpperCase());
      const bars = svg.append('g').selectAll('rect').data(data).join('rect')
        .attr('y', (d) => y(d.ch)).attr('height', y.bandwidth()).attr('rx', 3)
        .attr('x', x(0)).attr('width', 0)
        .attr('fill', (d) => (d.v >= 0 ? (mode === 'guesses' ? c.yellow : c.green) : c.yellow));
      bars.transition().duration(T()).delay((d, i) => i * 18)
        .attr('x', (d) => Math.min(x(0), x(d.v))).attr('width', (d) => Math.abs(x(d.v) - x(0)));
      svg.append('g').selectAll('text.v').data(data).join('text').attr('class', 'v')
        .attr('x', (d) => (d.v >= 0 ? x(d.v) + 4 : x(0) + 4)).attr('y', (d) => y(d.ch) + y.bandwidth() / 2).attr('dy', '0.35em')
        .text((d) => (mode === 'compare' ? (d.v > 0 ? '+' : '') : '') + pct(d.v, mode === 'compare' ? 1 : 0));
      bars.on('pointerenter pointermove', (e, d) => tip(barTip(d), e)).on('pointerleave', () => tip(null));
    } else {
      const x = d3.scaleBand(data.map((d) => d.ch), [m.l, width - m.r]).padding(0.18);
      const y = d3.scaleLinear(ext, [height - m.b, m.t]).nice();
      svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')).tickSize(-(width - m.l - m.r))).call((g) => g.selectAll('.tick line').attr('stroke-opacity', 0.35)).call((g) => g.select('.domain').remove());
      const bars = svg.append('g').selectAll('rect').data(data).join('rect')
        .attr('x', (d) => x(d.ch)).attr('width', x.bandwidth()).attr('rx', 4)
        .attr('y', y(0)).attr('height', 0)
        .attr('fill', (d) => (d.v >= 0 ? (mode === 'guesses' ? c.yellow : c.green) : c.yellow))
        .style('filter', 'drop-shadow(0 0 6px rgb(0 0 0 / .3))');
      bars.transition().duration(T()).delay((d, i) => i * 20).attr('y', (d) => Math.min(y(0), y(d.v))).attr('height', (d) => Math.abs(y(d.v) - y(0)));
      svg.append('g').selectAll('text').data(data).join('text').attr('x', (d) => x(d.ch) + x.bandwidth() / 2).attr('y', height - 10).attr('text-anchor', 'middle').attr('class', 'label-strong').text((d) => d.ch.toUpperCase());
      bars.on('pointerenter pointermove', (e, d) => tip(barTip(d), e)).on('pointerleave', () => tip(null));
    }
    function barTip(d) {
      const i = ABC.indexOf(d.ch);
      return `<b>${d.ch.toUpperCase()}</b><br>In ${fmt(a.containing[i])} answers (${pct(a.containing[i] / a.n)})<br>In ${fmt(g.containing[i])} other guesses (${pct(g.containing[i] / g.n)})`;
    }
    note.textContent = mode === 'compare'
      ? 'Bars show how much more (green) or less (yellow) often a letter appears in answers than in the other accepted guesses.'
      : `Share of ${mode === 'answers' ? `the ${fmt(a.n)} answers` : `the ${fmt(g.n)} other accepted guesses`} containing each letter at least once.`;
  };
  controls.append(segmented([['answers', 'Answers'], ['guesses', 'Other guesses'], ['compare', 'Compare']], mode, (v) => { mode = v; draw(); }, 'Word list'));
  return responsive(container, draw);
}

// ---------------------------------------------------------------- vowels
export function vowels(A, container, controls) {
  let withY = false;
  const draw = () => {
    const c = colors();
    const { svg, width, height } = svgFor(container, 240);
    const key = withY ? 'vowelsWithY' : 'vowels';
    const sa = A.structure.answers;
    const sg = A.structure.guesses;
    const rows = d3.range(6).map((k) => ({ k, a: sa[key][k] / sa.n, g: sg[key][k] / sg.n }));
    const m = { t: 14, r: 10, b: 34, l: 10 };
    const x0 = d3.scaleBand(rows.map((r) => r.k), [m.l, width - m.r]).padding(0.25);
    const x1 = d3.scaleBand(['a', 'g'], [0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear([0, d3.max(rows, (r) => Math.max(r.a, r.g))], [height - m.b, m.t]).nice();
    const grp = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r) => `translate(${x0(r.k)},0)`);
    grp.selectAll('rect').data((r) => [['a', r.a, r.k], ['g', r.g, r.k]]).join('rect')
      .attr('x', (d) => x1(d[0])).attr('width', x1.bandwidth()).attr('rx', 3).attr('y', y(0)).attr('height', 0)
      .attr('fill', (d) => (d[0] === 'a' ? c.green : c.yellow))
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d[2]} vowel${d[2] === 1 ? '' : 's'}</b><br>${pct(d[1])} of ${d[0] === 'a' ? 'answers' : 'other guesses'}`, e))
      .on('pointerleave', () => tip(null))
      .transition().duration(T()).attr('y', (d) => y(d[1])).attr('height', (d) => y(0) - y(d[1]));
    grp.append('text').attr('x', x0.bandwidth() / 2).attr('y', height - 12).attr('text-anchor', 'middle').attr('class', 'label-strong').text((r) => r.k);
    grp.append('text').attr('x', x1('a') + x1.bandwidth() / 2).attr('y', (r) => y(r.a) - 4).attr('text-anchor', 'middle').text((r) => (r.a > 0.01 ? pct(r.a, 0) : ''));
    svg.attr('aria-label', `Vowel count distribution. Answers: ${rows.map((r) => `${r.k}: ${pct(r.a, 0)}`).join(', ')}`);
  };
  controls.append(el('div', { class: 'legend' }, el('span', {}, el('i', { style: { background: 'var(--green)' } }), 'Answers'), el('span', {}, el('i', { style: { background: 'var(--yellow)' } }), 'Other guesses')));
  const sw = el('label', { class: 'switch' }, el('input', { type: 'checkbox' }), 'Count Y as a vowel');
  sw.querySelector('input').addEventListener('change', (e) => { withY = e.target.checked; draw(); });
  controls.append(sw);
  return responsive(container, draw);
}

// --------------------------------------------------------- unique letters
export function unique(A, container, note) {
  const draw = () => {
    const c = colors();
    const size = Math.min(container.clientWidth, 300);
    const { svg } = svgFor(container, size, size);
    const sa = A.structure.answers;
    const data = [
      { label: '5 different letters', v: sa.uniqueLetters[4], col: c.green },
      { label: 'One letter twice', v: sa.uniqueLetters[3], col: c.yellow },
      { label: 'Two pairs, or a letter 3×', v: sa.uniqueLetters[2] + sa.uniqueLetters[1] + sa.uniqueLetters[0], col: c.pink },
    ];
    const pie = d3.pie().value((d) => d.v).sort(null).padAngle(0.02);
    const arc = d3.arc().innerRadius(size * 0.27).outerRadius(size * 0.45).cornerRadius(6);
    const g = svg.append('g').attr('transform', `translate(${size / 2},${size / 2})`);
    g.selectAll('path').data(pie(data)).join('path').attr('fill', (d) => d.data.col)
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d.data.label}</b><br>${fmt(d.data.v)} answers (${pct(d.data.v / sa.n)})`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).attrTween('d', (d) => { const i = d3.interpolate({ startAngle: d.startAngle, endAngle: d.startAngle }, d); return (t) => arc(i(t)); });
    g.append('text').attr('text-anchor', 'middle').attr('dy', '-0.1em').attr('class', 'label-strong').style('font-size', `${size / 8}px`).text(pct(data[0].v / sa.n, 0));
    g.append('text').attr('text-anchor', 'middle').attr('dy', '1.6em').text('no repeats');
    svg.attr('aria-label', data.map((d) => `${d.label}: ${pct(d.v / sa.n)}`).join('; '));
  };
  const sa = A.structure.answers;
  const doubles = sa.doubles.slice(0, 6).map(([p, n]) => `${p.toUpperCase()} (${n})`).join(', ');
  note.innerHTML = `${fmt(sa.adjacentDouble)} answers have a doubled letter side by side. The favourites: ${doubles}. Letters that are never repeated within any answer: <b>${A.facts.neverDoubledInAnswers.map((x) => x.toUpperCase()).join(', ')}</b>.`;
  return responsive(container, draw);
}

// ------------------------------------------------------------ CV shapes
export function cvShapes(A, container) {
  const sa = A.structure.answers;
  const gmap = new Map(A.structure.guesses.cvPatterns);
  const max = sa.cvPatterns[0][1] / sa.n;
  const wrap = el('div', { class: 'grid', style: { gap: '0.45rem' } });
  for (const [p, n] of sa.cvPatterns.slice(0, 12)) {
    const share = n / sa.n;
    const gshare = (gmap.get(p) || 0) / A.structure.guesses.n;
    const strip = el('span', { class: 'tiles', 'aria-hidden': 'true' }, ...[...p].map((ch) => el('span', { class: 'tile xs', 'data-s': ch === 'V' ? '1' : '0', text: ch === 'V' ? 'V' : 'C' })));
    const bar = el('div', { class: 'bar-mini', style: { flex: '1' } }, el('span', { style: { width: `${(share / max) * 100}%`, background: 'var(--green)' } }));
    const gbar = el('div', { class: 'bar-mini', style: { flex: '1', height: '0.3rem', marginTop: '3px' } }, el('span', { style: { width: `${Math.min(100, (gshare / max) * 100)}%`, background: 'var(--yellow)' } }));
    wrap.append(
      el('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr 7.5rem', gap: '0.7rem', alignItems: 'center' } },
        strip,
        el('div', {}, bar, gbar),
        el('span', { class: 'small', html: `<b>${pct(share)}</b> <span class="faint">vs ${pct(gshare)}</span>` })),
    );
  }
  container.append(wrap, el('p', { class: 'note' }, `CVCCV and CCVCV words lead the answers. Shapes are counted using A, E, I, O and U as vowels. Green bars are answers, the thin yellow bars the other accepted guesses.`));
}

// -------------------------------------------------------------- suffixes
export function suffixes(A, container) {
  const draw = () => {
    const c = colors();
    const rows = A.suffixes;
    const narrow = container.clientWidth < 560;
    const rowH = 34;
    const m = { t: 24, r: 50, b: 10, l: narrow ? 108 : 150 };
    const height = m.t + m.b + rows.length * rowH;
    const { svg, width } = svgFor(container, height);
    const x = d3.scaleLinear([0, d3.max(rows, (r) => Math.max(r.answerShare, r.guessShare))], [m.l, width - m.r]).nice();
    const y = (i) => m.t + i * rowH + rowH / 2;
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${m.t - 6})`).call(d3.axisTop(x).ticks(narrow ? 3 : 6).tickFormat(d3.format('.0%'))).call((g) => g.select('.domain').remove());
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('text').attr('x', m.l - 10).attr('y', (d, i) => y(i)).attr('dy', '0.35em').attr('text-anchor', 'end').attr('class', 'label-strong').style('font-size', narrow ? '11px' : '13px').text((d) => d.label);
    g.append('line').attr('y1', (d, i) => y(i)).attr('y2', (d, i) => y(i)).attr('x1', (d) => x(d.answerShare)).attr('x2', (d) => x(d.answerShare)).attr('stroke', c.muted).attr('stroke-width', 2).attr('stroke-opacity', 0.5)
      .transition().duration(T()).attr('x2', (d) => x(d.guessShare));
    g.append('circle').attr('cy', (d, i) => y(i)).attr('cx', (d) => x(d.answerShare)).attr('r', 7).attr('fill', c.green);
    g.append('circle').attr('cy', (d, i) => y(i)).attr('cx', (d) => x(d.answerShare)).attr('r', 7).attr('fill', c.yellow)
      .transition().duration(T()).attr('cx', (d) => x(d.guessShare));
    g.append('rect').attr('x', 0).attr('width', width).attr('y', (d, i) => y(i) - rowH / 2).attr('height', rowH).attr('fill', 'transparent')
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d.label}</b><br>Answers: ${fmt(d.answers)} (${pct(d.answerShare)})<br>Other guesses: ${fmt(d.guesses)} (${pct(d.guessShare)})`, e))
      .on('pointerleave', () => tip(null));
    svg.attr('aria-label', rows.map((r) => `${r.label}: answers ${pct(r.answerShare)}, guesses ${pct(r.guessShare)}`).join('; '));
  };
  return responsive(container, draw);
}

// ----------------------------------------------------------------- chord
export function chord(A, container, note) {
  const draw = () => {
    const c = colors();
    const size = Math.min(container.clientWidth, 640);
    const { svg } = svgFor(container, size, size);
    const M = A.cooccurrence.map((row, i) => row.map((v, j) => (i === j ? 0 : v)));
    const outer = size / 2 - 26;
    const inner = outer - 14;
    const chords = d3.chord().padAngle(0.012).sortSubgroups(d3.descending)(M);
    const color = d3.scaleSequential(d3.interpolateRgbBasis([c.green, c.yellow, c.pink, c.accent, c.green])).domain([0, 26]);
    const g = svg.append('g').attr('transform', `translate(${size / 2},${size / 2})`);
    const ribbons = g.append('g').attr('fill-opacity', 0.55).selectAll('path').data(chords).join('path')
      .attr('d', d3.ribbon().radius(inner - 1))
      .attr('fill', (d) => color(d.source.index))
      .style('mix-blend-mode', 'screen');
    const groups = g.append('g').selectAll('g').data(chords.groups).join('g');
    groups.append('path').attr('d', d3.arc().innerRadius(inner).outerRadius(outer)).attr('fill', (d) => color(d.index)).attr('stroke', 'none');
    groups.append('text').each((d) => { d.angle = (d.startAngle + d.endAngle) / 2; })
      .attr('dy', '0.35em').attr('class', 'label-strong')
      .attr('transform', (d) => `rotate(${(d.angle * 180) / Math.PI - 90}) translate(${outer + 10}) ${d.angle > Math.PI ? 'rotate(180)' : ''}`)
      .attr('text-anchor', (d) => (d.angle > Math.PI ? 'end' : null))
      .style('font-size', size < 420 ? '10px' : '13px')
      .text((d) => ABC[d.index].toUpperCase());
    const focus = (i) => {
      ribbons.transition().duration(200).attr('fill-opacity', (d) => (i === null || d.source.index === i || d.target.index === i ? 0.75 : 0.04));
      if (i === null) return;
      const partners = M[i].map((v, j) => [j, v]).sort((a, b) => b[1] - a[1]).slice(0, 5);
      note.innerHTML = `<b>${ABC[i].toUpperCase()}</b> appears in ${fmt(A.cooccurrence[i][i])} answers. Its closest companions: ${partners.map(([j, v]) => `${ABC[j].toUpperCase()} (${v})`).join(', ')}.`;
    };
    groups.style('cursor', 'pointer').on('pointerenter', (e, d) => focus(d.index)).on('click', (e, d) => focus(d.index));
    svg.on('pointerleave', () => focus(null));
    svg.attr('aria-label', 'Chord diagram of letters appearing together in answers');
  };
  return responsive(container, draw);
}

export function bigrams(A, container, starts, ends) {
  const draw = () => {
    const c = colors();
    const data = A.structure.answers.bigrams.slice(0, 16);
    const { svg, width } = svgFor(container, 16 * 22 + 10);
    const x = d3.scaleLinear([0, data[0][1]], [60, width - 40]);
    const g = svg.append('g').selectAll('g').data(data).join('g').attr('transform', (d, i) => `translate(0,${i * 22 + 4})`);
    g.append('text').attr('x', 50).attr('y', 9).attr('dy', '0.35em').attr('text-anchor', 'end').attr('class', 'label-strong').style('font-family', 'var(--font-mono)').text((d) => d[0].toUpperCase());
    g.append('rect').attr('x', 60).attr('height', 16).attr('rx', 4).attr('fill', (d, i) => (i % 2 ? c.yellow : c.green)).attr('width', 0).transition().duration(T()).delay((d, i) => i * 30).attr('width', (d) => x(d[1]) - 60);
    g.append('text').attr('x', (d) => x(d[1]) + 5).attr('y', 9).attr('dy', '0.35em').text((d) => d[1]);
    svg.attr('aria-label', `Most common letter pairs: ${data.map((d) => `${d[0]} ${d[1]}`).join(', ')}`);
  };
  for (const [node, list] of [[starts, A.structure.answers.startBigrams], [ends, A.structure.answers.endBigrams]]) {
    node.append(...list.slice(0, 10).map(([bg, n]) => el('span', { class: 'chip', title: `${n} answers` }, `${bg} · ${n}`)));
  }
  return responsive(container, draw);
}

// ---------------------------------------------------------------- openers
export function openerScatter(container, words, O, nA, onPick) {
  let highlight = null;
  let canvas;
  let ctx;
  let sx;
  let sy;
  let width;
  let height;
  const W = words.length;
  const famous = ['salet', 'adieu', 'audio', 'fuzzy', 'qajaq'];
  const draw = () => {
    const c = colors();
    container.innerHTML = '';
    width = container.clientWidth;
    height = Math.max(320, Math.min(480, width * 0.8));
    const dpr = window.devicePixelRatio || 1;
    canvas = el('canvas', { width: width * dpr, height: height * dpr, style: { width: `${width}px`, height: `${height}px`, display: 'block', touchAction: 'pan-y' }, role: 'img', 'aria-label': 'Scatter plot of every accepted word: information in bits against expected answers left.' });
    container.append(canvas);
    ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const m = { t: 12, r: 12, b: 36, l: 62 };
    sx = d3.scaleLinear([0, 6.2], [m.l, width - m.r]);
    sy = d3.scaleLog([40, 1500], [m.t, height - m.b]).clamp(true);
    ctx.font = '11px Inter, sans-serif';
    ctx.fillStyle = c.muted;
    ctx.strokeStyle = c.line;
    for (const t of [0, 1, 2, 3, 4, 5, 6]) {
      ctx.globalAlpha = 0.4;
      ctx.beginPath(); ctx.moveTo(sx(t), m.t); ctx.lineTo(sx(t), height - m.b); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(`${t}`, sx(t) - 3, height - m.b + 14);
    }
    for (const t of [50, 100, 200, 500, 1000]) {
      ctx.globalAlpha = 0.4;
      ctx.beginPath(); ctx.moveTo(m.l, sy(t)); ctx.lineTo(width - m.r, sy(t)); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(`${t}`, 24, sy(t) + 4);
    }
    ctx.fillText('bits of information →', width - 140, height - 6);
    ctx.save(); ctx.translate(12, m.t + 150); ctx.rotate(-Math.PI / 2); ctx.fillText('answers left, fewer at top →', 0, 0); ctx.restore();
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass === 0 ? c.yellow : c.green;
      ctx.globalAlpha = pass === 0 ? 0.28 : 0.6;
      for (let i = pass === 0 ? nA : 0; i < (pass === 0 ? W : nA); i++) {
        ctx.fillRect(sx(O.entropy[i]) - 1, sy(O.expected[i]) - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    for (const w of famous) mark(words.indexOf(w), c.text, false);
    if (highlight !== null) mark(highlight, c.pink, true);
  };
  function mark(i, col, big) {
    if (i < 0) return;
    const x = sx(O.entropy[i]);
    const y = sy(O.expected[i]);
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(x, y, big ? 6 : 3, 0, Math.PI * 2); ctx.fill();
    if (big) { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillText(words[i].toUpperCase(), x + 6, y - 6);
  }
  const ro = new ResizeObserver(() => draw());
  ro.observe(container);
  container.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best = -1;
    let bd = 100;
    for (let i = 0; i < W; i++) {
      const dx = sx(O.entropy[i]) - px;
      const dy = sy(O.expected[i]) - py;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) onPick(words[best]);
  });
  return {
    draw,
    highlight(i) { highlight = i; draw(); },
  };
}

export function patternBars(container, dist, nA) {
  // dist: [[pattern, count], ...] biggest first
  const c = colors();
  const { svg, width, height } = svgFor(container, 90);
  const x = d3.scaleBand(d3.range(dist.length), [0, width]).padding(0.08);
  const y = d3.scaleSqrt([0, dist[0][1]], [height - 2, 4]);
  svg.selectAll('rect').data(dist).join('rect').attr('x', (d, i) => x(i)).attr('width', Math.max(1, x.bandwidth())).attr('y', height).attr('height', 0).attr('rx', 1)
    .attr('fill', (d, i) => d3.interpolateRgb(c.pink, c.green)(i / dist.length))
    .on('pointerenter pointermove', (e, d) => tip(`${patternEmoji(d[0])}<br>${d[1]} answer${d[1] === 1 ? '' : 's'} (${pct(d[1] / nA)})`, e))
    .on('pointerleave', () => tip(null))
    .transition().duration(T()).delay((d, i) => i * 3).attr('y', (d) => y(d[1])).attr('height', (d) => height - y(d[1]));
  svg.attr('aria-label', `${dist.length} possible colour patterns; the biggest leaves ${dist[0][1]} answers.`);
}

export function patternEmoji(p) {
  const hc = document.documentElement.classList.contains('hc');
  const set = hc ? ['⬛', '🟦', '🟧'] : ['⬛', '🟨', '🟩'];
  let s = '';
  for (let i = 0; i < 5; i++) { s += set[p % 3]; p = Math.floor(p / 3); }
  return s;
}

// ------------------------------------------------------------- difficulty
export function difficulty(S, container) {
  const draw = () => {
    const c = colors();
    const n = S.difficulty.normal;
    const h = S.difficulty.hard;
    const bins = d3.range(1, 9).map((k) => ({ k, n: n.filter((v) => v === k).length, h: h.filter((v) => v === k).length })).filter((b) => b.n || b.h);
    const { svg, width, height } = svgFor(container, 260);
    const m = { t: 20, r: 10, b: 34, l: 10 };
    const x0 = d3.scaleBand(bins.map((b) => b.k), [m.l, width - m.r]).padding(0.2);
    const x1 = d3.scaleBand(['n', 'h'], [0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear([0, d3.max(bins, (b) => Math.max(b.n, b.h))], [height - m.b, m.t]).nice();
    const g = svg.append('g').selectAll('g').data(bins).join('g').attr('transform', (b) => `translate(${x0(b.k)},0)`);
    g.selectAll('rect').data((b) => [['n', b.n, b.k], ['h', b.h, b.k]]).join('rect').attr('x', (d) => x1(d[0])).attr('width', x1.bandwidth()).attr('rx', 3)
      .attr('fill', (d) => (d[0] === 'n' ? c.green : c.yellow)).attr('y', y(0)).attr('height', 0)
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d[2]} guess${d[2] === 1 ? '' : 'es'}</b> (${d[0] === 'n' ? 'normal' : 'hard'} mode)<br>${fmt(d[1])} answers`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).attr('y', (d) => y(d[1])).attr('height', (d) => y(0) - y(d[1]));
    g.append('text').attr('x', x0.bandwidth() / 2).attr('y', height - 12).attr('text-anchor', 'middle').attr('class', 'label-strong').text((b) => (b.k > 6 ? `${b.k} ✗` : b.k));
    g.selectAll('text.v').data((b) => [['n', b.n], ['h', b.h]]).join('text').attr('class', 'v').attr('x', (d) => x1(d[0]) + x1.bandwidth() / 2).attr('y', (d) => y(d[1]) - 4).attr('text-anchor', 'middle').style('font-size', '10px').text((d) => (d[1] ? fmt(d[1]) : ''));
    svg.attr('aria-label', `Guess counts. Normal: ${bins.map((b) => `${b.k}: ${b.n}`).join(', ')}. Hard: ${bins.map((b) => `${b.k}: ${b.h}`).join(', ')}.`);
  };
  return responsive(container, draw);
}

export function strategyBars(S, container) {
  const draw = () => {
    const c = colors();
    const sims = S.simulations.filter((s) => s.heuristic === 'steps').slice().sort((a, b) => a.mean - b.mean || a.hard - b.hard);
    const rowH = 30;
    const m = { t: 8, r: 70, b: 8, l: 118 };
    const height = m.t + m.b + sims.length * rowH;
    const { svg, width } = svgFor(container, height);
    const x = d3.scaleLinear([3.3, d3.max(sims, (s) => s.mean) + 0.05], [m.l, width - m.r]);
    const g = svg.append('g').selectAll('g').data(sims).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH})`);
    g.append('text').attr('x', m.l - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').attr('class', 'label-strong').style('font-family', 'var(--font-mono)').text((d) => `${d.opener.toUpperCase()}${d.hard ? ' · hard' : ''}`);
    g.append('rect').attr('x', m.l).attr('y', 5).attr('height', rowH - 10).attr('rx', 5).attr('fill', (d) => (d.hard ? c.yellow : c.green)).attr('width', 0)
      .on('pointerenter pointermove', (e, d) => tip(`<b>${d.opener.toUpperCase()}</b> ${d.hard ? '(hard mode)' : ''}<br>Average ${d.mean.toFixed(3)} guesses<br>Worst case ${d.max}; ${d.fails} games over 6`, e)).on('pointerleave', () => tip(null))
      .transition().duration(T()).delay((d, i) => i * 40).attr('width', (d) => x(d.mean) - m.l);
    g.append('text').attr('x', (d) => x(d.mean) + 6).attr('y', rowH / 2).attr('dy', '0.35em').text((d) => `${d.mean.toFixed(3)}${d.fails ? ` · ${d.fails}✗` : ''}`);
    svg.attr('aria-label', sims.map((s) => `${s.opener}${s.hard ? ' hard' : ''}: ${s.mean.toFixed(3)}`).join('; '));
  };
  return responsive(container, draw);
}

export { tiles };

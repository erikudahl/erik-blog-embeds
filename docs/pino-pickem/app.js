'use strict';
/* Pino Pick'em Edge static site. Data: data/pickem.json (locked finals only) and data/analysis.json. */
const teamNames = {
  ARI:'Arizona Cardinals', ATL:'Atlanta Falcons', BAL:'Baltimore Ravens', BUF:'Buffalo Bills', CAR:'Carolina Panthers',
  CHI:'Chicago Bears', CIN:'Cincinnati Bengals', CLE:'Cleveland Browns', DAL:'Dallas Cowboys', DEN:'Denver Broncos',
  DET:'Detroit Lions', GB:'Green Bay Packers', HOU:'Houston Texans', IND:'Indianapolis Colts', JAX:'Jacksonville Jaguars',
  KC:'Kansas City Chiefs', LAC:'Los Angeles Chargers', LAR:'Los Angeles Rams', LV:'Las Vegas Raiders', MIA:'Miami Dolphins',
  MIN:'Minnesota Vikings', NE:'New England Patriots', NO:'New Orleans Saints', NYG:'New York Giants', NYJ:'New York Jets',
  PHI:'Philadelphia Eagles', PIT:'Pittsburgh Steelers', SEA:'Seattle Seahawks', SF:'San Francisco 49ers', TB:'Tampa Bay Buccaneers',
  TEN:'Tennessee Titans', WAS:'Washington Commanders'
};
const headings = {week:'Week',matchup:'Matchup',pick:'Pick',weight:'Weight',winner:'Winner',result:'Result',points:'Points',math:'Math'};
const byId = id => document.getElementById(id);
const node = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
const team = v => { const c = v === 'JAC' ? 'JAX' : v === 'WSH' ? 'WAS' : v; return typeof c === 'string' && Object.hasOwn(teamNames, c) ? c : null; };
const pct = (x, d = 1) => x == null ? '-' : (100 * x).toFixed(d) + '%';
const num = (x, d = 1) => x == null ? '-' : Number(x).toFixed(d);
const money = x => x == null ? '-' : (x < 0 ? '−$' : '$') + Math.abs(x).toFixed(2);
const ml = x => x == null ? '-' : (x > 0 ? '+' + x : String(x).replace('-', '−'));
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, text) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };

let weeks = [], analysis = null, standings = null, standingsSort = 'season', sortColumn = null, ascending = true;
const openMath = new Set();

/* ---------------- data ---------------- */
function projectWeeks(payload) {
  if (!Array.isArray(payload?.weeks)) throw new Error('Invalid results');
  const map = new Map();
  for (const rec of payload.weeks) {
    const week = rec?.week;
    if (!Number.isInteger(week) || week < 1 || week > 18 || !Array.isArray(rec.games)) continue;
    const rows = [];
    for (const g of rec.games) {
      const away = team(g?.away), home = team(g?.home), winner = g?.winner === 'TIE' ? 'TIE' : team(g?.winner);
      if (!away || !home || away === home || ![away, home, 'TIE'].includes(winner)) continue;
      const rawPick = team(g.pick);
      const pick = rawPick === away || rawPick === home ? rawPick : null;
      const weight = pick && Number.isInteger(g.weight) && g.weight >= 1 && g.weight <= 16 ? g.weight : null;
      const result = winner === 'TIE' ? 'Tie' : !pick ? 'Pick unavailable' : winner === pick ? 'Correct' : 'Incorrect';
      const points = result === 'Correct' ? weight : result === 'Pick unavailable' ? null : 0;
      rows.push({week, away, home, matchup: away + ' vs ' + home, pick, weight, winner, result, points});
    }
    if (!rows.length) continue;
    const asOf = typeof rec.asOf === 'string' && Number.isFinite(Date.parse(rec.asOf)) ? rec.asOf : null;
    const weights = rows.map(r => r.weight).filter(w => w != null);
    map.set(week, {week, asOf, rows, maxPoints: weights.reduce((a, b) => a + b, 0)});
  }
  return [...map.values()].sort((a, b) => b.week - a.week);
}
function summarize(rows) {
  const correct = rows.filter(r => r.result === 'Correct').length;
  const incorrect = rows.filter(r => r.result === 'Incorrect').length;
  const ties = rows.filter(r => r.result === 'Tie').length;
  const counted = rows.filter(r => r.points !== null);
  const weights = rows.map(r => r.weight).filter(w => w != null);
  return {correct, incorrect, ties, points: counted.reduce((t, r) => t + r.points, 0),
    maxPoints: weights.reduce((a, b) => a + b, 0),
    accuracy: correct + incorrect ? correct / (correct + incorrect) : null};
}

/* ---------------- routing ---------------- */
function route() {
  const q = new URL(location.href).searchParams;
  const view = (q.get('view') || '').toLowerCase();
  if (view === 'success' || view === 'season') return {view: 'season'};
  if (view === 'standings') return {view: 'season', standings: true};
  if (view === 'math' || view === 'methodology') return {view: 'math'};
  return {view: 'archive'};
}
function requestedWeek() {
  const raw = new URL(location.href).searchParams.get('week');
  if (raw === 'all' || raw == null) return 'all';
  const m = /^(?:\d{4}-)?(\d{1,2})$/.exec(raw);
  return weeks.some(w => w.week === Number(m?.[1])) ? Number(m[1]) : 'all';
}
function showView() {
  const {view} = route();
  for (const v of ['archive', 'season', 'math']) byId('view-' + v).hidden = v !== view;
  const onStandings = route().standings === true;
  const current = onStandings ? 'standings' : view;
  for (const a of byId('tabs').querySelectorAll('a')) {
    if (a.dataset.view === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const titles = {archive: 'Weekly archive', season: 'Season analysis', math: 'Math & simulation'};
  document.title = 'Pino Pick’em Edge | ' + (onStandings ? 'Standings' : titles[view]);
  if (view === 'archive') renderArchive();
  if (view === 'season') renderSeason();
  if (onStandings) { const el = byId('standings'); if (el) requestAnimationFrame(() => el.scrollIntoView({block: 'start'})); }
  if (view === 'math') renderMath();
  renderMathAll();
}

/* ---------------- KaTeX with fallback ---------------- */
function renderMathAll(root = document) {
  const els = root.querySelectorAll('[data-tex], [data-tex-inline]');
  for (const el of els) {
    const inline = el.hasAttribute('data-tex-inline');
    const tex = inline ? el.getAttribute('data-tex-inline') : el.getAttribute('data-tex');
    if (window.katex) {
      try { window.katex.render(tex, el, {displayMode: !inline, throwOnError: false, output: 'html'}); el.dataset.rendered = 'katex'; continue; } catch {}
    }
    if (el.dataset.rendered !== 'fallback') {
      el.replaceChildren(node(inline ? 'code' : 'div', tex));
      if (!inline) el.firstChild.className = 'formula-fallback';
      el.dataset.rendered = 'fallback';
    }
  }
}
function tex(t, display = true) {
  const d = node(display ? 'div' : 'span');
  if (display) d.className = 'formula';
  d.setAttribute(display ? 'data-tex' : 'data-tex-inline', t);
  return d;
}
const f3 = x => Number(x).toFixed(3);
const f4 = x => Number(x).toFixed(4);

/* ---------------- archive ---------------- */
function weekNavigation(selected) {
  const links = ['all', ...weeks.map(w => w.week)].map(value => {
    const a = node('a', value === 'all' ? 'All weeks' : 'Week ' + value);
    a.href = '?week=' + value;
    if (selected === value) a.setAttribute('aria-current', 'page');
    return a;
  });
  byId('weeks').replaceChildren(...links);
}
function marketFor(row) {
  if (!analysis?.market || analysis.market.week !== row.week) return null;
  return analysis.market.games.find(g => g.away === row.away && g.home === row.home) || null;
}
function mathDetail(row, colspan) {
  const tr = node('tr'); tr.className = 'mathrow';
  const td = node('td'); td.colSpan = colspan;
  const grid = node('div'); grid.className = 'mathgrid';
  const wk = weeks.find(w => w.week === row.week);
  const cardSum = wk ? wk.maxPoints : null;

  // scoring contribution
  const c1 = node('div'); c1.className = 'mathcard';
  c1.append(node('h4', 'Scoring contribution'));
  const ind = row.result === 'Correct' ? 1 : 0;
  c1.append(tex(`s_i = w_i\\,\\mathbb{1}[\\text{pick}_i=\\text{winner}_i] = ${row.weight ?? '?'}\\times ${ind} = ${row.points ?? 0}`));
  c1.append(node('p', row.result === 'Correct' ? `The pick ${row.pick} won, so the game adds its full weight of ${row.weight}.`
    : row.result === 'Tie' ? 'The game ended in a tie, which scores zero.'
    : row.result === 'Incorrect' ? `The pick ${row.pick} lost to ${row.winner}, so the game adds zero.` : 'No confirmed pick is recorded.'));

  // weight leverage
  const c2 = node('div'); c2.className = 'mathcard';
  c2.append(node('h4', 'Weight leverage'));
  if (row.weight != null && cardSum) {
    c2.append(tex(`L_i=\\frac{w_i}{\\sum_j w_j}=\\frac{${row.weight}}{${cardSum}}=${f3(row.weight / cardSum)}`));
    c2.append(node('p', `This game carried ${pct(row.weight / cardSum)} of the points available on the published Week ${row.week} card.`));
  } else c2.append(node('p', 'Weight unavailable.'));
  grid.append(c1, c2);

  // market math when odds exist
  const m = marketFor(row);
  if (m) {
    const c3 = node('div'); c3.className = 'mathcard';
    c3.append(node('h4', 'Same-book de-vig (away win probability)'));
    const dk = m.dk, fd = m.fd;
    c3.append(tex(`p^{\\text{DK}}_{${m.away}}=\\frac{\\pi(${mlTex(dk.away)})}{\\pi(${mlTex(dk.away)})+\\pi(${mlTex(dk.home)})}=\\frac{${f4(dk.raw_away)}}{${f4(dk.raw_away + dk.raw_home)}}=${f4(dk.p_away)}`));
    c3.append(tex(`p^{\\text{FD}}_{${m.away}}=\\frac{${f4(fd.raw_away)}}{${f4(fd.raw_away + fd.raw_home)}}=${f4(fd.p_away)}`));
    c3.append(tex(`p_{${m.away}}=\\frac{${f4(dk.p_away)}+${f4(fd.p_away)}}{2}=${f4(m.p_away)}`));
    c3.append(node('p', `Market favorite: ${m.favorite} at ${pct(m.p_favorite)}. Pregame lines as listed by the odds source.`));
    grid.append(c3);
    if (row.pick && row.weight != null) {
      const p = row.pick === m.away ? m.p_away : m.p_home;
      const c4 = node('div'); c4.className = 'mathcard';
      c4.append(node('h4', 'Expected points for the recorded pick'));
      c4.append(tex(`\\mathbb{E}[s_i]=w_i\\,p_i=${row.weight}\\times ${f4(p)}=${f3(row.weight * p)}`));
      c4.append(node('p', `Before kickoff, the recorded pick ${row.pick} was expected to earn about ${f3(row.weight * p)} of its ${row.weight} points. Actual: ${row.points ?? 0}.`));
      grid.append(c4);
    }
  }
  td.append(grid); tr.append(td);
  return tr;
}
const mlTex = x => (x < 0 ? '-' : '+') + Math.abs(x);

function table(rows) {
  const query = byId('search').value.trim().toLowerCase(), result = byId('outcome').value;
  const filtered = rows.filter(row => {
    const terms = [row.away, row.home, teamNames[row.away], teamNames[row.home], row.away === 'JAX' || row.home === 'JAX' ? 'JAC' : '', row.away === 'WAS' || row.home === 'WAS' ? 'WSH' : ''];
    return (!result || row.result === result) && (!query || terms.join(' ').toLowerCase().includes(query));
  });
  const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
  if (sortColumn && sortColumn !== 'math') filtered.sort((a, b) => {
    const x = a[sortColumn], y = b[sortColumn];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return (ascending ? 1 : -1) * collator.compare(String(x), String(y));
  });
  if (!sortColumn) filtered.sort((a, b) => b.week - a.week || (b.weight ?? 0) - (a.weight ?? 0));
  const fields = Object.keys(headings);
  byId('head').replaceChildren(...fields.map(key => {
    const th = node('th'); th.scope = 'col';
    if (key === 'math') { th.textContent = headings[key]; return th; }
    const b = node('button', headings[key]); b.type = 'button';
    if (key === sortColumn) th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    b.addEventListener('click', () => { ascending = sortColumn === key ? !ascending : true; sortColumn = key; table(rows); });
    th.append(b); return th;
  }));
  const body = [];
  for (const row of filtered) {
    const tr = node('tr');
    const key = `${row.week}-${row.away}-${row.home}`;
    for (const f of fields) {
      if (f === 'math') {
        const td = node('td'); const b = node('button', openMath.has(key) ? 'Hide the math' : 'Show the math');
        b.type = 'button'; b.className = 'mathbtn'; b.setAttribute('aria-expanded', String(openMath.has(key)));
        b.addEventListener('click', () => { openMath.has(key) ? openMath.delete(key) : openMath.add(key); table(rows); });
        td.append(b); tr.append(td); continue;
      }
      const v = f === 'winner' && row.winner === 'TIE' ? 'Tie' : row[f];
      const td = node('td', v ?? '-');
      if (f === 'result') td.className = row.result.toLowerCase().split(' ')[0];
      if (f === 'matchup') td.title = teamNames[row.away] + ' at ' + teamNames[row.home];
      tr.append(td);
    }
    body.push(tr);
    if (openMath.has(key)) body.push(mathDetail(row, fields.length));
  }
  byId('body').replaceChildren(...body);
  byId('count').textContent = filtered.length ? filtered.length + ' of ' + rows.length + ' published finals shown.' : 'No games match the filters.';
  byId('clear').hidden = !query && !result;
  renderMathAll(byId('body'));
}
function renderArchive() {
  if (!weeks.length) return;
  const selected = requestedWeek(), record = weeks.find(w => w.week === selected);
  const rows = record ? record.rows : weeks.flatMap(w => w.rows);
  weekNavigation(selected);
  byId('selected-title').textContent = record ? 'Week ' + record.week : 'All published weeks';
  const stamps = (record ? [record] : weeks).map(w => w.asOf).filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a));
  let dated = '';
  if (stamps[0]) {
    const s = stamps[0];
    dated = ' Latest source snapshot ' + new Intl.DateTimeFormat('en-US', {year: 'numeric', month: 'short', day: 'numeric', timeZone: s.length === 10 ? 'UTC' : 'America/New_York'}).format(new Date(s)) + '.';
  }
  byId('coverage').textContent = (record ? record.rows.length + ' published finals.' : rows.length + ' published finals across ' + weeks.length + ' weeks.') + dated;
  const s = summarize(rows);
  const metrics = [['Record', `${s.correct}-${s.incorrect}-${s.ties}`], ['Pick accuracy', pct(s.accuracy)], ['Scored points', s.points.toLocaleString()],
    ['Max possible', s.maxPoints.toLocaleString()], ['Points captured', pct(s.maxPoints ? s.points / s.maxPoints : null)]];
  byId('metrics').replaceChildren(...metrics.map(([l, v]) => { const d = node('div'); d.append(node('dt', l), node('dd', v)); return d; }));
  table(rows);
}

/* ---------------- season analysis ---------------- */
function legend(items) {
  const d = node('div'); d.className = 'legend';
  for (const [label, color] of items) { const s = node('span', label); s.style.setProperty('--c', color); d.append(s); }
  return d;
}
function barChart(container, data, opts) {
  // data: [{label, value (0..1), note, highlight}]
  const W = 760, H = 300, padL = 44, padB = 40, padT = 22, padR = 10;
  const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.title});
  const iw = W - padL - padR, ih = H - padT - padB;
  for (let t = 0; t <= 1.0001; t += 0.25) {
    const y = padT + ih * (1 - t);
    svg.append(svgEl('line', {x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#dfe3d8'}));
    svg.append(svgEl('text', {x: padL - 6, y: y + 4, 'text-anchor': 'end', class: 'lbl'}, Math.round(t * 100) + '%'));
  }
  if (opts.reference != null) {
    const y = padT + ih * (1 - opts.reference);
    svg.append(svgEl('line', {x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#8e3e22', 'stroke-dasharray': '5 4'}));
    svg.append(svgEl('text', {x: W - padR, y: y - 5, 'text-anchor': 'end', class: 'lbl'}, 'Season ' + pct(opts.reference)));
  }
  const bw = iw / data.length;
  data.forEach((d, i) => {
    const h = ih * (d.value ?? 0), x = padL + i * bw + bw * 0.15, y = padT + ih - h;
    const r = svgEl('rect', {x, y, width: bw * 0.7, height: h, rx: 2, fill: d.highlight ? '#214f37' : '#7fa08c'});
    r.append(svgEl('title', {}, `${opts.xname} ${d.label}: ${pct(d.value)} (${d.note})`));
    svg.append(r);
    svg.append(svgEl('text', {x: x + bw * 0.35, y: y - 5, 'text-anchor': 'middle', class: 'val'}, pct(d.value, 0)));
    svg.append(svgEl('text', {x: x + bw * 0.35, y: H - padB + 18, 'text-anchor': 'middle', class: 'lbl'}, d.label));
  });
  svg.append(svgEl('text', {x: padL + iw / 2, y: H - 4, 'text-anchor': 'middle', class: 'lbl'}, opts.xname));
  container.replaceChildren(svg);
}
function groupedBars(container, weekly) {
  const W = 760, H = 320, padL = 46, padB = 42, padT = 16, padR = 10;
  const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Weekly points and max possible points'});
  const iw = W - padL - padR, ih = H - padT - padB;
  const max = Math.max(...weekly.map(w => w.max_points)) * 1.08;
  for (let t = 0; t <= max; t += 40) {
    const y = padT + ih * (1 - t / max);
    svg.append(svgEl('line', {x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#dfe3d8'}));
    svg.append(svgEl('text', {x: padL - 6, y: y + 4, 'text-anchor': 'end', class: 'lbl'}, String(t)));
  }
  const bw = iw / weekly.length;
  weekly.forEach((w, i) => {
    const x0 = padL + i * bw;
    const hm = ih * w.max_points / max, hp = ih * w.points / max;
    const a = svgEl('rect', {x: x0 + bw * 0.12, y: padT + ih - hm, width: bw * 0.76, height: hm, rx: 2, fill: '#e6ddc9'});
    a.append(svgEl('title', {}, `Week ${w.week}: max possible ${w.max_points}`));
    const b = svgEl('rect', {x: x0 + bw * 0.27, y: padT + ih - hp, width: bw * 0.46, height: hp, rx: 2, fill: w.complete_week ? '#123f35' : '#7fa08c'});
    b.append(svgEl('title', {}, `Week ${w.week}: ${w.points} points (${pct(w.capture_rate)} captured)`));
    svg.append(a, b);
    svg.append(svgEl('text', {x: x0 + bw / 2, y: padT + ih - hp - 4, 'text-anchor': 'middle', class: 'val'}, String(w.points)));
    svg.append(svgEl('text', {x: x0 + bw / 2, y: H - padB + 18, 'text-anchor': 'middle', class: 'lbl'}, String(w.week)));
  });
  svg.append(svgEl('text', {x: padL + iw / 2, y: H - 4, 'text-anchor': 'middle', class: 'lbl'}, 'Week'));
  const lg = legend([['Points scored', '#123f35'], ['Max possible', '#e6ddc9'], ['Week in progress', '#7fa08c']]);
  container.replaceChildren(lg, svg);
}
function cumulativeChart(container, weekly) {
  const W = 760, H = 320, padL = 50, padR = 56, padT = 16, padB = 42;
  const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Cumulative accuracy and points by week'});
  const iw = W - padL - padR, ih = H - padT - padB;
  const n = weekly.length;
  const x = i => padL + (n === 1 ? iw / 2 : iw * i / (n - 1));
  const yA = v => padT + ih * (1 - (v - 0.4) / 0.5);          // accuracy axis 40%..90%
  const maxP = Math.max(...weekly.map(w => w.cumulative_points)) * 1.05;
  const yP = v => padT + ih * (1 - v / maxP);
  for (let t = 0.4; t <= 0.9001; t += 0.1) {
    const y = yA(t);
    svg.append(svgEl('line', {x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#dfe3d8'}));
    svg.append(svgEl('text', {x: padL - 6, y: y + 4, 'text-anchor': 'end', class: 'lbl'}, Math.round(t * 100) + '%'));
  }
  for (let t = 0; t <= maxP; t += 300) svg.append(svgEl('text', {x: W - padR + 6, y: yP(t) + 4, class: 'lbl'}, String(t)));
  const path = (fn, yfn, color, width) => svg.append(svgEl('path', {d: weekly.map((w, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + yfn(fn(w)).toFixed(1)).join(' '), fill: 'none', stroke: color, 'stroke-width': width}));
  path(w => w.cumulative_points, yP, '#b08d57', 2.5);
  path(w => w.cumulative_accuracy, yA, '#123f35', 2.5);
  weekly.forEach((w, i) => {
    const c = svgEl('circle', {cx: x(i), cy: yA(w.cumulative_accuracy), r: 3.5, fill: '#123f35'});
    c.append(svgEl('title', {}, `Through Week ${w.week}: accuracy ${pct(w.cumulative_accuracy)}, ${w.cumulative_points} points`));
    svg.append(c);
    svg.append(svgEl('text', {x: x(i), y: H - padB + 18, 'text-anchor': 'middle', class: 'lbl'}, String(w.week)));
  });
  svg.append(svgEl('text', {x: padL + iw / 2, y: H - 4, 'text-anchor': 'middle', class: 'lbl'}, 'Week'));
  container.replaceChildren(legend([['Cumulative accuracy (left axis)', '#123f35'], ['Cumulative points (right axis)', '#b08d57']]), svg);
}
function fillTable(id, rows) {
  byId(id).querySelector('tbody').replaceChildren(...rows.map(cells => {
    const tr = node('tr'); cells.forEach(c => tr.append(node('td', c))); return tr;
  }));
}
function ordinal(n) { const sfx = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (sfx[(v - 20) % 10] || sfx[v] || sfx[0]); }
function signed(n) { return n === 0 ? '0' : (n > 0 ? '+' : '-') + Math.abs(n); }
function renderStandings() {
  const sec = byId('standings');
  if (!sec) return;
  if (!standings || !Array.isArray(standings.entries) || !standings.entries.length) { sec.hidden = true; return; }
  sec.hidden = false;
  const st = standings, e = st.erik;
  byId('standings-note').textContent = 'Snapshot ' + st.snapshot + ', ' + st.status + '. ' + st.note;
  const kpi = [['Erik overall', ordinal(e.season_rank) + ' of ' + st.entrants], ['Erik season total', e.season_points.toLocaleString()],
    ['Leader', st.leader_points.toLocaleString()], ['Erik behind 1st', String(e.behind_first)],
    ['Erik Week ' + st.week + ' live', e.week_points + ' pts, ' + ordinal(e.week_rank)]];
  byId('standings-kpi').replaceChildren(...kpi.map(([l, v]) => { const d = node('div'); d.append(node('dt', l), node('dd', v)); return d; }));
  const rows = st.entries.slice();
  if (standingsSort === 'week') rows.sort((a, b) => a.week_rank - b.week_rank || b.season_points - a.season_points);
  else rows.sort((a, b) => a.season_rank - b.season_rank || b.week_points - a.week_points);
  byId('standings-table').querySelector('tbody').replaceChildren(...rows.map(r => {
    const tr = node('tr');
    if (r.is_erik) tr.className = 'erik-row';
    const cells = [r.season_rank, r.entry, r.season_points.toLocaleString(), r.behind_first, r.is_erik ? '-' : signed(r.gap_vs_erik), r.week_rank, r.week_points];
    cells.forEach((c, i) => { const td = node('td', c); if (i !== 1) td.className = 'num'; tr.append(td); });
    if (r.is_erik) { const y = node('span', ' (you)'); y.className = 'you'; tr.children[1].append(y); }
    return tr;
  }));
  byId('standings-by-season').setAttribute('aria-pressed', String(standingsSort !== 'week'));
  byId('standings-by-week').setAttribute('aria-pressed', String(standingsSort === 'week'));
}
byId('standings-by-season').addEventListener('click', () => { standingsSort = 'season'; renderStandings(); });
byId('standings-by-week').addEventListener('click', () => { standingsSort = 'week'; renderStandings(); });

let seasonRendered = false;
function renderSeason() {
  if (!analysis || seasonRendered) return;
  seasonRendered = true;
  const s = analysis.season, t = s.totals;
  byId('season-coverage').textContent = `${t.finals} published finals across ${t.weeks} weeks.`;
  const metrics = [['Record', t.record], ['Pick accuracy', pct(t.accuracy)], ['Scored points', t.points.toLocaleString()],
    ['Max possible', t.max_points.toLocaleString()], ['Points captured', pct(t.capture_rate)]];
  byId('season-metrics').replaceChildren(...metrics.map(([l, v]) => { const d = node('div'); d.append(node('dt', l), node('dd', v)); return d; }));
  const hi = new Set([4, 15, 16]);
  barChart(byId('weight-chart'), s.by_weight.map(r => ({label: String(r.weight), value: r.accuracy, note: `${r.correct}-${r.incorrect}${r.ties ? '-' + r.ties : ''}`, highlight: hi.has(r.weight)})),
    {title: 'Accuracy by confidence weight', xname: 'Confidence weight', reference: t.accuracy});
  fillTable('weight-table', s.by_weight.map(r => [r.weight, r.correct, r.incorrect, r.ties, `${r.correct}-${r.incorrect}${r.ties ? '-' + r.ties : ''}`, pct(r.accuracy), r.points]));
  groupedBars(byId('weekly-chart'), s.weekly);
  fillTable('weekly-table', s.weekly.map(w => [w.week + (w.complete_week ? '' : ' (in progress)'), w.finals, `${w.correct}-${w.incorrect}-${w.ties}`, pct(w.accuracy), w.points, w.max_points, pct(w.capture_rate)]));
  cumulativeChart(byId('cum-chart'), s.weekly);
}

/* ---------------- math view ---------------- */
function kpi(items) {
  const dl = node('dl'); dl.className = 'kpi';
  for (const [l, v] of items) { const d = node('div'); d.append(node('dt', l), node('dd', v)); dl.append(d); }
  return dl;
}
function workedTitle(t) { const h = node('h4', t); return h; }
let mathRendered = false;
function renderMath() {
  if (!analysis || mathRendered) return;
  mathRendered = true;
  const s = analysis.season, t = s.totals, m = analysis.market, sim = analysis.simulation;

  // 1 scoring
  const w1 = byId('worked-scoring');
  const complete = s.weekly.filter(w => w.complete_week);
  const best = complete.reduce((a, b) => b.capture_rate > a.capture_rate ? b : a);
  w1.append(workedTitle('Worked example: season totals'), kpi([
    ['Record', t.record], ['Accuracy A', `${t.correct} / ${t.correct + t.incorrect} = ${pct(t.accuracy)}`],
    ['Points S', t.points.toLocaleString()], ['Max possible', t.max_points.toLocaleString()], ['Captured', pct(t.capture_rate)]]));
  w1.append(tex(`A=\\frac{C}{C+I}=\\frac{${t.correct}}{${t.correct}+${t.incorrect}}=\\frac{${t.correct}}{${t.correct + t.incorrect}}=${f4(t.accuracy)}`));
  const wk = s.weekly.find(w => w.week === best.week);
  const wkRows = weeks.find(w => w.week === best.week)?.rows ?? [];
  const terms = wkRows.filter(r => r.result === 'Correct').sort((a, b) => b.weight - a.weight).map(r => r.weight);
  w1.append(workedTitle(`Worked example: Week ${wk.week}, best capture rate of the completed weeks`));
  w1.append(tex(`S_{${wk.week}}=${terms.join('+')}=${wk.points},\\qquad S_{${wk.week}}^{\\max}=${wk.max_points},\\qquad \\frac{S_{${wk.week}}}{S_{${wk.week}}^{\\max}}=\\frac{${wk.points}}{${wk.max_points}}=${f3(wk.capture_rate)}`));

  // 2 devig
  const w2 = byId('worked-devig');
  const ex = m.games.find(g => g.away === 'SF' && g.home === 'LAC') || m.games.find(g => g.final) || m.games[0];
  const dk = ex.dk, fd = ex.fd;
  w2.append(workedTitle(`Worked example: ${ex.away} at ${ex.home}${ex.final ? ' (final)' : ''}, away-team win probability`));
  w2.append(tex(`\\text{DK: }\\pi(${mlTex(dk.away)})=${f4(dk.raw_away)},\\;\\pi(${mlTex(dk.home)})=${f4(dk.raw_home)}\\;\\Rightarrow\\;p^{\\text{DK}}_{${ex.away}}=\\frac{${f4(dk.raw_away)}}{${f4(dk.raw_away + dk.raw_home)}}=${f4(dk.p_away)}\\quad(\\text{margin } ${pct(dk.overround, 2).replace("%", "\\%")})`));
  w2.append(tex(`\\text{FD: }\\pi(${mlTex(fd.away)})=${f4(fd.raw_away)},\\;\\pi(${mlTex(fd.home)})=${f4(fd.raw_home)}\\;\\Rightarrow\\;p^{\\text{FD}}_{${ex.away}}=\\frac{${f4(fd.raw_away)}}{${f4(fd.raw_away + fd.raw_home)}}=${f4(fd.p_away)}\\quad(\\text{margin } ${pct(fd.overround, 2).replace("%", "\\%")})`));
  w2.append(tex(`p_{${ex.away}}=\\frac{${f4(dk.p_away)}+${f4(fd.p_away)}}{2}=${f4(ex.p_away)},\\qquad p_{${ex.home}}=${f4(ex.p_home)}`));
  fillTable('market-table', m.games.map(g => [`${g.away} @ ${g.home}`, g.final ? 'Final' : 'Not yet final',
    `${ml(g.dk.away)} / ${ml(g.dk.home)}`, pct(g.dk.p_away), `${ml(g.fd.away)} / ${ml(g.fd.home)}`, pct(g.fd.p_away),
    pct(g.p_away), g.favorite, pct(g.p_favorite)]));
  byId('market-source').textContent = 'Source: ' + (m.source || 'public odds') + ' The table lists market prices only, not picks.';

  // 3 expected points
  const w3 = byId('worked-ev');
  const favs = m.games.filter(g => !g.final).map(g => ({...g, pf: g.p_favorite})).sort((a, b) => b.pf - a.pf);
  const ws = m.open_weights;
  w3.append(workedTitle(`Worked example: market baseline for the ${favs.length} Week ${m.week} games not yet final`));
  const parts = favs.map((g, i) => `${ws[i]}\\times ${f3(g.pf)}`);
  const half = Math.ceil(parts.length / 2);
  w3.append(tex(`\\begin{aligned} \\mathbb{E}[S]&=\\sum_i w_i p_i=${parts.slice(0, half).join('+')}\\\\
&\\quad +${parts.slice(half).join('+')}=${f3(m.market_baseline_expected_points_remaining)} \\end{aligned}`));
  w3.append(node('p', `Weights ${ws[0]} down to ${ws[ws.length - 1]} are the weights still open in Week ${m.week}. ` + m.market_baseline_note + ' Expected points alone cannot say whether a different card raises the chance of finishing first; that needs the season simulation below.'));
  const ex0 = sim.runs.exploratory.average;
  w3.append(kpi([['Market baseline E[S], remaining', f3(m.market_baseline_expected_points_remaining)], ['Simulated P(1st), exploratory', pct(ex0.p_first)], ['Season points banked', t.points.toLocaleString()]]));

  // 4 monte carlo
  const w4 = byId('worked-mc');
  const rows = [];
  for (const [rn, r] of Object.entries(sim.runs)) {
    for (const [fm, v] of Object.entries(r.by_model)) rows.push([rn[0].toUpperCase() + rn.slice(1), r.paths.toLocaleString(), r.seeds.join(', '), sim.field_models[fm].label, pct(v.p_first, 2), pct(v.p_weekly, 2), money(v.ev_season), money(v.ev_weekly)]);
    rows.push([rn[0].toUpperCase() + rn.slice(1), r.paths.toLocaleString(), r.seeds.join(', '), 'Average of 3 models', pct(r.average.p_first, 2) + ' ± ' + pct(r.mc_95_half_width, 2), pct(r.average.p_weekly, 2), money(r.average.ev_season), money(r.average.ev_weekly)]);
  }
  fillTable('mc-table', rows);
  const e = sim.runs.exploratory, se = sim.runs.sensitivity;
  w4.append(workedTitle('This run'), kpi([
    ['Exploratory paths', e.paths.toLocaleString()], ['Sensitivity paths', se.paths.toLocaleString()],
    ['Entrants', sim.entrants], ['Future weeks simulated', `${sim.future_weeks} × ${sim.future_week_games} games`]]));
  w4.append(tex(`\\text{Exploratory: } ${e.seeds.length}\\text{ seeds}\\times ${e.fields}\\text{ fields}\\times ${e.paths_per_field}=${e.paths.toLocaleString().replace(/,/g, '{,}')},\\qquad \\text{Sensitivity: } ${se.seeds.length}\\times ${se.fields}\\times ${se.paths_per_field}=${se.paths.toLocaleString().replace(/,/g, '{,}')}`));
  w4.append(tex(`\\hat P(\\text{1st})=${f4(e.average.p_first)}\\;\\pm\\;1.96\\sqrt{\\frac{${f4(e.average.p_first)}(1-${f4(e.average.p_first)})}{${e.paths}}}=${f4(e.average.p_first)}\\;\\pm\\;${f4(e.mc_95_half_width)}`));
  w4.append(node('p', `Card evaluated: ${sim.card_evaluated}. Standings input: ${sim.standings_input}. Future favourites range from ${pct(sim.future_favorite_range[0], 0)} to ${pct(sim.future_favorite_range[1], 1)}; tie rate ${pct(sim.tie_rate, 2)} (range ${pct(sim.tie_rate_range[0], 0)} to ${pct(sim.tie_rate_range[1], 1)}).`));
  const ul = node('ul');
  for (const fm of Object.values(sim.field_models)) { const li = node('li'); li.append(node('strong', fm.label + ': '), document.createTextNode(fm.note)); ul.append(li); }
  w4.append(workedTitle('Opponent field models'), ul);

  // 5 stress
  const w5 = byId('worked-stress');
  const ss = sim.sensitivity, p = sim.prizes;
  w5.append(workedTitle('Prize structure'), kpi([['Weekly prizes', `${p.weekly_weeks} × $${p.weekly_prize} = $${p.weekly_pool.toLocaleString()}`], ['Season pool', '$' + p.season_pool.toLocaleString()], ['Total pot', '$' + p.total_pot.toLocaleString()], ['Entries', `${p.entries} × $${p.entry_fee}`]]));
  w5.append(node('p', p.status[0].toUpperCase() + p.status.slice(1) + '.'));
  if (ss.swap_delta_p_first_pp_range) {
    const [lo, hi] = ss.swap_delta_p_first_pp_range, [dlo, dhi] = ss.swap_delta_ev_total_range;
    w5.append(workedTitle('Sensitivity results (magnitudes only)'));
    w5.append(kpi([['Candidate swaps tested', ss.candidate_swaps_tested], ['Δ P(1st) across swaps', `${lo.toFixed(2)} to +${hi.toFixed(2)} pp`],
      ['Δ total EV across swaps', `${money(dlo)} to ${money(dhi)}`], ['Stress tests', `${ss.stress_tests} (±${ss.stress_perturbation_pp} pp)`]]));
    w5.append(tex(`\\Delta \\mathrm{EV}_{\\text{season}}=\\$3{,}150\\times \\frac{${hi.toFixed(2)}}{100}=${money(3150 * hi / 100).replace("$", "\\$")}\\quad\\text{(best swap by first-place share)}`));
    const [slo, shi] = ss.stress_delta_p_first_pp_range;
    w5.append(node('p', `Moving any one remaining game’s probability by ±${ss.stress_perturbation_pp} percentage points changed first-place share by ${slo.toFixed(2)} to +${shi.toFixed(2)} pp. ${ss.note}`));
  }
  byId('assumptions').replaceChildren(...sim.assumptions.map(a => node('li', a)), node('li', 'Standings input: ' + sim.standings_input + '.'));
}

/* ---------------- loading ---------------- */
let inflight = false;
async function load() {
  if (inflight) return;
  inflight = true;
  byId('refresh').disabled = true;
  try {
    const [r1, r2, r3] = await Promise.all([fetch('data/pickem.json', {cache: 'no-store'}), fetch('data/analysis.json', {cache: 'no-store'}), fetch('data/standings.json', {cache: 'no-store'}).catch(() => null)]);
    standings = r3 && r3.ok ? await r3.json().catch(() => null) : null;
    if (!r1.ok) throw new Error('Unavailable');
    weeks = projectWeeks(await r1.json());
    analysis = r2.ok ? await r2.json() : null;
    seasonRendered = mathRendered = false;
    renderStandings();
    byId('status').textContent = weeks.length ? '' : 'No completed games have been published yet.';
    showView();
  } catch {
    byId('status').textContent = weeks.length ? 'The latest refresh failed. Showing the last loaded results.' : 'Results could not be loaded.';
  } finally { inflight = false; byId('refresh').disabled = false; }
}
byId('refresh').addEventListener('click', load);
byId('search').addEventListener('input', renderArchive);
byId('outcome').addEventListener('change', renderArchive);
byId('clear').addEventListener('click', () => { byId('search').value = ''; byId('outcome').value = ''; renderArchive(); byId('search').focus(); });
window.addEventListener('popstate', showView);
window.addEventListener('load', () => renderMathAll());
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="?"]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  history.pushState({}, '', a.getAttribute('href'));
  showView();
  window.scrollTo({top: 0});
});
// inside the erik.blog iframe, hide the duplicate page title (the WordPress page already shows it)
if (window.self !== window.top) document.documentElement.classList.add('embedded');
load();

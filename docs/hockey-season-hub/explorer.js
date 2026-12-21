(() => {
  'use strict';
  const root = document.getElementById('uhl-live');
  if (!root) return;
  const get = id => root.querySelector('#uhl-' + id);
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  };
  const action = (text, fn) => {
    const button = el('button', text);
    button.type = 'button';
    button.onclick = fn;
    return button;
  };
  const option = (text, value) => {
    const node = el('option', text);
    node.value = value;
    return node;
  };
  const labels = {
    espnId: 'ESPN ID', gp: 'GP', sd: 'Standard deviation', asOf: 'As of',
    xg: 'xG', toi: 'TOI', ppToi: 'PP TOI', gameScores: 'Game scores',
    observedAt: 'Observed at', expiresAt: 'Expires at', lastSuccessAt: 'Last success at',
    G: 'Goals', A: 'Assists', PIM: 'Penalty minutes', PPP: 'Power-play points',
    SHP: 'Short-handed points', HAT: 'Hat tricks', SOG: 'Shots on goal',
    HIT: 'Hits', BLK: 'Blocked shots', GS: 'Goalie starts', W: 'Wins',
    GA: 'Goals against', SV: 'Saves', SO: 'Shutouts', OTL: 'Overtime losses'
  };
  const label = key => labels[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, s => s.toUpperCase());
  const friendly = value => value == null ? 'Not recorded' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : Array.isArray(value) ? value.map(friendly).join(' · ') : typeof value === 'object' ? Object.entries(value).map(([key, v]) => label(key) + ': ' + friendly(v)).join(' · ') : String(value);
  const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
  const dateFormatter = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short'});
  const validTime = value => {
    if (typeof value !== 'string' || !value) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const dateLabel = value => {
    const time = validTime(value);
    return time == null ? 'Observation time not recorded' : dateFormatter.format(new Date(time));
  };
  const sourceTime = row => row?.observedAt || row?.asOf || row?.time || null;
  const ageLabel = time => {
    const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
    if (minutes < 1) return 'Less than a minute ago';
    if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
    const hours = Math.floor(minutes / 60);
    if (hours < 48) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
    const days = Math.floor(hours / 24);
    return days + (days === 1 ? ' day ago' : ' days ago');
  };
  const safeLink = value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url : null;
    } catch { return null; }
  };
  function fieldNode(value) {
    if (value == null || typeof value !== 'object') {
      if (typeof value === 'string' && value.startsWith('https://')) {
        const url = safeLink(value);
        if (url) {
          const link = el('a', url.hostname + url.pathname);
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          return link;
        }
      }
      return el('span', friendly(value));
    }
    if (Array.isArray(value)) {
      if (!value.length) return el('span', 'No saved entries');
      const list = el('ul');
      for (const item of value) {
        const li = el('li');
        li.append(fieldNode(item));
        list.append(li);
      }
      return list;
    }
    const list = el('dl');
    list.className = 'uhl-fields';
    for (const [key, entry] of Object.entries(value)) {
      const detail = el('dd');
      detail.append(fieldNode(entry));
      list.append(el('dt', label(key)), detail);
    }
    return list;
  }

  let tables = {}, name = 'Roster', columns = [], visible = [], filtered = [], players = [];
  let sort = '', direction = 1, page = 0, busy = false, lastSignature = null, lastData = null, checkedAt = null, failedCheck = false;
  const chosenColumns = {};
  const collection = get('collection'), search = get('search');
  const notes = {
    'Roster': 'Saved team roster observations. Slots and availability reflect the source date, not a live ESPN lineup.',
    'Free agents and waivers': 'Saved available-player observations. Partial coverage means other available players may be missing. Availability can change after the observation time.',
    'Team results': 'Recorded matchup scores. A Final value of No means the score was provisional when observed.',
    'League results': 'Recorded league matchups. Final and provisional results are identified separately; scores can still be affected by source corrections.',
    'Season calendar': 'Dates, phase and acquisition limits for each matchup period.',
    'NHL schedule': 'NHL games from the saved schedule window. Use Source observations to check which dates are covered.',
    'Scoring weights': 'Saved UHL scoring values. The calculator below uses these same weights.',
    'Source observations': 'When each source was observed, its coverage and any recorded date window. Checking this page does not refresh the original source.'
  };

  function openRecord(row, trigger) {
    const panel = get('detail');
    const heading = el('div');
    heading.className = 'uhl-record-heading';
    const close = () => { panel.hidden = true; trigger?.focus(); };
    heading.append(el('h3', row.name || row.headline || row.teamName || name + ' record'), action('Close record', close));
    panel.replaceChildren(heading, fieldNode(row));
    panel.hidden = false;
    panel.onkeydown = event => { if (event.key === 'Escape') close(); };
    panel.focus({preventScroll: true});
    panel.scrollIntoView({block: 'nearest'});
  }

  function paint() {
    const rows = tables[name] || [];
    const query = search.value.trim().toLowerCase();
    filtered = rows.filter(row => !query || Object.values(row).some(value => friendly(value).toLowerCase().includes(query)));
    if (sort) filtered.sort((a, b) => {
      const x = a[sort], y = b[sort];
      if (x == null) return y == null ? 0 : 1;
      if (y == null) return -1;
      return direction * (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(friendly(x), friendly(y)));
    });
    const limit = Number(get('limit').value) || Math.max(1, filtered.length);
    const pages = Math.max(1, Math.ceil(filtered.length / limit));
    page = Math.max(0, Math.min(page, pages - 1));
    get('count').textContent = filtered.length + ' of ' + rows.length + ' records in ' + name + '.';
    get('export').disabled = filtered.length === 0;
    const heading = el('tr');
    const recordHeading = el('th', 'Record');
    recordHeading.scope = 'col';
    heading.append(recordHeading);
    for (const key of visible) {
      const th = el('th');
      th.scope = 'col';
      th.setAttribute('aria-sort', sort === key ? (direction === 1 ? 'ascending' : 'descending') : 'none');
      const button = action(label(key) + (sort === key ? (direction === 1 ? ' · Asc' : ' · Desc') : ''), () => {
        direction = sort === key ? -direction : 1;
        sort = key;
        page = 0;
        paint();
      });
      button.setAttribute('aria-label', label(key) + '. Sort ' + (sort === key && direction === 1 ? 'descending' : 'ascending'));
      th.append(button);
      heading.append(th);
    }
    get('head').replaceChildren(heading);
    const fragment = document.createDocumentFragment();
    for (const [index, row] of filtered.slice(page * limit, (page + 1) * limit).entries()) {
      const tr = el('tr'), first = el('td');
      const button = action('View', () => openRecord(row, button));
      button.setAttribute('aria-label', 'View ' + (row.name || row.headline || row.teamName || 'record ' + (page * limit + index + 1)));
      first.append(button);
      tr.append(first);
      for (const key of visible) {
        const value = friendly(row[key]);
        tr.append(el('td', value.length > 165 ? value.slice(0, 160) + '…' : value));
      }
      fragment.append(tr);
    }
    if (!filtered.length) {
      const tr = el('tr'), td = el('td', query ? 'No matching records. Try another name, team or date.' : 'No records have been saved in this collection.');
      td.colSpan = visible.length + 1;
      tr.append(td);
      fragment.append(tr);
    }
    get('rows').replaceChildren(fragment);
    get('page').textContent = 'Page ' + (page + 1) + ' of ' + pages;
    get('prev').disabled = page === 0;
    get('next').disabled = page >= pages - 1;
    if (get('columns-summary')) get('columns-summary').textContent = 'Choose table columns (' + visible.length + ' of ' + columns.length + ')';
  }

  function change(next, reset = true) {
    name = Object.hasOwn(tables, next) ? next : 'Roster';
    collection.value = name;
    if (reset) { search.value = ''; sort = ''; direction = 1; page = 0; }
    get('detail').hidden = true;
    columns = [...new Set((tables[name] || []).flatMap(Object.keys))];
    visible = (chosenColumns[name] || columns.slice(0, 7)).filter(key => columns.includes(key));
    if (!visible.length) visible = columns.slice(0, 7);
    const box = get('columns');
    box.replaceChildren();
    for (const key of columns) {
      const wrapper = el('label'), checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.checked = visible.includes(key);
      checkbox.onchange = () => {
        if (!checkbox.checked && visible.length === 1) { checkbox.checked = true; return; }
        visible = columns.filter(field => field === key ? checkbox.checked : visible.includes(field));
        chosenColumns[name] = visible;
        paint();
      };
      wrapper.append(checkbox, document.createTextNode(label(key)));
      box.append(wrapper);
    }
    if (!columns.length) box.append(el('p', 'Columns will appear when a record is saved.'));
    if (get('collection-note')) get('collection-note').textContent = notes[name] || 'Saved records for this collection. Open a record for its full detail and source context.';
    paint();
  }

  function flattenForComparison(value, prefix = '', result = {}) {
    for (const [key, entry] of Object.entries(value)) {
      const path = prefix ? prefix + '.' + key : key;
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) flattenForComparison(entry, path, result);
      else result[path] = entry;
    }
    return result;
  }
  function compare() {
    const first = players[Number(get('first').value)], second = players[Number(get('second').value)];
    if (!first || !second) { get('compare').replaceChildren(el('p', 'Player comparisons will be available when player observations are saved.')); return; }
    const a = flattenForComparison(first), b = flattenForComparison(second);
    const table = el('table'), head = el('thead'), heading = el('tr');
    for (const text of ['Statistic', first.name, second.name]) {
      const th = el('th', text);
      th.scope = 'col';
      heading.append(th);
    }
    head.append(heading);
    table.append(head);
    const body = el('tbody');
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (['name', 'espnId'].includes(key)) continue;
      const row = el('tr'), th = el('th', key.split('.').map(label).join(' / '));
      th.scope = 'row';
      row.append(th, el('td', friendly(a[key])), el('td', friendly(b[key])));
      body.append(row);
    }
    table.append(body);
    get('compare').replaceChildren(table);
  }
  const playerKey = player => player?.espnId || [player?.name, player?.team, player?.position].join('|');
  function playerTools(weights) {
    const first = get('first'), second = get('second');
    const previous = [playerKey(players[Number(first.value)]), playerKey(players[Number(second.value)])];
    players = [...new Map([...(tables.Roster || []), ...(tables['Free agents and waivers'] || [])].map(player => [playerKey(player), player])).values()].sort((a, b) => collator.compare(a.name || '', b.name || ''));
    [first, second].forEach((select, index) => {
      select.replaceChildren(...players.map((player, i) => option([player.name, player.team, player.position].filter(Boolean).join(' · '), i)));
      const prior = players.findIndex(player => playerKey(player) === previous[index]);
      select.value = String(prior >= 0 ? prior : Math.min(index, players.length - 1));
      select.onchange = compare;
      select.disabled = !players.length;
    });
    compare();
    const box = get('calcs');
    const old = Object.fromEntries([...box.querySelectorAll('input')].map(input => [input.dataset.stat, input.value]));
    box.replaceChildren();
    const sum = () => {
      let total = 0;
      for (const input of box.querySelectorAll('input')) {
        const value = Number(input.value);
        if (Number.isFinite(value) && value >= 0) total += value * Number(input.dataset.weight);
      }
      get('total').textContent = Number(total.toFixed(3)) + ' fantasy points';
    };
    for (const [stat, weight] of weights) {
      const wrapper = el('label');
      const title = el('span', label(stat));
      title.append(el('small', stat + ' × ' + weight));
      const input = el('input');
      input.type = 'number';
      input.step = '1';
      input.min = '0';
      input.inputMode = 'numeric';
      input.value = old[stat] || '0';
      input.dataset.stat = stat;
      input.dataset.weight = weight;
      input.oninput = sum;
      wrapper.append(title, input);
      box.append(wrapper);
    }
    if (get('reset-calculator')) get('reset-calculator').onclick = () => { for (const input of box.querySelectorAll('input')) input.value = '0'; sum(); };
    sum();
  }

  function exportCSV() {
    const field = value => {
      let text = value == null ? '' : friendly(value);
      if (typeof value !== 'number' && /^\s*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const csv = [visible.map(label), ...filtered.map(row => visible.map(key => row[key]))].map(row => row.map(field).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
    const link = el('a');
    link.download = 'uhl-' + name.toLowerCase().replace(/\W+/g, '-') + '.csv';
    link.href = url;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function policyHours(key) {
    for (const row of tables['Decision policy'] || []) {
      const direct = Number(row[key]);
      if (Number.isFinite(direct) && direct > 0) return direct;
      if ([row.key, row.name, row.policy, row.setting].some(value => value === key)) {
        const value = Number(row.value);
        if (Number.isFinite(value) && value > 0) return value;
      }
    }
    return null;
  }
  function updateFreshness() {
    if (!lastData) return;
    const observations = tables['Source observations'] || [];
    const definitions = [
      {source: 'Team roster', title: 'Team roster', hours: policyHours('rosterHours'), fallback: lastData.time},
      {source: 'Available players', title: 'Available players', hours: policyHours('poolHours')},
      {source: 'NHL schedule', title: 'NHL schedule', hours: policyHours('scheduleHours')},
      {source: 'League results', title: 'League results', hours: null, archive: true}
    ];
    const box = get('freshness');
    if (box) { box.replaceChildren(); box.hidden = false; }
    let stale = 0, unknown = 0;
    for (const definition of definitions) {
      const row = observations.find(item => item.source === definition.source) || {};
      const value = sourceTime(row) || definition.fallback;
      const time = validTime(value);
      const age = time == null ? null : (Date.now() - time) / 3600000;
      const needsUpdate = definition.hours != null && (age == null || age > definition.hours || age < -0.1);
      if (needsUpdate) stale++;
      if (time == null) unknown++;
      if (!box) continue;
      const card = el('article');
      card.className = 'uhl-source-card';
      if (needsUpdate) card.dataset.tone = 'warning';
      card.append(el('h3', definition.title));
      const status = el('span', time == null ? 'Time not recorded' : age < -0.1 ? 'Check source time' : definition.hours == null ? (definition.archive ? 'Saved archive' : 'Saved observation') : needsUpdate ? 'Needs update' : 'Within freshness window');
      status.className = 'uhl-status';
      if (needsUpdate) status.dataset.tone = 'warning';
      card.append(status);
      const date = el('p', dateLabel(value));
      date.className = 'uhl-source-date';
      card.append(date);
      const context = [];
      if (time != null && age >= 0) context.push(ageLabel(time));
      if (definition.hours != null) context.push(definition.hours + '-hour freshness window');
      else if (!definition.archive) context.push('Freshness target not recorded');
      if (row.coverage) context.push(label(String(row.coverage)) + ' coverage');
      if (row.from && row.through) context.push('Saved dates: ' + row.from + ' to ' + row.through);
      const note = el('p', context.join(' · '));
      note.className = 'uhl-source-note';
      card.append(note);
      box.append(card);
    }
    if (!failedCheck) {
      const state = get('status');
      if (state) {
        state.textContent = stale ? 'Saved observations need an update' : unknown ? 'Some source times are missing' : 'Saved observations checked';
        state.dataset.tone = stale || unknown ? 'warning' : 'neutral';
      }
      const pool = observations.find(row => row.source === 'Available players');
      get('time').textContent = 'Saved records checked ' + dateFormatter.format(new Date(checkedAt)) + '. ' + (pool?.coverage === 'partial' ? 'Available-player coverage is partial.' : 'Each source has its own observation time.');
    }
    const report = (tables['Coaching report'] || []).find(row => row.expiresAt || row.generatedAt || row.headline);
    const advice = get('advice-note');
    if (advice) {
      const expiration = validTime(report?.expiresAt);
      const expired = expiration != null && expiration < Date.now();
      const incomplete = report && /awaiting|incomplete|partial/i.test(String(report.verdict || ''));
      advice.hidden = !expired && !incomplete;
      if (!advice.hidden) advice.textContent = (expired ? 'The latest saved coaching report expired ' + dateLabel(report.expiresAt) + '. ' : '') + (incomplete ? 'Its source review is incomplete. ' : '') + 'Treat its suggestions as a dated review; they are not completed roster actions.';
    }
  }

  async function refresh(manual) {
    if (busy) return;
    busy = true;
    get('refresh').disabled = true;
    if (manual) get('time').textContent = 'Checking for newly saved UHL records…';
    try {
      const response = await fetch(root.dataset.feed || './data.json', {cache: 'no-store', credentials: 'omit'});
      if (!response.ok) throw new Error('Feed unavailable');
      const data = await response.json();
      if (!Array.isArray(data.tables?.Roster) || !Array.isArray(data.weights) || !Array.isArray(data.tables['Source observations'])) throw new Error('Incomplete feed');
      const signature = JSON.stringify(data);
      checkedAt = Date.now();
      lastData = data;
      failedCheck = false;
      if (lastSignature !== signature) {
        tables = Object.fromEntries(Object.entries(data.tables).filter(([, rows]) => Array.isArray(rows)));
        collection.replaceChildren(...Object.entries(tables).map(([key, rows]) => option(key + ' (' + rows.length + ')', key)));
        const metrics = get('metrics');
        metrics.replaceChildren();
        for (const [key, title] of [['Roster', 'Roster players'], ['Free agents and waivers', 'Available players'], ['League results', 'League matchups'], ['NHL schedule', 'NHL games']]) {
          const button = action('', () => { change(key); get('explorer')?.focus({preventScroll: true}); get('explorer')?.scrollIntoView({block: 'start'}); });
          button.append(el('strong', String((tables[key] || []).length)), document.createTextNode(title));
          metrics.append(button);
        }
        if (get('collection-total')) get('collection-total').textContent = Object.keys(tables).length + ' public collections';
        change(tables[name] ? name : 'Roster', false);
        playerTools(data.weights);
        lastSignature = signature;
      }
      get('content').hidden = false;
      updateFreshness();
    } catch {
      failedCheck = true;
      get('time').textContent = lastData ? 'The saved records could not be checked. Previously loaded observations remain on screen with their original source times.' : 'Saved records are unavailable right now. Try refreshing in a moment.';
      if (get('status')) { get('status').textContent = lastData ? 'Showing previously loaded records' : 'Records unavailable'; get('status').dataset.tone = 'error'; }
    } finally {
      busy = false;
      get('refresh').disabled = false;
    }
  }

  collection.onchange = () => change(collection.value);
  search.oninput = () => { page = 0; paint(); };
  get('limit').onchange = () => { page = 0; paint(); };
  get('prev').onclick = () => { page--; paint(); };
  get('next').onclick = () => { page++; paint(); };
  get('export').onclick = exportCSV;
  get('refresh').onclick = () => refresh(true);
  refresh(false);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false); });
  setInterval(() => { if (!document.hidden) refresh(false); }, 300000);
  setInterval(() => { if (!document.hidden && !busy && lastData) updateFreshness(); }, 60000);
})();

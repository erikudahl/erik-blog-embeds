'use strict';

const el = id => document.getElementById(id);
const undated = 'undated';
const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const dateKey = session => session.date || undated;
const dateLabel = date => date && date !== undated
  ? dateFormat.format(new Date(date + 'T12:00:00Z'))
  : 'Capture date unverified';

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function boot() {
  const response = await fetch('/erik-blog-embeds/bonsai/growth/sessions.json');
  if (!response.ok) throw new Error('Could not load photo sessions');
  const data = await response.json();
  const sessions = data.plants.flatMap(plant => plant.sessions.map(session => ({...session, plant})));
  sessions.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.plant.name.localeCompare(b.plant.name));

  el('home').href = el('collection').href = data.collectionPath;
  const plantPicker = el('plant');
  const datePicker = el('date');
  const dialog = el('lightbox');
  plantPicker.replaceChildren(new Option('All plants and subjects', ''), ...data.plants.map(p => new Option(p.name, p.id)));
  plantPicker.disabled = datePicker.disabled = false;
  let openSession, opener, index;

  function show(i) {
    index = i;
    const photo = openSession.images[i];
    el('large').src = el('original').href = photo.src;
    el('large').alt = el('note').textContent = photo.observation;
    el('crop-note').hidden = !photo.cropped;
    el('light-title').textContent = openSession.plant.name + ' · ' + dateLabel(openSession.date);
    el('position').textContent = (i + 1) + ' of ' + openSession.images.length + ' · ' + photo.filename;
    el('prev').disabled = i === 0;
    el('next').disabled = i === openSession.images.length - 1;
  }

  function change(plant, date) {
    const url = new URL(location.href);
    url.search = '';
    if (plant) url.searchParams.set('plant', plant);
    if (date) url.searchParams.set('date', date);
    history.pushState(null, '', url);
    render();
  }

  function fill(details, session) {
    if (details.dataset.filled) return;
    details.dataset.filled = '1';
    details.append(make('p', session.summary));
    if (session.date) {
      const compare = make('a', 'Compare this session', 'compare');
      compare.href = '/erik-blog-embeds/bonsai/growth/?' + new URLSearchParams({plant: session.plant.id, to: session.date});
      details.append(compare);
    }
    const tiles = make('div', null, 'tiles');
    session.images.forEach((photo, i) => {
      const button = make('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Open ' + photo.filename + ', ' + photo.angle);
      const img = make('img');
      img.src = photo.thumb || photo.src;
      img.alt = photo.observation;
      img.loading = 'lazy';
      button.append(img, make('span', photo.filename));
      button.onclick = () => {
        openSession = session;
        opener = button;
        show(i);
        dialog.showModal();
      };
      tiles.append(button);
    });
    details.append(tiles);
  }

  function render() {
    const query = new URLSearchParams(location.search);
    plantPicker.value = data.plants.some(p => p.id === query.get('plant')) ? query.get('plant') : '';
    const candidates = sessions.filter(s => !plantPicker.value || s.plant.id === plantPicker.value);
    const days = [...new Set(candidates.map(dateKey))];
    datePicker.replaceChildren(new Option('All capture dates', ''), ...days.map(d => new Option(dateLabel(d), d)));
    datePicker.value = days.includes(query.get('date')) ? query.get('date') : '';
    const shown = candidates.filter(s => !datePicker.value || dateKey(s) === datePicker.value);
    const count = shown.reduce((total, s) => total + s.images.length, 0);
    el('count').textContent = count + (count === 1 ? ' photograph in ' : ' photographs in ')
      + shown.length + (shown.length === 1 ? ' session.' : ' sessions.');
    el('sessions').replaceChildren(...shown.map((session, i) => {
      const details = make('details', null, 'session');
      const title = make('summary', dateLabel(session.date) + ' · ' + session.plant.name);
      const count = session.images.length;
      title.append(make('small', count + (count === 1 ? ' view' : ' views')));
      details.append(title);
      details.ontoggle = () => { if (details.open) fill(details, session); };
      if (i === 0 || datePicker.value) {
        details.open = true;
        fill(details, session);
      }
      return details;
    }));
  }

  plantPicker.onchange = () => change(plantPicker.value, '');
  datePicker.onchange = () => change(plantPicker.value, datePicker.value);
  el('close').onclick = () => dialog.close();
  dialog.onclose = () => opener?.focus();
  el('prev').onclick = () => show(index - 1);
  el('next').onclick = () => show(index + 1);
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      show(index - 1);
    }
    if (event.key === 'ArrowRight' && index < openSession.images.length - 1) {
      event.preventDefault();
      show(index + 1);
    }
  };
  window.addEventListener('popstate', render);
  render();
}

boot().catch(() => {
  el('count').textContent = 'The photo archive could not be loaded. Refresh the page to try again.';
});

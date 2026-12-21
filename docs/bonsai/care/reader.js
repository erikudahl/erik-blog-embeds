'use strict';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const kind = params.get('doc') === 'plan' ? 'plan' : 'master';
let pages, number, index;

function showPage(requested, updateAddress = true) {
  number = Math.max(1, Math.min(Math.trunc(Number(requested)) || 1, pages.length));
  const page = pages[number - 1];
  $('page').value = String(number);
  $('total').textContent = 'of ' + pages.length;
  $('previous').disabled = number === 1;
  $('next').disabled = number === pages.length;
  $('page-image').src = '/erik-blog-embeds/bonsai/care/pages/' + kind + '/' + number + '.webp';
  $('page-image').alt = 'Page ' + number + ' of ' + $('doc-title').textContent;
  $('page-text').textContent = page;
  const preceding = index.filter(chapter => chapter.page <= number);
  $('chapter').value = String(preceding.length ? preceding[preceding.length - 1].page : 1);
  $('open').href = $('download').href + '#page=' + number;
  $('status').textContent = 'Page ' + number + ' of ' + pages.length;
  if (updateAddress) {
    const url = new URL(location.href);
    url.searchParams.set('page',number);
    history.replaceState(null,'',url);
  }
}

function searchPages() {
  const query = $('query').value.trim().toLocaleLowerCase();
  const results = $('results');
  results.replaceChildren();
  if (!query) { $('matches').textContent = ''; return; }
  const fragment = document.createDocumentFragment();
  let count = 0;
  pages.forEach((raw,i) => {
    const text = raw.replace(/\s+/g,' ');
    const at = text.toLocaleLowerCase().indexOf(query);
    if (at < 0) return;
    count++;
    const item = document.createElement('button');
    const detail = text.slice(Math.max(at - 28,0), at + query.length + 50);
    item.type = 'button';
    item.textContent = 'Page ' + (i + 1) + ' · ' + detail;
    item.addEventListener('click', () => {
      showPage(i + 1);
      $('page-image').scrollIntoView({block:'start'});
    });
    fragment.append(item);
  });
  results.append(fragment);
  $('matches').textContent = count + (count === 1 ? ' matching page' : ' matching pages');
}

async function load() {
  const response = await fetch('/erik-blog-embeds/bonsai/care/documents.json');
  if (!response.ok) throw Error();
  const info = (await response.json())[kind];
  $(kind).setAttribute('aria-current','page');
  $('doc-title').textContent = info.title;
  $('description').textContent = info.description;
  $('open').href = info.pdf;
  $('download').href = info.pdf;
  if (info.word) { $('word').href = info.word; $('word').download = ''; $('word').hidden = false; }
  document.title = info.title + ' · Bonsai Care';
  const listing = await fetch('/erik-blog-embeds/bonsai/care/pages/' + kind + '/index.json');
  if (!listing.ok) throw Error();
  const book = await listing.json();
  pages = book.pages;
  index = book.chapters;
  for (const chapter of index) $('chapter').add(new Option(chapter.title + ' · p. ' + chapter.page,chapter.page));
  $('page').max = pages.length;
  $('previous').onclick = () => showPage(number - 1);
  $('next').onclick = () => showPage(number + 1);
  $('page').onchange = () => showPage($('page').value);
  $('chapter').onchange = () => showPage($('chapter').value);
  $('query').oninput = searchPages;
  showPage(params.get('page'),false);
  $('book').hidden = false;
}
load().catch(() => { $('status').textContent = 'Use the PDF link to read the complete document.'; });

(async function () {
  const base = 'https://erikudahl.github.io/erik-blog-embeds/liam-studio';
  const summary = document.getElementById('studio-inventory');
  const list = document.getElementById('published-cuts');
  try {
    const response = await fetch(base + '/data.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('Source unavailable');
    const {inventory, reels} = await response.json();
    if (summary && inventory) {
      summary.textContent = (inventory.clip || 0).toLocaleString() + ' working clips · ' +
        (inventory.game || 0) + ' game packages · ' + (inventory.reel || 0) +
        (inventory.reel === 1 ? ' saved reel' : ' saved reels') +
        (inventory.reelItems ? ' with ' + inventory.reelItems + ' selected plays' : '') + '. ' +
        (Number.isInteger(inventory.hostedMedia) ? inventory.hostedMedia.toLocaleString() + ' clips have hosted video. ' : '') +
        'Review plays, edit trims and chapters, and queue an MP4 export.';
    }
    if (list && Array.isArray(reels) && reels.length) {
      const heading = document.createElement('h2');
      heading.textContent = 'Published Studio cuts';
      list.append(heading);
      for (const reel of reels) {
        const title = document.createElement('h3');
        title.textContent = reel.title;
        const video = document.createElement('video');
        video.src = reel.url || (base + '/media/' + encodeURIComponent(reel.id));
        video.controls = true; video.preload = 'metadata';
        video.style.maxWidth = '100%';
        const caption = document.createElement('p');
        caption.textContent = reel.description || '';
        list.append(title, video, caption);
      }
    }
  } catch {
    if (list) list.textContent = 'Studio-published cuts are temporarily unavailable.';
  }
})();

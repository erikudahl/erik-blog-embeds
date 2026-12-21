function buildCatalog(project, data) {
  const rows = [];
  const bonsai = 'https://erikudahl.github.io/erik-blog-embeds/bonsai';
  const url = (site, path, params = {}) => {
    const rel = String(path || '').replace(/^\/+/, ''); const address = new URL(rel, site.endsWith('/') ? site : site + '/');
    for (const [key,value] of Object.entries(params)) if (value) address.searchParams.set(key, value);
    return address.href;
  };
  function add(type, subject, title, location, details, link, resource = '') {
    rows.push({type, subject, title, location: String(location || ''), details: (details || []).filter(Boolean).map(String), link, resource});
  }
  if (project === 'bonsai') {
    for (const p of data.collection.plants) {
      const profile = date => url(bonsai,'/collection.html',{plant:p.id, date});
      add('Plant',p.name,p.species,p.status,[p.stage,p.lineage,p.summary],profile());
      for(const r of p.reviews) add('Review',p.name,'Photo review',r.date,[r.summary,...(r.actions || []),r.photo?.alt,r.angles ? r.angles+' angles' : ''],profile(r.date),r.photo?.src ? url(bonsai,r.photo.src) : '');
      for(const c of p.care) add('Care entry',p.name,c.kind,c.date,[c.detail],profile(c.date));
    }
    for(const plant of data.archive.plants) for(const s of plant.sessions) {
      const path = url(bonsai,'/growth/archive.html',{plant:plant.id,date:s.date || 'undated'});
      add('Photo session',plant.name,s.images.length+' photos',s.date || 'Undated',[s.summary],path);
      for(const photo of s.images) add('Photograph',plant.name,photo.filename,s.date || 'Undated',[photo.angle,photo.observation,...(photo.aliases || []),photo.cropped ? 'Cropped view' : ''],path,url(bonsai,photo.src));
    }
    const names = new Map(data.trimming.plants.map(p => [p.id,p.name]));
    for(const g of data.trimming.guides) {
      const subject=names.get(g.plant_id)||g.plant_id;
      const href=url(bonsai,'/trimming.html',{plant:g.plant_id,date:g.review_date});
      add('Trimming guide',subject,g.filename,g.review_date,[g.decision,g.alt],href);
      for(const m of g.marks) add('Guide mark',subject,m.label,g.review_date,[m.action,m.detail,'Position: '+m.x+'% across, '+m.y+'% down'],href);
    }
    const winter = data.collection.winter;
    for (const s of winter.sections) add('Winter care','Winter plan',s.title,winter.date,[s.body],url(bonsai,'/care/',{doc:'plan'}));
    for (const s of winter.sources) add('Source','Winter plan',s.title,winter.date,[],s.url);
    for(const key of ['master','plan']) {
      const doc=data.documents[key], book=data[key];
      const pageUrl=page=>url(bonsai,'/care/',{doc:key,page});
      add('Document',doc.title,doc.title,'',[doc.description],pageUrl(1),url(bonsai,doc.pdf));
      if(doc.word) add('Download',doc.title,'Editable working plan','',[doc.description],pageUrl(1),url(bonsai,doc.word));
      for(const chapter of book.chapters) add('Chapter',doc.title,chapter.title,'Page '+chapter.page,[],pageUrl(chapter.page));
      book.pages.forEach((content,i)=>{
        const page=i+1;
        const chapter=book.chapters.filter(c=>c.page<=page).at(-1);
        add('Reader page',doc.title,chapter?.title||doc.title,'Page '+page,[content],pageUrl(page));
      });
    }
  } else {
    const planner=url(wedding,'/'), venue=url(wedding,'/venue');
    const tables = new Map(data.tables.map(t => [t.id,t.name]));
    for(const g of data.guests) add('Demo guest',g.group,g.name,g.tableId ? tables.get(g.tableId)||g.tableId : 'Unassigned',[g.meal, g.seat!=null?'Seat '+(g.seat+1):'Unassigned seat'],planner);
    for(const t of data.tables) {
      const seated=data.guests.filter(g=>g.tableId===t.id);
      add('Table','Seating planner',t.name,t.seats+' seats',[t.shape,seated.length+' assigned, '+(t.seats-seated.length)+' open',...seated.map(g=>g.name)],planner);
    }
    for(const e of data.elements) add('Floor object','Seating planner',e.name,e.type,['Floor position '+e.x+'%, '+e.y+'%', 'Rotation '+e.rotation+'°'],planner);
    const spaces=new Map(data.spaces.map(s=>[s.id,s.name]));
    for(const s of data.spaces) add('Venue space',s.layer,s.name,s.confidence,[s.eyebrow,s.dimension,s.summary,s.planningNote,s.question],venue);
    for(const id of data.anchors) add('Orientation anchor','Venue',spaces.get(id)||id,'Orientation',[],venue);
    for(const m of data.missions) add('Planning mission','Venue',m.title,'Mission '+m.number,[m.description,m.prompt,m.cta,m.unlock,'Weight '+m.weight,...m.spaces.map(id=>spaces.get(id)||id)],venue);
    for(const s of data.stops) add('Rehearsal stop',spaces.get(s.spaceId)||s.spaceId,s.title,s.mode,[s.eyebrow,s.prompt,s.owner,s.confirmation],venue);
    for(const r of Object.values(data.routes)) add('Route','Venue',r.name,'Walkthrough',[r.description,r.points?.length+' waypoints'],venue);
    for(const s of data.stages) add('Stage','Planning',s.label,'Progress',[s.help,Math.round(s.share*100)+'% of mission'],venue);
    for(const o of data.orientations) add('Ceremony orientation','Venue',o.label,'Ceremony',[o.description,o.evidence],venue);
    for(const [status,detail] of Object.entries(data.confidence)) add('Evidence level','Venue',status,'Evidence',[detail],venue);
    for(const s of data.sources) add('Source','Venue',s.label,'Reference',[s.description],s.href);
  }
  return rows;
}
function startCatalog(root, project, endpoint) {
  const el = selector => root.querySelector('.gc '+selector);
  const box = root.querySelector('.gc');
  if (!box) return;
  const make = (tag, value) => {
    const element = document.createElement(tag);
    if (value != null) element.textContent = value;
    return element;
  };
  const columns = {type:'Record type', subject:project==='bonsai'?'Plant or guide':'Group or area', title:'Record', location:project==='bonsai'?'Date or page':'Table or stage'};
  const choice = el('[data-type]'), search = el('[data-search]'), pageSize = el('[data-size]');
  const head = el('thead'), body = el('tbody'), status = el('[data-status]');
  const hidden = new Set();
  const storageKey = project+'-catalog-columns-v1';
  try { for (const k of JSON.parse(localStorage.getItem(storageKey)||'[]')) if (k !== 'title' && k in columns) hidden.add(k); } catch {}
  let records = [], matches = [], page = 1, sort = '', direction = 1, live = false, refreshing = false;
  const collator = new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  for (const [key, label] of Object.entries(columns)) {
    if (key === 'title') continue;
    const input = make('input');
    input.type='checkbox'; input.checked=!hidden.has(key);
    input.addEventListener('change', () => {
      if(input.checked) hidden.delete(key); else hidden.add(key);
      try {localStorage.setItem(storageKey,JSON.stringify([...hidden]));} catch {}
      draw();
    });
    const entry=make('label'); entry.append(input,document.createTextNode(label)); el('[data-columns]').append(entry);
  }
  const safeURL = value => {
    try { const u = new URL(value); return u.protocol==='https:'?u:null; } catch { return null; }
  };
  const nativeOrigin = 'https://erikudahl.github.io/erik-blog-embeds/bonsai';
  function appendLink(container, value, title, isView) {
    const address=safeURL(value);
    if(!address) return;
    const a=make('a',title); a.href=address.href; a.target='_blank';a.rel='noopener noreferrer';
    container.append(a);
    if(isView && address.origin===nativeOrigin) {
      a.addEventListener('click',event=>{
        if(event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.button!==0) return;
        const frame=root.querySelector('.ph-app'); const external=root.querySelector('.ph-app-link');
        if(!frame || !external) return;
        event.preventDefault(); frame.src=external.href=address.href;frame.title=title;
        root.querySelectorAll('[data-url]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.url===address.href)));
        frame.scrollIntoView({block:'start'}); frame.focus({preventScroll:true});
      });
    }
  }
  function draw() {
    const query=search.value.trim().toLocaleLowerCase(), type=choice.value;
    matches=records.filter(r=>(!type||r.type===type)&&(!query||r.searchText.includes(query)));
    if(sort) matches.sort((a,b)=>direction*collator.compare(a[sort],b[sort]));
    const size=Number(pageSize.value), pages=Math.max(1,Math.ceil(matches.length/size));
    page=Math.min(page,pages);const offset=(page-1)*size;
    const active=Object.keys(columns).filter(key=>!hidden.has(key));
    const header=make('tr');
    for(const key of active) {
      const th=make('th');th.scope='col';th.setAttribute('aria-sort',key===sort?(direction===1?'ascending':'descending'):'none');
      const b=make('button',columns[key]+(key===sort?(direction===1?' ↑':' ↓'):''));
      b.type='button';b.onclick=()=>{direction=sort===key?-direction:1;sort=key;page=1;draw();head.querySelector('[data-key="'+key+'"]')?.focus();};
      b.dataset.key=key; th.append(b);header.append(th);
    }
    head.replaceChildren(header);
    const fragment=document.createDocumentFragment();
    for(const record of matches.slice(offset,offset+size)) {
      const row=make('tr');
      for(const key of active) {
        const cell=make('td');
        if(key==='title') {
          const details=make('details'), summary=make('summary',record.title);
          details.append(summary);
          for(const text of record.details) details.append(make('p',text));
          const actions=make('p');
          appendLink(actions,record.link,'Open '+record.type.toLowerCase(),true);
          if(record.resource){actions.append(document.createTextNode(' · '));appendLink(actions,record.resource,'Open original',false);}
          details.append(actions);cell.append(details);
        } else cell.textContent=record[key]||'—';
        row.append(cell);
      }
      fragment.append(row);
    }
    body.replaceChildren(fragment);
    el('[data-count]').textContent=matches.length ? 'Showing '+(offset+1).toLocaleString()+'–'+Math.min(offset+size,matches.length).toLocaleString()+' of '+matches.length.toLocaleString()+' records' : 'No matching records';
    el('[data-prev]').disabled=page<=1;
    el('[data-next]').disabled=page>=pages;
    el('[data-export]').disabled=matches.length===0;
  }
  function install(data) {
    const fresh=buildCatalog(project,data);
    if(!fresh.length)throw new Error('Empty catalog');
    records=fresh.map(r=>({...r,searchText:[r.type,r.subject,r.title,r.location,...r.details].join(' ').toLocaleLowerCase()}));
    const previous=choice.value;
    choice.replaceChildren(new Option('All types',''),...[...new Set(records.map(r=>r.type))].sort().map(t=>new Option(t,t)));
    if([...choice.options].some(o=>o.value===previous)) choice.value=previous;
    draw();
  }
  async function refresh() {
    if(refreshing) return;
    refreshing=true;
    try {
      const sources = {collection:'/erik-blog-embeds/bonsai/collection-data.json',archive:'/erik-blog-embeds/bonsai/growth/sessions.json',trimming:'/erik-blog-embeds/bonsai/guide-data.json',documents:'/erik-blog-embeds/bonsai/care/documents.json',master:'/erik-blog-embeds/bonsai/care/pages/master/index.json',plan:'/erik-blog-embeds/bonsai/care/pages/plan/index.json'};
      const pairs = await Promise.all(Object.entries(sources).map(async ([name,path])=>{
        const response = await fetch(path,{cache:'no-cache',signal:AbortSignal.timeout(20000)});
        if (!response.ok) throw new Error('Source unavailable');
        return [name, await response.json()];
      }));
      install(Object.fromEntries(pairs));
      live=true;
      status.textContent='Source checked '+new Date().toLocaleString()+'.';
    } catch {
      if(records.length && !live) status.textContent=box.dataset.snapshot;
      else if(live) status.textContent='Showing the last successful source check. Refresh is temporarily unavailable.';
      else status.textContent='The record index is temporarily unavailable. The workspace views above remain available.';
    } finally {refreshing=false;}
  }
  for(const control of [search,choice,pageSize]) control.addEventListener(control===search?'input':'change',()=>{page=1;draw();});
  el('[data-prev]').onclick=()=>{page--;draw();};el('[data-next]').onclick=()=>{page++;draw();};
  el('[data-refresh]').onclick=refresh;
  el('[data-export]').onclick=()=>{
    const keys=Object.keys(columns).filter(k=>!hidden.has(k));
    const escapeCell=value=>{let s=String(value??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const rows=[keys.map(k=>columns[k]).concat(['Details','Source','Original']),...matches.map(r=>keys.map(k=>r[k]).concat([r.details.join('\n'),r.link,r.resource]))];
    const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(escapeCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const address=URL.createObjectURL(blob);const download=make('a');download.href=address;download.download=project+'-records.csv';download.click();setTimeout(()=>URL.revokeObjectURL(address),1500);
  };
  (async()=>{
    try {
      const seed=el('[data-seed]').textContent.trim();
      const bytes=Uint8Array.from(atob(seed),c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      install(await new Response(stream).json());status.textContent=box.dataset.snapshot;
    } catch {}
    await refresh();
  })();
  const timer=setInterval(()=>{if(!root.isConnected)clearInterval(timer);else if(!document.hidden)refresh();},120000);
}

startCatalog(document.getElementById('bonsai-project'),'bonsai');

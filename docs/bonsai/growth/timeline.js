'use strict';
const el = id => document.getElementById(id);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const dateLabel = (value, short = false) => new Intl.DateTimeFormat('en-US', {
  month: short ? 'short' : 'long', day:'numeric', year:'numeric', timeZone:'UTC',
}).format(new Date(value+'T12:00:00Z'));
function start(data) {
  const params = () => new URLSearchParams(location.search);
  let focusSide = 'to';
  function go(changes, replace=false) {
    const url = new URL(location.href);
    for (const [key,value] of Object.entries(changes)) {
      if (value===null) url.searchParams.delete(key); else url.searchParams.set(key,value);
    }
    if(url.href!==location.href) history[replace?'replaceState':'pushState'](null,'',url);
    render();
  }
  const plantPicker = el('plant');
  plantPicker.replaceChildren(...data.plants.map(p => new Option(p.name,p.id)));
  plantPicker.addEventListener('change',()=>go({plant:plantPicker.value,from:null,to:null,left:null,right:null}));
  function frame(plant, dates, date, side, one) {
    const session = plant.sessions.find(s => s.date===date);
    const angleKey = side==='from'?'left':'right';
    const chosen = session.images.find(i=>i.id===params().get(angleKey)) || session.images[0];
    const box=make('article',null,'frame');
    const head=make('div',null,'frame-head');
    const title=make('div',null,'frame-title');
    title.append(make('h3',one?'Photo session':side==='from'?'First session':'Compare with'),make('small',session.images.length+' '+(session.images.length===1?'view':'views')));
    const label=make('label','Date','field');const select=make('select');
    select.setAttribute('aria-label',side==='from'?'First session date':'Comparison date');
    select.replaceChildren(...dates.map(d=>new Option(dateLabel(d,true),d)));select.value=date;
    select.onchange = () => {
      focusSide = side;
      go({[side]: select.value, [angleKey]: null});
      el('pair').querySelector('[data-side="' + side + '"] select')?.focus({preventScroll: true});
    };
    label.append(select);
    head.append(title,label);
    const photo=make('a',null,'photo');photo.href=chosen.src;photo.target='_blank';photo.rel='noreferrer';photo.setAttribute('aria-label','Open full image: '+chosen.filename);
    const img=make('img');img.src=chosen.src;img.alt=chosen.observation;photo.append(img);
    const body=make('div',null,'frame-body');const angles=make('div',null,'angles');angles.setAttribute('aria-label','Angles for '+date);
    if(session.images.length>1) {
      for(const [idx,i] of session.images.entries()){
        const btn=make('button');btn.type='button';btn.ariaPressed=String(i.id===chosen.id);btn.title=i.angle+' · '+i.filename;
        btn.setAttribute('aria-label','View '+(idx+1)+': '+i.angle+', '+i.filename);
        const thumb=make('img');thumb.src=i.thumb||i.src;thumb.alt='';thumb.loading='lazy';btn.append(thumb);
        btn.onclick=()=>{const pos=angles.scrollLeft;go({[side]:date,[angleKey]:i.id});const next=el('pair').querySelector('[data-side="'+side+'"] .angles');if(next){next.scrollLeft=pos;next.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});}};angles.append(btn);
      }
      body.append(angles);
    }
    body.append(make('small',chosen.filename+' · '+chosen.angle+(chosen.cropped?' · cropped view':''),'filename'),make('p',chosen.observation));
    if (chosen.cropped) body.append(make('p', 'This view is cropped. The observation describes the full source photograph.', 'caption'));
    if(session.summary && session.summary!==chosen.observation)body.append(make('p',session.summary,'summary'));
    box.dataset.side=side;box.append(head,photo,body);return box;
  }
  function render(){
    const q=params();const plant=data.plants.find(p=>p.id===q.get('plant'))||data.plants[0];if(!plant)return;
    plantPicker.value=plant.id;el('name').textContent=plant.name;
    const dates = [...new Set(plant.sessions.map(s => s.date).filter(Boolean))].sort();
    el('undated-link').hidden = !plant.sessions.some(s => !s.date);
    el('undated-archive').href = '/erik-blog-embeds/bonsai/growth/archive.html?' + new URLSearchParams({plant: plant.id, date: 'undated'});
    el('profile').href=data.collectionPath+'?'+new URLSearchParams({plant:plant.id});el('profile').hidden=plant.profile===false;
    el('home').href=data.collectionPath;el('collection').href=data.collectionPath;
    el('viewer').hidden=false;el('loading').hidden=true;
    el('limit').hidden = !dates.length;
    document.title=plant.name+' over time · Bonsai Care';
    if (!dates.length) {
      el('span').textContent = 'This subject has no verified capture dates.';
      el('strip').replaceChildren();
      el('pair').replaceChildren();
      return;
    }
    const from=dates.includes(q.get('from'))?q.get('from'):dates[0];
    const to=dates.includes(q.get('to'))?q.get('to'):dates[dates.length-1];const single=dates.length===1;
    el('span').textContent=dates.length+' dated '+(single?'session':'sessions')+' · '+dateLabel(dates[0],true)+(single?'':' to '+dateLabel(dates.at(-1),true));
    el('strip').replaceChildren(...dates.map(d=>{
      const b=make('button',dateLabel(d,true));b.type='button';b.ariaPressed=String(d===(focusSide==='from'?from:to));b.title='Show this date in the '+(focusSide==='from'?'first':'comparison')+' panel';
      b.onclick = () => {
        go({[single ? 'from' : focusSide]: d, [focusSide === 'from' ? 'left' : 'right']: null});
        el('strip').querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
      };
      return b;
    }));
    const panels=[frame(plant,dates,from,'from',single)];if(!single)panels.push(frame(plant,dates,to,'to',false));
    el('pair').classList.toggle('single',single);el('pair').replaceChildren(...panels);

  }
  window.addEventListener('popstate',render);render();
}
fetch('/erik-blog-embeds/bonsai/growth/sessions.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(start).catch(()=>{el('loading').textContent='The photo sessions could not be loaded. Refresh the page to try again.';});

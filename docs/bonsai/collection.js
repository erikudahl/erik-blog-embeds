"use strict";

const field = id => document.getElementById(id);
const make = (tag, text, style) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (style) element.className = style;
  return element;
};
const dateFormat = new Intl.DateTimeFormat("en-US", {month:"long",day:"numeric",year:"numeric",timeZone:"UTC"});
const dateText = value => dateFormat.format(new Date(value + "T12:00:00Z"));
const active = plant => plant.status === "active";
const newest = (a,b) => b.date.localeCompare(a.date);
let data;

function address(plantId, date, trimming = false) {
  const url = new URL(trimming ? "./" : "./collection.html", location.href);
  if (plantId) url.searchParams.set("plant",plantId);
  if (date) url.searchParams.set("date",date);
  return url.pathname + url.search;
}

function localPhoto(photo) {
  if (!photo?.src) return null;
  const url = new URL(photo.src, location.href);
  return url.origin === location.origin && /\.(webp|jpe?g|png)$/i.test(url.pathname) ? url.pathname : null;
}

function addPhoto(container, photo, name, zoom = false) {
  const src = localPhoto(photo);
  if (!src) return false;
  const img = make("img");
  img.src = src;
  img.alt = photo.alt || name;
  img.loading = "lazy";
  img.decoding = "async";
  if (zoom) {
    const link = make("a");
    link.href = src;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label","Open full photo of " + name);
    link.append(img);
    container.append(link);
  } else {
    container.append(img);
  }
  return true;
}

function time(value) {
  const item = make("time", dateText(value));
  item.dateTime = value;
  return item;
}

function link(text,href,style) {
  const element = make("a",text,style);
  element.href = href;
  return element;
}

function heading(text,trailing) {
  const wrap = make("div",null,"section-head");
  wrap.append(make("h2",text));
  if (trailing) wrap.append(trailing);
  return wrap;
}

function tiles(plants) {
  const grid = make("div",null,"plant-grid");
  for (const plant of plants) {
    const tile = link("",address(plant.id),"plant-tile");
    const photo = (plant.reviews || []).slice().sort(newest).find(review=>localPhoto(review.photo))?.photo;
    const picture = make("div",null,"tile-photo");
    if (addPhoto(picture,photo,plant.name)) tile.append(picture);
    const text = make("div",null,"tile-body");
    text.append(make("h3",plant.name),make("p",plant.species));
    tile.append(text);
    grid.append(tile);
  }
  return grid;
}

function activity(items, title) {
  if (!items.length) return null;
  const wrapper = make("section",null,"history-list");
  wrapper.append(heading(title));
  const byDate = new Map();
  for (const item of items.slice().sort(newest)) {
    if (!byDate.has(item.date)) byDate.set(item.date, new Map());
    const key = JSON.stringify([item.kind,item.detail]);
    const group = byDate.get(item.date);
    if (!group.has(key)) group.set(key, {detail:item.detail,kind:item.kind,plants:new Set()});
    if (item.plantName) group.get(key).plants.add(item.plantName);
  }
  for (const [date, entries] of byDate) {
    const group = make("details",null,"care-batch");
    const summary = make("summary");
    summary.append(time(date));
    group.append(summary);
    const list = make("ul",null,"care-entries");
    for (const entry of entries.values()) {
      const line = make("li");
      const names = Array.from(entry.plants).join(", ");
      const kind = entry.kind ? entry.kind[0].toUpperCase() + entry.kind.slice(1) : "Care";
      line.append(make("strong",names ? kind + " · " + names : kind));
      if (entry.detail) line.append(document.createElement("br"),document.createTextNode(entry.detail));
      list.append(line);
    }
    group.append(list);
    wrapper.append(group);
  }
  return wrapper;
}

function overview(view) {
  const current = data.plants.filter(active);
  const archived = data.plants.filter(plant=>!active(plant));
  const size = make("span",current.length + " plants","review-count");
  view.append(heading("Active collection",size),tiles(current));
  if (archived.length) {
    const section = make("section",null,"archive");
    section.append(heading("Collection archive"),tiles(archived));
    view.append(section);
  }
  const entries = data.plants.flatMap(plant=>(plant.care || []).map(item=>({...item,plantName:plant.name})));
  const history = activity(entries,"Collection care history");
  if (history) view.append(history);
}

function profile(view, plant, requestedDate) {
  const reviews = (plant.reviews || []).slice().sort(newest);
  const selected = requestedDate ? reviews.find(review=>review.date===requestedDate) : reviews[0];
  const info = make("section",null,"profile");
  const intro = make("header");
  intro.append(make("h2",plant.name),link("View all plants",address(),"back"));
  const meta = make("div",null,"profile-meta");
  for (const value of [plant.species,plant.stage,!active(plant) && plant.status]) {
    if (value) meta.append(make("span",value));
  }
  info.append(intro,meta);
  if (plant.summary && plant.summary !== selected?.summary) {
    info.append(make("p",plant.summary));
  }
  if (plant.lineage) {
    const row = make("dl",null,"lineage");
    row.append(make("dt","Origin and lineage"),make("dd",plant.lineage));
    info.append(row);
  }
  if (plant.history_dates?.length) {
    const timeline = new URL("/erik-blog-embeds/bonsai/growth/", location.origin);
    timeline.searchParams.set("plant",plant.id);
    if (requestedDate && plant.history_dates.includes(requestedDate)) timeline.searchParams.set("to",requestedDate);
    info.append(link("Compare dated photos",timeline.pathname+timeline.search,"guide-link"));
    const archive = new URL("/erik-blog-embeds/bonsai/growth/archive.html",location.origin);
    archive.searchParams.set("plant",plant.id);
    info.append(link("Browse all photos of "+plant.name,archive.pathname+archive.search,"guide-link"));
  }
  view.append(info);
  const dates = field("date-picker");
  dates.replaceChildren();
  for (const review of reviews) dates.add(new Option(dateText(review.date),review.date));
  if (requestedDate && !selected) dates.add(new Option(dateText(requestedDate) + " · no review",requestedDate));
  dates.value = requestedDate || selected?.date || "";
  field("date-label").hidden = !dates.options.length;
  if (selected) {
    view.append(heading("Photo review",time(selected.date)));
    const panel = make("section",null,"review-panel");
    const picture = make("figure",null,"review-photo");
    if (addPhoto(picture,selected.photo,plant.name,true)) panel.append(picture);
    else panel.classList.add("text-only");
    const body = make("div",null,"review-body");
    body.append(make("h3","Observations"),make("p",selected.summary));
    if (selected.actions?.length) {
      body.append(make("h3","Care priorities"));
      const list = make("ul");
      for (const action of selected.actions) list.append(make("li",action));
      body.append(list);
    }
    if ((plant.guide_dates || []).includes(selected.date)) body.append(link("Open the annotated trimming guide",address(plant.id,selected.date,true),"guide-link"));
    panel.append(body);
    view.append(panel);
  } else if (requestedDate) {
    const notice = make("p","No published photo review for this plant on " + dateText(requestedDate) + ". ","collection-notice");
    if (reviews.length) notice.append(link("Open the latest review",address(plant.id,reviews[0].date)));
    view.append(notice);
  }
  const history = activity(plant.care || [],"Recorded care");
  if (history) view.append(history);
}

function render() {
  const query = new URLSearchParams(location.search);
  const requestedId = query.get("plant");
  const plant = data.plants.find(item=>item.id===requestedId);
  const date = query.get("date");
  const usableDate = /^\d{4}-\d{2}-\d{2}$/.test(date || "") && !Number.isNaN(Date.parse(date));
  const view = field("collection-view");
  field("date-label").hidden = true;
  field("plant-picker").value = plant?.id || "";
  view.replaceChildren();
  if (plant) profile(view,plant,usableDate ? date : null);
  else {
    if (requestedId) view.append(make("p","Choose a plant from the public collection below.","collection-notice"));
    overview(view);
  }
  document.title = (plant ? plant.name + " · " : "") + "Plant collection · Bonsai Care";
}

function winterCare(winter) {
  if (!winter?.sections?.length) return;
  field("winter-date").textContent = dateText(winter.date);
  field("winter-date").dateTime = winter.date;
  for (const section of winter.sections) {
    const item = make("details");
    item.append(make("summary",section.title),make("p",section.body));
    field("winter-sections").append(item);
  }
  if (winter.sources?.length) {
    const item = make("details");
    item.append(make("summary","Horticultural sources"));
    const list = make("ul");
    for (const source of winter.sources) {
      const url = new URL(source.url);
      if (url.protocol !== "https:") continue;
      const row = make("li");
      const reference = link(source.title,url.href);
      reference.target = "_blank";
      reference.rel = "noopener noreferrer";
      row.append(reference);
      list.append(row);
    }
    item.append(list);
    field("winter-sections").append(item);
  }
  field("winter").hidden = false;

}

async function loadCollection() {
  const response = await fetch("./collection-data.json");
  if (!response.ok) throw new Error("Could not load collection");
  data = await response.json();
  const pick = field("plant-picker");
  pick.add(new Option("All plants",""));
  for (const [name,plants] of [["Active",data.plants.filter(active)],["Collection archive",data.plants.filter(plant=>!active(plant))]]) {
    if (!plants.length) continue;
    const group = make("optgroup");
    group.label = name;
    for (const plant of plants) group.append(new Option(plant.name,plant.id));
    pick.append(group);
  }
  pick.addEventListener("change",()=>{
    history.pushState(null,"",address(pick.value));
    render();
  });
  field("date-picker").addEventListener("change",()=>{
    history.pushState(null,"",address(pick.value,field("date-picker").value));
    render();
  });
  addEventListener("popstate",render);
  winterCare(data.winter);
  render();
  field("collection").hidden = false;
  field("load-status").hidden = true;
}
loadCollection().catch(()=>{
  const status = field("load-status");
  status.replaceChildren(document.createTextNode("The collection could not be loaded. "),link("Try again",location.href));
});

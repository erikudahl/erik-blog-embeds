"use strict";

const byId = id => document.getElementById(id);
const formatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
});
const displayDate = date => formatter.format(new Date(date + "T12:00:00Z"));
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const day = Date.parse(value);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value;
}
function span(className, text) {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = text;
  return node;
}
function updateOptions(select, options, value) {
  select.replaceChildren(...options.map(item => new Option(item.name, item.id)));
  select.value = value;
}
function setup({ plants, guides }, collection) {
  if (!Array.isArray(plants) || !Array.isArray(guides) || !plants.length || !guides.length) {
    throw new Error("Guide data unavailable");
  }
  const editionDates = [...new Set(guides.map(guide => guide.review_date))].sort().reverse();
  const plantSelect = byId("plant");
  const dateSelect = byId("edition");
  const toggle = byId("show-pins");
  let currentGuide;
  let currentPlant;
  let currentDate;
  let fallbackDate;
  let copyRequest = 0;

  function linkFor(plantId, date) {
    const url = new URL("/", location.origin);
    url.searchParams.set("plant", plantId);
    url.searchParams.set("date", date);
    return url;
  }
  function go(plantId, date) {
    const url = linkFor(plantId, date);
    if (url.search !== location.search) history.pushState(null, "", "/erik-blog-embeds/bonsai/trimming.html" + url.search);
    render();
  }
  function chooseMarker(index) {
    for (const list of [byId("pins").children, byId("note-list").querySelectorAll("button")]) {
      Array.from(list).forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    }
    byId("active-detail").textContent = currentGuide.marks[index]?.detail ?? "";
  }

  function drawMarks(marks) {
    const pinList = byId("pins");
    const notes = byId("note-list");
    pinList.replaceChildren();
    notes.replaceChildren();
    marks.forEach((mark, index) => {
      const n = String(index + 1);
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "pin";
      pin.dataset.action = mark.action;
      pin.style.left = mark.x + "%";
      pin.style.top = mark.y + "%";
      pin.dataset.left = String(mark.x > 84);
      pin.dataset.below = String(mark.y < 10);
      pin.setAttribute("aria-label", "Photo marker " + n + ": " + mark.label);
      pin.setAttribute("aria-controls", "note-list");
      const point = span("target", "");
      const pinNumber = span("pin-number", n);
      point.setAttribute("aria-hidden", "true");
      pinNumber.setAttribute("aria-hidden", "true");
      pin.append(point, pinNumber);
      pin.addEventListener("click", () => chooseMarker(index));
      pinList.append(pin);

      const li = document.createElement("li");
      const note = document.createElement("button");
      note.type = "button";
      note.className = "note";
      note.dataset.action = mark.action;
      const number = span("note-number", n);
      number.setAttribute("aria-hidden", "true");
      const body = document.createElement("span");
      const title = document.createElement("strong");
      title.append(span("sr-only", "Marker " + n + ". "), mark.label);
      body.append(title, span("note-detail", mark.detail));
      note.append(number, body);
      note.addEventListener("click", () => {
        toggle.checked = true;
        pinList.hidden = false;
        chooseMarker(index);
      });
      li.append(note);
      notes.append(li);
    });
    pinList.hidden = !toggle.checked;
    chooseMarker(0);
  }

  function drawPhoto(guide) {
    const holder = byId("photo");
    const image = document.createElement("img");
    image.id = "image";
    image.alt = guide.alt;
    holder.style.width = "";
    holder.hidden = false;
    byId("no-photo").hidden = true;
    toggle.parentElement.hidden = false;
    // A new element prevents an old request from changing the next guide's geometry.
    byId("image").replaceWith(image);
    image.addEventListener("load", () => {
      if (!image.isConnected) return;
      const ratio = image.naturalWidth / image.naturalHeight;
      holder.style.width = "min(100%, " + ratio * 65 + "svh, " + ratio * 740 + "px)";
    });
    image.addEventListener("error", () => {
      if (!image.isConnected) return;
      holder.hidden = true;
      byId("no-photo").hidden = false;
      toggle.parentElement.hidden = true;
    });
    image.src = "/erik-blog-embeds/bonsai/photos/" + encodeURIComponent(guide.review_date) + "/" +
      encodeURIComponent(guide.filename.replace(/\.[^.]+$/, "")) + ".webp";
  }

  function render() {
    const query = new URLSearchParams(location.search);
    currentPlant = plants.find(plant => plant.id === query.get("plant")) ??
      plants.find(plant => plant.id === "axis") ?? plants[0];
    const plantGuides = guides.filter(guide => guide.plant_id === currentPlant.id)
      .sort((a, b) => b.review_date.localeCompare(a.review_date));
    currentDate = validDate(query.get("date")) ? query.get("date") :
      (plantGuides[0]?.review_date ?? editionDates[0]);
    currentGuide = plantGuides.find(guide => guide.review_date === currentDate);
    updateOptions(plantSelect, plants, currentPlant.id);
    const dates = Array.from(new Set([currentDate, ...editionDates])).sort().reverse();
    updateOptions(dateSelect, dates.map(date => ({ id: date, name: displayDate(date) })), currentDate);
    copyRequest++;
    byId("share-status").textContent = "";
    byId("manual-share").hidden = true;
    const batch = guides.filter(guide => guide.review_date === currentDate);
    const recordedPlants = new Set(batch.map(guide => guide.plant_id));
    const activePlants = collection?.plants?.filter(plant => plant.status === "active") || [];
    const complete = activePlants.length > 0 && currentDate === collection.as_of &&
      currentDate === editionDates[0] && recordedPlants.size === activePlants.length &&
      activePlants.every(plant => recordedPlants.has(plant.id));
    const noCuts = complete && batch.every(guide => guide.marks.every(mark => mark.action !== "cut"));
    const verdict = byId("verdict");
    verdict.hidden = !noCuts;
    verdict.textContent = noCuts ? "The " + displayDate(currentDate) + " review recommends no pruning for " +
      (activePlants.length === 1 ? "the active plant." : "any of the " + activePlants.length + " active plants.") : "";
    byId("spread").hidden = !currentGuide;
    byId("missing").hidden = Boolean(currentGuide);
    document.title = currentPlant.name + " · " + displayDate(currentDate) + " · Plant trimming guide";

    if (!currentGuide) {
      const fallback = plantGuides.find(guide => guide.review_date < currentDate) ?? plantGuides[0];
      fallbackDate = fallback?.review_date;
      byId("missing").querySelector("h2").textContent = currentPlant.name;
      byId("missing").querySelector("p").textContent = "There is no photo guide for this plant on " + displayDate(currentDate) + ".";
      byId("other-date").hidden = !fallbackDate;
      byId("other-date").textContent = fallbackDate ? "Open the " + displayDate(fallbackDate) + " guide" : "";
      return;
    }
    const guide = currentGuide;
    drawPhoto(guide);
    byId("plant-heading").textContent = currentPlant.name;
    byId("kind").textContent = guide.marks.some(mark => mark.action === "cut") ? "Pruning guidance" : "No pruning recommended";
    byId("review-date").dateTime = currentDate;
    byId("review-date").textContent = displayDate(currentDate);
    byId("decision").textContent = guide.decision;
    byId("photo-name").textContent = guide.filename;
    byId("later").hidden = !guide.later;
    byId("later").querySelector("p").textContent = guide.later ?? "";
    const source = byId("source");
    source.removeAttribute("href");
    source.hidden = !guide.source_url;
    if (guide.source_url) source.href = guide.source_url;
    drawMarks(guide.marks);
  }

  plantSelect.addEventListener("change", () => go(plantSelect.value, currentDate));
  dateSelect.addEventListener("change", () => go(currentPlant.id, dateSelect.value));
  toggle.addEventListener("change", () => { byId("pins").hidden = !toggle.checked; });
  byId("other-date").addEventListener("click", () => { if (fallbackDate) go(currentPlant.id, fallbackDate); });
  byId("share").addEventListener("click", async () => {
    const ticket = ++copyRequest;
    const url = linkFor(currentPlant.id, currentDate).href;
    try {
      await navigator.clipboard.writeText(url);
      if (ticket === copyRequest) byId("share-status").textContent = "Link copied.";
    } catch {
      if (ticket !== copyRequest) return;
      const label = byId("manual-share");
      label.hidden = false;
      const input = label.querySelector("input");
      input.value = url;
      input.focus();
      input.select();
    }
  });
  window.addEventListener("popstate", render);
  render();
  byId("guide").hidden = false;
  byId("load-status").hidden = true;
}

const entry = new URLSearchParams(location.search);
if (!entry.has("plant") && entry.get("view") !== "trimming") {
  location.replace("/erik-blog-embeds/bonsai/collection.html");
} else {
  const json = url => fetch(url).then(response => {
    if (!response.ok) throw new Error("Guide data unavailable");
    return response.json();
  });
  Promise.all([json("./guide-data.json"), json("./collection-data.json").catch(() => null)])
  .then(([guides, collection]) => setup(guides, collection))
  .catch(() => { byId("load-status").textContent = "The photo guides could not be loaded. Reload this page to try again."; });
}

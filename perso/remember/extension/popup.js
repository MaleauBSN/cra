const $ = s => document.querySelector(s), area = $("textarea"), tag = $("#tag"), due = $("#due"), state = $(".etat");
let keys, tab, saved = {}, scope, listing = 0;

const choose = value => { scope = value; $(`input[value=${value}]`).checked = true; };
const written = () => ({text: area.value, tag: tag.value, due: due.value});
const hint = () => { state.textContent = notes.exists(written()) ? "Enregistrée sur ce Mac." : "Enregistrée pendant que tu écris, sur ce Mac."; };
function fill() {
  const note = saved[keys[scope]];
  area.value = note?.text ?? ""; tag.value = note?.tag ?? ""; due.value = note?.due ?? "";
  hint();
}

// Chaque changement est enregistré : la fenêtre se ferme dès qu'on clique ailleurs.
async function save() {
  const key = keys[scope], note = written();
  try {
    if (notes.exists(note)) {
      saved[key] = {...note, title: scope === "site" ? keys.host : tab.title || keys.host, url: scope === "site" ? new URL(tab.url).origin : tab.url, at: Date.now()};
      await chrome.storage.local.set({[key]: saved[key]});
    } else { delete saved[key]; await chrome.storage.local.remove(key); }
    hint();
  } catch { state.textContent = "La note n’a pas pu être enregistrée. Copie ton texte avant de fermer."; }
  list();
}

async function move(to) {
  const from = keys[scope], here = notes.exists(written());
  choose(to);
  // L'autre place a déjà sa note : on la montre. Sinon celle-ci y va.
  if (saved[keys[to]] || !here) return fill();
  await save();
  delete saved[from]; await chrome.storage.local.remove(from); list();
}

const make = (name, props, ...children) => { const e = Object.assign(document.createElement(name), props); e.append(...children); return e; };
// Une action de la liste sur une note : la fenêtre du haut suit si c'est la même.
async function change(note, value) {
  const {key, ...rest} = note;
  if (value) { await chrome.storage.local.set({[key]: {...rest, ...value}}); if (key in saved) saved[key] = {...rest, ...value}; }
  else { await chrome.storage.local.remove(key); delete saved[key]; }
  if (keys && key === keys[scope]) fill();
  list();
}

async function list() {
  const mine = ++listing, stored = await chrome.storage.local.get(null);
  if (mine !== listing) return;
  const all = notes.list(stored), late = all.filter(note => notes.isDue(note)).length, used = notes.tags.filter(t => all.some(n => n.tag === t));
  const filter = $(".filtre"), wanted = used.includes(filter.value) ? filter.value : "";
  $("details").hidden = !all.length;
  $("summary").textContent = `Toutes mes notes (${all.length}${late ? `, ${late} à revoir` : ""})`;
  filter.hidden = !used.length;
  filter.replaceChildren(new Option("Toutes les étiquettes", ""), ...used.map(t => new Option(t, t)));
  filter.value = wanted; filter.onchange = list;
  $("ul").replaceChildren(...notes.list(stored, wanted).map(note => {
    const line = [note.due && notes.when(note.due), note.tag].filter(Boolean).join(", ");
    const remove = make("button", {type: "button", textContent: "Supprimer", onblur: () => { remove.textContent = "Supprimer"; },
      onclick: () => remove.textContent === "Supprimer" ? void (remove.textContent = "Confirmer") : change(note, null)});
    return make("li", {}, make("a", {href: note.url, textContent: note.title, title: note.url, onclick: e => { e.preventDefault(); chrome.tabs.create({url: note.url}); close(); }}),
      make("div", {className: "actions"}, ...(notes.isDue(note) && (note.text?.trim() || note.tag) ? [make("button", {type: "button", textContent: "Fait", title: "Garder la note, enlever le rappel", onclick: () => change(note, {due: ""})})] : []), remove),
      ...(line ? [make("span", {className: notes.isDue(note) ? "quand echu" : "quand", textContent: line})] : []),
      ...(note.text?.trim() ? [make("span", {className: "extrait", textContent: note.text})] : []));
  }));
  $(".copier").onclick = async () => {
    await navigator.clipboard.writeText(all.map(n => [n.title, n.url, n.tag, n.due && "Rappel : " + n.due, n.text].filter(Boolean).join("\n")).join("\n\n"));
    $(".copier").textContent = "Notes copiées";
  };
  return late;
}

// Une demande vaut dix minutes ; sans réponse, elle est oubliée.
async function requests() {
  const {acces = {}} = await chrome.storage.local.get("acces"), waiting = Object.keys(acces).find(id => acces[id] !== true && Date.now() - acces[id] < 6e5);
  $(".demande").hidden = !waiting;
  for (const button of document.querySelectorAll("[data-accord]")) button.onclick = async () => {
    const {[waiting]: _, ...others} = acces;
    await chrome.storage.local.set({acces: button.dataset.accord === "oui" ? {...others, [waiting]: true} : others});
    requests();
  };
}

(async () => {
  requests();
  tag.append(...notes.tags.map(t => new Option(t, t)));
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  keys = notes.keys(tab?.url ?? "");
  if (await list()) $("details").open = true;
  if (!keys) return void ($(".ailleurs").hidden = false);
  saved = await chrome.storage.local.get([keys.page, keys.site]);
  $("h1").textContent = keys.host; $(".note").hidden = false;
  choose(notes.scope(keys, saved)); fill(); area.focus(); area.setSelectionRange(area.value.length, area.value.length);
  area.oninput = tag.onchange = due.onchange = save;
  for (const button of document.querySelectorAll("[data-plus]")) button.onclick = () => { due.value = notes.day(new Date(), +button.dataset.plus); save(); };
  for (const input of document.querySelectorAll("input[name=scope]")) input.onchange = () => move(input.value);
})();

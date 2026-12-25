const $ = s => document.querySelector(s), area = $("textarea"), state = $(".etat");
let keys, tab, saved = {}, scope;

const choose = value => { scope = value; $(`input[value=${value}]`).checked = true; };
function fill() {
  area.value = saved[keys[scope]]?.text ?? "";
  state.textContent = area.value ? "Enregistrée sur ce Mac. Vide la note pour la supprimer." : "Enregistrée pendant que tu écris, sur ce Mac.";
}

// Chaque frappe est enregistrée : la fenêtre se ferme dès qu'on clique ailleurs.
async function save() {
  const key = keys[scope], text = area.value;
  try {
    if (text.trim()) {
      saved[key] = {text, title: scope === "site" ? keys.host : tab.title || keys.host, url: scope === "site" ? new URL(tab.url).origin : tab.url, at: Date.now()};
      await chrome.storage.local.set({[key]: saved[key]});
    } else { delete saved[key]; await chrome.storage.local.remove(key); }
    state.textContent = text.trim() ? "Enregistrée sur ce Mac. Vide la note pour la supprimer." : "Aucune note ici.";
  } catch { state.textContent = "La note n’a pas pu être enregistrée. Copie ton texte avant de fermer."; }
  list();
}

async function move(to) {
  const from = keys[scope], text = area.value;
  choose(to);
  // L'autre place a déjà sa note : on la montre. Sinon celle-ci y va.
  if (saved[keys[to]] || !text.trim()) return fill();
  await save();
  delete saved[from]; await chrome.storage.local.remove(from); list();
}

async function list() {
  const all = notes.list(await chrome.storage.local.get(null));
  $("details").hidden = !all.length;
  $("summary").textContent = `Toutes mes notes (${all.length})`;
  $("ul").replaceChildren(...all.map(note => {
    const row = document.createElement("li"), link = document.createElement("a"), text = document.createElement("span"), remove = document.createElement("button");
    Object.assign(link, {href: note.url, textContent: note.title, title: note.url, onclick: e => { e.preventDefault(); chrome.tabs.create({url: note.url}); close(); }});
    text.textContent = note.text;
    Object.assign(remove, {type: "button", textContent: "Supprimer", onclick: async () => {
      if (remove.textContent === "Supprimer") return void (remove.textContent = "Confirmer");
      await chrome.storage.local.remove(note.key); delete saved[note.key];
      if (keys && note.key === keys[scope]) fill();
      list();
    }, onblur: () => { remove.textContent = "Supprimer"; }});
    row.append(link, remove, text);
    return row;
  }));
  $(".copier").onclick = async () => {
    await navigator.clipboard.writeText(all.map(n => `${n.title}\n${n.url}\n${n.text}`).join("\n\n"));
    $(".copier").textContent = "Notes copiées";
  };
}

(async () => {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  keys = notes.keys(tab?.url ?? "");
  list();
  if (!keys) return void ($(".ailleurs").hidden = false);
  saved = await chrome.storage.local.get([keys.page, keys.site]);
  $("h1").textContent = keys.host; $(".note").hidden = false;
  choose(notes.scope(keys, saved)); fill(); area.focus(); area.setSelectionRange(area.value.length, area.value.length);
  area.oninput = save;
  for (const input of document.querySelectorAll("input")) input.onchange = () => move(input.value);
})();

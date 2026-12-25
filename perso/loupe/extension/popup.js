// La fenêtre : un champ, et ce que le texte peut être. Rien n'est gardé.
const $ = s => document.querySelector(s), field = $("#texte"), status = $(".etat"), rest = status.textContent;
function element(tag, props = {}, ...children) { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; }

let quiet;
async function copy(name, value) {
  try { await navigator.clipboard.writeText(value); status.textContent = `Copié : ${name}`; } catch { status.textContent = "La copie a été refusée."; }
  clearTimeout(quiet); quiet = setTimeout(() => status.textContent = rest, 2500);
}
// Les valeurs viennent d'un texte inconnu : toujours du texte, jamais du HTML.
const values = rows => element("dl", {}, ...rows.flatMap(([name, value]) => [element("dt", {textContent: name, title: name}),
  element("dd", {}, element("button", {type: "button", textContent: value === "" ? "(vide)" : value, title: "Copier", onclick: () => copy(name, value)}))]));

let turn = 0;
async function show() {
  const mine = ++turn, raw = field.value;
  $(".exemples").hidden = raw !== "";
  if (!raw.trim()) return $("main").replaceChildren();
  const found = outils.recognise(raw), hashes = await outils.hashes(raw);
  if (mine !== turn) return;
  const {title, rows} = outils.encode(raw);
  $("main").replaceChildren(...found.map(f => element("section", {}, element("h2", {textContent: f.title}), ...(f.note ? [element("p", {textContent: f.note})] : []), values(f.rows))),
    element("details", {open: !found.length}, element("summary", {textContent: title}), values(rows)),
    element("details", {}, element("summary", {textContent: "Empreintes"}), values(hashes)));
  $("main").scrollTop = 0;
}
field.oninput = show;
for (const example of document.querySelectorAll(".exemples button")) example.onclick = () => { field.value = example.textContent; field.focus(); show(); };

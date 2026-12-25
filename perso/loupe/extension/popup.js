// La fenêtre : un champ, et ce que le texte peut être. Rien n'est gardé.
const $ = s => document.querySelector(s), field = $("#texte"), status = $(".etat"), rest = {outils: status.textContent, site: "Lu sur la page, au moment où tu cliques. Rien n’est gardé.", lien: "Le lien n’est ni ouvert ni envoyé."};
function element(tag, props = {}, ...children) { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; }

let quiet, part = "outils";
async function copy(name, value) {
  try { await navigator.clipboard.writeText(value); status.textContent = `Copié : ${name}`; } catch { status.textContent = "La copie a été refusée."; }
  clearTimeout(quiet); quiet = setTimeout(() => status.textContent = rest[part], 2500);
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

const states = {ok: "Bien", faible: "Faible", absent: "Absent"};
const lines = rows => element("ul", {}, ...rows.map(({name, state, text}) => element("li", {}, element("div", {}, element("strong", {textContent: name}), ...(state ? [element("span", {className: state, textContent: states[state]})] : [])), ...(text ? [element("p", {textContent: text})] : []))));
const block = (title, note, rows) => element("section", {}, element("h2", {textContent: title}), ...(note ? [element("p", {textContent: note})] : []), ...(rows?.length ? [lines(rows)] : []));

async function showSite() {
  const box = $("#site"), say = text => box.replaceChildren(element("p", {textContent: text}));
  say("Lecture de la page…");
  let page;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!/^https?:/.test(tab?.url ?? "")) return say("Ouvre un site web, puis reviens ici. Les pages de Cra ne peuvent pas être lues.");
    [{result: page}] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: site.collect});
    if (!page) throw new Error("rien lu");
  } catch { return say("Cra ne laisse pas lire cette page."); }
  const link = site.connection(page), headers = site.headers(page), cookies = site.cookies(page.cookies, page.url.startsWith("https:")), others = site.others(page.addresses, page.url), error = page.answer?.status >= 400;
  box.replaceChildren(element("h1", {textContent: new URL(page.url).host}), element("p", {className: link.state, textContent: link.text}),
    block("Protections annoncées", !headers ? "Le site n’a pas répondu à la vérification." : error ? `Le site a répondu par une erreur (${page.answer.status}) : ces réglages peuvent être différents sur la vraie page.` : "Une protection absente n’est pas une faille : c’est une sécurité en moins.", headers),
    block(`Cookies lisibles par la page (${cookies.length})`, cookies.length ? "Tout script de la page peut les lire. Les cookies protégés par HttpOnly n’apparaissent pas ici." : "Aucun. Les cookies protégés par HttpOnly, s’il y en a, n’apparaissent pas ici.", cookies.map(c => c.state === "ok" ? {...c, state: ""} : c)),
    block(`Autres domaines contactés (${others.length})`, others.length ? "Ils reçoivent au moins ton adresse IP. Certains peuvent appartenir au même propriétaire." : "Aucun depuis l’ouverture de la page.", others.map(o => o.state === "ok" ? {...o, state: ""} : o)));
  box.scrollTop = 0;
}
const verdicts = {alerte: "Méfie-toi de ce lien.", attention: "À vérifier avant d’ouvrir.", info: "Aucun signe d’imitation trouvé. Ça ne prouve pas que le site est sûr."};
function showLink() {
  const box = $(".resultat"), found = lien.analyse($("#adresse").value);
  if (!found) return box.replaceChildren();
  const hints = element("ul", {}, ...found.hints.map(h => element("li", {className: h.level, textContent: h.text})));
  if (found.error) return box.replaceChildren(element("p", {className: "verdict attention", textContent: found.error}), hints);
  box.replaceChildren(element("p", {className: "adresse"}, found.before, element("strong", {textContent: found.domain}), found.after),
    element("p", {className: "verdict " + found.level, textContent: verdicts[found.level]}), hints,
    ...found.inside.map(address => element("section", {}, element("h2", {textContent: "Autre adresse à l’intérieur"}), element("p", {textContent: "Ce lien peut te renvoyer vers elle."}),
      element("dl", {}, element("dt", {textContent: "Adresse"}), element("dd", {}, element("button", {type: "button", textContent: address, title: "Examiner cette adresse", onclick: () => { $("#adresse").value = address; showLink(); }}))))),
    ...(found.clean ? [element("section", {}, element("h2", {textContent: "Sans le suivi publicitaire"}), values([["Adresse", found.clean]]))] : []),
    element("details", {}, element("summary", {textContent: "Suivre les redirections"}), element("p", {textContent: "Loupe ne contacte pas le site. Cette commande le fait depuis le Terminal, sans tes cookies : le site verra ton adresse IP. Clique pour la copier."}), values([["Commande", found.command]])));
  box.scrollTop = 0;
}
$("#adresse").oninput = showLink;

function openPart(name) {
  part = name;
  for (const b of document.querySelectorAll("nav button")) b.dataset.partie === part ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
  for (const id of ["outils", "site", "lien"]) $("#" + id).hidden = id !== part;
  status.textContent = rest[part];
  if (part === "site") showSite(); else $(part === "lien" ? "#adresse" : "#texte").focus();
}
for (const button of document.querySelectorAll("nav button")) button.onclick = () => openPart(button.dataset.partie);

// Un lien choisi au clic droit attend ici ; il ne sert qu'une fois.
(async () => {
  const {lien: waiting} = await chrome.storage.session.get("lien");
  if (!waiting) return;
  await chrome.storage.session.remove("lien");
  $("#adresse").value = waiting; openPart("lien"); showLink();
})();

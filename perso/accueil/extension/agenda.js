// Les agendas de la page. Chaque adresse secrète reste dans le stockage de l'extension, sur ce Mac ; elle n'est envoyée qu'à Google.
const agendaBox = document.querySelector(".agenda"), shown = 4, ahead = 14;
const midnight = (date, plus = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + plus);

// Les événements des prochains jours, à l'heure du Mac : [{start, end, whole, title, place}]
function eventsOf(body, now) {
  const agenda = calendrier.parseAgenda(body), from = +midnight(now, -1), to = +midnight(now, ahead + 2);
  // Une journée entière reste sur sa date, quel que soit le fuseau du Mac.
  const dateOnly = utc => { const d = new Date(utc + calendrier.offsetAt(agenda.zones[agenda.home], utc)); return +new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  return calendrier.occurrences(agenda, from, to).map(({start, end, whole, title, place}) =>
    ({start: whole ? dateOnly(start) : start, end: whole ? dateOnly(end) : end, whole, title: title.replace(/^\d[A-Z]{3}\d{3}(?:-\d+)?\s*[-–:]\s*/, ""), place: place.split(",")[0].trim()}));
}

// Le jour à montrer : aujourd'hui s'il reste quelque chose, sinon le prochain jour occupé.
function dayToShow(events, now) {
  for (let n = 0; n <= ahead; n++) {
    const from = +midnight(now, n), to = +midnight(now, n + 1);
    const rows = events.filter(e => e.start < to && (e.end > from || e.start >= from) && (e.end > now || e.start >= now))
      .sort((a, b) => b.whole - a.whole || a.start - b.start);
    if (rows.length) return {n, date: new Date(from), rows};
  }
  return null;
}

function element(tag, props = {}, ...children) { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; }
const hourOf = ms => { const d = new Date(ms); return d.getHours() + " h" + (d.getMinutes() ? " " + String(d.getMinutes()).padStart(2, "0") : ""); };

function showDay(events, now, note) {
  const found = dayToShow(events, now);
  if (!found) return agendaBox.replaceChildren(element("h2", {textContent: "Agenda"}), element("p", {textContent: note ?? "Rien de prévu ces deux prochaines semaines."}));
  const {n, date, rows} = found, dayURL = "https://calendar.google.com/calendar/u/0/r/day/" + [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("/");
  const name = n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : date.toLocaleDateString("fr-CA", {weekday: "long", day: "numeric", month: "long"});
  const visible = rows.length > shown ? rows.slice(0, shown - 1) : rows;
  const list = element("ul", {}, ...visible.map(e => element("li", {}, element("a", {href: dayURL, title: e.title},
    element("span", {className: "heure", textContent: e.whole ? "Journée" : e.start <= now ? "En cours" : e.start < +date ? "Suite" : hourOf(e.start)}),
    element("span", {className: "titre", textContent: e.title}), element("span", {className: "lieu", textContent: e.place})))));
  if (rows.length > visible.length) list.append(element("li", {}, element("a", {href: dayURL}, element("span"), element("span", {className: "titre", textContent: `Et ${rows.length - visible.length} autres`}))));
  agendaBox.replaceChildren(element("h2", {textContent: name}), list, ...(note ? [element("p", {textContent: note})] : []));
}

const problems = {
  address: "Colle l’adresse secrète au format iCal : elle commence par https://calendar.google.com et finit par basic.ics.",
  public: "C’est l’adresse publique. Prends l’adresse secrète, juste en dessous dans Google Agenda.",
  refused: "Google refuse cette adresse. Copie-la de nouveau depuis Google Agenda.",
  network: "Google Agenda est injoignable pour le moment.",
  already: "Cet agenda est déjà là."
};
function problemWith(address) {
  if (!/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^\s?#]+\/basic\.ics$/.test(address)) return "address";
  return /\/public\/basic\.ics$/.test(address) ? "public" : null;
}
async function read(address) {
  let response;
  try { response = await fetch(address, {credentials: "omit", cache: "no-store"}); } catch { throw "network"; }
  if (response.status >= 500 || response.status === 429) throw "network";
  const body = await response.text();
  if (!response.ok || !/^\s*BEGIN:VCALENDAR/.test(body) || !/END:VCALENDAR\s*$/.test(body)) throw "refused";
  return body;
}

// Le nom vient du fichier ; celui d'un agenda importé peut être une adresse, qui n'a pas à s'afficher.
function nameOf(body, n) {
  const name = /^X-WR-CALNAME:(.+)$/m.exec(body)?.[1].trim() ?? "";
  return name && !/:\/\/|@/.test(name) ? name.slice(0, 40) : "Agenda " + n;
}
async function savedAgendas() {
  const {agendas, address, events = [], readAt = 0} = await chrome.storage.local.get(["agendas", "address", "events", "readAt"]);
  if (agendas) return agendas;
  // La version 1.0 n'avait qu'un agenda.
  const first = address ? [{address, name: "Agenda 1", events, readAt}] : [];
  if (address) { await chrome.storage.local.set({agendas: first}); await chrome.storage.local.remove(["address", "events", "readAt"]); }
  return first;
}
// Le même événement dans deux agendas ne s'affiche qu'une fois.
const together = agendas => [...new Map(agendas.flatMap(a => a.events).map(e => [e.start + "|" + e.title, e])).values()];

async function addAgenda(address) {
  const wrong = problemWith(address);
  if (wrong) throw wrong;
  const agendas = await savedAgendas();
  if (agendas.some(a => a.address === address)) throw "already";
  const body = await read(address);
  await chrome.storage.local.set({agendas: [...agendas, {address, name: nameOf(body, agendas.length + 1), events: eventsOf(body, new Date()), readAt: Date.now()}]});
}

async function refreshAgenda() {
  const agendas = await savedAgendas();
  if (!agendas.length) return agendaBox.replaceChildren(element("h2", {textContent: "Agenda"}), element("p", {}, element("button", {type: "button", textContent: "Afficher mon agenda ici", onclick: () => openSettings()})));
  showDay(together(agendas), new Date());
  if (agendas.every(a => Date.now() - a.readAt < 10 * 60000)) return;
  const failed = new Set();
  const fresh = await Promise.all(agendas.map(async (a, i) => {
    if (Date.now() - a.readAt < 10 * 60000) return a;
    try { const body = await read(a.address); return {...a, name: nameOf(body, i + 1), events: eventsOf(body, new Date()), readAt: Date.now()}; }
    catch (code) { failed.add(code); return a; }
  }));
  // Un agenda a pu être ajouté ou retiré pendant la lecture.
  const kept = (await savedAgendas()).map(a => fresh.find(f => f.address === a.address) ?? a);
  await chrome.storage.local.set({agendas: kept});
  showDay(together(kept), new Date(), failed.has("network") ? "Hors ligne : dernier agenda connu." : failed.size ? "Google refuse l’adresse d’un agenda. Ouvre Personnaliser pour la remplacer." : undefined);
}

if (demo) {
  const show = () => {
    const now = preview === null ? new Date() : at(new Date(), preview), t = (n, h, m = 0) => +midnight(now, n) + (h * 60 + m) * 60000;
    showDay([{start: t(0, 10), end: t(0, 11, 30), title: "Exemple : cours de réseaux", place: "P1-0001"}, {start: t(0, 14), end: t(0, 15), title: "Exemple : appel avec l’équipe", place: ""},
      {start: t(0, 19, 30), end: t(0, 22), title: "Exemple : repas en famille", place: "Maison"}, {start: t(1, 9), end: t(1, 10), title: "Exemple : rendez-vous", place: "Centre-ville"}].map(e => ({whole: false, ...e})), now);
  };
  show(); document.querySelector(".essai input").addEventListener("input", show);
} else {
  refreshAgenda(); setInterval(refreshAgenda, 60000);
  document.addEventListener("visibilitychange", () => document.hidden || refreshAgenda());
}

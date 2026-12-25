// Personnaliser : agendas, comptes à rebours et lien avec Remember. Tout est gardé dans le stockage de l'extension.
const dialog = document.querySelector("dialog"), remember = "pagikcjnepomddgmpblohklopigmapke";
const inside = s => dialog.querySelector(s);

function row(label, remove) {
  return element("li", {}, element("span", {textContent: label}), element("button", {type: "button", textContent: "Retirer", ariaLabel: "Retirer " + label, onclick: remove}));
}
async function fillSettings() {
  const agendas = await savedAgendas(), {comptes = []} = await chrome.storage.local.get("comptes");
  inside(".agendas ul").replaceChildren(...agendas.map(a => row(a.name, async () => {
    await chrome.storage.local.set({agendas: (await savedAgendas()).filter(x => x.address !== a.address)}); fillSettings();
  })));
  inside(".comptes ul").replaceChildren(...comptes.map((c, i) => row(`${c.name}, ${new Date(c.day + "T12:00").toLocaleDateString("fr-CA", {day: "numeric", month: "long", year: "numeric"})}`, async () => {
    await chrome.storage.local.set({comptes: comptes.filter((_, n) => n !== i)}); fillSettings();
  })));
}
function openSettings() { fillSettings(); showReminders(); dialog.showModal(); }

inside(".agendas form").onsubmit = async e => {
  e.preventDefault();
  const input = inside(".agendas input"), message = inside(".agendas p");
  message.textContent = "Lecture de l’agenda…";
  try { await addAgenda(input.value.trim()); input.value = ""; message.textContent = "Agenda ajouté."; fillSettings(); }
  catch (code) { message.textContent = problems[code] ?? problems.refused; }
};
inside(".comptes form").onsubmit = async e => {
  e.preventDefault();
  const [name, day] = e.target.querySelectorAll("input"), {comptes = []} = await chrome.storage.local.get("comptes");
  await chrome.storage.local.set({comptes: [...comptes, {name: name.value.trim(), day: day.value}]});
  e.target.reset(); fillSettings();
};

async function showCountdowns() {
  const {comptes = []} = await chrome.storage.local.get("comptes");
  document.querySelectorAll(".compte").forEach(e => e.remove());
  document.querySelector(".haut").append(...dates.countdowns(comptes).slice(0, 2).map(c => element("p", {className: "compte"}, element("strong", {textContent: c.left}), element("span", {textContent: c.name}))));
}

// Remember répond seulement s'il est installé et si l'accord a été donné.
async function ask(message) { try { return await chrome.runtime.sendMessage(remember, message); } catch { return null; } }
async function showReminders(message = "rappels") {
  const answer = await ask(message), due = answer?.rappels ?? [], box = document.querySelector(".rappels");
  inside(".lien p").textContent = !answer ? "Remember 1.2 n’est pas installée dans ce profil." : answer.accord ? "Reliée : tes rappels arrivés à leur date s’affichent sous tes sites."
    : message === "relier" ? "Ouvre maintenant Remember avec ⌃⇧N et clique sur Autoriser." : "Affiche ici les rappels arrivés à leur date.";
  inside(".lien button").hidden = !answer || answer.accord;
  box.hidden = !due.length;
  box.replaceChildren(element("h2", {textContent: "À revoir"}), ...due.slice(0, 2).map(r => element("a", {href: r.url, title: r.text}, element("strong", {textContent: r.title}), element("span", {textContent: [r.tag, r.quand].filter(Boolean).join(", ")}))),
    ...(due.length > 2 ? [element("p", {textContent: `Et ${due.length - 2} de plus dans Remember`})] : []));
}
inside(".lien button").onclick = () => showReminders("relier");

if (!demo) {
  const settings = document.querySelector(".regler"), all = () => { showCountdowns(); showReminders(); };
  settings.hidden = false; settings.onclick = openSettings;
  all(); setInterval(all, 60000);
  document.addEventListener("visibilitychange", () => document.hidden || all());
  addEventListener("focus", all);
  chrome.storage.onChanged.addListener(changes => { if (changes.comptes) showCountdowns(); if (changes.agendas) refreshAgenda(); });
}

// Où une note est rangée : une clé par page, une par site. Commun à la carte et à la fenêtre.
const notes = {
  keys(address) {
    let url;
    try { url = new URL(address); } catch { return null; }
    if (!/^https?:$/.test(url.protocol)) return null;
    // Le suivi publicitaire et les sessions changent à chaque visite ; une ancre n'est gardée que si elle sert d'adresse.
    for (const name of [...url.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|msclkid|mc_[ce]id|sesskey|sessionid|phpsessid|sid|token|access_token)$/i.test(name)) url.searchParams.delete(name);
    const host = url.host.replace(/^www\./, ""), hash = /^#[!/]/.test(url.hash) ? url.hash : "";
    return {site: "site:" + host, page: "page:" + host + (url.pathname.replace(/\/+$/, "") || "/") + url.search + hash, host, home: url.pathname === "/" && !url.search && !hash};
  },
  // La note à montrer dans la fenêtre : celle de la page, sinon celle du site, sinon une nouvelle.
  scope(keys, saved) { return saved[keys.page] ? "page" : saved[keys.site] || keys.home ? "site" : "page"; },
  tags: ["Stage", "École", "À lire", "Achat", "Échéance", "Inspiration"],
  // Une note existe dès qu'elle a un texte, une étiquette ou une date.
  exists(note) { return !!note && !!(note.text?.trim() || note.tag || note.due); },
  day(date = new Date(), plus = 0) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + plus);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  },
  isDue(note, today = notes.day()) { return !!note?.due && note.due <= today; },
  when(due, today = notes.day()) {
    const days = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
    if (days < 0) return days === -1 ? "Depuis hier" : `Depuis ${-days} jours`;
    if (days < 2) return days ? "Demain" : "Aujourd’hui";
    return new Date(due + "T12:00").toLocaleDateString("fr-CA", {day: "numeric", month: "long", ...(due.slice(0, 4) === today.slice(0, 4) ? {} : {year: "numeric"})}).replace(/^1 /, "1er ");
  },
  // Les notes datées d'abord, la plus urgente en tête, puis les autres, la plus récente en tête.
  list(all, tag = "") {
    return Object.entries(all).filter(([key, note]) => /^(site|page):/.test(key) && notes.exists(note) && (!tag || note.tag === tag)).map(([key, note]) => ({...note, key}))
      .sort((a, b) => !a.due - !b.due || (a.due ?? "").localeCompare(b.due ?? "") || b.at - a.at);
  }
};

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
  list(all) {
    return Object.entries(all).filter(([key, note]) => /^(site|page):/.test(key) && note?.text).map(([key, note]) => ({key, ...note})).sort((a, b) => b.at - a.at);
  }
};

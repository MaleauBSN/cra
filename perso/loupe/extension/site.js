// Ce que la page ouverte déclare : connexion, en-têtes, cookies, autres domaines. Lecture seule.
const site = {
  // S'exécute dans la page. HEAD ne demande que les en-têtes ; le cache évite même cette requête quand il le peut.
  // Écrite « function » : Chrome la transmet sous forme de texte, et la forme courte n'y survit pas.
  collect: async function () {
    const ask = async options => { const r = await fetch(location.href, {mode: "same-origin", ...options}); return {status: r.status, headers: Object.fromEntries(r.headers), moved: r.redirected}; };
    let answer = null;
    try { answer = await ask({cache: "only-if-cached"}); } catch { try { answer = await ask({method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000)}); } catch { /* le site ne répond pas */ } }
    let cookies;
    try { cookies = (await cookieStore.getAll()).map(({name, secure, sameSite, expires}) => ({name, secure, sameSite, expires})); }
    catch { try { cookies = document.cookie.split("; ").filter(Boolean).map(c => ({name: c.split("=")[0]})); } catch { cookies = []; } }
    const loaded = performance.getEntriesByType("resource").map(e => e.name), frames = [...document.querySelectorAll("iframe[src], script[src]")].map(e => e.src);
    return {url: location.href, answer, cookies, addresses: [...new Set([...loaded, ...frames])].filter(a => /^https?:/.test(a)).map(a => { const u = new URL(a); return u.protocol + "//" + u.host; }).filter((a, i, all) => all.indexOf(a) === i),
      policy: document.querySelector('meta[http-equiv="content-security-policy" i]')?.content ?? null, password: !!document.querySelector("input[type=password]")};
  },

  // Une politique CSP : {directive: [valeurs]}. Plusieurs politiques s'additionnent, la virgule les sépare.
  policies(text) { return text.split(",").map(p => { const all = {}; for (const d of p.split(";")) { const [name, ...values] = d.trim().split(/\s+/); if (name && !(name.toLowerCase() in all)) all[name.toLowerCase()] = values.map(v => v.toLowerCase()); } return all; }); },
  scriptsLimited(policy) {
    const from = policy["script-src"] ?? policy["default-src"];
    if (!from) return false;
    const trusted = from.some(v => /^'(nonce-|sha\d+-)/.test(v)), strict = trusted && from.includes("'strict-dynamic'");
    return !(from.includes("'unsafe-inline'") && !trusted) && (strict || !from.some(v => ["*", "http:", "https:", "data:"].includes(v)));
  },

  // [{name, state: "ok" | "faible" | "absent", text}]
  headers({url, answer, policy}) {
    if (!answer) return null;
    const h = answer.headers, rows = [], add = (name, state, text) => rows.push({name, state, text});
    const sent = h["content-security-policy"], all = [...(sent ? site.policies(sent) : []), ...(policy ? site.policies(policy) : [])];
    if (url.startsWith("https:")) {
      const age = +(/max-age\s*=\s*"?(\d+)/i.exec(h["strict-transport-security"] ?? "")?.[1] ?? 0), months = Math.round(age / 2592000);
      if (!age) add("Strict-Transport-Security", "absent", "Rien n’oblige le navigateur à toujours revenir en HTTPS.");
      else if (age < 15552000) add("Strict-Transport-Security", "faible", "HTTPS est imposé, mais pour moins de six mois.");
      else add("Strict-Transport-Security", "ok", `HTTPS est imposé pendant ${months} mois.`);
    }
    if (all.some(site.scriptsLimited)) add("Content-Security-Policy", "ok", "Seuls les scripts prévus par le site peuvent s’exécuter.");
    else if (all.length) add("Content-Security-Policy", "faible", "Une règle existe, mais elle laisse passer des scripts ajoutés dans la page.");
    else add("Content-Security-Policy", "absent", h["content-security-policy-report-only"] ? "La règle est seulement à l’essai : elle signale sans bloquer." : "Si un script est injecté dans la page, rien ne le bloque.");
    // frame-ancestors ne compte pas dans une balise <meta>.
    const ancestors = sent && site.policies(sent).map(p => p["frame-ancestors"]).find(Boolean), frame = (h["x-frame-options"] ?? "").trim();
    if (ancestors ? !ancestors.includes("*") : /^(deny|sameorigin)$/i.test(frame)) add("Affichage dans un autre site", "ok", "La page ne peut pas être cachée dans un site inconnu pour piéger tes clics.");
    else add("Affichage dans un autre site", ancestors || frame ? "faible" : "absent", "Un autre site peut afficher cette page dans la sienne et piéger tes clics.");
    if (/^nosniff$/i.test((h["x-content-type-options"] ?? "").split(",")[0].trim())) add("X-Content-Type-Options", "ok", "Le navigateur ne devine pas le type des fichiers.");
    else add("X-Content-Type-Options", "absent", "Le navigateur peut prendre un fichier pour un autre type, par exemple un script.");
    const referrer = (h["referrer-policy"] ?? "").toLowerCase().split(",").map(v => v.trim()).filter(Boolean).at(-1);
    if (referrer === "unsafe-url" || referrer === "no-referrer-when-downgrade") add("Referrer-Policy", "faible", "L’adresse complète de la page est transmise aux autres sites.");
    else add("Referrer-Policy", "ok", referrer ? "Le site limite ce que les autres sites savent de ta visite." : "Non précisé : le navigateur ne transmet que le nom du site.");
    const versions = ["server", "x-powered-by", "x-aspnet-version"].map(n => h[n]).filter(v => v && /\d/.test(v));
    if (versions.length) add("Version affichée", "faible", `Le serveur annonce ${versions.join(", ")}, ce qui aide à chercher ses failles connues.`);
    return rows;
  },

  // Les cookies que les scripts de la page peuvent lire. Leur valeur n'est jamais montrée.
  cookies(list, https) {
    return list.map(c => {
      const notes = [], session = /sess|sid$|auth|token|jwt|login/i.test(c.name) && !/csrf|xsrf/i.test(c.name);
      if (session) notes.push("ressemble à une session : HttpOnly serait plus sûr");
      if (https && c.secure === false) notes.push("sans Secure");
      if (c.sameSite === "none") notes.push("envoyé aussi depuis d’autres sites");
      return {name: c.name, state: session || https && c.secure === false ? "faible" : "ok", text: notes.join(", ").replace(/^./, c => c.toUpperCase())};
    }).sort((a, b) => (a.state === "ok") - (b.state === "ok") || a.name.localeCompare(b.name));
  },

  // Le domaine principal, sans liste officielle : suffisant pour regrouper, pas pour prouver à qui il est.
  domain(host) {
    const name = host.replace(/:\d+$/, "");
    if (/^[\d.]+$|^\[/.test(name)) return name;
    const parts = name.split(".");
    return parts.slice(/^(com?|org|net|ac|gouv|gov|edu|gc|qc|on|asso)$/.test(parts.at(-2)) && parts.at(-1).length === 2 && parts.length > 2 ? -3 : -2).join(".");
  },
  known: {"google-analytics.com": "Mesure d’audience (Google)", "googletagmanager.com": "Mesure et publicité (Google)", "doubleclick.net": "Publicité (Google)", "googlesyndication.com": "Publicité (Google)", "googleadservices.com": "Publicité (Google)", "gstatic.com": "Fichiers de Google", "googleapis.com": "Polices et services de Google", "facebook.net": "Suivi (Meta)", "facebook.com": "Suivi ou contenu (Meta)", "hotjar.com": "Enregistrement des visites", "clarity.ms": "Enregistrement des visites (Microsoft)", "criteo.com": "Publicité", "criteo.net": "Publicité", "taboola.com": "Publicité", "outbrain.com": "Publicité", "amazon-adsystem.com": "Publicité (Amazon)", "tiktok.com": "Suivi ou contenu (TikTok)", "licdn.com": "Fichiers ou suivi (LinkedIn)", "segment.io": "Mesure d’audience", "segment.com": "Mesure d’audience", "matomo.cloud": "Mesure d’audience (Matomo)", "sentry.io": "Rapports d’erreurs", "nr-data.net": "Mesure de performance", "cloudflareinsights.com": "Mesure de performance", "cookielaw.org": "Bandeau de cookies", "didomi.io": "Bandeau de cookies", "axept.io": "Bandeau de cookies", "stripe.com": "Paiement", "jsdelivr.net": "Bibliothèques de code", "cloudflare.com": "Hébergement (Cloudflare)", "unpkg.com": "Bibliothèques de code", "youtube.com": "Vidéos", "ytimg.com": "Vidéos (YouTube)"},
  others(addresses, url) {
    const own = site.domain(new URL(url).host), found = new Map();
    for (const a of addresses) { const {host, protocol} = new URL(a), d = site.domain(host); if (d === own) continue; const seen = found.get(d) ?? {name: d, plain: false}; seen.plain ||= protocol === "http:"; found.set(d, seen); }
    return [...found.values()].map(({name, plain}) => ({name, state: plain && url.startsWith("https:") ? "faible" : "ok", text: [site.known[name], plain && url.startsWith("https:") && "Contacté sans HTTPS"].filter(Boolean).join(". ")}))
      .sort((a, b) => !a.text - !b.text || a.name.localeCompare(b.name));
  },
  connection({url, password}) {
    if (url.startsWith("https:")) return {state: "ok", text: "Connexion chiffrée (HTTPS)."};
    if (/^http:\/\/(localhost|127\.[\d.]+|\[::1\]|[^/:]+\.localhost)(:|\/|$)/.test(url)) return {state: "ok", text: "Site de ton Mac : HTTPS n’est pas nécessaire ici."};
    return {state: "absent", text: password ? "Connexion non chiffrée, et la page demande un mot de passe : ne le tape pas." : "Connexion non chiffrée : le réseau peut lire et modifier cette page."};
  }
};

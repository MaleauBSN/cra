// Ce qu'une adresse dit d'elle-même. Seulement de la lecture : aucun lien n'est ouvert ni contacté.
const lien = {
  marques: {PayPal: ["paypal.com", "paypal.me"], Google: ["google.com", "google.fr", "google.ca", "google.be", "google.ch", "google.de", "google.co.uk", "google.es", "google.it"], Gmail: ["gmail.com"], YouTube: ["youtube.com", "youtu.be"],
    Microsoft: ["microsoft.com", "microsoftonline.com"], Outlook: ["outlook.com", "outlook.fr"], Office: ["office.com", "office365.com"], Apple: ["apple.com"], iCloud: ["icloud.com"],
    Amazon: ["amazon.com", "amazon.fr", "amazon.ca", "amazon.de", "amazon.co.uk", "amazon.es", "amazon.it", "amazon.com.be"], Facebook: ["facebook.com", "facebook.net"], Instagram: ["instagram.com"], WhatsApp: ["whatsapp.com", "whatsapp.net"],
    LinkedIn: ["linkedin.com"], Netflix: ["netflix.com"], Discord: ["discord.com", "discord.gg", "discord.dev"], Steam: ["steampowered.com"], SteamCommunity: ["steamcommunity.com"], GitHub: ["github.com", "github.io", "github.dev", "github.blog"], Dropbox: ["dropbox.com"], Spotify: ["spotify.com"],
    Leboncoin: ["leboncoin.fr"], Vinted: ["vinted.fr", "vinted.com"], Binance: ["binance.com"], Coinbase: ["coinbase.com"], Bitwarden: ["bitwarden.com", "bitwarden.eu"],
    Ameli: ["ameli.fr"], Impots: ["impots.gouv.fr"], LaPoste: ["laposte.fr", "laposte.net"], Chronopost: ["chronopost.fr", "chronopost.com"], Colissimo: ["colissimo.fr"], DHL: ["dhl.com", "dhl.fr", "dhl.de"],
    Desjardins: ["desjardins.com"], Interac: ["interac.ca"], BoursoBank: ["boursobank.com"], Boursorama: ["boursorama.com"], Revolut: ["revolut.com"]},
  courts: ["bit.ly", "t.co", "tinyurl.com", "goo.gl", "is.gd", "v.gd", "ow.ly", "buff.ly", "cutt.ly", "rebrand.ly", "shorturl.at", "rb.gy", "t.ly", "lnkd.in", "urlz.fr", "tiny.cc", "s.id"],
  // Sous ces domaines, chacun publie ce qu'il veut.
  ouverts: ["github.io", "gitlab.io", "pages.dev", "workers.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "blogspot.com", "wordpress.com", "wixsite.com", "weebly.com", "webflow.io", "herokuapp.com", "onrender.com", "sites.google.com", "docs.google.com", "forms.gle", "notion.site", "ngrok-free.app", "trycloudflare.com", "duckdns.org"],
  suivi: /^(utm_.*|fbclid|gclid|dclid|msclkid|igshid|mc_[ce]id|_hsenc|_hsmi|yclid|ttclid)$/i,

  // Lettres d'autres alphabets qui se dessinent comme les nôtres : une lettre étrangère, puis la nôtre.
  sosies: new Map("аa еe оo рp сc уy хx іi јj ѕs ԁd һh ӏl ԛq ԝw вb кk мm нh тt ɡg αa οo ρp νv ιi κk τt υu γy ıi".split(" ").map(pair => [...pair])),
  plain(name) { return [...name.toLowerCase()].map(c => lien.sosies.get(c) ?? c).join("").normalize("NFD").replace(/\p{M}/gu, ""); },
  shape(name) { return lien.plain(name).replace(/rn/g, "m").replace(/vv/g, "w").replace(/0/g, "o").replace(/[1i|]/g, "l").replace(/3/g, "e").replace(/5/g, "s"); },

  // xn--… vers ses vraies lettres (RFC 3492).
  unicode(label) {
    if (!/^xn--/i.test(label)) return label;
    const input = label.slice(4).toLowerCase(), cut = input.lastIndexOf("-"), out = cut > 0 ? [...input.slice(0, cut)] : [];
    let n = 128, i = 0, bias = 72, at = cut > 0 ? cut + 1 : 0;
    while (at < input.length) {
      const before = i;
      for (let w = 1, k = 36; ; k += 36) {
        const c = input.charCodeAt(at++), digit = c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : NaN;
        if (isNaN(digit)) return label;
        i += digit * w;
        const t = Math.min(26, Math.max(1, k - bias));
        if (digit < t) break;
        w *= 36 - t;
      }
      const size = out.length + 1;
      let delta = before === 0 ? Math.floor(i / 700) : Math.floor((i - before) / 2), k = 0;
      delta += Math.floor(delta / size);
      while (delta > 455) { delta = Math.floor(delta / 35); k += 36; }
      bias = k + Math.floor(36 * delta / (delta + 38));
      n += Math.floor(i / size); i %= size;
      if (n > 0x10ffff) return label;
      out.splice(i++, 0, String.fromCodePoint(n));
    }
    return out.join("");
  },
  // Une lettre ajoutée, oubliée, changée, ou deux voisines inversées.
  oneOff(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  },

  // Accepte les adresses rendues inoffensives (hxxps, [.]), courantes dans les rapports de sécurité.
  parse(raw) {
    let s = raw.trim().replace(/^[<"'«(\s]+|[>"'»)\s]+$/g, "").replace(/^hxxp/i, "http").replace(/\[\.\]|\(\.\)/g, ".").replace(/\[:\]/g, ":");
    if (/^[^\s/@:]+\.[^\s/@:.]{2,}(:\d+)?([/?#]|$)/.test(s)) s = "https://" + s;
    if (/\s/.test(s)) return null;
    try { return new URL(s); } catch { return null; }
  },

  imitation(host, domain) {
    const labels = host.split(".").map(lien.unicode), readable = labels.join("."), name = lien.unicode(domain.split(".")[0]).toLowerCase(), known = Object.entries(lien.marques);
    const owner = known.find(([, all]) => all.includes(domain));
    if (owner) return {level: "info", text: `C’est un domaine connu de ${owner[0]}.`};
    for (const [brand, all] of known) for (const d of all) if (("." + lien.plain(readable)).includes("." + d + ".")) return {level: "alerte", text: `« ${d} » est écrit dans l’adresse, mais le site est ${domain}. Ce n’est pas ${brand}.`};
    for (const [brand, all] of known) {
      const b = brand.toLowerCase();
      if (name === b) return {level: "attention", text: `Le nom est celui de ${brand}, mais son domaine habituel est ${all[0]}.`};
      if (lien.shape(name) === lien.shape(b)) return {level: "alerte", text: `Ce nom se lit comme ${brand}, mais il est écrit autrement.`};
      if (b.length > 5 && lien.oneOff(lien.plain(name), b)) return {level: "alerte", text: `Une seule lettre change par rapport à ${brand} (${all[0]}).`};
    }
    const words = readable.split(/[.-]/).map(lien.shape), found = known.find(([brand]) => brand.length > 3 && words.includes(lien.shape(brand)));
    return found ? {level: "attention", text: `Le nom ${found[0]} apparaît, mais ${domain} n’est pas son domaine habituel (${found[1][0]}).`} : null;
  },

  // Entre apostrophes, le Terminal ne lit rien d'autre que du texte.
  command(href) { return `curl -gsIL --max-redirs 10 --max-time 15 '${href.replace(/'/g, "'\\''")}' | grep -iE '^(HTTP|location)'`; },

  // {url, before, domain, after, hints: [{level, text}], level, inside: [adresse], clean, command} ou {error, hints}
  analyse(raw) {
    if (!raw.trim()) return null;
    const url = lien.parse(raw), hints = [], add = (level, text) => hints.push({level, text});
    if (/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(raw.trim())) add("alerte", "L’adresse contient des caractères invisibles, qui peuvent changer sa lecture.");
    if (!url) return {error: "Ce n’est pas une adresse complète. Exemple : https://exemple.com/page", hints};
    if (/^(javascript|data|vbscript):$/.test(url.protocol)) return {error: "Ce lien n’ouvre pas un site : il contient du code. Ne le colle pas dans la barre d’adresse.", hints};
    if (!/^https?:$/.test(url.protocol)) return {error: `Ce lien ouvre une application (${url.protocol.slice(0, -1)}), pas un site.`, hints};
    const host = url.hostname.replace(/\.$/, ""), ip = /^[\d.]+$|^\[/.test(host), open = lien.ouverts.find(o => host === o || host.endsWith("." + o));
    const domain = open ? host.split(".").slice(-(open.split(".").length + (host === open ? 0 : 1))).join(".") : site.domain(host);
    const readable = host.split(".").map(lien.unicode).join("."), shown = readable.split(".").slice(-domain.split(".").length).join(".");
    if (url.username) add("alerte", `Ce qui est écrit avant « @ » (${url.username.slice(0, 60)}) est un leurre : le vrai site est ${domain}.`);
    const copy = ip || open ? null : lien.imitation(host, domain);
    if (copy) hints.push(copy);
    if (readable !== host) {
      const mixed = readable.split(".").some(l => /[a-z]/i.test(l) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(l));
      add(mixed ? "alerte" : "attention", mixed ? `Le nom mélange plusieurs alphabets : son vrai nom est ${host}.` : `Le nom contient des lettres spéciales. Son nom technique est ${host}.`);
    }
    if (lien.courts.includes(domain)) add("attention", "Adresse raccourcie : la vraie destination est cachée.");
    if (open) add("attention", `N’importe qui peut publier une page sous ${open}.`);
    if (ip) add("attention", "L’adresse est un numéro, sans nom de site. C’est normal sur ton réseau, rare ailleurs.");
    if (url.protocol === "http:") add("attention", "Connexion non chiffrée (HTTP).");
    if (url.port) add("attention", `Port inhabituel : ${url.port}.`);
    if (/\.(exe|msi|scr|bat|cmd|ps1|vbs|jar|dmg|pkg|apk|iso|zip|rar|7z|docm|xlsm)$/i.test(url.pathname)) add("attention", `Ce lien télécharge probablement un fichier (${url.pathname.split(".").at(-1).toLowerCase()}).`);
    if (!ip && host.split(".").length - domain.split(".").length > 3) add("attention", "Beaucoup de sous-domaines : regarde seulement la partie en gras.");
    const inside = [...new Set([...url.searchParams.values(), ...new URLSearchParams(url.hash.slice(1)).values()].filter(v => /^https?:\/\/[^\s]+\.[^\s]+/i.test(v) && lien.parse(v)))];
    const clean = new URL(url);
    for (const key of [...clean.searchParams.keys()]) if (lien.suivi.test(key)) clean.searchParams.delete(key);
    const order = {alerte: 0, attention: 1, info: 2};
    hints.sort((a, b) => order[a.level] - order[b.level]);
    return {url: url.href, before: url.protocol + "//" + (url.username ? "…@" : "") + readable.slice(0, readable.length - shown.length), domain: shown, after: (url.port ? ":" + url.port : "") + url.pathname + url.search + url.hash,
      hints, level: hints[0]?.level ?? "info", inside, clean: clean.search !== url.search ? clean.href : null, command: lien.command(url.href)};
  }
};

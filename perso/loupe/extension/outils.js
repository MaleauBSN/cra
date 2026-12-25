// Reconnaît un texte collé et le décode. Seulement des calculs : rien ne sort de la fenêtre.
const outils = {
  // Octets vers texte ; null si ce n'est pas du texte lisible.
  text(bytes) {
    try { const s = new TextDecoder("utf-8", {fatal: true}).decode(bytes); return s && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s) ? s : null; } catch { return null; }
  },
  toBase64(text) { return btoa(Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join("")); },
  // Base64 ordinaire ou d'URL ; null si la forme est fausse.
  base64Bytes(s) {
    const clean = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    if (!clean || !/^[A-Za-z0-9+/]+$/.test(clean) || clean.length % 4 === 1) return null;
    try { return Uint8Array.from(atob(clean + "=".repeat((4 - clean.length % 4) % 4)), c => c.charCodeAt(0)); } catch { return null; }
  },
  hex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); },

  jwt(s) {
    const parts = s.replace(/^Bearer\s+/i, "").split(".");
    if (parts.length !== 3) return null;
    try {
      const [header, payload] = parts.slice(0, 2).map(p => JSON.parse(outils.text(outils.base64Bytes(p))));
      return header && payload && typeof header === "object" && typeof payload === "object" && "alg" in header ? {header, payload, signed: parts[2] !== ""} : null;
    } catch { return null; }
  },

  // Une adresse IPv4 avec ou sans /préfixe ou masque.
  ipv4(s) {
    const m = /^(\d{1,3}(?:\.\d{1,3}){3})(?:\s*\/\s*(\d{1,2})|\s*[\/ ]\s*(\d{1,3}(?:\.\d{1,3}){3}))?$/.exec(s);
    if (!m) return null;
    const number = a => { const p = a.split(".").map(Number); return p.every(n => n < 256) ? p.reduce((t, n) => t * 256 + n, 0) : null; };
    const dotted = n => [24, 16, 8, 0].map(b => Math.floor(n / 2 ** b) % 256).join(".");
    const ip = number(m[1]); if (ip === null) return null;
    const within = (a, bits) => Math.floor(ip / 2 ** (32 - bits)) === Math.floor(number(a) / 2 ** (32 - bits));
    const kind = within("10.0.0.0", 8) || within("172.16.0.0", 12) || within("192.168.0.0", 16) ? "Privée" : within("127.0.0.0", 8) ? "Boucle locale (ce Mac)" : within("169.254.0.0", 16) ? "Lien local (pas de DHCP)"
      : within("100.64.0.0", 10) ? "Partagée par un opérateur (CGNAT)" : within("224.0.0.0", 4) ? "Multicast" : ["192.0.2.0", "198.51.100.0", "203.0.113.0"].some(a => within(a, 24)) ? "Réservée aux exemples" : within("0.0.0.0", 8) || within("240.0.0.0", 4) ? "Réservée" : "Publique";
    const found = {address: dotted(ip), kind, binary: dotted(ip).split(".").map(n => (+n).toString(2).padStart(8, "0")).join(".")};
    let prefix = m[2] === undefined ? null : +m[2];
    if (m[3]) {
      const mask = number(m[3]); if (mask === null) return null;
      prefix = [...Array(33).keys()].find(p => 2 ** 32 - 2 ** (32 - p) === mask) ?? null;
      if (prefix === null) return {...found, wrongMask: true};
    }
    if (prefix === null) return found;
    if (prefix > 32) return null;
    const size = 2 ** (32 - prefix), network = Math.floor(ip / size) * size, last = network + size - 1, small = prefix > 30;
    return {...found, prefix, mask: dotted(2 ** 32 - size), wildcard: dotted(size - 1), network: dotted(network), broadcast: small ? null : dotted(last),
      first: dotted(small ? network : network + 1), last: dotted(small ? last : last - 1), hosts: small ? size : size - 2};
  },

  // Date Unix en secondes ou en millisecondes, entre 2001 et 2286.
  unix(s) { return /^\d{10}$/.test(s) && +s >= 1e9 ? new Date(+s * 1000) : /^\d{13}$/.test(s) && +s >= 1e12 ? new Date(+s) : null; },
  isoDate(s) { if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s)) return null; const d = new Date(s.length === 10 ? s + "T00:00" : s.replace(" ", "T")); return isNaN(d) ? null : d; },
  local(date) { return date.toLocaleDateString("fr-CA", {weekday: "long", day: "numeric", month: "long", year: "numeric"}) + ", " + date.toLocaleTimeString("fr-FR"); },
  utc(date) { return date.toISOString().replace(".000Z", "Z"); },

  number(s) {
    if (!/^(0x[0-9a-f]+|0b[01]+|\d+)$/i.test(s)) return null;
    const n = BigInt(s); return n < 2n ** 64n ? n : null;
  },

  // MD5 n'est pas fourni par le navigateur ; il ne sert qu'à comparer d'anciennes empreintes.
  md5(bytes) {
    const K = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32)), R = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
    const padded = new Uint8Array(((bytes.length + 8 >> 6) + 1) * 64); padded.set(bytes); padded[bytes.length] = 128;
    const view = new DataView(padded.buffer); view.setUint32(padded.length - 8, bytes.length * 8 >>> 0, true); view.setUint32(padded.length - 4, Math.floor(bytes.length / 2 ** 29), true);
    let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    for (let at = 0; at < padded.length; at += 64) {
      let [a, b, c, d] = h;
      for (let i = 0; i < 64; i++) {
        const turn = i >> 4, f = [b & c | ~b & d, d & b | ~d & c, b ^ c ^ d, c ^ (b | ~d)][turn], g = [i, 5 * i + 1, 3 * i + 5, 7 * i][turn] % 16;
        const x = a + f + K[i] + view.getUint32(at + g * 4, true) | 0, r = R[turn][i % 4];
        [a, d, c, b] = [d, c, b, b + (x << r | x >>> 32 - r) | 0];
      }
      h = [a, b, c, d].map((x, i) => x + h[i] | 0);
    }
    const out = new DataView(new ArrayBuffer(16)); h.forEach((x, i) => out.setInt32(i * 4, x, true));
    return outils.hex(new Uint8Array(out.buffer));
  },
  async hashes(text) {
    const bytes = new TextEncoder().encode(text), sha = async name => outils.hex(new Uint8Array(await crypto.subtle.digest(name, bytes)));
    return [["SHA-256", await sha("SHA-256")], ["SHA-512", await sha("SHA-512")], ["SHA-1", await sha("SHA-1")], ["MD5", outils.md5(bytes)]];
  },

  // Tout ce que le texte peut être, le plus précis d'abord : [{title, rows: [[nom, valeur]], note}]
  recognise(raw, now = new Date()) {
    const s = raw.trim(), found = [], add = (title, rows, note) => found.push({title, rows: rows.filter(r => r[1] !== null && r[1] !== undefined), note});
    if (!s) return found;
    const token = outils.jwt(s);
    if (token) {
      const {header, payload, signed} = token, date = name => typeof payload[name] === "number" ? outils.local(new Date(payload[name] * 1000)) : null;
      const expired = typeof payload.exp === "number" && payload.exp * 1000 <= now;
      add("Jeton JWT", [["Algorithme", String(header.alg)], ["Émis", date("iat")], ["Valable dès", date("nbf")], [expired ? "Expiré depuis" : "Expire", date("exp")], ["En-tête", JSON.stringify(header, null, 2)], ["Contenu", JSON.stringify(payload, null, 2)]],
        !signed || /^none$/i.test(header.alg) ? "Ce jeton n’est pas signé : n’importe qui peut le modifier." : "La signature n’est pas vérifiée. Ce contenu est lisible par tous, il n’est pas chiffré.");
      return found;
    }
    const ip = outils.ipv4(s);
    if (ip) {
      if (ip.prefix === undefined) add("Adresse IPv4", [["Type", ip.kind], ["Binaire", ip.binary]], ip.wrongMask ? "Ce masque n’existe pas : ses bits à 1 doivent se suivre." : `Ajoute un préfixe pour calculer le réseau, par exemple ${ip.address}/24.`);
      else add("Sous-réseau IPv4", [["Réseau", `${ip.network}/${ip.prefix}`], ["Masque", ip.mask], ["Masque inversé", ip.wildcard], ["Première", ip.first], ["Dernière", ip.last], ["Diffusion", ip.broadcast], ["Machines", ip.hosts.toLocaleString("fr-CA")], ["Type", ip.kind], ["Binaire", ip.binary]],
        ip.prefix === 31 ? "Un /31 relie deux routeurs : pas d’adresse de diffusion." : ip.prefix === 32 ? "Un /32 désigne une seule machine." : undefined);
      return found;
    }
    const when = outils.unix(s), day = outils.isoDate(s), n = outils.number(s);
    if (when) add("Date Unix", [["Sur ce Mac", outils.local(when)], ["UTC", outils.utc(when)]]);
    if (day) add("Date", [["Unix", String(Math.floor(day / 1000))], ["Sur ce Mac", outils.local(day)], ["UTC", outils.utc(day)]]);
    if (n !== null) add("Nombre", [["Décimal", n.toString()], ["Hexadécimal", "0x" + n.toString(16)], ["Binaire", "0b" + n.toString(2)]]);
    const size = /^[0-9a-f]+$/i.test(s) ? {32: "MD5 (ou NTLM)", 40: "SHA-1", 64: "SHA-256", 128: "SHA-512"}[s.length] : undefined;
    if (size) add("Empreinte", [["Longueur de", size]], "Une empreinte ne se décode pas : elle se compare.");
    else if (n === null && /^([0-9a-f]{2}[\s:]?)+$/i.test(s)) { const t = outils.text(Uint8Array.from(s.match(/[0-9a-f]{2}/gi), h => parseInt(h, 16))); if (t) add("Hexadécimal décodé", [["Texte", t]]); }
    if (/^https?:\/\//i.test(s)) try {
      const url = new URL(s);
      add("Adresse web", [["Site", url.host], ["Chemin", url.pathname], ...[...url.searchParams].map(([k, v]) => [k, v])]);
    } catch { /* pas une adresse */ }
    if (/%[0-9a-f]{2}/i.test(s)) try { add("URL décodée", [["Texte", decodeURIComponent(s)]]); } catch { /* pourcentages ordinaires */ }
    if (!size && n === null && s.length >= 4) { const bytes = outils.base64Bytes(s), t = bytes && outils.text(bytes); if (t) add("Base64 décodé", [["Texte", t]]); }
    return found;
  },
  encode(raw) { return {title: "Encoder", rows: [["Base64", outils.toBase64(raw)], ["URL", encodeURIComponent(raw.toWellFormed())]]}; }
};

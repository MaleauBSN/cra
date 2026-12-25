// Teste les calculs de Loupe. Usage : node run.mjs
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";
process.env.TZ = "Europe/Paris";
const outils = vm.runInThisContext(readFileSync(new URL("../extension/outils.js", import.meta.url), "utf8") + ";outils");
const site = vm.runInThisContext(readFileSync(new URL("../extension/site.js", import.meta.url), "utf8") + ";site");
const lien = vm.runInThisContext(readFileSync(new URL("../extension/lien.js", import.meta.url), "utf8") + ";lien");
const seen = (headers, url = "https://exemple.com/", policy = null) => Object.fromEntries(site.headers({url, policy, answer: {headers}}).map(r => [r.name, r.state]));
const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const titles = s => outils.recognise(s).map(f => f.title), rows = s => Object.fromEntries(outils.recognise(s).flatMap(f => f.rows));
const tests = {
    "sous-réseau /26, par préfixe ou par masque": () => {
        for (const s of ["192.168.1.70/26", "192.168.1.70 255.255.255.192", "192.168.1.70 / 26"]) {
            const r = rows(s);
            assert.deepEqual([r["Réseau"], r.Masque, r["Masque inversé"], r["Première"], r["Dernière"], r.Diffusion, r.Machines, r.Type], ["192.168.1.64/26", "255.255.255.192", "0.0.0.63", "192.168.1.65", "192.168.1.126", "192.168.1.127", "62", "Privée"]);
        }
    },
    "préfixes extrêmes : /0, /30, /31, /32": () => {
        assert.deepEqual(["8.8.8.8/0", "10.0.0.1/30", "10.0.0.1/31", "10.0.0.1/32"].map(s => { const i = outils.ipv4(s); return [i.network, i.first, i.last, i.broadcast, i.hosts, i.mask]; }), [
            ["0.0.0.0", "0.0.0.1", "255.255.255.254", "255.255.255.255", 4294967294, "0.0.0.0"], ["10.0.0.0", "10.0.0.1", "10.0.0.2", "10.0.0.3", 2, "255.255.255.252"],
            ["10.0.0.0", "10.0.0.0", "10.0.0.1", null, 2, "255.255.255.254"], ["10.0.0.1", "10.0.0.1", "10.0.0.1", null, 1, "255.255.255.255"]]);
    },
    "types d'adresses, aux limites": () => assert.deepEqual(["172.15.255.255", "172.16.0.0", "172.31.255.255", "172.32.0.0", "127.0.0.1", "169.254.1.1", "100.64.0.1", "224.0.0.1", "203.0.113.5", "255.255.255.255"].map(s => outils.ipv4(s).kind.split(" ")[0]),
        ["Publique", "Privée", "Privée", "Publique", "Boucle", "Lien", "Partagée", "Multicast", "Réservée", "Réservée"]),
    "adresse, préfixe ou masque impossibles": () => { assert.equal(outils.ipv4("256.1.1.1"), null); assert.equal(outils.ipv4("1.1.1.1/33"), null); assert.equal(outils.ipv4("10.0.0.1 255.0.255.0").wrongMask, true); },
    "Base64 : accents, emoji, forme d'URL et sans signes égal": () => {
        for (const s of ["Déjà vu ?", "a", "🔐 clé", "x".repeat(200000)]) assert.equal(outils.text(outils.base64Bytes(outils.toBase64(s))), s);
        assert.equal(outils.toBase64("Déjà vu ?"), Buffer.from("Déjà vu ?").toString("base64"));
        assert.equal(rows(b64u("Déjà vu ? >>>")).Texte, "Déjà vu ? >>>");
    },
    "un texte ordinaire n'est pas pris pour du Base64": () => { for (const s of ["bonjour", "motdepasse", "réseau", "cours de réseaux", "test"]) assert.deepEqual(titles(s), [], s); },
    "JWT : contenu, expiration et jeton non signé": () => {
        const now = new Date("2026-12-25T12:00:00Z"), make = (h, p, sig = "abc") => [b64u(h), b64u(p), sig].join(".");
        const [old] = outils.recognise("Bearer " + make({alg: "HS256"}, {sub: "é", exp: 1700000000}), now), [next] = outils.recognise(make({alg: "RS256"}, {exp: 1900000000}), now);
        assert.ok(old.rows.some(r => r[0] === "Expiré depuis")); assert.ok(old.rows.at(-1)[1].includes('"é"')); assert.ok(next.rows.some(r => r[0] === "Expire")); assert.match(old.note, /pas vérifiée/);
        for (const t of [make({alg: "none"}, {}, ""), make({alg: "HS256"}, {}, "")]) assert.match(outils.recognise(t, now)[0].note, /pas signé/);
        for (const bad of ["a.b.c", "www.exemple.com", b64u("null") + "." + b64u("1") + ".x"]) assert.equal(outils.jwt(bad), null);
    },
    "dates Unix, en secondes et en millisecondes": () => {
        for (const s of ["1766664000", "1766664000000"]) assert.deepEqual([rows(s).UTC, rows(s)["Sur ce Mac"].includes("13")], ["2025-12-25T12:00:00Z", true]);
        assert.equal(rows("2025-12-25T12:00:00Z").Unix, "1766664000"); assert.equal(rows("2025-12-25").Unix, "1766617200"); assert.deepEqual(titles("2025-13-45"), []);
    },
    "nombres : décimal, hexadécimal, binaire": () => { for (const s of ["255", "0xFF", "0b11111111"]) assert.deepEqual(Object.values(rows(s)), ["255", "0xff", "0b11111111"]); assert.equal(rows("18446744073709551615")["Hexadécimal"], "0xffffffffffffffff"); },
    "URL : paramètres et pourcentages": () => { const r = rows("https://exemple.com/a?q=caf%C3%A9&x=1"); assert.deepEqual([r.Site, r.q, r.x], ["exemple.com", "café", "1"]); assert.equal(rows("caf%C3%A9").Texte, "café"); assert.deepEqual(titles("100%25 et %E9"), []); },
    "hexadécimal et empreintes": () => { assert.equal(rows("62 6f 6e 6a 6f 75 72").Texte, "bonjour"); assert.deepEqual(titles("d41d8cd98f00b204e9800998ecf8427e"), ["Empreinte"]); },
    "empreintes identiques à celles d'OpenSSL": async () => {
        for (const s of ["", "a", "é", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(5000)]) for (const [name, value] of await outils.hashes(s)) assert.equal(value, createHash(name.replace("-", "").toLowerCase()).update(s).digest("hex"), name + " " + s.length);
    },
    "en-têtes : site nu, site protégé, site local": () => {
        assert.deepEqual(seen({}), {"Strict-Transport-Security": "absent", "Content-Security-Policy": "absent", "Affichage dans un autre site": "absent", "X-Content-Type-Options": "absent", "Referrer-Policy": "ok"});
        assert.deepEqual(new Set(Object.values(seen({"strict-transport-security": "max-age=31536000; includeSubDomains", "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff", server: "cloudflare"}))), new Set(["ok"]));
        assert.equal("Strict-Transport-Security" in seen({}, "http://localhost:3000/"), false); assert.equal(site.headers({url: "https://a.fr/", answer: null}), null);
        assert.deepEqual([seen({"strict-transport-security": "max-age=0"}), seen({"strict-transport-security": "max-age=3600"})].map(r => r["Strict-Transport-Security"]), ["absent", "faible"]);
        assert.equal(seen({server: "Apache/2.4.1"})["Version affichée"], "faible"); assert.equal(seen({"referrer-policy": "no-referrer, unsafe-url"})["Referrer-Policy"], "faible");
    },
    "CSP : ce qui laisse vraiment passer des scripts": () => {
        const csp = v => seen({"content-security-policy": v})["Content-Security-Policy"];
        for (const v of ["script-src 'self'", "script-src 'nonce-a' 'unsafe-inline'", "script-src 'nonce-a' 'strict-dynamic' https: 'unsafe-inline'", "img-src *, script-src 'self'", "default-src 'none'"]) assert.equal(csp(v), "ok", v);
        for (const v of ["script-src 'self' 'unsafe-inline'", "script-src *", "script-src https:", "upgrade-insecure-requests", "script-src * ; script-src 'self'"]) assert.equal(csp(v), "faible", v);
        assert.equal(seen({}, undefined, "script-src 'self'; frame-ancestors 'none'")["Content-Security-Policy"], "ok");
        assert.equal(seen({}, undefined, "frame-ancestors 'none'")["Affichage dans un autre site"], "absent");
        assert.equal(seen({"content-security-policy": "frame-ancestors *", "x-frame-options": "DENY"})["Affichage dans un autre site"], "faible");
    },
    "cookies : une session lisible est signalée, un jeton CSRF non": () => assert.deepEqual(site.cookies([{name: "theme", secure: true}, {name: "csrftoken", secure: true}, {name: "PHPSESSID", secure: true}, {name: "x", secure: false}], true).map(c => c.name + c.state), ["PHPSESSIDfaible", "xfaible", "csrftokenok", "themeok"]),
    "autres domaines regroupés, sans le sien": () => {
        assert.deepEqual(["a.b.exemple.com", "www.site.co.uk", "x.gouv.qc.ca", "m.impots.gouv.fr", "127.0.0.1:80", "localhost", "t.co", "www.t.co"].map(site.domain), ["exemple.com", "site.co.uk", "gouv.qc.ca", "impots.gouv.fr", "127.0.0.1", "localhost", "t.co", "t.co"]);
        assert.deepEqual(site.others(["https://cdn.exemple.com", "https://inconnu.net", "http://www.google-analytics.com", "https://ssl.google-analytics.com"], "https://www.exemple.com/").map(o => [o.name, o.state]), [["google-analytics.com", "faible"], ["inconnu.net", "ok"]]);
    },
    "la lecture de la page peut être transmise à Chrome": () => assert.equal(typeof vm.runInThisContext("(" + site.collect.toString() + ")"), "function"),
    "connexion : en clair, avec mot de passe, locale": () => { assert.match(site.connection({url: "http://exemple.com/", password: true}).text, /mot de passe/); assert.equal(site.connection({url: "http://localhost.exemple.com/"}).state, "absent"); assert.equal(site.connection({url: "http://127.0.0.1:80/"}).state, "ok"); },
    "lien : les imitations courantes sont signalées": () => {
        for (const s of ["https://paypal.com.exemple.net/login", "https://google.com@evil.net/", "https://rnicrosoft.com", "https://paypa1.com", "https://faceboook.com", "https://githbu.com", "https://\u0430pple.com", "https://xn--pple-43d.com", "https://www.g00gle.com", "https://exemple.com/\u202egpj.exe"]) assert.equal(lien.analyse(s).level, "alerte", s);
        for (const s of ["https://paypal-secure.com", "https://www.paypal.com-verif.net", "https://paypal.xyz", "https://bit.ly/abc", "http://exemple.com", "https://moi.github.io/paypal", "https://192.168.1.1", "https://exemple.com:8443", "https://exemple.com/a.dmg"]) assert.equal(lien.analyse(s).level, "attention", s);
    },
    "lien : pas d'alerte sur des sites ordinaires": () => {
        for (const s of ["https://www.paypal.com/fr", "https://accounts.google.com/x", "https://mail.google.com", "https://www.amazon.fr/dp/1", "https://gitlab.com", "https://www.lemonde.fr", "https://fr.wikipedia.org/wiki/PayPal", "https://news.ycombinator.com", "https://www.impots.gouv.fr", "https://login.microsoftonline.com", "https://github.com/a/b", "exemple.com", "https://www.bbc.co.uk", "https://apply.com", "https://discord.gg/x", "https://claude.ai"]) assert.equal(lien.analyse(s).level, "info", s);
    },
    "lien : le vrai domaine est mis en évidence": () => {
        const cut = s => { const r = lien.analyse(s); return [r.before, r.domain, r.after]; };
        assert.deepEqual(cut("https://paypal.com.exemple.net/a?b=1"), ["https://paypal.com.", "exemple.net", "/a?b=1"]);
        assert.deepEqual(cut("https://moi.github.io/x"), ["https://", "moi.github.io", "/x"]);
        assert.deepEqual(cut("https://a.b.co.uk:81/"), ["https://a.", "b.co.uk", ":81/"]);
        assert.deepEqual(cut("https://www.caf\u00e9.fr/"), ["https://www.", "caf\u00e9.fr", "/"]);
    },
    "lien : adresse cachée, suivi, formes désamorcées": () => {
        assert.deepEqual(lien.analyse("https://www.google.com/url?q=https%3A%2F%2Fexemple.net%2Fa&sa=D").inside, ["https://exemple.net/a"]);
        assert.equal(lien.analyse("https://exemple.com/?id=3&utm_source=x&fbclid=y").clean, "https://exemple.com/?id=3");
        assert.equal(lien.analyse("https://exemple.com/?id=3").clean, null);
        assert.equal(lien.analyse("hxxps://exemple[.]com/a").url, "https://exemple.com/a");
        assert.equal(lien.analyse("<https://exemple.com/>").domain, "exemple.com");
    },
    "lien : ni site ni adresse": () => { for (const s of ["bonjour", "deux mots.fr ici", "javascript:void(0)", "mailto:a@b.fr", "http://"]) assert.ok(lien.analyse(s).error, s); assert.equal(lien.analyse("  "), null); },
    "lien : punycode décodé": () => assert.deepEqual(["xn--caf-dma", "xn--mnchen-3ya", "xn--fiqs8s", "normal", "xn--\u00e9"].map(lien.unicode), ["caf\u00e9", "m\u00fcnchen", "\u4e2d\u56fd", "normal", "xn--\u00e9"]),
    "lien : une apostrophe ne sort pas du texte de la commande": () => assert.ok(lien.command("https://exemple.com/l'essai").includes("'https://exemple.com/l'\\''essai' |")),
    "encoder ne plante pas sur un caractère coupé": () => assert.ok(outils.encode("\ud800").rows[1][1])
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) try { await run(); console.log("ok  " + name); } catch (e) { failed++; console.log("RATÉ  " + name + "\n" + e.message); }
process.exit(failed ? 1 : 0);

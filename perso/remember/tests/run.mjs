// Teste où les notes sont rangées. Usage : node run.mjs
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const notes = vm.runInThisContext(readFileSync(new URL("../extension/notes.js", import.meta.url), "utf8") + ";notes");
const page = url => notes.keys(url).page;
const tests = {
    "la même page malgré www, suivi, ancre et barre finale": () => {
        for (const url of ["https://www.example.com/offre/?id=3&utm_source=x", "https://example.com/offre?id=3#haut", "https://example.com/offre?sesskey=abc&id=3"]) assert.equal(page(url), "page:example.com/offre?id=3");
    },
    "deux offres différentes ont deux notes": () => assert.notEqual(page("https://example.com/offre?id=3"), page("https://example.com/offre?id=4")),
    "une adresse portée par l'ancre est gardée": () => assert.notEqual(page("https://example.com/#/a"), page("https://example.com/#/b")),
    "deux serveurs locaux ne se mélangent pas": () => assert.notEqual(notes.keys("http://localhost:3000/").site, notes.keys("http://localhost:8000/").site),
    "pas de note hors du web": () => assert.deepEqual(["chrome://newtab/", "file:///a", ""].map(notes.keys), [null, null, null]),
    "la fenêtre s'ouvre sur la bonne note": () => {
        const k = notes.keys("https://example.com/offre"), home = notes.keys("https://example.com/");
        assert.deepEqual([notes.scope(k, {}), notes.scope(home, {}), notes.scope(k, {[k.site]: {}}), notes.scope(k, {[k.site]: {}, [k.page]: {}})], ["page", "site", "site", "page"]);
    },
    "liste : la plus récente d'abord": () => assert.deepEqual(notes.list({"site:a": {text: "1", at: 1}, "page:b/": {text: "2", at: 2}, autre: 3}).map(n => n.key), ["page:b/", "site:a"])
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) try { run(); console.log("ok  " + name); } catch (e) { failed++; console.log("NON " + name + "\n" + e.message); }
process.exit(failed ? 1 : 0);

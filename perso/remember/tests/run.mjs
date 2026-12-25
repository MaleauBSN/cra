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
    "liste : la plus récente d'abord": () => assert.deepEqual(notes.list({"site:a": {text: "1", at: 1}, "page:b/": {text: "2", at: 2}, autre: 3}).map(n => n.key), ["page:b/", "site:a"]),
    "les notes de la version 1.0 restent dans la liste": () => assert.deepEqual(notes.list({"site:a": {text: "ancienne", title: "a", url: "https://a", at: 1, folded: true}}).map(n => n.text), ["ancienne"]),
    "liste : l'urgent d'abord, puis les dates, puis le reste": () => {
        const all = {"site:a": {text: "1", at: 9}, "site:b": {text: "2", at: 1, due: "2027-01-10"}, "site:c": {tag: "Stage", at: 1, due: "2026-12-20"}, "site:d": {text: "", at: 5}};
        assert.deepEqual(notes.list(all).map(n => n.key), ["site:c", "site:b", "site:a"]);
        assert.deepEqual(notes.list(all, "Stage").map(n => n.key), ["site:c"]);
    },
    "un rappel sonne le jour même et après, pas avant": () => assert.deepEqual(["2026-12-24", "2026-12-25", "2026-12-26", undefined].map(due => notes.isDue({due}, "2026-12-25")), [true, true, false, false]),
    "dates en clair": () => assert.deepEqual(["2026-12-22", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-05", "2027-01-01"].map(d => notes.when(d, "2026-12-25")),
        ["Depuis 3 jours", "Depuis hier", "Aujourd’hui", "Demain", "31 décembre", "5 janvier 2027", "1er janvier 2027"]),
    "le jour est celui du Mac, même tard le soir et en fin de mois": () => assert.deepEqual([notes.day(new Date(2026, 11, 25, 23, 59)), notes.day(new Date(2026, 11, 31, 1), 1)], ["2026-12-25", "2027-01-01"])
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) try { run(); console.log("ok  " + name); } catch (e) { failed++; console.log("NON " + name + "\n" + e.message); }
process.exit(failed ? 1 : 0);

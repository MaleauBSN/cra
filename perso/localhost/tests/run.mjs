// Exécute le plugin dans le vrai CraPluginHost contre de vrais serveurs HTTP. Chaque port du plugin est redirigé vers
// un serveur de test éphémère : les vrais ports de la machine ne sont ni occupés ni lus. Usage : node run.mjs <CraPluginHost>
import {spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {createServer, request} from "node:http";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
const script = readFileSync(new URL("../plugin/main.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../plugin/manifest.json", import.meta.url), "utf8"));
const open = [];
function serve(handler) {
    return new Promise(ok => { const s = createServer(handler); open.push(s); s.listen(0, "127.0.0.1", () => ok(s.address().port)); });
}
const html = (title, status = 200) => (_, r) => { r.writeHead(status, {"content-type": "text/html"}); r.end(`<html><head><title>${title}</title></head></html>`); };
// Comme Cra : statut 0 sans réponse, et 401 pour une redirection hors des origines du manifest.
function get(url, map) {
    return new Promise(ok => {
        const target = map[new URL(url).port];
        if (!target) return ok({status: 0, url, body: ""});
        if (target === "bloqué") return setTimeout(() => ok({status: 0, url, body: ""}), 16000);
        request({host: "127.0.0.1", port: target}, r => {
            let body = ""; r.setEncoding("utf8"); r.on("data", d => body += d);
            r.on("end", () => ok(r.statusCode >= 300 && r.statusCode < 400 ? {status: 401, url, body: ""} : {status: r.statusCode, url, body}));
        }).on("error", () => ok({status: 0, url, body: ""})).end();
    });
}
function call(method, input, map = {}) {
    return new Promise((ok, no) => {
        const p = spawn(process.argv[2]), asked = [];
        createInterface({input: p.stdout}).on("line", async line => {
            const m = JSON.parse(line);
            if (m.type === "fetch") {
                const {url} = JSON.parse(m.request); asked.push(new URL(url).port);
                assert.ok(manifest.sessionOrigins.includes(new URL(url).origin), url);
                p.stdin.write(JSON.stringify(await get(url, map)) + "\n");
            } else m.type === "result" ? ok({value: JSON.parse(m.json), asked}) : no(new Error(m.message));
        });
        p.on("error", no);
        p.stdin.write(JSON.stringify({script, method, input}) + "\n");
    });
}
const input = state => ({settings: {}, filters: [], state: state ?? {}});
const titles = r => r.value.items.map(i => i.title);
const tests = {
    "les ports du plugin et du manifest sont les mêmes": async () => {
        const {asked} = await call("refresh", input());
        assert.deepEqual(asked.map(p => "http://localhost:" + p), manifest.sessionOrigins);
    },
    "aucun serveur : dossier vide, sans erreur": async () => assert.deepEqual(titles(await call("refresh", input())), []),
    "serveurs en marche, en erreur, sans titre ou qui redirigent": async () => {
        const map = {
            3000: await serve(html("Mon &amp; site\n  perso")), 8465: await serve(html("Oups", 500)),
            8080: await serve((_, r) => { r.writeHead(200); r.end("{}"); }),
            5173: await serve((_, r) => { r.writeHead(302, {location: "https://auth.example.com/"}); r.end(); })
        };
        const r = await call("refresh", input(), map);
        assert.deepEqual(titles(r), ["Mon & site perso · 3000", "Serveur local · 5173", "Serveur local · 8080", "⚠ Oups · 8465"]);
        assert.equal(r.value.items[0].url, "http://localhost:3000/.");
        assert.equal(new Set(r.value.items.map(i => i.url)).size, 4);
    },
    "un serveur arrêté est annoncé une fois, puis disparaît, et revient s'il redémarre": async () => {
        const map = {3000: await serve(html("A"))};
        const running = await call("refresh", input(), map);
        const stopped = await call("refresh", input(running.value.state));
        assert.deepEqual(titles(stopped), ["Arrêté : A · 3000"]);
        assert.deepEqual(titles(await call("refresh", input(stopped.value.state))), []);
        assert.deepEqual(titles(await call("refresh", input(stopped.value.state), map)), ["A · 3000"]);
    },
    "un serveur bloqué n'emporte pas les autres": async () => {
        const site = await serve(html("Site")), saved = {serveurs: JSON.stringify({8080: {title: "Connu"}})};
        const first = await call("refresh", input(saved), {3000: "bloqué", 5173: site});
        assert.deepEqual(titles(first), ["Serveur local · 3000", "Connu · 8080"]);
        const next = await call("refresh", input(first.value.state), {3000: "bloqué", 5173: site});
        assert.equal(next.asked.at(-1), "3000");
        assert.deepEqual(titles(next), ["Serveur local · 3000", "Site · 5173", "Arrêté : Connu · 8080"]);
    },
    "actualise à l'ouverture d'un serveur, pas en naviguant dedans": async () => {
        const after = async (url, previousURL) => (await call("pageChanged", {...input(), url, previousURL})).value.refreshAfter;
        assert.deepEqual(await after("http://localhost:3000/a", "https://example.com/"), [2]);
        assert.deepEqual(await after("http://localhost:3000/b", "http://localhost:3000/a"), []);
        assert.deepEqual(await after("https://example.com/", "http://localhost:3000/a"), []);
    },
    "description et textes": async () => { await call("describe", {}); assert.ok((await call("signIn", input())).value.emptyText); }
};
const results = await Promise.allSettled(Object.values(tests).map(t => t()));
results.forEach((r, i) => console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(tests)[i], r.reason?.message ?? ""));
open.forEach(s => s.close());
process.exit(results.some(r => r.status === "rejected") ? 1 : 0);

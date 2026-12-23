// Exécute le plugin dans le vrai CraPluginHost avec des sites inventés. Usage : node run.mjs <CraPluginHost>
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
import {manifest, read, script} from "../generer.mjs";
import {fileURLToPath} from "node:url";
const A = "https://a.example.com/", B = "https://b.example.com/", C = "https://c.example.com/status";
const sites = [{nom: "A", url: A, groupe: "G1"}, {nom: "B", url: B, groupe: "G1"}, {nom: "C", url: C, groupe: "G2"}];
const wait = ms => new Promise(ok => setTimeout(ok, ms));
// answers : par adresse, un statut, une liste de statuts successifs, ou {status, delay}.
function call(method, input, answers = {}) {
    return new Promise((ok, no) => {
        const p = spawn(process.argv[2]), asked = [];
        createInterface({input: p.stdout}).on("line", async line => {
            const m = JSON.parse(line);
            if (m.type !== "fetch") return m.type === "result" ? ok({value: JSON.parse(m.json), asked}) : no(new Error(m.message));
            const {url} = JSON.parse(m.request), nth = asked.filter(u => u === url).length; asked.push(url);
            const answer = answers[url] ?? 200, one = Array.isArray(answer) ? answer[Math.min(nth, answer.length - 1)] : answer;
            if (one.delay) await wait(one.delay);
            p.stdin.write(JSON.stringify({status: one.status ?? one, url, body: ""}) + "\n");
        });
        p.on("error", no);
        p.stdin.write(JSON.stringify({script: script(sites), method, input}) + "\n");
    });
}
const input = (state = {}, filters = ["down"]) => ({settings: {}, filters, state});
const titles = r => r.value.items.map(i => i.title);
const tests = {
    "tout répond : dossier vide, une requête par site": async () => {
        const r = await call("refresh", input(), {[A]: 401, [B]: 403, [C]: 404});
        assert.deepEqual(titles(r), []);
        assert.deepEqual(r.asked, [A, B, C]);
    },
    "panne annoncée, heure gardée, retour annoncé une fois": async () => {
        const first = await call("refresh", input(), {[A]: 0, [C]: 502});
        assert.deepEqual(titles(first), ["🔴 A", "🔴 C"]);
        assert.equal(first.value.items[0].subtitle, "Ne répond pas, à l'instant");
        assert.equal(first.value.items[1].subtitle, "Erreur 502, à l'instant");
        assert.deepEqual(first.value.items.map(i => i.url), [A + ".", C]);
        const since = r => JSON.parse(r.value.state.sites)[A].since;
        const second = await call("refresh", input(first.value.state), {[A]: 0});
        assert.equal(since(second), since(first));
        assert.deepEqual(titles(second), ["🔴 A", "✅ C"]);
        const third = await call("refresh", input(second.value.state));
        assert.deepEqual(titles(third), ["✅ A"]);
        assert.deepEqual(titles(await call("refresh", input(third.value.state))), []);
    },
    "la durée de la panne": async () => {
        for (const [minutes, text] of [[12, "depuis 12 min"], [150, "depuis 2 h"], [4000, "depuis 2 jours"]]) {
            const old = {sites: JSON.stringify({[A]: {status: 0, down: true, since: Date.now() - minutes * 60000, at: 1}})};
            assert.equal((await call("refresh", input(old), {[A]: 0})).value.items[0].subtitle, "Ne répond pas, " + text);
        }
    },
    "une coupure brève n'est pas une panne": async () => {
        const r = await call("refresh", input(), {[A]: [0, 200]});
        assert.deepEqual(titles(r), []);
        assert.equal(r.asked.length, 4);
    },
    "Mac hors ligne : erreur de connexion, pas de panne générale": async () => {
        await assert.rejects(call("refresh", input(), {[A]: 0, [B]: 0, [C]: 0}), e => e.message.includes("network"));
    },
    "sites qui répondent, sur demande": async () => {
        assert.deepEqual(titles(await call("refresh", input({}, ["down", "up"]), {[A]: 0, [B]: 403})), ["🔴 A", "🔒 B", "🟢 C"]);
        assert.deepEqual(titles(await call("refresh", input({}, ["up"]), {[A]: 0})), ["🟢 B", "🟢 C"]);
    },
    "un site bloqué laisse sa place aux autres au passage suivant": async () => {
        const blocked = {[A]: {status: 0, delay: 9500}};
        const first = await call("refresh", input(), {...blocked, [B]: 500});
        assert.deepEqual(first.asked, [A]);
        const next = await call("refresh", input(first.value.state), {...blocked, [B]: 500});
        assert.deepEqual(next.asked, [B, B, C, A]);
        assert.deepEqual(titles(next), ["🔴 A", "🔴 B"]);
    },
    "ouvrir un site en panne le revérifie": async () => {
        const state = {sites: JSON.stringify({[A]: {down: true}})};
        const after = async (url, previousURL) => (await call("pageChanged", {...input(state), url, previousURL})).value.refreshAfter;
        assert.deepEqual(await after(A, B), [2]);
        assert.deepEqual(await after(A + "x", A), []);
        assert.deepEqual(await after(B, A), []);
    },
    "exemple, manifest et textes": async () => {
        const example = read(fileURLToPath(new URL("../sites.example.json", import.meta.url)));
        assert.deepEqual(manifest(example).sessionOrigins, ["https://www.example.com", "https://dashboard.example.com"]);
        await call("describe", {});
        assert.equal((await call("signIn", input())).value.emptyText, "Tout répond");
    }
};
const results = await Promise.allSettled(Object.values(tests).map(t => t()));
results.forEach((r, i) => console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(tests)[i], r.reason?.message ?? ""));
process.exit(results.some(r => r.status === "rejected") ? 1 : 0);

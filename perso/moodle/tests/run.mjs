// Exécute le plugin dans le vrai CraPluginHost (JavaScriptCore, bac à sable). Usage : node run.mjs <CraPluginHost>
import {spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
const script = readFileSync(new URL("../plugin/main.js", import.meta.url), "utf8");
const S = "https://moodle.uqac.ca", CAL = S + "/calendar/view.php?view=upcoming&lookahead=30";
function call(method, input, answer) {
    return new Promise((ok, no) => {
        const p = spawn(process.argv[2]), asked = [];
        createInterface({input: p.stdout}).on("line", line => {
            const m = JSON.parse(line);
            if (m.type === "fetch") { const r = JSON.parse(m.request); asked.push(r.url);
                p.stdin.write(JSON.stringify({status: 200, url: r.url, body: "", ...(typeof answer === "function" ? answer(r.url) : answer)}) + "\n"); }
            else m.type === "result" ? ok({value: JSON.parse(m.json), asked}) : no(new Error(m.message));
        });
        p.on("error", no);
        p.stdin.write(JSON.stringify({script, method, input}) + "\n");
    });
}
const ev = e => `<div data-type="event" data-course-id="${e.c ?? ""}" data-event-id="${e.id}" class="event mt-3" data-event-component="${e.comp ?? ""}" data-event-eventtype="${e.type}" data-eventtype-x="1" data-event-title="t" data-event-count="">
<div class="card rounded"><div class="box card-header clearfix"><div class="d-inline-block"><h3 class="name d-inline-block">${e.name}</h3></div></div>
<div class="description card-body"><div class="row"><div class="col-1"><i class="icon"></i></div><div class="col-11"><a href="${S}/calendar/view.php?view=day&amp;time=${e.t}">${e.day}</a>, ${e.hour ?? "23:59"}</div></div>
${e.desc ? `<div class="row mt-1"><div class="description-content col-11">${e.desc}</div></div>` : ""}
${e.c ? `<div class="row mt-1"><div class="col-11"><a href="${S}/course/view.php?id=${e.c}">${e.course}</a></div></div>` : ""}</div>
${e.link ? `<div class="card-footer text-end"><a href="${e.link}" class="card-link">Go</a></div>` : ""}</div></div>`;
const page = list => `<html><body><div class="calendarwrapper" data-view="upcoming"><div class="eventlist my-1">${list.map(ev).join("\n")}</div></div><div class="card-footer-x"></div></body></html>`;
const events = [
    {id: 1, name: "TP1 &amp; rapport doit &ecirc;tre rendu", comp: "mod_assign", type: "due", c: 42, course: "8INF000 R&eacute;seaux", day: "vendredi, 9 janvier", t: 1767934740, desc: "<p>Voir <a href='x'>ici</a></p>", link: `${S}/mod/assign/view.php?id=7&amp;action=editsubmission`},
    {id: 2, name: "Quiz ouvre", comp: "mod_quiz", type: "open", c: 42, course: "8INF000 R&eacute;seaux", day: "Demain", t: 1767934741, link: `${S}/mod/quiz/view.php?id=8`},
    {id: 3, name: "Quiz ferme", comp: "mod_quiz", type: "close", c: 42, course: "8INF000 R&eacute;seaux", day: "samedi, 10 janvier", hour: "18:00", t: 1767934742, link: `${S}/mod/quiz/view.php?id=8`},
    {id: 4, name: "Mon rappel", type: "user", day: "Demain", t: 1767934743}
];
const input = (o = {}) => ({settings: {server: S}, filters: ["due", "other"], state: {}, ...o});
const refused = (code, answer) => assert.rejects(call("refresh", input(), answer), e => e.message.includes(code));
const tests = {
    "échéances, dates courtes, cours et adresses": async () => {
        const {value, asked} = await call("refresh", input(), {body: page(events)});
        assert.deepEqual(asked, [CAL, S + "/mod/assign/view.php?id=7"]);
        assert.deepEqual(value.items.map(i => i.title), ["ven. 9 janv. · TP1 & rapport", "sam. 10 janv., 18:00 · Quiz ferme", "Demain · Mon rappel"]);
        assert.equal(value.items[0].url, S + "/mod/assign/view.php?id=7");
        assert.equal(value.items[0].group, "8INF000 Réseaux");
        assert.equal(value.items[2].url, S + "/calendar/view.php?view=day&time=1767934743#event_4");
    },
    "deux événements d'une activité gardent des adresses uniques": async () => {
        const {value} = await call("refresh", input({filters: ["due", "open", "other"]}), {body: page(events)});
        assert.equal(value.items.length, 4);
        assert.equal(new Set(value.items.map(i => i.url)).size, 4);
    },
    "devoir remis coché, puis relu seulement après une visite": async () => {
        const site = status => url => url.includes("/mod/assign/") ? {body: `<td class="${status} cell c1 lastcol" style="">x</td>`} : {body: page(events)};
        const first = await call("refresh", input(), site("submissionstatussubmitted"));
        assert.deepEqual(first.asked, [CAL, S + "/mod/assign/view.php?id=7"]);
        assert.deepEqual(first.value.items.map(i => i.title.startsWith("✓ ")), [true, false, false]);
        const again = await call("refresh", input({state: first.value.state}), site("x"));
        assert.deepEqual(again.asked, [CAL]);
        assert.ok(again.value.items[0].title.startsWith("✓ ven. 9 janv. · TP1"));
        const visit = await call("pageChanged", {...input({state: first.value.state}), url: S + "/mod/assign/view.php?id=7&action=view", previousURL: S + "/my/"});
        const removed = await call("refresh", input({state: visit.value.state}), site("submissionstatusnew"));
        assert.equal(removed.asked.length, 2);
        assert.ok(removed.value.items[0].title.startsWith("ven."));
        const broken = await call("refresh", input({state: visit.value.state}), url => url.includes("/mod/assign/") ? {status: 500} : {body: page(events)});
        assert.ok(broken.value.items[0].title.startsWith("✓ "));
    },
    "brouillon non coché, 10 lectures au plus": async () => {
        const many = Array.from({length: 14}, (_, i) => ({...events[0], id: 100 + i, link: `${S}/mod/assign/view.php?id=${100 + i}`}));
        const {value, asked} = await call("refresh", input(), url => ({body: url.includes("/mod/assign/") ? '<td class="submissionstatusdraft cell">x</td>' : page(many)}));
        assert.equal(asked.length, 11);
        assert.ok(value.items.length === 14 && value.items.every(i => !i.title.startsWith("✓")));
    },
    "période choisie": async () => {
        const {asked} = await call("refresh", input({settings: {server: S + "/my/", lookahead: "7"}}), {body: page([])});
        assert.deepEqual(asked, [CAL.replace("30", "7")]);
    },
    "calendrier vide": async () => assert.deepEqual((await call("refresh", input(), {body: page([])})).value.items, []),
    "session expirée": () => refused("notSignedIn", {url: S + "/login/index.php"}),
    "connexion externe": () => refused("notSignedIn", {url: "https://login.example.com/"}),
    "page modifiée": () => refused("unexpectedPage", {body: "<html></html>"}),
    "hors ligne": () => refused("network", {status: 0}),
    "description et connexion": async () => {
        await call("describe", {});
        assert.equal((await call("signIn", input())).value.url, S + "/login/index.php");
        assert.equal((await call("pageChanged", {...input(), url: S + "/login/index.php"})).value.checkSignIn, false);
        assert.equal((await call("pageChanged", {...input(), url: S + "/my/"})).value.checkSignIn, true);
    }
};
const results = await Promise.allSettled(Object.values(tests).map(t => t()));
results.forEach((r, i) => console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(tests)[i], r.reason?.message ?? ""));
process.exit(results.some(r => r.status === "rejected") ? 1 : 0);

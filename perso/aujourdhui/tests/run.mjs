// Exécute le plugin dans le vrai CraPluginHost (JavaScriptCore, bac à sable). Usage : node run.mjs <CraPluginHost>
// L'agenda, les cours et les devoirs sont inventés ; l'heure est fixée par chaque test.
import {spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
const source = readFileSync(new URL("../plugin/main.js", import.meta.url), "utf8");
const M = "https://moodle.uqac.ca", ICS = "https://calendar.google.com/calendar/ical/a%40example.com/private-0/basic.ics";
const UPCOMING = M + "/calendar/view.php?view=upcoming&lookahead=7";
function call(method, input, now, answer) {
    return new Promise((ok, no) => {
        const p = spawn(process.argv[2]), asked = [];
        createInterface({input: p.stdout}).on("line", line => {
            const m = JSON.parse(line);
            if (m.type === "fetch") { const r = JSON.parse(m.request); asked.push(r.url);
                p.stdin.write(JSON.stringify({status: 200, url: r.url, body: "", ...answer(r.url)}) + "\n"); }
            else m.type === "result" ? ok({value: JSON.parse(m.json), asked}) : no(new Error(m.message));
        });
        p.on("error", no);
        p.stdin.write(JSON.stringify({script: `Date.now = () => ${Date.parse(now)};\n${source}`, method, input}) + "\n");
    });
}
const ZONE = `BEGIN:VTIMEZONE\r\nTZID:America/Toronto\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nTZNAME:EDT\r\nDTSTART:19700308T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nTZNAME:EST\r\nDTSTART:19701101T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n`;
const event = lines => `BEGIN:VEVENT\r\n${lines.join("\r\n")}\r\nBEGIN:VALARM\r\nDESCRIPTION:Rappel\r\nTRIGGER:-P0DT0H30M0S\r\nEND:VALARM\r\nEND:VEVENT\r\n`;
const agenda = (events, zone = ZONE) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-TIMEZONE:America/Toronto\r\n${zone}${events.map(event).join("")}END:VCALENDAR\r\n`;
const T = "TZID=America/Toronto:";
// Un cours chaque mardi à 16 h, de septembre à décembre 2026.
const course = ["UID:cours@google.com", `DTSTART;${T}20260901T160000`, `DTEND;${T}20260901T184500`, "RRULE:FREQ=WEEKLY;UNTIL=20261216T045959Z;BYDAY=TU",
    `EXDATE;${T}20261020T160000`, "LOCATION:P1-0001\\, UQAC", "SUMMARY:8INF000-11 - Réseaux\\; théo", " rie", "STATUS:CONFIRMED"];
const task = (id, name, t) => `<div data-type="event" data-course-id="42" data-event-id="${id}" class="event" data-event-component="mod_assign" data-event-eventtype="due" data-event-title="t"><h3 class="name">${name} doit &ecirc;tre rendu</h3><div class="col-11"><a href="${M}/calendar/view.php?view=day&amp;time=${Date.parse(t) / 1000}">x</a>, 23:59</div><div class="col-11"><a href="${M}/course/view.php?id=42">8INF000 R&eacute;seaux</a></div><div class="card-footer"><a href="${M}/mod/assign/view.php?id=${id}&amp;action=editsubmission">Go</a></div></div>`;
const site = ({events = [], zone, tasks = [], sent = [], moodle, google} = {}) => url =>
    url === ICS ? google ?? {body: agenda(events, zone)} :
    url === UPCOMING ? moodle ?? {body: `<div data-view="upcoming">${tasks.join("")}</div>`} :
    {body: `<td class="${sent.some(id => url.endsWith("id=" + id)) ? "submissionstatussubmitted" : "submissionstatusnew"} cell">x</td>`};
const input = (o = {}) => ({settings: {agenda: ICS}, filters: ["agenda", "devoirs"], state: {}, ...o});
const titles = async (now, world, o) => (await call("refresh", input(o), now, site(world))).value.items.map(i => i.title);
const tests = {
    "un cours du jour : heure, local et nom, sans le sigle": async () => {
        const {value, asked} = await call("refresh", input(), "2026-11-17T15:00:00Z", site({events: [course]}));
        assert.deepEqual(asked, [ICS, UPCOMING]);
        assert.deepEqual(value.items.map(i => [i.title, i.subtitle]), [["16 h · P1-0001 · Réseaux; théorie", "P1-0001, UQAC · jusqu’à 18 h 45"]]);
        assert.ok(value.items[0].url.startsWith("https://calendar.google.com/calendar/u/0/r/day/2026/11/17#"));
    },
    "même heure locale avant et après le changement d'heure": async () => {
        for (const day of ["2026-10-27", "2026-11-03"]) assert.deepEqual(await titles(day + "T14:00:00Z", {events: [course]}), ["16 h · P1-0001 · Réseaux; théorie"]);
    },
    "fuseau absent du fichier": async () => assert.deepEqual(await titles("2026-10-27T14:00:00Z", {events: [["UID:a", "DTSTART:20261027T200000Z", "DTEND:20261027T210000Z", "SUMMARY:Appel"]], zone: ""}), ["16 h · Appel"]),
    "en cours, puis retiré à la fin": async () => {
        assert.deepEqual(await titles("2026-11-17T22:00:00Z", {events: [course]}), ["Jusqu’à 18 h 45 · P1-0001 · Réseaux; théorie"]);
        assert.deepEqual(await titles("2026-11-17T23:45:00Z", {events: [course]}), []);
    },
    "jour annulé, fin de session et mauvais jour": async () => {
        for (const day of ["2026-10-20", "2026-12-22", "2026-11-18", "2026-08-25"]) assert.deepEqual(await titles(day + "T14:00:00Z", {events: [course]}), []);
    },
    "séance déplacée : la nouvelle heure seulement": async () => {
        const moved = ["UID:cours@google.com", `RECURRENCE-ID;${T}20261117T160000`, `DTSTART;${T}20261117T190000`, `DTEND;${T}20261117T200000`, "SUMMARY:Réseaux (déplacé)"];
        assert.deepEqual(await titles("2026-11-17T14:00:00Z", {events: [course, moved]}), ["19 h · Réseaux (déplacé)"]);
        const gone = ["UID:cours@google.com", `RECURRENCE-ID;${T}20261117T160000`, `DTSTART;${T}20261117T160000`, "STATUS:CANCELLED", "SUMMARY:x"];
        assert.deepEqual(await titles("2026-11-17T14:00:00Z", {events: [course, gone]}), []);
    },
    "lendemain montré une fois la journée finie, soirée à Montréal comprise": async () => {
        const evening = ["UID:b", "DTSTART:20261117T000000Z", "DTEND:20261117T020000Z", "SUMMARY:Souper"];
        assert.deepEqual(await titles("2026-11-16T15:00:00Z", {events: [course, evening]}), ["19 h · Souper"]);
        assert.deepEqual(await titles("2026-11-17T02:30:00Z", {events: [course, evening]}), ["Demain 16 h · P1-0001 · Réseaux; théorie"]);
    },
    "journée entière et événement sur plusieurs jours": async () => {
        const events = [["UID:c", "DTSTART;VALUE=DATE:20261116", "DTEND;VALUE=DATE:20261119", "SUMMARY:Congrès"], ["UID:d", "DTSTART;VALUE=DATE:20261116", "DTEND;VALUE=DATE:20261117", "SUMMARY:Fini"], course];
        assert.deepEqual(await titles("2026-11-17T15:00:00Z", {events}), ["Toute la journée · Congrès", "16 h · P1-0001 · Réseaux; théorie"]);
    },
    "répétitions : toutes les deux semaines, nombre limité, mensuel, dernier vendredi, chaque année": async () => {
        const rule = (start, value) => ["UID:r", `DTSTART;${T}${start}T100000`, `DTEND;${T}${start}T110000`, "RRULE:" + value, "SUMMARY:R"];
        const on = async (event, day) => (await titles(day + "T12:00:00Z", {events: [event]})).includes("10 h · R");
        const cases = [["20261103", "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH", {"2026-11-05": true, "2026-11-10": false, "2026-11-17": true, "2026-11-19": true}],
            ["20261103", "FREQ=DAILY;COUNT=3", {"2026-11-05": true, "2026-11-06": false}],
            ["20260930", "FREQ=MONTHLY", {"2026-10-30": true, "2026-10-31": false}],
            ["20260130", "FREQ=MONTHLY;BYDAY=-1FR", {"2026-11-27": true, "2026-11-20": false}],
            ["20260112", "FREQ=MONTHLY;BYDAY=2MO", {"2026-11-09": true, "2026-11-16": false}],
            ["20200229", "FREQ=YEARLY", {"2027-02-28": false, "2028-02-29": true}]];
        for (const [start, value, days] of cases) for (const [day, expected] of Object.entries(days)) assert.equal(await on(rule(start, value), day), expected, value + " " + day);
    },
    "devoirs non remis des 3 prochains jours": async () => {
        const tasks = [task(1, "TP1", "2026-11-17T23:00:00Z"), task(2, "TP2", "2026-11-19T04:59:00Z"), task(3, "TP3", "2026-11-20T17:00:00Z"), task(4, "Remis", "2026-11-18T17:00:00Z"), task(5, "Loin", "2026-11-22T17:00:00Z")];
        const world = {events: [course], tasks, sent: [4]};
        const {value, asked} = await call("refresh", input(), "2026-11-17T15:00:00Z", site(world));
        assert.deepEqual(value.items.map(i => i.title), ["16 h · P1-0001 · Réseaux; théorie", "À rendre aujourd’hui 18 h · TP1", "À rendre demain · TP2", "À rendre vendredi 12 h · TP3"]);
        assert.equal(value.items[1].url, M + "/mod/assign/view.php?id=1");
        assert.equal(value.items[1].subtitle, "8INF000 Réseaux");
        assert.equal(asked.length, 6);
        assert.equal((await call("refresh", input({state: value.state}), "2026-11-17T15:10:00Z", site(world))).asked.length, 2, "statuts retenus 25 minutes");
        const visit = await call("pageChanged", {...input({state: value.state}), url: M + "/mod/assign/view.php?id=1&action=view", previousURL: ""}, "2026-11-17T15:11:00Z", site());
        assert.deepEqual(visit.value.refreshAfter, [2]);
        assert.deepEqual((await call("refresh", input({state: visit.value.state}), "2026-11-17T15:12:00Z", site({...world, sent: [1, 4]}))).value.items.map(i => i.title).filter(t => t.includes("TP1")), []);
    },
    "Moodle déconnecté ou en panne : l'agenda reste, les derniers devoirs aussi": async () => {
        const before = await call("refresh", input(), "2026-11-17T15:00:00Z", site({events: [course], tasks: [task(2, "TP2", "2026-11-19T04:59:00Z")]}));
        const out = await call("refresh", input({state: before.value.state}), "2026-11-17T16:00:00Z", site({events: [course], moodle: {url: M + "/login/index.php"}}));
        assert.equal(out.value.items.length, 2);
        assert.deepEqual(out.value.actions, [{title: "Se connecter à Moodle…", url: M + "/login/index.php"}]);
        assert.ok(out.value.warning.includes("Moodle"), "sans avertissement, Cra ne montre pas la clé");
        const down = await call("refresh", input({state: before.value.state}), "2026-11-17T16:00:00Z", site({events: [course], moodle: {status: 0}}));
        assert.equal(down.value.items.length, 2);
        assert.deepEqual([down.value.actions, down.value.warning], [[], undefined]);
        const later = await call("refresh", input({state: before.value.state}), "2026-11-19T15:00:00Z", site({moodle: {status: 500}}));
        assert.equal(later.value.items.length, 0, "un devoir dont l'heure est passée s'en va");
    },
    "agenda illisible : jamais une journée vide": async () => {
        for (const [google, code] of [[{status: 0}, "network"], [{status: 404}, "unexpectedPage"], [{body: "<html></html>"}, "unexpectedPage"], [{status: 429}, "rateLimited"]]) {
            await assert.rejects(call("refresh", input(), "2026-11-17T15:00:00Z", site({google})), e => e.message.includes(code));
        }
    },
    "adresse publique collée à la place de la secrète : le dossier le dit": async () => {
        const text = async agenda => (await call("signIn", {settings: {agenda}}, "2026-11-17T15:00:00Z", site())).value.failureText;
        assert.match(await text("https://calendar.google.com/calendar/ical/a%40example.com/public/basic.ics"), /adresse publique/);
        assert.doesNotMatch(await text(ICS), /adresse publique/);
    },
    "filtres : une source décochée n'est pas lue": async () => {
        assert.deepEqual((await call("refresh", input({filters: ["devoirs"]}), "2026-11-17T15:00:00Z", site())).asked, [UPCOMING]);
        assert.deepEqual((await call("refresh", input({filters: ["agenda"]}), "2026-11-17T15:00:00Z", site())).asked, [ICS]);
    },
    "l'adresse secrète ne sort pas des réglages": async () => {
        const made = [await call("refresh", input(), "2026-11-17T15:00:00Z", site({events: [course]})), await call("signIn", input(), "2026-11-17T15:00:00Z", site())];
        assert.ok(!JSON.stringify(made.map(m => m.value)).includes("private-"));
    },
    "naviguer dans l'agenda ne relance rien": async () => {
        const {value} = await call("pageChanged", {...input(), url: "https://calendar.google.com/calendar/u/0/r/week", previousURL: ""}, "2026-11-17T15:00:00Z", site());
        assert.deepEqual([value.refreshAfter, value.checkSignIn], [[], false]);
    }
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
    try { await run(); console.log("ok   " + name); }
    catch (error) { failed++; console.error("ÉCHEC " + name + "\n" + error.message); }
}
console.log(failed ? failed + " échec(s)" : Object.keys(tests).length + " tests réussis");
process.exit(failed ? 1 : 0);

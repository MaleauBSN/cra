// Teste l'agenda de la page d'accueil. Usage : node run.mjs (l'agenda est inventé)
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const file = p => readFileSync(new URL(p, import.meta.url), "utf8");
const copy = file("../extension/calendrier.js"), original = file("../../aujourdhui/plugin/main.js"), agenda = file("../extension/agenda.js");
const part = original.slice(original.indexOf("// Les heures « murales »"), original.indexOf("function clock(wall)")).trimEnd();
function load(tz) {
    process.env.TZ = tz; new Date().getTimezoneOffset();
    // Seulement les calculs : l'affichage est essayé dans le navigateur.
    const code = agenda.slice(agenda.indexOf("const midnight"), agenda.indexOf("function element")) + agenda.slice(agenda.indexOf("const problems"), agenda.indexOf("async function read"));
    return vm.runInThisContext(`(() => {const shown = 4, ahead = 14;${copy}${code}return {eventsOf, dayToShow, problemWith};})()`);
}
const ics = events => "BEGIN:VCALENDAR\r\nX-WR-TIMEZONE:America/Toronto\r\n" + events.map(e => "BEGIN:VEVENT\r\n" + e.join("\r\n") + "\r\nEND:VEVENT\r\n").join("") + "END:VCALENDAR\r\n";
const course = ["UID:c", "DTSTART;TZID=America/Toronto:20260901T160000", "DTEND;TZID=America/Toronto:20260901T184500", "RRULE:FREQ=WEEKLY;BYDAY=TU", "SUMMARY:8INF000-11 - Réseaux", "LOCATION:P1-0001\\, UQAC"];
const whole = ["UID:w", "DTSTART;VALUE=DATE:20261225", "DTEND;VALUE=DATE:20261226", "SUMMARY:Noël"];
const dates = () => vm.runInThisContext(file("../extension/dates.js").replace("const dates =", "globalThis.dates ="));
const tests = {
    "l'autre heure, des deux côtés et au changement de jour": () => {
        const at = (tz, ...d) => { process.env.TZ = tz; new Date().getTimezoneOffset(); const {other, otherTime} = dates(); return Object.values(otherTime(new Date(...d), other(tz))); };
        assert.deepEqual(at("Europe/Paris", 2026, 11, 25, 9, 5), ["3 h 05 au Québec", "6 h de moins"]);
        assert.deepEqual(at("Europe/Paris", 2026, 11, 25, 3, 0), ["21 h 00 au Québec", "6 h de moins, encore jeudi"]);
        assert.deepEqual(at("America/Toronto", 2026, 11, 25, 20, 0), ["2 h 00 en France", "6 h de plus, déjà samedi"]);
        // Trois semaines par an, l'écart n'est que de cinq heures.
        assert.deepEqual(at("Europe/Paris", 2027, 2, 20, 12, 0), ["7 h 00 au Québec", "5 h de moins"]);
    },
    "comptes à rebours : le plus proche d'abord, sans les dates passées": () => assert.deepEqual(
        dates().countdowns([{name: "c", day: "2027-01-01"}, {name: "p", day: "2026-12-24"}, {name: "a", day: "2026-12-25"}, {name: "b", day: "2026-12-26"}], "2026-12-25").map(d => d.name + " " + d.left), ["a Aujourd’hui", "b Demain", "c Dans 7 jours"]),
    "la lecture iCal est la même que dans Aujourd'hui": () => assert.ok(copy.includes(part)),
    "un cours du Québec s'affiche à l'heure du Mac": () => {
        for (const [tz, h] of [["America/Toronto", 16], ["Europe/Paris", 22]]) {
            const {eventsOf, dayToShow} = load(tz), now = new Date(2026, 10, 17, 9), found = dayToShow(eventsOf(ics([course]), now), now);
            assert.deepEqual([found.n, found.rows.length, new Date(found.rows[0].start).getHours(), found.rows[0].title, found.rows[0].place], [0, 1, h, "Réseaux", "P1-0001"]);
        }
    },
    "une journée entière reste sur sa date dans les deux fuseaux": () => {
        for (const tz of ["America/Toronto", "Europe/Paris"]) {
            const {eventsOf, dayToShow} = load(tz), at = (d, h) => { const now = new Date(2026, 11, d, h); return dayToShow(eventsOf(ics([whole]), now), now)?.n; };
            assert.deepEqual([at(24, 23), at(25, 1), at(25, 23), at(26, 1)], [1, 0, 0, undefined], tz);
        }
    },
    "journée finie : le prochain jour occupé": () => {
        const {eventsOf, dayToShow} = load("America/Toronto"), now = new Date(2026, 10, 17, 19);
        assert.equal(dayToShow(eventsOf(ics([course]), now), now).n, 7);
    },
    "agenda vide": () => { const {eventsOf, dayToShow} = load("Europe/Paris"), now = new Date(2026, 11, 25, 9); assert.equal(dayToShow(eventsOf(ics([]), now), now), null); },
    "adresse publique, étrangère ou secrète": () => {
        const {problemWith} = load("Europe/Paris"), base = "https://calendar.google.com/calendar/ical/a%40example.com/";
        assert.deepEqual([base + "public/basic.ics", "https://example.com/basic.ics", base + "private-0/basic.ics"].map(problemWith), ["public", "address", null]);
    }
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) try { run(); console.log("ok  " + name); } catch (e) { failed++; console.log("NON " + name + "\n" + e.message); }
process.exit(failed ? 1 : 0);

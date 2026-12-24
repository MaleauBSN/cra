// Aujourd'hui : les cours et rendez-vous de Google Agenda, puis les devoirs Moodle à rendre bientôt.
// L'agenda vient de son adresse secrète iCal, gardée dans les réglages du dossier et jamais affichée. Moodle est lu
// avec la session du profil. L'hôte des plugins ne connaît aucun fuseau horaire : les heures locales sont calculées ici.
const moodle = "https://moodle.uqac.ca";
const minute = 60000, day = 86400000;
const presentation = {
    folderTitle: "Aujourd’hui",
    menuTitle: "Contenu",
    icon: "icon.svg",
    defaultRefreshInterval: 900,
    refreshIntervals: [300, 900, 1800, 3600],
    filters: [
        {id: "agenda", title: "Cours et rendez-vous", enabledByDefault: true},
        {id: "devoirs", title: "Devoirs à rendre", enabledByDefault: true}
    ],
    setup: {
        key: "agenda",
        title: "Ajouter le dossier Aujourd’hui",
        message: "Colle l’adresse secrète au format iCal de ton agenda : Google Agenda > Paramètres > ton agenda > Intégrer l’agenda. Elle contient « private », pas « public », et permet de lire tout ton agenda : ne la partage pas.",
        placeholder: "https://calendar.google.com/calendar/ical/…/basic.ics",
        defaultValue: "",
        invalidTitle: "Adresse invalide",
        invalidMessage: "Colle l’adresse secrète au format iCal, qui se termine par basic.ics."
    },
    statusMessages: {
        notSignedIn: "Google refuse cette adresse d’agenda",
        rateLimited: "Google demande de patienter",
        unexpectedPage: "Échec : vérifie l’adresse secrète iCal",
        network: "Échec : Google Agenda est injoignable"
    }
};

function fail(code) { throw new Error(code); }

// Les heures « murales » sont des nombres, comme si l'horloge locale était en temps universel.
function wallOf(text) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?/.exec(text);
    return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : NaN;
}
function dayOf(wall) { return Math.floor(wall / day) * day; }
function dateOf(wall) { const d = new Date(wall); return {y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay()}; }

// Lignes d'un fichier iCal : [{name, params, value}], les lignes repliées réunies.
function linesOf(body) {
    return body.replace(/\r?\n[ \t]/g, "").split(/\r?\n/).flatMap(line => {
        const m = /^([A-Z-]+)((?:;[^=:;]+=(?:"[^"]*"|[^;:]*))*):(.*)$/i.exec(line);
        if (!m) return [];
        const params = Object.fromEntries([...m[2].matchAll(/;([^=]+)=(?:"([^"]*)"|([^;]*))/g)].map(p => [p[1].toUpperCase(), p[2] ?? p[3]]));
        return [{name: m[1].toUpperCase(), params, value: m[3]}];
    });
}

function text(value) { return (value ?? "").replace(/\\([nN,;\\])/g, (_, c) => /n/i.test(c) ? " " : c).replace(/\s+/g, " ").trim(); }

function ruleOf(value) {
    const r = Object.fromEntries(value.split(";").map(part => part.split("=")));
    return {
        freq: r.FREQ, interval: Math.max(1, Number(r.INTERVAL ?? 1)), count: r.COUNT ? Number(r.COUNT) : null, until: r.UNTIL ?? null,
        days: (r.BYDAY ?? "").split(",").filter(Boolean).map(d => ({n: parseInt(d, 10) || 0, w: weekdays.indexOf(d.slice(-2))})),
        monthDays: (r.BYMONTHDAY ?? "").split(",").filter(Boolean).map(Number), months: (r.BYMONTH ?? "").split(",").filter(Boolean).map(Number),
        positions: (r.BYSETPOS ?? "").split(",").filter(Boolean).map(Number), weekStart: Math.max(0, weekdays.indexOf(r.WKST ?? "MO"))
    };
}
const weekdays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function daysIn(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }

// Les jours d'un mois que la règle retient, dans l'ordre.
function monthDates(rule, first, y, m) {
    const last = daysIn(y, m), kept = [];
    for (let d = 1; d <= last; d++) {
        const w = dateOf(Date.UTC(y, m, d)).w;
        const byDay = !rule.days.length || rule.days.some(({n, w: wanted}) => wanted === w && (!n || n === Math.ceil(d / 7) || n === -Math.ceil((last - d + 1) / 7)));
        const byDate = rule.monthDays.length ? rule.monthDays.some(n => n === d || n === d - last - 1) : rule.days.length > 0 || d === first.d;
        if (byDay && byDate) kept.push(d);
    }
    return rule.positions.length ? rule.positions.map(p => kept[p > 0 ? p - 1 : kept.length + p]).filter(Boolean) : kept;
}

function matches(rule, startDay, at) {
    if (at === startDay) return true;
    if (at < startDay) return false;
    const a = dateOf(startDay), b = dateOf(at);
    if (rule.freq !== "YEARLY" && rule.months.length && !rule.months.includes(b.m + 1)) return false;
    if (rule.freq === "DAILY") return (at - startDay) / day % rule.interval === 0 && (!rule.days.length || rule.days.some(d => d.w === b.w));
    if (rule.freq === "WEEKLY") {
        const week = (t, w) => t - (w - rule.weekStart + 7) % 7 * day;
        return (week(at, b.w) - week(startDay, a.w)) / (7 * day) % rule.interval === 0 && (rule.days.length ? rule.days.some(d => d.w === b.w) : a.w === b.w);
    }
    if (rule.freq === "MONTHLY") return ((b.y - a.y) * 12 + b.m - a.m) % rule.interval === 0 && monthDates(rule, a, b.y, b.m).includes(b.d);
    if (rule.freq === "YEARLY") return (b.y - a.y) % rule.interval === 0 && (rule.months.length ? rule.months.includes(b.m + 1) : a.m === b.m) && monthDates(rule, a, b.y, b.m).includes(b.d);
    return false;
}

// Un fuseau est une liste de changements d'heure : décalage avant, décalage après, premier jour et règle annuelle.
function change(start, from, to, rule) { return {start: wallOf(start), from, to, rule: rule ? ruleOf(rule) : null}; }
const hour = 60 * minute;
const eastern = [change("19700308T020000", -5 * hour, -4 * hour, "FREQ=YEARLY;BYMONTH=3;BYDAY=2SU"), change("19701101T020000", -4 * hour, -5 * hour, "FREQ=YEARLY;BYMONTH=11;BYDAY=1SU")];
const paris = [change("19700329T020000", 1 * hour, 2 * hour, "FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU"), change("19701025T030000", 2 * hour, 1 * hour, "FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU")];
const knownZones = {"America/Toronto": eastern, "America/Montreal": eastern, "America/New_York": eastern, "Europe/Paris": paris, UTC: []};

function offsetAt(zone, utc) {
    let best = -Infinity, offset = zone[0]?.from ?? 0;
    for (const c of zone) {
        const {y} = dateOf(utc), {m} = dateOf(c.start);
        const starts = !c.rule ? [c.start] : [y - 1, y].flatMap(year => {
            const month = c.rule.months[0] ? c.rule.months[0] - 1 : m;
            return monthDates(c.rule, dateOf(c.start), year, month).map(d => Date.UTC(year, month, d) + c.start - dayOf(c.start))
                .filter(wall => wall >= c.start && (!c.rule.until || wall - c.from <= wallOf(c.rule.until)));
        });
        for (const wall of starts) if (wall - c.from <= utc && wall - c.from > best) { best = wall - c.from; offset = c.to; }
    }
    return offset;
}
function utcOf(zone, wall) { return wall - offsetAt(zone, wall - offsetAt(zone, wall)); }

function offsetOf(value) {
    const m = /^([+-])(\d\d)(\d\d)/.exec(value);
    return m ? (m[1] === "-" ? -1 : 1) * (m[2] * 60 + +m[3]) * minute : 0;
}

function parseAgenda(body) {
    const zones = {...knownZones}, events = [];
    let home = "America/Toronto", block = null, zone = null, nested = 0;
    for (const line of linesOf(body)) {
        const {name, params, value} = line;
        if (name === "BEGIN") {
            if (value === "VTIMEZONE") zone = {id: "", changes: []};
            else if (zone || value === "VEVENT") block = {};
            else if (block) nested++;
        } else if (name === "END") {
            if (value === "VTIMEZONE") { if (zone.id && zone.changes.length) zones[zone.id] = zone.changes; zone = null; }
            else if (nested) nested--;
            else if (block && zone) { zone.changes.push(change(block.DTSTART?.value ?? "", offsetOf(block.TZOFFSETFROM?.value), offsetOf(block.TZOFFSETTO?.value), block.RRULE?.value)); block = null; }
            else if (block) { events.push(block); block = null; }
        } else if (nested) continue;
        else if (block) {
            if (name === "EXDATE") (block.EXDATE ??= []).push(line);
            else block[name] = line;
        } else if (zone && name === "TZID") zone.id = value;
        else if (name === "X-WR-TIMEZONE") home = value;
    }
    return {zones, home: zones[home] ? home : "America/Toronto", events};
}

function durationOf(value) {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(value ?? "") ?? [];
    return +(m[1] ?? 0) * 7 * day + +(m[2] ?? 0) * day + +(m[3] ?? 0) * hour + +(m[4] ?? 0) * minute;
}

// Les occurrences qui touchent [from, to[, en temps universel.
function occurrences({zones, home, events}, from, to) {
    const read = ({params, value}) => {
        const zone = /Z$/.test(value) ? zones.UTC : zones[params.TZID] ?? zones[home], wall = wallOf(value);
        return {zone, wall, utc: utcOf(zone, wall), whole: !value.includes("T")};
    };
    const replaced = new Set(events.filter(e => e["RECURRENCE-ID"]).map(e => e.UID?.value + "|" + read(e["RECURRENCE-ID"]).utc));
    return events.flatMap(e => {
        if (!e.DTSTART || e.STATUS?.value === "CANCELLED") return [];
        const start = read(e.DTSTART);
        if (Number.isNaN(start.wall)) return [];
        const wallLength = start.whole ? (e.DTEND ? wallOf(e.DTEND.value) - start.wall : durationOf(e.DURATION?.value) || day) : 0;
        const length = start.whole ? 0 : e.DTEND ? read(e.DTEND).utc - start.utc : durationOf(e.DURATION?.value);
        const make = wall => {
            const utc = utcOf(start.zone, wall);
            return {id: (e.UID?.value ?? "") + "-" + utc, whole: start.whole, start: utc, end: start.whole ? utcOf(start.zone, wall + wallLength) : utc + length,
                title: text(e.SUMMARY?.value) || "Sans titre", place: text(e.LOCATION?.value)};
        };
        const touches = o => o.start < to && (o.end > from || o.start >= from);
        if (!e.RRULE || e["RECURRENCE-ID"]) return [make(start.wall)].filter(touches);
        const rule = ruleOf(e.RRULE.value), startDay = dayOf(start.wall), time = start.wall - startDay;
        const skipped = new Set((e.EXDATE ?? []).flatMap(line => line.value.split(",").map(value => read({...line, value}).utc)));
        const until = !rule.until ? Infinity : rule.until.includes("T") ? read({params: {}, value: rule.until}).utc : utcOf(start.zone, wallOf(rule.until) + day) - 1;
        const found = [];
        const firstDay = Math.max(startDay, dayOf(from + offsetAt(start.zone, from) - Math.max(length, wallLength)));
        const lastDay = dayOf(to + offsetAt(start.zone, to));
        let count = 0;
        if (rule.count) for (let at = startDay; at < firstDay; at += day) if (matches(rule, startDay, at)) count++;
        for (let at = firstDay; at <= lastDay; at += day) {
            if (!matches(rule, startDay, at)) continue;
            if (rule.count && ++count > rule.count) break;
            const o = make(at + time);
            if (o.start <= until && !skipped.has(o.start) && !replaced.has(e.UID?.value + "|" + o.start) && touches(o)) found.push(o);
        }
        return found;
    });
}

function clock(wall) {
    const d = new Date(wall), m = d.getUTCMinutes();
    return d.getUTCHours() + " h" + (m ? " " + String(m).padStart(2, "0") : "");
}

function agendaRows(agenda, now) {
    const zone = agenda.zones[agenda.home], local = utc => utc + offsetAt(zone, utc);
    const today = dayOf(local(now)), at = n => utcOf(zone, today + n * day);
    const rowsOf = (from, to, tomorrow) => occurrences(agenda, from, to).filter(o => o.end > now || o.start > now)
        .sort((a, b) => Number(b.whole) - Number(a.whole) || a.start - b.start)
        .map(o => {
            const place = o.place.split(",")[0].trim(), running = o.start <= now;
            const sameDay = dayOf(local(o.end)) === dayOf(local(o.start));
            const when = o.whole ? (tomorrow ? "Demain" : "Toute la journée") : running ? (sameDay ? "Jusqu’à " + clock(local(o.end)) : "En cours")
                : (tomorrow ? "Demain " : "") + clock(local(o.start));
            const {y, m, d} = dateOf(tomorrow ? today + day : today);
            const name = o.title.replace(/^\d[A-Z]{3}\d{3}(?:-\d+)?\s*[-–:]\s*/, "");
            return {
                timed: !o.whole,
                item: {
                    id: "agenda-" + o.id,
                    url: "https://calendar.google.com/calendar/u/0/r/day/" + [y, m + 1, d].join("/") + "#" + encodeURIComponent(o.id),
                    // La barre latérale est étroite : l'heure et le local passent avant le nom.
                    title: [when, place && place.length <= 12 ? place : "", name].filter(Boolean).join(" · "),
                    subtitle: [o.place, o.whole || !sameDay ? "" : "jusqu’à " + clock(local(o.end))].filter(Boolean).join(" · ") || undefined
                }
            };
        });
    const rows = rowsOf(at(0), at(1), false);
    // Plus rien à une heure précise aujourd'hui : la journée est finie, voici celle de demain.
    if (!rows.some(row => row.timed)) rows.push(...rowsOf(at(1), at(2), true).filter(row => !rows.some(r => r.item.id === row.item.id)));
    return rows.map(row => row.item);
}

function decode(html) {
    const named = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", rsquo: "’", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç"};
    return html.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
        if (name) return Object.prototype.hasOwnProperty.call(named, name) ? named[name] : all;
        const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : all;
    });
}
function plain(html) { return decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim(); }

function assignmentID(url) {
    const prefix = moodle + "/mod/assign/view.php?";
    return url?.startsWith(prefix) ? /(?:^|&)id=(\d+)(?:[&#]|$)/.exec(url.slice(prefix.length))?.[1] : undefined;
}

// Les échéances de « Événements à venir » : [{id, url, name, course, at}], at en secondes.
function parseTasks(body) {
    const starts = [...body.matchAll(/<div\b[^>]*\sdata-type="event"[^>]*>/g)];
    return starts.flatMap((match, index) => {
        const tag = match[0], card = body.slice(match.index + tag.length, starts[index + 1]?.index ?? body.length);
        const read = name => new RegExp("\\s" + name + "=\"([^\"]*)\"").exec(tag)?.[1] ?? "";
        if (!read("data-event-component").startsWith("mod_") || /open/.test(read("data-event-eventtype"))) return [];
        const id = read("data-event-id"), heading = /<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(card);
        const at = Number(/[?&](?:amp;)?view=day[^"]*?[?&;]time=(\d+)/.exec(card)?.[1]);
        if (!/^\d+$/.test(id) || !heading || !at) return [];
        const course = /<a\s[^>]*href="[^"]*\/course\/view\.php\?id=\d+"[^>]*>([\s\S]*?)<\/a>/.exec(card);
        const link = decode(/<a\s[^>]*href="([^"]*)"/.exec(card.slice(Math.max(0, card.indexOf("card-footer"))))?.[1] ?? "");
        const activity = link.startsWith(moodle + "/") ? /^(.*\/mod\/[a-z0-9_]+\/view\.php)\?(?:.*&)?id=(\d+)(?:[&#]|$)/.exec(link) : null;
        return [{id, at, name: plain(heading[1]).replace(/\s+(?:doit être rendue?|est à rendre|is due)$/i, ""), course: course ? plain(course[1]) : "",
            url: activity ? activity[1] + "?id=" + activity[2] : moodle + "/calendar/view.php?view=day&time=" + at + "#event_" + id}];
    });
}

function saved(state, key, empty) {
    try { return JSON.parse(state?.[key] ?? "") ?? empty; } catch (_) { return empty; }
}

const taskDays = 3, statusAge = 25 * minute, statusReads = 8;

// Moodle ne fait jamais échouer le dossier : sans réponse, les derniers devoirs connus restent jusqu'à leur échéance.
function tasksOf(state, mayRead) {
    const known = saved(state, "devoirs", []), statuses = saved(state, "remis", {}), now = Date.now();
    const get = url => { try { return cra.session.fetch(url, {headers: {Accept: "text/html"}}); } catch (_) { return {status: 0, url, body: ""}; } };
    const page = get(moodle + "/calendar/view.php?view=upcoming&lookahead=7");
    const answered = page.status === 200 && page.url.startsWith(moodle + "/calendar/view.php") && /data-view="upcoming"/.test(page.body);
    const signedOut = !answered && (page.status === 401 || page.status === 403 || (page.status === 200 && !page.url.startsWith(moodle + "/calendar/")));
    const tasks = answered ? parseTasks(page.body) : known, kept = {};
    let reads = 0;
    for (const task of tasks) {
        const id = assignmentID(task.url);
        if (!id || task.at * 1000 > now + (taskDays + 1) * day) continue;
        let status = statuses[id];
        if (answered && !(status && now - status[0] < statusAge) && reads < statusReads && mayRead()) {
            reads++;
            const own = get(moodle + "/mod/assign/view.php?id=" + id);
            if (own.status === 200 && assignmentID(own.url) === id) status = [now, /class="[^"]*\bsubmissionstatussubmitted\b/.test(own.body) ? 1 : 0];
        }
        if (status) kept[id] = status;
    }
    return {tasks: tasks.filter(task => kept[assignmentID(task.url)]?.[1] !== 1), signedOut,
        state: {devoirs: JSON.stringify(tasks), remis: JSON.stringify(kept)}};
}

const dayNames = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

function taskRows(tasks, zone, now) {
    const local = utc => utc + offsetAt(zone, utc), today = dayOf(local(now)), urls = new Set();
    return tasks.filter(task => task.at * 1000 > now && dayOf(local(task.at * 1000)) <= today + taskDays * day).sort((a, b) => a.at - b.at).map(task => {
        const wall = local(task.at * 1000), away = (dayOf(wall) - today) / day, time = clock(wall);
        const when = (away === 0 ? "aujourd’hui" : away === 1 ? "demain" : dayNames[dateOf(wall).w]) + (time === "23 h 59" ? "" : " " + time);
        // Cra refuse deux lignes de même adresse.
        const url = urls.has(task.url) ? task.url + "#event_" + task.id : task.url;
        urls.add(url);
        return {id: "devoir-" + task.id, url, title: "À rendre " + when + " · " + task.name, subtitle: task.course || undefined};
    });
}

function refresh(input) {
    const started = Date.now(), wanted = new Set(input.filters), items = [], actions = [];
    let state = input.state ?? {}, zone = knownZones["America/Toronto"], warning;
    if (wanted.has("agenda")) {
        const response = cra.session.fetch(input.settings.agenda, {headers: {Accept: "text/calendar"}});
        if (response.status === 0) fail("network");
        if (response.status === 401 || response.status === 403) fail("notSignedIn");
        if (response.status === 429) fail("rateLimited");
        // Une page d'erreur ne doit pas passer pour une journée libre.
        if (response.status !== 200 || !/^\s*BEGIN:VCALENDAR/.test(response.body) || !/END:VCALENDAR\s*$/.test(response.body)) fail("unexpectedPage");
        const agenda = parseAgenda(response.body);
        zone = agenda.zones[agenda.home];
        items.push(...agendaRows(agenda, started));
    }
    if (wanted.has("devoirs")) {
        const found = tasksOf(state, () => Date.now() - started < 8000);
        state = {...state, ...found.state};
        items.push(...taskRows(found.tasks, zone, started));
        // Avec un avertissement, Cra montre une clé sur le dossier ; un clic ouvre la première action.
        if (found.signedOut) {
            warning = "Connecte-toi à Moodle pour voir tes devoirs.";
            actions.push({title: "Se connecter à Moodle…", url: moodle + "/login/index.php"});
        }
    }
    return {items, actions, warning, preservedGroups: [], state};
}

return {
    describe() { return presentation; },
    refresh,
    signIn(input) {
        // L'adresse publique ne répond que si l'agenda est ouvert à tous.
        const shared = /\/public\/[^/]*$/.test(input.settings?.agenda ?? "");
        return {
            title: "Ouvrir Google Agenda", url: "https://calendar.google.com/calendar/u/0/r", warning: "Vérifie l’adresse de ton agenda.",
            emptyText: "Rien de prévu, rien à rendre",
            failureText: shared ? "C’est l’adresse publique : supprime ce dossier et recrée-le avec l’adresse secrète."
                : "L’agenda ne répond pas comme prévu ; clique ici pour l’ouvrir.", failureURL: "https://calendar.google.com/calendar/u/0/r",
            instanceLabel: "Google Agenda", detailLabel: "Google Agenda"
        };
    },
    pageChanged(input) {
        const statuses = saved(input.state, "remis", {});
        // Un devoir visité a pu être remis : son statut sera relu. Naviguer dans l'agenda ne relance rien.
        const visited = [input.url, input.previousURL].map(assignmentID).filter(id => id && statuses[id]);
        for (const id of visited) statuses[id] = [0, statuses[id][1]];
        const back = (input.previousURL ?? "").startsWith(moodle + "/login/") && input.url.startsWith(moodle + "/") && !input.url.startsWith(moodle + "/login/");
        return {state: visited.length ? {...input.state, remis: JSON.stringify(statuses)} : input.state ?? {},
            refreshAfter: visited.length || back ? [2] : [], checkSignIn: back};
    }
};

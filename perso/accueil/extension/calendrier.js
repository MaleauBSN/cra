// Lecture d’un fichier iCal, copiée de perso/aujourdhui/plugin/main.js (tests/run.mjs vérifie qu’elle est identique).
const calendrier = (() => {
const minute = 60000, day = 86400000;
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
return {parseAgenda, occurrences, offsetAt};
})();

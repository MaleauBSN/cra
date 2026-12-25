// L'heure de l'autre côté de l'Atlantique et les comptes à rebours : seulement des calculs.
const dates = {
  // Le Mac est en Europe : l'autre heure est celle du Québec. Sinon, celle de la France.
  other(zone) { return zone.startsWith("Europe/") ? {zone: "America/Toronto", name: "au Québec"} : {zone: "Europe/Paris", name: "en France"}; },
  // `now` est une heure du Mac.
  otherTime(now, {zone, name}) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23"}).formatToParts(now).map(x => [x.type, +x.value]));
    const there = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute), here = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    const hours = Math.round((there - here) / 18e5) / 2, days = Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const weekday = new Date(there).toLocaleDateString("fr-CA", {weekday: "long", timeZone: "UTC"});
    return {time: `${p.hour} h ${String(p.minute).padStart(2, "0")} ${name}`,
      gap: !hours ? "Même heure qu’ici" : `${Math.abs(hours).toLocaleString("fr-CA")} h de ${hours < 0 ? "moins" : "plus"}` + (days < 0 ? `, encore ${weekday}` : days > 0 ? `, déjà ${weekday}` : "")};
  },
  day(date = new Date()) { return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-"); },
  // Les plus proches d'abord ; une date passée ne s'affiche plus.
  countdowns(list, today = dates.day()) {
    return list.filter(d => d.day >= today).sort((a, b) => a.day.localeCompare(b.day)).map(d => {
      const n = Math.round((Date.parse(d.day) - Date.parse(today)) / 864e5);
      return {...d, left: n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : `Dans ${n} jours`};
    });
  }
};

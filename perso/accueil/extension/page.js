// À personnaliser
const sites = [["Moodle", "https://moodle.uqac.ca/my/"], ["Agenda", "https://calendar.google.com/"], ["Gmail", "https://mail.google.com/"], ["GitHub", "https://github.com/"], ["YouTube", "https://www.youtube.com/"]];
// Lieu du soleil, choisi selon le fuseau horaire du Mac : France ou Saguenay
const place = Intl.DateTimeFormat().resolvedOptions().timeZone.startsWith("Europe/") ? {lat: 48.86, lon: 2.35} : {lat: 48.43, lon: -71.07};

const $ = s => document.querySelector(s), rad = Math.PI / 180, root = document.documentElement.style;

// Hauteur du soleil, en degrés
function altitude(date) {
  const d = date / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * rad;
  const l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const h = ((18.697374558 + 24.06570982441908 * d) * 15 + place.lon) * rad - ra;
  return Math.asin(Math.sin(place.lat * rad) * Math.sin(dec) + Math.cos(place.lat * rad) * Math.cos(dec) * Math.cos(h)) / rad;
}
const at = (day, minute) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute);
function sunTimes(day) {
  let rise, set, noon = -90;
  for (let m = 0, was = altitude(at(day, 0)); m < 1440; m++) {
    const a = altitude(at(day, m)); noon = Math.max(noon, a);
    if (was < -.83 && a >= -.83) rise = m; if (was >= -.83 && a < -.83) set = m; was = a;
  }
  return {rise, set, noon};
}

// Couleurs selon la hauteur du soleil : [hauteur, ciel haut, milieu, bas, loin, moyen, près, eau, soleil]
const night = ["#0a1424", "#13243a", "#24405a", "#1c3247", "#122436", "#0a1826", "#0d1d2d", "#e9e4d2"];
const day = ["#28618f", "#4383ab", "#a9ccd4", "#6796a9", "#36677d", "#163f4e", "#1c5063", "#fff0bd"];
const morning = [[-14, ...night], [-5, "#1b2b4d", "#5a4a70", "#cf7d78", "#5b4a68", "#33304e", "#191e36", "#23294a", "#ffd9b0"], [2, "#3b5d86", "#a5748a", "#f2b08c", "#80708a", "#47506e", "#202f49", "#2b4260", "#ffd79a"], [11, ...day]];
const evening = [[-14, ...night], [-5, "#1a2340", "#6d3a52", "#d9643f", "#5c3447", "#342537", "#1a1826", "#2a2338", "#ffb27a"], [2, "#33557a", "#b0684f", "#f6a04d", "#8a5a51", "#4e4148", "#252a36", "#36404f", "#ffc46b"], [11, ...day]];
const mix = (a, b, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, "0")).join("");
function palette(alt, stops) {
  let i = stops.findIndex(s => s[0] > alt); if (i < 0) return stops.at(-1).slice(1); if (!i) return stops[0].slice(1);
  const [a, b] = [stops[i - 1], stops[i]], t = (alt - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((c, k) => mix(c, b[k + 1], t));
}

// Relief toujours identique : les falaises du fjord
let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
function ridge(points, rough) {
  let line = points;
  for (let n = 0; n < 6; n++, rough *= .52) line = line.flatMap((p, i) => { const q = line[i + 1]; return q ? [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + (random() - .5) * rough]] : [p]; });
  return "M0 1000L" + line.map(p => p.map(v => v.toFixed(1)).join(" ")).join("L") + "L1600 1000Z";
}
$("#back").innerHTML = `<path class="far" d="${ridge([[0, 520], [260, 560], [560, 590], [860, 610], [1080, 560], [1330, 500], [1600, 470]], 60)}"/>`;
$("#front").innerHTML = `<path class="midr" d="${ridge([[0, 560], [200, 590], [430, 650], [700, 690], [1000, 690], [1120, 640], [1250, 520], [1400, 440], [1600, 400]], 70)}"/>
  <path class="near" d="${ridge([[0, 640], [170, 672], [380, 722], [600, 742], [1130, 742], [1260, 700], [1370, 590], [1480, 560], [1600, 500]], 56)}"/>
  <rect class="water" y="740" width="1600" height="260"/><g id="glints"></g>`;
$(".stars").innerHTML = Array.from({length: 130}, () => `<circle cx="${random() * 1600}" cy="${random() * 620}" r="${.6 + random() ** 3 * 1.8}" fill="#fbf3e4"/>`).join("");
$("nav").innerHTML = sites.map(([name, url]) => `<a href="${url}">${name}</a>`).join("");

const hm = m => Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0");
let preview = null;
function draw() {
  const real = new Date(), now = preview === null ? real : at(real, preview), minute = now.getHours() * 60 + now.getMinutes();
  const {rise, set, noon} = sunTimes(now), alt = altitude(now), middle = (rise + set) / 2, up = alt > -3;
  palette(alt, minute < middle ? morning : evening).forEach((c, i) => root.setProperty("--" + ["top", "mid", "low", "far", "midr", "near", "water", "sun"][i], c));
  root.setProperty("--stars", Math.min(1, Math.max(0, (-4 - alt) / 8)));
  const x = up ? 68 + 26 * Math.min(1, Math.max(0, (minute - rise) / (set - rise))) : 80, y = up ? 58 - 40 * alt / noon : 20;
  Object.assign($(".sun").style, {left: x + "vw", top: y + "vh", scale: up ? 1 : .5});
  $("#glints").innerHTML = [0, 1, 2, 3].map(i => { const w = 70 - i * 9 + (i % 2) * 24, c = x * 16 + (i % 2 ? 9 : -7); return `<path class="glint" d="M${c - w} ${748 + i * 8}H${c + w}"/>`; }).join("");
  $(".clock").textContent = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  $(".day strong").textContent = now.toLocaleDateString("fr-CA", {weekday: "long", day: "numeric", month: "long"});
  $(".day span").textContent = minute < rise ? "Le soleil se lève à " + hm(rise) : minute < set ? "Le soleil se couche à " + hm(set) : "Le soleil s’est couché à " + hm(set);
  const other = dates.otherTime(now, dates.other(Intl.DateTimeFormat().resolvedOptions().timeZone));
  $(".ailleurs strong").textContent = other.time; $(".ailleurs span").textContent = other.gap;
  if (preview === null) $(".essai input").value = minute;
}
$(".essai input").oninput = e => { preview = +e.target.value; draw(); };
$(".chercher").onsubmit = e => {
  e.preventDefault(); const q = $(".chercher input").value.trim(); if (!q) return;
  location.href = /^https?:\/\//.test(q) ? q : /^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(q) ? "https://" + q : "https://www.google.com/search?q=" + encodeURIComponent(q);
};
const demo = !globalThis.chrome?.storage; $(".essai").hidden = !demo;
const start = new URLSearchParams(location.search).get("m"); if (start !== null) { preview = +start; $(".essai input").value = start; }
draw(); setInterval(draw, 15000); document.addEventListener("visibilitychange", () => document.hidden || draw());

// Échéances Moodle : lit la page « Événements à venir » du calendrier avec la session du profil.
// Aucun jeton, aucun mot de passe. Le statut de remise vient de la page de chaque devoir, les nouvelles notes du
// carnet de notes de chaque cours et les annonces de son forum « Annonces ». Structure lue : Moodle 4.5.
const presentation = {
    folderTitle: "Moodle",
    menuTitle: "Événements",
    icon: "icon.svg",
    defaultRefreshInterval: 1800,
    refreshIntervals: [900, 1800, 3600, 14400],
    filters: [
        {id: "grade", title: "Nouvelles notes", enabledByDefault: true},
        {id: "news", title: "Annonces", enabledByDefault: true},
        {id: "due", title: "Échéances", enabledByDefault: true},
        {id: "open", title: "Ouvertures d’activités", enabledByDefault: false},
        {id: "other", title: "Autres événements", enabledByDefault: true}
    ],
    optionGroups: [{
        id: "lookahead", title: "Période",
        choices: [
            {id: "7", title: "7 jours", enabledByDefault: false},
            {id: "14", title: "14 jours", enabledByDefault: false},
            {id: "30", title: "30 jours", enabledByDefault: true},
            {id: "90", title: "90 jours", enabledByDefault: false}
        ]
    }],
    groups: {title: "Cours", description: "Cours affichés dans le dossier."},
    setup: {
        key: "server",
        title: "Ajouter un dossier Moodle",
        message: "Adresse de ton Moodle. Le dossier utilise la session du profil de ce Space.",
        placeholder: "https://moodle.example.com",
        defaultValue: "https://moodle.uqac.ca",
        invalidTitle: "Adresse Moodle invalide",
        invalidMessage: "Utilise l’adresse d’accueil de ton Moodle, par exemple https://moodle.uqac.ca."
    },
    statusMessages: {
        notSignedIn: "Non connecté à Moodle",
        rateLimited: "Moodle demande de patienter",
        unexpectedPage: "Échec : page Moodle inattendue",
        network: "Échec : Moodle est injoignable"
    }
};

function fail(code) { throw new Error(code); }

// Une adresse copiée depuis une page courante de Moodle ne garde que la racine du site.
function serverOf(settings) {
    return settings.server.replace(/\/(?:my|login|calendar|course|mod)(?:\/.*)?$/, "").replace(/\/+$/, "");
}

function calendarURL(server) { return server + "/calendar/view.php?view=upcoming"; }

function decode(text) {
    const named = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", raquo: "»", laquo: "«",
        rsquo: "’", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç"};
    return text.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
        if (name) return Object.prototype.hasOwnProperty.call(named, name) ? named[name] : all;
        const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : all;
    });
}

function plain(html) { return decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim(); }

function attribute(tag, name) {
    const found = new RegExp("\\s" + name + "=\"([^\"]*)\"").exec(tag);
    return found ? decode(found[1]) : "";
}

// « vendredi, 9 janvier, 18:00 » devient « ven. 9 janv., 18:00 » : la barre latérale est étroite.
// 23:59, l'heure limite habituelle, n'est pas affichée.
function shortDate(text) {
    const short = {lundi: "lun.", mardi: "mar.", mercredi: "mer.", jeudi: "jeu.", vendredi: "ven.", samedi: "sam.",
        dimanche: "dim.", janvier: "janv.", "février": "févr.", avril: "avr.", juillet: "juil.", septembre: "sept.",
        octobre: "oct.", novembre: "nov.", "décembre": "déc."};
    return text.split("»")[0].trim().replace(/[a-zà-ÿ]+/gi, word => short[word.toLowerCase()] ?? word)
        .replace(/^([a-z]{3}\.),\s*/i, "$1 ")
        .replace(/,\s*23:59$/, "");
}

function linkOf(card, server, id, time) {
    const footer = card.indexOf("card-footer");
    const link = footer < 0 ? null : /<a\s[^>]*href="([^"]*)"/.exec(card.slice(footer));
    const url = link ? decode(link[1]) : "";
    if (url.startsWith(server + "/")) {
        // Le bouton d'un devoir mène au formulaire de remise : on ouvre plutôt la page de l'activité,
        // dont l'adresse reste la même avant et après la remise.
        const activity = /^(.*\/mod\/[a-z0-9_]+\/view\.php)\?(?:.*&)?id=(\d+)(?:[&#]|$)/.exec(url);
        return activity ? activity[1] + "?id=" + activity[2] : url;
    }
    return server + "/calendar/view.php?view=day" + (time ? "&time=" + time : "") + "#event_" + id;
}

function parse(body, server) {
    const starts = [...body.matchAll(/<div\b[^>]*\sdata-type="event"[^>]*>/g)];
    return starts.map((match, index) => {
        const tag = match[0];
        const card = body.slice(match.index + tag.length, starts[index + 1]?.index ?? body.length);
        const id = attribute(tag, "data-event-id");
        const heading = /<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(card);
        const name = (heading ? plain(heading[1]) : plain(attribute(tag, "data-event-title")))
            .replace(/\s+(?:doit être rendue?|est à rendre|is due)$/i, "");
        if (!/^\d+$/.test(id) || !name) fail("unexpectedPage");
        const when = /<div class="col-11">([\s\S]*?)<\/div>/.exec(card);
        const time = /[?&](?:amp;)?view=day[^"]*?[?&;]time=(\d+)/.exec(when ? when[1] : "");
        const course = /<a\s[^>]*href="[^"]*\/course\/view\.php\?id=\d+"[^>]*>([\s\S]*?)<\/a>/.exec(card);
        const activity = attribute(tag, "data-event-component").startsWith("mod_");
        const type = attribute(tag, "data-event-eventtype");
        const date = when ? shortDate(plain(when[1])) : "";
        return {
            filter: !activity ? "other" : /open/.test(type) ? "open" : "due",
            id, url: linkOf(card, server, id, time?.[1]),
            title: date ? date + " · " + name : name,
            subtitle: course ? plain(course[1]) : undefined,
            group: course ? plain(course[1]) : undefined
        };
    });
}

const statusAge = 25 * 60, statusReads = 10;
// Après 9 secondes, plus aucune lecture ne commence : une page peut en prendre 20, et Cra arrête le plugin à 30.
const readBudget = 9;

function assignmentID(url, server) {
    const prefix = server + "/mod/assign/view.php?";
    return url?.startsWith(prefix) ? /(?:^|&)id=(\d+)(?:[&#]|$)/.exec(url.slice(prefix.length))?.[1] : undefined;
}

function saved(state, key) {
    try {
        const value = JSON.parse(state?.[key] ?? "{}");
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (_) { return {}; }
}

// L'état garde, par devoir, l'heure de lecture et le statut : {"7": [1767934740, 1]}.
function statusesOf(state) { return saved(state, "devoirs"); }

// Une page facultative : null si elle est illisible ou si Moodle renvoie ailleurs. Elle ne fait jamais échouer le dossier.
function optionalPage(url) {
    try {
        const page = cra.session.fetch(url, {headers: {Accept: "text/html"}});
        return page.status === 200 && page.url.startsWith(url.split("?")[0]) ? page : null;
    } catch (_) { return null; }
}

// Marque d'un ✓ les devoirs remis. Un statut est relu après 25 minutes ou une visite du devoir. Au plus
// 10 pages par passage : le reste attend le suivant. Une page illisible garde l'ancien statut.
function markSubmitted(items, state, server, mayRead) {
    const known = statusesOf(state), statuses = {}, now = Math.floor(Date.now() / 1000);
    let reads = 0;
    for (const item of items) {
        const id = assignmentID(item.url, server);
        if (!id) continue;
        let status = Array.isArray(known[id]) ? known[id] : null;
        const fresh = status && now - status[0] < statusAge;
        if (!fresh && reads < statusReads && mayRead()) {
            reads++;
            const page = optionalPage(server + "/mod/assign/view.php?id=" + id);
            if (page && assignmentID(page.url, server) === id) {
                status = [now, /class="[^"]*\bsubmissionstatussubmitted\b/.test(page.body) ? 1 : 0];
            }
        }
        if (!status) continue;
        statuses[id] = status;
        if (status[1] === 1) item.title = "✓ " + item.title;
    }
    return {...state, devoirs: JSON.stringify(statuses)};
}

const courseListAge = 12 * 3600, forumAge = 24 * 3600, newsShown = 7 * 24 * 3600, courseLimit = 30, newsLimit = 5;

// Les cours de la vue d'ensemble des notes : [["42", "8INF000 Réseaux"]].
function coursesIn(body) {
    const table = /<table\b[^>]*\sid="overview-grade"[\s\S]*?<\/table>/.exec(body)?.[0];
    if (!table) return null;
    return [...table.matchAll(/<a\s[^>]*href="[^"]*\/course\/user\.php\?([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].flatMap(([, query, name]) => {
        const id = /(?:^|&)id=(\d+)(?:&|$)/.exec(decode(query))?.[1];
        return id ? [[id, plain(name)]] : [];
    }).slice(0, courseLimit);
}

// Les évaluations notées d'un carnet de notes : {ligne: titre}. La note elle-même n'est ni gardée ni affichée.
function gradedIn(body) {
    const table = /<table\b[^>]*class="[^"]*\buser-grade\b[\s\S]*?<\/table>/.exec(body)?.[0];
    if (!table) return null;
    const graded = {};
    for (const row of table.split(/<tr\b/).slice(1)) {
        const head = [...row.matchAll(/<th\b[^>]*>/g)].map(m => m[0]).find(tag => /\bcolumn-itemname\b/.test(tag));
        const cell = /<td\b[^>]*\bcolumn-grade\b[^>]*>([\s\S]*?)<\/td>/.exec(row);
        // « baggt » et « baggb » sont les totaux : ils changent avec chaque note.
        if (!head || !cell || /\bbagg[tb]\b/.test(head)) continue;
        const id = attribute(head, "id"), grade = plain(cell[1]);
        const name = /<(a|span)\b[^>]*\bgradeitemheader\b[^>]*>([\s\S]*?)<\/\1>/.exec(row);
        if (!/^row_\d+_\d+$/.test(id) || !name || !grade || grade === "-" || /cach|masqu|hidden/i.test(grade)) continue;
        graded[id] = plain(name[2]);
    }
    return graded;
}

// Le forum « Annonces » d'un cours ; "" quand il n'en a pas.
function newsForumIn(body) {
    if (!/<body\b[^>]*id="page-mod-forum-index"/.test(body)) return null;
    const links = [...body.matchAll(/<a\s[^>]*href="[^"]*view\.php\?f=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)];
    return links.find(link => /^(?:annonces|announcements|nouvelles|news)\b/i.test(plain(link[2])))?.[1] ?? "";
}

// Les annonces récentes d'un forum : [["75", "Titre", 1767934740]].
function newsIn(body, since) {
    if (!/<body\b[^>]*id="page-mod-forum-view"/.test(body)) return null;
    return body.split(/data-region="discussion-list-item"/).slice(1).flatMap(row => {
        const link = /<a\s[^>]*href="[^"]*\/mod\/forum\/discuss\.php\?d=(\d+)"[^>]*>([\s\S]*?)<\/a>/.exec(row);
        const created = Number(/id="time-created-\d+"[^>]*\sdata-timestamp="(\d+)"/.exec(row)?.[1] ?? 0);
        const title = link ? plain(link[2]) : "";
        return title && created > since ? [[link[1], title, created]] : [];
    }).sort((a, b) => b[2] - a[2]).slice(0, newsLimit);
}

// Nouvelles notes et annonces des 7 derniers jours. Chaque page est relue après 25 minutes, la plus ancienne d'abord :
// un passage trop court reprend donc là où le précédent s'est arrêté. Première lecture d'un carnet : tout est déjà connu.
function followCourses(wanted, state, server, mayRead) {
    const grades = wanted.has("grade"), news = wanted.has("news"), now = Math.floor(Date.now() / 1000);
    if (!grades && !news) return {items: [], state};
    const list = saved(state, "cours"), known = saved(state, "suivi");
    if (!Array.isArray(list.cours) || !(now - list.lu < courseListAge)) {
        const page = mayRead() ? optionalPage(server + "/grade/report/overview/index.php") : null;
        const found = page && coursesIn(page.body);
        if (found) { list.cours = found; list.lu = now; }
    }
    const courses = (list.cours ?? []).map(([id, name]) => ({id, name, seen: known[id] ?? {}}));
    const readGrades = ({id, seen}) => {
        const page = optionalPage(server + "/grade/report/user/index.php?id=" + id);
        const graded = page && gradedIn(page.body);
        seen.notesLu = now;
        if (!graded) return;
        const first = !seen.notes, before = seen.notes ?? {};
        seen.notes = Object.fromEntries(Object.entries(graded).map(([row, title]) =>
            [row, before[row] ?? (first ? [0] : [now, title])]));
    };
    const readNews = ({id, seen}) => {
        seen.annoncesLu = now;
        if (seen.forum === undefined || !(now - seen.forumLu < forumAge)) {
            const index = optionalPage(server + "/mod/forum/index.php?id=" + id);
            const forum = index ? newsForumIn(index.body) : null;
            if (forum !== null) { seen.forum = forum; seen.forumLu = now; }
            if (!mayRead()) { seen.annoncesLu = 0; return; }
        }
        if (!seen.forum) { seen.annonces = []; return; }
        const page = optionalPage(server + "/mod/forum/view.php?f=" + seen.forum);
        const found = page && newsIn(page.body, now - newsShown);
        if (found) seen.annonces = found;
    };
    const reads = courses.flatMap(course => [
        ...(grades ? [{at: course.seen.notesLu ?? 0, run: () => readGrades(course)}] : []),
        ...(news ? [{at: course.seen.annoncesLu ?? 0, run: () => readNews(course)}] : [])
    ]).filter(read => now - read.at >= statusAge).sort((a, b) => a.at - b.at);
    for (const read of reads) {
        if (!mayRead()) break;
        read.run();
    }
    const row = (course, id, url, title) => ({id, url, title, subtitle: course.name, group: course.name});
    const items = [
        ...(grades ? courses.flatMap(course => Object.entries(course.seen.notes ?? {})
            .filter(([, [at]]) => now - at < newsShown)
            .map(([id, [, title]]) => row(course, "note-" + id,
                server + "/grade/report/user/index.php?id=" + course.id + "#" + id, "📝 Nouvelle note · " + title))) : []),
        ...(news ? courses.flatMap(course => (course.seen.annonces ?? [])
            .filter(([, , created]) => now - created < newsShown).map(entry => [course, ...entry]))
            .sort((a, b) => b[3] - a[3])
            .map(([course, id, title]) => row(course, "annonce-" + id, server + "/mod/forum/discuss.php?d=" + id, "📣 " + title)) : [])
    ];
    return {items, state: {...state, cours: JSON.stringify(list),
        suivi: JSON.stringify(Object.fromEntries(courses.map(course => [course.id, course.seen])))}};
}

function refresh(input) {
    const started = Date.now(), mayRead = () => Date.now() - started < readBudget * 1000;
    const server = serverOf(input.settings);
    const days = ["7", "14", "30", "90"].includes(input.settings.lookahead) ? input.settings.lookahead : "30";
    const response = cra.session.fetch(calendarURL(server) + "&lookahead=" + days, {headers: {Accept: "text/html"}});
    if (response.status === 0) fail("network");
    if (response.status === 401 || response.status === 403) fail("notSignedIn");
    if (response.status === 429) fail("rateLimited");
    if (response.status < 200 || response.status >= 300) fail("unexpectedPage");
    if (!response.url.startsWith(server + "/calendar/view.php")) {
        fail(response.url.startsWith(server + "/") && !response.url.startsWith(server + "/login/") ? "unexpectedPage" : "notSignedIn");
    }
    // Sans la liste, une page modifiée passerait pour un calendrier vide.
    if (!/data-view="upcoming"/.test(response.body)) {
        fail(/name="logintoken"/.test(response.body) ? "notSignedIn" : "unexpectedPage");
    }
    const wanted = new Set(input.filters);
    const ids = new Set(), urls = new Set(), items = [];
    for (const {filter, ...value} of parse(response.body, server)) {
        if (!wanted.has(filter) || ids.has(value.id)) continue;
        // Cra refuse deux lignes de même adresse (ouverture et fermeture d'un même test).
        if (urls.has(value.url)) value.url = value.url.split("#")[0] + "#event_" + value.id;
        ids.add(value.id);
        urls.add(value.url);
        items.push(value);
    }
    const followed = followCourses(wanted, markSubmitted(items, input.state, server, mayRead), server, mayRead);
    return {items: [...followed.items, ...items], actions: [], preservedGroups: [], state: followed.state};
}

return {
    describe() { return presentation; },
    refresh,
    signIn(input) {
        const server = serverOf(input.settings);
        const host = server.replace(/^https?:\/\//, "");
        return {
            title: "Se connecter à Moodle…", url: server + "/login/index.php", warning: "Reconnecte-toi à Moodle.",
            emptyText: "Rien à venir, rien de nouveau",
            failureText: "Moodle ne répond pas comme prévu ; clique ici pour ouvrir ton calendrier.",
            failureURL: calendarURL(server),
            instanceLabel: "Moodle (" + host + ")", detailLabel: host
        };
    },
    pageChanged(input) {
        const server = serverOf(input.settings);
        const signedIn = input.url.startsWith(server + "/") && !input.url.startsWith(server + "/login/");
        // Un devoir visité a pu être remis ou retiré : son statut sera relu.
        const statuses = statusesOf(input.state);
        const visited = [input.url, input.previousURL].map(url => assignmentID(url, server)).filter(id => id && statuses[id]);
        for (const id of visited) statuses[id] = [0, statuses[id][1]];
        const state = visited.length ? {...input.state, devoirs: JSON.stringify(statuses)} : input.state ?? {};
        return {state, refreshAfter: signedIn ? [2] : [], checkSignIn: signedIn};
    }
};

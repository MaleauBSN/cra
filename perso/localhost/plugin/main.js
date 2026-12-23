// Serveurs de développement locaux : interroge une liste fixe de ports de localhost et affiche ceux qui répondent.
// Cra n'autorise un plugin que sur les origines de son manifest : un port ajouté ici doit l'être aussi dans
// manifest.json (tests/run.mjs compare les deux). 5000 et 7000 sont absents : AirPlay les occupe sur macOS.
const ports = [3000, 3001, 3002, 3003, 5173, 5174, 5175, 8000, 8001, 8080, 8081, 8465, 8888, 4000, 4173, 4200, 4321,
    5500, 6006, 8025, 8501, 9000, 1234, 1313];

const presentation = {
    folderTitle: "Localhost",
    menuTitle: "Serveurs locaux",
    icon: "icon.svg",
    defaultRefreshInterval: 120,
    refreshIntervals: [60, 120, 300, 900],
    filters: [],
    groups: {title: "Ports", description: "Ports qui répondent en ce moment."},
    statusMessages: {
        notSignedIn: "Serveur local inaccessible",
        rateLimited: "Serveur local occupé",
        unexpectedPage: "Échec de la lecture des serveurs locaux",
        network: "Échec de la lecture des serveurs locaux"
    }
};

// Cra arrête un plugin après 30 secondes et une requête après 20. Un serveur qui accepte la connexion sans finir
// de répondre peut donc coûter 20 secondes : au-delà du budget, les ports restants gardent leur dernier état.
const budget = 8000, hung = 15000;

function savedOf(state) {
    try {
        const saved = JSON.parse(state?.serveurs ?? "{}");
        return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch (_) { return {}; }
}

function decode(text) {
    const named = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " "};
    return text.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
        if (name) return Object.prototype.hasOwnProperty.call(named, name) ? named[name] : all;
        const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : all;
    });
}

function titleOf(body) {
    const found = /<title\b[^>]*>([\s\S]{0,500}?)<\/title>/i.exec(body);
    const title = found ? decode(found[1]).replace(/\s+/g, " ").trim() : "";
    return title.length > 60 ? title.slice(0, 59) + "…" : title;
}

// null : rien n'écoute. Toute réponse HTTP, même une erreur ou une redirection vers un autre site, prouve que le
// serveur tourne. slow : il a accepté la connexion sans terminer sa réponse.
function probe(port) {
    const started = Date.now();
    const response = cra.session.fetch("http://localhost:" + port + "/", {headers: {Accept: "text/html,*/*"}});
    if (response.status === 0) return Date.now() - started > hung ? {title: "", slow: true} : null;
    return {title: titleOf(response.body), error: response.status >= 500};
}

function refresh(input) {
    const saved = savedOf(input.state), servers = {}, started = Date.now();
    // Les serveurs lents passent en dernier, pour ne pas retarder les autres.
    const order = [...ports].sort((a, b) => Number(!!saved[a]?.slow) - Number(!!saved[b]?.slow));
    for (const port of order) {
        const known = saved[port];
        let server = Date.now() - started < budget ? probe(port) : known;
        // Annoncé arrêté une fois, puis retiré : Cra garde une ligne dont l'onglet a été ouvert, sous son dernier titre.
        if (!server && known && !known.stopped) server = {title: known.title, stopped: true};
        if (server) servers[port] = server;
    }
    const items = ports.filter(port => servers[port]).map(port => {
        const server = servers[port], mark = server.stopped ? "Arrêté : " : server.error ? "⚠ " : "";
        return {
            id: String(port),
            // « /. » mène à « / ». Avec « / », LiveItemPage.shows répond toujours non et Cra ne retire jamais la ligne.
            url: "http://localhost:" + port + "/.",
            title: mark + (server.title || "Serveur local") + " · " + port,
            subtitle: server.stopped ? "Ne répond plus" : server.error ? "Le serveur renvoie une erreur" : "localhost:" + port,
            group: String(port)
        };
    });
    return {items, actions: [], preservedGroups: [], state: {serveurs: JSON.stringify(servers)}};
}

function portOf(url) {
    const found = /^http:\/\/localhost:(\d+)(?:[\/?#]|$)/.exec(url ?? "");
    return found && ports.includes(Number(found[1])) ? found[1] : null;
}

return {
    describe() { return presentation; },
    refresh,
    signIn() {
        return {
            title: "Ouvrir localhost", url: "http://localhost:3000/", warning: "Serveur local inaccessible.",
            emptyText: "Aucun serveur local en marche",
            failureText: "Impossible de lire les serveurs locaux.", failureURL: "http://localhost:3000/",
            instanceLabel: "localhost", detailLabel: "localhost"
        };
    },
    // Ouvrir un serveur l'ajoute au dossier sans attendre ; naviguer dedans ne relance rien.
    pageChanged(input) {
        const port = portOf(input.url);
        return {state: input.state ?? {}, refreshAfter: port && port !== portOf(input.previousURL) ? [2] : [], checkSignIn: false};
    }
};

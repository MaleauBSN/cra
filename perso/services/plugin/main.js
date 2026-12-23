// Pannes de services : interroge une liste de sites et n'affiche que ceux qui ne répondent plus.
// generer.mjs remplace la ligne suivante par la liste de sites.json, qui n'est pas dans le dépôt.
const sites = [];

const presentation = {
    folderTitle: "Services",
    menuTitle: "Sites affichés",
    icon: "icon.svg",
    defaultRefreshInterval: 300,
    refreshIntervals: [120, 300, 900, 3600],
    filters: [
        {id: "down", title: "Sites en panne", enabledByDefault: true},
        {id: "up", title: "Sites qui répondent", enabledByDefault: false}
    ],
    groups: {title: "Groupes", description: "Groupes de sites surveillés."},
    statusMessages: {
        notSignedIn: "Services inaccessibles",
        rateLimited: "Services : réessaie plus tard",
        unexpectedPage: "Échec de la lecture des services",
        network: "Pas de connexion : services non vérifiés"
    }
};

// Cra arrête un plugin après 30 secondes et une requête après 20 : aucune requête ne part après 9 secondes.
const budget = 9000, hung = 3000;

function savedOf(state) {
    try {
        const saved = JSON.parse(state?.sites ?? "{}");
        return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch (_) { return {}; }
}

// Toute réponse sous 500 prouve que le site tourne : page de connexion, redirection, refus d'accès.
// 403 est signalé à part : un serveur frontal peut refuser l'accès sans que le service derrière fonctionne.
function probe(site) {
    const started = Date.now();
    const {status} = cra.session.fetch(site.url, {headers: {Accept: "text/html,*/*"}});
    return {status, slow: status === 0 && Date.now() - started > hung, down: status === 0 || status >= 500};
}

function check(input) {
    const saved = savedOf(input.state), results = {}, started = Date.now();
    const open = () => Date.now() - started < budget;
    // Les sites lents d'abord écartés, puis les moins récemment vérifiés : si le temps manque, chacun a son tour.
    const order = [...sites].sort((a, b) => Number(!!saved[a.url]?.slow) - Number(!!saved[b.url]?.slow)
        || (saved[a.url]?.at ?? 0) - (saved[b.url]?.at ?? 0));
    let probed = 0, silent = 0;
    for (const site of order) {
        const known = saved[site.url];
        if (!open()) {
            if (known) results[site.url] = {...known, back: false};
            continue;
        }
        let now = probe(site);
        // Un échec bref est vérifié une seconde fois, pour ne pas annoncer une simple coupure.
        if (now.down && !now.slow && open()) now = probe(site);
        probed++;
        if (now.status === 0) silent++;
        const at = Date.now();
        results[site.url] = {status: now.status, slow: now.slow, down: now.down, at,
            since: now.down ? (known?.down ? known.since : at) : undefined,
            back: !now.down && !!known?.down};
    }
    // Aucun site joignable : c'est la connexion du Mac, pas une panne générale.
    if (probed > 1 && silent === probed) throw new Error("network");
    return results;
}

// Une durée plutôt qu'une heure : le bac à sable de Cra ne connaît pas le fuseau du Mac et compte en UTC.
function elapsed(since) {
    const minutes = Math.max(0, Math.floor((Date.now() - since) / 60000));
    if (minutes < 1) return "à l'instant";
    if (minutes < 60) return "depuis " + minutes + " min";
    if (minutes < 48 * 60) return "depuis " + Math.floor(minutes / 60) + " h";
    return "depuis " + Math.floor(minutes / 1440) + " jours";
}

// « /. » mène à « / ». Avec « / », LiveItemPage.shows répond toujours non et Cra ne retire jamais la ligne.
function rowURL(url) { return /^https?:\/\/[^\/]+\/$/.test(url) ? url + "." : url; }

function refresh(input) {
    const results = check(input), wanted = new Set(input.filters);
    const items = [];
    for (const site of sites) {
        const result = results[site.url];
        if (!result) continue;
        let title, subtitle;
        if (result.down) {
            if (!wanted.has("down")) continue;
            title = "🔴 " + site.nom;
            subtitle = (result.status === 0 ? "Ne répond pas" : "Erreur " + result.status) + ", " + elapsed(result.since);
        } else if (wanted.has("up")) {
            title = (result.status === 403 ? "🔒 " : "🟢 ") + site.nom;
            subtitle = result.status === 403 ? "Accès refusé d'ici, état inconnu" : "Répond";
        } else if (result.back && wanted.has("down")) {
            // Annoncé une fois, puis retiré : Cra garde une ligne dont l'onglet a été ouvert, sous son dernier titre.
            title = "✅ " + site.nom;
            subtitle = "Rétabli";
        } else continue;
        items.push({id: site.url, url: rowURL(site.url), title, subtitle, group: site.groupe});
    }
    return {items, actions: [], preservedGroups: [], state: {sites: JSON.stringify(results)}};
}

function siteOf(url) {
    const origin = /^https?:\/\/[^\/?#]+/.exec(url ?? "")?.[0];
    return origin && sites.find(site => site.url.startsWith(origin + "/"));
}

return {
    describe() { return presentation; },
    refresh,
    signIn() {
        const url = sites[0].url;
        return {
            title: "Ouvrir " + sites[0].nom, url, warning: "Services inaccessibles.",
            emptyText: "Tout répond", failureText: "Impossible de vérifier les services.", failureURL: url,
            instanceLabel: "Services", detailLabel: "Services"
        };
    },
    // Ouvrir un site connu en panne le revérifie ; les autres visites ne relancent rien.
    pageChanged(input) {
        const site = siteOf(input.url);
        const again = site && site !== siteOf(input.previousURL) && savedOf(input.state)[site.url]?.down;
        return {state: input.state ?? {}, refreshAfter: again ? [2] : [], checkSignIn: false};
    }
};

// Fabrique le plugin avec les sites de sites.json. Usage : node generer.mjs <dossier de sortie> [sites.json]
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const here = name => fileURLToPath(new URL(name, import.meta.url));
export function script(sites) {
    const source = readFileSync(here("plugin/main.js"), "utf8"), slot = "const sites = [];";
    if (source.split(slot).length !== 2) throw new Error("Emplacement de la liste introuvable dans main.js");
    return source.replace(slot, () => "const sites = " + JSON.stringify(sites, null, 4) + ";");
}
export function read(path) {
    const sites = JSON.parse(readFileSync(path, "utf8")).map(({nom, url, groupe}) => {
        const parsed = new URL(url);
        if (!nom || !groupe || !/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) throw new Error("Site invalide : " + url);
        return {nom, url: parsed.href, groupe};
    });
    if (!sites.length || new Set(sites.map(s => s.url)).size !== sites.length) throw new Error("Liste vide ou adresse en double");
    return sites;
}
export function manifest(sites) {
    return {
        id: "services.pannes", name: "Services", version: "1.0.0", apiVersion: 1, entry: "main.js",
        command: {title: "Nouveau dossier Services", description: "Ajoute un dossier avec tes sites en panne.",
            triggers: ["live folder", "services", "pannes", "status", "uptime"]},
        sessionOrigins: [...new Set(sites.map(s => new URL(s.url).origin))]
    };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [out, path = here("sites.json")] = process.argv.slice(2);
    if (!existsSync(path)) { console.error("Copie d'abord sites.example.json vers sites.json, puis mets-y tes sites."); process.exit(66); }
    const sites = read(path);
    mkdirSync(out, {recursive: true});
    writeFileSync(out + "/main.js", script(sites));
    writeFileSync(out + "/manifest.json", JSON.stringify(manifest(sites), null, 2) + "\n");
    copyFileSync(here("plugin/icon.svg"), out + "/icon.svg");
    console.log(sites.length + " sites surveillés.");
}

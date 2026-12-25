# Loupe

Une fenêtre où coller un texte pour savoir ce que c'est : JWT, Base64, URL, adresse IPv4 et sous-réseau, date Unix, nombre, hexadécimal, empreinte. Elle encode aussi en Base64 et en URL, et calcule SHA-256, SHA-512, SHA-1 et MD5. Un clic sur une valeur la copie.

## Installer

Settings > Extensions > **Add Unpacked Extension…**, puis le dossier `perso/loupe/extension`. Quitter Cra (`⌘Q`) et le rouvrir. Raccourci : `⌃⇧L`.

## À savoir

- L'extension n'a aucune permission. Son manifeste interdit tout accès au réseau, et rien n'est gardé : fermer la fenêtre efface le texte.
- La signature d'un JWT n'est pas vérifiée. IPv6 n'est pas pris en charge.
- Une empreinte est celle du texte tel que collé, espaces et retours à la ligne compris.
- Prévu ensuite : « Ce site » (en-têtes, cookies, tiers) et « Lien » (vraie adresse, redirections).

## Tester

`perso/loupe/essai.sh` teste les calculs, puis la fenêtre dans CraDev. `--install` met à jour la copie de Cra.

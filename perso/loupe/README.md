# Loupe

Une fenêtre où coller un texte pour savoir ce que c'est : JWT, Base64, URL, adresse IPv4 et sous-réseau, date Unix, nombre, hexadécimal, empreinte. Elle encode aussi en Base64 et en URL, et calcule SHA-256, SHA-512, SHA-1 et MD5. Un clic sur une valeur la copie.

L'onglet **Ce site** explique la page ouverte : HTTPS, en-têtes de sécurité, cookies lisibles par les scripts, autres domaines contactés.

## Installer

Settings > Extensions > **Add Unpacked Extension…**, puis le dossier `perso/loupe/extension`. Quitter Cra (`⌘Q`) et le rouvrir. Raccourci : `⌃⇧L`.

## À savoir

- « Outils » n'envoie rien : le manifeste interdit tout accès au réseau à la fenêtre, et rien n'est gardé.
- « Ce site » ne lit que la page ouverte, et seulement au clic (`activeTab`, `scripting`). Si la page n'est plus en cache, il redemande ses en-têtes au site (`HEAD`), sans rien scanner.
- Un en-tête absent n'est pas une faille. Les cookies `HttpOnly` ne sont pas visibles, et le navigateur ne retient que les 250 premiers fichiers chargés par la page.
- La signature d'un JWT n'est pas vérifiée. IPv6 n'est pas pris en charge.
- Une empreinte est celle du texte tel que collé, espaces et retours à la ligne compris.
- Prévu ensuite : « Lien » (vraie adresse, redirections).

## Tester

`perso/loupe/essai.sh` teste les calculs, puis la fenêtre dans CraDev. `--install` met à jour la copie de Cra.

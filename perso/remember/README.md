# Remember

Une note attachée à une page ou à tout un site. Elle réapparaît en bas à droite quand on y retourne.

## Installer

1. Settings > Extensions > **Add Unpacked Extension…**, puis le dossier `perso/remember/extension`.
2. Quitter Cra (`⌘Q`) et le rouvrir.
3. Sur une page, `⌃⇧N` (ou l'icône Remember) ouvre la note.

## À savoir

- Les notes restent dans le stockage de l'extension, sur ce Mac. Rien n'est envoyé.
- L'extension tourne sur tous les sites web, car elle doit regarder si l'adresse a une note. Elle ne lit pas le contenu des pages.
- **Supprimer l'extension de Cra efface les notes.** Avant, « Copier toutes mes notes ». Pour une mise à jour : `perso/remember/essai.sh --install`.
- Pas de note sur les pages ouvertes avec le moteur de Safari (Netflix…) : les extensions n'y tournent pas.

## Tester

`perso/remember/essai.sh` teste les règles, puis l'extension dans CraDev avec des données jetables.

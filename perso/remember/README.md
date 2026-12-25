# Remember

Une note attachée à une page ou à tout un site. Elle réapparaît en bas à droite quand on y retourne.
Une note peut avoir une étiquette (Stage, École, À lire, Achat, Échéance, Inspiration) et une date de rappel. Ce jour-là, l'icône porte une pastille avec le nombre de rappels.

## Installer

1. Settings > Extensions > **Add Unpacked Extension…**, puis le dossier `perso/remember/extension`.
2. Quitter Cra (`⌘Q`) et le rouvrir.
3. Sur une page, `⌃⇧N` (ou l'icône Remember) ouvre la note.

## À savoir

- Les notes restent dans le stockage de l'extension, sur ce Mac. Rien n'est envoyé.
- L'extension tourne sur tous les sites web, car elle doit regarder si l'adresse a une note. Elle ne lit pas le contenu des pages.
- **Supprimer l'extension de Cra efface les notes.** Avant, « Copier toutes mes notes ». Pour une mise à jour : `perso/remember/essai.sh --install`.
- Pas de note sur les pages ouvertes avec le moteur de Safari (Netflix…) : les extensions n'y tournent pas.

- La pastille est recalculée au démarrage, à chaque changement et toutes les 30 minutes. Il n'y a pas de notification macOS.
- La page d'accueil peut lire les rappels du jour, seulement après « Autoriser » dans la fenêtre de Remember.
- Les étiquettes sont dans `extension/notes.js`.

## Tester

`perso/remember/essai.sh` teste les règles, puis l'extension dans CraDev avec des données jetables.
Il arrive que CraDev n'ouvre aucune fenêtre d'extension pendant un essai (« extension popup not shown »), même avec la version 1.0.1 : relancer. Un seul essai à la fois.

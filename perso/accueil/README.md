# Accueil

Une page de nouvel onglet pour Cra : l'heure, un paysage qui suit le vrai soleil, l'heure au Québec ou en France, une recherche, mes sites, mes agendas, mes comptes à rebours et mes rappels.
C'est une petite extension, sans aucun service extérieur sauf Google Agenda.

## Installer

1. Settings > Extensions > **Add Unpacked Extension…**, puis le dossier `perso/accueil/extension`. Quitter Cra (`⌘Q`) et le rouvrir : il ne charge les extensions qu'au démarrage.
2. Settings > General > **New tab opens** > Web Page, adresse laissée vide.
3. `⌘T`, puis « Afficher mon agenda ici » et coller l'adresse secrète iCal (Google Agenda > Paramètres > l'agenda > Intégrer l'agenda).

**Personnaliser**, en haut à droite, ajoute ou retire des agendas et des comptes à rebours (les deux plus proches s'affichent), et relie Remember : cliquer sur « Relier Remember », puis « Autoriser » dans la fenêtre de Remember. Remember ne donne que les rappels arrivés à leur date.

Pour revenir en arrière : New tab opens > Command Bar.

## À savoir

- L'adresse secrète et les prochains événements restent dans le stockage de l'extension, sur ce Mac. Rien de tout ça n'est dans ce dépôt.
- L'agenda est relu toutes les dix minutes quand la page est ouverte. Hors ligne, il montre le dernier connu.
- Les sites sont en haut de `extension/page.js`. Le soleil est celui de Paris ou du Québec, selon le fuseau du Mac.
- `extension/calendrier.js` est une copie de la lecture iCal du plugin Aujourd'hui ; un test vérifie qu'elle est identique.
- Cra garde une copie du dossier : après un changement, lancer `perso/accueil/essai.sh --install` et redémarrer Cra.

## Tester

`perso/accueil/essai.sh` teste les calculs, puis la page dans CraDev avec des données jetables et un agenda inventé.

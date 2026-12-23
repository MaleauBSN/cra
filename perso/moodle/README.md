# Moodle pour Cra

Un Live Folder qui affiche les échéances à venir de Moodle, avec un ✓ devant les devoirs remis, puis les
nouvelles notes et les annonces des 7 derniers jours. Il lit les pages de Moodle avec la session du profil :
aucun jeton, aucun mot de passe.

Une nouvelle note est annoncée sans sa valeur, qui n'est jamais gardée. La première lecture d'un cours sert de repère :
les notes déjà présentes ne sont pas annoncées. Les notifications de Moodle demandent des requêtes POST, que
`cra.session.fetch` ne permet pas : les annonces viennent du forum « Annonces » de chaque cours.

    perso/pack.sh moodle            # teste, puis crée perso/build/moodle-cra.zip
    perso/pack.sh moodle --install  # met aussi à jour la copie déjà installée dans Cra

Première installation : Settings > Plugins > Add Plugin…, puis ⌘T > « Nouveau dossier Moodle ».
Après une mise à jour : Reload Plugins, puis la flèche ↻ de la ligne du dossier.

Le plugin reste hors de `resources/live-folder-plugins` : un plugin intégré au même identifiant
passerait avant la copie installée. Les pages des tests sont inventées.

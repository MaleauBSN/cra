# Moodle pour Cra

Un Live Folder qui affiche les échéances à venir de Moodle, avec un ✓ devant les devoirs remis.
Il lit la page « Événements à venir » et la page de chaque devoir avec la session du profil :
aucun jeton, aucun mot de passe.

    perso/pack.sh moodle            # teste, puis crée perso/build/moodle-cra.zip
    perso/pack.sh moodle --install  # met aussi à jour la copie déjà installée dans Cra

Première installation : Settings > Plugins > Add Plugin…, puis ⌘T > « Nouveau dossier Moodle ».
Après une mise à jour : Reload Plugins, puis la flèche ↻ de la ligne du dossier.

Le plugin reste hors de `resources/live-folder-plugins` : un plugin intégré au même identifiant
passerait avant la copie installée. Les pages des tests sont inventées.

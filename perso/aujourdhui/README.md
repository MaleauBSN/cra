# Aujourd'hui pour Cra

Un Live Folder qui affiche les cours et rendez-vous du jour (ceux du lendemain une fois la journée finie), puis les
devoirs Moodle non remis d'ici 3 jours. L'agenda est lu à son adresse secrète iCal, Moodle avec la session du profil.

L'adresse secrète permet de lire tout l'agenda. Elle est demandée à la création du dossier et gardée dans les données de
Cra (`sidebar.json`) : jamais dans ce dépôt, ni dans les tests. **Avec Sync iCloud activé, elle part aussi sur iCloud**,
avec le reste de la barre latérale. Pour la révoquer : Google Agenda > Paramètres > l'agenda > Réinitialiser.

L'hôte des plugins ne connaît que le temps universel : le plugin calcule lui-même les fuseaux et les répétitions
(jour, semaine, mois, année ; pas BYYEARDAY, BYWEEKNO ni les répétitions à l'heure).

    perso/pack.sh aujourdhui            # teste, puis crée perso/build/aujourdhui-cra.zip
    perso/pack.sh aujourdhui --install  # met aussi à jour la copie déjà installée dans Cra

Première installation : Settings > Plugins > Add Plugin…, puis ⌘T > « Nouveau dossier Aujourd'hui ».
Les agendas et les cours des tests sont inventés.

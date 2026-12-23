# Localhost pour Cra

Un Live Folder avec les serveurs de développement qui tournent sur ce Mac : titre de la page, port, et ⚠ si le
serveur renvoie une erreur 5xx. Il interroge `/` sur chaque port toutes les 2 minutes (réglable dans le menu du dossier).

    perso/pack.sh localhost            # teste, puis crée perso/build/localhost-cra.zip
    perso/pack.sh localhost --install  # met aussi à jour la copie déjà installée dans Cra

Ajouter un port : dans `plugin/main.js` et dans `sessionOrigins` de `plugin/manifest.json`. Cra n'accorde les
adresses d'un dossier qu'à sa création : recrée ensuite le dossier. Seul `http://localhost` est lu, pas HTTPS.

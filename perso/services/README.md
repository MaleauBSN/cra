# Services pour Cra

Un Live Folder qui n'affiche que les sites en panne : pas de réponse ou erreur 5xx, vérifiée deux fois. Vide, tout
répond. Le menu du dossier peut aussi montrer les sites qui répondent. Vérification toutes les 5 minutes, Cra ouvert.

    cp perso/services/sites.example.json perso/services/sites.json   # puis mets-y tes sites
    perso/pack.sh services            # teste, puis crée perso/build/services-cra.zip
    perso/pack.sh services --install  # met aussi à jour la copie déjà installée dans Cra

`sites.json` et le plugin fabriqué restent sur ce Mac (`perso/.gitignore`). Cra n'accorde les adresses d'un dossier
qu'à sa création : après un changement de liste, recrée le dossier. Un site qui répond 403 est accessible mais refuse ce
Mac : une panne derrière ce refus ne se voit pas.

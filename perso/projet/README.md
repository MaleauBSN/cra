# projet

`projet <nom>` ouvre un projet : éditeur, serveur local, puis ses pages dans Cra dès que le serveur répond. Ctrl+C arrête
le serveur. `projet` seul liste les projets.

    cp perso/projet/projet ~/.local/bin/projet                                  # installer ou mettre à jour
    mkdir -p ~/.config/projet
    cp perso/projet/projets.example.json ~/.config/projet/projets.json          # la première fois
    python3 perso/projet/test_projet.py                                         # tests

`projets.json` reste sur ce Mac. `commande` s'exécute telle quelle dans le dossier du serveur ; `besoin` donne la commande
d'installation à afficher quand `chemin` n'existe pas.

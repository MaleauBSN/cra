#!/bin/bash
# Essaie la page d'accueil : les calculs, puis la page dans CraDev avec des données jetables.
#   perso/accueil/essai.sh --install   met à jour la copie déjà ajoutée dans Cra sans perdre les réglages (redémarrer Cra ensuite)
set -euo pipefail
cd "$(dirname "$0")/../.."
node perso/accueil/tests/run.mjs
if [ "${1:-}" = "--install" ]; then
  for manifest in "$HOME/Library/Application Support/Cra/Extensions"/*/manifest.json; do
    [ -f "$manifest" ] && [ "$(plutil -extract name raw "$manifest")" = "Accueil" ] || continue
    cp perso/accueil/extension/* "$(dirname "$manifest")/"
    echo "Copie mise à jour. Quitte et rouvre Cra."
    exit 0
  done
  echo "Accueil n'est pas encore dans Cra : Settings > Extensions > Add Unpacked Extension…" >&2
  exit 1
fi
COPY=Tests/Scenarios/perso-accueil.scenario
# Les deux dossiers s'appellent « extension » : Remember passe par une copie à son nom.
TEMP=$(mktemp -d)
trap 'rm -rf "$COPY" "$TEMP"' EXIT
cp -R perso/remember/extension "$TEMP/remember"
sed "s#^extension perso#extension $PWD/perso#; s#REMEMBER#$TEMP/remember#" perso/accueil/tests/accueil.scenario > "$COPY"
CRA_APP="${CRA_APP:-build/CraDev.app}" scripts/scenario.sh perso-accueil

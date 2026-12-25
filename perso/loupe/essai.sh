#!/bin/bash
# Teste Loupe : les calculs, puis la fenêtre dans CraDev avec des données jetables.
#   perso/loupe/essai.sh --install   met à jour la copie déjà ajoutée dans Cra (redémarrer Cra ensuite)
set -euo pipefail
cd "$(dirname "$0")/../.."
node perso/loupe/tests/run.mjs
if [ "${1:-}" = "--install" ]; then
  for manifest in "$HOME/Library/Application Support/Cra/Extensions"/*/manifest.json; do
    [ -f "$manifest" ] && [ "$(plutil -extract name raw "$manifest")" = "Loupe" ] || continue
    cp perso/loupe/extension/* "$(dirname "$manifest")/"
    echo "Copie mise à jour. Quitte et rouvre Cra."
    exit 0
  done
  echo "Loupe n'est pas encore dans Cra : Settings > Extensions > Add Unpacked Extension…" >&2
  exit 1
fi
COPY=Tests/Scenarios/perso-loupe.scenario
TEMP=$(mktemp -d)
python3 -I perso/loupe/tests/serveur.py 8141 > "$TEMP/serveur.log" & SERVEUR=$!
trap 'kill $SERVEUR; rm -rf "$COPY" "$TEMP"' EXIT
# La copie d'essai écrit ce qu'affiche la fenêtre dans le titre de la page : un scénario ne peut pas lire une fenêtre d'extension.
cp -R perso/loupe/extension "$TEMP/loupe"
cp perso/loupe/tests/rapport.js "$TEMP/loupe/"
sed -i '' 's#<script src="popup.js"></script>#&<script src="rapport.js"></script>#' "$TEMP/loupe/popup.html"
sed "s#LOUPE#$TEMP/loupe#" perso/loupe/tests/loupe.scenario > "$COPY"
CRA_APP="${CRA_APP:-build/CraDev.app}" scripts/scenario.sh perso-loupe
grep -q "^HEAD /a$" "$TEMP/serveur.log" || { echo "Le serveur n'a pas reçu la vérification des en-têtes." >&2; exit 1; }

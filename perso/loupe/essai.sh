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
trap 'rm -f "$COPY"' EXIT
sed "s#^extension perso#extension $PWD/perso#" perso/loupe/tests/loupe.scenario > "$COPY"
CRA_APP="${CRA_APP:-build/CraDev.app}" scripts/scenario.sh perso-loupe

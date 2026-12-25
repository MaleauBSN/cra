#!/bin/bash
# Teste Remember : les règles, puis l'extension dans CraDev avec des données jetables.
#   perso/remember/essai.sh --install   met à jour la copie déjà ajoutée dans Cra sans perdre les notes (redémarrer Cra ensuite)
set -euo pipefail
cd "$(dirname "$0")/../.."
node perso/remember/tests/run.mjs
if [ "${1:-}" = "--install" ]; then
  EXTENSIONS="$HOME/Library/Application Support/Cra/Extensions"
  for manifest in "$EXTENSIONS"/*/manifest.json; do
    [ -f "$manifest" ] && [ "$(plutil -extract name raw "$manifest")" = "Remember" ] || continue
    cp perso/remember/extension/* "$(dirname "$manifest")/"
    echo "Copie mise à jour. Quitte et rouvre Cra."
    exit 0
  done
  echo "Remember n'est pas encore dans Cra : Settings > Extensions > Add Unpacked Extension…" >&2
  exit 1
fi
COPY=Tests/Scenarios/perso-remember.scenario
trap 'rm -f "$COPY"' EXIT
sed "s#^extension perso#extension $PWD/perso#" perso/remember/tests/remember.scenario > "$COPY"
CRA_APP="${CRA_APP:-build/CraDev.app}" scripts/scenario.sh perso-remember

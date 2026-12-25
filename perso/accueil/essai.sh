#!/bin/bash
# Essaie la page d'accueil : les calculs, puis la page dans CraDev avec des données jetables.
set -euo pipefail
cd "$(dirname "$0")/../.."
node perso/accueil/tests/run.mjs
COPY=Tests/Scenarios/perso-accueil.scenario
trap 'rm -f "$COPY"' EXIT
sed "s#^extension perso#extension $PWD/perso#" perso/accueil/tests/accueil.scenario > "$COPY"
CRA_APP="${CRA_APP:-build/CraDev.app}" scripts/scenario.sh perso-accueil

#!/bin/bash
# Teste le plugin dans le vrai CraPluginHost, puis crée build/moodle-cra.zip.
#   ./pack.sh            teste et crée le ZIP
#   ./pack.sh --install  met aussi à jour la copie installée dans Cra (puis Settings > Plugins > Reload Plugins)
set -euo pipefail
cd "$(dirname "$0")"
HOST_SOURCE=../../Sources/CraPluginHost/main.swift
HOST=build/CraPluginHost
mkdir -p build
if [ ! -x "$HOST" ] || [ "$HOST_SOURCE" -nt "$HOST" ]; then
  swiftc -swift-version 5 "$HOST_SOURCE" -framework JavaScriptCore -o "$HOST"
fi
node tests/run.mjs "$HOST"
rm -f build/moodle-cra.zip
(cd plugin && zip -qX ../build/moodle-cra.zip manifest.json main.js icon.svg)
echo "ZIP : $PWD/build/moodle-cra.zip"
if [ "${1:-}" = "--install" ]; then
  INSTALLED="$HOME/Library/Application Support/Cra/LiveFolderPlugins/moodle.echeances"
  [ -d "$INSTALLED" ] || { echo "Plugin absent de Cra : ajoute d'abord le ZIP dans Settings > Plugins." >&2; exit 1; }
  cp plugin/manifest.json plugin/main.js plugin/icon.svg "$INSTALLED/"
  echo "Copie installée mise à jour."
fi

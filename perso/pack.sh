#!/bin/bash
# Teste un plugin de ce dossier dans le vrai CraPluginHost, puis crée build/<nom>-cra.zip.
#   perso/pack.sh moodle              teste et crée le ZIP
#   perso/pack.sh localhost --install met aussi à jour la copie installée dans Cra (puis Settings > Plugins > Reload Plugins)
set -euo pipefail
cd "$(dirname "$0")"
NAME="${1:-}"
[ -n "$NAME" ] && [ -f "$NAME/plugin/main.js" ] || { echo "Usage : perso/pack.sh <moodle|localhost|services|aujourdhui> [--install]" >&2; exit 64; }
HOST_SOURCE=../Sources/CraPluginHost/main.swift
HOST=build/CraPluginHost
mkdir -p build
if [ ! -x "$HOST" ] || [ "$HOST_SOURCE" -nt "$HOST" ]; then
  swiftc -swift-version 5 "$HOST_SOURCE" -framework JavaScriptCore -o "$HOST"
fi
node "$NAME/tests/run.mjs" "$HOST"
# Un plugin avec generer.mjs est fabriqué à partir de données locales, absentes du dépôt.
PLUGIN="$NAME/plugin"
if [ -f "$NAME/generer.mjs" ]; then
  PLUGIN="build/$NAME"
  node "$NAME/generer.mjs" "$PLUGIN"
fi
ZIP="$PWD/build/$NAME-cra.zip"
rm -f "$ZIP"
(cd "$PLUGIN" && zip -qX "$ZIP" manifest.json main.js icon.svg)
echo "ZIP : $ZIP"
if [ "${2:-}" = "--install" ]; then
  ID="$(plutil -extract id raw "$PLUGIN/manifest.json")"
  INSTALLED="$HOME/Library/Application Support/Cra/LiveFolderPlugins/$ID"
  [ -d "$INSTALLED" ] || { echo "Plugin absent de Cra : ajoute d'abord le ZIP dans Settings > Plugins." >&2; exit 1; }
  cp "$PLUGIN/manifest.json" "$PLUGIN/main.js" "$PLUGIN/icon.svg" "$INSTALLED/"
  echo "Copie installée mise à jour."
fi

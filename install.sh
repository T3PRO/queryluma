#!/usr/bin/env bash
# Installs the packaged app (npm run dist → dist/linux-unpacked) as `queryluma` and adds it to the app menu with its icon.
set -euo pipefail
cd "$(dirname "$0")"

SRC=dist/linux-unpacked
[ -x "$SRC/queryluma" ] || { echo "No $SRC/queryluma yet. Run: npm run dist" >&2; exit 1; }

LIB="$HOME/.local/lib/queryluma"
BIN="$HOME/.local/bin"
APPS="$HOME/.local/share/applications"
ICONS="$HOME/.local/share/icons/hicolor"
mkdir -p "$BIN" "$APPS" "$(dirname "$LIB")"

next="$LIB.new.$$"
cp -a "$SRC" "$next"
if [ -d "$LIB" ]; then mv "$LIB" "$LIB.old.$$"; fi
mv "$next" "$LIB"
[ -d "$LIB.old.$$" ] && mv "$LIB.old.$$" "$HOME/.local/lib/.queryluma-previous-$(date +%Y%m%d-%H%M%S)"
ln -sfn "$LIB/queryluma" "$BIN/queryluma"

for icon in build/icons/*x*.png; do
  install -D -m 644 "$icon" "$ICONS/$(basename "$icon" .png)/apps/queryluma.png"
done
cat > "$APPS/queryluma.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=QueryLuma
GenericName=SQL workbench
Comment=Drag-and-drop SQL blocks, missions, ranks and mastery on built-in databases, SQLite files, PostgreSQL and MySQL
Exec=$BIN/queryluma %U
Icon=queryluma
Terminal=false
Categories=Development;Database;
Keywords=sql;database;query;sqlite;postgres;postgresql;mysql;missions;
StartupWMClass=queryluma
DESKTOP

command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q "$ICONS" >/dev/null 2>&1 || true
echo "Installed: $BIN/queryluma → $LIB (menu: QueryLuma)"

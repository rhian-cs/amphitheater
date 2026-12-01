#!/bin/sh
# Install the locally built Amphitheater Audio Layer under ~/.local:
# binary + menu entry + icons (32px tray derivative + the canonical
# 512px brand logo — app grids upscale a 32px icon blurry), mirroring
# install-appimage.sh's conventions (one version on disk, ~/.local/opt
# payload, ~/.local/bin link). Run via the root workspace script
#   pnpm install:layer:linux
# which rebuilds the binary first (with the real capture engine).
# The menu entry also claims the amphitheater:// scheme, so a browser
# can launch the daemon (the daemon re-registers itself on start if
# this entry is ever missing or stale).

set -eu

# layer/ workspace root — this script is one level down, in layer/install/
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)

bin="$root/app/target/release/amphitheater-layer-app"
[ -x "$bin" ] || bin="$root/target/release/amphitheater-layer-app"
[ -x "$bin" ] || { echo "error: no release binary under layer/target/ — run: pnpm install:layer:linux" >&2; exit 1; }

OPT_DIR="$HOME/.local/opt/amphitheater-audio-layer"
BIN_LINK="$HOME/.local/bin/amphitheater-audio-layer"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_DIR/applications"
ICONS_DIR="$DATA_DIR/icons/hicolor"

say() { printf '%s\n' "$1"; }

mkdir -p "$OPT_DIR" "${BIN_LINK%/*}" "$APPS_DIR" \
    "$ICONS_DIR/32x32/apps" "$ICONS_DIR/512x512/apps"
cp -f "$bin" "$OPT_DIR/amphitheater-layer"
chmod 0755 "$OPT_DIR/amphitheater-layer"
ln -sfn "$OPT_DIR/amphitheater-layer" "$BIN_LINK"

icon="$root/app/icons/app-32.png"
if [ -f "$icon" ]; then
    cp -f "$icon" "$ICONS_DIR/32x32/apps/amphitheater-audio-layer.png"
else
    say "warning: app icon missing (layer/app/icons/app-32.png) — regenerate with tools/gen-tray-icons.py"
fi

logo="$root/brand/icon-512.png"
if [ -f "$logo" ]; then
    cp -f "$logo" "$ICONS_DIR/512x512/apps/amphitheater-audio-layer.png"
else
    say "warning: brand logo missing (layer/brand/icon-512.png) — menu icon stays 32px only"
fi

cat > "$APPS_DIR/amphitheater-audio-layer.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=Amphitheater Audio Layer
Exec="$BIN_LINK" %u
Icon=amphitheater-audio-layer
Terminal=false
Categories=Audio;AudioVideo;
MimeType=x-scheme-handler/amphitheater;
ENTRY

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APPS_DIR" || true
fi

# A stale icon-theme.cache makes GTK skip files it doesn't list —
# refresh it whenever the icon dirs are touched (install-appimage.sh
# carries the same guard).
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t "$DATA_DIR/icons/hicolor" || true
fi

say "Installed Amphitheater Audio Layer:"
say "  run from menu:  Amphitheater Audio Layer"
say "  run from shell: $BIN_LINK"
say "  logs + allowlist: \${XDG_DATA_HOME:-\$HOME/.local/share}/amphitheater-audio-layer/"
say "  browser launch: amphitheater:// links open $BIN_LINK"
case ":$PATH:" in
  *":${BIN_LINK%/*}:"*) ;;
  *) say "  note: ${BIN_LINK%/*} is not on your PATH" ;;
esac

#!/bin/sh
# Install the locally built Amphitheater AppImage under ~/.local:
# binary + menu entry + icon. Run via the root workspace script
#   pnpm install:desktop:linux
# which rebuilds the AppImage first (pnpm dist:linux). Re-running
# replaces the installed version — one version on disk at a time.

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)

# Newest build wins (dist:linux can leave older artifacts behind).
app=$(ls -t "$root"/desktop/release/amphitheater-*-x86_64.AppImage 2>/dev/null | head -n 1)
[ -n "$app" ] || { echo "error: no AppImage under desktop/release/ — run: pnpm dist:linux" >&2; exit 1; }
file=${app##*/}
version=$(printf '%s' "$file" | sed 's/^amphitheater-//;s/-x86_64\.AppImage$//')

OPT_DIR="$HOME/.local/opt/amphitheater"
BIN_LINK="$HOME/.local/bin/amphitheater"
BIN_DIR="${BIN_LINK%/*}"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_DIR/applications"
ICONS_DIR="$DATA_DIR/icons/hicolor"

say() { printf '%s\n' "$1"; }

mkdir -p "$OPT_DIR" "$BIN_DIR" "$APPS_DIR"
cp -f "$app" "$OPT_DIR/$file"
chmod 0755 "$OPT_DIR/$file"

for old in "$OPT_DIR"/amphitheater-*.AppImage; do
  [ "$old" = "$OPT_DIR/$file" ] || rm -f "$old"
done

# Launcher: extract the icon + desktop entry the AppImage itself
# carries (electron-builder embeds both) instead of keeping copies
# here — the entry can never disagree with the shipped build.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
"$OPT_DIR/$file" --appimage-extract "usr/share/icons/*" >/dev/null 2>&1 || true
"$OPT_DIR/$file" --appimage-extract "*.desktop" >/dev/null 2>&1 || true

icon_src=$(find "$tmp/squashfs-root/usr/share/icons" -name amphitheater.png 2>/dev/null | head -n 1)
if [ -n "$icon_src" ]; then
  size_dir=${icon_src#*/hicolor/}
  size_dir=${size_dir%%/*}
  mkdir -p "$ICONS_DIR/$size_dir/apps"
  cp "$icon_src" "$ICONS_DIR/$size_dir/apps/amphitheater.png"
else
  say "warning: no icon found inside the AppImage — menu entry uses the default."
fi

desktop_src="$tmp/squashfs-root/amphitheater.desktop"
[ -f "$desktop_src" ] || { echo "error: no desktop entry inside the AppImage" >&2; exit 1; }

ln -sfn "$OPT_DIR/$file" "$BIN_LINK"
# Exec=AppRun → the installed binary; Icon/StartupWMClass/Categories
# stay exactly as electron-builder shipped them.
sed "s|^Exec=.*|Exec=$BIN_LINK %U|" "$desktop_src" > "$APPS_DIR/amphitheater.desktop"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" || true
fi

# A stale icon-theme.cache makes GTK skip files it doesn't list —
# a freshly installed icon is invisible until the cache is
# regenerated. Refresh it whenever we touch the icon dir.
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICONS_DIR" || true
fi

say "Installed Amphitheater $version:"
say "  run from menu:  Amphitheater"
say "  run from shell: $BIN_LINK"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "  note: $BIN_DIR is not on your PATH" ;;
esac
say "Re-run after a rebuild to update; log out/in if the menu icon appears late."

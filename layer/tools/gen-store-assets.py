#!/usr/bin/env python3
"""Generate the Microsoft Store package icons from the brand logo.

The MSIX manifest (store/AppxManifest.xml) names three PNGs, and
Windows reads them for the Start menu entry, the Settings "Apps" list
and the "choose an app" picker. They come from the same 512px RGBA
source as the tray and exe icons (brand/icon-512.png), box-averaged
down by the codec in gen-tray-icons.py — imported here rather than
duplicated, so every icon size in the repo derives one way.

  - store/assets/Square44x44Logo.png    44x44   Start small tile, All Apps list
  - store/assets/Square150x150Logo.png  150x150 Start medium tile, Task Switcher
  - store/assets/Logo.png               50x50   Properties\\Logo

Pure stdlib. Run from layer/:

  python3 tools/gen-store-assets.py

then commit the PNGs; core/tests/store_manifest.rs checks their sizes.
"""

import importlib.util
import pathlib
import sys

# Loading the codec must not litter layer/tools/ with a __pycache__.
sys.dont_write_bytecode = True

LAYER = pathlib.Path(__file__).resolve().parent.parent
SOURCE = LAYER / "brand" / "icon-512.png"
CODEC = LAYER / "tools" / "gen-tray-icons.py"
OUT = LAYER / "store" / "assets"

# File name → edge length in pixels, as the manifest declares them.
SIZES = {
    "Square44x44Logo.png": 44,
    "Square150x150Logo.png": 150,
    "Logo.png": 50,
}


def load_codec():
    """gen-tray-icons.py has a hyphen, so import it by path."""
    spec = importlib.util.spec_from_file_location("gen_tray_icons", CODEC)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main() -> None:
    codec = load_codec()
    width, height, rgba = codec.decode_rgba(SOURCE)
    print(f"{SOURCE.relative_to(LAYER)}: {width}x{height} RGBA decoded")

    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in SIZES.items():
        _, _, pixels = codec.area_average(rgba, width, height, size)
        target = OUT / name
        codec.write_png(target, size, pixels)
        print(f"{target.relative_to(LAYER)}: {size}x{size} ({target.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

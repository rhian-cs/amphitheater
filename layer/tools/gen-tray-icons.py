#!/usr/bin/env python3
"""Generate the tray icon source from the brand logo.

The tray always shows the Amphitheater logo (the same image as the
favicon / desktop app icon) — status is text in the menu and
tooltip, never an icon variant. This decodes the canonical 512px
RGBA source (desktop/build/icon.png, electron-builder's own lookup
file), box-averages it down, and emits:

  - app/src/icons.rs   — the 64px RGBA bytes (crisp on HiDPI
                         Windows notification areas; SNI hosts
                         scale down for their own sizes)
  - app/icons/app-32.png — the .desktop / menu icon the installer
                         stages

Pure stdlib (zlib + struct): no build-time imaging dependency.
Run:  python3 tools/gen-tray-icons.py   (from layer/)
"""

import pathlib
import struct
import zlib

LAYER = pathlib.Path(__file__).resolve().parent.parent
SOURCE = LAYER.parent / "desktop" / "build" / "icon.png"
OUT_RS = LAYER / "app" / "src" / "icons.rs"
OUT_PNG = LAYER / "app" / "icons" / "app-32.png"

EMBED_SIZE = 64
PNG_SIZE = 32


def decode_rgba(path: pathlib.Path) -> tuple[int, int, list[bytes]]:
    """Decode a non-interlaced 8-bit RGBA PNG into (w, h, raw RGBA)."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise SystemExit(f"{path}: not a PNG")

    pos, width, height, bit_depth, color_type = 8, 0, 0, 0, 0
    idat, palette, transparency = bytearray(), [], []

    while pos < len(data):
        (length,), ctype = struct.unpack(">I", data[pos : pos + 4]), data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length  # len + type + data + crc

        if ctype == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk[:10])
        elif ctype == b"PLTE":
            palette = [chunk[i : i + 3] for i in range(0, len(chunk), 3)]
        elif ctype == b"tRNS":
            transparency = chunk
        elif ctype == b"IDAT":
            idat += chunk
        elif ctype == b"IEND":
            break

    if bit_depth != 8 or color_type != 6:  # 6 = RGBA
        raise SystemExit(f"{path}: expected 8-bit RGBA, got depth={bit_depth} type={color_type}")

    stride = width * 4
    raw = zlib.decompress(bytes(idat))
    rows, prev = [], bytes(stride)
    for y in range(height):
        start = y * (stride + 1)
        filter_type, row = raw[start], bytearray(raw[start + 1 : start + 1 + stride])

        if filter_type == 1:  # Sub
            for i in range(4, stride):
                row[i] = (row[i] + row[i - 4]) & 0xFF
        elif filter_type == 2:  # Up
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif filter_type == 3:  # Average
            for i in range(stride):
                left = row[i - 4] if i >= 4 else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif filter_type == 4:  # Paeth
            for i in range(stride):
                a = row[i - 4] if i >= 4 else 0
                b, c = prev[i], (prev[i - 4] if i >= 4 else 0)
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                nearest = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                row[i] = (row[i] + nearest) & 0xFF
        elif filter_type != 0:
            raise SystemExit(f"{path}: unsupported filter {filter_type}")

        rows.append(bytes(row))
        prev = row

    return width, height, b"".join(rows)


def box_average(rgba: list[bytes], width: int, height: int, size: int) -> tuple[int, int, list[bytes]]:
    """Average each size×size source block into one output pixel.

    512→64 and 512→32 are exact power-of-two folds; no sampling
    artifacts, and the math stays integer.
    """
    if width % size or height % size:
        raise SystemExit(f"source {width}x{height} doesn't fold evenly into {size}px blocks")

    block = width // size
    out = []
    for oy in range(size):
        for ox in range(size):
            r = g = b = a = 0
            for y in range(oy * block, (oy + 1) * block):
                base = (y * width + ox * block) * 4
                for x in range(block):
                    px = rgba[base + x * 4 : base + x * 4 + 4]
                    r, g, b, a = r + px[0], g + px[1], b + px[2], a + px[3]
            n = block * block
            out.append(bytes((r // n, g // n, b // n, a // n)))

    return size, size, out


def write_png(path: pathlib.Path, size: int, pixels: list[bytes]) -> None:
    def chunk(ctype: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body))

    stride = size * 4
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # filter: none
        row = b"".join(pixels[y * size + x] for x in range(size))
        raw += row

    png = b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)),
            chunk(b"IDAT", zlib.compress(raw, 9)),
            chunk(b"IEND", b""),
        ]
    )
    path.write_bytes(png)


def write_icons_rs(path: pathlib.Path, size: int, pixels: list[bytes]) -> None:
    lines = []
    for y in range(size):
        row = b"".join(pixels[y * size + x] for x in range(size))
        lines.append("    " + " ".join(f"{b}," for b in row))

    path.write_text(
        "// @generated by tools/gen-tray-icons.py — do not edit by hand.\n"
        f"// Source: desktop/build/icon.png (the brand logo, {size}x{size}).\n"
        "use crate::tray::TrayImage;\n"
        "\n"
        f"pub const APP_ICON: TrayImage = TrayImage {{\n"
        f"    width: {size},\n"
        f"    height: {size},\n"
        "    rgba: &[\n"
        + "\n".join(lines)
        + "\n"
        "    ],\n"
        "};\n"
    )


def main() -> None:
    width, height, rgba = decode_rgba(SOURCE)
    print(f"{SOURCE.name}: {width}x{height} RGBA decoded")

    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)

    _, _, png_px = box_average(rgba, width, height, PNG_SIZE)
    write_png(OUT_PNG, PNG_SIZE, png_px)
    print(f"{OUT_PNG.relative_to(LAYER)}: {PNG_SIZE}x{PNG_SIZE}")

    _, _, embed_px = box_average(rgba, width, height, EMBED_SIZE)
    write_icons_rs(OUT_RS, EMBED_SIZE, embed_px)
    print(f"{OUT_RS.relative_to(LAYER)}: {EMBED_SIZE}x{EMBED_SIZE} ({EMBED_SIZE * EMBED_SIZE * 4} bytes)")


if __name__ == "__main__":
    main()

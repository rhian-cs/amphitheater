#!/usr/bin/env python3
"""Generate the tray icon source from the brand logo.

The tray always shows the Amphitheater logo (the same image as the
favicon) — status is text in the menu and
tooltip, never an icon variant. This decodes the canonical 512px
RGBA source (brand/icon-512.png, moved here from the deleted
desktop package's build icon), box-averages it down, and emits:

  - app/src/icons.rs   — the 64px RGBA bytes (crisp on HiDPI
                         Windows notification areas; SNI hosts
                         scale down for their own sizes)
  - app/icons/app-32.png — the .desktop / menu icon the installer
                         stages
  - app/icons/app.ico    — the multi-size exe icon (16→256, PNG
                         entries) the Windows build embeds as its
                         VERSIONINFO icon via winresource

Pure stdlib (zlib + struct): no build-time imaging dependency.
Run:  python3 tools/gen-tray-icons.py   (from layer/)
"""

import pathlib
import struct
import zlib

LAYER = pathlib.Path(__file__).resolve().parent.parent
SOURCE = LAYER / "brand" / "icon-512.png"
OUT_RS = LAYER / "app" / "src" / "icons.rs"
OUT_PNG = LAYER / "app" / "icons" / "app-32.png"
OUT_ICO = LAYER / "app" / "icons" / "app.ico"

EMBED_SIZE = 64
PNG_SIZE = 32
# Explorer/taskbar picks: 16 (title bar/small), 24 (taskbar on some
# DPI), 32 (medium icons/taskbar), 48 (large icons), 64, 128, 256
# (extra-large / .ico default). PNG-compressed entries load on
# Vista+ — the resource loader and Explorer both accept them at
# every size (PIL emits all-PNG icos too).
ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)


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


def area_average(rgba: list[bytes], width: int, height: int, size: int) -> tuple[int, int, list[bytes]]:
    """Area-weighted downscale to size×size, integer math only.

    Fixed-point coverage (1<<16 units per source pixel): each output
    pixel averages the source rectangle it covers, including partial
    edge rows/columns. Exact power-of-two folds reduce to the plain
    box average — regenerating on an unchanged source must leave
    icons.rs and app-32.png byte-identical.
    """

    SCALE = 1 << 16
    sx, sy = width * SCALE // size, height * SCALE // size
    out = []

    for oy in range(size):
        y0, y1 = oy * sy, (oy + 1) * sy
        for ox in range(size):
            x0, x1 = ox * sx, (ox + 1) * sx
            r = g = b = a = weight = 0

            for y in range(y0 >> 16, (y1 + SCALE - 1) >> 16):
                wy = min(y1, (y + 1) << 16) - max(y0, y << 16)
                base = y * width * 4
                for x in range(x0 >> 16, (x1 + SCALE - 1) >> 16):
                    wx = min(x1, (x + 1) << 16) - max(x0, x << 16)
                    w = wx * wy >> 16
                    i = base + x * 4
                    r += rgba[i] * w
                    g += rgba[i + 1] * w
                    b += rgba[i + 2] * w
                    a += rgba[i + 3] * w
                    weight += w

            out.append(bytes((r // weight, g // weight, b // weight, a // weight)))

    return size, size, out


def encode_png(size: int, pixels: list[bytes]) -> bytes:
    def chunk(ctype: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body))

    stride = size * 4
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # filter: none
        row = b"".join(pixels[y * size + x] for x in range(size))
        raw += row

    return b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)),
            chunk(b"IDAT", zlib.compress(raw, 9)),
            chunk(b"IEND", b""),
        ]
    )


def write_png(path: pathlib.Path, size: int, pixels: list[bytes]) -> None:
    path.write_bytes(encode_png(size, pixels))


def write_ico(path: pathlib.Path, frames: list[tuple[int, bytes]]) -> None:
    """Assemble PNG frames into an .ico (ICONDIR + entries + blobs)."""
    header = struct.pack("<HHH", 0, 1, len(frames))
    entries, offset = b"", 6 + 16 * len(frames)

    for size, png in frames:
        entries += struct.pack(
            "<BBBBHHII",
            size % 256,  # width byte; 256 encodes as 0
            size % 256,
            0,          # palette colors
            0,          # reserved
            1,          # color planes
            32,         # bits per pixel
            len(png),
            offset,
        )
        offset += len(png)

    path.write_bytes(header + entries + b"".join(png for _, png in frames))


def write_icons_rs(path: pathlib.Path, size: int, pixels: list[bytes]) -> None:
    lines = []
    for y in range(size):
        row = b"".join(pixels[y * size + x] for x in range(size))
        lines.append("    " + " ".join(f"{b}," for b in row))

    path.write_text(
        "// @generated by tools/gen-tray-icons.py — do not edit by hand.\n"
        f"// Source: brand/icon-512.png (the brand logo, 512px source, {size}x{size} embed).\n"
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

    _, _, png_px = area_average(rgba, width, height, PNG_SIZE)
    write_png(OUT_PNG, PNG_SIZE, png_px)
    print(f"{OUT_PNG.relative_to(LAYER)}: {PNG_SIZE}x{PNG_SIZE}")

    _, _, embed_px = area_average(rgba, width, height, EMBED_SIZE)
    write_icons_rs(OUT_RS, EMBED_SIZE, embed_px)
    print(f"{OUT_RS.relative_to(LAYER)}: {EMBED_SIZE}x{EMBED_SIZE} ({EMBED_SIZE * EMBED_SIZE * 4} bytes)")

    frames = []
    for size in ICO_SIZES:
        _, _, px = area_average(rgba, width, height, size)
        frames.append((size, encode_png(size, px)))

    write_ico(OUT_ICO, frames)
    print(f"{OUT_ICO.relative_to(LAYER)}: {'/'.join(str(s) for s in ICO_SIZES)} px")


if __name__ == "__main__":
    main()

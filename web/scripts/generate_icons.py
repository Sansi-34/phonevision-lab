"""
Continuum (PhoneVision Lab) — 多平台高清应用图标生成工具（含小尺寸光学微调）。

职责：从统一视觉语言生成桌面便携包所需的全部平台图标：
  - web/packaging/assets/app.png      (512x512 RGBA PNG，控制窗与通用图标)
  - web/packaging/assets/app.ico      (Windows 全 DPI 9 档 ICO：16..256 px，含 32-bit BMP DIB 清晰小图)
  - web/packaging/assets/AppIcon.icns (macOS Apple ICNS：16..1024 px 含 Retina)

为什么做分尺寸光学微调（Optical Sizing）：
  - 若直接把 256px/512px 图标简单缩放到 16px / 24px / 32px，细线条和外留白会在
    Windows 任务栏与标题栏里变成灰白虚化的一团。
  - 本工具针对 16..48px 每个 Windows 常见 DPI 尺寸（100%/125%/150%/200%）动态微调
    画布占比、线宽与遮罩间隙，并以 4x 超采样矢量渲染后直接生成 32-bit BGRA BMP 帧
    写入 ICO，确保任务栏、标题栏、Alt+Tab 与资源管理器全尺寸刀锋锐利。
"""
from __future__ import annotations

import argparse
import io
import os
import struct
import sys
from typing import Iterable

from PIL import Image, ImageFilter

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_WEB_ROOT = os.path.dirname(_SCRIPT_DIR)
DEFAULT_SVG = os.path.join(_WEB_ROOT, "static", "icon.svg")
DEFAULT_ASSETS_DIR = os.path.join(_WEB_ROOT, "packaging", "assets")

# Windows 全 DPI 覆盖尺寸（100%=16/32, 125%=20/40, 150%=24/48, 200%=32/64 + 大图）
ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]

# macOS ICNS 标准现代 PNG 图标块（OSType -> 像素边长）。
ICNS_TYPES: list[tuple[bytes, int]] = [
    (b"icp4", 16),
    (b"icp5", 32),
    (b"icp6", 64),
    (b"ic07", 128),
    (b"ic08", 256),
    (b"ic09", 512),
    (b"ic10", 1024),
    (b"ic11", 32),
    (b"ic12", 64),
    (b"ic13", 256),
    (b"ic14", 512),
]


def build_optical_svg(dim: int) -> str:
    """按目标像素边长生成光学微调后的 Continuum 矢量 SVG。

    - <= 20px：超精简醒目轮廓（略去极小内环拥挤像素，保留标志性圆角手机框 + 对角流线，
               在 16x16 标题栏小图标里一眼清晰不糊成一团）。
    - 24..48px：满幅圆角底板 + 光学加粗线宽，完整呈现 Continuum 莫比乌斯循环结构，
                边缘干脆锐利不发虚。
    - >= 64px：标准高精比例，与 web/static/icon.svg 视觉完全一致。
    """
    if dim <= 20:
        # 16px / 20px 极小标题栏尺寸：精炼高对比，拒绝任何糊成灰块的细碎线条
        return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <mask id="rp-cut-xs">
      <rect width="100" height="100" fill="white"/>
      <path d="M 76 23 C 76 32, 72 37, 63 44 L 37 56 C 28 63, 24 68, 24 77"
            fill="none" stroke="black" stroke-width="19.5" stroke-linecap="butt"/>
    </mask>
  </defs>
  <rect x="1" y="1" width="98" height="98" rx="24" fill="#141517" stroke="#2D3036" stroke-width="2.0"/>
  <g mask="url(#rp-cut-xs)">
    <rect x="24" y="13" width="52" height="74" rx="13" fill="none" stroke="#FFFFFF" stroke-width="10.0"/>
  </g>
  <path d="M 76 22 C 76 32, 72 37, 63 44 L 37 56 C 28 63, 24 68, 24 78"
        fill="none" stroke="#FFFFFF" stroke-width="10.0" stroke-linecap="round"/>
</svg>"""

    if dim <= 32:
        # 24px / 32px Windows 任务栏黄金尺寸：舒展外框 + 清晰黑缝呼吸感 + 微妙圆角轮廓
        if dim <= 24:
            # 24px Win11 100% 缩放任务栏：舒展外框 + 精炼线宽，确保内外黑缝完全分离不拥挤
            return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <mask id="rp-cut-24">
      <rect width="100" height="100" fill="white"/>
      <path d="M 77 23.5 C 77 32.5, 73 37.5, 64 43.8 L 36 56.2 C 27 62.5, 23 67.5, 23 76.5"
            fill="none" stroke="black" stroke-width="15.5" stroke-linecap="butt"/>
    </mask>
  </defs>
  <rect x="1" y="1" width="98" height="98" rx="23" fill="#141517" stroke="#2B2E35" stroke-width="2.0"/>
  <g mask="url(#rp-cut-24)">
    <path d="M 56.9 45.4 A 9.8 9.8 0 1 0 43.1 45.4 L 56.9 54.6 A 9.8 9.8 0 1 1 43.1 54.6"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 23 66 L 23 23.5 A 11.5 11.5 0 0 1 34.5 12 L 65.5 12 A 11.5 11.5 0 0 1 77 23.5"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 77 34 L 77 76.5 A 11.5 11.5 0 0 1 65.5 88 L 34.5 88 A 11.5 11.5 0 0 1 23 76.5"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
  </g>
  <path d="M 77 23.0 C 77 32.5, 73 37.5, 64 43.8 L 36 56.2 C 27 62.5, 23 67.5, 23 77.0"
        fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="round"/>
</svg>"""
        return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <mask id="rp-cut-32">
      <rect width="100" height="100" fill="white"/>
      <path d="M 75 24 C 75 32.5, 71.5 37.5, 63.5 43.8 L 36.5 56.2 C 28.5 62.5, 25 67.5, 25 76"
            fill="none" stroke="black" stroke-width="15.0" stroke-linecap="butt"/>
    </mask>
  </defs>
  <rect x="1" y="1" width="98" height="98" rx="23" fill="#141517" stroke="#2B2E35" stroke-width="1.8"/>
  <g mask="url(#rp-cut-32)">
    <path d="M 57.6 45.1 A 10.6 10.6 0 1 0 42.4 45.1 L 57.6 54.9 A 10.6 10.6 0 1 1 42.4 54.9"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 25 66 L 25 24 A 11 11 0 0 1 36 13 L 64 13 A 11 11 0 0 1 75 24"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 75 34 L 75 76 A 11 11 0 0 1 64 87 L 36 87 A 11 11 0 0 1 25 76"
          fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="butt" stroke-linejoin="round"/>
  </g>
  <path d="M 75 23.5 C 75 32.5, 71.5 37.5, 63.5 43.8 L 36.5 56.2 C 28.5 62.5, 25 67.5, 25 76.5"
        fill="none" stroke="#FAFAFA" stroke-width="7.4" stroke-linecap="round"/>
</svg>"""

    if dim <= 48:
        # 40px / 48px 高 DPI 任务栏尺寸（125% / 150% 缩放核心尺寸）
        sw = 7.2
        cut = 14.4
        return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <mask id="rp-cut-md">
      <rect width="100" height="100" fill="white"/>
      <path d="M 73.5 24.5 C 73.5 32.8, 70 37.8, 62.5 43.8 L 37.5 56.2 C 30 62.2, 26.5 67.2, 26.5 75.5"
            fill="none" stroke="black" stroke-width="{cut}" stroke-linecap="butt"/>
    </mask>
  </defs>
  <rect x="1.5" y="1.5" width="97" height="97" rx="23" fill="#141517" stroke="#292C33" stroke-width="1.5"/>
  <g mask="url(#rp-cut-md)">
    <path d="M 57.6 45.1 A 10.8 10.8 0 1 0 42.4 45.1 L 57.6 54.9 A 10.8 10.8 0 1 1 42.4 54.9"
          fill="none" stroke="#F8F8F6" stroke-width="{sw}" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 26.5 66 L 26.5 24.5 A 10.5 10.5 0 0 1 37 14 L 63 14 A 10.5 10.5 0 0 1 73.5 24.5"
          fill="none" stroke="#F8F8F6" stroke-width="{sw}" stroke-linecap="butt" stroke-linejoin="round"/>
    <path d="M 73.5 34 L 73.5 75.5 A 10.5 10.5 0 0 1 63 86 L 37 86 A 10.5 10.5 0 0 1 26.5 75.5"
          fill="none" stroke="#F8F8F6" stroke-width="{sw}" stroke-linecap="butt" stroke-linejoin="round"/>
  </g>
  <path d="M 73.5 24.0 C 73.5 32.8, 70 37.8, 62.5 43.8 L 37.5 56.2 C 30 62.2, 26.5 67.2, 26.5 76.0"
        fill="none" stroke="#F8F8F6" stroke-width="{sw}" stroke-linecap="round"/>
</svg>"""

    # >= 64px 使用统一源 SVG
    with open(DEFAULT_SVG, encoding="utf-8") as fh:
        return fh.read()


def render_svg_bytes_to_image(svg_bytes: bytes, size: int) -> Image.Image:
    """使用 PySide6.QtSvg 以高倍超采样渲染 SVG，获得边缘清晰锐利的 RGBA 图像。"""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtCore import QBuffer, QByteArray, QIODevice, Qt
    from PySide6.QtGui import QGuiApplication, QImage, QPainter
    from PySide6.QtSvg import QSvgRenderer

    app = QGuiApplication.instance() or QGuiApplication([])
    _ = app
    renderer = QSvgRenderer(QByteArray(svg_bytes))
    if not renderer.isValid():
        raise RuntimeError("无法解析 SVG 图标数据")

    # 小图采用 4x 超采样再 Lanczos 下采样 + 轻度锐化，消除锯齿又保持边缘紧实
    oversample = 4 if size <= 64 else 1
    render_dim = size * oversample

    qimg = QImage(render_dim, render_dim, QImage.Format_ARGB32)
    qimg.fill(Qt.transparent)
    painter = QPainter(qimg)
    painter.setRenderHint(QPainter.Antialiasing, True)
    painter.setRenderHint(QPainter.SmoothPixmapTransform, True)
    renderer.render(painter)
    painter.end()

    buf = QBuffer()
    buf.open(QIODevice.WriteOnly)
    qimg.save(buf, "PNG")
    raw = bytes(buf.data())
    buf.close()
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    if oversample > 1:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
        # 对小尺寸 RGB 通道做极轻度锐化（不破坏 Alpha 圆角平滑度）
        r, g, b, a = img.split()
        rgb = Image.merge("RGB", (r, g, b)).filter(
            ImageFilter.UnsharpMask(radius=0.6, percent=85, threshold=2)
        )
        r2, g2, b2 = rgb.split()
        img = Image.merge("RGBA", (r2, g2, b2, a))
    return img


def render_svg_to_image(svg_path: str, size: int = 1024) -> Image.Image:
    with open(svg_path, "rb") as fh:
        return render_svg_bytes_to_image(fh.read(), size=size)


def _encode_ico_bmp_dib(img: Image.Image) -> bytes:
    """将 RGBA 图像编码为标准 Windows 32-bit BGRA ICO DIB（含 1-bit AND 掩码）。"""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    pixels = rgba.load()

    # BITMAPINFOHEADER (40 bytes): 高度必须为 2*h（XOR + AND 掩码总高）
    header = struct.pack(
        "<IIIHHIIIIII",
        40,         # biSize
        w,          # biWidth
        h * 2,      # biHeight
        1,          # biPlanes
        32,         # biBitCount
        0,          # biCompression = BI_RGB
        w * h * 4,  # biSizeImage
        0, 0, 0, 0,
    )
    # 像素按自底向上 BGRA 写入
    xor_rows = bytearray()
    and_row_stride = ((w + 31) // 32) * 4
    and_rows = bytearray()
    for y in range(h - 1, -1, -1):
        row_bits = bytearray(and_row_stride)
        for x in range(w):
            r, g, b, a = pixels[x, y]
            xor_rows.extend((b, g, r, a))
            if a < 16:
                row_bits[x // 8] |= (0x80 >> (x % 8))
        and_rows.extend(row_bits)
    return header + bytes(xor_rows) + bytes(and_rows)


def _encode_ico_png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.convert("RGBA").save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def encode_ico(frames: list[Image.Image]) -> bytes:
    """手工封包标准多分辨率 Windows ICO（<=48px 写入原生 32-bit DIB，>=64px 写入 PNG）。"""
    encoded: list[tuple[int, int, bytes]] = []
    for im in frames:
        w, h = im.size
        blob = _encode_ico_bmp_dib(im) if w <= 48 else _encode_ico_png(im)
        encoded.append((w, h, blob))

    count = len(encoded)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + count * 16
    dir_entries = bytearray()
    payload = bytearray()
    for w, h, blob in encoded:
        bw = 0 if w >= 256 else w
        bh = 0 if h >= 256 else h
        dir_entries.extend(struct.pack(
            "<BBBBHHII",
            bw, bh, 0, 0, 1, 32, len(blob), offset,
        ))
        payload.extend(blob)
        offset += len(blob)
    return header + bytes(dir_entries) + bytes(payload)


def build_macos_canvas(master: Image.Image, target_size: int = 1024,
                       scale_ratio: float = 0.88) -> Image.Image:
    """按 macOS Big Sur+ 图标规范在透明画布内保留柔和外边距，避免 Dock 显大。"""
    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    inner = max(1, int(round(target_size * scale_ratio)))
    resized = master.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (target_size - inner) // 2
    canvas.paste(resized, (offset, offset), resized)
    return canvas


def encode_icns(master: Image.Image,
                entries: Iterable[tuple[bytes, int]] = ICNS_TYPES) -> bytes:
    """将 1024x1024 RGBA 图像编码为标准 Apple ICNS 二进制数据。"""
    mac_master = build_macos_canvas(master, target_size=1024, scale_ratio=0.88)
    chunks: list[bytes] = []
    for ostype, dim in entries:
        if len(ostype) != 4:
            raise ValueError(f"非法 ICNS 块类型: {ostype!r}")
        resized = mac_master.resize((dim, dim), Image.Resampling.LANCZOS)
        png_buf = io.BytesIO()
        resized.save(png_buf, format="PNG", optimize=True)
        png_data = png_buf.getvalue()
        chunks.append(ostype + struct.pack(">I", 8 + len(png_data)) + png_data)

    body = b"".join(chunks)
    total_len = 8 + len(body)
    return b"icns" + struct.pack(">I", total_len) + body


def generate_all(svg_path: str = DEFAULT_SVG,
                 assets_dir: str = DEFAULT_ASSETS_DIR,
                 source_png: str | None = None) -> dict[str, str]:
    """生成 app.png、app.ico 与 AppIcon.icns，返回输出路径字典。"""
    os.makedirs(assets_dir, exist_ok=True)
    use_optical_svg = not (source_png and os.path.isfile(source_png))

    if use_optical_svg:
        master = render_svg_to_image(svg_path, size=1024)
        ico_frames = [
            render_svg_bytes_to_image(build_optical_svg(dim).encode("utf-8"), dim)
            for dim in ICO_SIZES
        ]
    else:
        master = Image.open(source_png).convert("RGBA")
        if master.size != (1024, 1024):
            master = master.resize((1024, 1024), Image.Resampling.LANCZOS)
        ico_frames = [
            master.resize((dim, dim), Image.Resampling.LANCZOS)
            for dim in ICO_SIZES
        ]

    png_path = os.path.join(assets_dir, "app.png")
    ico_path = os.path.join(assets_dir, "app.ico")
    icns_path = os.path.join(assets_dir, "AppIcon.icns")

    master.resize((512, 512), Image.Resampling.LANCZOS).save(
        png_path, format="PNG", optimize=True)
    with open(ico_path, "wb") as fh:
        fh.write(encode_ico(ico_frames))
    with open(icns_path, "wb") as fh:
        fh.write(encode_icns(master))

    return {"png": png_path, "ico": ico_path, "icns": icns_path}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="生成 Continuum 桌面多平台图标资产")
    parser.add_argument("--svg", default=DEFAULT_SVG, help="源 SVG 路径")
    parser.add_argument("--assets-dir", default=DEFAULT_ASSETS_DIR, help="输出目录")
    parser.add_argument("--from-png", default="", help="可选：从已有 PNG 生成而非 SVG")
    args = parser.parse_args(argv)

    outputs = generate_all(
        svg_path=args.svg,
        assets_dir=args.assets_dir,
        source_png=args.from_png or None,
    )
    for kind, path in outputs.items():
        size_kb = os.path.getsize(path) / 1024.0
        print(f"[icon] {kind:4s} -> {path} ({size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""
Continuum (PhoneVision Lab Web) — 多平台应用图标生成工具。

职责：从统一矢量源 web/static/icon.svg 生成桌面便携包所需的全部平台图标：
  - web/packaging/assets/app.png      (512x512 RGBA PNG，控制窗与通用图标)
  - web/packaging/assets/app.ico      (Windows 多分辨率 ICO：16..256 px)
  - web/packaging/assets/AppIcon.icns (macOS Apple ICNS：16..1024 px 含 Retina)

为什么这样设计：
  - 单一图标源（web/static/icon.svg），避免网页版、Windows EXE、macOS .app
    三端图标出现视觉漂移。
  - 首选 PySide6.QtSvg 渲染 SVG（完整支持 <mask> 穿插效果与高质量抗锯齿）；
    若无 QtSvg，则允许从已有高清 PNG 重建 .ico / .icns。
  - ICNS 容器按 Apple 官方规范手工封包（大端 'icns' 头 + 现代 PNG 图标块），
    在 Windows / Linux / macOS 任一平台上都能零外部工具生成合法 .icns。
"""
from __future__ import annotations

import argparse
import io
import os
import struct
import sys
from typing import Iterable

from PIL import Image

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_WEB_ROOT = os.path.dirname(_SCRIPT_DIR)
DEFAULT_SVG = os.path.join(_WEB_ROOT, "static", "icon.svg")
DEFAULT_ASSETS_DIR = os.path.join(_WEB_ROOT, "packaging", "assets")

# Windows ICO 包含的多分辨率尺寸（资源管理器、任务栏、Alt+Tab 全覆盖）。
ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]

# macOS ICNS 标准现代 PNG 图标块（OSType -> 像素边长）。
# 覆盖 1x 与 2x Retina，在 macOS 11+ Finder 与 Dock 上均清晰显示。
ICNS_TYPES: list[tuple[bytes, int]] = [
    (b"icp4", 16),    # 16x16
    (b"icp5", 32),    # 32x32
    (b"icp6", 64),    # 64x64
    (b"ic07", 128),   # 128x128
    (b"ic08", 256),   # 256x256
    (b"ic09", 512),   # 512x512
    (b"ic10", 1024),  # 512x512@2x (1024x1024)
    (b"ic11", 32),    # 16x16@2x
    (b"ic12", 64),    # 32x32@2x
    (b"ic13", 256),   # 128x128@2x
    (b"ic14", 512),   # 256x256@2x
]


def render_svg_to_image(svg_path: str, size: int = 1024) -> Image.Image:
    """使用 PySide6.QtSvg 将 SVG 渲染为高精 RGBA Pillow Image。"""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtCore import QBuffer, QIODevice, Qt
    from PySide6.QtGui import QGuiApplication, QImage, QPainter
    from PySide6.QtSvg import QSvgRenderer

    app = QGuiApplication.instance() or QGuiApplication([])
    _ = app  # 保持引用，避免被垃圾回收
    renderer = QSvgRenderer(svg_path)
    if not renderer.isValid():
        raise RuntimeError(f"无法解析 SVG 图标文件: {svg_path}")

    qimg = QImage(size, size, QImage.Format_ARGB32)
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
    return Image.open(io.BytesIO(raw)).convert("RGBA")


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


def save_ico(master: Image.Image, out_path: str) -> None:
    """生成 Windows 多分辨率 ICO 文件。"""
    base = master.resize((256, 256), Image.Resampling.LANCZOS)
    base.save(out_path, format="ICO", sizes=ICO_SIZES)


def generate_all(svg_path: str = DEFAULT_SVG,
                 assets_dir: str = DEFAULT_ASSETS_DIR,
                 source_png: str | None = None) -> dict[str, str]:
    """生成 app.png、app.ico 与 AppIcon.icns，返回输出路径字典。"""
    os.makedirs(assets_dir, exist_ok=True)
    if source_png and os.path.isfile(source_png):
        master = Image.open(source_png).convert("RGBA")
        if master.size != (1024, 1024):
            master = master.resize((1024, 1024), Image.Resampling.LANCZOS)
    else:
        master = render_svg_to_image(svg_path, size=1024)

    png_path = os.path.join(assets_dir, "app.png")
    ico_path = os.path.join(assets_dir, "app.ico")
    icns_path = os.path.join(assets_dir, "AppIcon.icns")

    master.resize((512, 512), Image.Resampling.LANCZOS).save(
        png_path, format="PNG", optimize=True)
    save_ico(master, ico_path)
    icns_bytes = encode_icns(master)
    with open(icns_path, "wb") as fh:
        fh.write(icns_bytes)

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

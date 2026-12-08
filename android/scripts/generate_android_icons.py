"""
Continuum (PhoneVision Lab) — Android 全密度启动图标生成脚本。

职责：按 Continuum 桌面端统一的莫比乌斯手机循环标志，生成 Android 全套规范图标：
  1. API 26+ 自适应图标图层（432x432 px，遵循 66/108 安全区域，任何遮罩不裁切）：
     - android/app/src/main/res/drawable/ic_launcher_background.png
     - android/app/src/main/res/drawable/ic_launcher_foreground.png
  2. API 21-25 传统全密度回退图标（mdpi/hdpi/xhdpi/xxhdpi/xxxhdpi）：
     - mipmap-<density>/ic_launcher.png        （带透明呼吸边距的圆角方标）
     - mipmap-<density>/ic_launcher_round.png  （真正圆形遮罩图标，消除 IconDuplicates 警告）
"""
from __future__ import annotations

import math
import os
import sys

from PIL import Image, ImageDraw

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_ANDROID_ROOT = os.path.dirname(_SCRIPT_DIR)
_REPO_ROOT = os.path.dirname(_ANDROID_ROOT)
_RES_DIR = os.path.join(_ANDROID_ROOT, "app", "src", "main", "res")
_MASTER_ICON_PNG = os.path.join(_REPO_ROOT, "web", "packaging", "assets", "app.png")


DENSITIES: dict[str, int] = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}


def _make_background(size: int) -> Image.Image:
    """生成 Continuum 深石墨黑径向微光泽底板（#17181B -> #111214）。"""
    img = Image.new("RGBA", (size, size), (20, 21, 23, 255))
    px = img.load()
    cx, cy = size * 0.5, size * 0.38
    max_d = math.hypot(size * 0.72, size * 0.72)
    for y in range(size):
        dy = y - cy
        for x in range(size):
            t = min(1.0, math.hypot(x - cx, dy) / max_d)
            r = int(round(27 - 11 * t))
            g = int(round(28 - 11 * t))
            b = int(round(32 - 13 * t))
            px[x, y] = (r, g, b, 255)
    return img


def _render_foreground_mark(size: int, scale: float = 0.60) -> Image.Image:
    """渲染透明底 Continuum 纯白主标志（严格居于自适应安全区内）。

    借助 web/scripts/generate_icons.py 同一套几何矢量参数，在 4x 超采样画布上
    绘制纯白圆角手机框 + 莫比乌斯循环路径（不含外框底板，背景完全透明）。
    """
    hi = size * 4
    # 使用 generate_icons 的核心坐标比例（viewBox 0..100），映射到居中的 scale 区域
    canvas = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    # 先在独立的 100x100 坐标系画纯白图形，再按 scale 缩放到目标画布居中
    mark_dim = int(round(hi * scale))

    # 直接从桌面端同源高清母版 web/packaging/assets/app.png 提取纯白标志前景，
    # 抗锯齿过渡平滑、零重型渲染依赖，且与桌面端图标 100% 像素级一致。
    with Image.open(_MASTER_ICON_PNG) as im:
        full = im.convert("RGBA")
    # 裁剪掉最外围描边圆角底板的微亮边（仅保留中间 [16..84] 区域内的纯白标志）
    w, h = full.size
    fg = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src_px = full.load()
    dst_px = fg.load()
    # 安全内区：viewBox 中标志位于 x:[22..78], y:[10..90]
    x0, x1 = int(w * 0.16), int(w * 0.84)
    y0, y1 = int(h * 0.08), int(h * 0.92)
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b, a = src_px[x, y]
            if a == 0:
                continue
            # 背景亮度约 20..36，白色标志亮度 245..255，线性映射为纯白 alpha 遮罩
            lum = (r + g + b) / 3.0
            if lum <= 40.0:
                continue
            alpha = int(round(min(255.0, max(0.0, (lum - 40.0) / (242.0 - 40.0) * 255.0))))
            if alpha > 0:
                dst_px[x, y] = (247, 247, 248, alpha)

    # 居中贴入目标尺寸
    fg_scaled = fg.resize((mark_dim, mark_dim), Image.Resampling.LANCZOS)
    offset = (hi - mark_dim) // 2
    canvas.alpha_composite(fg_scaled, (offset, offset))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def _make_legacy_squircle(size: int) -> Image.Image:
    """生成带透明呼吸边距的 Continuum 精致圆角方标（满足 Android IconLauncherShape）。"""
    hi = size * 4
    pad = int(round(hi * 0.06))
    inner = hi - pad * 2
    bg = _make_background(inner)
    fg = _render_foreground_mark(inner, scale=0.86)
    bg.alpha_composite(fg)

    # 添加微妙高光内描边与圆角矩形遮罩
    mask = Image.new("L", (inner, inner), 0)
    mdraw = ImageDraw.Draw(mask)
    radius = int(round(inner * 0.23))
    mdraw.rounded_rectangle((0, 0, inner - 1, inner - 1), radius=radius, fill=255)

    border = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(border)
    bw = max(2, int(round(inner * 0.022)))
    bdraw.rounded_rectangle(
        (bw // 2, bw // 2, inner - 1 - bw // 2, inner - 1 - bw // 2),
        radius=max(1, radius - bw // 2),
        outline=(52, 55, 62, 220),
        width=bw,
    )
    bg.alpha_composite(border)

    clipped = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    clipped.paste(bg, (0, 0), mask)

    out = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    out.alpha_composite(clipped, (pad, pad))
    return out.resize((size, size), Image.Resampling.LANCZOS)


def _make_legacy_round(size: int) -> Image.Image:
    """生成标准圆形 Continuum 启动图标（满足 Android 圆形图标规范，不与方标重复）。"""
    hi = size * 4
    pad = int(round(hi * 0.04))
    inner = hi - pad * 2
    bg = _make_background(inner)
    fg = _render_foreground_mark(inner, scale=0.80)
    bg.alpha_composite(fg)

    mask = Image.new("L", (inner, inner), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, inner - 1, inner - 1), fill=255)

    border = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    bw = max(2, int(round(inner * 0.022)))
    ImageDraw.Draw(border).ellipse(
        (bw // 2, bw // 2, inner - 1 - bw // 2, inner - 1 - bw // 2),
        outline=(52, 55, 62, 220),
        width=bw,
    )
    bg.alpha_composite(border)

    clipped = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    clipped.paste(bg, (0, 0), mask)

    out = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    out.alpha_composite(clipped, (pad, pad))
    return out.resize((size, size), Image.Resampling.LANCZOS)


def generate_all() -> None:
    drawable_dir = os.path.join(_RES_DIR, "drawable")
    os.makedirs(drawable_dir, exist_ok=True)

    # 1. API 26+ 自适应图标图层（xxxhdpi 108dp = 432px）
    bg = _make_background(432)
    fg = _render_foreground_mark(432, scale=0.62)
    bg.save(os.path.join(drawable_dir, "ic_launcher_background.png"), format="PNG", optimize=True)
    fg.save(os.path.join(drawable_dir, "ic_launcher_foreground.png"), format="PNG", optimize=True)
    print("Generated adaptive icon layers (432x432).")

    # 2. API 21-25 各密度回退方标与圆标
    for density, px_size in DENSITIES.items():
        mip_dir = os.path.join(_RES_DIR, f"mipmap-{density}")
        os.makedirs(mip_dir, exist_ok=True)
        sq = _make_legacy_squircle(px_size)
        rd = _make_legacy_round(px_size)
        sq.save(os.path.join(mip_dir, "ic_launcher.png"), format="PNG", optimize=True)
        rd.save(os.path.join(mip_dir, "ic_launcher_round.png"), format="PNG", optimize=True)
        print(f"Generated mipmap-{density} ({px_size}x{px_size}) square + round icons.")


if __name__ == "__main__":
    generate_all()

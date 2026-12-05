"""
Continuum (PhoneVision Lab Web) — macOS 通用便携应用束构建脚本（跨平台可运行）。

职责：可在 Windows / macOS / Linux 任意宿主机上产出规范的 macOS .app 便携包：
  - artifacts/macos/Continuum-<version>-macos-universal-portable.tar.gz
  - artifacts/macos/Continuum-<version>-macos-universal-portable.zip
  - 对应的 .sha256 与 .build-info.json

重要工程边界（诚实标注）：
  - 在非 macOS 宿主机（如 Windows）上无法运行 macOS 原生 PyInstaller 编译
    Mach-O 独立二进制；因此本脚本产出的是“通用便携引导 .app 包”：
    包内自包含完整 Continuum 应用源码、双语前端资源、标准 1024px Apple ICNS
    图标、正规 Info.plist 与带 POSIX 0755 权限的启动脚本；首次在 macOS 上打开
    时自动创建独立虚拟环境并安装基础视觉依赖，之后每次双击直接秒开。
  - 若需要完全零 Python 依赖的原生冻结版 Continuum.app，请在 macOS 本机或
    GitHub Actions (continuum-portable.yml) 中运行 web/scripts/build_macos.sh。
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import platform
import re
import sys
import tarfile
import time
import zipfile

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_WEB_ROOT = os.path.dirname(_SCRIPT_DIR)
_REPO_ROOT = os.path.dirname(_WEB_ROOT)
_PC_CLIENT = os.path.join(_REPO_ROOT, "pc-client")
_ARTIFACTS_MACOS = os.path.join(_REPO_ROOT, "artifacts", "macos")
_VERSION_PY = os.path.join(_PC_CLIENT, "qt_client", "version.py")
_ASSETS_DIR = os.path.join(_WEB_ROOT, "packaging", "assets")

APP_NAME = "Continuum"
BUNDLE_ID = "io.github.phonevisionlab.continuum"

# 随便携包打入的 pc-client 非 Qt 核心模块白名单（绝不混入测试、构建或 PySide6 界面）。
PC_CLIENT_CORE_FILES = [
    "app_model.py",
    "connection.py",
    "mjpeg_reader.py",
    "vision_modes.py",
    "pvl_paths.py",
    "pvl_dataset.py",
    "pvl_split.py",
    "pvl_train.py",
    "pvl_export.py",
    "pvl_preprocess.py",
    "pvl_eval.py",
    "pvl_hardware.py",
    "pvl_perf.py",
    "qt_client/version.py",
]

MACOS_REQUIREMENTS_TXT = """\
# Continuum (PhoneVision Lab) — macOS standalone desktop runtime dependencies
# pywebview automatically pulls PyObjC Cocoa/WebKit on macOS for native WKWebView windows.
opencv-python
numpy
requests
pillow
pywebview>=5.3
"""


def read_version() -> str:
    with open(_VERSION_PY, encoding="utf-8") as fh:
        content = fh.read()
    m = re.search(r'__version__\s*=\s*"([^"]+)"', content)
    if not m:
        raise RuntimeError(f"无法在 {_VERSION_PY} 中读取 __version__")
    return m.group(1)


def render_info_plist(version: str) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>zh_CN</string>
    <key>CFBundleDisplayName</key>
    <string>{APP_NAME}</string>
    <key>CFBundleExecutable</key>
    <string>{APP_NAME}</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIdentifier</key>
    <string>{BUNDLE_ID}</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>{APP_NAME}</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>{version}</string>
    <key>CFBundleVersion</key>
    <string>{version}</string>
    <key>LSMinimumSystemVersion</key>
    <string>12.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSLocalNetworkUsageDescription</key>
    <string>Continuum connects to your Android phone camera stream over the local Wi-Fi network.</string>
</dict>
</plist>
"""


def render_macos_launcher_sh(version: str) -> str:
    # 严格纯 LF 换行，兼容 Apple Silicon (/opt/homebrew) 与 Intel (/usr/local)
    return f"""#!/usr/bin/env bash
set -euo pipefail

# Continuum ({version}) — macOS Portable App Launcher
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CONTENTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_ROOT="$CONTENTS_DIR/Resources/app"
REQ_FILE="$APP_ROOT/requirements-macos.txt"
LOG_DIR="$HOME/Library/Logs/Continuum"
LOG_FILE="$LOG_DIR/bootstrap.log"
VENV_DIR="$HOME/Library/Application Support/Continuum/venv"
STAMP_FILE="$VENV_DIR/.deps-{version}"

mkdir -p "$LOG_DIR"
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8
export PYTHONPATH="$APP_ROOT/web:$APP_ROOT/pc-client${{PYTHONPATH:+:$PYTHONPATH}}"
export PVL_STATIC_DIR="$APP_ROOT/web/static"

notify_macos() {{
    local msg="$1"
    if command -v osascript >/dev/null 2>&1; then
        osascript -e "display notification \\"$msg\\" with title \\"Continuum\\"" >/dev/null 2>&1 || true
    fi
}}

alert_macos() {{
    local msg="$1"
    echo "[Continuum] $msg" >&2
    if command -v osascript >/dev/null 2>&1; then
        osascript -e "display dialog \\"$msg\\" with title \\"Continuum\\" buttons {{\\"OK\\"}} default button \\"OK\\" with icon caution" >/dev/null 2>&1 || true
    fi
}}

# 1. 若应用束内已预置完整 venv，优先零等待启动
if [ -x "$CONTENTS_DIR/Resources/venv/bin/python3" ]; then
    exec "$CONTENTS_DIR/Resources/venv/bin/python3" "$APP_ROOT/web/launcher.py" "$@"
fi

# 2. 扫描常见 macOS Python 3.10+ 路径（Finder 双击时 PATH 不含 Homebrew）
find_python() {{
    local candidates=(
        "/opt/homebrew/bin/python3.12"
        "/opt/homebrew/bin/python3.11"
        "/opt/homebrew/bin/python3.10"
        "/opt/homebrew/bin/python3"
        "/usr/local/bin/python3.12"
        "/usr/local/bin/python3.11"
        "/usr/local/bin/python3.10"
        "/usr/local/bin/python3"
        "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3"
        "/Library/Frameworks/Python.framework/Versions/3.11/bin/python3"
        "/Library/Frameworks/Python.framework/Versions/Current/bin/python3"
        "$(command -v python3 2>/dev/null || true)"
    )
    local py
    for py in "${{candidates[@]}}"; do
        if [ -n "$py" ] && [ -x "$py" ]; then
            if "$py" -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >/dev/null 2>&1; then
                echo "$py"
                return 0
            fi
        fi
    done
    return 1
}}

# 3. 首次运行初始化独立虚拟环境与依赖（仅需一次）
if [ ! -x "$VENV_DIR/bin/python3" ] || [ ! -f "$STAMP_FILE" ]; then
    BASE_PY="$(find_python || true)"
    if [ -z "$BASE_PY" ]; then
        alert_macos "未检测到 Python 3.10+。请先安装 Python 3.12（brew install python@3.12 或访问 python.org）后重试。\\n\\nPython 3.10+ is required on first launch. Install via 'brew install python@3.12' or python.org."
        exit 1
    fi
    notify_macos "首次启动：正在准备本地视觉运行环境，请稍候约 1-2 分钟…"
    echo "[Continuum] Creating isolated venv using $BASE_PY ..." | tee -a "$LOG_FILE"
    mkdir -p "$(dirname "$VENV_DIR")"
    "$BASE_PY" -m venv "$VENV_DIR" >>"$LOG_FILE" 2>&1
    echo "[Continuum] Installing runtime packages (pywebview, opencv, numpy, requests, pillow) ..." | tee -a "$LOG_FILE"
    if ! "$VENV_DIR/bin/pip" install --disable-pip-version-check --upgrade pip >>"$LOG_FILE" 2>&1; then
        echo "[Continuum] pip upgrade skipped, continuing with bundled pip." >>"$LOG_FILE"
    fi
    if ! "$VENV_DIR/bin/pip" install --disable-pip-version-check -r "$REQ_FILE" >>"$LOG_FILE" 2>&1; then
        alert_macos "依赖安装失败，请检查网络连接或查看日志：$LOG_FILE\\n\\nDependency installation failed. See log: $LOG_FILE"
        exit 1
    fi
    date -u +"%Y-%m-%dT%H:%M:%SZ" > "$STAMP_FILE"
    notify_macos "运行环境准备完成，正在启动 Continuum…"
fi

exec "$VENV_DIR/bin/python3" "$APP_ROOT/web/launcher.py" "$@"
"""


def render_command_launcher() -> str:
    return """#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
echo "== Starting Continuum (PhoneVision Lab) =="
echo "Tips: If macOS blocks the unsigned app, run once in Terminal:"
echo "  xattr -cr \\"$HERE/Continuum.app\\""
echo ""
exec "$HERE/Continuum.app/Contents/MacOS/Continuum" "$@"
"""


def render_macos_readme(version: str) -> str:
    tmpl_path = os.path.join(_WEB_ROOT, "packaging", "README.portable.txt")
    with open(tmpl_path, encoding="utf-8") as fh:
        base = fh.read()
    base = base.replace("__VERSION__", version).replace(
        "__PLATFORM__", "macOS Universal (Apple Silicon + Intel)")
    extra = """
------------------------------------------------------------
【macOS 首次启动补充说明 / macOS First-Launch Notes】

1. Gatekeeper 未签名应用提示（开源预发布版正常现象）：
   若 macOS 提示“无法打开 Continuum，因为无法验证开发者”，请选择以下任一方式：
   - 方式 A：右键点击 Continuum.app -> 点击“打开” -> 再次点击“打开”。
   - 方式 B：在终端执行一次：
       xattr -cr /路径/到/Continuum/Continuum.app
   - 方式 C：双击包内的 Start Continuum.command 直接在终端启动（可实时看到首次初始化进度）。

2. 便携引导模式说明：
   - 本通用便携包同时支持 Apple Silicon (M1/M2/M3/M4) 与 Intel Mac。
   - 首次启动会自动检测系统 Python 3.10+（推荐 Python 3.12，可通过 brew install python@3.12 安装），
     并在 ~/Library/Application Support/Continuum/venv 独立目录一次性安装视觉依赖，
     不会污染系统 Python；之后每次双击即可秒开。
   - 如需完全免 Python 的原生冻结版 Continuum.app，可在 macOS 上直接执行仓库内的：
       ./web/scripts/build_macos.sh
"""
    return (base.rstrip() + "\n" + extra).replace("\r\n", "\n")


def collect_bundle_entries(version: str) -> list[tuple[str, bytes, int]]:
    """收集将写入压缩包的全部条目：(相对路径, 二进制内容, POSIX权限)。"""
    entries: list[tuple[str, bytes, int]] = []
    prefix = f"{APP_NAME}"
    app_prefix = f"{prefix}/{APP_NAME}.app/Contents"

    def add_bytes(rel_path: str, data: bytes, mode: int = 0o644) -> None:
        rel_norm = rel_path.replace("\\", "/")
        entries.append((rel_norm, data, mode))

    def add_text_lf(rel_path: str, text: str, mode: int = 0o644) -> None:
        clean = text.replace("\r\n", "\n").encode("utf-8")
        add_bytes(rel_path, clean, mode)

    def add_file(rel_path: str, src_path: str, mode: int = 0o644) -> None:
        with open(src_path, "rb") as fh:
            add_bytes(rel_path, fh.read(), mode)

    # 1. macOS App Bundle 元数据与图标
    icns_path = os.path.join(_ASSETS_DIR, "AppIcon.icns")
    if not os.path.isfile(icns_path):
        raise FileNotFoundError(
            f"缺少 macOS 图标 {icns_path}，请先运行 web/scripts/generate_icons.py")

    add_text_lf(f"{app_prefix}/Info.plist", render_info_plist(version), 0o644)
    add_file(f"{app_prefix}/Resources/AppIcon.icns", icns_path, 0o644)
    add_text_lf(f"{app_prefix}/MacOS/{APP_NAME}",
                render_macos_launcher_sh(version), 0o755)

    # 2. 应用核心负载：web/（launcher.py + server/*.py + static/** + assets/app.png）
    payload_root = f"{app_prefix}/Resources/app"
    add_text_lf(f"{payload_root}/requirements-macos.txt",
                MACOS_REQUIREMENTS_TXT, 0o644)
    add_file(f"{payload_root}/web/launcher.py",
             os.path.join(_WEB_ROOT, "launcher.py"), 0o644)

    server_dir = os.path.join(_WEB_ROOT, "server")
    for fname in sorted(os.listdir(server_dir)):
        if fname.endswith(".py") and not fname.startswith("."):
            add_file(f"{payload_root}/web/server/{fname}",
                     os.path.join(server_dir, fname), 0o644)

    static_dir = os.path.join(_WEB_ROOT, "static")
    for base, dirs, files in os.walk(static_dir):
        dirs[:] = sorted(
            d for d in dirs if not d.startswith(".") and d != "__pycache__")
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            src = os.path.join(base, fname)
            rel = os.path.relpath(src, static_dir).replace("\\", "/")
            add_file(f"{payload_root}/web/static/{rel}", src, 0o644)

    png_path = os.path.join(_ASSETS_DIR, "app.png")
    if os.path.isfile(png_path):
        add_file(f"{payload_root}/web/packaging/assets/app.png", png_path, 0o644)

    # 3. pc-client 精简非 Qt 核心模块（附最小 qt_client/__init__.py 避免导入 Qt）
    add_text_lf(f"{payload_root}/pc-client/qt_client/__init__.py",
                '"""Minimal namespace package for version metadata."""\n', 0o644)
    for rel in PC_CLIENT_CORE_FILES:
        src = os.path.join(_PC_CLIENT, *rel.split("/"))
        if not os.path.isfile(src):
            raise FileNotFoundError(f"缺少核心依赖模块: {src}")
        add_file(f"{payload_root}/pc-client/{rel}", src, 0o644)

    # 4. 顶层用户友好入口与说明文档
    add_text_lf(f"{prefix}/Start Continuum.command",
                render_command_launcher(), 0o755)
    add_text_lf(f"{prefix}/README.txt", render_macos_readme(version), 0o644)
    add_file(f"{prefix}/LICENSE", os.path.join(_REPO_ROOT, "LICENSE"), 0o644)
    add_file(f"{prefix}/THIRD_PARTY_NOTICES.md",
             os.path.join(_WEB_ROOT, "packaging", "THIRD_PARTY_NOTICES.md"),
             0o644)

    return entries


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def write_tar_gz(entries: list[tuple[str, bytes, int]], out_path: str) -> None:
    fixed_mtime = int(time.time())
    with tarfile.open(out_path, "w:gz", format=tarfile.PAX_FORMAT) as tf:
        for rel_path, data, mode in entries:
            info = tarfile.TarInfo(name=rel_path)
            info.size = len(data)
            info.mode = mode
            info.mtime = fixed_mtime
            info.uid = 0
            info.gid = 0
            info.uname = "root"
            info.gname = "wheel"
            tf.addfile(info, io.BytesIO(data))


def write_zip_with_posix_perms(entries: list[tuple[str, bytes, int]],
                               out_path: str) -> None:
    now = time.localtime()[:6]
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED,
                         compresslevel=9) as zf:
        for rel_path, data, mode in entries:
            zi = zipfile.ZipInfo(filename=rel_path, date_time=now)
            zi.create_system = 3  # Unix，使 macOS 解压工具尊重 POSIX 权限位
            zi.external_attr = ((0o100000 | mode) & 0xFFFF) << 16
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, data)


def build_macos_portable(out_dir: str = _ARTIFACTS_MACOS) -> dict:
    version = read_version()
    version_safe = re.sub(r"[^\w.-]", "_", version)
    base_name = f"{APP_NAME}-{version_safe}-macos-universal-portable"

    os.makedirs(out_dir, exist_ok=True)
    entries = collect_bundle_entries(version)

    targz_path = os.path.join(out_dir, f"{base_name}.tar.gz")
    zip_path = os.path.join(out_dir, f"{base_name}.zip")

    write_tar_gz(entries, targz_path)
    write_zip_with_posix_perms(entries, zip_path)

    targz_sha = sha256_file(targz_path)
    zip_sha = sha256_file(zip_path)

    with open(targz_path + ".sha256", "w", encoding="ascii", newline="\n") as fh:
        fh.write(f"{targz_sha}  {os.path.basename(targz_path)}\n")
    with open(zip_path + ".sha256", "w", encoding="ascii", newline="\n") as fh:
        fh.write(f"{zip_sha}  {os.path.basename(zip_path)}\n")

    build_info = {
        "brand": APP_NAME,
        "app": f"{APP_NAME}.app",
        "engine": "PhoneVision Lab",
        "version": version,
        "platform": "macos-universal",
        "bundle_type": "universal-bootstrap-desktop-wkwebview",
        "requires_python3_on_first_run": True,
        "built_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "built_on_os": platform.system().lower(),
        "tested_on_macos_host": (sys.platform == "darwin"),
        "entry": f"{APP_NAME}/{APP_NAME}.app",
        "terminal_entry": f"{APP_NAME}/Start Continuum.command",
        "file_count": len(entries),
        "artifacts": {
            os.path.basename(targz_path): {
                "bytes": os.path.getsize(targz_path),
                "sha256": targz_sha,
            },
            os.path.basename(zip_path): {
                "bytes": os.path.getsize(zip_path),
                "sha256": zip_sha,
            },
        },
        "notes": (
            "Universal macOS .app portable desktop bundle (Apple Silicon + Intel) opening inside "
            "a native macOS WKWebView window via pywebview (no external browser required). "
            "For a zero-Python frozen macOS binary, run web/scripts/build_macos.sh on macOS "
            "or trigger .github/workflows/continuum-portable.yml."
        ),
    }
    info_path = os.path.join(out_dir, f"{base_name}.build-info.json")
    with open(info_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(build_info, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    return {
        "version": version,
        "targz": targz_path,
        "zip": zip_path,
        "info": info_path,
        "targz_sha256": targz_sha,
        "zip_sha256": zip_sha,
        "file_count": len(entries),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="生成 Continuum macOS 通用便携应用束（.tar.gz 与 .zip）")
    parser.add_argument("--out-dir", default=_ARTIFACTS_MACOS,
                        help="产物输出目录（默认 artifacts/macos）")
    args = parser.parse_args(argv)

    result = build_macos_portable(out_dir=args.out_dir)
    print("== macOS 通用便携应用束构建完成 ==")
    print(f"  版本     : {result['version']}")
    print(f"  文件数   : {result['file_count']}")
    print(f"  tar.gz   : {result['targz']} ({os.path.getsize(result['targz'])/1024:.1f} KB)")
    print(f"  SHA-256  : {result['targz_sha256']}")
    print(f"  zip      : {result['zip']} ({os.path.getsize(result['zip'])/1024:.1f} KB)")
    print(f"  SHA-256  : {result['zip_sha256']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

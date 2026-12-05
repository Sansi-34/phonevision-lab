# -*- mode: python ; coding: utf-8 -*-
# =====================================================================
# Continuum (PhoneVision Lab) — PyInstaller 跨平台独立桌面便携包 spec
#
# 支持平台：
#   - Windows x64：生成 Continuum\Continuum.exe（内嵌原生 Edge WebView2 独立窗口）
#   - macOS (arm64 / x86_64)：生成 Continuum.app（内嵌原生 Cocoa WKWebView 独立窗口）
#
# 设计要点：
#   - 双击直接弹出独立桌面软件窗口，不跳外部浏览器，关闭窗口即自动停止本地服务；
#   - 收集 pywebview 平台原生运行时（Windows WebView2 DLL + pythonnet / macOS PyObjC）；
#   - 保留标准库 tkinter 仅作无 WebView 运行时时的优雅降级；
#   - 明确排除 PySide6 / TensorFlow 等重型依赖，控制便携包轻巧高效；
#   - 路径全部由 SPECPATH 相对推导，不含任何本机绝对路径或用户名。
# =====================================================================

import os
import sys

from PyInstaller.utils.hooks import (
    collect_data_files,
    collect_dynamic_libs,
)

# --- 路径推导（全部相对，无本机绝对路径）-------------------------------
_HERE = os.path.abspath(SPECPATH)          # web/packaging/
_WEB = os.path.dirname(_HERE)              # web/
_REPO = os.path.dirname(_WEB)              # 仓库根目录
_PC_CLIENT = os.path.join(_REPO, "pc-client")
_STATIC = os.path.join(_WEB, "static")
_ASSETS = os.path.join(_HERE, "assets")

sys.path.insert(0, _PC_CLIENT)
sys.path.insert(0, _WEB)

# --- 版本来源：复用唯一事实来源 pc-client/qt_client/version.py ---------
try:
    from qt_client.version import VERSION_STR, VERSION_TUPLE
except Exception:  # noqa: BLE001
    VERSION_STR = "0.1.0-alpha.1"
    VERSION_TUPLE = (0, 1, 0, 1)

APP_NAME = "Continuum"
APP_SLUG = "Continuum"
BUNDLE_ID = "io.github.phonevisionlab.continuum"

# --- 随包携带的数据文件与原生库 -----------------------------------------
_datas = []
_binaries = []

for _base, _dirs, _files in os.walk(_STATIC):
    _dirs[:] = [d for d in _dirs if not d.startswith(".") and d != "__pycache__"]
    for _name in _files:
        if _name.startswith("."):
            continue
        _src = os.path.join(_base, _name)
        _rel = os.path.relpath(_base, _STATIC)
        _dest = os.path.join("static", _rel) if _rel != "." else "static"
        _datas.append((_src, _dest))

for _asset_name in ("app.png", "app.ico", "AppIcon.icns"):
    _asset_path = os.path.join(_ASSETS, _asset_name)
    if os.path.isfile(_asset_path):
        _datas.append((_asset_path, "assets"))

# 收集 pywebview 平台相关原生 DLL / 资源（过滤掉 Android jar 与非目标架构）
for _src, _dest in collect_data_files("webview"):
    _norm = _src.replace("\\", "/").lower()
    if _norm.endswith(".jar"):
        continue
    if os.name == "nt" and ("/win-x86/" in _norm or "/win-arm64/" in _norm or _norm.endswith(".x86.dll")):
        continue
    _datas.append((_src, _dest))

for _src, _dest in collect_dynamic_libs("webview"):
    _norm = _src.replace("\\", "/").lower()
    if os.name == "nt" and ("/win-x86/" in _norm or "/win-arm64/" in _norm or _norm.endswith(".x86.dll")):
        continue
    _binaries.append((_src, _dest))

if os.name == "nt":
    for _pkg in ("clr_loader", "pythonnet"):
        try:
            _datas.extend(collect_data_files(_pkg))
            _binaries.extend(collect_dynamic_libs(_pkg))
        except Exception:  # noqa: BLE001
            pass

# --- 平台图标 ------------------------------------------------------------
if sys.platform == "darwin":
    _icon = os.path.join(_ASSETS, "AppIcon.icns")
else:
    _icon = os.path.join(_ASSETS, "app.ico")
if not os.path.isfile(_icon):
    _icon = None

# --- 排除清单 ------------------------------------------------------------
# 保留 tkinter 作降级兜底；明确排除 PySide6 / TensorFlow 等重型依赖。
_excludes = [
    "PySide6",
    "shiboken6",
    "PyQt5",
    "PyQt6",
    "tests",
    "captures",
    "artifacts",
    "legacy_main",
    "app_gui",
    "theme",
    "tensorflow",
    "keras",
    "torch",
    "matplotlib",
    "pandas",
    "scipy",
    "pydoc",
    "test",
]

# --- 隐藏导入（覆盖后端延迟导入与原生 WebView 平台绑定）----------------
_hiddenimports = [
    "server",
    "server.app",
    "server.device",
    "server.dataset",
    "server.training",
    "server.hardware",
    "server.performance",
    "server.util",
    "app_model",
    "connection",
    "mjpeg_reader",
    "vision_modes",
    "pvl_paths",
    "pvl_dataset",
    "pvl_split",
    "pvl_train",
    "pvl_export",
    "pvl_preprocess",
    "pvl_eval",
    "pvl_hardware",
    "pvl_perf",
    "qt_client",
    "qt_client.version",
    "webview",
    "bottle",
    "proxy_tools",
    "tkinter",
    "tkinter.messagebox",
]
if os.name == "nt":
    _hiddenimports.extend([
        "webview.platforms.edgechromium",
        "webview.platforms.winforms",
        "clr",
        "clr_loader",
        "pythonnet",
    ])
elif sys.platform == "darwin":
    _hiddenimports.extend([
        "webview.platforms.cocoa",
        "objc",
        "Foundation",
        "AppKit",
        "WebKit",
    ])

# --- Windows PE 版本资源 ------------------------------------------------
def _version_resource():
    if os.name != "nt":
        return None
    try:
        from PyInstaller.utils.win32.versioninfo import (
            FixedFileInfo, StringFileInfo, StringStruct, StringTable,
            VarFileInfo, VarStruct, VSVersionInfo,
        )
    except ImportError:
        return None

    return VSVersionInfo(
        ffi=FixedFileInfo(
            filevers=VERSION_TUPLE,
            prodvers=VERSION_TUPLE,
            mask=0x3F,
            flags=0x0,
            OS=0x40004,
            fileType=0x1,
            subtype=0x0,
            date=(0, 0),
        ),
        kids=[
            StringFileInfo([
                StringTable(
                    "040904B0",
                    [
                        StringStruct("CompanyName", "PhoneVision Lab"),
                        StringStruct(
                            "FileDescription",
                            "Continuum (PhoneVision Lab) — Local Vision AI Desktop Studio"),
                        StringStruct("FileVersion", VERSION_STR),
                        StringStruct("InternalName", APP_SLUG),
                        StringStruct("OriginalFilename", f"{APP_SLUG}.exe"),
                        StringStruct("ProductName", APP_NAME),
                        StringStruct("ProductVersion", VERSION_STR),
                        StringStruct("LegalCopyright",
                                     "Copyright (c) 2026 PhoneVision Lab contributors"),
                    ],
                )
            ]),
            VarFileInfo([VarStruct("Translation", [0x0409, 1200])]),
        ],
    )


_version_res = _version_resource()

# --- PyInstaller 构建管线 -----------------------------------------------
a = Analysis(
    [os.path.join(_WEB, "launcher.py")],
    pathex=[_REPO, _WEB, _PC_CLIENT],
    binaries=_binaries,
    datas=_datas,
    hiddenimports=_hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=_excludes,
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name=APP_SLUG,
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,      # windowed：双击直接打开独立桌面软件窗口，不弹终端
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=_icon,
    version=_version_res,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name=APP_SLUG,
)

# macOS 构建时自动生成标准 .app 独立桌面应用束
if sys.platform == "darwin":
    app = BUNDLE(
        coll,
        name=f"{APP_NAME}.app",
        icon=_icon,
        bundle_identifier=BUNDLE_ID,
        version=VERSION_STR,
        info_plist={
            "CFBundleName": APP_NAME,
            "CFBundleDisplayName": APP_NAME,
            "CFBundleShortVersionString": VERSION_STR,
            "CFBundleVersion": VERSION_STR,
            "NSHighResolutionCapable": True,
            "LSMinimumSystemVersion": "12.0",
            "NSLocalNetworkUsageDescription": (
                "Continuum connects to your phone camera stream on the local Wi-Fi network."
            ),
        },
    )

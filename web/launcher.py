"""
Continuum (PhoneVision Lab) — 跨平台独立桌面应用启动器（Windows / macOS）。

职责：在冻结（PyInstaller Windows onedir / macOS .app）与源码两种环境下：
  1. 在后台线程启动仅监听本机回环的本地 HTTP 引擎（默认 127.0.0.1:8088，占用自动顺延）；
  2. 直接弹出独立原生桌面应用窗口（Windows 使用系统 Edge WebView2，macOS 使用系统 WKWebView），
     无浏览器地址栏/标签页，关闭窗口即自动停止本地服务退出；
  3. 持久保存语言、主题、学习进度等本地状态，站外链接（如 GitHub）自动交由系统默认浏览器打开；
  4. 若系统缺失 WebView 运行时或显式传入 --browser，自动优雅降级为系统浏览器 + 迷你控制窗；
  5. 支持 --headless / --verify-desktop / --port / --version，便于自动化端到端验收。

安全边界：便携版强制只监听本机回环地址（127.0.0.1 / localhost），
绝不向局域网其他设备暴露无认证的本地接口。
"""
from __future__ import annotations

import argparse
import json
import os
import signal
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

APP_DISPLAY_NAME = "Continuum"
APP_USER_MODEL_ID = "Continuum.PhoneVisionLab.Desktop"
APP_SUBTITLE = "PhoneVision Lab · Local Vision AI Studio"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8088
AUTO_PORT_SPAN = 20
ALLOWED_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost"})
DEFAULT_WINDOW_WIDTH = 1360
DEFAULT_WINDOW_HEIGHT = 860
MIN_WINDOW_WIDTH = 1024
MIN_WINDOW_HEIGHT = 680
DARK_BG_HEX = "#111214"


def is_frozen() -> bool:
    """是否运行在 PyInstaller 冻结环境中。"""
    return getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS")


def _ensure_import_paths() -> None:
    """确保源码或便携目录模式下能解析 server 与 pc-client 模块。"""
    if is_frozen():
        return
    web_dir = os.path.dirname(os.path.abspath(__file__))
    repo_dir = os.path.dirname(web_dir)
    pc_dir = os.path.join(repo_dir, "pc-client")
    for path in (web_dir, pc_dir):
        if os.path.isdir(path) and path not in sys.path:
            sys.path.insert(0, path)


def static_dir() -> str:
    """定位前端静态资源目录（frozen 与源码两种环境）。"""
    override = os.environ.get("PVL_STATIC_DIR", "").strip()
    if override and os.path.isdir(override):
        return os.path.abspath(override)
    if is_frozen():
        return os.path.join(sys._MEIPASS, "static")
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def assets_dir() -> str:
    """定位桌面打包资源目录（图标等）。"""
    if is_frozen():
        candidate = os.path.join(sys._MEIPASS, "assets")
        if os.path.isdir(candidate):
            return candidate
    return os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "packaging", "assets")


def icon_path(ext: str = "png") -> str:
    """返回可用图标路径（不存在返回空串）。"""
    name = f"app.{ext.lstrip('.')}"
    candidate = os.path.join(assets_dir(), name)
    return candidate if os.path.isfile(candidate) else ""


def app_version() -> str:
    """读取唯一版本事实来源（qt_client.version.VERSION_STR）。"""
    _ensure_import_paths()
    try:
        from qt_client.version import VERSION_STR  # noqa: PLC0415
        if VERSION_STR:
            return str(VERSION_STR)
    except Exception:  # noqa: BLE001 - 兜底默认值
        pass
    return "0.1.0-alpha.1"


def repo_root() -> str:
    """定位应用根目录（frozen 下返回 _MEIPASS，源码下返回仓库根）。"""
    if is_frozen():
        return sys._MEIPASS
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def user_data_root() -> str:
    """返回用户数据目录（数据集、训练产物、导出模型与日志）。"""
    _ensure_import_paths()
    try:
        from pvl_paths import user_data_dir  # noqa: PLC0415
        return user_data_dir()
    except Exception:  # noqa: BLE001
        if os.name == "nt":
            local = os.environ.get("LOCALAPPDATA") or os.path.expanduser(
                "~\\AppData\\Local")
            base = os.path.join(local, "PhoneVisionLab")
        elif sys.platform == "darwin":
            base = os.path.join(os.path.expanduser("~"), "Library",
                                "Application Support", "PhoneVisionLab")
        else:
            base = os.path.join(os.path.expanduser("~"), ".local", "share",
                                "PhoneVisionLab")
        os.makedirs(base, exist_ok=True)
        return base


def webview_storage_dir() -> str:
    """原生桌面窗口的持久化存储目录（保存语言、主题、学习进度等 localStorage）。"""
    base = os.path.join(user_data_root(), "webview")
    try:
        os.makedirs(base, exist_ok=True)
    except OSError:
        return ""
    return base


def log_dir() -> str:
    """本地日志目录（Windows: %LOCALAPPDATA%\\PhoneVisionLab\\logs，macOS: ~/Library/Logs/Continuum）。"""
    if sys.platform == "darwin":
        base = os.path.join(os.path.expanduser("~"), "Library", "Logs",
                            APP_DISPLAY_NAME)
    elif os.name == "nt":
        local = os.environ.get("LOCALAPPDATA") or os.path.expanduser(
            "~\\AppData\\Local")
        base = os.path.join(local, "PhoneVisionLab", "logs")
    else:
        base = os.path.join(os.path.expanduser("~"), ".local", "share",
                            "PhoneVisionLab", "logs")
    try:
        os.makedirs(base, exist_ok=True)
    except OSError:
        return ""
    return base


def open_path_in_os(path: str) -> bool:
    """在系统文件管理器中打开目录（Windows 资源管理器 / macOS Finder）。"""
    if not path:
        return False
    try:
        os.makedirs(path, exist_ok=True)
        if os.name == "nt":
            os.startfile(path)  # type: ignore[attr-defined]
            return True
        if sys.platform == "darwin":
            subprocess.Popen(["open", path])
            return True
        subprocess.Popen(["xdg-open", path])
        return True
    except Exception:  # noqa: BLE001
        return False


class ServiceHandle:
    """本地 HTTP 服务的启动/停止句柄（支持自动端口避让）。"""

    def __init__(self, host: str = DEFAULT_HOST, port: int = DEFAULT_PORT,
                 auto_port: bool = True):
        self.host = host
        self.requested_port = port
        self.port = port
        self.auto_port = auto_port
        self.server = None
        self.thread = None
        self.error: str = ""

    def start(self) -> bool:
        _ensure_import_paths()
        if self.host not in ALLOWED_LOOPBACK_HOSTS:
            self.error = (
                f"便携版仅允许监听本机回环地址（127.0.0.1 / localhost），"
                f"已拒绝: {self.host}"
            )
            return False

        try:
            from server.app import create_server  # noqa: PLC0415
        except Exception as exc:  # noqa: BLE001 - 启动失败要能看到原因
            self.error = f"无法加载服务模块 / Failed to load server module: {exc}"
            return False

        if self.requested_port == 0:
            candidate_ports = [0]
        elif self.auto_port:
            candidate_ports = list(
                range(self.requested_port, self.requested_port + AUTO_PORT_SPAN + 1)
            )
        else:
            candidate_ports = [self.requested_port]

        last_exc: Exception | None = None
        for candidate in candidate_ports:
            try:
                self.server = create_server(self.host, candidate)
                self.port = int(self.server.server_address[1])
                break
            except OSError as exc:
                last_exc = exc
                self.server = None

        if self.server is None:
            self.error = (
                f"端口 {self.requested_port} 已被占用（{last_exc}）。\n"
                f"Port {self.requested_port} is unavailable. "
                f"请关闭已运行的 Continuum 实例或改用 --port 指定端口。"
            )
            return False

        self.thread = threading.Thread(
            target=self.server.serve_forever,
            daemon=True,
            name="continuum-web-service",
        )
        self.thread.start()
        return True

    def stop(self) -> None:
        server = self.server
        self.server = None
        if server is not None:
            try:
                server.shutdown()
                server.server_close()
            except Exception:  # noqa: BLE001 - 停止失败不影响退出
                pass

    def wait_ready(self, timeout: float = 10.0) -> bool:
        """轮询 /api/health 直到服务就绪（不靠固定 sleep，更快也更可靠）。"""
        url = f"http://{self.host}:{self.port}/api/health"
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(url, timeout=1.0) as response:
                    if response.status == 200:
                        return True
            except Exception:  # noqa: BLE001 - 还没起来，继续等
                pass
            time.sleep(0.12)
        return False


def _write_log(text: str) -> None:
    directory = log_dir()
    if not directory:
        return
    try:
        path = os.path.join(directory, "continuum-web.log")
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")
    except OSError:
        pass


def _write_ready_file(ready_file: str, content: str) -> None:
    if not ready_file:
        return
    try:
        with open(ready_file, "w", encoding="utf-8") as fh:
            fh.write(content)
    except OSError:
        pass


def _show_error_dialog(title: str, message: str) -> None:
    try:
        import tkinter as tk  # noqa: PLC0415
        from tkinter import messagebox  # noqa: PLC0415
        root = tk.Tk()
        root.withdraw()
        messagebox.showerror(title, message)
        root.destroy()
    except Exception:  # noqa: BLE001
        if sys.stderr is not None:
            print(f"{title}: {message}", file=sys.stderr)


def _ui_fonts() -> tuple[str, str]:
    if sys.platform == "darwin":
        return ("PingFang SC", "Menlo")
    if os.name == "nt":
        return ("Microsoft YaHei UI", "Consolas")
    return ("Sans", "Monospace")


class DesktopBridgeApi:
    """暴露给原生桌面窗口前端的受限桌面桥接接口。"""

    def open_data_dir(self) -> bool:
        return open_path_in_os(user_data_root())

    def open_external(self, url: str) -> bool:
        raw = str(url or "").strip()
        if not (raw.startswith("https://") or raw.startswith("http://")):
            return False
        try:
            return bool(webbrowser.open(raw))
        except Exception:  # noqa: BLE001
            return False


def _set_windows_app_id() -> None:
    """为 Windows 任务栏注册独立 AppUserModelID，确保图标独立显示不混淆。"""
    if os.name != "nt":
        return
    try:
        import ctypes  # noqa: PLC0415
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(
            APP_USER_MODEL_ID)
    except Exception:  # noqa: BLE001
        pass


def _apply_windows_window_polish(win, ico_file: str) -> dict:
    """在 Windows 上按当前显示器真实 DPI 精准下发任务栏大图标、标题栏小图标与深色标题栏。

    说明：.NET WinForms 的 Icon(path) 默认只读取单帧 32x32，在高 DPI（125%/150%/200%）
    任务栏上会被二次缩放导致发虚。这里直接调用 Win32 LoadImageW + WM_SETICON 按精确
    像素尺寸点对点加载，杜绝虚化。
    """
    info = {"applied": False}
    if os.name != "nt":
        return info
    try:
        import ctypes  # noqa: PLC0415
        from ctypes import wintypes  # noqa: PLC0415

        user32 = ctypes.windll.user32
        hwnd = 0
        # webview.start 的回调可能在 WinForms 窗口句柄刚创建前几百毫秒进入，短轮询等待 HWND 就绪
        deadline = time.monotonic() + 5.0
        while not hwnd and time.monotonic() < deadline:
            native = getattr(win, "native", None)
            if native is not None:
                handle_obj = getattr(native, "Handle", None)
                if handle_obj is not None:
                    try:
                        hwnd = int(handle_obj.ToInt64())
                    except Exception:  # noqa: BLE001
                        try:
                            hwnd = int(handle_obj)
                        except Exception:  # noqa: BLE001
                            hwnd = 0
            if not hwnd:
                hwnd = int(user32.FindWindowW(None, APP_DISPLAY_NAME) or 0)
            if not hwnd:
                time.sleep(0.08)
        if not hwnd:
            return info

        # 1. 开启 Windows 10/11 原生深色标题栏，与 Continuum 极简深色质感融为一体
        try:
            dwmapi = ctypes.windll.dwmapi
            val = ctypes.c_int(1)
            for attr in (20, 19):  # DWMWA_USE_IMMERSIVE_DARK_MODE (Win11 / Win10 1903+)
                res = dwmapi.DwmSetWindowAttribute(
                    wintypes.HWND(hwnd),
                    ctypes.c_uint(attr),
                    ctypes.byref(val),
                    ctypes.sizeof(val),
                )
                if res == 0:
                    info["dark_titlebar"] = True
                    break
        except Exception:  # noqa: BLE001
            pass

        # 2. 按窗口实际 DPI 精准加载小图（标题栏）与大图（任务栏 / Alt+Tab）
        if ico_file and os.path.isfile(ico_file):
            SM_CXICON = 11
            SM_CXSMICON = 49
            IMAGE_ICON = 1
            LR_LOADFROMFILE = 0x0010
            WM_SETICON = 0x0080
            ICON_SMALL = 0
            ICON_BIG = 1

            dpi = 96
            try:
                dpi = int(user32.GetDpiForWindow(wintypes.HWND(hwnd)) or 96)
            except Exception:  # noqa: BLE001
                dpi = 96

            try:
                big_sz = int(user32.GetSystemMetricsForDpi(SM_CXICON, dpi))
                small_sz = int(user32.GetSystemMetricsForDpi(SM_CXSMICON, dpi))
            except Exception:  # noqa: BLE001
                big_sz = int(user32.GetSystemMetrics(SM_CXICON) or 32)
                small_sz = int(user32.GetSystemMetrics(SM_CXSMICON) or 16)

            user32.LoadImageW.restype = wintypes.HANDLE
            user32.LoadImageW.argtypes = [
                wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT,
                ctypes.c_int, ctypes.c_int, wintypes.UINT,
            ]
            user32.SendMessageW.argtypes = [
                wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
            ]

            h_big = user32.LoadImageW(
                None, ico_file, IMAGE_ICON, big_sz, big_sz, LR_LOADFROMFILE)
            h_small = user32.LoadImageW(
                None, ico_file, IMAGE_ICON, small_sz, small_sz, LR_LOADFROMFILE)

            # 保持句柄引用直到窗口退出，避免被提前回收
            if h_big:
                user32.SendMessageW(
                    wintypes.HWND(hwnd), WM_SETICON, ICON_BIG, int(h_big))
                info["icon_big_px"] = big_sz
            if h_small:
                user32.SendMessageW(
                    wintypes.HWND(hwnd), WM_SETICON, ICON_SMALL, int(h_small))
                info["icon_small_px"] = small_sz
            win._continuum_hicons = (h_big, h_small)
            info["dpi"] = dpi
            info["applied"] = bool(h_big or h_small)
    except Exception as exc:  # noqa: BLE001
        _write_log(f"windows window polish skipped: {exc}")
    return info


def show_desktop_window(
    open_url: str,
    version: str,
    debug: bool = False,
    ready_file: str = "",
    verify_and_close: bool = False,
) -> tuple[bool, int]:
    """启动原生独立桌面窗口（Windows Edge WebView2 / macOS WKWebView）。

    返回 (launched_ok, exit_code)。若系统缺少原生 WebView 运行时导致无法启动，
    返回 (False, 1) 由调用方自动降级到浏览器模式。
    """
    try:
        import webview  # noqa: PLC0415
    except Exception as exc:  # noqa: BLE001
        _write_log(f"pywebview import failed, fallback to browser mode: {exc}")
        return (False, 1)

    _set_windows_app_id()
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    webview.settings["ALLOW_DOWNLOADS"] = True

    storage = webview_storage_dir()
    ico_file = icon_path("ico")
    win_icon = (ico_file if os.name == "nt" else icon_path("png")) or None
    gui_backend = "edgechromium" if os.name == "nt" else (
        "cocoa" if sys.platform == "darwin" else None
    )

    verify_state: dict = {"ok": False, "title": "", "lang": "", "error": ""}

    def _on_start(win) -> None:
        polish_info = _apply_windows_window_polish(win, ico_file)
        if not verify_and_close:
            _write_ready_file(ready_file, open_url)
            return
        verify_state["window_polish"] = polish_info
        deadline = time.monotonic() + 18.0
        while time.monotonic() < deadline:
            try:
                title = win.evaluate_js("document.title") or ""
                has_root = bool(
                    win.evaluate_js("Boolean(document.getElementById('page-root'))")
                )
                if "Continuum" in str(title) and has_root:
                    verify_state["ok"] = True
                    verify_state["title"] = str(title)
                    verify_state["lang"] = str(
                        win.evaluate_js("document.documentElement.lang") or ""
                    )
                    verify_state["url"] = open_url
                    break
            except Exception as exc:  # noqa: BLE001
                verify_state["error"] = str(exc)
            time.sleep(0.25)
        _write_ready_file(ready_file, json.dumps(verify_state, ensure_ascii=False))
        try:
            win.destroy()
        except Exception:  # noqa: BLE001
            pass

    try:
        window = webview.create_window(
            APP_DISPLAY_NAME,
            url=open_url,
            js_api=DesktopBridgeApi(),
            width=DEFAULT_WINDOW_WIDTH,
            height=DEFAULT_WINDOW_HEIGHT,
            min_size=(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT),
            resizable=True,
            confirm_close=False,
            background_color=DARK_BG_HEX,
            text_select=True,
        )
        _write_log(
            f"launching native desktop window (gui={gui_backend}, "
            f"storage={storage}, v={version})"
        )
        webview.start(
            _on_start,
            window,
            gui=gui_backend,
            debug=debug,
            private_mode=False,
            storage_path=storage or None,
            icon=win_icon,
        )
    except Exception as exc:  # noqa: BLE001
        _write_log(f"native desktop window failed, fallback to browser mode: {exc}")
        return (False, 1)

    if verify_and_close:
        return (True, 0 if verify_state["ok"] else 1)
    return (True, 0)


def show_browser_control_window(handle: ServiceHandle, url: str, version: str) -> int:
    """回退模式：系统浏览器 + Continuum 迷你控制窗（仅在 --browser 或无 WebView2 时使用）。"""
    try:
        import tkinter as tk  # noqa: PLC0415
        from tkinter import messagebox  # noqa: PLC0415
    except Exception as exc:  # noqa: BLE001 - 极少数无 Tk 环境降级为后台保活
        _write_log(f"tkinter unavailable, fallback to headless wait: {exc}")
        return _wait_until_interrupted(url)

    ui_font, mono_font = _ui_fonts()

    bg = DARK_BG_HEX
    card_bg = "#181A1F"
    border = "#2A2D34"
    fg = "#F3F3F2"
    muted = "#9AA1AD"
    subtle = "#6E7684"
    accent = "#F3F3F2"
    accent_fg = "#111214"
    btn_bg = "#23262E"
    btn_hover = "#2E323C"
    green = "#22C55E"

    root = tk.Tk()
    root.title(f"{APP_DISPLAY_NAME} v{version}")
    root.geometry("500x336")
    root.minsize(460, 316)
    root.configure(bg=bg)

    ico = icon_path("ico")
    png = icon_path("png")
    if os.name == "nt" and ico:
        try:
            root.iconbitmap(ico)
        except Exception:  # noqa: BLE001
            pass
    photo_ref = None
    if png:
        try:
            photo_ref = tk.PhotoImage(file=png)
            root.iconphoto(True, photo_ref)
        except Exception:  # noqa: BLE001
            photo_ref = None
    root._continuum_icon = photo_ref  # type: ignore[attr-defined]

    outer = tk.Frame(root, bg=bg, padx=22, pady=20)
    outer.pack(fill="both", expand=True)

    header = tk.Frame(outer, bg=bg)
    header.pack(fill="x")

    title_col = tk.Frame(header, bg=bg)
    title_col.pack(side="left", anchor="w")
    tk.Label(
        title_col, text=APP_DISPLAY_NAME, bg=bg, fg=fg,
        font=(ui_font, 16, "bold"),
    ).pack(anchor="w")
    tk.Label(
        title_col, text=f"{APP_SUBTITLE}  ·  v{version}", bg=bg, fg=muted,
        font=(ui_font, 9),
    ).pack(anchor="w", pady=(2, 0))

    badge = tk.Frame(header, bg="#13251B", highlightbackground="#1E4630",
                     highlightthickness=1, padx=10, pady=4)
    badge.pack(side="right", anchor="n")
    tk.Label(
        badge, text="● 运行中 · Running", bg="#13251B", fg=green,
        font=(ui_font, 9, "bold"),
    ).pack()

    card = tk.Frame(outer, bg=card_bg, highlightbackground=border,
                    highlightthickness=1, padx=14, pady=12)
    card.pack(fill="x", pady=(16, 14))

    tk.Label(
        card, text="本地访问地址 / Local URL（仅本机可访问）",
        bg=card_bg, fg=muted, font=(ui_font, 9),
    ).pack(anchor="w")

    url_row = tk.Frame(card, bg=card_bg)
    url_row.pack(fill="x", pady=(6, 0))

    url_label = tk.Label(
        url_row, text=url, bg=card_bg, fg="#7DD3FC",
        font=(mono_font, 11, "bold"), cursor="hand2",
    )
    url_label.pack(side="left")
    url_label.bind("<Button-1>", lambda _e: webbrowser.open(url))

    copied_var = tk.StringVar(value="")
    tk.Label(
        url_row, textvariable=copied_var, bg=card_bg, fg=green,
        font=(ui_font, 9),
    ).pack(side="right")

    def copy_url() -> None:
        root.clipboard_clear()
        root.clipboard_append(url)
        copied_var.set("已复制 / Copied")
        root.after(1800, lambda: copied_var.set(""))

    def _make_btn(parent, text: str, command, primary: bool = False):
        b_bg = accent if primary else btn_bg
        b_fg = accent_fg if primary else fg
        return tk.Button(
            parent,
            text=text,
            command=command,
            bg=b_bg,
            fg=b_fg,
            activebackground="#E2E2E0" if primary else btn_hover,
            activeforeground=b_fg,
            relief="flat",
            bd=0,
            padx=12,
            pady=7,
            cursor="hand2",
            font=(ui_font, 9, "bold" if primary else "normal"),
        )

    primary_row = tk.Frame(outer, bg=bg)
    primary_row.pack(fill="x", pady=(0, 8))
    _make_btn(
        primary_row, "打开 Continuum（中文）",
        lambda: webbrowser.open(f"{url}/#/"), primary=True,
    ).pack(side="left", fill="x", expand=True, padx=(0, 6))
    _make_btn(
        primary_row, "Open in English",
        lambda: webbrowser.open(f"{url}/?lang=en#/"), primary=False,
    ).pack(side="left", fill="x", expand=True, padx=(6, 0))

    secondary_row = tk.Frame(outer, bg=bg)
    secondary_row.pack(fill="x", pady=(0, 14))
    _make_btn(secondary_row, "复制地址 / Copy", copy_url).pack(
        side="left", fill="x", expand=True, padx=(0, 6))
    _make_btn(
        secondary_row, "数据与日志 / Data",
        lambda: open_path_in_os(user_data_root()),
    ).pack(side="left", fill="x", expand=True, padx=(3, 3))
    _make_btn(
        secondary_row, "关于 / About",
        lambda: webbrowser.open(f"{url}/#/about"),
    ).pack(side="left", fill="x", expand=True, padx=(6, 0))

    footer = tk.Frame(outer, bg=bg)
    footer.pack(fill="x", side="bottom")
    tk.Label(
        footer,
        text=(
            "关闭此窗口将停止本地服务。手机需连同一 Wi-Fi 并开启推流。\n"
            "Closing this window stops the local server (bound to 127.0.0.1 only)."
        ),
        bg=bg, fg=subtle, justify="left", font=(ui_font, 8),
    ).pack(side="left", anchor="w")

    def on_close() -> None:
        if messagebox.askokcancel(
            f"退出 {APP_DISPLAY_NAME}",
            "关闭窗口将停止本地服务，确定退出吗？\nStop local Continuum server and quit?",
        ):
            handle.stop()
            root.destroy()

    _make_btn(footer, "停止退出", on_close).pack(side="right", anchor="e")
    root.protocol("WM_DELETE_WINDOW", on_close)
    root.mainloop()
    return 0


# 保持旧名称兼容
show_window = show_browser_control_window


def _wait_until_interrupted(url: str, ready_file: str = "") -> int:
    """无窗口模式下保持服务运行直到收到中断信号。"""
    stop_event = threading.Event()

    def _handle_signal(_signum, _frame):
        stop_event.set()

    for sig_name in ("SIGINT", "SIGTERM"):
        sig = getattr(signal, sig_name, None)
        if sig is not None:
            try:
                signal.signal(sig, _handle_signal)
            except Exception:  # noqa: BLE001
                pass

    _write_ready_file(ready_file, url)
    if sys.stdout is not None:
        try:
            print(f"READY_URL={url}", flush=True)
        except OSError:
            pass
    try:
        while not stop_event.is_set():
            stop_event.wait(0.5)
    except KeyboardInterrupt:
        pass
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="Continuum",
        description=f"{APP_DISPLAY_NAME} ({APP_SUBTITLE}) 独立桌面应用启动器",
    )
    parser.add_argument(
        "--version", action="store_true",
        help="显示版本号并退出 / Print version and exit",
    )
    parser.add_argument(
        "--host", default=DEFAULT_HOST,
        help="仅允许回环地址（默认 127.0.0.1）",
    )
    parser.add_argument(
        "--port", type=int, default=DEFAULT_PORT,
        help="监听端口（默认 8088；0 表示随机空闲端口）",
    )
    parser.add_argument(
        "--strict-port", action="store_true",
        help="禁用端口冲突自动顺延（默认在 8088 被占用时自动顺延）",
    )
    parser.add_argument(
        "--lang", choices=("zh", "en"), default="zh",
        help="初始界面语言（zh / en）",
    )
    parser.add_argument(
        "--browser", action="store_true",
        help="使用系统浏览器打开（默认启动独立桌面应用窗口）",
    )
    parser.add_argument(
        "--no-browser", action="store_true",
        help="配合 --browser 或 --headless 时不自动打开外部浏览器",
    )
    parser.add_argument(
        "--headless", action="store_true",
        help="无窗口后台服务模式（终端前台运行，Ctrl+C 停止）",
    )
    parser.add_argument(
        "--debug", action="store_true",
        help="在独立桌面窗口内启用开发者工具（排查问题用）",
    )
    parser.add_argument(
        "--ready-file", default="",
        help="服务或窗口就绪后将地址/校验结果写入该文件（供自动化验收）",
    )
    parser.add_argument(
        "--verify-desktop", action="store_true",
        help="启动真实原生桌面窗口校验页面渲染完成后自动关闭（自动化真机验收用）",
    )
    return parser.parse_args(argv)


def _ensure_stdio() -> None:
    """Windows windowed EXE (console=False) 双击启动时 stdout/stderr 为 None。

    若不兜底，任何调用 sys.stderr.write / print / traceback.print_exc 的代码
    都会抛 AttributeError 并打断 HTTP 请求处理。这里将缺失的标准流安全绑定到
    日志文件或 os.devnull。
    """
    if sys.stdout is not None and sys.stderr is not None:
        return
    fallback = None
    directory = log_dir()
    if directory:
        try:
            fallback = open(
                os.path.join(directory, "continuum-stdio.log"),
                "a", encoding="utf-8", errors="replace", buffering=1,
            )
        except OSError:
            fallback = None
    if fallback is None:
        try:
            fallback = open(os.devnull, "w", encoding="utf-8")
        except OSError:
            return
    if sys.stdout is None:
        sys.stdout = fallback
    if sys.stderr is None:
        sys.stderr = fallback


def main(argv: list[str] | None = None) -> int:
    _ensure_stdio()
    args = parse_args(argv)
    version = app_version()
    if args.version:
        if sys.stdout is not None:
            print(f"{APP_DISPLAY_NAME} {version} (PhoneVision Lab Desktop)")
        return 0

    auto_port = (not args.strict_port) and (args.port != 0)
    handle = ServiceHandle(host=args.host, port=args.port, auto_port=auto_port)
    if not handle.start():
        message = handle.error or "服务启动失败 / Failed to start service"
        _write_log("start failed: " + message)
        if args.headless or args.verify_desktop:
            if sys.stderr is not None:
                print(message, file=sys.stderr)
        else:
            _show_error_dialog(f"{APP_DISPLAY_NAME} 启动失败", message)
        return 1

    base_url = f"http://{handle.host}:{handle.port}"
    open_url = f"{base_url}/?lang=en#/" if args.lang == "en" else f"{base_url}/#/"
    _write_log(f"service started at {base_url} (v{version}, frozen={is_frozen()})")

    if not handle.wait_ready():
        handle.stop()
        message = (
            "服务未能在 10 秒内就绪，请重试或查看日志。\n"
            "Local service did not become ready within 10s."
        )
        _write_log(message)
        if args.headless or args.verify_desktop:
            if sys.stderr is not None:
                print(message, file=sys.stderr)
        else:
            _show_error_dialog(APP_DISPLAY_NAME, message)
        return 1

    try:
        if args.headless:
            return _wait_until_interrupted(base_url, ready_file=args.ready_file)

        # 默认模式：直接弹出原生独立桌面窗口（不跳转到外部浏览器）
        if not args.browser:
            launched, rc = show_desktop_window(
                open_url=open_url,
                version=version,
                debug=args.debug,
                ready_file=args.ready_file,
                verify_and_close=args.verify_desktop,
            )
            if launched:
                return rc
            if args.verify_desktop:
                return 1
            _write_log("falling back to browser + control window mode")

        # 显式 --browser 或缺失原生 WebView 运行时的安全降级模式
        if not args.no_browser:
            try:
                webbrowser.open(open_url)
            except Exception:  # noqa: BLE001
                _write_log("webbrowser.open failed")
        _write_ready_file(args.ready_file, base_url)
        return show_browser_control_window(handle, base_url, version)
    finally:
        handle.stop()
        _write_log("service stopped")


if __name__ == "__main__":
    sys.exit(main())

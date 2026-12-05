"""验证旧版 Tkinter GUI 能否正常构建（不依赖手机，用假 ping_info）。

说明：在无图形显示的无头 Linux CI 环境下自动跳过，避免模块导入阶段因缺少 $DISPLAY 崩溃；
手工运行本脚本时保持原 3 秒自动关闭的演示行为。
"""
import os
import sys
import unittest

_PC_CLIENT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _PC_CLIENT not in sys.path:
    sys.path.insert(0, _PC_CLIENT)

_PING_INFO = {
    "device": "MIX 2S",
    "width": 640,
    "height": 480,
    "requestedFps": 10,
    "actualFps": 15.0,
    "status": "streaming",
}


class LegacyTkGuiBuildTest(unittest.TestCase):
    """确认 legacy Tkinter 客户端能正常实例化并干净销毁。"""

    def test_legacy_tk_gui_builds(self):
        try:
            import tkinter as tk
            import app_gui
            root = tk.Tk()
        except Exception as exc:  # noqa: BLE001 - 无头环境无 $DISPLAY 或无 Tk
            self.skipTest(f"Tkinter 显示环境不可用，跳过旧版 GUI 构建测试: {exc}")
        try:
            root.withdraw()
            app_gui.PhoneVisionApp(
                root,
                "http://127.0.0.1:8080/stream",
                "http://127.0.0.1:8080/ping",
                _PING_INFO,
            )
            self.assertIn("PhoneVision", root.title())
        finally:
            try:
                root.destroy()
            except Exception:  # noqa: BLE001
                pass


if __name__ == "__main__":
    import tkinter as tk
    import app_gui

    root = tk.Tk()
    app = app_gui.PhoneVisionApp(
        root,
        "http://127.0.0.1:8080/stream",
        "http://127.0.0.1:8080/ping",
        _PING_INFO,
    )
    print("GUI 构建成功，窗口标题:", root.title())
    root.after(3000, root.destroy)
    root.mainloop()
    print("GUI 正常关闭")

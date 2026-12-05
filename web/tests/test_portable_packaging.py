"""
Continuum (PhoneVision Lab Web) — Windows / macOS 便携包打包与启动器测试。

职责：在不触发耗时的全量 PyInstaller 重编译的前提下，全面守护便携分发链：
  1. 多平台图标资产（PNG / Windows ICO / macOS ICNS）存在且格式合法；
  2. web/launcher.py 的安全边界（仅回环监听）、端口自动顺延、版本查询；
  3. Continuum.spec / build_windows.ps1 / build_macos.sh 的关键契约
     （保留 tkinter、排除 PySide6/TensorFlow、隐藏导入齐全、无本机路径泄漏、
      Shell 脚本纯 LF 无 CRLF）；
  4. build_macos_portable.py 在临时目录产出的 .tar.gz 与 .zip 具备规范
     macOS .app Bundle 结构、POSIX 0755 权限位、合法 Info.plist 与正确 SHA-256。
"""
from __future__ import annotations

import hashlib
import os
import plistlib
import re
import shutil
import socket
import struct
import sys
import tarfile
import tempfile
import unittest
import zipfile

_WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_REPO = os.path.dirname(_WEB)
_PC_CLIENT = os.path.join(_REPO, "pc-client")
_SCRIPTS = os.path.join(_WEB, "scripts")
for _p in (_WEB, _PC_CLIENT, _SCRIPTS):
    if _p not in sys.path:
        sys.path.insert(0, _p)


class PortableIconAssetsTest(unittest.TestCase):
    """多平台图标资产完整性与格式测试。"""

    def setUp(self):
        self.assets = os.path.join(_WEB, "packaging", "assets")

    def test_png_ico_icns_exist_and_valid(self):
        from PIL import Image

        png_path = os.path.join(self.assets, "app.png")
        ico_path = os.path.join(self.assets, "app.ico")
        icns_path = os.path.join(self.assets, "AppIcon.icns")

        for p in (png_path, ico_path, icns_path):
            self.assertTrue(os.path.isfile(p), f"缺少图标资产: {p}")

        with Image.open(png_path) as im_png:
            self.assertEqual(im_png.size, (512, 512))

        with Image.open(ico_path) as im_ico:
            sizes = set(im_ico.info.get("sizes") or ())
            for req in ((16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (256, 256)):
                self.assertIn(req, sizes, f"app.ico 缺少高 DPI 分辨率 {req}")

        with open(icns_path, "rb") as fh:
            raw_icns = fh.read()
        magic, total_len = struct.unpack(">4sI", raw_icns[:8])
        self.assertEqual(magic, b"icns")
        self.assertEqual(total_len, len(raw_icns))
        with Image.open(icns_path) as im_icns:
            self.assertEqual(im_icns.format, "ICNS")
            self.assertEqual(im_icns.size, (1024, 1024))


class LauncherContractTest(unittest.TestCase):
    """web/launcher.py 启动器核心契约测试。"""

    def test_rejects_non_loopback_host(self):
        import launcher
        handle = launcher.ServiceHandle(host="0.0.0.0", port=0)
        self.assertFalse(handle.start())
        self.assertIn("127.0.0.1", handle.error)

    def test_auto_port_fallback_when_occupied(self):
        import launcher
        # 先占住一个本机临时端口，验证 auto_port=True 能自动顺延到下一个空闲端口
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("127.0.0.1", 0))
        sock.listen(1)
        busy_port = sock.getsockname()[1]
        handle = launcher.ServiceHandle(
            host="127.0.0.1", port=busy_port, auto_port=True)
        try:
            started = handle.start()
            self.assertTrue(started, f"端口自动顺延失败: {handle.error}")
            self.assertNotEqual(handle.port, busy_port)
            self.assertTrue(handle.wait_ready(timeout=8.0))
        finally:
            handle.stop()
            sock.close()

    def test_app_version_matches_source_of_truth(self):
        import launcher
        from qt_client.version import VERSION_STR
        self.assertEqual(launcher.app_version(), VERSION_STR)

    def test_log_message_survives_none_stderr(self):
        """模拟 Windows console=False 双击启动（sys.stderr is None）不抛异常。"""
        from server.app import ApiHandler
        dummy = object.__new__(ApiHandler)
        prev = sys.stderr
        try:
            sys.stderr = None
            dummy.log_message('"%s" %s %s', "GET /api/health HTTP/1.1", "200", "-")
        finally:
            sys.stderr = prev

    def test_resolve_static_dir_env_override(self):
        from server.app import resolve_static_dir
        tmp = tempfile.mkdtemp(prefix="pvl-static-override-")
        prev = os.environ.get("PVL_STATIC_DIR")
        try:
            os.environ["PVL_STATIC_DIR"] = tmp
            self.assertEqual(os.path.normpath(resolve_static_dir()),
                             os.path.normpath(tmp))
        finally:
            if prev is None:
                os.environ.pop("PVL_STATIC_DIR", None)
            else:
                os.environ["PVL_STATIC_DIR"] = prev
            shutil.rmtree(tmp, ignore_errors=True)


class PackagingSpecAndScriptsTest(unittest.TestCase):
    """spec 与跨平台构建脚本静态契约（含安全与防泄漏检查）。"""

    def _read(self, *parts: str) -> str:
        with open(os.path.join(_REPO, *parts), encoding="utf-8") as fh:
            return fh.read()

    def test_continuum_spec_keeps_tkinter_and_core_imports(self):
        src = self._read("web", "packaging", "Continuum.spec")
        # 绝不能把 tkinter 放进 _excludes（否则便携控制窗必崩）
        excludes_block = re.search(r"_excludes\s*=\s*\[([^\]]*)\]", src, re.S)
        self.assertIsNotNone(excludes_block)
        self.assertNotIn('"tkinter"', excludes_block.group(1))
        for must_exclude in ("PySide6", "shiboken6", "tensorflow"):
            self.assertIn(f'"{must_exclude}"', excludes_block.group(1))

        # 延迟导入模块与原生 WebView 绑定齐全
        for mod in ("app_model", "connection", "mjpeg_reader", "pvl_dataset",
                    "pvl_hardware", "pvl_perf", "qt_client.version",
                    "webview", "tkinter"):
            self.assertIn(f'"{mod}"', src, f"Continuum.spec 缺少 hiddenimport: {mod}")

        # 同时支持 macOS BUNDLE
        self.assertIn("BUNDLE(", src)
        self.assertIn("AppIcon.icns", src)
        self.assertIn("app.ico", src)

    def test_no_local_path_or_username_leaks(self):
        targets = [
            ("web", "packaging", "Continuum.spec"),
            ("web", "scripts", "build_windows.ps1"),
            ("web", "scripts", "build_macos.sh"),
            ("web", "scripts", "build_macos_portable.py"),
            ("web", "scripts", "smoke_portable.py"),
            ("web", "scripts", "generate_icons.py"),
            (".github", "workflows", "continuum-portable.yml"),
        ]
        for parts in targets:
            src = self._read(*parts)
            label = "/".join(parts)
            self.assertIsNone(
                re.search(r"(?<![A-Za-z0-9_])[A-Za-z]:[\\\\/]", src),
                f"{label} 不应含盘符绝对路径",
            )
            self.assertNotIn("22917", src, f"{label} 不应含本机用户名")

    def test_build_windows_ps1_cleanup_guard(self):
        src = self._read("web", "scripts", "build_windows.ps1")
        self.assertIn("Continuum.spec", src)
        self.assertIn("smoke_portable.py", src)
        self.assertIn("$isUnderWeb", src)
        self.assertIn("$isAllowedName", src)

    def test_build_macos_sh_lf_only(self):
        with open(os.path.join(_WEB, "scripts", "build_macos.sh"), "rb") as fh:
            raw = fh.read()
        self.assertNotIn(b"\r", raw, "build_macos.sh 必须使用纯 LF 换行")
        self.assertTrue(raw.startswith(b"#!/usr/bin/env bash\n"))


class MacOsPortableBundleTest(unittest.TestCase):
    """验证 build_macos_portable.py 产出的 macOS .app 便携归档结构与权限。"""

    def test_build_macos_portable_outputs_valid_bundle(self):
        import build_macos_portable
        tmp_out = tempfile.mkdtemp(prefix="continuum-mac-test-")
        try:
            res = build_macos_portable.build_macos_portable(out_dir=tmp_out)
            targz = res["targz"]
            zipp = res["zip"]
            self.assertTrue(os.path.isfile(targz))
            self.assertTrue(os.path.isfile(zipp))
            self.assertTrue(os.path.isfile(targz + ".sha256"))
            self.assertTrue(os.path.isfile(zipp + ".sha256"))
            self.assertTrue(os.path.isfile(res["info"]))

            # 校验 SHA-256 真实一致
            with open(targz, "rb") as fh:
                actual_sha = hashlib.sha256(fh.read()).hexdigest()
            self.assertEqual(actual_sha, res["targz_sha256"])
            with open(targz + ".sha256", encoding="ascii") as fh:
                self.assertIn(actual_sha, fh.read())

            # 校验 tar.gz 内核心文件、Info.plist 与 POSIX 0755 权限
            exec_entry = "Continuum/Continuum.app/Contents/MacOS/Continuum"
            cmd_entry = "Continuum/Start Continuum.command"
            with tarfile.open(targz, "r:gz") as tf:
                members = {m.name: m for m in tf.getmembers()}
                for req in (
                    exec_entry,
                    cmd_entry,
                    "Continuum/Continuum.app/Contents/Info.plist",
                    "Continuum/Continuum.app/Contents/Resources/AppIcon.icns",
                    "Continuum/Continuum.app/Contents/Resources/app/web/launcher.py",
                    "Continuum/Continuum.app/Contents/Resources/app/web/static/i18n.js",
                    "Continuum/Continuum.app/Contents/Resources/app/web/static/courses-en.js",
                    "Continuum/Continuum.app/Contents/Resources/app/pc-client/app_model.py",
                    "Continuum/README.txt",
                    "Continuum/LICENSE",
                    "Continuum/THIRD_PARTY_NOTICES.md",
                ):
                    self.assertIn(req, members, f"macOS 包缺少: {req}")

                self.assertEqual(members[exec_entry].mode, 0o755)
                self.assertEqual(members[cmd_entry].mode, 0o755)

                for script_name in (exec_entry, cmd_entry):
                    raw = tf.extractfile(members[script_name]).read()
                    self.assertNotIn(b"\r", raw, f"{script_name} 含 CRLF")
                    self.assertTrue(raw.startswith(b"#!/usr/bin/env bash\n"))

                plist_data = plistlib.loads(
                    tf.extractfile(
                        members["Continuum/Continuum.app/Contents/Info.plist"]
                    ).read()
                )
                self.assertEqual(plist_data["CFBundleName"], "Continuum")
                self.assertEqual(plist_data["CFBundleShortVersionString"], res["version"])
                self.assertEqual(plist_data["CFBundleIconFile"], "AppIcon")

                req_text = tf.extractfile(
                    members["Continuum/Continuum.app/Contents/Resources/app/requirements-macos.txt"]
                ).read().decode("utf-8")
                self.assertIn("pywebview", req_text)

            # 校验 zip 内同样保留 Unix POSIX 0755 外部属性
            with zipfile.ZipFile(zipp, "r") as zf:
                for script_name in (exec_entry, cmd_entry):
                    zi = zf.getinfo(script_name)
                    self.assertEqual(zi.create_system, 3)
                    self.assertEqual((zi.external_attr >> 16) & 0o777, 0o755)
        finally:
            shutil.rmtree(tmp_out, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()

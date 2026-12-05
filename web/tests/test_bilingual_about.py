"""
Continuum — 关于页面与全站中英双语一致性回归测试。

验证：
  1. /api/health 暴露与 pc-client/qt_client/version.py 一致的真实版本号、开源协议与 GitHub 地址；
  2. index.html 正确引入 i18n.js、courses-en.js（均在 app.js 之前）与语言切换控件；
  3. 英文课程 (courses-en.js) 与中文课程 (courses.js) 及开源路线 1:1 严格结构一致；
  4. 全部 10 个页面模块（14 个路由）在 zh-CN 与 en-US 下均可无报错渲染，英文主视图零残留中文；
  5. “关于”页在中英文模式下均展示真实版本号、品牌图标与可点击新标签页跳转的 GitHub 地址。
"""
import json
import os
import subprocess
import sys
import unittest
import urllib.request

_WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_STATIC = os.path.join(_WEB, "static")
_TESTS = os.path.join(_WEB, "tests")
_REPO = os.path.dirname(_WEB)
_STUB_BI = os.path.join(_TESTS, "stub-bilingual.js")

if _WEB not in sys.path:
    sys.path.insert(0, _WEB)
_PC_CLIENT = os.path.join(_REPO, "pc-client")
if _PC_CLIENT not in sys.path:
    sys.path.insert(0, _PC_CLIENT)

from server.app import create_server  # noqa: E402
from qt_client.version import VERSION_STR  # noqa: E402

ALL_PAGE_FILES = [
    "home.js",
    "devices.js",
    "learn.js",
    "lab.js",
    "dataset.js",
    "train.js",
    "deploy.js",
    "hardware.js",
    "performance.js",
    "misc.js",
]


def _node(args, timeout=120):
    return subprocess.run(
        ["node"] + args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=timeout,
        cwd=_STATIC,
    )


class HealthMetadataTest(unittest.TestCase):
    """验证 /api/health 暴露真实版本号、开源协议与 GitHub 仓库地址。"""

    @classmethod
    def setUpClass(cls):
        cls.server = create_server("127.0.0.1", 0)
        cls.port = cls.server.server_address[1]
        import threading
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_health_exposes_real_version_and_github(self):
        url = f"http://127.0.0.1:{self.port}/api/health"
        with urllib.request.urlopen(url, timeout=10) as resp:
            self.assertEqual(resp.status, 200)
            payload = json.loads(resp.read().decode("utf-8"))
        self.assertTrue(payload["ok"])
        data = payload["data"]
        self.assertEqual(data["service"], "phonevision-lab-web")
        self.assertEqual(data["brand"], "Continuum")
        self.assertEqual(data["engine"], "PhoneVision Lab")
        self.assertEqual(data["version"], VERSION_STR)
        self.assertEqual(data["license"], "MIT")
        self.assertEqual(data["repository"], "https://github.com/Sansi-34/phonevision-lab")


class BilingualAndAboutContractTest(unittest.TestCase):
    """验证全站双语一致性、无遗漏翻译及新版关于页面核心要素。"""

    def test_i18n_and_courses_en_syntax_and_load_order(self):
        for filename in ("i18n.js", "courses-en.js", "welcome.js"):
            with self.subTest(file=filename):
                res = _node(["--check", os.path.join(_STATIC, filename)])
                self.assertEqual(res.returncode, 0, f"{filename} 语法检查失败: {res.stderr}")

        with open(os.path.join(_STATIC, "index.html"), encoding="utf-8") as fh:
            html = fh.read()
        self.assertIn('id="lang-toggle-btn"', html)
        self.assertIn('href="#/about"', html)
        self.assertIn("/i18n.js", html)
        self.assertIn("/courses-en.js", html)
        app_pos = html.rindex("/app.js")
        self.assertLess(html.index("/i18n.js"), app_pos)
        self.assertLess(html.index("/courses-en.js"), app_pos)

    def test_curriculum_and_roadmap_zh_en_strict_parity(self):
        res = _node([_STUB_BI, "parity"])
        self.assertEqual(res.returncode, 0, f"parity 脚本失败: {res.stderr}")
        lines = [ln for ln in res.stdout.splitlines() if ln.startswith("PARITY:")]
        self.assertTrue(lines, "未输出 PARITY 结果")
        data = json.loads(lines[-1][len("PARITY:"):])
        self.assertEqual(data["lessonCount"], 8)
        self.assertEqual(data["openSourceCount"], 6)
        self.assertEqual(data["diffs"], [], f"中英文课程/开源路线存在结构差异: {data['diffs']}")

    def test_all_pages_render_cleanly_in_english_and_chinese(self):
        for lang in ("zh-CN", "en-US"):
            for filename in ALL_PAGE_FILES:
                with self.subTest(lang=lang, page=filename):
                    res = _node([_STUB_BI, "render", lang, filename])
                    self.assertEqual(res.returncode, 0, f"{lang}/{filename} 执行失败: {res.stderr}")
                    lines = [ln for ln in res.stdout.splitlines() if ln.startswith("BILINGUAL:")]
                    self.assertTrue(lines, f"{lang}/{filename} 未输出渲染结果")
                    items = json.loads(lines[-1][len("BILINGUAL:"):])
                    self.assertTrue(items, f"{lang}/{filename} 未注册任何页面")
                    for item in items:
                        self.assertTrue(item["ok"], f"{lang}/{filename} ({item['page']}) 渲染失败: {item.get('error')}")
                        self.assertGreater(item["length"], 100)
                        if lang == "en-US":
                            self.assertEqual(
                                item["cjkCount"], 0,
                                f"英文模式下 {filename} ({item['page']}) 残留中文: {item['cjkSample']}",
                            )

    def test_about_page_has_version_icon_and_clickable_github_in_both_languages(self):
        for lang in ("zh-CN", "en-US"):
            with self.subTest(lang=lang):
                res = _node([_STUB_BI, "render", lang, "misc.js"])
                self.assertEqual(res.returncode, 0, res.stderr)
                lines = [ln for ln in res.stdout.splitlines() if ln.startswith("BILINGUAL:")]
                items = json.loads(lines[-1][len("BILINGUAL:"):])
                about = next(x for x in items if x["page"] == "about")
                self.assertTrue(about["ok"])
                self.assertTrue(about["hasVersion"], f"{lang} 关于页缺少版本号 {VERSION_STR}")
                self.assertTrue(about["hasGithubHref"], f"{lang} 关于页缺少 GitHub 地址链接")
                self.assertTrue(about["hasTargetBlank"], f"{lang} 关于页 GitHub 链接缺少 target=_blank")
                self.assertTrue(about["hasIconSvg"], f"{lang} 关于页缺少品牌图标 /icon.svg")

    def test_welcome_page_has_bilingual_controls_and_github_link(self):
        with open(os.path.join(_STATIC, "welcome.html"), encoding="utf-8") as fh:
            html = fh.read()
        self.assertIn('id="welcome-lang-toggle"', html)
        self.assertIn('href="https://github.com/Sansi-34/phonevision-lab"', html)
        self.assertIn(VERSION_STR, html)


if __name__ == "__main__":
    unittest.main()

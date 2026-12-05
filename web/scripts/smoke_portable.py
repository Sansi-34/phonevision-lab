"""
Continuum (PhoneVision Lab Web) — 便携包端到端真机烟雾测试脚本。

职责：在隔离的临时 PVL_DATA_DIR 下真实启动便携版入口（Windows Continuum.exe、
macOS Continuum.app/Contents/MacOS/Continuum 或源码/便携包内 launcher.py），
通过真实 HTTP 请求验证：
  1. /api/health 返回 Continuum 品牌与精确版本号；
  2. 全套中英双语前端静态资产（index.html / i18n.js / courses-en.js / icon.svg / welcome.html）正常提供；
  3. 全部核心业务 API（设备、视觉实验室、数据集创建与体检、模拟硬件联动、性能状态、训练环境探测）
     无缺模块、无 500 崩溃；
  4. 结束后干净终止进程并清理临时目录。
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request


def _fetch(base_url: str, path: str, method: str = "GET",
           payload: dict | None = None, timeout: float = 15.0) -> tuple[int, bytes, dict]:
    url = base_url + path
    data = None
    headers: dict[str, str] = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read(), dict(resp.headers)


def run_smoke(command: list[str], expected_version: str,
              cwd: str | None = None, extra_env: dict[str, str] | None = None,
              timeout: float = 25.0) -> dict:
    tmp_data = tempfile.mkdtemp(prefix="continuum-portable-smoke-")
    ready_file = os.path.join(tmp_data, "ready_url.txt")
    env = os.environ.copy()
    env["PVL_DATA_DIR"] = tmp_data
    if extra_env:
        env.update(extra_env)

    full_cmd = list(command) + [
        "--headless", "--no-browser", "--port", "0", "--ready-file", ready_file,
    ]
    proc = None
    try:
        proc = subprocess.Popen(
            full_cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
            cwd=cwd,
        )
        deadline = time.monotonic() + timeout
        ready_url = ""
        while time.monotonic() < deadline:
            if os.path.isfile(ready_file):
                with open(ready_file, encoding="utf-8") as fh:
                    ready_url = fh.read().strip()
                if ready_url:
                    break
            if proc.poll() is not None:
                break
            time.sleep(0.15)
        if not ready_url:
            raise RuntimeError(
                f"便携包未在 {timeout:.0f} 秒内就绪 (rc={proc.poll()}): {full_cmd}")

        # 1. 健康与版本元数据
        st, body, _ = _fetch(ready_url, "/api/health")
        assert st == 200, f"/api/health status={st}"
        health = json.loads(body.decode("utf-8"))
        assert health.get("ok") is True, health
        data = health.get("data") or {}
        assert data.get("brand") == "Continuum", data
        assert data.get("version") == expected_version, (
            f"版本不匹配: expected={expected_version}, got={data.get('version')}")
        assert data.get("license") == "MIT", data
        assert "github.com/" in str(data.get("repository") or ""), data

        # 2. 双语与图标前端资源
        static_checks = [
            ("/", b"i18n.js"),
            ("/i18n.js", b"PVL_I18N"),
            ("/courses-en.js", b"PVL_COURSES_EN"),
            ("/icon.svg", b"<svg"),
            ("/welcome.html", b"Continuum"),
            ("/pages/misc.js", b"about-github-card"),
        ]
        for path, marker in static_checks:
            st, body, _ = _fetch(ready_url, path)
            assert st == 200 and marker in body, f"静态资源检查失败: {path}"

        # 3. 核心业务路由与 pc-client 模块全链路探测
        for api_path in (
            "/api/device/status",
            "/api/vision/state",
            "/api/datasets",
            "/api/hardware/status",
            "/api/perf/status",
            "/api/train/environment",
        ):
            st, body, _ = _fetch(ready_url, api_path, timeout=30.0)
            payload = json.loads(body.decode("utf-8"))
            assert st == 200 and payload.get("ok") is True, f"API 失败: {api_path} -> {payload}"

        # 4. 写链路实测：创建数据集 + 体检（验证 pvl_dataset / pvl_split / pvl_paths）
        st, body, _ = _fetch(
            ready_url, "/api/datasets/create", method="POST",
            payload={"name": "smoke-ds", "classes": ["class_a", "class_b"]},
        )
        ds = json.loads(body.decode("utf-8"))
        assert st == 200 and ds.get("ok") is True and ds["data"]["opened"] is True, ds

        st, body, _ = _fetch(ready_url, "/api/datasets/check")
        chk = json.loads(body.decode("utf-8"))
        assert st == 200 and chk.get("ok") is True, chk

        # 5. 模拟硬件联动闭环（验证 pvl_hardware）
        st, body, _ = _fetch(
            ready_url, "/api/hardware/connect", method="POST",
            payload={"simulated": True},
        )
        hw_conn = json.loads(body.decode("utf-8"))
        assert st == 200 and hw_conn.get("ok") is True and hw_conn["data"]["simulated"] is True, hw_conn

        st, body, _ = _fetch(
            ready_url, "/api/hardware/send", method="POST",
            payload={"action": "led_on"},
        )
        hw_send = json.loads(body.decode("utf-8"))
        assert st == 200 and hw_send.get("ok") is True, hw_send

        _fetch(ready_url, "/api/hardware/disconnect", method="POST", payload={})

        return {
            "ready_url": ready_url,
            "brand": data["brand"],
            "version": data["version"],
            "checks_passed": True,
        }
    finally:
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=6)
            except subprocess.TimeoutExpired:
                proc.kill()
        shutil.rmtree(tmp_data, ignore_errors=True)


def run_desktop_window_smoke(command: list[str], cwd: str | None = None,
                             extra_env: dict[str, str] | None = None,
                             timeout: float = 30.0) -> dict:
    """真实启动原生独立桌面窗口（WebView2 / WKWebView），校验 Continuum 主界面渲染。"""
    tmp_data = tempfile.mkdtemp(prefix="continuum-desktop-smoke-")
    ready_file = os.path.join(tmp_data, "desktop_verify.json")
    env = os.environ.copy()
    env["PVL_DATA_DIR"] = tmp_data
    if extra_env:
        env.update(extra_env)

    full_cmd = list(command) + [
        "--verify-desktop", "--port", "0", "--ready-file", ready_file,
    ]
    creationflags = getattr(subprocess, "DETACHED_PROCESS", 0) if os.name == "nt" else 0
    proc = None
    try:
        proc = subprocess.Popen(
            full_cmd,
            env=env,
            cwd=cwd,
            creationflags=creationflags,
        )
        rc = proc.wait(timeout=timeout)
        if not os.path.isfile(ready_file):
            raise RuntimeError(f"原生桌面窗口校验未产出结果文件 (rc={rc})")
        with open(ready_file, encoding="utf-8") as fh:
            payload = json.loads(fh.read())
        if rc != 0 or not payload.get("ok"):
            raise RuntimeError(f"原生桌面窗口校验失败 (rc={rc}): {payload}")
        return payload
    finally:
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=6)
            except subprocess.TimeoutExpired:
                proc.kill()
        shutil.rmtree(tmp_data, ignore_errors=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Continuum 便携包端到端烟雾测试")
    parser.add_argument("--version", required=True, help="预期版本号")
    parser.add_argument("--cwd", default="", help="可选：工作目录")
    parser.add_argument("--timeout", type=float, default=25.0, help="就绪等待超时（秒）")
    parser.add_argument(
        "--verify-desktop", action="store_true",
        help="同时真实拉起原生独立桌面窗口校验页面渲染",
    )
    parser.add_argument("cmd", nargs=argparse.REMAINDER, help="待启动命令（-- 后传入）")
    args = parser.parse_args(argv)

    cmd = list(args.cmd)
    if cmd and cmd[0] == "--":
        cmd = cmd[1:]
    if not cmd:
        parser.error("必须提供待启动的可执行命令")

    result = run_smoke(
        command=cmd,
        expected_version=args.version,
        cwd=args.cwd or None,
        timeout=args.timeout,
    )
    print(
        f"SMOKE_OK url={result['ready_url']} "
        f"brand={result['brand']} version={result['version']}"
    )
    if args.verify_desktop:
        desktop_res = run_desktop_window_smoke(
            command=cmd,
            cwd=args.cwd or None,
            timeout=max(args.timeout, 30.0),
        )
        print(
            f"DESKTOP_WINDOW_OK title={desktop_res.get('title')} "
            f"lang={desktop_res.get('lang')}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())

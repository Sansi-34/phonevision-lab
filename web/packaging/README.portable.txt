============================================================
Continuum (PhoneVision Lab) — Portable Desktop Edition
版本 / Version: __VERSION__  (__PLATFORM__)
============================================================

【中文使用说明】

1. 直接打开即用（独立桌面软件窗口，不跳转浏览器）
   - Windows x64：解压整个文件夹后，直接双击 Continuum.exe。
   - macOS：解压后双击 Continuum.app（首次配置依赖时也可双击“Start Continuum.command”查看终端进度）。
   - 启动后会直接弹出独立桌面软件窗口（Windows 内嵌系统 Edge WebView2，macOS 内嵌系统 WKWebView），
     无浏览器地址栏和标签页；关闭主窗口即自动停止本地服务并退出。
   - 语言偏好、深浅色主题与学习进度会自动持久保存，重启软件不丢失。
   - 若希望改在系统浏览器中打开，可通过命令行参数启动：Continuum --browser

2. 语言切换（中英文双语）
   - 在软件顶栏右侧点击「中文 / EN」即可一键切换全站语言，也可按 Ctrl+K / Cmd+K 在命令面板切换。

3. 首次连接手机摄像头
   1) 让 Android 手机与电脑连接同一个局域网（Wi-Fi）。
   2) 在手机上打开 PhoneVision Lab App，点击“开始推流”，记下屏幕显示的 IP 地址。
   3) 在 Continuum 左侧进入「设备管理」或「视觉实验室」，填入手机 IP 与端口 8080，点击连接即可。

4. 可选：本地模型训练（TensorFlow）
   - 为保持便携包轻巧（约 75 MB），便携版未内置 TensorFlow（约 500 MB）。
   - 若需要在本机训练分类模型，可克隆源码仓库并安装训练依赖：
       pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt
     然后运行 python -m web.server 或 python web/launcher.py 启动完整训练环境。

5. 安全边界与数据目录
   - 本地服务默认仅监听 127.0.0.1（本机回环），同一 Wi-Fi 下其他设备无法访问本机服务。
   - 站外链接（如「关于」页面底部的 GitHub 仓库地址）会自动调用系统默认浏览器打开。
   - 数据集与导出文件存储在系统用户数据目录：
     Windows: %LOCALAPPDATA%\PhoneVisionLab
     macOS:   ~/.local/share/PhoneVisionLab (日志位于 ~/Library/Logs/Continuum)

------------------------------------------------------------

[English Quick Start]

1. Native Standalone Desktop Window (No External Browser Required)
   - Windows x64: Extract the archive and double-click Continuum.exe.
   - macOS: Extract and open Continuum.app (or "Start Continuum.command" to watch first-run setup).
   - Continuum opens directly inside a standalone native desktop window (Edge WebView2 on Windows,
     WKWebView on macOS) with no browser address bar or tabs. Closing the window cleanly stops the
     local backend. (Pass --browser if you explicitly prefer your system browser.)

2. Bilingual UI (zh-CN / en-US)
   - Click the top-right language switcher (中文 / EN) or open the command palette (Ctrl+K / Cmd+K).

3. Connecting Your Phone
   1) Connect your Android phone and computer to the same local Wi-Fi network.
   2) Open the PhoneVision Lab Android app, tap Start Streaming, and note the displayed IP.
   3) Open Devices or Vision Lab in Continuum, enter the IP and port 8080, and connect.

4. Optional Local Model Training
   - TensorFlow (~500 MB) is intentionally omitted from the portable bundle.
   - For local training, clone the repository and install:
       pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt

5. Security & Project Links
   - The local backend binds strictly to 127.0.0.1 (loopback only).
   - External links (such as the GitHub repository link in About) open safely in your system browser.
   - License: MIT (see LICENSE and THIRD_PARTY_NOTICES.md)
   - GitHub:  https://github.com/Sansi-34/phonevision-lab

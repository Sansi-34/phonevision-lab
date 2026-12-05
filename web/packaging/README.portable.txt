============================================================
Continuum (PhoneVision Lab) — Portable Desktop Edition
版本 / Version: __VERSION__  (__PLATFORM__)
============================================================

【中文使用说明】

1. 启动方式
   - Windows x64：解压整个文件夹后，直接双击 Continuum.exe。
   - macOS：解压后双击 Continuum.app（或双击“Start Continuum.command”在终端查看启动过程）。
   - 启动后会自动开启本地服务（默认 http://127.0.0.1:8088；若端口被占用会自动顺延）
     并打开系统默认浏览器，同时弹出 Continuum 桌面控制窗口。
   - 关闭控制窗口或点击“停止退出”即可关闭本地服务。

2. 语言切换（中英文双语）
   - 在桌面控制窗可直接点击“打开 Continuum（中文）”或“Open in English”。
   - 在网页顶栏右侧可随时点击「中文 / EN」一键切换全站语言。

3. 首次连接手机摄像头
   1) 让 Android 手机与电脑连接同一个局域网（Wi-Fi）。
   2) 在手机上打开 PhoneVision Lab App，点击“开始推流”，记下屏幕显示的 IP 地址。
   3) 在浏览器进入「设备管理」或「视觉实验室」，填入手机 IP 与端口 8080，点击连接即可。

4. 可选：本地模型训练（TensorFlow）
   - 为控制便携包体积（约 70 MB），便携版未内置 TensorFlow（约 500 MB）。
   - 若需要在本机训练分类模型，可克隆源码仓库并安装训练依赖：
       pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt
     然后运行 python -m web.server 启动完整训练环境。

5. 安全边界与数据目录
   - 本地服务默认仅监听 127.0.0.1（本机回环），同一 Wi-Fi 下其他设备无法访问本机服务。
   - 数据集与导出文件存储在系统用户数据目录（可在控制窗点击“数据与日志”一键打开）：
     Windows: %LOCALAPPDATA%\PhoneVisionLab
     macOS:   ~/.local/share/PhoneVisionLab (日志位于 ~/Library/Logs/Continuum)

------------------------------------------------------------

[English Quick Start]

1. Launch
   - Windows x64: Extract the archive and double-click Continuum.exe.
   - macOS: Extract and open Continuum.app (or run "Start Continuum.command" for terminal logs).
   - Continuum starts a local server (default http://127.0.0.1:8088, auto-incrementing if busy),
     opens your default browser, and displays a compact desktop control window.
   - Close the control window (or click Stop & Quit) to shut down the local server cleanly.

2. Bilingual UI (zh-CN / en-US)
   - Click "Open in English" in the launcher window, or use the top-right language switcher in the app.

3. Connecting Your Phone
   1) Connect your Android phone and computer to the same local Wi-Fi network.
   2) Open the PhoneVision Lab Android app, tap Start Streaming, and note the displayed IP.
   3) In Continuum, open Devices or Vision Lab, enter the IP and port 8080, and connect.

4. Optional Local Model Training
   - TensorFlow (~500 MB) is intentionally omitted from the portable bundle.
   - For local training, clone the repository and install:
       pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt
     then launch with: python -m web.server

5. Security & Project Links
   - The local server binds strictly to 127.0.0.1 (loopback only).
   - License: MIT (see LICENSE and THIRD_PARTY_NOTICES.md)
   - GitHub:  https://github.com/Sansi-34/phonevision-lab

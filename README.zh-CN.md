<div align="center">

<img src="docs/images/continuum-icon.png" alt="Continuum Logo" width="84" height="84" />

# Continuum（PhoneVision Lab）

**旧设备新生，边缘视觉实验工作台 — 把抽屉里的闲置 Android 手机变成完全本地化的视觉 AI 实验室。**

[English](README.md) · **简体中文**

`v0.1.0-alpha.1` · `MIT 开源协议` · `Windows x64 & macOS` · `中英双语 zh-CN / en-US` · `纯本地运行 · 无遥测`

<br />

<img src="docs/images/continuum-welcome.png" alt="Continuum 项目概览 — Old Phone, New Vision" width="920" />

</div>

---

**状态：Pre-release / 开发快照，尚未达到 v1.0。**

**Continuum**（基于 **PhoneVision Lab** 引擎构建）将闲置 Android 旧手机转化为无线视觉传感器与离线端侧 AI 推理节点。整个系统完全运行在你的本地电脑与局域网内——无云端、无账号、无遥测。

即使手边暂时没有连接手机，也可以直接利用内置离线示例图与 8 门交互式课程开始学习；连接同一 Wi-Fi 下的旧手机后，即可完整打通学习闭环：**无线 MJPEG 推流 → OpenCV 五种实时视觉实验 → 按批次防泄漏数据集采集与划分 → 本机 MobileNetV3Small 迁移学习 → 一致性门禁校验 TFLite 导出 → 手机离线端侧推理 → 局域网硬件联动 → 真实性能采样与导出**。

---

## 界面实拍展示

### 独立桌面端与中英双语工作台

<div align="center">
  <img src="docs/images/continuum-workbench-zh.png" alt="Continuum 工作台主界面（简体中文·浅色）" width="920" />
</div>

### 视觉实验室、课程体系与双语对照

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/continuum-lab-dark.png" alt="视觉实验室 — 深色主题与实时 Canny 边缘检测" width="100%" /><br />
      <sub><b>视觉实验室（深色主题）</b> — 低延迟视频管线与 5 种 OpenCV 实时算法（原始 / 灰度 / Canny / HSV / 轮廓）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/continuum-learn-en.png" alt="学习中心 — 8 门边缘视觉 AI 交互课程" width="100%" /><br />
      <sub><b>学习中心与开源路线</b> — 8 门动手实践课程与 6 条主流开源工程进阶路线</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/continuum-workbench-en.png" alt="Continuum 工作台主界面（英文对照）" width="100%" /><br />
      <sub><b>全站中英文实时切换</b> — 全部界面、课程与开源路线 1:1 严格内容对等</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/continuum-about-zh.png" alt="关于 Continuum — 版本、理念与能力边界矩阵" width="100%" /><br />
      <sub><b>关于与能力边界</b> — 真实版本号、运行环境自检与逐项能力边界透明标注</sub>
    </td>
  </tr>
</table>

---

## 核心亮点

- **开箱即用的独立原生桌面软件**：提供 Windows x64（内嵌系统 Edge WebView2，支持高 DPI 锐利任务栏图标与原生深色标题栏）与 macOS（原生 WKWebView `.app` 应用束）。双击即弹出独立桌面窗口，不跳转外部浏览器，关闭主窗口自动停止本地服务。
- **全站中英文无缝双语（`zh-CN` ↔ `en-US`）**：在顶栏或 `Ctrl+K` / `Cmd+K` 命令面板中一键实时切换，完整覆盖 14 个核心页面、8 门课程、6 条开源路线与概览展示页，偏好自动持久保存。
- **低延迟视觉实验室与离线示例演练**：采用帧号长轮询管线与单帧缓存显著降低画面卡顿，支持原始 / 灰度 / Canny 边缘 / HSV 颜色 / 轮廓 5 种 OpenCV 算法实时调参；未连手机时也可直接加载内置示例图体验滤波。
- **端到端边缘视觉 AI 学习闭环**：桌面端直接复用 `pc-client` 核心算法模块，完整支持数据集管理、按采集批次划分、MobileNetV3Small 迁移学习、固定样本一致性校验导出（`.pvlmodel.zip`）、Android 端离线推理、ESP32 局域网联动（含内置软件模拟器）以及实测性能导出。
- **纯本地优先与工程诚实**：本地服务强制仅绑定 `127.0.0.1` 并严格校验 `Host` / `Origin` / `Sec-Fetch-Site`；未采集或未验证的指标绝不伪造，全部如实标注。

---

## 系统架构

```text
  模式一 — 无线视觉实验工作台（电脑 + 手机传感器）：
  ┌─────────────────────┐   MJPEG over HTTP (Wi-Fi)   ┌──────────────────────────────────┐
  │   Android 旧手机     │  ────────────────────────►  │   Continuum 独立桌面端 / 网页端   │
  │  （视觉传感器）       │   GET /stream               │   Win WebView2 · macOS WKWebView │
  │   Camera2 + JPEG    │   GET /ping  (JSON)         │   本地 Python 引擎 (127.0.0.1)    │
  │   NanoHTTPD 服务器   │                             │   OpenCV · 数据集 · 训练 · 实验台 │
  └─────────────────────┘                             └──────────────────────────────────┘

  模式二 — 手机端离线推理与硬件联动（与推流互斥）：
  ┌─────────────────────┐                             ┌──────────────────────────────────┐
  │   端侧离线 AI 推理    │   TFLite float16，纯 CPU     │   本地训练与一致性校验导出         │
  │   相机 → Bitmap     │  ◄────────────────────────  │   (.pvlmodel.zip 模型包)          │
  │   → 预测类别与置信度  │   手动导入模型包             │   批次划分 → MobileNetV3Small    │
  │   → 规则 → HTTP:8081│ ───────────┐                └──────────────────────────────────┘
  └─────────────────────┘            ▼
                            外部控制器 (ESP32) → 真实 LED
```

- **手机 = 传感器**：负责摄像头采集、JPEG 编码并通过局域网推送 MJPEG 视频流。
- **电脑 = 实验工作台**：运行 Continuum 独立桌面窗口，提供实时 OpenCV 视觉实验、数据集采集、本地训练与性能分析。
- **手机 = 边缘节点（模式二）**：导入 `.pvlmodel.zip` 模型包后完全离线运行分类推理，并按连续确认、滞回与冷却规则向局域网硬件控制器下发指令。

---

## 已验证可用的能力

### Continuum 桌面端与网页平台（`web/`）
- **独立原生桌面启动器（`web/launcher.py`）**：Windows 端基于原生 Edge WebView2、macOS 端基于原生 WKWebView，支持本地状态持久化、端口占用自动顺延，以及 `--browser` / `--headless` 命令行模式。
- **中英文双语与课程系统**：覆盖 14 个核心视图、8 门可离线阅读的边缘视觉 AI 课程（`c1`–`c8`）、6 条开源工程学习路线、命令面板（`Ctrl+K`）及浅色/深色双主题。
- **低延迟视觉实验管线**：基于帧号长轮询的 `/api/vision/frame`、JPEG 编码缓存、5 种 OpenCV 模式与离线示例图演练。
- **统一后端复用**：与桌面客户端共享同一套 `pc-client` 核心 Python 模块（`connection`、`mjpeg_reader`、`vision_modes`、`pvl_*`），业务逻辑零重复分叉。

### 完整端到端学习闭环（`pc-client/` 与 `android/`）
- **Android 实时推流**：Camera2 实时预览与 NanoHTTPD `GET /ping`、`GET /stream`（multipart MJPEG）接口。
- **数据集管理与数据体检**：创建/打开数据集、类别增删改、单张与连拍采集；缺失类别、样本不足、坏图与类别失衡均如实报告。
- **按批次防泄漏划分**：训练/验证/测试集严格按“采集批次”切分，绝不按单张随机打散，防止相邻帧跨集合造成准确率虚高。
- **本地训练与门禁导出**：MobileNetV3Small 迁移学习（默认 CPU；仅实际检测到 GPU 时开放 GPU 选项）→ Keras 转 TFLite（float16）→ 固定样本一致性校验（最大绝对误差 + Top-1 一致率），**校验不通过时明确拒绝产出模型包**。
- **自描述模型包（`.pvlmodel.zip`）**：完整打包模型权重、类别标签、输入输出张量规格、预处理约定、训练参数与权重来源说明。
- **手机端离线推理**：导入模型包后实时展示画面预览、预测类别、置信度、实测推理 FPS 与分阶段耗时，推理全程无需联网。
- **硬件联动与软件模拟器**：连续确认、滞回与冷却防抖，`requestId` 去重与幂等有限重试，无真实 ESP32 硬件时可直接在软件模拟器中体验完整四态回执。
- **性能分析与导出**：真实统计各阶段 mean/P50/P95、丢帧数与命令回执延迟，支持 CSV / 摘要 / JSON 导出。
- **旧版桌面客户端（兼容保留）**：PySide6 工作台（`pc-client/main.py`）与 Legacy Tkinter 客户端（`pc-client/legacy_main.py`）均保持可用。

---

## 快速开始

### 1. 从源码启动 Continuum（开发者推荐）

需要 Python 3.12+：

```bash
# 安装核心运行依赖与原生桌面窗口支持
pip install -r web/packaging/requirements-web-build.txt

# 直接以独立原生桌面软件窗口启动 Continuum（Windows / macOS）
python web/launcher.py

# 可选：以英文启动，或显式改用系统浏览器打开
python web/launcher.py --lang en
python web/launcher.py --browser
```

也可以直接启动纯本地 HTTP 网页服务：

```bash
python -m web.server --host 127.0.0.1 --port 8088
```

### 2. 可选：安装本机模型训练环境

训练依赖（TensorFlow，约 500 MB）与基础依赖分离，保证日常预览、滤波和采集轻快无负担：

```bash
pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt
```

### 3. 连接 Android 旧手机

1. 将 Android 手机与电脑连接至同一个 Wi-Fi 局域网。
2. 在手机上打开 PhoneVision Lab App 并先点击**开始推流**。
3. 在「工作台」或「设备管理」中填入手机屏幕显示的真实 IP（非示例 IP，默认端口 `8080`），点击**连接终端**即可。
4. 使用工具栏或数字键 `1`–`5` 切换视觉模式，按 `Ctrl+K` / `Cmd+K` 随时唤出全局命令面板。

### 4. 旧版 PySide6 / Tkinter 客户端

```bash
cd pc-client
python main.py --host 192.168.x.x            # PySide6 工作台（简体中文）
python main.py --host 192.168.x.x --lang en  # PySide6 工作台（English）
python legacy_main.py --host 192.168.x.x     # Legacy Tkinter 客户端
```

---

## 桌面便携包（Windows x64 与 macOS）

### Windows 便携包（无需安装 Python）

在 Windows 上一键构建免 Python 的独立桌面便携包（PyInstaller onedir + 原生 Edge WebView2，ZIP 约 78.5 MB，不含 PySide6 与 TensorFlow）：

```powershell
.\web\scripts\build_windows.ps1
```

产物位于 `artifacts/web/`：
- `Continuum-0.1.0-alpha.1-win-x64.zip`（附 `.sha256` 校验与 `.build-info.json`）

使用方式：
1. 解压压缩包得到 `Continuum/` 文件夹，直接双击 `Continuum.exe`。
2. 软件直接弹出独立原生桌面窗口（支持高 DPI 清晰任务栏图标与深色标题栏）；关闭窗口即自动停止本地服务。
3. 未签名预发布产物：Windows SmartScreen 可能提示“未知发布者”，确认来自可信本地构建后点击“仍要运行”即可。
4. 运行日志与持久化偏好保存在本机 `%LOCALAPPDATA%\PhoneVisionLab`。

校验 ZIP 完整性：

```powershell
certutil -hashfile artifacts\web\Continuum-0.1.0-alpha.1-win-x64.zip SHA256
```

*（旧版 PySide6 Windows 便携打包脚本仍保留于 `pc-client/scripts/build_windows.ps1`。）*

### macOS 便携包（支持 Apple Silicon 与 Intel）

- **跨平台通用便携 `.app` 应用束**（可在 Windows / macOS / Linux 任意机器生成）：
  ```bash
  python web/scripts/build_macos_portable.py
  ```
  生成 `artifacts/macos/Continuum-0.1.0-alpha.1-macos-universal-portable.tar.gz` 与 `.zip`，内含标准 `Continuum.app`（`Info.plist`、1024px `AppIcon.icns`、POSIX `0755` 启动脚本）与 `Start Continuum.command`，首次打开自动初始化独立环境（含 `pywebview` / WKWebView）。
- **免 Python 原生独立 macOS `.app`**（在 macOS 本机或通过手动触发 GitHub Actions 工作流 `.github/workflows/continuum-portable.yml` 构建）：
  ```bash
  ./web/scripts/build_macos.sh
  ```

---

## 运行时兼容性（已核实，非假设）

| 组件 | 要求 | 说明 |
| --- | --- | --- |
| Continuum Windows 桌面端 | Windows 10 / 11 x64 + Edge WebView2 | 现代 Windows 系统默认内置；若缺失自动降级为浏览器模式 |
| Continuum macOS 桌面端 | macOS 12+（Apple Silicon / Intel） | 使用系统原生 Cocoa WKWebView |
| TFLite AAR 2.16.1 | `minSdk 19` | 兼容本项目 Android `minSdk 21`（Android 5.0） |
| Android 覆盖 ABI | `arm64-v8a`、`armeabi-v7a`、`x86`、`x86_64` | 覆盖绝大多数存量旧手机 |
| 端侧加速 | **默认仅 CPU** | NNAPI / GPU 委派在不同厂商 ROM 上表现差异大，未逐台验证前不默认开启 |

ONNX Runtime Android 经评估后**未采用**：其 AAR 要求 `minSdk 24`，会放弃 Android 5.0/6.0 存量旧机支持，与项目“旧设备新生”的核心目标冲突。

---

## 隐私与安全边界

- **完全本地运行**：无遥测、无统计、无云端、无账号。
- **仅本机回环监听**：桌面端本地服务强制绑定 `127.0.0.1`，并校验 `Host`、`Origin` 与 `Sec-Fetch-Site`，防止外部网页跨站调用本机接口。
- **克制的本地日志**：日志仅记录版本号、启动/连接状态与错误信息——绝不记录画面内容、截图或敏感凭据。
- **安全提醒**：手机端 HTTP MJPEG 推流**没有身份认证**，手机开启推流时同一局域网内任何设备均可拉流。请仅在可信的本地网络中使用。

---

## 文档索引

- 完整操作指南：[docs/user-guide.zh-CN.md](docs/user-guide.zh-CN.md)
- 桌面与网页平台说明：[docs/web-platform.zh-CN.md](docs/web-platform.zh-CN.md) · [web/README.md](web/README.md)
- 模型训练、权重与模型包契约：[docs/training.zh-CN.md](docs/training.zh-CN.md) · [MODEL-CONTRACT.md](MODEL-CONTRACT.md)
- 硬件联动协议与接线：[docs/hardware.zh-CN.md](docs/hardware.zh-CN.md)
- 系统架构与通信协议：[docs/architecture.md](docs/architecture.md) · [docs/protocol.md](docs/protocol.md)
- 故障排查：[docs/troubleshooting.md](docs/troubleshooting.md)
- 路线图：[ROADMAP.md](ROADMAP.md)

---

## 参与贡献

见 [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md) 与 [SUPPORT.md](SUPPORT.md)。
安全漏洞报告见 [SECURITY.md](SECURITY.md)。

## 开源许可证

[MIT](LICENSE)。Continuum 便携桌面版的第三方开源组件声明见 [web/packaging/THIRD_PARTY_NOTICES.md](web/packaging/THIRD_PARTY_NOTICES.md)。旧版 Qt / PySide6 组件以 **LGPL-3.0**（Community Edition）条款使用——详见 [docs/qt-lgpl-compliance.md](docs/qt-lgpl-compliance.md)。

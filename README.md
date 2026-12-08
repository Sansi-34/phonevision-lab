<div align="center">

<img src="docs/images/continuum-icon.png" alt="Continuum Logo" width="84" height="84" />

# Continuum (PhoneVision Lab)

**Old Phone, New Vision — Turn an idle Android phone into a local Edge Vision AI studio.**

**English** · [简体中文](README.zh-CN.md)

`v0.2.0-alpha.1` · `MIT License` · `Windows x64 & macOS` · `Bilingual zh-CN / en-US` · `Local-First · No Telemetry`

<br />

<img src="docs/images/continuum-welcome.png" alt="Continuum Overview — Old Phone, New Vision" width="920" />

</div>

---

**Status: Pre-release / development snapshot. Not ready for v1.0.**

**Continuum** (built on the **PhoneVision Lab** engine) transforms a spare Android phone into a wireless vision sensor and offline edge-AI device. Everything runs locally on your computer and LAN—no cloud, no account, no telemetry.

Start with zero extra hardware using the built-in offline sample image and 8-lesson interactive curriculum, or connect a phone over Wi-Fi to close the complete learning loop: **live MJPEG streaming → OpenCV vision experiments → batch-aware dataset capture & splitting → local MobileNetV3Small training → consistency-verified TFLite export → offline on-device phone inference → LAN hardware control → measured performance telemetry**.

---

## Visual Showcase

### Standalone Desktop & Bilingual Workbench

<div align="center">
  <img src="docs/images/continuum-workbench-en.png" alt="Continuum Workbench (English, Light Theme)" width="920" />
</div>

### Vision Lab, Curriculum & Bilingual Interface

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/continuum-lab-dark.png" alt="Vision Lab — Dark Theme & Live Canny Edges" width="100%" /><br />
      <sub><b>Vision Lab (Dark Theme)</b> — Low-latency stream &amp; 5 live OpenCV filters (Original / Gray / Canny / HSV / Contours)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/continuum-learn-en.png" alt="Learning Center — 8 Interactive Lessons" width="100%" /><br />
      <sub><b>Learning Center</b> — 8 hands-on lessons &amp; 6 upstream open-source engineering roadmaps</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/continuum-workbench-zh.png" alt="Continuum Workbench (Simplified Chinese)" width="100%" /><br />
      <sub><b>Instant zh-CN / en-US Switching</b> — Every view, lesson, and roadmap stays 1:1 aligned</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/continuum-about-zh.png" alt="About Continuum — Capabilities & Boundaries" width="100%" /><br />
      <sub><b>About &amp; Capability Boundaries</b> — Honest version metadata, runtime diagnostics &amp; real module status</sub>
    </td>
  </tr>
</table>

---

## Highlights

- **Standalone native desktop app**: Windows x64 (embedded Edge WebView2 with high-DPI icons & dark title bar) and macOS (native WKWebView `.app` bundle). Double-click to open directly in a dedicated desktop window—no browser tabs required; closing the window cleanly stops the local engine.
- **Full bilingual experience (`zh-CN` ↔ `en-US`)**: Switch languages anytime from the top bar or `Ctrl+K` / `Cmd+K` command palette across all 14 views, 8 interactive lessons, 6 open-source roadmaps, and the overview landing page.
- **Low-latency live vision lab**: Long-polling frame-ID stream pipeline with instant parameter controls for 5 OpenCV modes (`Original`, `Gray`, `Canny`, `HSV`, `Contours`), plus an offline sample image mode when no phone is connected.
- **Complete edge-AI learning loop**: Shared backend modules power dataset collection, batch-aware anti-leakage splitting, MobileNetV3Small transfer learning, consistency-gated TFLite float16 export (`.pvlmodel.zip`), offline Android inference, LAN hardware control (ESP32 + built-in software simulator), and measured performance export.
- **Honest engineering & strict local privacy**: Binds strictly to `127.0.0.1` with `Host` / `Origin` / `Sec-Fetch-Site` guards. Unmeasured metrics stay explicitly marked as uncollected—never fabricated.

---

## System overview

```text
  Mode 1 — Wireless Vision Workbench (PC + Phone Sensor):
  ┌─────────────────────┐   MJPEG over HTTP (Wi-Fi)   ┌──────────────────────────────────┐
  │   Android phone     │  ────────────────────────►  │   Continuum Desktop / Web App    │
  │   (Vision Sensor)   │   GET /stream               │   Win WebView2 · macOS WKWebView │
  │   Camera2 + JPEG    │   GET /ping  (JSON)         │   Local Python API (127.0.0.1)   │
  │   NanoHTTPD server  │                             │   OpenCV · Dataset · Train · Lab │
  └─────────────────────┘                             └──────────────────────────────────┘

  Mode 2 — Offline On-Device Inference & Hardware Control (mutually exclusive with streaming):
  ┌─────────────────────┐                             ┌──────────────────────────────────┐
  │   On-device AI      │   TFLite float16, CPU       │   Train & Consistency-Gated      │
  │   Camera → Bitmap   │  ◄────────────────────────  │   Export (.pvlmodel.zip)         │
  │   → prediction      │   manual model import       │   batch split → MobileNetV3Small │
  │   → rule → HTTP:8081│ ───────────┐                └──────────────────────────────────┘
  └─────────────────────┘            ▼
                            External controller (ESP32) → real LED
```

- **Phone = sensor**: captures frames, JPEG-encodes them, and serves an MJPEG stream over your local Wi-Fi.
- **Desktop = studio**: runs the Continuum desktop window, applies real-time OpenCV modes, manages datasets, trains models, and samples real performance metrics.
- **Phone = edge node (Mode 2)**: imports `.pvlmodel.zip` to run fully offline classification and trigger LAN hardware actions through confirmation, hysteresis, and cooldown rules.

---

## What is verified to work

### Continuum Desktop & Web Platform (`web/`)
- **Standalone desktop window (`web/launcher.py`)**: Native Edge WebView2 on Windows x64 and WKWebView on macOS, persistent local preferences, automatic port fallback, and `--browser` / `--headless` CLI modes.
- **Bilingual UI & curriculum**: 14 workspace views, 8 offline-readable Vision AI lessons (`c1`–`c8`), 6 curated open-source roadmaps, command palette (`Ctrl+K`), light & dark themes.
- **Low-latency vision pipeline**: Frame-ID long-polling `/api/vision/frame`, JPEG caching, 5 OpenCV modes, and client-side offline sample mode.
- **Shared core backend**: Reuses the exact `pc-client` Python modules (`connection`, `mjpeg_reader`, `vision_modes`, `pvl_*`) so desktop and web paths stay consistent.

### End-to-End Learning Loop (`pc-client/` & `android/`)
- **Android camera streaming**: Camera2 live preview + NanoHTTPD `GET /ping` and `GET /stream` (multipart MJPEG).
- **Dataset management & health check**: Create/open datasets, manage classes, capture single frames or bursts, and inspect missing classes, undecodable images, or severe imbalance.
- **Batch-aware splitting**: Splits train/val/test strictly by *capture batch* (never by random single frame) to prevent near-duplicate leakage across sets.
- **Training & gated export**: MobileNetV3Small transfer learning (CPU by default; GPU shown only when actually detected) → TFLite float16 export with a fixed-sample consistency gate (`max_abs_error` & Top-1 agreement). Export is **refused** if the check fails.
- **Self-describing model bundle (`.pvlmodel.zip`)**: Bundles model, labels, input/output tensor specs, preprocessing rules, training config, and provenance.
- **On-device offline inference**: Live preview + predicted class + confidence + measured FPS & per-stage latency, running fully offline after import.
- **Hardware control & simulator**: Consecutive-confirm, hysteresis, cooldown, `requestId` deduplication, idempotent retries, and built-in software simulation when no ESP32 is attached.
- **Performance telemetry**: Measured per-stage mean/P50/P95, dropped frames, command ack latency, with CSV / summary / JSON export.
- **Legacy desktop clients (compatibility)**: PySide6 workbench (`pc-client/main.py`) and legacy Tkinter client (`pc-client/legacy_main.py`) remain intact.

---

## Getting started

### 1. Run Continuum from source (recommended for developers)

Requires Python 3.12+:

```bash
# Install core runtime + native desktop window support
pip install -r web/packaging/requirements-web-build.txt

# Launch Continuum as a standalone native desktop window (Windows / macOS)
python web/launcher.py

# Optional: launch directly in English, or open in system browser instead
python web/launcher.py --lang en
python web/launcher.py --browser
```

Or run the local HTTP server directly in browser mode:

```bash
python -m web.server --host 127.0.0.1 --port 8088
```

### 2. Optional local model training environment

Training uses an optional dependency set (TensorFlow, ~500 MB), kept separate so preview, vision experiments, and dataset collection stay fast and lightweight:

```bash
pip install -r pc-client/requirements.txt -r pc-client/requirements-train.txt
```

### 3. Connecting your Android phone

1. Connect your Android phone and computer to the same Wi-Fi network.
2. Open the PhoneVision Lab Android app and tap **Start Streaming** first.
3. Enter the phone IP shown in the app (not an example IP; default port `8080`) in **Workbench** or **Devices** and click **Connect Device**.
4. Switch vision modes with buttons or keys `1`–`5`; use `Ctrl+K` / `Cmd+K` for quick navigation.

### 4. Legacy PySide6 / Tkinter clients

```bash
cd pc-client
python main.py --host 192.168.x.x            # PySide6 workbench (zh-CN)
python main.py --host 192.168.x.x --lang en  # PySide6 workbench (English)
python legacy_main.py --host 192.168.x.x     # Legacy Tkinter client
```

---

## Portable desktop packages (Windows x64 & macOS)

### Windows portable package (no Python required)

Build a self-contained Continuum Windows x64 desktop bundle (PyInstaller onedir + native Edge WebView2, ~78.5 MB ZIP, no PySide6 or TensorFlow bundled):

```powershell
.\web\scripts\build_windows.ps1
```

Outputs under `artifacts/web/`:
- `Continuum-0.2.0-alpha.1-win-x64.zip` (+ `.sha256` & `.build-info.json`)

Usage:
1. Extract the ZIP to obtain the `Continuum/` folder and double-click `Continuum.exe`.
2. Continuum opens directly in a standalone native desktop window (high-DPI crisp taskbar icon + dark title bar). Closing the window stops the local engine cleanly.
3. Unsigned pre-release build: Windows SmartScreen may show "unknown publisher"—choose **Run anyway** if you trust the local build.
4. Logs and persistent UI preferences are stored locally under `%LOCALAPPDATA%\PhoneVisionLab`.

Verify archive integrity with `certutil`:

```powershell
certutil -hashfile artifacts\web\Continuum-0.2.0-alpha.1-win-x64.zip SHA256
```

*(The legacy PySide6 Windows portable packager also remains available at `pc-client/scripts/build_windows.ps1`.)*

### macOS portable package (Apple Silicon & Intel)

- **Universal portable `.app` bootstrap bundle** (buildable on Windows, macOS, or Linux):
  ```bash
  python web/scripts/build_macos_portable.py
  ```
  Produces `artifacts/macos/Continuum-0.2.0-alpha.1-macos-universal-portable.tar.gz` and `.zip` with a standard `Continuum.app` (`Info.plist`, 1024px `AppIcon.icns`, POSIX `0755` launcher) and `Start Continuum.command`. First launch provisions an isolated venv with `pywebview` (WKWebView) automatically.
- **Self-contained zero-Python native macOS `.app`** (run on macOS or via the manual GitHub Actions workflow `.github/workflows/continuum-portable.yml`):
  ```bash
  ./web/scripts/build_macos.sh
  ```

---

## Runtime compatibility (checked, not assumed)

| Component | Requirement | Notes |
| --- | --- | --- |
| Continuum Windows Desktop | Windows 10 / 11 x64 + Edge WebView2 | Pre-installed on modern Windows; auto-falls back to browser mode if absent |
| Continuum macOS Desktop | macOS 12+ (Apple Silicon / Intel) | Uses native Cocoa WKWebView |
| TFLite AAR 2.16.1 | `minSdk 19` | Compatible with Android `minSdk 21` (Android 5.0) |
| Android ABIs shipped | `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64` | Covers nearly all existing Android phones |
| On-device acceleration | **CPU only by default** | NNAPI / GPU delegates vary by vendor ROM and are not validated per device |

ONNX Runtime Android was evaluated and **not** adopted: its AAR requires `minSdk 24`, which would drop Android 5.0/6.0 support and conflict with the old-phone reuse goal.

---

## Privacy & security boundaries

- **Fully local**: no telemetry, no analytics, no cloud, no account.
- **Loopback-only desktop API**: the local HTTP server binds to `127.0.0.1` and enforces `Host`, `Origin`, and `Sec-Fetch-Site` validation so external web pages cannot drive local endpoints.
- **Clean local logs**: logs record only version, startup, connection state, and errors—never image content, screenshots, or secrets.
- **Caution**: the Android phone MJPEG HTTP stream has **no authentication**. Anyone on the same LAN can fetch the stream while the phone app is streaming. Use only on a trusted network.

---

## Documentation & repository layout

- User walkthrough: [docs/user-guide.zh-CN.md](docs/user-guide.zh-CN.md)
- Web & desktop platform notes: [docs/web-platform.zh-CN.md](docs/web-platform.zh-CN.md) · [web/README.md](web/README.md)
- Training, weights & model contract: [docs/training.zh-CN.md](docs/training.zh-CN.md) · [MODEL-CONTRACT.md](MODEL-CONTRACT.md)
- Hardware protocol & wiring: [docs/hardware.zh-CN.md](docs/hardware.zh-CN.md)
- System architecture & protocol: [docs/architecture.md](docs/architecture.md) · [docs/protocol.md](docs/protocol.md)
- Troubleshooting: [docs/troubleshooting.md](docs/troubleshooting.md)
- Roadmap: [ROADMAP.md](ROADMAP.md)

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SUPPORT.md](SUPPORT.md).
Security issues: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party notices for the Continuum portable desktop bundle are included in [web/packaging/THIRD_PARTY_NOTICES.md](web/packaging/THIRD_PARTY_NOTICES.md). Legacy Qt / PySide6 components are used under LGPL-3.0 (Community Edition)—see [docs/qt-lgpl-compliance.md](docs/qt-lgpl-compliance.md).

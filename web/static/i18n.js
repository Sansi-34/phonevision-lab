/**
 * Continuum — Zero-Build Bilingual I18N Core (zh-CN / en-US)
 *
 * 职责：
 *   - 统一维护中英双语词典、静态壳层 DOM 刷新与后端动态字段翻译；
 *   - 保证全站所有页面在中英文模式下表达的内容语义一致、术语统一；
 *   - 零构建 Vanilla JS：无 ES module import/export，直接由 <script> 加载。
 */
(function () {
  "use strict";

  var PROJECT_META = {
    brand: "Continuum",
    tagline: "Edge Studio",
    engine: "PhoneVision Lab",
    version: "0.2.0-alpha.1",
    releaseStage: "pre-release",
    license: "MIT License",
    author: "Sansi-34",
    repository: "https://github.com/Sansi-34/phonevision-lab",
    issues: "https://github.com/Sansi-34/phonevision-lab/issues",
    copyrightYear: "2026",
  };

  function normalizeLang(raw) {
    if (!raw) return "zh-CN";
    var s = String(raw).trim().toLowerCase();
    if (s === "en" || s === "en-us" || s === "en-gb" || s.indexOf("en") === 0) {
      return "en-US";
    }
    return "zh-CN";
  }

  function detectUrlLang() {
    try {
      var search = (window.location && window.location.search) || "";
      var hash = (window.location && window.location.hash) || "";
      var qIndex = hash.indexOf("?");
      var hashQuery = qIndex >= 0 ? hash.slice(qIndex + 1) : "";
      var combined = (search ? search.replace(/^\?/, "") : "") +
        (hashQuery ? (search ? "&" : "") + hashQuery : "");
      if (!combined) return "";
      var params = new URLSearchParams(combined);
      var lang = params.get("lang");
      return lang ? normalizeLang(lang) : "";
    } catch (error) {
      return "";
    }
  }

  var currentLang = "zh-CN";

  var DICT = {
    "zh-CN": {
      "skip.main": "跳到主要内容",
      "brand.title": "Continuum 工作台",
      "nav.mainAria": "主导航",
      "nav.workspaceAria": "工作区目录",
      "nav.collapse": "折叠侧边栏 ([)",
      "nav.collapseAria": "折叠侧边栏",
      "nav.toggle": "展开/收起导航 ([)",
      "nav.toggleAria": "展开/收起导航",
      "nav.cmdkPlaceholder": "快速跳转或命令…",
      "nav.cmdkTitle": "打开命令面板 (Ctrl+K)",
      "nav.group.core": "核心工作区",
      "nav.group.pipeline": "模型、数据与硬件",
      "nav.group.learn": "学习与参考",
      "nav.home": "工作台",
      "nav.homeTitle": "工作台 (G W)",
      "nav.devices": "设备管理",
      "nav.devicesTitle": "设备管理 (G D)",
      "nav.lab": "视觉实验室",
      "nav.labTitle": "视觉实验室 (G L)",
      "nav.dataset": "数据集工作区",
      "nav.datasetTitle": "数据集工作区 (G S)",
      "nav.train": "模型训练",
      "nav.trainTitle": "模型训练 (G T)",
      "nav.deploy": "手机部署与推理",
      "nav.deployTitle": "手机部署与推理",
      "nav.hardware": "硬件联动",
      "nav.hardwareTitle": "硬件联动 (G H)",
      "nav.performance": "性能分析",
      "nav.performanceTitle": "性能分析 (G P)",
      "nav.learn": "学习中心",
      "nav.learnTitle": "学习中心",
      "nav.opensource": "开源学习路线",
      "nav.opensourceTitle": "开源学习路线",
      "nav.progress": "学习进度",
      "nav.progressTitle": "学习进度",
      "nav.help": "使用帮助",
      "nav.helpTitle": "使用帮助",
      "nav.about": "关于 Continuum",
      "nav.aboutTitle": "关于 Continuum、版本号与开源地址",
      "dock.manageTitle": "管理边缘设备",
      "dock.disconnected": "未连接终端",
      "dock.clickToConnect": "点击前往设备管理",
      "dock.clickConnectPhone": "点击连接旧手机",
      "dock.lastAddress": "上次: {addr}",
      "dock.streaming": "推流中",
      "dock.reconnecting": "重连中…",
      "dock.error": "连接异常",
      "sidebar.localRun": "本地 · 127.0.0.1",
      "sidebar.overview": "概览 ↗",
      "sidebar.overviewTitle": "了解项目概览",
      "sidebar.aboutShort": "关于",
      "topbar.breadcrumbAria": "当前位置",
      "topbar.devicePillTitle": "查看并管理设备连接",
      "topbar.deviceDisconnected": "未连接设备",
      "topbar.trainPillTitle": "查看后台训练进度",
      "topbar.trainRunning": "训练中",
      "topbar.trainExporting": "导出模型中…",
      "topbar.themeTitle": "切换浅色 / 深色主题 (Shift+D)",
      "topbar.themeAria": "切换浅色或深色主题",
      "topbar.langTitle": "切换界面语言（中文 / English）",
      "topbar.langAria": "切换界面语言",
      "topbar.cmdkTitle": "命令面板 (Ctrl+K)",
      "topbar.cmdkAria": "打开命令面板",
      "cmdk.aria": "全局命令面板",
      "cmdk.placeholder": "搜索页面、设备操作或工作台命令…",
      "cmdk.footerNav": "↑↓ 选择 · Enter 执行",
      "cmdk.footerLocal": "Continuum · 本地运行",
      "cmdk.empty": "未找到匹配的页面或命令",
      "cmdk.groupNav": "工作区导航",
      "cmdk.groupActions": "快捷动作",
      "cmdk.groupDevice": "设备控制",
      "noscript.title": "需要启用 JavaScript",
      "noscript.body": "连接设备、采集数据与运行实验都需要启用 JavaScript。",
      "route.home.title": "工作台",
      "route.home.context": "",
      "route.devices.title": "设备管理",
      "route.devices.context": "边缘终端与运行环境",
      "route.lab.title": "视觉实验室",
      "route.lab.context": "实时帧流与 OpenCV 处理管线",
      "route.dataset.title": "数据集工作区",
      "route.dataset.context": "资源管理 · 采集 · 体检 · 按批次划分",
      "route.train.title": "模型训练",
      "route.train.context": "MobileNetV3Small · 本地计算主机后台训练",
      "route.deploy.title": "手机部署与推理",
      "route.deploy.context": "TFLite 生命周期 · 离线端侧部署",
      "route.hardware.title": "硬件联动",
      "route.hardware.context": "软硬件协同 · ESP32 四态回执",
      "route.performance.title": "性能分析",
      "route.performance.context": "实测传输采样 · 三域性能边界",
      "route.learn.title": "学习中心",
      "route.learn.context": "8 课边缘视觉 AI 全流程",
      "route.lesson.title": "课程详情",
      "route.lesson.context": "理论与实践对照",
      "route.opensource.title": "开源学习路线",
      "route.opensource.context": "上游项目源码研读",
      "route.progress.title": "学习进度",
      "route.progress.context": "本机浏览器存储",
      "route.help.title": "使用帮助",
      "route.help.context": "上手步骤与排查指南",
      "route.about.title": "关于 Continuum",
      "route.about.context": "项目简介 · 版本信息 · 能力边界 · GitHub",
      "route.notfound.title": "页面不存在",
      "route.notfound.context": "404",
      "wf.devices": "设备连接",
      "wf.lab": "视觉实验",
      "wf.dataset": "数据集采集",
      "wf.train": "模型训练",
      "wf.deploy": "端侧部署",
      "wf.hardware": "硬件联动",
      "wf.performance": "性能分析",
      "wf.lessonPrefix": "第 {n} 课",
      "wf.principleRef": "原理参考",
      "wf.principleTitle": "阅读本阶段对应的原理课程",
      "wf.navAria": "实验工作流导航",
      "metric.unavailableTitle": "该项尚未采集到真实数据",
      "metric.unavailable": "未采集",
      "copy.empty": "没有可复制的内容",
      "copy.done": "已复制到剪贴板",
      "copy.failed": "无法自动复制，请手动选择",
      "theme.toDark": "已切换至深色主题",
      "theme.toLight": "已切换至浅色主题",
      "lang.toZh": "已切换为简体中文界面",
      "lang.toEn": "Switched interface language to English",
      "err.network": "无法连接本地服务：请确认 web 服务正在运行",
      "err.badContentType": "服务返回了非预期内容（{type}）",
      "err.unknownType": "未知类型",
      "err.parseFailed": "服务响应解析失败",
      "err.requestFailed": "请求失败",
      "err.unknown": "未知错误",
      "err.hint.not_connected": "请先在设备管理或视觉实验室中连接手机。",
      "err.hint.no_frame": "请确认手机 App 已点击“开始推流”，并与电脑处于同一局域网。",
      "err.hint.no_dataset": "请先在数据集工作区创建或打开数据集。",
      "err.hint.no_split": "请先在数据集工作区执行数据体检并按批次划分。",
      "err.hint.train_env_unavailable": "请按提示安装可选训练依赖（requirements-train.txt）。",
      "err.hint.busy": "请等待当前后台任务结束，或先取消。",
      "err.hint.device_error": "请核对设备局域网 IP、端口及网络连通性。",
      "err.hint.network_error": "请确认本机 Web 服务正在运行（127.0.0.1）。",
      "page.notFoundHeading": "页面不存在",
      "page.notFoundDesc": "当前地址没有对应的工作区视图。",
      "page.backHome": "返回工作台",
      "page.loadFailed": "工作区加载失败",
      "page.reload": "重新加载",
    },
    "en-US": {
      "skip.main": "Skip to main content",
      "brand.title": "Continuum Workbench",
      "nav.mainAria": "Main navigation",
      "nav.workspaceAria": "Workspace directory",
      "nav.collapse": "Collapse sidebar ([)",
      "nav.collapseAria": "Collapse sidebar",
      "nav.toggle": "Toggle navigation ([)",
      "nav.toggleAria": "Toggle navigation",
      "nav.cmdkPlaceholder": "Search or jump…",
      "nav.cmdkTitle": "Open Command Palette (Ctrl+K)",
      "nav.group.core": "Core Workspace",
      "nav.group.pipeline": "Models, Data & Hardware",
      "nav.group.learn": "Learning & Reference",
      "nav.home": "Workbench",
      "nav.homeTitle": "Workbench (G W)",
      "nav.devices": "Devices",
      "nav.devicesTitle": "Devices (G D)",
      "nav.lab": "Vision Lab",
      "nav.labTitle": "Vision Lab (G L)",
      "nav.dataset": "Dataset Workspace",
      "nav.datasetTitle": "Dataset Workspace (G S)",
      "nav.train": "Model Training",
      "nav.trainTitle": "Model Training (G T)",
      "nav.deploy": "Phone Deployment",
      "nav.deployTitle": "On-Device Deployment & Inference",
      "nav.hardware": "Hardware Control",
      "nav.hardwareTitle": "Hardware Control (G H)",
      "nav.performance": "Performance",
      "nav.performanceTitle": "Performance Analysis (G P)",
      "nav.learn": "Learning Center",
      "nav.learnTitle": "Learning Center",
      "nav.opensource": "Open-Source Roadmap",
      "nav.opensourceTitle": "Open-Source Roadmap",
      "nav.progress": "Progress",
      "nav.progressTitle": "Learning Progress",
      "nav.help": "Help & Guide",
      "nav.helpTitle": "Help & Troubleshooting",
      "nav.about": "About Continuum",
      "nav.aboutTitle": "About Continuum, version info, and GitHub repository",
      "dock.manageTitle": "Manage edge devices",
      "dock.disconnected": "No device connected",
      "dock.clickToConnect": "Open Devices to connect",
      "dock.clickConnectPhone": "Click to connect phone",
      "dock.lastAddress": "Last: {addr}",
      "dock.streaming": "Streaming",
      "dock.reconnecting": "Reconnecting…",
      "dock.error": "Connection error",
      "sidebar.localRun": "Local · 127.0.0.1",
      "sidebar.overview": "Overview ↗",
      "sidebar.overviewTitle": "View project overview page",
      "sidebar.aboutShort": "About",
      "topbar.breadcrumbAria": "Breadcrumb",
      "topbar.devicePillTitle": "Inspect and manage device connection",
      "topbar.deviceDisconnected": "Disconnected",
      "topbar.trainPillTitle": "View background training progress",
      "topbar.trainRunning": "Training",
      "topbar.trainExporting": "Exporting model…",
      "topbar.themeTitle": "Toggle Light / Dark Theme (Shift+D)",
      "topbar.themeAria": "Toggle light or dark theme",
      "topbar.langTitle": "Switch Interface Language (中文 / English)",
      "topbar.langAria": "Switch interface language",
      "topbar.cmdkTitle": "Command Palette (Ctrl+K)",
      "topbar.cmdkAria": "Open Command Palette",
      "cmdk.aria": "Global Command Palette",
      "cmdk.placeholder": "Search pages, device actions, or commands…",
      "cmdk.footerNav": "↑↓ Select · Enter Run",
      "cmdk.footerLocal": "Continuum · Local Loopback",
      "cmdk.empty": "No matching pages or commands found",
      "cmdk.groupNav": "Workspace Navigation",
      "cmdk.groupActions": "Quick Actions",
      "cmdk.groupDevice": "Device Controls",
      "noscript.title": "JavaScript Required",
      "noscript.body": "JavaScript is required to connect devices, capture datasets, and run experiments.",
      "route.home.title": "Workbench",
      "route.home.context": "",
      "route.devices.title": "Devices",
      "route.devices.context": "Edge Terminals & Local Runtime",
      "route.lab.title": "Vision Lab",
      "route.lab.context": "Live Frame Stream & OpenCV Pipeline",
      "route.dataset.title": "Dataset Workspace",
      "route.dataset.context": "Classes · Capture · Integrity Check · Batch Split",
      "route.train.title": "Model Training",
      "route.train.context": "MobileNetV3Small · Local Host Background Training",
      "route.deploy.title": "On-Device Deployment",
      "route.deploy.context": "TFLite Lifecycle · Offline Mobile Inference",
      "route.hardware.title": "Hardware Control",
      "route.hardware.context": "Hardware Co-Design · ESP32 4-State Receipts",
      "route.performance.title": "Performance Analysis",
      "route.performance.context": "Measured Transport Telemetry · 3-Domain Boundaries",
      "route.learn.title": "Learning Center",
      "route.learn.context": "8-Lesson Edge Vision AI Curriculum",
      "route.lesson.title": "Lesson Detail",
      "route.lesson.context": "Theory & Hands-On Companion",
      "route.opensource.title": "Open-Source Roadmap",
      "route.opensource.context": "Upstream Source Code Study",
      "route.progress.title": "Learning Progress",
      "route.progress.context": "Stored Locally in Browser",
      "route.help.title": "Help & Troubleshooting",
      "route.help.context": "Quick Start & Diagnostics",
      "route.about.title": "About Continuum",
      "route.about.context": "Project Overview · Version · Capabilities · GitHub",
      "route.notfound.title": "Page Not Found",
      "route.notfound.context": "404",
      "wf.devices": "Connect",
      "wf.lab": "Vision Lab",
      "wf.dataset": "Dataset",
      "wf.train": "Training",
      "wf.deploy": "Deploy",
      "wf.hardware": "Hardware",
      "wf.performance": "Performance",
      "wf.lessonPrefix": "Lesson {n}",
      "wf.principleRef": "Theory",
      "wf.principleTitle": "Read the companion lesson for this stage",
      "wf.navAria": "Experiment workflow navigation",
      "metric.unavailableTitle": "No measured data collected for this metric yet",
      "metric.unavailable": "Not collected",
      "copy.empty": "Nothing to copy",
      "copy.done": "Copied to clipboard",
      "copy.failed": "Automatic copy failed; please copy manually",
      "theme.toDark": "Switched to Dark theme",
      "theme.toLight": "Switched to Light theme",
      "lang.toZh": "已切换为简体中文界面",
      "lang.toEn": "Switched interface language to English",
      "err.network": "Cannot reach local server: verify the local web server is running",
      "err.badContentType": "Server returned unexpected content ({type})",
      "err.unknownType": "unknown type",
      "err.parseFailed": "Failed to parse server response",
      "err.requestFailed": "Request failed",
      "err.unknown": "Unknown error",
      "err.hint.not_connected": "Connect your Android phone first in Devices or Vision Lab.",
      "err.hint.no_frame": "Make sure the Android app has started streaming on the same LAN.",
      "err.hint.no_dataset": "Create or open a dataset in Dataset Workspace first.",
      "err.hint.no_split": "Run dataset checks and generate a batch-grouped split first.",
      "err.hint.train_env_unavailable": "Install optional training dependencies (requirements-train.txt) as instructed.",
      "err.hint.busy": "Wait for the active background task to finish, or cancel it first.",
      "err.hint.device_error": "Check the device LAN IP, port, and network reachability.",
      "err.hint.network_error": "Verify that the local web service is running on 127.0.0.1.",
      "page.notFoundHeading": "Page Not Found",
      "page.notFoundDesc": "No workspace view matches this address.",
      "page.backHome": "Back to Workbench",
      "page.loadFailed": "Failed to Load Workspace",
      "page.reload": "Reload",
    },
  };

  var VISION_MODE_EN = {
    original: "Original",
    gray: "Grayscale",
    canny: "Canny Edges",
    hsv: "HSV Color",
    contour: "Contours",
  };

  var VISION_PARAM_EN = {
    canny_low: "Canny Low Threshold",
    canny_high: "Canny High Threshold",
    h_min: "Hue Min (H)",
    h_max: "Hue Max (H)",
    s_min: "Saturation Min (S)",
    s_max: "Saturation Max (S)",
    v_min: "Value Min (V)",
    v_max: "Value Max (V)",
    contour_min_area: "Min Contour Area",
  };

  var VISION_HINT_EN = {
    original: "Original: Raw BGR frame directly from the phone camera without any processing. This is the input for every downstream stage.",
    gray: "Grayscale: Combines BGR channels by luminance weights into a single channel. Most classic CV algorithms start here to cut compute to one-third.",
    canny: "Canny Edges: Applies Gaussian blur to suppress noise, then detects strong intensity gradients. Low threshold decides weak edges; high threshold keeps strong edges. Closer values yield cleaner but more fragmented contours.",
    hsv: "HSV Color: H is Hue (0–179 across the spectrum), S is Saturation, and V is Value (brightness). White pixels match your selected color range; black pixels are filtered out.",
    contour: "Contours: Builds an HSV mask first, then extracts connected region boundaries—green shows contours, blue shows bounding boxes, and red marks centroids. Raise 'Min Contour Area' to reject tiny noise.",
  };

  var DEVICE_STATE_EN = {
    disconnected: "Disconnected",
    Connecting: "Connecting",
    Streaming: "Streaming",
    Reconnecting: "Reconnecting",
    Stopped: "Stopped",
    Error: "Error",
  };

  var BACKEND_PHRASES_EN = [
    ["未连接", "Disconnected"],
    ["连接中", "Connecting"],
    ["推流中", "Streaming"],
    ["重连中", "Reconnecting"],
    ["已停止", "Stopped"],
    ["连接异常", "Connection Error"],
    ["空闲", "Idle"],
    ["运行中", "Running"],
    ["正在取消", "Cancelling"],
    ["已完成", "Completed"],
    ["失败", "Failed"],
    ["已取消", "Cancelled"],
    ["尚未连接过设备，请先输入手机 IP", "No device connected yet. Please enter your phone IP first."],
    ["当前没有可用的实时帧", "No live camera frame is available yet."],
    ["手机未连接", "Phone is not connected."],
    ["不支持", "Unsupported"],
    ["未采集", "Not collected"],
  ];

  function getLang() {
    return currentLang;
  }

  function isEn() {
    return currentLang === "en-US";
  }

  function t(key, vars) {
    var table = DICT[currentLang] || DICT["zh-CN"];
    var fallback = DICT["zh-CN"];
    var raw = (table && table[key] !== undefined) ? table[key]
      : (fallback && fallback[key] !== undefined ? fallback[key] : key);
    if (!vars) return raw;
    return String(raw).replace(/\{(\w+)\}/g, function (_, name) {
      return vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : "";
    });
  }

  function bi(zh, en) {
    return isEn() ? (en !== undefined ? en : zh) : zh;
  }

  function trVisionMode(modeId, zhLabel) {
    if (!isEn()) return zhLabel || modeId;
    return VISION_MODE_EN[modeId] || zhLabel || modeId;
  }

  function trVisionParam(key, zhLabel) {
    if (!isEn()) return zhLabel || key;
    return VISION_PARAM_EN[key] || zhLabel || key;
  }

  function trVisionHint(modeId, zhHint) {
    if (!isEn()) return zhHint || "";
    return VISION_HINT_EN[modeId] || zhHint || "";
  }

  function trDeviceState(state, zhLabel) {
    if (!isEn()) return zhLabel || state || "未连接";
    return DEVICE_STATE_EN[state] || translateBackend(zhLabel) || state || "Disconnected";
  }

  function translateBackend(text) {
    if (!isEn() || !text) return text || "";
    var s = String(text);
    for (var i = 0; i < BACKEND_PHRASES_EN.length; i++) {
      if (s === BACKEND_PHRASES_EN[i][0]) return BACKEND_PHRASES_EN[i][1];
    }
    return s;
  }

  function applyStaticDom() {
    if (typeof document === "undefined") return;
    if (document.documentElement) {
      document.documentElement.setAttribute("lang", currentLang);
    }
    document.querySelectorAll("[data-i18n]").forEach(function (node) {
      var key = node.getAttribute("data-i18n");
      if (key) node.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-title]").forEach(function (node) {
      var key = node.getAttribute("data-i18n-title");
      if (key) node.setAttribute("title", t(key));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (node) {
      var key = node.getAttribute("data-i18n-placeholder");
      if (key) node.setAttribute("placeholder", t(key));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(function (node) {
      var key = node.getAttribute("data-i18n-aria");
      if (key) node.setAttribute("aria-label", t(key));
    });
    var langZh = document.getElementById("lang-opt-zh");
    var langEn = document.getElementById("lang-opt-en");
    if (langZh && langEn) {
      langZh.classList.toggle("is-active", !isEn());
      langEn.classList.toggle("is-active", isEn());
    }
    var langBtn = document.getElementById("lang-toggle-btn");
    if (langBtn) {
      langBtn.setAttribute("aria-pressed", String(isEn()));
    }
  }

  function setLangInternal(next) {
    currentLang = normalizeLang(next);
    return currentLang;
  }

  window.PVL_I18N = {
    PROJECT_META: PROJECT_META,
    normalizeLang: normalizeLang,
    detectUrlLang: detectUrlLang,
    getLang: getLang,
    isEn: isEn,
    setLangInternal: setLangInternal,
    t: t,
    bi: bi,
    trVisionMode: trVisionMode,
    trVisionParam: trVisionParam,
    trVisionHint: trVisionHint,
    trDeviceState: trDeviceState,
    translateBackend: translateBackend,
    applyStaticDom: applyStaticDom,
  };
})();

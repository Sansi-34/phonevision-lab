/**
 * Continuum — Frontend Workbench Core (Phase 3.1 Refined + Full Bilingual I18N)
 * API Client · Race-Safe Hash Router · Theme & Language System · Brand Hardware Blueprints ·
 * Command Palette (Ctrl+K) · Safe Keyboard Shortcuts · Context Menu · Shared Logs
 *
 * Zero-build Vanilla JS: no ES module import/export, direct <script> load.
 * All operational state comes strictly from real local backend endpoints (/api/*).
 */
(function () {
  "use strict";

  // ===================================================================
  // I18N Bridge (Safe fallback when i18n.js is absent in stub runs)
  // ===================================================================

  const I18N = window.PVL_I18N || {
    PROJECT_META: {
      brand: "Continuum",
      tagline: "Edge Studio",
      engine: "PhoneVision Lab",
      version: "0.1.0-alpha.1",
      releaseStage: "pre-release",
      license: "MIT License",
      author: "Sansi-34",
      repository: "https://github.com/Sansi-34/phonevision-lab",
      issues: "https://github.com/Sansi-34/phonevision-lab/issues",
      copyrightYear: "2026",
    },
    normalizeLang: function (raw) { return String(raw || "").toLowerCase().indexOf("en") === 0 ? "en-US" : "zh-CN"; },
    detectUrlLang: function () { return ""; },
    getLang: function () { return "zh-CN"; },
    isEn: function () { return false; },
    setLangInternal: function (next) { return next || "zh-CN"; },
    t: function (key) { return key; },
    bi: function (zh) { return zh; },
    trVisionMode: function (_id, zh) { return zh; },
    trVisionParam: function (_k, zh) { return zh; },
    trVisionHint: function (_id, zh) { return zh; },
    trDeviceState: function (_s, zh) { return zh; },
    translateBackend: function (text) { return text || ""; },
    applyStaticDom: function () {},
  };

  function t(key, vars) { return I18N.t(key, vars); }
  function bi(zh, en) { return I18N.bi(zh, en); }
  function isEn() { return I18N.isEn(); }
  function getLang() { return I18N.getLang(); }

  // ===================================================================
  // API Client
  // ===================================================================

  async function api(path, options) {
    const opts = options || {};
    const init = {
      method: opts.method || "GET",
      headers: { "Accept": "application/json" },
    };
    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    let response;
    try {
      response = await fetch(path, init);
    } catch (networkError) {
      const error = new Error(t("err.network"));
      error.code = "network_error";
      error.cause = networkError;
      throw error;
    }
    const contentType = response.headers.get("Content-Type") || "";
    if (!contentType.includes("application/json")) {
      const error = new Error(t("err.badContentType", { type: contentType || t("err.unknownType") }));
      error.code = "bad_response";
      throw error;
    }
    let payload;
    try {
      payload = await response.json();
    } catch (parseError) {
      const error = new Error(t("err.parseFailed"));
      error.code = "bad_response";
      throw error;
    }
    if (!payload || payload.ok !== true) {
      const info = (payload && payload.error) || {};
      const error = new Error(I18N.translateBackend(info.message) || t("err.requestFailed"));
      error.code = info.code || "unknown";
      throw error;
    }
    return payload.data;
  }

  // ===================================================================
  // Local Persistence
  // ===================================================================

  const STORAGE_KEY = "phonevision-lab-web/v1";

  function defaultLabLayout() {
    return {
      leftCollapsed: false,
      rightCollapsed: false,
      bottomCollapsed: true,
      leftWidth: 224,
      rightWidth: 268,
      bottomHeight: 136,
    };
  }

  function defaultStore() {
    return {
      completedLessons: [],
      lastVisited: [],
      language: "zh-CN",
      theme: "",
      sidebarCollapsed: false,
      lastPhoneAddress: "",
      lastControllerAddress: "",
      recentPhones: [],
      pipelineMarks: {},
      labLayout: defaultLabLayout(),
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultStore();
      const parsed = JSON.parse(raw);
      const merged = Object.assign(defaultStore(), parsed);
      merged.labLayout = Object.assign(defaultLabLayout(), parsed.labLayout || {});
      merged.language = I18N.normalizeLang(merged.language);
      return merged;
    } catch (error) {
      return defaultStore();
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (error) {
      // 隐私模式下静默降级
    }
  }

  const store = loadStore();
  // 如果 URL 显式携带 ?lang=en 或 ?lang=zh，优先采用并持久化
  const initialUrlLang = I18N.detectUrlLang();
  if (initialUrlLang) {
    store.language = initialUrlLang;
    saveStore();
  }
  I18N.setLangInternal(store.language);

  // ===================================================================
  // Unified Lucide-Style Linear Icons & Brand Hardware Blueprints
  // ===================================================================

  const ICON_PATHS = {
    smartphone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
    plug: '<path d="M12 22v-5"/><path d="M9 8V2m6 6V2"/><path d="M6 8h12v5a6 6 0 0 1-12 0V8Z"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    layout: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.3-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.3 6.3L3 16"/><path d="M3 21v-5h5"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    panelLeft: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    panelRight: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
    panelBottom: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>',
    rotateCcw: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    arrowRight: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    book: '<path d="M12 6v14M3 5h5a4 4 0 0 1 4 2 4 4 0 0 1 4-2h5v14h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3Z"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
    server: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="7" rx="1.5"/><line x1="7" y1="6.5" x2="7.01" y2="6.5"/><line x1="7" y1="17.5" x2="7.01" y2="17.5"/>',
    download: '<path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    sliders: '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="var(--bg-workspace)"/><circle cx="15" cy="12" r="2" fill="var(--bg-workspace)"/><circle cx="10" cy="18" r="2" fill="var(--bg-workspace)"/>',
    alertTriangle: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><polyline points="9 12 11 14 15 10"/>',
    externalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    arrowLeft: '<path d="M19 12H5m6 6-6-6 6-6"/>',
    lightbulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.74V16h8v-1.26A7 7 0 0 0 12 2Z"/>',
    stopSquare: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    packageBox: '<path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z"/><path d="M12 22V12"/><path d="m3 7 9 5 9-5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>',
    github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  };

  function icon(name, size) {
    const px = size || 15;
    const body = ICON_PATHS[name] || ICON_PATHS.info;
    return '<svg width="' + px + '" height="' + px +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }

  function blueprint(kind, tone) {
    const dotColor = tone === "online" ? "var(--status-green-dot)"
      : (tone === "warn" ? "var(--status-amber-dot)"
      : (tone === "error" ? "var(--status-red-dot)" : "var(--text-tertiary)"));

    if (kind === "phone") {
      return '<svg width="50" height="68" viewBox="0 0 50 68" fill="none" aria-hidden="true">' +
        '<rect x="7" y="3" width="36" height="62" rx="7" stroke="currentColor" stroke-width="1.4"/>' +
        '<rect x="11" y="9" width="28" height="46" rx="2.5" stroke="currentColor" stroke-opacity="0.32" stroke-width="1"/>' +
        '<line x1="20" y1="6" x2="30" y2="6" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.3" stroke-linecap="round"/>' +
        '<rect x="16" y="16" width="18" height="14" rx="1.5" stroke="currentColor" stroke-opacity="0.5" stroke-width="1" stroke-dasharray="2 2"/>' +
        '<circle cx="25" cy="23" r="3.5" stroke="currentColor" stroke-width="1.2"/>' +
        '<line x1="16" y1="38" x2="34" y2="38" stroke="currentColor" stroke-opacity="0.3" stroke-width="1"/>' +
        '<line x1="16" y1="43" x2="28" y2="43" stroke="currentColor" stroke-opacity="0.22" stroke-width="1"/>' +
        '<circle cx="25" cy="60" r="2.2" fill="' + dotColor + '"/>' +
      "</svg>";
    }
    if (kind === "esp32") {
      return '<svg width="56" height="64" viewBox="0 0 56 64" fill="none" aria-hidden="true">' +
        '<rect x="12" y="10" width="32" height="44" rx="4" stroke="currentColor" stroke-width="1.4"/>' +
        '<rect x="18" y="16" width="20" height="16" rx="2" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.1"/>' +
        '<path d="M8 18h4M8 26h4M8 34h4M8 42h4M44 18h4M44 26h4M44 34h4M44 42h4" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.2" stroke-linecap="round"/>' +
        '<circle cx="28" cy="43" r="3.2" stroke="' + dotColor + '" stroke-width="1.4"/>' +
        '<circle cx="28" cy="43" r="1.4" fill="' + dotColor + '"/>' +
      "</svg>";
    }
    if (kind === "simulated") {
      return '<svg width="56" height="64" viewBox="0 0 56 64" fill="none" aria-hidden="true">' +
        '<rect x="11" y="10" width="34" height="44" rx="4" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 3"/>' +
        '<path d="M21 26l-4 6 4 6M35 26l4 6-4 6M30 24l-4 16" stroke="currentColor" stroke-opacity="0.7" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="28" cy="47" r="2" fill="' + dotColor + '"/>' +
      "</svg>";
    }
    if (kind === "led") {
      return '<svg width="48" height="58" viewBox="0 0 48 58" fill="none" aria-hidden="true">' +
        '<path d="M14 34V22a10 10 0 0 1 20 0v12" stroke="currentColor" stroke-width="1.4"/>' +
        '<line x1="11" y1="34" x2="37" y2="34" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' +
        '<line x1="19" y1="34" x2="19" y2="48" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.3" stroke-linecap="round"/>' +
        '<line x1="29" y1="34" x2="29" y2="51" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.3" stroke-linecap="round"/>' +
        '<circle cx="24" cy="23" r="4" stroke="' + dotColor + '" stroke-width="1.3"/>' +
        '<circle cx="24" cy="23" r="1.8" fill="' + dotColor + '"/>' +
      "</svg>";
    }
    return '<svg width="56" height="64" viewBox="0 0 56 64" fill="none" aria-hidden="true">' +
      '<rect x="8" y="12" width="40" height="28" rx="3.5" stroke="currentColor" stroke-width="1.4"/>' +
      '<line x1="14" y1="21" x2="30" y2="21" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.2" stroke-linecap="round"/>' +
      '<line x1="14" y1="27" x2="24" y2="27" stroke="currentColor" stroke-opacity="0.3" stroke-width="1.2" stroke-linecap="round"/>' +
      '<circle cx="40" cy="21" r="2.2" fill="' + dotColor + '"/>' +
      '<path d="M22 40v8M34 40v8M16 48h24" stroke="currentColor" stroke-opacity="0.6" stroke-width="1.3" stroke-linecap="round"/>' +
    "</svg>";
  }

  // ===================================================================
  // Utilities
  // ===================================================================

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function metricValue(value, unit, unavailableText) {
    if (value === null || value === undefined || value === "") {
      return '<span class="metric-unavailable" title="' + escapeHtml(t("metric.unavailableTitle")) + '">— ' +
        escapeHtml(unavailableText || t("metric.unavailable")) + "</span>";
    }
    const text = typeof value === "number" ? value.toFixed(value % 1 === 0 ? 0 : 2) : value;
    return '<span class="metric-value">' + escapeHtml(text) +
      (unit ? '<span class="metric-unit">' + escapeHtml(unit) + "</span>" : "") + "</span>";
  }

  function formatTime(seconds) {
    if (seconds === null || seconds === undefined) return "—";
    const total = Math.max(0, Math.round(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ":" + String(s).padStart(2, "0");
  }

  function el(html) {
    const template = document.createElement("template");
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
  }

  function copyText(text, okMessage) {
    if (!text) {
      toast(t("copy.empty"), "warning");
      return;
    }
    const done = function () { toast(okMessage || t("copy.done"), "success"); };
    const failed = function () { toast(t("copy.failed"), "warning"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, failed);
      return;
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      done();
    } catch (error) {
      failed();
    }
  }

  function toast(message, kind) {
    const host = document.getElementById("toast-host");
    if (!host) return;
    const node = el('<div class="toast toast--' + (kind || "info") + '" role="status">' +
      escapeHtml(message) + "</div>");
    host.appendChild(node);
    setTimeout(function () {
      node.classList.add("is-leaving");
      setTimeout(function () { node.remove(); }, 180);
    }, 3000);
  }

  function describeError(error) {
    const code = error && error.code ? error.code : "unknown";
    const hintKey = "err.hint." + code;
    const hint = t(hintKey);
    return {
      code: code,
      message: I18N.translateBackend((error && error.message) || "") || t("err.unknown"),
      hint: hint !== hintKey ? hint : "",
    };
  }

  // ===================================================================
  // Localized Data Accessors (Never mutating original PVL_COURSES)
  // ===================================================================

  function getLocalizedCourse(id) {
    const base = (window.PVL_COURSES && window.PVL_COURSES[id]) || null;
    if (!base) return null;
    if (!isEn()) return base;
    const en = window.PVL_COURSES_EN && window.PVL_COURSES_EN[id];
    if (!en) return base;
    return Object.assign({}, base, en, {
      demo: Object.assign({}, base.demo || {}, en.demo || {}),
    });
  }

  function getLocalizedCourses() {
    const base = window.PVL_COURSES || {};
    if (!isEn() || !window.PVL_COURSES_EN) return base;
    const out = {};
    Object.keys(base).forEach(function (id) {
      out[id] = getLocalizedCourse(id);
    });
    return out;
  }

  function getLocalizedOpenSource() {
    if (isEn() && Array.isArray(window.PVL_OPEN_SOURCE_EN) && window.PVL_OPEN_SOURCE_EN.length) {
      return window.PVL_OPEN_SOURCE_EN;
    }
    return window.PVL_OPEN_SOURCE || [];
  }

  function getLocalizedSourceGuides() {
    if (isEn() && window.PVL_SOURCE_GUIDES_EN) {
      return window.PVL_SOURCE_GUIDES_EN;
    }
    return (typeof PVL_SOURCE_GUIDES !== "undefined" ? PVL_SOURCE_GUIDES : (window.PVL_SOURCE_GUIDES || {}));
  }

  // ===================================================================
  // Shared Real Session Log Ring Buffer
  // ===================================================================

  const sessionLogs = [];
  const MAX_LOGS = 150;

  function appendLog(level, source, message) {
    const now = new Date();
    const stamp = String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");
    const entry = {
      time: stamp,
      level: level || "info",
      source: source || "system",
      message: String(message || ""),
    };
    sessionLogs.push(entry);
    if (sessionLogs.length > MAX_LOGS) sessionLogs.shift();
    document.dispatchEvent(new CustomEvent("pvl:log", { detail: entry }));
    return entry;
  }

  function clearLogs() {
    sessionLogs.length = 0;
    document.dispatchEvent(new CustomEvent("pvl:log-clear"));
  }

  function rememberPhoneAddress(address) {
    if (!address) return;
    store.lastPhoneAddress = address;
    const list = Array.isArray(store.recentPhones) ? store.recentPhones : [];
    store.recentPhones = [address].concat(
      list.filter(function (item) { return item !== address; })
    ).slice(0, 6);
    saveStore();
  }

  // ===================================================================
  // Theme & Language Management
  // ===================================================================

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme, persist) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    const sun = document.getElementById("theme-icon-sun");
    const moon = document.getElementById("theme-icon-moon");
    if (sun && moon) {
      sun.hidden = next === "dark";
      moon.hidden = next !== "dark";
    }
    if (persist) {
      store.theme = next;
      saveStore();
    }
    document.dispatchEvent(new CustomEvent("pvl:theme-change", { detail: next }));
  }

  function toggleTheme() {
    const next = getTheme() === "dark" ? "light" : "dark";
    applyTheme(next, true);
    toast(next === "dark" ? t("theme.toDark") : t("theme.toLight"), "info");
  }

  function setLang(next, options) {
    const opts = options || {};
    const normalized = I18N.setLangInternal(next);
    store.language = normalized;
    saveStore();
    I18N.applyStaticDom();
    renderGlobalDeviceIndicators();
    renderTrainPill();
    if (currentPage) {
      applyTopbar(currentPage);
      document.title = "Continuum · " + routeMeta(currentPage).title;
    }
    if (cmdkOpen) {
      const input = document.getElementById("cmdk-input");
      renderCmdkList(input ? input.value : "");
    }
    document.dispatchEvent(new CustomEvent("pvl:lang-change", { detail: normalized }));
    if (!opts.silent) {
      toast(normalized === "en-US" ? t("lang.toEn") : t("lang.toZh"), "info");
    }
    if (!opts.skipRender && currentPage) {
      render();
    }
  }

  function toggleLang() {
    setLang(isEn() ? "zh-CN" : "en-US");
  }

  // ===================================================================
  // Context Menu
  // ===================================================================

  function closeContextMenu() {
    const host = document.getElementById("ctx-menu-host");
    if (host) host.innerHTML = "";
  }

  function showContextMenu(x, y, items) {
    const host = document.getElementById("ctx-menu-host");
    if (!host || !items || !items.length) return;
    closeContextMenu();
    const menu = document.createElement("div");
    menu.className = "rp-ctx-menu";
    menu.setAttribute("role", "menu");

    items.forEach(function (item) {
      if (item.sep) {
        const sep = document.createElement("div");
        sep.className = "rp-ctx-menu__sep";
        menu.appendChild(sep);
        return;
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rp-ctx-menu__item" + (item.danger ? " is-danger" : "");
      btn.setAttribute("role", "menuitem");
      if (item.disabled) btn.disabled = true;
      btn.innerHTML = "<span>" + escapeHtml(item.label) + "</span>" +
        (item.shortcut ? '<kbd class="kbd">' + escapeHtml(item.shortcut) + "</kbd>" : "");
      btn.addEventListener("click", function () {
        closeContextMenu();
        if (typeof item.action === "function") item.action();
      });
      menu.appendChild(btn);
    });

    host.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - rect.width - 8);
    const maxY = Math.max(8, window.innerHeight - rect.height - 8);
    menu.style.left = Math.min(x, maxX) + "px";
    menu.style.top = Math.min(y, maxY) + "px";
  }

  // ===================================================================
  // Race-Safe Hash Router
  // ===================================================================

  const routes = [
    { path: "/", page: "home", layout: "workbench" },
    { path: "/devices", page: "devices", layout: "ide" },
    { path: "/lab", page: "lab", layout: "ide" },
    { path: "/dataset", page: "dataset", layout: "ide" },
    { path: "/train", page: "train", layout: "ide" },
    { path: "/deploy", page: "deploy", layout: "workbench" },
    { path: "/hardware", page: "hardware", layout: "ide" },
    { path: "/performance", page: "performance", layout: "ide" },
    { path: "/learn", page: "learn", layout: "document" },
    { path: "/learn/:id", page: "lesson", layout: "document" },
    { path: "/opensource", page: "opensource", layout: "document" },
    { path: "/progress", page: "progress", layout: "document" },
    { path: "/help", page: "help", layout: "document" },
    { path: "/about", page: "about", layout: "document" },
  ];

  const WORKFLOW_STAGES = [
    { id: "devices", key: "wf.devices", href: "#/devices", lesson: "c2", lessonNum: 2 },
    { id: "lab", key: "wf.lab", href: "#/lab", lesson: "c3", lessonNum: 3 },
    { id: "dataset", key: "wf.dataset", href: "#/dataset", lesson: "c4", lessonNum: 4 },
    { id: "train", key: "wf.train", href: "#/train", lesson: "c5", lessonNum: 5 },
    { id: "deploy", key: "wf.deploy", href: "#/deploy", lesson: "c6", lessonNum: 6 },
    { id: "hardware", key: "wf.hardware", href: "#/hardware", lesson: "c7", lessonNum: 7 },
    { id: "performance", key: "wf.performance", href: "#/performance", lesson: "c8", lessonNum: 8 },
  ];

  function workflowBar(activeId, rightHtml) {
    const active = WORKFLOW_STAGES.find(function (s) { return s.id === activeId; });
    const stepsHtml = WORKFLOW_STAGES.map(function (st, idx) {
      const cls = st.id === activeId ? "wf-bar__step is-active" : "wf-bar__step";
      const sep = idx > 0 ? '<span class="wf-bar__sep" aria-hidden="true">→</span>' : "";
      return sep + '<a class="' + cls + '" href="' + st.href + '"' +
        (st.id === activeId ? ' aria-current="step"' : "") + ">" + escapeHtml(t(st.key)) + "</a>";
    }).join("");
    const ctxHelp = active
      ? '<a class="wf-bar__help" href="#/learn/' + active.lesson + '" title="' + escapeHtml(t("wf.principleTitle")) + '">' +
          icon("book", 12) + "<span>" + escapeHtml(t("wf.lessonPrefix", { n: active.lessonNum })) + " · " +
          escapeHtml(t("wf.principleRef")) + "</span></a>"
      : "";
    return '<div class="wf-bar" aria-label="' + escapeHtml(t("wf.navAria")) + '">' +
      '<nav class="wf-bar__steps">' + stepsHtml + "</nav>" +
      '<div class="wf-bar__right">' + (rightHtml || "") + ctxHelp + "</div>" +
    "</div>";
  }

  function parseHash() {
    const raw = (location.hash || "#/").replace(/^#/, "");
    const path = raw.split("?")[0] || "/";
    const parts = path.split("/").filter(Boolean);
    if (parts.length === 0) return { name: "home", params: {} };
    if (parts[0] === "learn" && parts.length >= 2) {
      return { name: "lesson", params: { id: decodeURIComponent(parts[1]) } };
    }
    const known = routes.find(function (route) {
      return route.path === "/" + parts.join("/") && route.path !== "/learn/:id";
    });
    if (known) return { name: known.page, params: {} };
    return { name: "notfound", params: { path: path } };
  }

  let currentPage = null;
  let currentCleanup = null;
  let renderSeq = 0;

  function routeMeta(name) {
    const r = routes.find(function (item) { return item.page === name; });
    const key = r ? r.page : "notfound";
    return {
      page: name,
      layout: r ? r.layout : "document",
      title: t("route." + key + ".title"),
      context: t("route." + key + ".context"),
    };
  }

  function applyTopbar(name, customContext) {
    const meta = routeMeta(name);
    const titleEl = document.getElementById("page-title");
    const ctxEl = document.getElementById("page-context");
    if (titleEl) titleEl.textContent = meta.title;
    if (ctxEl) ctxEl.textContent = customContext !== undefined ? customContext : (meta.context || "");
    document.body.dataset.layout = meta.layout || "document";
  }

  async function render() {
    const mySeq = ++renderSeq;
    const route = parseHash();
    const isNavigation = currentPage !== null && currentPage !== route.name;
    const root = document.getElementById("page-root");
    if (!root) return;

    closeContextMenu();

    if (currentCleanup) {
      try { currentCleanup(); } catch (error) { /* 清理失败不阻塞切换 */ }
      currentCleanup = null;
    }

    currentPage = route.name;
    document.body.dataset.page = route.name;
    applyTopbar(route.name);

    document.querySelectorAll(".app-nav-link").forEach(function (link) {
      const target = link.getAttribute("data-nav");
      const active = (route.name === target) ||
        (route.name === "lesson" && target === "learn");
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    root.setAttribute("aria-busy", "true");
    root.innerHTML = "";

    if (window.PVL_REVEAL) window.PVL_REVEAL.reset();

    const module = window.PVL_PAGES && window.PVL_PAGES[route.name];
    if (!module || typeof module.render !== "function") {
      root.innerHTML = '<div style="padding:32px"><div class="empty-state"><h2>' + escapeHtml(t("page.notFoundHeading")) + "</h2>" +
        "<p>" + escapeHtml(t("page.notFoundDesc")) + "</p>" +
        '<a class="btn btn-primary" href="#/">' + escapeHtml(t("page.backHome")) + "</a></div></div>";
      root.setAttribute("aria-busy", "false");
      return;
    }

    try {
      const result = await module.render(root, route.params);
      if (mySeq !== renderSeq) {
        if (typeof result === "function") {
          try { result(); } catch (e) { /* ignore */ }
        }
        return;
      }
      if (typeof result === "function") currentCleanup = result;
      document.title = "Continuum · " + routeMeta(route.name).title;
      if (window.PVL_REVEAL) window.PVL_REVEAL.scan(root);
    } catch (error) {
      if (mySeq !== renderSeq) return;
      const info = describeError(error);
      root.innerHTML =
        '<div style="padding:24px"><div class="banner banner-danger"><strong>' + escapeHtml(t("page.loadFailed")) + "</strong>" +
        "<p>" + escapeHtml(info.message) + "</p>" +
        (info.hint ? "<p>" + escapeHtml(info.hint) + "</p>" : "") +
        '<div class="banner-actions"><button class="btn btn-secondary btn-sm" type="button" onclick="location.reload()">' + escapeHtml(t("page.reload")) + "</button></div></div></div>";
    }
    root.setAttribute("aria-busy", "false");

    const main = document.getElementById("main-content");
    if (isNavigation && main) {
      main.scrollTop = 0;
      if (main.focus) main.focus({ preventScroll: true });
    }
  }

  // ===================================================================
  // Global Runtime Status Polling (Serialized to Prevent Overlap)
  // ===================================================================

  let deviceStatus = null;
  let trainStatus = null;
  let statusPollTimer = null;
  let pollingInFlight = false;

  function renderGlobalDeviceIndicators() {
    const pill = document.getElementById("device-pill");
    const pillText = document.getElementById("device-pill-text");
    const dockDot = document.getElementById("dock-device-dot");
    const dockName = document.getElementById("dock-device-name");
    const dockSub = document.getElementById("dock-device-sub");
    const navCount = document.getElementById("nav-device-count");

    if (pill) pill.classList.remove("pill-neutral", "pill-success", "pill-warning", "pill-danger", "pill-info", "pill-live");
    if (dockDot) dockDot.classList.remove("is-online", "is-warn", "is-error");

    if (!deviceStatus || !deviceStatus.connected) {
      if (pill) pill.classList.add("pill-neutral");
      if (pillText) pillText.textContent = t("topbar.deviceDisconnected");
      if (dockName) dockName.textContent = t("dock.disconnected");
      if (dockSub) dockSub.textContent = store.lastPhoneAddress
        ? t("dock.lastAddress", { addr: store.lastPhoneAddress })
        : t("dock.clickConnectPhone");
      if (navCount) navCount.textContent = "0/1";
      return;
    }

    if (navCount) navCount.textContent = "1/1";
    const name = deviceStatus.device || bi("Android 终端", "Android Device");
    const endpoint = deviceStatus.host ? (deviceStatus.host + ":" + deviceStatus.port) : "";

    if (deviceStatus.state === "Streaming") {
      if (pill) pill.classList.add(deviceStatus.frame_stale ? "pill-warning" : "pill-live");
      if (pillText) pillText.textContent = deviceStatus.frame_stale
        ? (name + " · " + bi("画面中断", "Stream stalled"))
        : (name + (deviceStatus.receive_fps ? (" · " + deviceStatus.receive_fps + " fps") : ""));
      if (dockDot) dockDot.classList.add(deviceStatus.frame_stale ? "is-warn" : "is-online");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = endpoint || t("dock.streaming");
    } else if (deviceStatus.state === "Reconnecting") {
      if (pill) pill.classList.add("pill-warning");
      if (pillText) pillText.textContent = bi("重连中 · ", "Reconnecting · ") + (deviceStatus.host || "");
      if (dockDot) dockDot.classList.add("is-warn");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = t("dock.reconnecting");
    } else if (deviceStatus.state === "Error") {
      if (pill) pill.classList.add("pill-danger");
      if (pillText) pillText.textContent = t("dock.error");
      if (dockDot) dockDot.classList.add("is-error");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = t("dock.error");
    } else {
      const label = I18N.trDeviceState(deviceStatus.state, deviceStatus.state_label);
      if (pill) pill.classList.add("pill-warning");
      if (pillText) pillText.textContent = label;
      if (dockDot) dockDot.classList.add("is-warn");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = label || endpoint;
    }
  }

  function renderTrainPill() {
    const pill = document.getElementById("train-pill");
    const text = document.getElementById("train-pill-text");
    if (!pill || !text) return;
    if (!trainStatus || (trainStatus.state !== "running" &&
        trainStatus.state !== "cancelling" && trainStatus.export_state !== "running")) {
      pill.classList.add("is-hidden");
      return;
    }
    pill.classList.remove("is-hidden", "pill-neutral", "pill-info", "pill-warning", "pill-danger");
    if (trainStatus.state === "running" || trainStatus.state === "cancelling") {
      pill.classList.add("pill-info");
      text.textContent = t("topbar.trainRunning") + " " + (trainStatus.percent || 0) + "%";
    } else {
      pill.classList.add("pill-warning");
      text.textContent = t("topbar.trainExporting");
    }
  }

  async function pollGlobalStatus() {
    if (pollingInFlight) return;
    pollingInFlight = true;
    try {
      try {
        deviceStatus = await api("/api/device/status");
      } catch (error) {
        deviceStatus = null;
      }
      renderGlobalDeviceIndicators();
      document.dispatchEvent(new CustomEvent("pvl:device-status", { detail: deviceStatus }));

      try {
        trainStatus = await api("/api/train/status");
      } catch (error) {
        trainStatus = null;
      }
      renderTrainPill();
      document.dispatchEvent(new CustomEvent("pvl:train-status", { detail: trainStatus }));
    } finally {
      pollingInFlight = false;
    }
  }

  // ===================================================================
  // Global Command Palette (Ctrl+K / Cmd+K)
  // ===================================================================

  let cmdkOpen = false;
  let cmdkSelected = 0;
  let cmdkFiltered = [];

  function buildCommands() {
    const gNav = t("cmdk.groupNav");
    const gAct = t("cmdk.groupActions");
    const gDev = t("cmdk.groupDevice");
    const commands = [
      { group: gNav, id: "nav-home", label: bi("打开工作台", "Open Workbench"), sub: "G W", icon: "layout", run: function () { location.hash = "#/"; } },
      { group: gNav, id: "nav-devices", label: bi("打开设备管理", "Open Devices"), sub: "G D", icon: "smartphone", run: function () { location.hash = "#/devices"; } },
      { group: gNav, id: "nav-lab", label: bi("打开视觉实验室", "Open Vision Lab"), sub: "G L", icon: "eye", run: function () { location.hash = "#/lab"; } },
      { group: gNav, id: "nav-dataset", label: bi("打开数据集工作区", "Open Dataset Workspace"), sub: "G S", icon: "database", run: function () { location.hash = "#/dataset"; } },
      { group: gNav, id: "nav-train", label: bi("打开模型训练", "Open Model Training"), sub: "G T", icon: "cpu", run: function () { location.hash = "#/train"; } },
      { group: gNav, id: "nav-deploy", label: bi("打开手机部署与推理", "Open Phone Deployment"), sub: "", icon: "download", run: function () { location.hash = "#/deploy"; } },
      { group: gNav, id: "nav-hardware", label: bi("打开硬件联动", "Open Hardware Control"), sub: "G H", icon: "plug", run: function () { location.hash = "#/hardware"; } },
      { group: gNav, id: "nav-performance", label: bi("打开性能分析", "Open Performance Analysis"), sub: "G P", icon: "activity", run: function () { location.hash = "#/performance"; } },
      { group: gNav, id: "nav-learn", label: bi("打开学习中心", "Open Learning Center"), sub: "", icon: "book", run: function () { location.hash = "#/learn"; } },
      { group: gNav, id: "nav-about", label: bi("关于 Continuum（版本、能力边界与 GitHub）", "About Continuum (Version, Capabilities & GitHub)"), sub: "", icon: "info", run: function () { location.hash = "#/about"; } },
      {
        group: gAct,
        id: "act-lang",
        label: isEn() ? "切换为简体中文界面 (Switch to Chinese)" : "Switch Interface to English (切换英文界面)",
        sub: "",
        icon: "globe",
        run: toggleLang,
      },
      {
        group: gAct,
        id: "act-theme",
        label: getTheme() === "dark" ? bi("切换至浅色主题", "Switch to Light Theme") : bi("切换至深色主题", "Switch to Dark Theme"),
        sub: "Shift+D",
        icon: getTheme() === "dark" ? "sun" : "moon",
        run: toggleTheme,
      },
      {
        group: gAct,
        id: "act-sidebar",
        label: bi("折叠 / 展开左侧导航栏", "Collapse / Expand Sidebar"),
        sub: "[",
        icon: "panelLeft",
        run: toggleSidebar,
      },
      {
        group: gAct,
        id: "act-refresh",
        label: bi("刷新设备与后台任务状态", "Refresh Device & Background Task Status"),
        sub: "",
        icon: "refresh",
        run: function () {
          pollGlobalStatus();
          appendLog("info", "system", bi("已手动刷新设备与任务状态", "Manually refreshed device and task status"));
          toast(bi("已刷新全局状态", "Global status refreshed"), "info");
        },
      },
    ];

    if (deviceStatus && deviceStatus.connected) {
      commands.push({
        group: gDev,
        id: "dev-reconnect",
        label: bi("重新连接当前手机 (", "Reconnect current phone (") + (deviceStatus.host || "") + ")",
        sub: "",
        icon: "refresh",
        run: async function () {
          try {
            await api("/api/device/reconnect", { method: "POST", body: {} });
            appendLog("info", "device", bi("已通过命令面板请求重新连接", "Reconnect requested via Command Palette"));
            toast(bi("已请求重新连接设备", "Reconnect requested"), "info");
            pollGlobalStatus();
          } catch (error) {
            toast(bi("重连失败：", "Reconnect failed: ") + describeError(error).message, "danger");
          }
        },
      });
      commands.push({
        group: gDev,
        id: "dev-disconnect",
        label: bi("断开当前手机连接", "Disconnect current phone"),
        sub: "",
        icon: "x",
        run: async function () {
          try {
            await api("/api/device/disconnect", { method: "POST", body: {} });
            appendLog("info", "device", bi("已通过命令面板断开设备", "Device disconnected via Command Palette"));
            toast(bi("已断开手机连接", "Phone disconnected"), "info");
            pollGlobalStatus();
          } catch (error) {
            toast(bi("断开失败：", "Disconnect failed: ") + describeError(error).message, "danger");
          }
        },
      });
    }
    return commands;
  }

  function renderCmdkList(query) {
    const listEl = document.getElementById("cmdk-list");
    if (!listEl) return;
    const q = (query || "").trim().toLowerCase();
    const all = buildCommands();
    cmdkFiltered = q
      ? all.filter(function (c) { return (c.label + " " + c.group + " " + c.sub).toLowerCase().includes(q); })
      : all;

    if (cmdkSelected >= cmdkFiltered.length) cmdkSelected = 0;
    if (!cmdkFiltered.length) {
      listEl.innerHTML = '<div class="rp-cmdk__empty">' + escapeHtml(t("cmdk.empty")) + "</div>";
      return;
    }

    let html = "";
    let lastGroup = "";
    cmdkFiltered.forEach(function (item, idx) {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        html += '<div class="rp-cmdk__group">' + escapeHtml(item.group) + "</div>";
      }
      html += '<button class="rp-cmdk__item' + (idx === cmdkSelected ? " is-selected" : "") +
        '" type="button" role="option" data-cmdk-idx="' + idx + '">' +
        icon(item.icon, 14) +
        "<span>" + escapeHtml(item.label) + "</span>" +
        (item.sub ? '<span class="rp-cmdk__item-sub"><kbd class="kbd">' + escapeHtml(item.sub) + "</kbd></span>" : "") +
        "</button>";
    });
    listEl.innerHTML = html;
  }

  function openCmdk() {
    const backdrop = document.getElementById("cmdk-backdrop");
    const input = document.getElementById("cmdk-input");
    if (!backdrop || !input) return;
    cmdkOpen = true;
    cmdkSelected = 0;
    backdrop.hidden = false;
    input.value = "";
    renderCmdkList("");
    setTimeout(function () { input.focus(); }, 10);
  }

  function closeCmdk() {
    const backdrop = document.getElementById("cmdk-backdrop");
    if (!backdrop) return;
    cmdkOpen = false;
    backdrop.hidden = true;
  }

  function executeCmdk(index) {
    const item = cmdkFiltered[index];
    if (!item) return;
    closeCmdk();
    item.run();
  }

  // ===================================================================
  // Sidebar Collapse & Mobile Drawer
  // ===================================================================

  function isMobileViewport() { return window.innerWidth <= 960; }

  function applySidebarState() {
    const shell = document.getElementById("app-shell");
    const collapseBtn = document.getElementById("sidebar-collapse-btn");
    const topToggle = document.getElementById("nav-toggle");
    if (!shell) return;
    const collapsed = Boolean(store.sidebarCollapsed);
    shell.classList.toggle("is-sidebar-collapsed", collapsed);
    if (collapseBtn) collapseBtn.setAttribute("aria-expanded", String(!collapsed));
    if (topToggle) topToggle.setAttribute("aria-expanded", String(!collapsed));
  }

  function closeMobileNav() {
    const shell = document.getElementById("app-shell");
    if (shell) shell.classList.remove("is-mobile-open");
  }

  function toggleSidebar() {
    const shell = document.getElementById("app-shell");
    if (!shell) return;
    if (isMobileViewport()) {
      shell.classList.toggle("is-mobile-open");
    } else {
      store.sidebarCollapsed = !store.sidebarCollapsed;
      saveStore();
      applySidebarState();
    }
  }

  // ===================================================================
  // Safe Global Keyboard Shortcuts (IME & Input Conflict-Free)
  // ===================================================================

  let chordKey = "";
  let chordTimer = null;

  function isEditableElement(node) {
    if (!node) return false;
    const tag = (node.tagName || "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" ||
      Boolean(node.isContentEditable) || Boolean(node.closest && node.closest("[contenteditable='true']"));
  }

  function bindGlobalKeys() {
    document.addEventListener("keydown", function (event) {
      if (event.isComposing || event.keyCode === 229) return;

      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (cmdkOpen) closeCmdk();
        else openCmdk();
        return;
      }

      if (cmdkOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeCmdk();
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          if (cmdkFiltered.length) {
            cmdkSelected = (cmdkSelected + 1) % cmdkFiltered.length;
            renderCmdkList(document.getElementById("cmdk-input").value);
          }
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          if (cmdkFiltered.length) {
            cmdkSelected = (cmdkSelected - 1 + cmdkFiltered.length) % cmdkFiltered.length;
            renderCmdkList(document.getElementById("cmdk-input").value);
          }
        } else if (event.key === "Enter") {
          event.preventDefault();
          executeCmdk(cmdkSelected);
        }
        return;
      }

      if (event.key === "Escape") {
        closeContextMenu();
        closeMobileNav();
        return;
      }

      if (isEditableElement(event.target) || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "[") {
        event.preventDefault();
        toggleSidebar();
        return;
      }

      if (event.shiftKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        toggleTheme();
        return;
      }

      if (event.shiftKey) return;

      const key = event.key.toLowerCase();
      if (chordKey === "g") {
        clearTimeout(chordTimer);
        chordKey = "";
        const map = { w: "#/", d: "#/devices", l: "#/lab", s: "#/dataset", t: "#/train", h: "#/hardware", p: "#/performance" };
        if (map[key]) {
          event.preventDefault();
          location.hash = map[key];
        }
        return;
      }
      if (key === "g") {
        chordKey = "g";
        clearTimeout(chordTimer);
        chordTimer = setTimeout(function () { chordKey = ""; }, 900);
      }
    });
  }

  // ===================================================================
  // Bootstrap
  // ===================================================================

  function start() {
    I18N.applyStaticDom();
    applyTheme(getTheme(), false);
    applySidebarState();

    const collapseBtn = document.getElementById("sidebar-collapse-btn");
    const topToggle = document.getElementById("nav-toggle");
    const backdrop = document.getElementById("mobile-backdrop");
    const nav = document.getElementById("app-nav");
    const themeBtn = document.getElementById("theme-toggle-btn");
    const langBtn = document.getElementById("lang-toggle-btn");
    const cmdkOpenBtn = document.getElementById("cmdk-open-btn");
    const topCmdkBtn = document.getElementById("topbar-cmdk-btn");
    const cmdkBackdrop = document.getElementById("cmdk-backdrop");
    const cmdkInput = document.getElementById("cmdk-input");
    const cmdkList = document.getElementById("cmdk-list");

    if (collapseBtn) collapseBtn.addEventListener("click", toggleSidebar);
    if (topToggle) topToggle.addEventListener("click", toggleSidebar);
    if (backdrop) backdrop.addEventListener("click", closeMobileNav);
    if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
    if (langBtn) langBtn.addEventListener("click", toggleLang);
    if (cmdkOpenBtn) cmdkOpenBtn.addEventListener("click", openCmdk);
    if (topCmdkBtn) topCmdkBtn.addEventListener("click", openCmdk);

    if (cmdkBackdrop) {
      cmdkBackdrop.addEventListener("click", function (event) {
        if (event.target === cmdkBackdrop) closeCmdk();
      });
    }
    if (cmdkInput) {
      cmdkInput.addEventListener("input", function () {
        cmdkSelected = 0;
        renderCmdkList(cmdkInput.value);
      });
    }
    if (cmdkList) {
      cmdkList.addEventListener("click", function (event) {
        const btn = event.target.closest("[data-cmdk-idx]");
        if (!btn) return;
        executeCmdk(parseInt(btn.getAttribute("data-cmdk-idx"), 10));
      });
    }

    if (nav) {
      nav.addEventListener("click", function (event) {
        if (event.target.closest(".app-nav-link") || event.target.closest(".rp-device-dock")) {
          closeMobileNav();
        }
      });
    }

    document.addEventListener("click", function (event) {
      if (!event.target.closest(".rp-ctx-menu")) closeContextMenu();
    });
    window.addEventListener("scroll", closeContextMenu, true);

    const skipLink = document.querySelector('a[href="#main-content"]');
    if (skipLink) {
      skipLink.addEventListener("click", function (event) {
        event.preventDefault();
        const main = document.getElementById("main-content");
        if (main && main.focus) main.focus({ preventScroll: true });
      });
    }

    bindGlobalKeys();

    window.addEventListener("hashchange", function () {
      closeMobileNav();
      const urlLang = I18N.detectUrlLang();
      if (urlLang && urlLang !== getLang()) {
        setLang(urlLang, { silent: true, skipRender: true });
      }
      const route = parseHash();
      if (["devices", "lab", "dataset", "train", "deploy", "hardware", "performance"].includes(route.name)) {
        const entry = { page: route.name, at: new Date().toISOString() };
        store.lastVisited = [entry].concat(
          (store.lastVisited || []).filter(function (item) { return item.page !== route.name; })
        ).slice(0, 8);
        saveStore();
      }
      render();
    });

    appendLog("info", "system", bi("Continuum 工作台已就绪（127.0.0.1 本地回环）", "Continuum workbench ready (127.0.0.1 local loopback)"));
    pollGlobalStatus();
    statusPollTimer = setInterval(pollGlobalStatus, 3000);
    render();
  }

  // ===================================================================
  // Public Namespace Export
  // ===================================================================

  window.PVL = {
    api: api,
    store: store,
    saveStore: saveStore,
    defaultLabLayout: defaultLabLayout,
    escapeHtml: escapeHtml,
    metricValue: metricValue,
    formatTime: formatTime,
    el: el,
    icon: icon,
    blueprint: blueprint,
    workflowBar: workflowBar,
    copyText: copyText,
    toast: toast,
    describeError: describeError,
    render: render,
    getTheme: getTheme,
    setTheme: function (tName) { applyTheme(tName, true); },
    toggleTheme: toggleTheme,
    lang: getLang,
    isEn: isEn,
    setLang: setLang,
    toggleLang: toggleLang,
    t: t,
    bi: bi,
    trVisionMode: I18N.trVisionMode,
    trVisionParam: I18N.trVisionParam,
    trVisionHint: I18N.trVisionHint,
    trDeviceState: I18N.trDeviceState,
    trBackend: I18N.translateBackend,
    projectMeta: function () { return Object.assign({}, I18N.PROJECT_META); },
    isCommandPaletteOpen: function () { return cmdkOpen; },
    isEditableElement: isEditableElement,
    openCommandPalette: openCmdk,
    closeCommandPalette: closeCmdk,
    showContextMenu: showContextMenu,
    closeContextMenu: closeContextMenu,
    setTopbarContext: function (text) {
      const ctxEl = document.getElementById("page-context");
      if (ctxEl) ctxEl.textContent = text || "";
    },
    log: appendLog,
    getLogs: function () { return sessionLogs.slice(); },
    clearLogs: clearLogs,
    rememberPhoneAddress: rememberPhoneAddress,
    getDeviceStatus: function () { return deviceStatus; },
    getTrainStatus: function () { return trainStatus; },
    refreshGlobalStatus: pollGlobalStatus,
    courses: function () { return (window.PVL_COURSES && window.PVL_COURSES) || {}; },
    course: getLocalizedCourse,
    coursesLocalized: getLocalizedCourses,
    openSourceLocalized: getLocalizedOpenSource,
    sourceGuidesLocalized: getLocalizedSourceGuides,
    courseMap: function () { return window.PVL_COURSE_MAP || {}; },
    lessonOrder: function () { return window.PVL_LESSON_ORDER || []; },
    isLessonComplete: function (id) { return (store.completedLessons || []).includes(id); },
    markLessonComplete: function (id, done) {
      if (!Array.isArray(store.completedLessons)) store.completedLessons = [];
      const index = store.completedLessons.indexOf(id);
      if (done && index === -1) store.completedLessons.push(id);
      else if (!done && index !== -1) store.completedLessons.splice(index, 1);
      saveStore();
    },
  };

  window.PVL_PAGES = window.PVL_PAGES || {};

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();

/**
 * RePhone AI — Frontend Workbench Core (Phase 3.1 Refined)
 * API Client · Race-Safe Hash Router · Theme System · Brand Hardware Blueprints ·
 * Command Palette (Ctrl+K) · Safe Keyboard Shortcuts · Context Menu · Shared Logs
 *
 * Zero-build Vanilla JS: no ES module import/export, direct <script> load.
 * All operational state comes strictly from real local backend endpoints (/api/*).
 */
(function () {
  "use strict";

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
      const error = new Error("无法连接本地服务：请确认 web 服务正在运行");
      error.code = "network_error";
      error.cause = networkError;
      throw error;
    }
    const contentType = response.headers.get("Content-Type") || "";
    if (!contentType.includes("application/json")) {
      const error = new Error("服务返回了非预期内容（" + (contentType || "未知类型") + "）");
      error.code = "bad_response";
      throw error;
    }
    let payload;
    try {
      payload = await response.json();
    } catch (parseError) {
      const error = new Error("服务响应解析失败");
      error.code = "bad_response";
      throw error;
    }
    if (!payload || payload.ok !== true) {
      const info = (payload && payload.error) || {};
      const error = new Error(info.message || "请求失败");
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
      bottomCollapsed: true, // Phase 3.1: default collapsed to maximize canvas priority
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
  };

  function icon(name, size) {
    const px = size || 15;
    const body = ICON_PATHS[name] || ICON_PATHS.info;
    return '<svg width="' + px + '" height="' + px +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }

  /**
   * RePhone AI 独立品牌视觉资产：精密硬件工程线框 SVG（无发光、无渐变、纯工程语义）
   * kind: "phone" | "esp32" | "simulated" | "host"
   * tone: "online" | "warn" | "error" | "idle"
   */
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
      return '<span class="metric-unavailable" title="该项尚未采集到真实数据">— ' +
        escapeHtml(unavailableText || "未采集") + "</span>";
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
      toast("没有可复制的内容", "warning");
      return;
    }
    const done = function () { toast(okMessage || "已复制到剪贴板", "success"); };
    const failed = function () { toast("无法自动复制，请手动选择", "warning"); };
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
    const hints = {
      not_connected: "请先在设备管理或视觉实验室中连接手机。",
      no_frame: "请确认手机 App 已点击“开始推流”，并与电脑处于同一局域网。",
      no_dataset: "请先在数据集工作区创建或打开数据集。",
      no_split: "请先在数据集工作区执行数据体检并按批次划分。",
      train_env_unavailable: "请按提示安装可选训练依赖（requirements-train.txt）。",
      busy: "请等待当前后台任务结束，或先取消。",
      device_error: "请核对设备局域网 IP、端口及网络连通性。",
      network_error: "请确认本机 Web 服务正在运行（127.0.0.1）。",
    };
    return {
      code: code,
      message: (error && error.message) || "未知错误",
      hint: hints[code] || "",
    };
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
  // Theme Management (Light / Dark)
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
    toast(next === "dark" ? "已切换至深色主题" : "已切换至浅色主题", "info");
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
    { path: "/", page: "home", title: "工作台", layout: "workbench", context: "" },
    { path: "/devices", page: "devices", title: "设备管理", layout: "ide", context: "边缘终端与运行环境" },
    { path: "/lab", page: "lab", title: "视觉实验室", layout: "ide", context: "实时帧流与 OpenCV 处理管线" },
    { path: "/dataset", page: "dataset", title: "数据集工作区", layout: "ide", context: "资源管理 · 采集 · 体检 · 按批次划分" },
    { path: "/train", page: "train", title: "模型训练", layout: "ide", context: "MobileNetV3Small · 本地计算主机后台训练" },
    { path: "/deploy", page: "deploy", title: "手机部署与推理", layout: "workbench", context: "TFLite 生命周期 · 离线端侧部署" },
    { path: "/hardware", page: "hardware", title: "硬件联动", layout: "ide", context: "软硬件协同 · ESP32 四态回执" },
    { path: "/performance", page: "performance", title: "性能分析", layout: "ide", context: "实测传输采样 · 三域性能边界" },
    { path: "/learn", page: "learn", title: "学习中心", layout: "document", context: "8 课边缘视觉 AI 全流程" },
    { path: "/learn/:id", page: "lesson", title: "课程详情", layout: "document", context: "理论与实践对照" },
    { path: "/opensource", page: "opensource", title: "开源学习路线", layout: "document", context: "上游项目源码研读" },
    { path: "/progress", page: "progress", title: "学习进度", layout: "document", context: "本机浏览器存储" },
    { path: "/help", page: "help", title: "使用帮助", layout: "document", context: "上手步骤与排查指南" },
    { path: "/about", page: "about", title: "关于与能力清单", layout: "document", context: "真实能力状态与边界" },
  ];

  // 实验工作流上下文导航条（自然衔接 7 阶段 + 上下文课程直达，不强制线性操作）
  const WORKFLOW_STAGES = [
    { id: "devices", label: "设备连接", href: "#/devices", lesson: "c2", lessonLabel: "第 2 课" },
    { id: "lab", label: "视觉实验", href: "#/lab", lesson: "c3", lessonLabel: "第 3 课" },
    { id: "dataset", label: "数据集采集", href: "#/dataset", lesson: "c4", lessonLabel: "第 4 课" },
    { id: "train", label: "模型训练", href: "#/train", lesson: "c5", lessonLabel: "第 5 课" },
    { id: "deploy", label: "端侧部署", href: "#/deploy", lesson: "c6", lessonLabel: "第 6 课" },
    { id: "hardware", label: "硬件联动", href: "#/hardware", lesson: "c7", lessonLabel: "第 7 课" },
    { id: "performance", label: "性能分析", href: "#/performance", lesson: "c8", lessonLabel: "第 8 课" },
  ];

  function workflowBar(activeId, rightHtml) {
    const active = WORKFLOW_STAGES.find(function (s) { return s.id === activeId; });
    const stepsHtml = WORKFLOW_STAGES.map(function (st, idx) {
      const cls = st.id === activeId ? "wf-bar__step is-active" : "wf-bar__step";
      const sep = idx > 0 ? '<span class="wf-bar__sep" aria-hidden="true">→</span>' : "";
      return sep + '<a class="' + cls + '" href="' + st.href + '"' +
        (st.id === activeId ? ' aria-current="step"' : "") + ">" + escapeHtml(st.label) + "</a>";
    }).join("");
    const ctxHelp = active
      ? '<a class="wf-bar__help" href="#/learn/' + active.lesson + '" title="阅读本阶段对应的原理课程">' +
          icon("book", 12) + "<span>" + escapeHtml(active.lessonLabel) + " · 原理参考</span></a>"
      : "";
    return '<div class="wf-bar" aria-label="实验工作流导航">' +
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
    return routes.find(function (r) { return r.page === name; }) || {
      page: name, title: "页面不存在", layout: "document", context: "404",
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
    const isNavigation = currentPage !== null;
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
      root.innerHTML = '<div style="padding:32px"><div class="empty-state"><h2>页面不存在</h2>' +
        "<p>当前地址没有对应的工作区视图。</p>" +
        '<a class="btn btn-primary" href="#/">返回工作台</a></div></div>';
      root.setAttribute("aria-busy", "false");
      return;
    }

    try {
      const result = await module.render(root, route.params);
      // 防止快速连续切路由导致过期异步渲染残留监听或定时器
      if (mySeq !== renderSeq) {
        if (typeof result === "function") {
          try { result(); } catch (e) { /* ignore */ }
        }
        return;
      }
      if (typeof result === "function") currentCleanup = result;
      document.title = "RePhone AI · " + routeMeta(route.name).title;
      if (window.PVL_REVEAL) window.PVL_REVEAL.scan(root);
    } catch (error) {
      if (mySeq !== renderSeq) return;
      const info = describeError(error);
      root.innerHTML =
        '<div style="padding:24px"><div class="banner banner-danger"><strong>工作区加载失败</strong>' +
        "<p>" + escapeHtml(info.message) + "</p>" +
        (info.hint ? "<p>" + escapeHtml(info.hint) + "</p>" : "") +
        '<div class="banner-actions"><button class="btn btn-secondary btn-sm" type="button" onclick="location.reload()">重新加载</button></div></div></div>';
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
      if (pillText) pillText.textContent = "未连接设备";
      if (dockName) dockName.textContent = "未连接终端";
      if (dockSub) dockSub.textContent = store.lastPhoneAddress ? ("上次: " + store.lastPhoneAddress) : "点击连接旧手机";
      if (navCount) navCount.textContent = "0/1";
      return;
    }

    if (navCount) navCount.textContent = "1/1";
    const name = deviceStatus.device || "Android 终端";
    const endpoint = deviceStatus.host ? (deviceStatus.host + ":" + deviceStatus.port) : "";

    if (deviceStatus.state === "Streaming") {
      if (pill) pill.classList.add(deviceStatus.frame_stale ? "pill-warning" : "pill-live");
      if (pillText) pillText.textContent = deviceStatus.frame_stale
        ? (name + " · 画面中断")
        : (name + (deviceStatus.receive_fps ? (" · " + deviceStatus.receive_fps + " fps") : ""));
      if (dockDot) dockDot.classList.add(deviceStatus.frame_stale ? "is-warn" : "is-online");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = endpoint || "推流中";
    } else if (deviceStatus.state === "Reconnecting") {
      if (pill) pill.classList.add("pill-warning");
      if (pillText) pillText.textContent = "重连中 · " + (deviceStatus.host || "");
      if (dockDot) dockDot.classList.add("is-warn");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = "重连中…";
    } else if (deviceStatus.state === "Error") {
      if (pill) pill.classList.add("pill-danger");
      if (pillText) pillText.textContent = "连接异常";
      if (dockDot) dockDot.classList.add("is-error");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = "连接异常";
    } else {
      if (pill) pill.classList.add("pill-warning");
      if (pillText) pillText.textContent = deviceStatus.state_label || deviceStatus.state;
      if (dockDot) dockDot.classList.add("is-warn");
      if (dockName) dockName.textContent = name;
      if (dockSub) dockSub.textContent = deviceStatus.state_label || endpoint;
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
      text.textContent = "训练中 " + (trainStatus.percent || 0) + "%";
    } else {
      pill.classList.add("pill-warning");
      text.textContent = "导出模型中…";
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
    const commands = [
      { group: "工作区导航", id: "nav-home", label: "打开工作台", sub: "G W", icon: "layout", run: function () { location.hash = "#/"; } },
      { group: "工作区导航", id: "nav-devices", label: "打开设备管理", sub: "G D", icon: "smartphone", run: function () { location.hash = "#/devices"; } },
      { group: "工作区导航", id: "nav-lab", label: "打开视觉实验室", sub: "G L", icon: "eye", run: function () { location.hash = "#/lab"; } },
      { group: "工作区导航", id: "nav-dataset", label: "打开数据集工作区", sub: "G S", icon: "database", run: function () { location.hash = "#/dataset"; } },
      { group: "工作区导航", id: "nav-train", label: "打开模型训练", sub: "G T", icon: "cpu", run: function () { location.hash = "#/train"; } },
      { group: "工作区导航", id: "nav-deploy", label: "打开手机部署与推理", sub: "", icon: "download", run: function () { location.hash = "#/deploy"; } },
      { group: "工作区导航", id: "nav-hardware", label: "打开硬件联动", sub: "G H", icon: "plug", run: function () { location.hash = "#/hardware"; } },
      { group: "工作区导航", id: "nav-performance", label: "打开性能分析", sub: "G P", icon: "activity", run: function () { location.hash = "#/performance"; } },
      { group: "工作区导航", id: "nav-learn", label: "打开学习中心", sub: "", icon: "book", run: function () { location.hash = "#/learn"; } },
      { group: "工作区导航", id: "nav-about", label: "查看能力清单与系统边界", sub: "", icon: "info", run: function () { location.hash = "#/about"; } },
      {
        group: "快捷动作",
        id: "act-theme",
        label: getTheme() === "dark" ? "切换至浅色主题" : "切换至深色主题",
        sub: "Shift+D",
        icon: getTheme() === "dark" ? "sun" : "moon",
        run: toggleTheme,
      },
      {
        group: "快捷动作",
        id: "act-sidebar",
        label: "折叠 / 展开左侧导航栏",
        sub: "[",
        icon: "panelLeft",
        run: toggleSidebar,
      },
      {
        group: "快捷动作",
        id: "act-refresh",
        label: "刷新设备与后台任务状态",
        sub: "",
        icon: "refresh",
        run: function () {
          pollGlobalStatus();
          appendLog("info", "system", "已手动刷新设备与任务状态");
          toast("已刷新全局状态", "info");
        },
      },
    ];

    if (deviceStatus && deviceStatus.connected) {
      commands.push({
        group: "设备控制",
        id: "dev-reconnect",
        label: "重新连接当前手机 (" + (deviceStatus.host || "") + ")",
        sub: "",
        icon: "refresh",
        run: async function () {
          try {
            await api("/api/device/reconnect", { method: "POST", body: {} });
            appendLog("info", "device", "已通过命令面板请求重新连接");
            toast("已请求重新连接设备", "info");
            pollGlobalStatus();
          } catch (error) {
            toast("重连失败：" + describeError(error).message, "danger");
          }
        },
      });
      commands.push({
        group: "设备控制",
        id: "dev-disconnect",
        label: "断开当前手机连接",
        sub: "",
        icon: "x",
        run: async function () {
          try {
            await api("/api/device/disconnect", { method: "POST", body: {} });
            appendLog("info", "device", "已通过命令面板断开设备");
            toast("已断开手机连接", "info");
            pollGlobalStatus();
          } catch (error) {
            toast("断开失败：" + describeError(error).message, "danger");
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
      listEl.innerHTML = '<div class="rp-cmdk__empty">未找到匹配的页面或命令</div>';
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

      // Ctrl+K / Cmd+K opens Command Palette (safe everywhere except when Alt/Shift held)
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

      // 绝不拦截输入框、文本编辑态或任何带 Ctrl/Meta/Alt 的浏览器快捷键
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
    applyTheme(getTheme(), false);
    applySidebarState();

    const collapseBtn = document.getElementById("sidebar-collapse-btn");
    const topToggle = document.getElementById("nav-toggle");
    const backdrop = document.getElementById("mobile-backdrop");
    const nav = document.getElementById("app-nav");
    const themeBtn = document.getElementById("theme-toggle-btn");
    const cmdkOpenBtn = document.getElementById("cmdk-open-btn");
    const topCmdkBtn = document.getElementById("topbar-cmdk-btn");
    const cmdkBackdrop = document.getElementById("cmdk-backdrop");
    const cmdkInput = document.getElementById("cmdk-input");
    const cmdkList = document.getElementById("cmdk-list");

    if (collapseBtn) collapseBtn.addEventListener("click", toggleSidebar);
    if (topToggle) topToggle.addEventListener("click", toggleSidebar);
    if (backdrop) backdrop.addEventListener("click", closeMobileNav);
    if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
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

    appendLog("info", "system", "RePhone AI 工作台已就绪（127.0.0.1 本地回环）");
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
    setTheme: function (t) { applyTheme(t, true); },
    toggleTheme: toggleTheme,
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

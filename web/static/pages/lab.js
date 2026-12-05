/**
 * Continuum — 视觉实验室 IDE (#/lab) · 低延迟 + 全双语版
 *
 * 视觉与产品精修：
 *   - 中央画布绝对视觉优先：默认收起底部日志面板（保留 30px 实时状态条与最新日志预览），
 *     默认左侧 224px / 右侧 268px，并随窗口缩放自动保护中央画布最小宽度；
 *   - 低延迟串行连续刷新（帧号短长轮询 + requestAnimationFrame + Blob ObjectURL）；
 *   - 本地示例图与真实手机流三重清晰区分，绝不伪造目标检测框或端侧推理数据；
 *   - 中英文完整一致双语化（含视觉模式、滑块参数与教学说明本地化）。
 */
(function () {
  "use strict";

  var FRAME_WAIT_MS = 250;
  var FRAME_ERROR_BACKOFF_MS = 180;
  var STATUS_INTERVAL_MS = 1000;
  var PARAM_DEBOUNCE_MS = 80;
  var DISPLAYED_FLUSH_MS = 500;
  var FRAME_QUALITY = 76;
  var MIN_CANVAS_W = 360;

  var DEFAULT_VISION_PARAMS = {
    canny_low: 50,
    canny_high: 150,
    h_min: 0,
    h_max: 179,
    s_min: 0,
    s_max: 255,
    v_min: 0,
    v_max: 255,
    contour_min_area: 500,
  };

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

  function trMode(id, zhLabel) {
    return (window.PVL && typeof PVL.trVisionMode === "function") ? PVL.trVisionMode(id, zhLabel) : (zhLabel || id);
  }

  function trParam(key, zhLabel) {
    return (window.PVL && typeof PVL.trVisionParam === "function") ? PVL.trVisionParam(key, zhLabel) : (zhLabel || key);
  }

  function trHint(id, zhHint) {
    return (window.PVL && typeof PVL.trVisionHint === "function") ? PVL.trVisionHint(id, zhHint) : (zhHint || "");
  }

  function trState(state, zhLabel) {
    return (window.PVL && typeof PVL.trDeviceState === "function") ? PVL.trDeviceState(state, zhLabel) : (zhLabel || state || "");
  }

  function ico(name, size) {
    return PVL.icon ? PVL.icon(name, size || 14) : "";
  }

  function logLine(level, src, msg) {
    if (PVL.log) PVL.log(level, src, msg);
  }

  function defaultLayout() {
    return PVL.defaultLabLayout ? PVL.defaultLabLayout() : {
      leftCollapsed: false,
      rightCollapsed: false,
      bottomCollapsed: true,
      leftWidth: 224,
      rightWidth: 268,
      bottomHeight: 136,
    };
  }

  function readSanitizedLayout() {
    var def = defaultLayout();
    var raw = (PVL.store && PVL.store.labLayout) || {};
    var num = function (val, min, max, fallback) {
      var n = Number(val);
      if (!isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, Math.round(n)));
    };
    return {
      leftCollapsed: Boolean(raw.leftCollapsed),
      rightCollapsed: Boolean(raw.rightCollapsed),
      bottomCollapsed: raw.bottomCollapsed === undefined ? def.bottomCollapsed : Boolean(raw.bottomCollapsed),
      leftWidth: num(raw.leftWidth, 188, 320, def.leftWidth),
      rightWidth: num(raw.rightWidth, 228, 360, def.rightWidth),
      bottomHeight: num(raw.bottomHeight, 92, 300, def.bottomHeight),
    };
  }

  function persistLayout(layout) {
    if (!PVL.store) return;
    PVL.store.labLayout = Object.assign({}, layout);
    PVL.saveStore();
  }

  window.PVL_PAGES = window.PVL_PAGES || {};
  window.PVL_PAGES.lab = {
    render: function (root) {
      var esc = PVL.escapeHtml;
      var layout = readSanitizedLayout();
      var savedAddr = String((PVL.store && PVL.store.lastPhoneAddress) || "").split(":");
      var initHost = savedAddr[0] || "";
      var initPort = savedAddr[1] || "8080";
      var unavail = bi("未采集", "Not collected");

      root.innerHTML =
        '<div class="lab-ide" id="lab-ide" style="--lab-left-w:' + layout.leftWidth + "px;--lab-right-w:" + layout.rightWidth + "px;--lab-bottom-h:" + layout.bottomHeight + 'px">' +

          '<div class="lab-toolbar">' +
            '<div class="lab-toolbar__group">' +
              '<button class="rp-icon-btn' + (layout.leftCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-left" title="' + esc(bi("折叠 / 展开左侧资源栏", "Toggle left resources panel")) + '" aria-pressed="' + String(!layout.leftCollapsed) + '">' + ico("panelLeft", 15) + "</button>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<div class="rp-segmented" id="lab-mode-segment" role="group" aria-label="' + esc(bi("视觉处理模式", "Vision processing modes")) + '">' +
                '<button type="button" class="is-active" data-mode="original" aria-pressed="true"><span class="rp-seg-key">1</span>' + esc(bi("原始", "Original")) + "</button>" +
                '<button type="button" data-mode="gray" aria-pressed="false"><span class="rp-seg-key">2</span>' + esc(bi("灰度", "Gray")) + "</button>" +
                '<button type="button" data-mode="canny" aria-pressed="false"><span class="rp-seg-key">3</span>Canny</button>' +
                '<button type="button" data-mode="hsv" aria-pressed="false"><span class="rp-seg-key">4</span>HSV</button>' +
                '<button type="button" data-mode="contour" aria-pressed="false"><span class="rp-seg-key">5</span>' + esc(bi("轮廓", "Contours")) + "</button>" +
              "</div>" +
            "</div>" +

            '<div class="lab-toolbar__group">' +
              '<div class="rp-segmented" role="group" aria-label="' + esc(bi("画面缩放", "Viewport zoom")) + '">' +
                '<button type="button" id="lab-zoom-fit" class="is-active" aria-pressed="true" title="' + esc(bi("适应视口", "Fit to viewport")) + '">' + esc(bi("适应", "Fit")) + "</button>" +
                '<button type="button" id="lab-zoom-1x" aria-pressed="false" title="' + esc(bi("原始像素 1:1", "Actual pixels 1:1")) + '">1:1</button>' +
              "</div>" +
              '<button class="rp-icon-btn" type="button" id="lab-grid-btn" title="' + esc(bi("切换取景参考网格", "Toggle framing grid")) + '" aria-pressed="false">' + ico("grid", 14) + "</button>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<button class="btn btn-secondary btn-xs" type="button" id="lab-pause-btn" title="' + esc(bi("暂停 / 继续画面刷新 (Space)", "Pause / Resume feed (Space)")) + '">' + ico("pause", 12) + " <span>" + esc(bi("暂停", "Pause")) + "</span></button>" +
              '<button class="btn btn-secondary btn-xs" type="button" id="lab-snapshot-btn" disabled title="' + esc(bi("保存原始画面截图 (S)", "Save raw frame snapshot (S)")) + '">' + ico("camera", 12) + " " + esc(bi("截图", "Snapshot")) + "</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/dataset" id="lab-goto-dataset" title="' + esc(bi("前往数据集工作区采集样本", "Go to Dataset Workspace to capture samples")) + '">' + ico("database", 12) + " " + esc(bi("采集", "Capture")) + "</a>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<button class="rp-icon-btn" type="button" id="lab-reset-layout-btn" title="' + esc(bi("恢复默认面板布局", "Reset default panel layout")) + '">' + ico("rotateCcw", 14) + "</button>" +
              '<button class="rp-icon-btn' + (layout.rightCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-right" title="' + esc(bi("折叠 / 展开右侧属性检查器", "Toggle right inspector panel")) + '" aria-pressed="' + String(!layout.rightCollapsed) + '">' + ico("panelRight", 15) + "</button>" +
              '<button class="rp-icon-btn' + (layout.bottomCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-bottom" title="' + esc(bi("折叠 / 展开底部日志与诊断面板", "Toggle bottom logs & diagnostics")) + '" aria-pressed="' + String(!layout.bottomCollapsed) + '">' + ico("panelBottom", 15) + "</button>" +
            "</div>" +
          "</div>" +

          '<div class="lab-middle" id="lab-middle">' +

            '<aside class="lab-dock lab-dock--left' + (layout.leftCollapsed ? " is-collapsed" : "") + '" id="lab-left-dock" aria-label="' + esc(bi("输入源与实验资源", "Input sources and resources")) + '">' +
              '<div class="lab-dock__head">' +
                "<span>" + esc(bi("输入源与资源", "Sources & Resources")) + "</span>" +
                '<a class="btn btn-ghost btn-xs" href="#/devices">' + esc(bi("设备页", "Devices")) + "</a>" +
              "</div>" +
              '<div class="lab-dock__body">' +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("视频 / 图像输入源", "Video / Image Input")) + '</span><span class="mono" id="lab-src-tag">MJPEG</span></div>' +
                  '<button class="lab-source-item is-selected" type="button" id="lab-src-phone" data-source="phone">' +
                    '<span class="lab-source-item__icon">' + ico("smartphone", 15) + "</span>" +
                    '<span class="lab-source-item__body">' +
                      '<span class="lab-source-item__name"><span>' + esc(bi("真实手机流", "Live Phone Stream")) + '</span><span class="status-dot" id="lab-src-phone-dot"></span></span>' +
                      '<span class="lab-source-item__meta mono" id="lab-src-phone-meta">' + esc(bi("离线", "Offline")) + "</span>" +
                    "</span>" +
                  "</button>" +
                  '<button class="lab-source-item" type="button" id="lab-src-sample" data-source="sample">' +
                    '<span class="lab-source-item__icon">' + ico("image", 15) + "</span>" +
                    '<span class="lab-source-item__body">' +
                      '<span class="lab-source-item__name"><span>' + esc(bi("本地示例图", "Local Sample Image")) + '</span><span class="badge badge-warning">' + esc(bi("非实时", "Offline")) + "</span></span>" +
                      '<span class="lab-source-item__meta">' + esc(bi("jade-study.jpg · 离线滤波", "jade-study.jpg · Client filter")) + "</span>" +
                    "</span>" +
                  "</button>" +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("手机连接", "Phone Connection")) + '</span><span class="badge badge-neutral" id="lab-state-pill">' + esc(bi("离线", "Offline")) + "</span></div>" +
                  '<div class="wb-quick-form__row">' +
                    '<input class="field-input mono" id="lab-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.x.x" value="' + esc(initHost) + '" aria-label="' + esc(bi("手机 IP", "Phone IP")) + '">' +
                    '<input class="field-input mono" id="lab-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(initPort) + '" aria-label="' + esc(bi("端口", "Port")) + '">' +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-xs grow" type="button" id="lab-connect-btn">' + esc(bi("连接", "Connect")) + "</button>" +
                    '<button class="btn btn-secondary btn-xs" type="button" id="lab-reconnect-btn" disabled title="' + esc(bi("重新连接 (R)", "Reconnect (R)")) + '">' + esc(bi("重连", "Retry")) + "</button>" +
                    '<button class="btn btn-ghost btn-xs" type="button" id="lab-disconnect-btn" disabled>' + esc(bi("断开", "Drop")) + "</button>" +
                  "</div>" +
                  '<div class="banner banner-danger" id="lab-connect-error" hidden></div>' +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("关联数据集", "Active Dataset")) + '</span><a class="btn btn-ghost btn-xs" href="#/dataset">' + esc(bi("管理", "Manage")) + "</a></div>" +
                  '<div class="wb-kv" id="lab-res-dataset">' +
                    '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("当前打开", "Opened")) + '</span><span class="wb-kv__v">' + esc(bi("检测中…", "Checking…")) + "</span></div>" +
                  "</div>" +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("模型状态", "Model Status")) + '</span><a class="btn btn-ghost btn-xs" href="#/train">' + esc(bi("训练", "Train")) + "</a></div>" +
                  '<div class="wb-kv" id="lab-res-model">' +
                    '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("分类模型包", "Classifier Bundle")) + '</span><span class="wb-kv__v">' + esc(bi("读取中…", "Loading…")) + "</span></div>" +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</aside>" +

            '<div class="lab-resizer-v' + (layout.leftCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-left" role="separator" aria-orientation="vertical" aria-label="' + esc(bi("调整左侧面板宽度", "Resize left panel")) + '"></div>' +

            '<section class="lab-viewport" id="lab-viewport" aria-label="' + esc(bi("视觉预览画布", "Vision preview viewport")) + '">' +
              '<div class="lab-viewport__hud-top">' +
                '<div class="lab-hud-cluster">' +
                  '<span class="lab-hud-chip" id="lab-hud-mode">' + esc(bi("原始", "Original")) + "</span>" +
                  '<span class="lab-hud-chip" id="lab-hud-source">' + esc(bi("真实手机流 · 本地服务解析", "Live Phone Stream · Local Server")) + "</span>" +
                "</div>" +
                '<div class="lab-hud-cluster">' +
                  '<span class="lab-hud-chip" id="lab-hud-res">—</span>' +
                  '<span class="lab-hud-chip" id="lab-hud-state">' + esc(bi("离线", "Offline")) + "</span>" +
                "</div>" +
              "</div>" +

              '<div class="lab-viewport__stage" id="lab-stage-area">' +
                '<div class="lab-frame-wrap" id="lab-frame-wrap" hidden>' +
                  '<img id="lab-frame" alt="' + esc(bi("手机摄像头实时画面", "Live phone camera feed")) + '" hidden>' +
                  '<canvas id="lab-sample-canvas" width="640" height="465" hidden aria-label="' + esc(bi("本地示例图像处理结果", "Processed local sample image")) + '"></canvas>' +
                  '<img id="lab-sample-src" src="/assets/jade-study.jpg" alt="" hidden>' +
                  '<div class="lab-grid-overlay" aria-hidden="true"></div>' +
                "</div>" +

                '<div class="lab-standby" id="lab-standby">' +
                  '<div class="lab-standby__diagram" aria-hidden="true">' +
                    '<div class="lab-standby__node">' + ico("smartphone", 20) + "<span>Android</span></div>" +
                    '<div class="lab-standby__link"><span>MJPEG :8080</span><span class="lab-standby__link-line"></span></div>' +
                    '<div class="lab-standby__node">' + ico("eye", 20) + "<span>OpenCV</span></div>" +
                  "</div>" +
                  '<div class="lab-standby__head" id="lab-standby-title">' + esc(bi("等待旧手机视频流接入", "Waiting for Phone Video Stream")) + "</div>" +
                  '<p class="lab-standby__desc" id="lab-standby-desc">' + esc(bi(
                    "在左侧填写手机局域网 IP（默认端口 8080）建立推流会话；手边没有手机时，可加载内置本地示例图体验 5 种视觉模式与实时调参。",
                    "Enter your phone's LAN IP on the left (default port 8080) to start streaming—or load the built-in sample image to try all 5 OpenCV modes and sliders offline."
                  )) + "</p>" +
                  '<div class="lab-standby__actions">' +
                    '<button class="btn btn-primary btn-sm" type="button" id="lab-standby-focus-ip">' + esc(bi("填写手机 IP 连接", "Connect Phone IP")) + "</button>" +
                    '<button class="btn btn-secondary btn-sm" type="button" id="lab-standby-use-sample">' + esc(bi("加载本地示例图", "Load Sample Image")) + "</button>" +
                    '<a class="btn btn-ghost btn-sm" href="#/devices">' + esc(bi("设备管理", "Devices")) + "</a>" +
                  "</div>" +
                "</div>" +
              "</div>" +

              '<div class="lab-viewport__hud-bottom">' +
                '<div class="lab-hud-cluster"><span class="lab-hud-chip" id="lab-hud-fps">RX — fps</span></div>' +
                '<div class="lab-hud-cluster"><span class="lab-hud-chip" id="lab-hud-hint">' + esc(bi("按键 1–5 切模式 · Space 暂停 · 右键画布菜单", "Keys 1–5 Modes · Space Pause · Right-click Menu")) + "</span></div>" +
              "</div>" +
            "</section>" +

            '<div class="lab-resizer-v' + (layout.rightCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-right" role="separator" aria-orientation="vertical" aria-label="' + esc(bi("调整右侧面板宽度", "Resize right panel")) + '"></div>' +

            '<aside class="lab-dock lab-dock--right' + (layout.rightCollapsed ? " is-collapsed" : "") + '" id="lab-right-dock" aria-label="' + esc(bi("视觉参数与性能遥测", "Vision parameters and telemetry")) + '">' +
              '<div class="lab-dock__head">' +
                "<span>" + esc(bi("参数与遥测", "Parameters & Telemetry")) + "</span>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-reset-params-btn" title="' + esc(bi("恢复当前模式默认参数", "Reset current mode parameters to defaults")) + '">' + esc(bi("重置默认", "Reset")) + "</button>" +
              "</div>" +
              '<div class="lab-dock__body">' +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("OpenCV 参数", "OpenCV Parameters")) + '</span><span class="badge badge-neutral" id="lab-mode-badge">' + esc(bi("原始", "Original")) + "</span></div>" +
                  '<div class="stack stack--sm" id="lab-params"></div>' +
                  '<div class="lab-legend" id="lab-contour-legend" hidden>' +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#22C55E"></span>' + esc(bi("轮廓", "Contour")) + "</span>" +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#3B82F6"></span>' + esc(bi("外接框", "Box")) + "</span>" +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#EF4444"></span>' + esc(bi("质心", "Centroid")) + "</span>" +
                  "</div>" +
                  '<p class="field-hint" id="lab-mode-hint">' + esc(bi("正在读取模式说明…", "Loading mode notes…")) + "</p>" +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>' + esc(bi("传输遥测", "Transport Telemetry")) + '</span><a class="btn btn-ghost btn-xs" href="#/performance">' + esc(bi("性能分析", "Performance")) + "</a></div>" +
                  '<div class="lab-telemetry-list">' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：手机 /ping 自报采集帧率", "Scope: capture FPS reported by phone /ping")) + '"><span class="lab-telemetry-row__k">' + esc(bi("手机采集", "Phone Capture")) + '</span><span class="lab-telemetry-row__v" id="lab-m-phone">—</span></div>' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：主机每秒成功解析帧数", "Scope: host decoded frames/sec")) + '"><span class="lab-telemetry-row__k">' + esc(bi("主机接收", "Host Receive")) + '</span><span class="lab-telemetry-row__v" id="lab-m-receive">—</span></div>' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：视口实际绘制帧率", "Scope: actual browser viewport paint FPS")) + '"><span class="lab-telemetry-row__k">' + esc(bi("视口显示", "Viewport Display")) + '</span><span class="lab-telemetry-row__v" id="lab-m-display">—</span></div>' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：被丢弃的旧帧估算与坏帧", "Scope: skipped stale frames and invalid frames")) + '"><span class="lab-telemetry-row__k">' + esc(bi("丢帧 / 无效", "Dropped / Invalid")) + '</span><span class="lab-telemetry-row__v" id="lab-m-dropped">—</span></div>' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：实时下行带宽与平均帧大小", "Scope: downlink bandwidth and average JPEG size")) + '"><span class="lab-telemetry-row__k">' + esc(bi("带宽 / 帧体积", "Bandwidth / Frame")) + '</span><span class="lab-telemetry-row__v" id="lab-m-bandwidth">—</span></div>' +
                    '<div class="lab-telemetry-row" title="' + esc(bi("口径：手机自报分辨率", "Scope: frame dimensions reported by phone")) + '"><span class="lab-telemetry-row__k">' + esc(bi("分辨率", "Resolution")) + '</span><span class="lab-telemetry-row__v" id="lab-m-resolution">—</span></div>' +
                  "</div>" +
                "</div>" +

                '<details class="lab-fold">' +
                  "<summary><span>" + esc(bi("截图、采集与能力边界", "Snapshots, Capture & Boundaries")) + "</span><span>▾</span></summary>" +
                  '<div class="lab-fold__body">' +
                    '<p class="field-hint" id="lab-snapshot-reason">' + esc(bi("离线状态：没有实时画面可截图。", "Offline: no live frame available for snapshots.")) + "</p>" +
                    '<p class="field-hint" id="lab-goto-dataset-reason">' + esc(bi("正在检测数据集状态…", "Checking dataset status…")) + "</p>" +
                    '<p class="field-hint">' + esc(bi("当前处理管线为 5 种 OpenCV 传统视觉；图像分类在手机本机离线运行，目标检测尚未接入。", "Pipeline runs 5 classic OpenCV modes; image classification executes offline on the phone, and object detection is not included.")) + "</p>" +
                  "</div>" +
                "</details>" +

              "</div>" +
            "</aside>" +

          "</div>" +

          '<div class="lab-resizer-h' + (layout.bottomCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-bottom" role="separator" aria-orientation="horizontal" aria-label="' + esc(bi("调整底部日志面板高度", "Resize bottom logs panel")) + '"></div>' +

          '<section class="lab-bottom' + (layout.bottomCollapsed ? " is-collapsed" : "") + '" id="lab-bottom-dock" aria-label="' + esc(bi("运行控制与日志", "Runtime controls and logs")) + '">' +
            '<div class="lab-bottom__bar">' +
              '<div class="lab-bottom__tabs" role="tablist">' +
                '<button class="lab-bottom__tab is-active" type="button" role="tab" aria-selected="true" data-btab="logs">' + esc(bi("运行日志", "Session Logs")) + "</button>" +
                '<button class="lab-bottom__tab" type="button" role="tab" aria-selected="false" data-btab="diag">' + esc(bi("传输诊断", "Diagnostics")) + "</button>" +
              "</div>" +
              '<span class="lab-bottom__peek" id="lab-bottom-peek"></span>' +
              '<div class="lab-toolbar__group">' +
                '<span class="mono" style="font-size:11px;color:var(--text-secondary)" id="lab-bottom-status">' + esc(bi("离线", "Offline")) + "</span>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-clear-logs-btn" title="' + esc(bi("清空日志", "Clear logs")) + '">' + esc(bi("清空", "Clear")) + "</button>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-bottom-collapse-btn">' + esc(layout.bottomCollapsed ? bi("展开日志", "Expand Logs") : bi("收起", "Collapse")) + "</button>" +
              "</div>" +
            "</div>" +
            '<div class="lab-bottom__body" id="lab-bottom-logs"></div>' +
            '<div class="lab-bottom__body" id="lab-bottom-diag" hidden></div>' +
          "</section>" +

        "</div>";

      var ideEl = root.querySelector("#lab-ide");
      var middleEl = root.querySelector("#lab-middle");
      var leftDock = root.querySelector("#lab-left-dock");
      var rightDock = root.querySelector("#lab-right-dock");
      var bottomDock = root.querySelector("#lab-bottom-dock");
      var resizeLeft = root.querySelector("#lab-resize-left");
      var resizeRight = root.querySelector("#lab-resize-right");
      var resizeBottom = root.querySelector("#lab-resize-bottom");
      var toggleLeftBtn = root.querySelector("#lab-toggle-left");
      var toggleRightBtn = root.querySelector("#lab-toggle-right");
      var toggleBottomBtn = root.querySelector("#lab-toggle-bottom");
      var resetLayoutBtn = root.querySelector("#lab-reset-layout-btn");
      var bottomCollapseBtn = root.querySelector("#lab-bottom-collapse-btn");

      var modeSegment = root.querySelector("#lab-mode-segment");
      var zoomFitBtn = root.querySelector("#lab-zoom-fit");
      var zoom1xBtn = root.querySelector("#lab-zoom-1x");
      var gridBtn = root.querySelector("#lab-grid-btn");
      var pauseBtn = root.querySelector("#lab-pause-btn");
      var snapshotBtn = root.querySelector("#lab-snapshot-btn");

      var srcPhoneBtn = root.querySelector("#lab-src-phone");
      var srcSampleBtn = root.querySelector("#lab-src-sample");
      var srcPhoneDot = root.querySelector("#lab-src-phone-dot");
      var srcPhoneMeta = root.querySelector("#lab-src-phone-meta");
      var srcTag = root.querySelector("#lab-src-tag");

      var hostInput = root.querySelector("#lab-host");
      var portInput = root.querySelector("#lab-port");
      var connectBtn = root.querySelector("#lab-connect-btn");
      var reconnectBtn = root.querySelector("#lab-reconnect-btn");
      var disconnectBtn = root.querySelector("#lab-disconnect-btn");
      var statePill = root.querySelector("#lab-state-pill");
      var connectError = root.querySelector("#lab-connect-error");

      var resDataset = root.querySelector("#lab-res-dataset");
      var resModel = root.querySelector("#lab-res-model");

      var viewport = root.querySelector("#lab-viewport");
      var frameWrap = root.querySelector("#lab-frame-wrap");
      var frameImg = root.querySelector("#lab-frame");
      var sampleCanvas = root.querySelector("#lab-sample-canvas");
      var sampleSrcImg = root.querySelector("#lab-sample-src");
      var standby = root.querySelector("#lab-standby");
      var standbyTitle = root.querySelector("#lab-standby-title");
      var standbyDesc = root.querySelector("#lab-standby-desc");
      var standbyFocusIp = root.querySelector("#lab-standby-focus-ip");
      var standbyUseSample = root.querySelector("#lab-standby-use-sample");

      var hudMode = root.querySelector("#lab-hud-mode");
      var hudSource = root.querySelector("#lab-hud-source");
      var hudRes = root.querySelector("#lab-hud-res");
      var hudState = root.querySelector("#lab-hud-state");
      var hudFps = root.querySelector("#lab-hud-fps");

      var paramsBox = root.querySelector("#lab-params");
      var modeBadge = root.querySelector("#lab-mode-badge");
      var modeHint = root.querySelector("#lab-mode-hint");
      var contourLegend = root.querySelector("#lab-contour-legend");
      var resetParamsBtn = root.querySelector("#lab-reset-params-btn");
      var snapshotReason = root.querySelector("#lab-snapshot-reason");
      var gotoReason = root.querySelector("#lab-goto-dataset-reason");

      var bottomLogs = root.querySelector("#lab-bottom-logs");
      var bottomDiag = root.querySelector("#lab-bottom-diag");
      var bottomStatus = root.querySelector("#lab-bottom-status");
      var bottomPeek = root.querySelector("#lab-bottom-peek");
      var clearLogsBtn = root.querySelector("#lab-clear-logs-btn");

      var metricNodes = {
        phone: root.querySelector("#lab-m-phone"),
        receive: root.querySelector("#lab-m-receive"),
        display: root.querySelector("#lab-m-display"),
        dropped: root.querySelector("#lab-m-dropped"),
        bandwidth: root.querySelector("#lab-m-bandwidth"),
        resolution: root.querySelector("#lab-m-resolution"),
      };

      var destroyed = false;
      var frameTimer = null;
      var frameRaf = null;
      var frameAbort = null;
      var statusTimer = null;
      var displayedTimer = null;
      var paramDebounce = null;
      var resizeDebounce = null;
      var activeDragCleanup = null;
      var frameInFlight = false;
      var statusInFlight = false;
      var pendingParams = {};
      var currentVision = { mode: "original", mode_label: "原始", params: [], hint: "", modes: [] };
      var localParams = Object.assign({}, DEFAULT_VISION_PARAMS);
      var sourceKind = "phone";
      var paused = false;
      var displayedPending = 0;
      var frameRequestSeq = 0;
      var lastFrameNumber = null;
      var lastVisionVersion = null;
      var activeObjectUrl = "";
      var lastGoodUrl = "";
      var everHadFrame = false;
      var lastStatus = null;
      var samplePixels = null;

      function clampLayoutToViewport() {
        var winW = (typeof window !== "undefined" && Number(window.innerWidth)) || 1280;
        var winH = (typeof window !== "undefined" && Number(window.innerHeight)) || 720;
        var totalW = (middleEl && middleEl.clientWidth) || (winW - 220);
        var totalH = (ideEl && ideEl.clientHeight) || (winH - 44);
        if (totalW > 520) {
          var lw = layout.leftCollapsed ? 0 : layout.leftWidth;
          var rw = layout.rightCollapsed ? 0 : layout.rightWidth;
          var maxCombined = Math.max(320, totalW - MIN_CANVAS_W);
          if (lw + rw > maxCombined) {
            var ratio = maxCombined / (lw + rw);
            if (!layout.leftCollapsed) layout.leftWidth = Math.max(188, Math.floor(lw * ratio));
            if (!layout.rightCollapsed) layout.rightWidth = Math.max(228, Math.floor(rw * ratio));
          }
        }
        if (totalH > 320 && !layout.bottomCollapsed) {
          var maxH = Math.max(92, Math.floor(totalH * 0.42));
          if (layout.bottomHeight > maxH) layout.bottomHeight = maxH;
        }
        if (ideEl && ideEl.style && typeof ideEl.style.setProperty === "function") {
          ideEl.style.setProperty("--lab-left-w", layout.leftWidth + "px");
          ideEl.style.setProperty("--lab-right-w", layout.rightWidth + "px");
          ideEl.style.setProperty("--lab-bottom-h", layout.bottomHeight + "px");
        }
      }

      function applyDockState() {
        clampLayoutToViewport();
        leftDock.classList.toggle("is-collapsed", layout.leftCollapsed);
        resizeLeft.classList.toggle("is-hidden-handle", layout.leftCollapsed);
        toggleLeftBtn.classList.toggle("is-active", !layout.leftCollapsed);
        toggleLeftBtn.setAttribute("aria-pressed", String(!layout.leftCollapsed));

        rightDock.classList.toggle("is-collapsed", layout.rightCollapsed);
        resizeRight.classList.toggle("is-hidden-handle", layout.rightCollapsed);
        toggleRightBtn.classList.toggle("is-active", !layout.rightCollapsed);
        toggleRightBtn.setAttribute("aria-pressed", String(!layout.rightCollapsed));

        bottomDock.classList.toggle("is-collapsed", layout.bottomCollapsed);
        resizeBottom.classList.toggle("is-hidden-handle", layout.bottomCollapsed);
        toggleBottomBtn.classList.toggle("is-active", !layout.bottomCollapsed);
        toggleBottomBtn.setAttribute("aria-pressed", String(!layout.bottomCollapsed));
        bottomCollapseBtn.textContent = layout.bottomCollapsed ? bi("展开日志", "Expand Logs") : bi("收起", "Collapse");
      }

      toggleLeftBtn.addEventListener("click", function () {
        layout.leftCollapsed = !layout.leftCollapsed;
        applyDockState();
        persistLayout(layout);
      });
      toggleRightBtn.addEventListener("click", function () {
        layout.rightCollapsed = !layout.rightCollapsed;
        applyDockState();
        persistLayout(layout);
      });
      function toggleBottom() {
        layout.bottomCollapsed = !layout.bottomCollapsed;
        applyDockState();
        persistLayout(layout);
      }
      toggleBottomBtn.addEventListener("click", toggleBottom);
      bottomCollapseBtn.addEventListener("click", toggleBottom);

      resetLayoutBtn.addEventListener("click", function () {
        layout = defaultLayout();
        applyDockState();
        persistLayout(layout);
        PVL.toast(bi("已恢复默认面板布局", "Default panel layout restored"), "info");
      });

      function onWindowResize() {
        if (resizeDebounce) clearTimeout(resizeDebounce);
        resizeDebounce = setTimeout(function () {
          if (!destroyed) clampLayoutToViewport();
        }, 120);
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("resize", onWindowResize);
      }

      function bindResizer(handle, axis, onDelta) {
        if (!handle) return;
        handle.addEventListener("mousedown", function (startEvt) {
          startEvt.preventDefault();
          handle.classList.add("is-dragging");
          ideEl.classList.add(axis === "x" ? "is-resizing" : "is-resizing-y");
          var lastPos = axis === "x" ? startEvt.clientX : startEvt.clientY;
          var rafPending = false;
          var accum = 0;

          function onMove(ev) {
            var cur = axis === "x" ? ev.clientX : ev.clientY;
            accum += (cur - lastPos);
            lastPos = cur;
            if (!rafPending) {
              rafPending = true;
              requestAnimationFrame(function () {
                rafPending = false;
                if (destroyed) return;
                onDelta(accum);
                accum = 0;
                clampLayoutToViewport();
              });
            }
          }
          function stopDrag() {
            handle.classList.remove("is-dragging");
            ideEl.classList.remove("is-resizing", "is-resizing-y");
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", stopDrag);
            activeDragCleanup = null;
            persistLayout(layout);
          }
          activeDragCleanup = stopDrag;
          document.addEventListener("mousemove", onMove);
          document.addEventListener("mouseup", stopDrag);
        });
      }

      bindResizer(resizeLeft, "x", function (dx) {
        layout.leftWidth = Math.max(188, Math.min(320, layout.leftWidth + dx));
      });
      bindResizer(resizeRight, "x", function (dx) {
        layout.rightWidth = Math.max(228, Math.min(360, layout.rightWidth - dx));
      });
      bindResizer(resizeBottom, "y", function (dy) {
        layout.bottomHeight = Math.max(92, Math.min(300, layout.bottomHeight - dy));
      });

      function renderLogs() {
        var logs = PVL.getLogs ? PVL.getLogs() : [];
        if (!logs.length) {
          bottomLogs.innerHTML = '<div class="field-hint">' + esc(bi("暂无会话日志。", "No session logs yet.")) + "</div>";
          bottomPeek.textContent = "";
          return;
        }
        var latest = logs[logs.length - 1];
        bottomPeek.textContent = latest ? (latest.time + " [" + latest.source + "] " + latest.message) : "";
        bottomLogs.innerHTML = logs.map(function (item) {
          return '<div class="lab-log-entry lab-log-entry--' + esc(item.level) + '">' +
            '<span class="lab-log-entry__time">' + esc(item.time) + "</span>" +
            '<span class="lab-log-entry__src">[' + esc(item.source) + "]</span>" +
            '<span class="lab-log-entry__msg">' + esc(item.message) + "</span>" +
          "</div>";
        }).join("");
        bottomLogs.scrollTop = bottomLogs.scrollHeight;
      }

      function renderDiag(status) {
        var d = status || {};
        bottomDiag.innerHTML =
          '<div class="lab-diag-grid">' +
            '<div class="lab-diag-item"><span>' + esc(bi("拉流架构", "Pipeline")) + "</span><span>" + esc(bi("MJPEG → /api/vision/frame（串行防堆叠）", "MJPEG → /api/vision/frame (serialized, no pile-up)")) + "</span></div>" +
            '<div class="lab-diag-item"><span>' + esc(bi("流端点", "Stream URL")) + "</span><span>" + esc(d.connected ? (d.stream_url || "—") : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>' + esc(bi("连接状态机", "State Machine")) + "</span><span>" + esc(trState(d.state || "disconnected", d.state_label)) + "</span></div>" +
            '<div class="lab-diag-item"><span>' + esc(bi("累计接收 / 无效帧", "Received / Invalid")) + "</span><span>" + esc(d.connected ? (d.received_frames + " / " + d.invalid_frames) : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>' + esc(bi("最新帧龄", "Last Frame Age")) + "</span><span>" + esc(d.connected ? (d.frame_age_seconds + " s") : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>' + esc(bi("帧同步 / 质量", "Sync / Quality")) + "</span><span>" + esc(bi("连续新帧（≤" + FRAME_WAIT_MS + " ms）· JPEG Q=" + FRAME_QUALITY, "Long-poll next frame (≤" + FRAME_WAIT_MS + " ms) · JPEG Q=" + FRAME_QUALITY)) + "</span></div>" +
          "</div>";
      }

      root.querySelectorAll("[data-btab]").forEach(function (tab) {
        tab.addEventListener("click", function () {
          var target = tab.getAttribute("data-btab");
          root.querySelectorAll("[data-btab]").forEach(function (tItem) {
            var active = tItem === tab;
            tItem.classList.toggle("is-active", active);
            tItem.setAttribute("aria-selected", String(active));
          });
          bottomLogs.hidden = target !== "logs";
          bottomDiag.hidden = target !== "diag";
          if (layout.bottomCollapsed) {
            layout.bottomCollapsed = false;
            applyDockState();
            persistLayout(layout);
          }
        });
      });

      clearLogsBtn.addEventListener("click", function () {
        if (PVL.clearLogs) PVL.clearLogs();
        renderLogs();
      });

      function onLogUpdate() {
        if (!destroyed) renderLogs();
      }
      document.addEventListener("pvl:log", onLogUpdate);
      document.addEventListener("pvl:log-clear", onLogUpdate);

      function renderSampleCanvas() {
        if (destroyed || sourceKind !== "sample") return;
        if (!sampleSrcImg.complete || !sampleSrcImg.naturalWidth) return;
        var ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        var w = sampleCanvas.width;
        var h = sampleCanvas.height;
        if (!samplePixels) {
          ctx.drawImage(sampleSrcImg, 0, 0, w, h);
          samplePixels = ctx.getImageData(0, 0, w, h);
        }

        var mode = currentVision.mode || "original";
        if (mode === "original") {
          ctx.putImageData(samplePixels, 0, 0);
          return;
        }

        var src = samplePixels.data;
        var out = ctx.createImageData(w, h);
        var dst = out.data;

        if (mode === "gray" || mode === "canny") {
          var gray = new Float32Array(w * h);
          for (var i = 0; i < gray.length; i++) {
            gray[i] = src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114;
          }
          var low = Number(localParams.canny_low) || 50;
          var high = Math.max(low + 1, Number(localParams.canny_high) || 150);
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var idx = y * w + x;
              var val = gray[idx];
              if (mode === "canny") {
                val = 0;
                if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
                  var gx = -gray[idx - w - 1] + gray[idx - w + 1] - 2 * gray[idx - 1] + 2 * gray[idx + 1] - gray[idx + w - 1] + gray[idx + w + 1];
                  var gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
                  var mag = Math.hypot(gx, gy);
                  val = mag >= high ? 255 : (mag >= low ? 140 : 0);
                }
              }
              dst[idx * 4] = dst[idx * 4 + 1] = dst[idx * 4 + 2] = val;
              dst[idx * 4 + 3] = 255;
            }
          }
          ctx.putImageData(out, 0, 0);
          return;
        }

        var hMin = Number(localParams.h_min) || 0;
        var hMax = Number(localParams.h_max);
        var sMin = Number(localParams.s_min) || 0;
        var sMax = Number(localParams.s_max);
        var vMin = Number(localParams.v_min) || 0;
        var vMax = Number(localParams.v_max);
        var minArea = Number(localParams.contour_min_area) || 500;

        var mask = new Uint8Array(w * h);
        for (var p = 0; p < w * h; p++) {
          var r = src[p * 4] / 255;
          var g = src[p * 4 + 1] / 255;
          var b = src[p * 4 + 2] / 255;
          var mx = Math.max(r, g, b);
          var mn = Math.min(r, g, b);
          var diff = mx - mn;
          var hue = 0;
          if (diff > 0) {
            if (mx === r) hue = 60 * (((g - b) / diff) % 6);
            else if (mx === g) hue = 60 * ((b - r) / diff + 2);
            else hue = 60 * ((r - g) / diff + 4);
            if (hue < 0) hue += 360;
          }
          var oh = Math.round(hue / 2);
          var os = Math.round((mx === 0 ? 0 : diff / mx) * 255);
          var ov = Math.round(mx * 255);
          var hit = oh >= hMin && oh <= hMax && os >= sMin && os <= sMax && ov >= vMin && ov <= vMax;
          mask[p] = hit ? 1 : 0;
          if (mode === "hsv") {
            var mv = hit ? 255 : 0;
            dst[p * 4] = dst[p * 4 + 1] = dst[p * 4 + 2] = mv;
            dst[p * 4 + 3] = 255;
          }
        }

        if (mode === "hsv") {
          ctx.putImageData(out, 0, 0);
          return;
        }

        ctx.putImageData(samplePixels, 0, 0);
        var imgData = ctx.getImageData(0, 0, w, h);
        var data = imgData.data;
        var minX = w, minY = h, maxX = 0, maxY = 0, area = 0;
        for (var cy = 1; cy < h - 1; cy++) {
          for (var cx = 1; cx < w - 1; cx++) {
            var k = cy * w + cx;
            if (!mask[k]) continue;
            area++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            if (!mask[k - 1] || !mask[k + 1] || !mask[k - w] || !mask[k + w]) {
              data[k * 4] = 34; data[k * 4 + 1] = 197; data[k * 4 + 2] = 94;
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
        if (area >= minArea && maxX > minX && maxY > minY) {
          var bw = maxX - minX;
          var bh = maxY - minY;
          var centerX = Math.round(minX + bw / 2);
          var centerY = Math.round(minY + bh / 2);
          ctx.strokeStyle = "#3B82F6";
          ctx.lineWidth = 2;
          ctx.strokeRect(minX, minY, bw, bh);
          ctx.fillStyle = "#EF4444";
          ctx.beginPath();
          ctx.arc(centerX, centerY, 4, 0, Math.PI * 2);
          ctx.fill();
          var coordLabel = "(" + centerX + ", " + centerY + ")";
          ctx.font = "12px ui-monospace, Consolas, monospace";
          var tw = ctx.measureText(coordLabel).width;
          ctx.fillStyle = "rgba(16, 17, 18, 0.78)";
          ctx.fillRect(centerX + 7, centerY - 11, tw + 10, 18);
          ctx.fillStyle = "#FCA5A5";
          ctx.fillText(coordLabel, centerX + 12, centerY + 2);
        }
      }

      sampleSrcImg.addEventListener("load", function () {
        if (sourceKind === "sample") renderSampleCanvas();
      });

      function setSource(kind) {
        sourceKind = kind === "sample" ? "sample" : "phone";
        srcPhoneBtn.classList.toggle("is-selected", sourceKind === "phone");
        srcSampleBtn.classList.toggle("is-selected", sourceKind === "sample");
        srcSampleBtn.classList.toggle("is-selected-sample", sourceKind === "sample");
        srcTag.textContent = sourceKind === "phone" ? "MJPEG" : "SAMPLE";

        if (sourceKind === "sample") {
          stopFrameLoop();
          standby.hidden = true;
          frameWrap.hidden = false;
          frameWrap.classList.remove("is-stale");
          frameImg.hidden = true;
          sampleCanvas.hidden = false;
          hudSource.textContent = bi("本地示例图 · 非实时设备", "Local Sample · Offline");
          hudSource.className = "lab-hud-chip lab-hud-chip--warn";
          hudRes.textContent = bi("640 × 465 (示例)", "640 × 465 (sample)");
          hudState.textContent = bi("离线演练", "Sample Mode");
          hudState.className = "lab-hud-chip lab-hud-chip--warn";
          hudFps.textContent = bi("非实时流", "Static image");
          bottomStatus.textContent = bi("本地示例图演练（非实时设备）", "Local sample practice (no live phone)");
          renderMetrics(null, { connected: false });
          renderSampleCanvas();
          logLine("info", "lab", bi("已切换至本地示例图（jade-study.jpg，非实时设备）", "Switched to local sample image (jade-study.jpg, offline)"));
        } else {
          lastFrameNumber = null;
          sampleCanvas.hidden = true;
          hudSource.textContent = bi("真实手机流 · 本地服务解析", "Live Phone Stream · Local Server");
          hudSource.className = "lab-hud-chip";
          renderStatus(lastStatus || { connected: false, state: "disconnected" });
          scheduleNextFrame(0);
          logLine("info", "lab", bi("已切换至真实手机 MJPEG 流", "Switched to live phone MJPEG stream"));
        }
      }

      srcPhoneBtn.addEventListener("click", function () { setSource("phone"); });
      srcSampleBtn.addEventListener("click", function () { setSource("sample"); });
      standbyUseSample.addEventListener("click", function () { setSource("sample"); });
      standbyFocusIp.addEventListener("click", function () {
        if (layout.leftCollapsed) {
          layout.leftCollapsed = false;
          applyDockState();
          persistLayout(layout);
        }
        hostInput.focus();
      });

      zoomFitBtn.addEventListener("click", function () {
        viewport.classList.remove("is-actual-size");
        zoomFitBtn.classList.add("is-active");
        zoomFitBtn.setAttribute("aria-pressed", "true");
        zoom1xBtn.classList.remove("is-active");
        zoom1xBtn.setAttribute("aria-pressed", "false");
      });
      zoom1xBtn.addEventListener("click", function () {
        viewport.classList.add("is-actual-size");
        zoom1xBtn.classList.add("is-active");
        zoom1xBtn.setAttribute("aria-pressed", "true");
        zoomFitBtn.classList.remove("is-active");
        zoomFitBtn.setAttribute("aria-pressed", "false");
      });
      gridBtn.addEventListener("click", function () {
        var on = viewport.classList.toggle("has-grid");
        gridBtn.classList.toggle("is-active", on);
        gridBtn.setAttribute("aria-pressed", String(on));
      });
      function togglePause() {
        paused = !paused;
        pauseBtn.innerHTML = (paused ? ico("play", 12) : ico("pause", 12)) + " <span>" + esc(paused ? bi("继续", "Resume") : bi("暂停", "Pause")) + "</span>";
        if (sourceKind === "phone" && lastStatus && lastStatus.connected) {
          hudState.textContent = paused ? bi("已暂停预览", "Paused") : (lastStatus.frame_stale ? bi("画面中断", "Stalled") : bi("推流中", "Streaming"));
        }
        if (paused) {
          stopFrameLoop();
        } else {
          lastFrameNumber = null;
          scheduleNextFrame(0);
        }
        logLine("info", "lab", paused ? bi("视口帧刷新已暂停", "Viewport frame refresh paused") : bi("视口帧刷新已恢复", "Viewport frame refresh resumed"));
      }
      pauseBtn.addEventListener("click", togglePause);

      viewport.addEventListener("contextmenu", function (event) {
        if (!PVL.showContextMenu) return;
        event.preventDefault();
        var connected = Boolean(lastStatus && lastStatus.connected);
        PVL.showContextMenu(event.clientX, event.clientY, [
          { label: bi("适应视口大小", "Fit to Viewport"), action: function () { zoomFitBtn.click(); } },
          { label: bi("原始 1:1 比例", "Actual Size (1:1)"), action: function () { zoom1xBtn.click(); } },
          { label: viewport.classList.contains("has-grid") ? bi("隐藏参考网格", "Hide Grid Overlay") : bi("显示参考网格", "Show Grid Overlay"), action: function () { gridBtn.click(); } },
          { sep: true },
          { label: paused ? bi("继续帧刷新", "Resume Feed") : bi("暂停帧刷新", "Pause Feed"), shortcut: "Space", action: togglePause },
          { label: bi("保存原图截图", "Save Raw Snapshot"), shortcut: "S", disabled: !connected || (lastStatus && lastStatus.frame_stale), action: function () { snapshotBtn.click(); } },
          { sep: true },
          { label: sourceKind === "sample" ? bi("切回真实手机流", "Switch to Phone Stream") : bi("加载本地示例图", "Load Sample Image"), action: function () { setSource(sourceKind === "sample" ? "phone" : "sample"); } },
          { label: bi("恢复默认面板布局", "Reset Panel Layout"), action: function () { resetLayoutBtn.click(); } },
        ]);
      });

      function setMetric(key, html) {
        if (metricNodes[key]) metricNodes[key].innerHTML = html;
      }

      function renderMetrics(metrics, status) {
        var connected = Boolean(status && status.connected && sourceKind === "phone");
        if (!connected) {
          Object.keys(metricNodes).forEach(function (k) {
            setMetric(k, PVL.metricValue(null, "", unavail));
          });
          if (sourceKind === "phone") {
            hudRes.textContent = "—";
            hudFps.textContent = "RX — fps";
          }
          return;
        }
        var m = metrics || {};
        setMetric("phone", PVL.metricValue(m.phone_capture_fps, " fps", unavail));
        setMetric("receive", PVL.metricValue(m.pc_receive_fps, " fps", unavail));
        setMetric("display", PVL.metricValue(m.pc_display_fps, " fps", unavail));
        setMetric("dropped", m.dropped_frames !== null && m.dropped_frames !== undefined
          ? (esc(String(m.dropped_frames)) + " / " + esc(String(m.invalid_frames || 0)) + " " + esc(bi("帧", "frames")))
          : PVL.metricValue(null, "", unavail));
        var kb = m.average_jpeg_bytes ? Number((m.average_jpeg_bytes / 1024).toFixed(1)) : null;
        setMetric("bandwidth", m.bandwidth_mbps !== null && m.bandwidth_mbps !== undefined
          ? (PVL.metricValue(m.bandwidth_mbps, " Mbps", unavail) + (kb !== null ? (" · " + kb + " KB") : ""))
          : PVL.metricValue(null, "", unavail));
        setMetric("resolution", PVL.metricValue(m.resolution || null, "", unavail));
        hudRes.textContent = m.resolution || "—";
        hudFps.textContent = "RX " + (m.pc_receive_fps !== null && m.pc_receive_fps !== undefined ? m.pc_receive_fps : "—") + " fps";
      }

      function showPhoneStandby(kind) {
        if (sourceKind !== "phone") return;
        frameWrap.classList.remove("is-stale");
        if (kind === "not_connected" || kind === "never_streamed") {
          frameWrap.hidden = true;
          frameImg.hidden = true;
          standby.hidden = false;
          if (kind === "not_connected") {
            standbyTitle.textContent = bi("等待旧手机视频流接入", "Waiting for Phone Video Stream");
            standbyDesc.textContent = bi(
              "在左侧填写手机局域网 IP（默认端口 8080）建立推流会话；手边没有手机时，可加载内置本地示例图体验 5 种视觉模式与实时调参。",
              "Enter your phone's LAN IP on the left (default port 8080) to start streaming—or load the built-in sample image to try all 5 OpenCV modes and sliders offline."
            );
          } else {
            standbyTitle.textContent = bi("已握手，等待第一帧画面", "Connected — Waiting for First Frame");
            standbyDesc.textContent = bi(
              "主机已收到手机 /ping 应答，尚未解析出有效 JPEG 帧。请确认手机 App 已点击“开始推流”。",
              "Host received /ping from the phone, but no JPEG frame has arrived yet. Verify Start Streaming is active in the Android app."
            );
          }
          return;
        }
        if (everHadFrame) {
          standby.hidden = true;
          frameWrap.hidden = false;
          frameImg.hidden = false;
          frameWrap.classList.add("is-stale");
        } else {
          frameWrap.hidden = true;
          standby.hidden = false;
          standbyTitle.textContent = kind === "reconnecting" ? bi("正在自动重连…", "Reconnecting automatically…") : bi("视频流已中断", "Video Stream Interrupted");
          standbyDesc.textContent = bi(
            "长时间未收到新帧。请确认手机 App 仍处于前台推流，然后点击左侧“重连”。",
            "No fresh frames received recently. Keep the Android app in the foreground and click Retry on the left."
          );
        }
      }

      function showLiveStage() {
        if (sourceKind !== "phone") return;
        standby.hidden = true;
        frameWrap.hidden = false;
        frameWrap.classList.remove("is-stale");
        frameImg.hidden = false;
      }

      function revokeObjectUrl(url) {
        if (url && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        }
      }

      function resetDisconnectedMedia() {
        stopFrameLoop();
        frameRequestSeq++;
        frameInFlight = false;
        lastFrameNumber = null;
        lastVisionVersion = null;
        lastGoodUrl = "";
        everHadFrame = false;
        displayedPending = 0;
        if (displayedTimer) {
          clearTimeout(displayedTimer);
          displayedTimer = null;
        }
        frameImg.onload = null;
        frameImg.onerror = null;
        frameImg.removeAttribute("src");
        if (activeObjectUrl) {
          revokeObjectUrl(activeObjectUrl);
          activeObjectUrl = "";
        }
        frameImg.hidden = true;
      }

      function renderStatus(status) {
        var d = status || { connected: false, state: "disconnected" };
        var connected = Boolean(d.connected);
        connectBtn.textContent = connected ? bi("重新连接", "Reconnect") : bi("连接", "Connect");
        disconnectBtn.disabled = !connected;
        reconnectBtn.disabled = !connected;

        srcPhoneDot.className = "status-dot";
        if (!connected) {
          statePill.className = "badge badge-neutral";
          statePill.textContent = bi("离线", "Offline");
          srcPhoneMeta.textContent = bi("离线", "Offline");
          snapshotBtn.disabled = true;
          snapshotReason.textContent = bi("离线状态：没有实时画面可截图。", "Offline: no live frame available for snapshots.");
          if (sourceKind === "phone") {
            resetDisconnectedMedia();
            hudState.textContent = bi("离线", "Offline");
            hudState.className = "lab-hud-chip";
            bottomStatus.textContent = bi("设备离线", "Device offline");
            showPhoneStandby("not_connected");
            renderMetrics(null, d);
          }
          renderDiag(d);
          return;
        }

        srcPhoneMeta.textContent = (d.device || "Android") + " · " + (d.host || "");
        if (d.state === "Streaming") {
          var stale = Boolean(d.frame_stale);
          statePill.className = "badge " + (stale ? "badge-warning" : "badge-success");
          statePill.textContent = stale ? bi("画面中断", "Stalled") : bi("推流中", "Streaming");
          srcPhoneDot.classList.add(stale ? "status-dot--amber" : "status-dot--green");
          snapshotBtn.disabled = stale;
          snapshotReason.textContent = stale
            ? bi("当前无新帧，暂不可截图。", "No fresh frames available for snapshot right now.")
            : bi("点击截图（S）将保存手机原始画面（不叠加滤镜）。", "Press Snapshot (S) to save the raw phone frame without overlays.");
          if (sourceKind === "phone") {
            hudState.textContent = paused ? bi("已暂停预览", "Paused") : (stale ? bi("画面中断", "Stalled") : bi("推流中", "Streaming"));
            hudState.className = "lab-hud-chip " + (stale ? "lab-hud-chip--warn" : "lab-hud-chip--live");
            bottomStatus.textContent = stale
              ? (bi("画面中断 · 帧龄 ", "Stalled · Age ") + d.frame_age_seconds + "s")
              : ((d.device || bi("手机", "Phone")) + " · " + d.host + ":" + d.port);
            if (stale) showPhoneStandby("interrupted");
            else if (!everHadFrame) showPhoneStandby("never_streamed");
            else showLiveStage();
            scheduleNextFrame();
          }
        } else if (d.state === "Error") {
          statePill.className = "badge badge-danger";
          statePill.textContent = bi("连接异常", "Error");
          srcPhoneDot.classList.add("status-dot--red");
          snapshotBtn.disabled = true;
          snapshotReason.textContent = bi("连接异常：", "Connection error: ") + (d.last_error || bi("请重新连接", "Please reconnect"));
          if (sourceKind === "phone") {
            hudState.textContent = bi("连接异常", "Error");
            hudState.className = "lab-hud-chip lab-hud-chip--warn";
            bottomStatus.textContent = bi("连接异常", "Connection error");
            showPhoneStandby("interrupted");
          }
        } else {
          var sLabel = trState(d.state, d.state_label);
          statePill.className = "badge badge-warning";
          statePill.textContent = sLabel;
          srcPhoneDot.classList.add("status-dot--amber");
          snapshotBtn.disabled = true;
          snapshotReason.textContent = bi("连接尚未就绪，等待进入推流态。", "Connection not ready yet; waiting for streaming state.");
          if (sourceKind === "phone") {
            hudState.textContent = sLabel;
            hudState.className = "lab-hud-chip lab-hud-chip--warn";
            bottomStatus.textContent = sLabel;
            showPhoneStandby("reconnecting");
          }
        }
        renderDiag(d);
      }

      function renderVisionState(state) {
        currentVision = state || currentVision;
        var modes = currentVision.modes || [];
        if (modes.length) {
          modeSegment.innerHTML = modes.map(function (m, idx) {
            var active = m.id === currentVision.mode;
            var fullLabel = trMode(m.id, m.label);
            var shortLabel = bi(
              m.label.replace(" 边缘", "").replace(" 颜色", ""),
              m.label_en || fullLabel
            );
            return '<button type="button" class="' + (active ? "is-active" : "") + '" ' +
              'data-mode="' + esc(m.id) + '" aria-pressed="' + String(active) + '" title="' + esc(fullLabel) + " (" + esc(bi("按键 ", "Key ")) + (idx + 1) + ')">' +
              '<span class="rp-seg-key">' + (idx + 1) + "</span>" + esc(shortLabel) + "</button>";
          }).join("");
        }

        var label = trMode(currentVision.mode, currentVision.mode_label || "原始");
        modeBadge.textContent = label;
        modeBadge.className = "badge " + (currentVision.mode === "original" ? "badge-neutral" : "badge-info");
        hudMode.textContent = label;
        modeHint.textContent = trHint(currentVision.mode, currentVision.hint || "");
        contourLegend.hidden = currentVision.mode !== "contour";

        var params = currentVision.params || [];
        resetParamsBtn.disabled = !params.length;
        if (!params.length) {
          paramsBox.innerHTML = '<p class="field-hint">' + esc(bi("当前模式无额外阈值参数；切至 Canny / HSV / 轮廓将展示对应实时调节滑块。", "This mode has no adjustable thresholds. Switch to Canny, HSV, or Contours to inspect live sliders.")) + "</p>";
        } else {
          params.forEach(function (p) { localParams[p.key] = p.value; });
          paramsBox.innerHTML = params.map(function (param) {
            var key = esc(param.key);
            return '<div class="field" data-param="' + key + '">' +
              '<div class="slider-row">' +
                '<label class="field-label" for="lab-param-' + key + '">' + esc(trParam(param.key, param.label)) + "</label>" +
                '<output class="field-value" id="lab-out-' + key + '" for="lab-param-' + key + '">' + esc(String(param.value)) + "</output>" +
                '<input class="slider" type="range" id="lab-param-' + key + '" min="' + esc(String(param.min)) +
                  '" max="' + esc(String(param.max)) + '" step="1" value="' + esc(String(param.value)) + '">' +
              "</div>" +
            "</div>";
          }).join("");
        }

        if (sourceKind === "sample") renderSampleCanvas();
      }

      async function loadVisionState() {
        try {
          renderVisionState(await PVL.api("/api/vision/state"));
        } catch (error) {
          modeHint.textContent = bi("加载视觉模式失败：", "Failed to load vision modes: ") + PVL.describeError(error).message;
        }
      }

      async function selectMode(modeId) {
        try {
          var st = await PVL.api("/api/vision/mode", { method: "POST", body: { mode: modeId } });
          renderVisionState(st);
          kickFrameRefresh();
          logLine("info", "vision", bi("切换视觉模式 → ", "Switched vision mode → ") + trMode(st.mode, st.mode_label || modeId));
        } catch (error) {
          PVL.toast(bi("切换模式失败：", "Failed to switch mode: ") + PVL.describeError(error).message, "danger");
          loadVisionState();
        }
      }

      function queueParams(key, value) {
        localParams[key] = value;
        pendingParams[key] = value;
        var out = root.querySelector("#lab-out-" + key);
        if (out) out.textContent = String(value);
        if (sourceKind === "sample") renderSampleCanvas();
        if (paramDebounce) clearTimeout(paramDebounce);
        paramDebounce = setTimeout(flushParams, PARAM_DEBOUNCE_MS);
      }

      async function flushParams() {
        if (destroyed) return;
        var body = pendingParams;
        pendingParams = {};
        if (!Object.keys(body).length) return;
        try {
          var st = await PVL.api("/api/vision/params", { method: "POST", body: { params: body } });
          (st.params || []).forEach(function (p) {
            localParams[p.key] = p.value;
            var input = root.querySelector("#lab-param-" + p.key);
            if (input && document.activeElement !== input) input.value = String(p.value);
            var out = root.querySelector("#lab-out-" + p.key);
            if (out) out.textContent = String(p.value);
          });
          kickFrameRefresh();
          logLine("info", "vision", bi("参数更新 ", "Updated params ") + JSON.stringify(body));
        } catch (error) {
          PVL.toast(bi("参数提交失败：", "Failed to update parameters: ") + PVL.describeError(error).message, "danger");
        }
      }

      resetParamsBtn.addEventListener("click", async function () {
        var params = currentVision.params || [];
        if (!params.length) return;
        var patch = {};
        params.forEach(function (p) {
          if (DEFAULT_VISION_PARAMS[p.key] !== undefined) {
            patch[p.key] = DEFAULT_VISION_PARAMS[p.key];
            localParams[p.key] = DEFAULT_VISION_PARAMS[p.key];
          }
        });
        try {
          var st = await PVL.api("/api/vision/params", { method: "POST", body: { params: patch } });
          renderVisionState(st);
          kickFrameRefresh();
          logLine("info", "vision", bi("已恢复当前模式默认参数", "Reset current mode parameters to defaults"));
          PVL.toast(bi("已恢复默认参数", "Parameters reset to defaults"), "info");
        } catch (error) {
          PVL.toast(bi("重置失败：", "Reset failed: ") + PVL.describeError(error).message, "danger");
        }
      });

      // ---- 低延迟串行连续刷新（按帧号短长轮询 + 零硬等待，杜绝并发堆积） ----
      function stopFrameLoop() {
        if (frameTimer) {
          clearTimeout(frameTimer);
          frameTimer = null;
        }
        if (frameRaf && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(frameRaf);
          frameRaf = null;
        }
        if (frameAbort) {
          try { frameAbort.abort(); } catch (e) { /* ignore */ }
          frameAbort = null;
        }
        frameInFlight = false;
      }

      function kickFrameRefresh() {
        lastVisionVersion = null;
        if (destroyed || paused || sourceKind !== "phone" || !lastStatus || !lastStatus.connected) return;
        if (frameAbort) {
          frameRequestSeq++;
          stopFrameLoop();
          scheduleNextFrame(0);
        }
      }

      function scheduleNextFrame(delayMs) {
        if (destroyed || paused || sourceKind !== "phone" || !lastStatus || !lastStatus.connected) return;
        if (frameInFlight || frameTimer || frameRaf) return;
        var wait = typeof delayMs === "number" ? delayMs : 0;
        if (wait <= 0 && typeof requestAnimationFrame === "function") {
          frameRaf = requestAnimationFrame(function () {
            frameRaf = null;
            pullSingleFrame();
          });
          return;
        }
        frameTimer = setTimeout(function () {
          frameTimer = null;
          pullSingleFrame();
        }, Math.max(0, wait));
      }

      function buildFrameUrl(useLongPoll) {
        var qs = "quality=" + FRAME_QUALITY;
        if (useLongPoll && lastFrameNumber !== null) {
          qs += "&after=" + encodeURIComponent(String(lastFrameNumber)) + "&wait=" + FRAME_WAIT_MS;
          if (lastVisionVersion !== null) {
            qs += "&v=" + encodeURIComponent(String(lastVisionVersion));
          }
        } else {
          qs += "&t=" + Date.now();
        }
        return "/api/vision/frame?" + qs;
      }

      function pullSingleFrame() {
        if (destroyed || paused || sourceKind !== "phone" || !lastStatus || !lastStatus.connected || frameInFlight) return;
        frameInFlight = true;
        var seq = ++frameRequestSeq;

        var canStreamFetch = typeof fetch === "function" &&
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function";

        if (!canStreamFetch) {
          var fallbackUrl = buildFrameUrl(false);
          frameImg.onload = function () {
            frameInFlight = false;
            if (destroyed || seq !== frameRequestSeq || sourceKind !== "phone") return;
            lastGoodUrl = fallbackUrl;
            everHadFrame = true;
            showLiveStage();
            notifyDisplayed();
            scheduleNextFrame(16);
          };
          frameImg.onerror = function () {
            frameInFlight = false;
            if (destroyed || seq !== frameRequestSeq) return;
            if (lastGoodUrl && frameImg.getAttribute("src") !== lastGoodUrl) {
              frameImg.src = lastGoodUrl;
            } else if (!lastGoodUrl) {
              frameImg.removeAttribute("src");
            }
            frameImg.hidden = !lastGoodUrl;
            scheduleNextFrame(FRAME_ERROR_BACKOFF_MS);
          };
          frameImg.src = fallbackUrl;
          return;
        }

        var controller = typeof AbortController === "function" ? new AbortController() : null;
        frameAbort = controller;
        var url = buildFrameUrl(true);

        fetch(url, {
          cache: "no-store",
          signal: controller ? controller.signal : undefined,
        }).then(function (resp) {
          if (destroyed || seq !== frameRequestSeq || sourceKind !== "phone") {
            frameInFlight = false;
            return null;
          }
          if (resp.status === 204) {
            frameAbort = null;
            frameInFlight = false;
            scheduleNextFrame(0);
            return null;
          }
          if (!resp.ok) {
            throw new Error("HTTP " + resp.status);
          }
          var nextNum = resp.headers && resp.headers.get("X-Frame-Number");
          var nextVer = resp.headers && resp.headers.get("X-Vision-Version");
          return resp.blob().then(function (blob) {
            return { blob: blob, num: nextNum, ver: nextVer };
          });
        }).then(function (payload) {
          if (!payload) return;
          if (destroyed || seq !== frameRequestSeq || sourceKind !== "phone") {
            frameInFlight = false;
            return;
          }
          frameAbort = null;
          if (payload.num !== null && payload.num !== undefined && payload.num !== "") {
            var parsedNum = parseInt(payload.num, 10);
            if (!isNaN(parsedNum)) lastFrameNumber = parsedNum;
          }
          if (payload.ver !== null && payload.ver !== undefined && payload.ver !== "") {
            var parsedVer = parseInt(payload.ver, 10);
            if (!isNaN(parsedVer)) lastVisionVersion = parsedVer;
          }
          var blobUrl = URL.createObjectURL(payload.blob);
          var prevUrl = activeObjectUrl;
          frameImg.onload = function () {
            frameInFlight = false;
            if (destroyed || seq !== frameRequestSeq || sourceKind !== "phone") {
              revokeObjectUrl(blobUrl);
              return;
            }
            if (prevUrl && prevUrl !== blobUrl) revokeObjectUrl(prevUrl);
            activeObjectUrl = blobUrl;
            lastGoodUrl = blobUrl;
            everHadFrame = true;
            showLiveStage();
            notifyDisplayed();
            scheduleNextFrame(0);
          };
          frameImg.onerror = function () {
            frameInFlight = false;
            revokeObjectUrl(blobUrl);
            if (destroyed || seq !== frameRequestSeq) return;
            scheduleNextFrame(FRAME_ERROR_BACKOFF_MS);
          };
          frameImg.src = blobUrl;
        }).catch(function (err) {
          frameAbort = null;
          frameInFlight = false;
          if (destroyed || seq !== frameRequestSeq || sourceKind !== "phone") return;
          if (err && err.name === "AbortError") return;
          if (!lastGoodUrl) {
            frameImg.removeAttribute("src");
            frameImg.hidden = true;
          }
          scheduleNextFrame(FRAME_ERROR_BACKOFF_MS);
        });
      }

      function flushDisplayedCount() {
        displayedTimer = null;
        if (destroyed || displayedPending <= 0) return;
        var batch = Math.min(120, displayedPending);
        displayedPending = 0;
        PVL.api("/api/vision/displayed", { method: "POST", body: { count: batch } }).catch(function () {});
      }

      function notifyDisplayed() {
        displayedPending += 1;
        if (!displayedTimer) {
          displayedTimer = setTimeout(flushDisplayedCount, DISPLAYED_FLUSH_MS);
        }
      }

      async function pollStatus() {
        if (destroyed || statusInFlight) return;
        statusInFlight = true;
        try {
          lastStatus = await PVL.api("/api/device/status");
          if (destroyed) return;
          renderStatus(lastStatus);
          if (lastStatus && lastStatus.connected && sourceKind === "phone") {
            try {
              renderMetrics(await PVL.api("/api/vision/metrics"), lastStatus);
            } catch (error) {
              renderMetrics(null, lastStatus);
            }
          }
        } catch (error) {
          // 忽略偶发读取抖动
        } finally {
          statusInFlight = false;
        }
      }

      function loadWorkspaceResources() {
        PVL.api("/api/datasets/current").then(function (cur) {
          if (destroyed) return;
          var cnt = (cur.classes || []).length;
          resDataset.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("当前打开", "Opened")) + '</span><span class="wb-kv__v">' + esc(cur.name) + "</span></div>" +
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("类别 / 样本", "Classes / Samples")) + '</span><span class="wb-kv__v">' + cnt + " " + esc(bi("类", "cls")) + " · " + (cur.total_samples || 0) + " " + esc(bi("张", "img")) + "</span></div>";
          gotoReason.textContent = cnt
            ? bi("点击采集将进入数据集 " + cur.name + "（" + cnt + " 类）。", "Clicking Capture opens dataset " + cur.name + " (" + cnt + " classes).")
            : bi("数据集 " + cur.name + " 尚无类别，请先添加至少 2 个类别。", "Dataset " + cur.name + " has no classes yet; add at least 2 classes first.");
        }).catch(function () {
          if (destroyed) return;
          resDataset.innerHTML = '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("当前打开", "Opened")) + '</span><span class="wb-kv__v" style="color:var(--text-secondary)">' + esc(bi("未打开", "None")) + "</span></div>";
          gotoReason.textContent = bi("尚未打开数据集：前往数据集工作区创建后即可开始采集。", "No dataset opened yet: create or open one in Dataset Workspace to start capturing.");
        });

        PVL.api("/api/train/last-run").then(function (lr) {
          if (destroyed) return;
          var hasPkg = Boolean(lr && lr.export_state === "done" && lr.export_result && lr.export_result.package_path);
          resModel.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("分类模型包", "Classifier Bundle")) + '</span><span class="wb-kv__v">' +
              (hasPkg ? '<span style="color:var(--status-green)">' + esc(bi("已导出 TFLite", "TFLite Exported")) + "</span>" : '<span style="color:var(--text-secondary)">' + esc(bi("尚未导出", "Not exported")) + "</span>") + "</span></div>" +
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("目标检测", "Object Detection")) + '</span><span class="wb-kv__v" style="color:var(--text-secondary)">' + esc(bi("未接入", "Not included")) + "</span></div>";
        }).catch(function () {
          if (destroyed) return;
          resModel.innerHTML = '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("状态", "Status")) + '</span><span class="wb-kv__v">—</span></div>';
        });
      }

      modeSegment.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-mode]");
        if (!btn) return;
        selectMode(btn.getAttribute("data-mode"));
      });

      paramsBox.addEventListener("input", function (event) {
        var input = event.target;
        if (!input || input.type !== "range") return;
        var field = input.closest("[data-param]");
        if (!field) return;
        queueParams(field.getAttribute("data-param"), parseInt(input.value, 10));
      });

      connectBtn.addEventListener("click", async function () {
        var host = hostInput.value.trim();
        var port = parseInt(portInput.value.trim() || "8080", 10);
        connectError.hidden = true;
        if (!host) {
          connectError.hidden = false;
          connectError.textContent = bi("请填写手机 IP 地址", "Please enter the phone's IP address");
          hostInput.focus();
          return;
        }
        if (!(port >= 1 && port <= 65535)) {
          connectError.hidden = false;
          connectError.textContent = bi("端口必须在 1–65535 之间", "Port must be between 1 and 65535");
          portInput.focus();
          return;
        }
        connectBtn.disabled = true;
        connectBtn.textContent = bi("握手中…", "Connecting…");
        logLine("info", "device", bi("正在请求 /ping 握手 ", "Sending /ping handshake to ") + host + ":" + port + " …");
        try {
          lastStatus = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
          if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
          if (sourceKind !== "phone") setSource("phone");
          logLine("ok", "device", bi("已建立流会话 ", "Established stream session ") + host + ":" + port + " (" + (lastStatus.device || "Android") + ")");
          PVL.toast(bi("已连接 ", "Connected ") + host + ":" + port, "success");
          PVL.refreshGlobalStatus();
          renderStatus(lastStatus);
          loadVisionState();
        } catch (error) {
          var info = PVL.describeError(error);
          connectError.hidden = false;
          connectError.textContent = info.message;
          logLine("error", "device", bi("连接失败: ", "Connection failed: ") + info.message);
          PVL.toast(bi("连接失败：", "Connection failed: ") + info.message, "danger");
        } finally {
          if (!destroyed) {
            connectBtn.disabled = false;
            connectBtn.textContent = lastStatus && lastStatus.connected ? bi("重新连接", "Reconnect") : bi("连接", "Connect");
          }
        }
      });

      disconnectBtn.addEventListener("click", async function () {
        try {
          await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
          lastStatus = { connected: false, state: "disconnected", state_label: "未连接" };
          resetDisconnectedMedia();
          logLine("info", "device", bi("已断开手机推流会话，已清零过期遥测", "Disconnected phone stream and cleared stale telemetry"));
          PVL.toast(bi("已断开手机", "Phone disconnected"), "info");
          PVL.refreshGlobalStatus();
          renderStatus(lastStatus);
          renderMetrics(null, lastStatus);
        } catch (error) {
          PVL.toast(bi("断开失败：", "Disconnect failed: ") + PVL.describeError(error).message, "danger");
        }
      });

      reconnectBtn.addEventListener("click", async function () {
        reconnectBtn.disabled = true;
        logLine("info", "device", bi("已发起重新连接请求…", "Reconnect requested…"));
        try {
          lastStatus = await PVL.api("/api/device/reconnect", { method: "POST", body: {} });
          PVL.toast(bi("已请求重新连接", "Reconnect initiated"), "info");
          renderStatus(lastStatus);
        } catch (error) {
          logLine("error", "device", bi("重连失败: ", "Reconnect failed: ") + PVL.describeError(error).message);
          PVL.toast(bi("重连失败：", "Reconnect failed: ") + PVL.describeError(error).message, "danger");
          reconnectBtn.disabled = !(lastStatus && lastStatus.connected);
        }
      });

      snapshotBtn.addEventListener("click", function () {
        var link = document.createElement("a");
        link.href = "/api/vision/snapshot?t=" + Date.now();
        link.download = "continuum-snapshot-" + new Date().toISOString().replace(/[:.]/g, "-") + ".jpg";
        document.body.appendChild(link);
        link.click();
        link.remove();
        logLine("ok", "vision", bi("已导出原始分辨率截图", "Saved raw-resolution snapshot"));
        PVL.toast(bi("已保存原始画面截图", "Raw frame snapshot saved"), "success");
      });

      function onLabKeydown(event) {
        if (destroyed || event.isComposing || event.keyCode === 229) return;
        if (PVL.isCommandPaletteOpen && PVL.isCommandPaletteOpen()) return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (PVL.isEditableElement && PVL.isEditableElement(event.target)) return;
        var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;

        var modes = ["original", "gray", "canny", "hsv", "contour"];
        if (/^[1-5]$/.test(event.key)) {
          event.preventDefault();
          selectMode(modes[parseInt(event.key, 10) - 1]);
          return;
        }
        if (event.key === " ") {
          event.preventDefault();
          togglePause();
          return;
        }
        if (event.key.toLowerCase() === "s" && !snapshotBtn.disabled) {
          event.preventDefault();
          snapshotBtn.click();
          return;
        }
        if (event.key.toLowerCase() === "r" && !reconnectBtn.disabled) {
          event.preventDefault();
          reconnectBtn.click();
        }
      }
      document.addEventListener("keydown", onLabKeydown);

      applyDockState();
      renderLogs();
      renderMetrics(null, null);
      renderStatus({ connected: false, state: "disconnected" });
      loadVisionState();
      loadWorkspaceResources();
      pollStatus();
      statusTimer = setInterval(pollStatus, STATUS_INTERVAL_MS);

      return function cleanup() {
        destroyed = true;
        stopFrameLoop();
        if (displayedTimer) { clearTimeout(displayedTimer); displayedTimer = null; }
        displayedPending = 0;
        if (activeDragCleanup) { try { activeDragCleanup(); } catch (e) { /* ignore */ } }
        if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
        if (paramDebounce) { clearTimeout(paramDebounce); paramDebounce = null; }
        if (resizeDebounce) { clearTimeout(resizeDebounce); resizeDebounce = null; }
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener("resize", onWindowResize);
        }
        document.removeEventListener("keydown", onLabKeydown);
        document.removeEventListener("pvl:log", onLogUpdate);
        document.removeEventListener("pvl:log-clear", onLogUpdate);
        frameImg.onload = null;
        frameImg.onerror = null;
        frameImg.removeAttribute("src");
        if (activeObjectUrl) {
          revokeObjectUrl(activeObjectUrl);
          activeObjectUrl = "";
        }
        frameInFlight = false;
      };
    },
  };
})();

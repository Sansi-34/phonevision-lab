/**
 * RePhone AI — 视觉实验室 IDE (#/lab) · Phase 3.1 精修与工程加固版
 *
 * 视觉与产品精修：
 *   - 中央画布绝对视觉优先：默认收起底部日志面板（保留 30px 实时状态条与最新日志预览），
 *     默认左侧 224px / 右侧 268px，并随窗口缩放自动保护中央画布最小宽度；
 *   - RePhone AI 光学取景空状态：极简取景角标 + 手机(:8080) → 本地 OpenCV 链路示意；
 *   - 本地示例图与真实手机流三重清晰区分，绝不伪造目标检测框或端侧推理数据；
 *   - 拖拽使用 requestAnimationFrame 零卡顿，支持异常尺寸自动恢复与一键重置默认布局。
 *
 * 工程加固：
 *   - 串行帧调度（frameInFlight 锁 + setTimeout），杜绝重复并发视频请求；
 *   - 主动断开设备时立即重置帧缓存与遥测表，零过期数据残留；
 *   - 路由离开 cleanup 彻底释放定时器、resize/keydown/log/拖拽监听与图片句柄；
 *   - 快捷键严格避让输入框、IME 合成期、命令面板及浏览器修饰快捷键。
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

      root.innerHTML =
        '<div class="lab-ide" id="lab-ide" style="--lab-left-w:' + layout.leftWidth + "px;--lab-right-w:" + layout.rightWidth + "px;--lab-bottom-h:" + layout.bottomHeight + 'px">' +

          // ---- 1. 顶部工具栏 (40px) ---- //
          '<div class="lab-toolbar">' +
            '<div class="lab-toolbar__group">' +
              '<button class="rp-icon-btn' + (layout.leftCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-left" title="折叠 / 展开左侧资源栏" aria-pressed="' + String(!layout.leftCollapsed) + '">' + ico("panelLeft", 15) + "</button>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<div class="rp-segmented" id="lab-mode-segment" role="group" aria-label="视觉处理模式">' +
                '<button type="button" class="is-active" data-mode="original" aria-pressed="true"><span class="rp-seg-key">1</span>原始</button>' +
                '<button type="button" data-mode="gray" aria-pressed="false"><span class="rp-seg-key">2</span>灰度</button>' +
                '<button type="button" data-mode="canny" aria-pressed="false"><span class="rp-seg-key">3</span>Canny</button>' +
                '<button type="button" data-mode="hsv" aria-pressed="false"><span class="rp-seg-key">4</span>HSV</button>' +
                '<button type="button" data-mode="contour" aria-pressed="false"><span class="rp-seg-key">5</span>轮廓</button>' +
              "</div>" +
            "</div>" +

            '<div class="lab-toolbar__group">' +
              '<div class="rp-segmented" role="group" aria-label="画面缩放">' +
                '<button type="button" id="lab-zoom-fit" class="is-active" aria-pressed="true" title="适应视口">适应</button>' +
                '<button type="button" id="lab-zoom-1x" aria-pressed="false" title="原始像素 1:1">1:1</button>' +
              "</div>" +
              '<button class="rp-icon-btn" type="button" id="lab-grid-btn" title="切换取景参考网格" aria-pressed="false">' + ico("grid", 14) + "</button>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<button class="btn btn-secondary btn-xs" type="button" id="lab-pause-btn" title="暂停 / 继续画面刷新 (Space)">' + ico("pause", 12) + " <span>暂停</span></button>" +
              '<button class="btn btn-secondary btn-xs" type="button" id="lab-snapshot-btn" disabled title="保存原始画面截图 (S)">' + ico("camera", 12) + " 截图</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/dataset" id="lab-goto-dataset" title="前往数据集工作区采集样本">' + ico("database", 12) + " 采集</a>" +
              '<span class="lab-toolbar__sep" aria-hidden="true"></span>' +
              '<button class="rp-icon-btn" type="button" id="lab-reset-layout-btn" title="恢复默认面板布局">' + ico("rotateCcw", 14) + "</button>" +
              '<button class="rp-icon-btn' + (layout.rightCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-right" title="折叠 / 展开右侧属性检查器" aria-pressed="' + String(!layout.rightCollapsed) + '">' + ico("panelRight", 15) + "</button>" +
              '<button class="rp-icon-btn' + (layout.bottomCollapsed ? "" : " is-active") + '" type="button" id="lab-toggle-bottom" title="折叠 / 展开底部日志与诊断面板" aria-pressed="' + String(!layout.bottomCollapsed) + '">' + ico("panelBottom", 15) + "</button>" +
            "</div>" +
          "</div>" +

          // ---- 2. 中部三区 ---- //
          '<div class="lab-middle" id="lab-middle">' +

            // 左侧：输入源与资源
            '<aside class="lab-dock lab-dock--left' + (layout.leftCollapsed ? " is-collapsed" : "") + '" id="lab-left-dock" aria-label="输入源与实验资源">' +
              '<div class="lab-dock__head">' +
                "<span>输入源与资源</span>" +
                '<a class="btn btn-ghost btn-xs" href="#/devices">设备页</a>' +
              "</div>" +
              '<div class="lab-dock__body">' +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>视频 / 图像输入源</span><span class="mono" id="lab-src-tag">MJPEG</span></div>' +
                  '<button class="lab-source-item is-selected" type="button" id="lab-src-phone" data-source="phone">' +
                    '<span class="lab-source-item__icon">' + ico("smartphone", 15) + "</span>" +
                    '<span class="lab-source-item__body">' +
                      '<span class="lab-source-item__name"><span>真实手机流</span><span class="status-dot" id="lab-src-phone-dot"></span></span>' +
                      '<span class="lab-source-item__meta mono" id="lab-src-phone-meta">离线</span>' +
                    "</span>" +
                  "</button>" +
                  '<button class="lab-source-item" type="button" id="lab-src-sample" data-source="sample">' +
                    '<span class="lab-source-item__icon">' + ico("image", 15) + "</span>" +
                    '<span class="lab-source-item__body">' +
                      '<span class="lab-source-item__name"><span>本地示例图</span><span class="badge badge-warning">非实时</span></span>' +
                      '<span class="lab-source-item__meta">jade-study.jpg · 离线滤波</span>' +
                    "</span>" +
                  "</button>" +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>手机连接</span><span class="badge badge-neutral" id="lab-state-pill">离线</span></div>' +
                  '<div class="wb-quick-form__row">' +
                    '<input class="field-input mono" id="lab-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.x.x" value="' + esc(initHost) + '" aria-label="手机 IP">' +
                    '<input class="field-input mono" id="lab-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(initPort) + '" aria-label="端口">' +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-xs grow" type="button" id="lab-connect-btn">连接</button>' +
                    '<button class="btn btn-secondary btn-xs" type="button" id="lab-reconnect-btn" disabled title="重新连接 (R)">重连</button>' +
                    '<button class="btn btn-ghost btn-xs" type="button" id="lab-disconnect-btn" disabled>断开</button>' +
                  "</div>" +
                  '<div class="banner banner-danger" id="lab-connect-error" hidden></div>' +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>关联数据集</span><a class="btn btn-ghost btn-xs" href="#/dataset">管理</a></div>' +
                  '<div class="wb-kv" id="lab-res-dataset">' +
                    '<div class="wb-kv__row"><span class="wb-kv__k">当前打开</span><span class="wb-kv__v">检测中…</span></div>' +
                  "</div>" +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>模型状态</span><a class="btn btn-ghost btn-xs" href="#/train">训练</a></div>' +
                  '<div class="wb-kv" id="lab-res-model">' +
                    '<div class="wb-kv__row"><span class="wb-kv__k">分类模型包</span><span class="wb-kv__v">读取中…</span></div>' +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</aside>" +

            '<div class="lab-resizer-v' + (layout.leftCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-left" role="separator" aria-orientation="vertical" aria-label="调整左侧面板宽度"></div>' +

            // 中央：绝对优先光学暗房视口
            '<section class="lab-viewport" id="lab-viewport" aria-label="视觉预览画布">' +
              '<div class="lab-viewport__hud-top">' +
                '<div class="lab-hud-cluster">' +
                  '<span class="lab-hud-chip" id="lab-hud-mode">原始</span>' +
                  '<span class="lab-hud-chip" id="lab-hud-source">真实手机流 · 本地服务解析</span>' +
                "</div>" +
                '<div class="lab-hud-cluster">' +
                  '<span class="lab-hud-chip" id="lab-hud-res">—</span>' +
                  '<span class="lab-hud-chip" id="lab-hud-state">离线</span>' +
                "</div>" +
              "</div>" +

              '<div class="lab-viewport__stage" id="lab-stage-area">' +
                '<div class="lab-frame-wrap" id="lab-frame-wrap" hidden>' +
                  '<img id="lab-frame" alt="手机摄像头实时画面" hidden>' +
                  '<canvas id="lab-sample-canvas" width="640" height="465" hidden aria-label="本地示例图像处理结果"></canvas>' +
                  '<img id="lab-sample-src" src="/assets/jade-study.jpg" alt="" hidden>' +
                  '<div class="lab-grid-overlay" aria-hidden="true"></div>' +
                "</div>" +

                // RePhone AI 精密光学取景空状态
                '<div class="lab-standby" id="lab-standby">' +
                  '<div class="lab-standby__diagram" aria-hidden="true">' +
                    '<div class="lab-standby__node">' + ico("smartphone", 20) + "<span>Android</span></div>" +
                    '<div class="lab-standby__link"><span>MJPEG :8080</span><span class="lab-standby__link-line"></span></div>' +
                    '<div class="lab-standby__node">' + ico("eye", 20) + "<span>OpenCV</span></div>" +
                  "</div>" +
                  '<div class="lab-standby__head" id="lab-standby-title">等待旧手机视频流接入</div>' +
                  '<p class="lab-standby__desc" id="lab-standby-desc">在左侧填写手机局域网 IP（默认端口 8080）建立推流会话；手边没有手机时，可加载内置本地示例图体验 5 种视觉模式与实时调参。</p>' +
                  '<div class="lab-standby__actions">' +
                    '<button class="btn btn-primary btn-sm" type="button" id="lab-standby-focus-ip">填写手机 IP 连接</button>' +
                    '<button class="btn btn-secondary btn-sm" type="button" id="lab-standby-use-sample">加载本地示例图</button>' +
                    '<a class="btn btn-ghost btn-sm" href="#/devices">设备管理</a>' +
                  "</div>" +
                "</div>" +
              "</div>" +

              '<div class="lab-viewport__hud-bottom">' +
                '<div class="lab-hud-cluster"><span class="lab-hud-chip" id="lab-hud-fps">RX — fps</span></div>' +
                '<div class="lab-hud-cluster"><span class="lab-hud-chip" id="lab-hud-hint">按键 1–5 切模式 · Space 暂停 · 右键画布菜单</span></div>' +
              "</div>" +
            "</section>" +

            '<div class="lab-resizer-v' + (layout.rightCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-right" role="separator" aria-orientation="vertical" aria-label="调整右侧面板宽度"></div>' +

            // 右侧：参数与实时遥测检查器（次级说明按需折叠）
            '<aside class="lab-dock lab-dock--right' + (layout.rightCollapsed ? " is-collapsed" : "") + '" id="lab-right-dock" aria-label="视觉参数与性能遥测">' +
              '<div class="lab-dock__head">' +
                "<span>参数与遥测</span>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-reset-params-btn" title="恢复当前模式默认参数">重置默认</button>' +
              "</div>" +
              '<div class="lab-dock__body">' +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>OpenCV 参数</span><span class="badge badge-neutral" id="lab-mode-badge">原始</span></div>' +
                  '<div class="stack stack--sm" id="lab-params"></div>' +
                  '<div class="lab-legend" id="lab-contour-legend" hidden>' +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#22C55E"></span>轮廓</span>' +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#3B82F6"></span>外接框</span>' +
                    '<span class="lab-legend__item"><span class="lab-legend__swatch" style="background:#EF4444"></span>质心</span>' +
                  "</div>" +
                  '<p class="field-hint" id="lab-mode-hint">正在读取模式说明…</p>' +
                "</div>" +

                '<div class="lab-panel-section">' +
                  '<div class="lab-panel-section__title"><span>传输遥测</span><a class="btn btn-ghost btn-xs" href="#/performance">性能分析</a></div>' +
                  '<div class="lab-telemetry-list">' +
                    '<div class="lab-telemetry-row" title="口径：手机 /ping 自报采集帧率"><span class="lab-telemetry-row__k">手机采集</span><span class="lab-telemetry-row__v" id="lab-m-phone">—</span></div>' +
                    '<div class="lab-telemetry-row" title="口径：主机每秒成功解析帧数"><span class="lab-telemetry-row__k">主机接收</span><span class="lab-telemetry-row__v" id="lab-m-receive">—</span></div>' +
                    '<div class="lab-telemetry-row" title="口径：视口实际绘制帧率"><span class="lab-telemetry-row__k">视口显示</span><span class="lab-telemetry-row__v" id="lab-m-display">—</span></div>' +
                    '<div class="lab-telemetry-row" title="口径：被丢弃的旧帧估算与坏帧"><span class="lab-telemetry-row__k">丢帧 / 无效</span><span class="lab-telemetry-row__v" id="lab-m-dropped">—</span></div>' +
                    '<div class="lab-telemetry-row" title="口径：实时下行带宽与平均帧大小"><span class="lab-telemetry-row__k">带宽 / 帧体积</span><span class="lab-telemetry-row__v" id="lab-m-bandwidth">—</span></div>' +
                    '<div class="lab-telemetry-row" title="口径：手机自报分辨率"><span class="lab-telemetry-row__k">分辨率</span><span class="lab-telemetry-row__v" id="lab-m-resolution">—</span></div>' +
                  "</div>" +
                "</div>" +

                '<details class="lab-fold">' +
                  "<summary><span>截图、采集与能力边界</span><span>▾</span></summary>" +
                  '<div class="lab-fold__body">' +
                    '<p class="field-hint" id="lab-snapshot-reason">离线状态：没有实时画面可截图。</p>' +
                    '<p class="field-hint" id="lab-goto-dataset-reason">正在检测数据集状态…</p>' +
                    '<p class="field-hint">当前处理管线为 5 种 OpenCV 传统视觉；图像分类在手机本机离线运行，目标检测尚未接入。</p>' +
                  "</div>" +
                "</details>" +

              "</div>" +
            "</aside>" +

          "</div>" +

          '<div class="lab-resizer-h' + (layout.bottomCollapsed ? " is-hidden-handle" : "") + '" id="lab-resize-bottom" role="separator" aria-orientation="horizontal" aria-label="调整底部日志面板高度"></div>' +

          // ---- 3. 底部可折叠运行状态与日志条（默认收起释放画布空间） ---- //
          '<section class="lab-bottom' + (layout.bottomCollapsed ? " is-collapsed" : "") + '" id="lab-bottom-dock" aria-label="运行控制与日志">' +
            '<div class="lab-bottom__bar">' +
              '<div class="lab-bottom__tabs" role="tablist">' +
                '<button class="lab-bottom__tab is-active" type="button" role="tab" aria-selected="true" data-btab="logs">运行日志</button>' +
                '<button class="lab-bottom__tab" type="button" role="tab" aria-selected="false" data-btab="diag">传输诊断</button>' +
              "</div>" +
              '<span class="lab-bottom__peek" id="lab-bottom-peek"></span>' +
              '<div class="lab-toolbar__group">' +
                '<span class="mono" style="font-size:11px;color:var(--text-secondary)" id="lab-bottom-status">离线</span>' +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-clear-logs-btn" title="清空日志">清空</button>' +
                '<button class="btn btn-ghost btn-xs" type="button" id="lab-bottom-collapse-btn">' + (layout.bottomCollapsed ? "展开日志" : "收起") + "</button>" +
              "</div>" +
            "</div>" +
            '<div class="lab-bottom__body" id="lab-bottom-logs"></div>' +
            '<div class="lab-bottom__body" id="lab-bottom-diag" hidden></div>' +
          "</section>" +

        "</div>";

      // DOM 引用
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

      // ---- 状态与生命周期追踪 ----
      var destroyed = false;
      var frameTimer = null;
      var frameRaf = null;
      var frameAbort = null;
      var statusTimer = null;
      var displayedTimer = null;
      var paramDebounce = null;
      var resizeDebounce = null;
      var activeDragCleanup = null;
      var frameInFlight = false; // 串行帧锁：绝不发出重叠视频请求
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

      // ---- 异常尺寸保护与面板布局控制 ----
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
        bottomCollapseBtn.textContent = layout.bottomCollapsed ? "展开日志" : "收起";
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
        PVL.toast("已恢复默认面板布局", "info");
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

      // 使用 rAF 节流的流畅拖拽调整（离开页面时自动解绑）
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

      // ---- 底部日志与诊断 ----
      function renderLogs() {
        var logs = PVL.getLogs ? PVL.getLogs() : [];
        if (!logs.length) {
          bottomLogs.innerHTML = '<div class="field-hint">暂无会话日志。</div>';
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
            '<div class="lab-diag-item"><span>拉流架构</span><span>MJPEG → /api/vision/frame（串行防堆叠）</span></div>' +
            '<div class="lab-diag-item"><span>流端点</span><span>' + esc(d.connected ? (d.stream_url || "—") : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>连接状态机</span><span>' + esc(d.state_label || d.state || "disconnected") + "</span></div>" +
            '<div class="lab-diag-item"><span>累计接收 / 无效帧</span><span>' + esc(d.connected ? (d.received_frames + " / " + d.invalid_frames) : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>最新帧龄</span><span>' + esc(d.connected ? (d.frame_age_seconds + " s") : "—") + "</span></div>" +
            '<div class="lab-diag-item"><span>帧同步 / 质量</span><span>连续新帧（≤' + FRAME_WAIT_MS + " ms）· JPEG Q=" + FRAME_QUALITY + "</span></div>" +
          "</div>";
      }

      root.querySelectorAll("[data-btab]").forEach(function (tab) {
        tab.addEventListener("click", function () {
          var target = tab.getAttribute("data-btab");
          root.querySelectorAll("[data-btab]").forEach(function (t) {
            var active = t === tab;
            t.classList.toggle("is-active", active);
            t.setAttribute("aria-selected", String(active));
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

      // ---- 本地示例图客户端滤波（清晰隔离非实时演练） ----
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
          hudSource.textContent = "本地示例图 · 非实时设备";
          hudSource.className = "lab-hud-chip lab-hud-chip--warn";
          hudRes.textContent = "640 × 465 (示例)";
          hudState.textContent = "离线演练";
          hudState.className = "lab-hud-chip lab-hud-chip--warn";
          hudFps.textContent = "非实时流";
          bottomStatus.textContent = "本地示例图演练（非实时设备）";
          renderMetrics(null, { connected: false });
          renderSampleCanvas();
          logLine("info", "lab", "已切换至本地示例图（jade-study.jpg，非实时设备）");
        } else {
          lastFrameNumber = null;
          sampleCanvas.hidden = true;
          hudSource.textContent = "真实手机流 · 本地服务解析";
          hudSource.className = "lab-hud-chip";
          renderStatus(lastStatus || { connected: false, state: "disconnected" });
          scheduleNextFrame(0);
          logLine("info", "lab", "已切换至真实手机 MJPEG 流");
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
        pauseBtn.innerHTML = (paused ? ico("play", 12) : ico("pause", 12)) + " <span>" + (paused ? "继续" : "暂停") + "</span>";
        if (sourceKind === "phone" && lastStatus && lastStatus.connected) {
          hudState.textContent = paused ? "已暂停预览" : (lastStatus.frame_stale ? "画面中断" : "推流中");
        }
        if (paused) {
          stopFrameLoop();
        } else {
          lastFrameNumber = null;
          scheduleNextFrame(0);
        }
        logLine("info", "lab", paused ? "视口帧刷新已暂停" : "视口帧刷新已恢复");
      }
      pauseBtn.addEventListener("click", togglePause);

      viewport.addEventListener("contextmenu", function (event) {
        if (!PVL.showContextMenu) return;
        event.preventDefault();
        var connected = Boolean(lastStatus && lastStatus.connected);
        PVL.showContextMenu(event.clientX, event.clientY, [
          { label: "适应视口大小", action: function () { zoomFitBtn.click(); } },
          { label: "原始 1:1 比例", action: function () { zoom1xBtn.click(); } },
          { label: viewport.classList.contains("has-grid") ? "隐藏参考网格" : "显示参考网格", action: function () { gridBtn.click(); } },
          { sep: true },
          { label: paused ? "继续帧刷新" : "暂停帧刷新", shortcut: "Space", action: togglePause },
          { label: "保存原图截图", shortcut: "S", disabled: !connected || (lastStatus && lastStatus.frame_stale), action: function () { snapshotBtn.click(); } },
          { sep: true },
          { label: sourceKind === "sample" ? "切回真实手机流" : "加载本地示例图", action: function () { setSource(sourceKind === "sample" ? "phone" : "sample"); } },
          { label: "恢复默认面板布局", action: function () { resetLayoutBtn.click(); } },
        ]);
      });

      // ---- 遥测与状态 ----
      function setMetric(key, html) {
        if (metricNodes[key]) metricNodes[key].innerHTML = html;
      }

      function renderMetrics(metrics, status) {
        var connected = Boolean(status && status.connected && sourceKind === "phone");
        if (!connected) {
          Object.keys(metricNodes).forEach(function (k) {
            setMetric(k, PVL.metricValue(null, "", "未采集"));
          });
          if (sourceKind === "phone") {
            hudRes.textContent = "—";
            hudFps.textContent = "RX — fps";
          }
          return;
        }
        var m = metrics || {};
        setMetric("phone", PVL.metricValue(m.phone_capture_fps, " fps", "未采集"));
        setMetric("receive", PVL.metricValue(m.pc_receive_fps, " fps", "未采集"));
        setMetric("display", PVL.metricValue(m.pc_display_fps, " fps", "未采集"));
        setMetric("dropped", m.dropped_frames !== null && m.dropped_frames !== undefined
          ? (esc(String(m.dropped_frames)) + " / " + esc(String(m.invalid_frames || 0)) + " 帧")
          : PVL.metricValue(null, "", "未采集"));
        var kb = m.average_jpeg_bytes ? Number((m.average_jpeg_bytes / 1024).toFixed(1)) : null;
        setMetric("bandwidth", m.bandwidth_mbps !== null && m.bandwidth_mbps !== undefined
          ? (PVL.metricValue(m.bandwidth_mbps, " Mbps", "未采集") + (kb !== null ? (" · " + kb + " KB") : ""))
          : PVL.metricValue(null, "", "未采集"));
        setMetric("resolution", PVL.metricValue(m.resolution || null, "", "未采集"));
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
            standbyTitle.textContent = "等待旧手机视频流接入";
            standbyDesc.textContent = "在左侧填写手机局域网 IP（默认端口 8080）建立推流会话；手边没有手机时，可加载内置本地示例图体验 5 种视觉模式与实时调参。";
          } else {
            standbyTitle.textContent = "已握手，等待第一帧画面";
            standbyDesc.textContent = "主机已收到手机 /ping 应答，尚未解析出有效 JPEG 帧。请确认手机 App 已点击“开始推流”。";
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
          standbyTitle.textContent = kind === "reconnecting" ? "正在自动重连…" : "视频流已中断";
          standbyDesc.textContent = "长时间未收到新帧。请确认手机 App 仍处于前台推流，然后点击左侧“重连”。";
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
        connectBtn.textContent = connected ? "重新连接" : "连接";
        disconnectBtn.disabled = !connected;
        reconnectBtn.disabled = !connected;

        srcPhoneDot.className = "status-dot";
        if (!connected) {
          statePill.className = "badge badge-neutral";
          statePill.textContent = "离线";
          srcPhoneMeta.textContent = "离线";
          snapshotBtn.disabled = true;
          snapshotReason.textContent = "离线状态：没有实时画面可截图。";
          if (sourceKind === "phone") {
            resetDisconnectedMedia();
            hudState.textContent = "离线";
            hudState.className = "lab-hud-chip";
            bottomStatus.textContent = "设备离线";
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
          statePill.textContent = stale ? "画面中断" : "推流中";
          srcPhoneDot.classList.add(stale ? "status-dot--amber" : "status-dot--green");
          snapshotBtn.disabled = stale;
          snapshotReason.textContent = stale
            ? "当前无新帧，暂不可截图。"
            : "点击截图（S）将保存手机原始画面（不叠加滤镜）。";
          if (sourceKind === "phone") {
            hudState.textContent = paused ? "已暂停预览" : (stale ? "画面中断" : "推流中");
            hudState.className = "lab-hud-chip " + (stale ? "lab-hud-chip--warn" : "lab-hud-chip--live");
            bottomStatus.textContent = stale
              ? ("画面中断 · 帧龄 " + d.frame_age_seconds + "s")
              : ((d.device || "手机") + " · " + d.host + ":" + d.port);
            if (stale) showPhoneStandby("interrupted");
            else if (!everHadFrame) showPhoneStandby("never_streamed");
            else showLiveStage();
            scheduleNextFrame();
          }
        } else if (d.state === "Error") {
          statePill.className = "badge badge-danger";
          statePill.textContent = "连接异常";
          srcPhoneDot.classList.add("status-dot--red");
          snapshotBtn.disabled = true;
          snapshotReason.textContent = "连接异常：" + (d.last_error || "请重新连接");
          if (sourceKind === "phone") {
            hudState.textContent = "连接异常";
            hudState.className = "lab-hud-chip lab-hud-chip--warn";
            bottomStatus.textContent = "连接异常";
            showPhoneStandby("interrupted");
          }
        } else {
          statePill.className = "badge badge-warning";
          statePill.textContent = d.state_label || d.state;
          srcPhoneDot.classList.add("status-dot--amber");
          snapshotBtn.disabled = true;
          snapshotReason.textContent = "连接尚未就绪，等待进入推流态。";
          if (sourceKind === "phone") {
            hudState.textContent = d.state_label || "重连中";
            hudState.className = "lab-hud-chip lab-hud-chip--warn";
            bottomStatus.textContent = d.state_label || "连接中";
            showPhoneStandby("reconnecting");
          }
        }
        renderDiag(d);
      }

      // ---- 视觉模式与参数 ----
      function renderVisionState(state) {
        currentVision = state || currentVision;
        var modes = currentVision.modes || [];
        if (modes.length) {
          modeSegment.innerHTML = modes.map(function (m, idx) {
            var active = m.id === currentVision.mode;
            var shortLabel = m.label.replace(" 边缘", "").replace(" 颜色", "");
            return '<button type="button" class="' + (active ? "is-active" : "") + '" ' +
              'data-mode="' + esc(m.id) + '" aria-pressed="' + String(active) + '" title="' + esc(m.label) + " (按键 " + (idx + 1) + ')">' +
              '<span class="rp-seg-key">' + (idx + 1) + "</span>" + esc(shortLabel) + "</button>";
          }).join("");
        }

        var label = currentVision.mode_label || currentVision.mode || "原始";
        modeBadge.textContent = label;
        modeBadge.className = "badge " + (currentVision.mode === "original" ? "badge-neutral" : "badge-info");
        hudMode.textContent = label;
        modeHint.textContent = currentVision.hint || "";
        contourLegend.hidden = currentVision.mode !== "contour";

        var params = currentVision.params || [];
        resetParamsBtn.disabled = !params.length;
        if (!params.length) {
          paramsBox.innerHTML = '<p class="field-hint">当前模式无额外阈值参数；切至 Canny / HSV / 轮廓将展示对应实时调节滑块。</p>';
        } else {
          params.forEach(function (p) { localParams[p.key] = p.value; });
          paramsBox.innerHTML = params.map(function (param) {
            var key = esc(param.key);
            return '<div class="field" data-param="' + key + '">' +
              '<div class="slider-row">' +
                '<label class="field-label" for="lab-param-' + key + '">' + esc(param.label) + "</label>" +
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
          modeHint.textContent = "加载视觉模式失败：" + PVL.describeError(error).message;
        }
      }

      async function selectMode(modeId) {
        try {
          var st = await PVL.api("/api/vision/mode", { method: "POST", body: { mode: modeId } });
          renderVisionState(st);
          kickFrameRefresh();
          logLine("info", "vision", "切换视觉模式 → " + (st.mode_label || modeId));
        } catch (error) {
          PVL.toast("切换模式失败：" + PVL.describeError(error).message, "danger");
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
          logLine("info", "vision", "参数更新 " + JSON.stringify(body));
        } catch (error) {
          PVL.toast("参数提交失败：" + PVL.describeError(error).message, "danger");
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
          logLine("info", "vision", "已恢复当前模式默认参数");
          PVL.toast("已恢复默认参数", "info");
        } catch (error) {
          PVL.toast("重置失败：" + PVL.describeError(error).message, "danger");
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
        // 若正在长轮询等待同一帧，中断旧等待立即拉取最新模式/参数画面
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
          // 忽略偶发读取抖动，不覆盖错误提示
        } finally {
          statusInFlight = false;
        }
      }

      function loadWorkspaceResources() {
        PVL.api("/api/datasets/current").then(function (cur) {
          if (destroyed) return;
          var cnt = (cur.classes || []).length;
          resDataset.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">当前打开</span><span class="wb-kv__v">' + esc(cur.name) + "</span></div>" +
            '<div class="wb-kv__row"><span class="wb-kv__k">类别 / 样本</span><span class="wb-kv__v">' + cnt + " 类 · " + (cur.total_samples || 0) + " 张</span></div>";
          gotoReason.textContent = cnt
            ? ("点击采集将进入数据集 " + cur.name + "（" + cnt + " 类）。")
            : ("数据集 " + cur.name + " 尚无类别，请先添加至少 2 个类别。");
        }).catch(function () {
          if (destroyed) return;
          resDataset.innerHTML = '<div class="wb-kv__row"><span class="wb-kv__k">当前打开</span><span class="wb-kv__v" style="color:var(--text-secondary)">未打开</span></div>';
          gotoReason.textContent = "尚未打开数据集：前往数据集工作区创建后即可开始采集。";
        });

        PVL.api("/api/train/last-run").then(function (lr) {
          if (destroyed) return;
          var hasPkg = Boolean(lr && lr.export_state === "done" && lr.export_result && lr.export_result.package_path);
          resModel.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">分类模型包</span><span class="wb-kv__v">' +
              (hasPkg ? '<span style="color:var(--status-green)">已导出 TFLite</span>' : '<span style="color:var(--text-secondary)">尚未导出</span>') + "</span></div>" +
            '<div class="wb-kv__row"><span class="wb-kv__k">目标检测</span><span class="wb-kv__v" style="color:var(--text-secondary)">未接入</span></div>';
        }).catch(function () {
          if (destroyed) return;
          resModel.innerHTML = '<div class="wb-kv__row"><span class="wb-kv__k">状态</span><span class="wb-kv__v">—</span></div>';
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
          connectError.textContent = "请填写手机 IP 地址";
          hostInput.focus();
          return;
        }
        if (!(port >= 1 && port <= 65535)) {
          connectError.hidden = false;
          connectError.textContent = "端口必须在 1–65535 之间";
          portInput.focus();
          return;
        }
        connectBtn.disabled = true;
        connectBtn.textContent = "握手中…";
        logLine("info", "device", "正在请求 /ping 握手 " + host + ":" + port + " …");
        try {
          lastStatus = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
          if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
          if (sourceKind !== "phone") setSource("phone");
          logLine("ok", "device", "已建立流会话 " + host + ":" + port + " (" + (lastStatus.device || "Android") + ")");
          PVL.toast("已连接 " + host + ":" + port, "success");
          PVL.refreshGlobalStatus();
          renderStatus(lastStatus);
          loadVisionState();
        } catch (error) {
          var info = PVL.describeError(error);
          connectError.hidden = false;
          connectError.textContent = info.message;
          logLine("error", "device", "连接失败: " + info.message);
          PVL.toast("连接失败：" + info.message, "danger");
        } finally {
          if (!destroyed) {
            connectBtn.disabled = false;
            connectBtn.textContent = lastStatus && lastStatus.connected ? "重新连接" : "连接";
          }
        }
      });

      disconnectBtn.addEventListener("click", async function () {
        try {
          await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
          lastStatus = { connected: false, state: "disconnected", state_label: "未连接" };
          resetDisconnectedMedia();
          logLine("info", "device", "已断开手机推流会话，已清零过期遥测");
          PVL.toast("已断开手机", "info");
          PVL.refreshGlobalStatus();
          renderStatus(lastStatus);
          renderMetrics(null, lastStatus);
        } catch (error) {
          PVL.toast("断开失败：" + PVL.describeError(error).message, "danger");
        }
      });

      reconnectBtn.addEventListener("click", async function () {
        reconnectBtn.disabled = true;
        logLine("info", "device", "已发起重新连接请求…");
        try {
          lastStatus = await PVL.api("/api/device/reconnect", { method: "POST", body: {} });
          PVL.toast("已请求重新连接", "info");
          renderStatus(lastStatus);
        } catch (error) {
          logLine("error", "device", "重连失败: " + PVL.describeError(error).message);
          PVL.toast("重连失败：" + PVL.describeError(error).message, "danger");
          reconnectBtn.disabled = !(lastStatus && lastStatus.connected);
        }
      });

      snapshotBtn.addEventListener("click", function () {
        var link = document.createElement("a");
        link.href = "/api/vision/snapshot?t=" + Date.now();
        link.download = "rephone-snapshot-" + new Date().toISOString().replace(/[:.]/g, "-") + ".jpg";
        document.body.appendChild(link);
        link.click();
        link.remove();
        logLine("ok", "vision", "已导出原始分辨率截图");
        PVL.toast("已保存原始画面截图", "success");
      });

      // 实验室安全快捷键（严格避让输入框、IME、命令面板与浏览器修饰键）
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

      // 启动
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

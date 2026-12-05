/**
 * Continuum — 数据集工作区（全双语三栏架构）
 *
 * 诚实边界：
 *   - 仅支持图像分类样本采集与按批次划分，严禁伪造目标检测框标注；
 *   - 采集帧严格来自 DeviceSession 真实手机流，离线时禁用并明写原因，不写入空图或示例图；
 *   - 连续采集出错立即停止，绝不虚增计数；
 *   - 体检与划分结论严格透传 pvl_split 真实结果。
 */
(function () {
  "use strict";

  var CAPTURE_INTERVAL_DEFAULT = 500;
  var CAPTURE_INTERVAL_MIN = 100;
  var CAPTURE_INTERVAL_MAX = 5000;
  var CURRENT_POLL_MS = 1000;
  var DEVICE_POLL_MS = 3000;
  var SAMPLE_LIMIT = 150;

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

  function trState(state, zhLabel) {
    return (window.PVL && typeof PVL.trDeviceState === "function") ? PVL.trDeviceState(state, zhLabel) : (zhLabel || state || "");
  }

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function wfBar() {
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("dataset") : "";
  }

  function logLine(level, src, msg) {
    if (window.PVL && PVL.log) PVL.log(level, src, msg);
  }

  var page = {
    render: function (root) {
      var esc = PVL.escapeHtml;

      root.innerHTML =
        '<div class="studio-ide" id="ds-ide">' +
          wfBar() +

          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title" id="ds-toolbar-name">' + esc(bi("未打开数据集", "No Dataset Opened")) + "</span>" +
              '<span class="studio-toolbar__meta" id="ds-toolbar-meta">—</span>' +
              '<div class="ds-step-strip" aria-label="' + esc(bi("数据集准备状态", "Dataset readiness steps")) + '">' +
                '<span class="ds-step-chip" id="ds-chip-create">' + esc(bi("1 建集", "1 Create")) + "</span>" +
                '<span class="ds-step-chip" id="ds-chip-capture">' + esc(bi("2 采集", "2 Capture")) + "</span>" +
                '<span class="ds-step-chip" id="ds-chip-check">' + esc(bi("3 体检", "3 Check")) + "</span>" +
                '<span class="ds-step-chip" id="ds-chip-split">' + esc(bi("4 划分", "4 Split")) + "</span>" +
              "</div>" +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<span class="pill pill-neutral" id="ds-device-pill">' +
                '<span class="pill-dot" aria-hidden="true"></span>' +
                '<span id="ds-device-pill-text">' + esc(bi("检测手机连接…", "Checking phone…")) + "</span>" +
              "</span>" +
              '<a class="btn btn-secondary btn-xs is-disabled" href="#/train" id="ds-goto-train" aria-disabled="true">' +
                esc(bi("进入模型训练 ", "Go to Training ")) + ico("arrowRight", 12) + "</a>" +
            "</div>" +
          "</div>" +

          '<div class="studio-split">' +

            '<aside class="studio-pane studio-pane--left" aria-label="' + esc(bi("数据集与类别资源", "Datasets and classes")) + '">' +
              '<div class="studio-pane__head">' +
                '<span>' + esc(bi("数据集目录", "Datasets")) + ' <span class="mono" id="ds-count-badge">0</span></span>' +
                '<button class="btn btn-ghost btn-xs" type="button" id="ds-toggle-create">' + ico("plus", 12) + " " + esc(bi("新建", "New")) + "</button>" +
              "</div>" +
              '<div class="studio-pane__body">' +

                '<form class="ds-create-drawer" id="ds-create-form" hidden novalidate>' +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-new-name">' + esc(bi("数据集名称", "Dataset Name")) + "</label>" +
                    '<input class="field-input" id="ds-new-name" type="text" autocomplete="off" spellcheck="false" placeholder="my-objects">' +
                    '<p class="field-hint">' + bi("字母/数字/<code>_</code>/<code>-</code>/<code>.</code>，存本机不上传。", "Letters, digits, <code>_</code>, <code>-</code>, <code>.</code>; saved locally.") + "</p>" +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-new-classes">' + esc(bi("初始类别（逗号分隔）", "Initial Classes (comma-separated)")) + "</label>" +
                    '<input class="field-input" id="ds-new-classes" type="text" autocomplete="off" spellcheck="false" placeholder="apple, banana">' +
                  "</div>" +
                  '<p class="field-error" id="ds-create-error" hidden></p>' +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-xs grow" type="submit" id="ds-create-btn">' + esc(bi("创建并打开", "Create & Open")) + "</button>" +
                    '<button class="btn btn-ghost btn-xs" type="button" id="ds-cancel-create">' + esc(bi("取消", "Cancel")) + "</button>" +
                  "</div>" +
                "</form>" +

                '<div class="studio-section">' +
                  '<div class="ds-resource-list" id="ds-list" role="listbox" aria-label="' + esc(bi("本机数据集列表", "Local datasets list")) + '"></div>' +
                  '<p class="field-hint" id="ds-list-empty" hidden>' + esc(bi("本机尚无数据集，点击右上角“新建”创建第一个。", "No local datasets yet. Click New above to create your first.")) + "</p>" +
                "</div>" +

                '<div class="studio-section" id="ds-classes-sec">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("类别管理", "Classes")) + "</span>" +
                    '<span class="mono" id="ds-classes-count">' + esc(bi("0 类", "0 cls")) + "</span>" +
                  "</div>" +
                  '<div id="ds-no-dataset-hint" class="field-hint">' + esc(bi("请先打开或创建一个数据集。", "Open or create a dataset first.")) + "</div>" +
                  '<div id="ds-classes-wrap" hidden>' +
                    '<div class="ds-resource-list" id="ds-class-list"></div>' +
                    '<div style="display:flex;align-items:center;gap:6px;margin-top:8px">' +
                      '<input class="field-input" id="ds-add-class" type="text" autocomplete="off" spellcheck="false" placeholder="' + esc(bi("新增类别名…", "New class name…")) + '" aria-label="' + esc(bi("新增类别", "Add class")) + '" style="flex:1;min-width:0;height:28px;font-size:12px">' +
                      '<button class="btn btn-secondary btn-xs" type="button" id="ds-add-class-btn" style="flex:none">' + esc(bi("添加", "Add")) + "</button>" +
                    "</div>" +
                  "</div>" +
                "</div>" +

                '<div class="studio-section" id="ds-batches-sec">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("采集批次", "Capture Batches")) + "</span>" +
                    '<span class="mono" id="ds-batches-count">' + esc(bi("0 批", "0 batches")) + "</span>" +
                  "</div>" +
                  '<div class="ds-batch-pills" id="ds-batch-pills">' +
                    '<span class="field-hint">' + esc(bi("打开数据集后展示真实批次分布。", "Open a dataset to inspect batch distribution.")) + "</span>" +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</aside>" +

            '<section class="studio-pane studio-pane--center" aria-label="' + esc(bi("样本图像画廊", "Sample image gallery")) + '">' +
              '<div class="ds-gallery-bar">' +
                '<div class="studio-toolbar__group">' +
                  '<span id="ds-gallery-context" style="color:var(--text-primary);font-weight:550">' + esc(bi("尚未打开数据集", "No dataset opened")) + "</span>" +
                  '<span class="badge badge-neutral" title="' + esc(bi("本平台为图像分类工作流，不提供目标检测框标注", "Classification workflow only; no bounding-box annotation")) + '">' + esc(bi("图像分类", "Classification")) + "</span>" +
                "</div>" +
                '<div class="studio-toolbar__group">' +
                  '<select class="field-select" id="ds-sample-filter" aria-label="' + esc(bi("按类别筛选", "Filter by class")) + '" style="height:26px;font-size:12px;width:auto;min-width:128px">' +
                    '<option value="">' + esc(bi("全部类别", "All classes")) + "</option>" +
                  "</select>" +
                  '<div class="rp-segmented" role="group" aria-label="' + esc(bi("画廊视图密度", "Gallery density")) + '">' +
                    '<button type="button" id="ds-density-normal" class="is-active" aria-pressed="true">' + esc(bi("标准", "Normal")) + "</button>" +
                    '<button type="button" id="ds-density-compact" aria-pressed="false">' + esc(bi("紧凑", "Compact")) + "</button>" +
                  "</div>" +
                "</div>" +
              "</div>" +

              '<div class="ds-gallery-scroll">' +
                '<div class="ds-photo-grid" id="ds-thumbs"></div>' +
                '<div class="empty-state" id="ds-thumbs-empty" hidden style="margin-top:28px">' +
                  '<h3 id="ds-thumbs-empty-title">' + esc(bi("还没有打开数据集", "No Dataset Opened Yet")) + "</h3>" +
                  '<p id="ds-thumbs-empty-desc">' + esc(bi("在左侧选择本机数据集，或点击“新建”创建分类数据集。每张样本均归属明确的类别与采集批次。", "Select a local dataset on the left or click New to create one. Every sample is tracked by class and capture batch.")) + "</p>" +
                "</div>" +
              "</div>" +
            "</section>" +

            '<aside class="studio-pane studio-pane--right" aria-label="' + esc(bi("采集、体检与样本检查器", "Capture, health check, and sample inspector")) + '">' +
              '<div class="studio-tabbar" role="tablist">' +
                '<button class="studio-tab is-active" type="button" role="tab" aria-selected="true" data-dstab="capture">' +
                  '<span class="status-dot" id="ds-tab-dot-capture"></span>' + esc(bi("采集", "Capture")) +
                "</button>" +
                '<button class="studio-tab" type="button" role="tab" aria-selected="false" data-dstab="split">' +
                  '<span class="status-dot" id="ds-tab-dot-split"></span>' + esc(bi("体检与划分", "Check & Split")) +
                "</button>" +
                '<button class="studio-tab" type="button" role="tab" aria-selected="false" data-dstab="inspect">' + esc(bi("样本详情", "Inspector")) + "</button>" +
              "</div>" +

              '<div class="studio-pane__body" id="ds-panel-capture">' +
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("实时图像采集", "Live Frame Capture")) + "</span>" +
                    '<span class="pill pill-neutral" id="ds-capture-pill"><span class="pill-dot"></span><span id="ds-capture-pill-text">' + esc(bi("未采集", "Idle")) + "</span></span>" +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-capture-class">' + esc(bi("存入目标类别", "Target Class")) + "</label>" +
                    '<select class="field-select" id="ds-capture-class"></select>' +
                    '<p class="field-hint" id="ds-capture-target">' + esc(bi("正在存入：未选择数据集", "Saving to: no dataset selected")) + "</p>" +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-interval">' + esc(bi("连续采集间隔（毫秒）", "Burst Interval (ms)")) + "</label>" +
                    '<input class="field-input mono" id="ds-interval" type="number" min="' + CAPTURE_INTERVAL_MIN + '" max="' + CAPTURE_INTERVAL_MAX + '" step="50" value="' + CAPTURE_INTERVAL_DEFAULT + '">' +
                    '<p class="field-hint">' + esc(bi("建议 500ms 左右，拍完一批后换角度再启下一批。", "Recommended ~500 ms. Finish one batch, change angle/lighting, then start the next.")) + "</p>" +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-secondary btn-sm" type="button" id="ds-capture-one" disabled>' + ico("camera", 13) + " " + esc(bi("采集一张", "Capture One")) + "</button>" +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="ds-capture-start" disabled>' + ico("play", 12) + " " + esc(bi("开始连续采集", "Start Burst")) + "</button>" +
                    '<button class="btn btn-danger btn-sm grow" type="button" id="ds-capture-stop" disabled hidden>' + ico("stopSquare", 12) + " " + esc(bi("停止采集", "Stop Capture")) + "</button>" +
                  "</div>" +
                  '<div class="dev-note-line" id="ds-capture-reason">' + esc(bi("正在检测手机推流状态…", "Checking phone stream status…")) + "</div>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("当前采集批次状态", "Current Batch Status")) + "</span></div>" +
                  '<div class="dev-param-list">' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("本批次已采", "Captured in Batch")) + '</span><span class="dev-param-row__v" id="ds-captured-count">—</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("当前批次号", "Active Batch ID")) + '</span><span class="dev-param-row__v" id="ds-batch-id">—</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("数据集总样本", "Total Samples")) + '</span><span class="dev-param-row__v" id="ds-total-samples">—</span></div>' +
                  "</div>" +
                  '<p class="field-hint">' + esc(bi("样本严格来自手机实时 MJPEG 流；离线时不写入空图或示例图。一次“开始 → 停止”记为一个独立批次，划分时绝不拆开。", "Frames come strictly from the live phone MJPEG stream; no blank or sample images are written offline. Each Start → Stop session forms an indivisible batch.")) + "</p>" +
                  '<div class="actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/devices">' + ico("smartphone", 12) + " " + esc(bi("设备管理", "Devices")) + "</a>" +
                    '<a class="btn btn-ghost btn-xs" href="#/lab">' + ico("eye", 12) + " " + esc(bi("视觉实验室", "Vision Lab")) + "</a>" +
                  "</div>" +
                "</div>" +
              "</div>" +

              '<div class="studio-pane__body" id="ds-panel-split" hidden>' +
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("完整性体检（pvl_split）", "Integrity Check (pvl_split)")) + "</span>" +
                    '<button class="btn btn-ghost btn-xs" type="button" id="ds-check-refresh">' + ico("refresh", 12) + " " + esc(bi("重新体检", "Re-check")) + "</button>" +
                  "</div>" +
                  '<div id="ds-check-result"><p class="field-hint">' + esc(bi("先打开数据集以运行体检。", "Open a dataset to run integrity checks.")) + "</p></div>" +
                  '<p class="field-hint">' + esc(bi("每类至少 2 个采集批次才能切出独立验证集，防止相邻连拍帧泄漏导致验证准确率虚高。", "Each class requires at least 2 capture batches so consecutive burst frames never leak between train and validation.")) + "</p>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("按批次划分训练 / 验证集", "Batch-Grouped Train / Val Split")) + "</span></div>" +
                  '<div class="wb-quick-form__row">' +
                    '<div class="field">' +
                      '<label class="field-label" for="ds-val-ratio">' + esc(bi("验证集比例", "Validation Ratio")) + "</label>" +
                      '<input class="field-input mono" id="ds-val-ratio" type="number" min="0.05" max="0.5" step="0.05" value="0.2">' +
                    "</div>" +
                    '<div class="field">' +
                      '<label class="field-label" for="ds-seed">' + esc(bi("随机种子", "Random Seed")) + "</label>" +
                      '<input class="field-input mono" id="ds-seed" type="number" min="0" step="1" value="1234">' +
                    "</div>" +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="ds-split-run" disabled>' + esc(bi("执行按批次划分", "Run Batch Split")) + "</button>" +
                  "</div>" +
                  '<p class="field-hint" id="ds-split-reason">' + esc(bi("先打开数据集。", "Open a dataset first.")) + "</p>" +
                  '<p class="field-error" id="ds-split-error" hidden></p>' +
                  '<div id="ds-split-result"></div>' +
                  '<div class="dev-note-line" id="ds-split-status-text">' + esc(bi("尚未打开数据集。", "No dataset opened yet.")) + "</div>" +
                  '<div class="actions">' +
                    '<a class="btn btn-secondary btn-sm grow is-disabled" href="#/train" id="ds-goto-train-side" aria-disabled="true">' + esc(bi("前往模型训练 →", "Go to Model Training →")) + "</a>" +
                  "</div>" +
                  '<p class="field-hint" id="ds-goto-train-reason">' + esc(bi("先完成划分，再进入训练。", "Complete dataset splitting before training.")) + "</p>" +
                "</div>" +
              "</div>" +

              '<div class="studio-pane__body" id="ds-panel-inspect" hidden>' +
                '<div id="ds-sample-inspector"></div>' +
              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

      var toolbarName = root.querySelector("#ds-toolbar-name");
      var toolbarMeta = root.querySelector("#ds-toolbar-meta");
      var devicePill = root.querySelector("#ds-device-pill");
      var devicePillText = root.querySelector("#ds-device-pill-text");
      var gotoTrainTop = root.querySelector("#ds-goto-train");
      var gotoTrainSide = root.querySelector("#ds-goto-train-side");
      var gotoTrainReason = root.querySelector("#ds-goto-train-reason");

      var chips = {
        create: root.querySelector("#ds-chip-create"),
        capture: root.querySelector("#ds-chip-capture"),
        check: root.querySelector("#ds-chip-check"),
        split: root.querySelector("#ds-chip-split"),
      };

      var countBadge = root.querySelector("#ds-count-badge");
      var toggleCreateBtn = root.querySelector("#ds-toggle-create");
      var cancelCreateBtn = root.querySelector("#ds-cancel-create");
      var createForm = root.querySelector("#ds-create-form");
      var createError = root.querySelector("#ds-create-error");
      var listBox = root.querySelector("#ds-list");
      var listEmpty = root.querySelector("#ds-list-empty");

      var classesCount = root.querySelector("#ds-classes-count");
      var noDatasetHint = root.querySelector("#ds-no-dataset-hint");
      var classesWrap = root.querySelector("#ds-classes-wrap");
      var classList = root.querySelector("#ds-class-list");
      var addClassInput = root.querySelector("#ds-add-class");
      var addClassBtn = root.querySelector("#ds-add-class-btn");
      var batchesCount = root.querySelector("#ds-batches-count");
      var batchPills = root.querySelector("#ds-batch-pills");

      var galleryContext = root.querySelector("#ds-gallery-context");
      var filterSelect = root.querySelector("#ds-sample-filter");
      var densityNormal = root.querySelector("#ds-density-normal");
      var densityCompact = root.querySelector("#ds-density-compact");
      var thumbs = root.querySelector("#ds-thumbs");
      var thumbsEmpty = root.querySelector("#ds-thumbs-empty");
      var thumbsEmptyTitle = root.querySelector("#ds-thumbs-empty-title");
      var thumbsEmptyDesc = root.querySelector("#ds-thumbs-empty-desc");

      var tabDotCapture = root.querySelector("#ds-tab-dot-capture");
      var tabDotSplit = root.querySelector("#ds-tab-dot-split");
      var panels = {
        capture: root.querySelector("#ds-panel-capture"),
        split: root.querySelector("#ds-panel-split"),
        inspect: root.querySelector("#ds-panel-inspect"),
      };

      var capturePill = root.querySelector("#ds-capture-pill");
      var capturePillText = root.querySelector("#ds-capture-pill-text");
      var captureClass = root.querySelector("#ds-capture-class");
      var captureTarget = root.querySelector("#ds-capture-target");
      var intervalInput = root.querySelector("#ds-interval");
      var captureOneBtn = root.querySelector("#ds-capture-one");
      var captureStartBtn = root.querySelector("#ds-capture-start");
      var captureStopBtn = root.querySelector("#ds-capture-stop");
      var captureReason = root.querySelector("#ds-capture-reason");
      var capturedCount = root.querySelector("#ds-captured-count");
      var batchIdNode = root.querySelector("#ds-batch-id");
      var totalSamples = root.querySelector("#ds-total-samples");

      var checkRefresh = root.querySelector("#ds-check-refresh");
      var checkResult = root.querySelector("#ds-check-result");
      var ratioInput = root.querySelector("#ds-val-ratio");
      var seedInput = root.querySelector("#ds-seed");
      var splitRun = root.querySelector("#ds-split-run");
      var splitReason = root.querySelector("#ds-split-reason");
      var splitError = root.querySelector("#ds-split-error");
      var splitResult = root.querySelector("#ds-split-result");
      var splitStatusText = root.querySelector("#ds-split-status-text");
      var sampleInspector = root.querySelector("#ds-sample-inspector");

      var state = {
        datasets: [],
        current: null,
        samples: [],
        filterClass: "",
        filterBatch: "",
        selectedSamplePath: "",
        activeTab: "capture",
        deviceConnected: false,
        deviceReason: bi("正在检测手机连接状态…", "Checking phone connection…"),
        capturing: false,
        captureTimer: null,
        captureBusy: false,
        splitInfo: null,
        checkInfo: null,
      };
      var destroyed = false;
      var timers = { current: null, device: null };
      var pollLocks = { current: false, device: false };

      function switchTab(tabName) {
        state.activeTab = tabName;
        root.querySelectorAll("[data-dstab]").forEach(function (btn) {
          var active = btn.getAttribute("data-dstab") === tabName;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-selected", String(active));
        });
        Object.keys(panels).forEach(function (k) {
          if (panels[k]) panels[k].hidden = k !== tabName;
        });
      }

      root.querySelectorAll("[data-dstab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          switchTab(btn.getAttribute("data-dstab"));
        });
      });

      function showError(node, message, hint) {
        node.hidden = false;
        node.textContent = hint ? (message + " " + hint) : message;
      }

      function clearError(node) {
        node.hidden = true;
        node.textContent = "";
      }

      function setCapturePill(text, kind) {
        capturePill.classList.remove("pill-neutral", "pill-success", "pill-warning", "pill-danger", "pill-live");
        capturePill.classList.add("pill-" + (kind || "neutral"));
        capturePillText.textContent = text;
        tabDotCapture.className = "status-dot" + (kind === "live" ? " status-dot--green" : "");
      }

      function setTrainLink(enabled, reason) {
        [gotoTrainTop, gotoTrainSide].forEach(function (link) {
          if (!link) return;
          link.classList.toggle("is-disabled", !enabled);
          link.setAttribute("aria-disabled", enabled ? "false" : "true");
        });
        if (gotoTrainReason) gotoTrainReason.textContent = reason;
      }

      function captureBlockReason() {
        if (!state.current || !state.current.opened) return bi("未打开数据集：请先在左侧选择或新建数据集。", "No dataset opened: select or create one on the left.");
        if (!state.current.classes || !state.current.classes.length) return bi("当前数据集尚无类别：请先在左侧添加至少一个类别。", "No classes in dataset: add at least one class on the left.");
        if (!state.deviceConnected) return bi("手机未就绪：", "Phone not ready: ") + state.deviceReason;
        return "";
      }

      function renderCaptureAvailability() {
        var reason = captureBlockReason();
        var blocked = Boolean(reason);
        captureOneBtn.disabled = blocked || state.captureBusy;
        captureStartBtn.disabled = blocked || state.capturing;
        captureStopBtn.disabled = !state.capturing;
        captureStartBtn.hidden = state.capturing;
        captureStopBtn.hidden = !state.capturing;
        if (reason) {
          captureReason.textContent = reason;
        } else if (state.capturing) {
          captureReason.textContent = bi("正在连续采集：点击“停止采集”将闭合当前独立批次。", "Burst capture active: click Stop Capture to close this capture batch.");
        } else {
          captureReason.textContent = bi("手机实时流就绪：可单张抓拍或开启连续批次采集。", "Live phone stream ready: capture single frames or start a burst batch.");
        }
      }

      function renderSteps() {
        var opened = Boolean(state.current && state.current.opened);
        var classes = opened ? (state.current.classes || []).length : 0;
        var total = opened ? (state.current.total_samples || 0) : 0;
        var ready = Boolean(state.checkInfo && state.checkInfo.ready);
        var splitOk = Boolean(state.splitInfo && state.splitInfo.exists);

        chips.create.className = "ds-step-chip " + (opened ? "is-done" : "is-active");
        chips.create.textContent = opened ? bi("1 建集 ✓", "1 Create ✓") : bi("1 建集", "1 Create");

        chips.capture.className = "ds-step-chip " + (total > 0 ? "is-done" : (opened && classes >= 2 ? "is-active" : ""));
        chips.capture.textContent = total > 0 ? bi("2 采集 · " + total + "张", "2 Capture · " + total) : bi("2 采集", "2 Capture");

        var checkBlocked = opened && total > 0 && state.checkInfo && !ready;
        chips.check.className = "ds-step-chip " + (ready ? "is-done" : (checkBlocked ? "is-blocked" : ""));
        chips.check.textContent = !opened ? bi("3 体检", "3 Check") : (ready ? bi("3 体检 ✓", "3 Check ✓") : (checkBlocked ? bi("3 体检 !", "3 Check !") : bi("3 体检", "3 Check")));

        chips.split.className = "ds-step-chip " + (splitOk ? "is-done" : (ready ? "is-active" : ""));
        chips.split.textContent = splitOk ? bi("4 已划分 ✓", "4 Split ✓") : bi("4 划分", "4 Split");

        tabDotSplit.className = "status-dot" + (splitOk ? " status-dot--green" : (checkBlocked ? " status-dot--amber" : ""));
      }

      async function loadDatasets() {
        try {
          var data = await PVL.api("/api/datasets");
          if (destroyed) return;
          state.datasets = data.datasets || [];
          renderDatasetList();
        } catch (error) {
          if (destroyed) return;
          listEmpty.hidden = false;
          listEmpty.textContent = bi("数据集列表加载失败：", "Failed to load datasets: ") + PVL.describeError(error).message;
        }
      }

      function renderDatasetList() {
        countBadge.textContent = String(state.datasets.length);
        if (!state.datasets.length) {
          listBox.innerHTML = "";
          listEmpty.hidden = false;
          return;
        }
        listEmpty.hidden = true;
        listBox.innerHTML = state.datasets.map(function (item) {
          var active = Boolean(state.current && state.current.opened && state.current.root === item.root);
          return '<button type="button" class="ds-resource-item' + (active ? " is-active" : "") + '" ' +
            'role="option" aria-selected="' + String(active) + '" data-open="' + esc(item.root) + '">' +
            '<span class="ds-resource-item__main">' +
              ico("folder", 14) +
              '<span class="ds-resource-item__name">' + esc(item.name) + "</span>" +
            "</span>" +
            '<span class="ds-resource-item__meta">' + esc(String(item.classes)) + esc(bi("类·", "c·")) + esc(String(item.samples)) + "</span>" +
          "</button>";
        }).join("");
      }

      async function loadCurrent(light) {
        if (pollLocks.current) return;
        pollLocks.current = true;
        try {
          state.current = await PVL.api("/api/datasets/current");
        } catch (error) {
          var info = PVL.describeError(error);
          if (info.code === "no_dataset") {
            state.current = null;
          } else if (!light && !destroyed) {
            PVL.toast(bi("读取当前数据集失败：", "Failed to load active dataset: ") + info.message, "danger");
            return;
          }
        } finally {
          pollLocks.current = false;
        }
        if (destroyed) return;
        if (light) applyCurrentSnapshot();
        else renderCurrent();
      }

      function applyCurrentSnapshot() {
        var cur = state.current;
        if (!cur || !cur.opened) {
          renderSteps();
          return;
        }
        totalSamples.textContent = String(cur.total_samples);
        capturedCount.textContent = String(cur.captured_in_batch);
        batchIdNode.textContent = cur.current_batch || "—";
        toolbarMeta.textContent = (cur.classes || []).length + " " + bi("类", "classes") + " · " + (cur.total_samples || 0) + " " + bi("样本", "samples");
        (cur.classes || []).forEach(function (item) {
          var metaEl = classList.querySelector('[data-class-row="' + item.name + '"] .ds-class-row__meta');
          if (metaEl) metaEl.textContent = item.count + " " + bi("张", "img") + " · " + item.batches + " " + bi("批", "batches");
        });
        if (cur.capturing && !state.capturing) {
          state.capturing = true;
          startCaptureTimer();
        } else if (!cur.capturing && state.capturing) {
          stopCaptureTimer(false);
        }
        setCapturePill(state.capturing ? bi("采集中", "Capturing") : bi("未采集", "Idle"), state.capturing ? "live" : "neutral");
        renderCaptureAvailability();
        renderSteps();
      }

      function renderCurrent() {
        var cur = state.current;
        renderDatasetList();
        if (!cur || !cur.opened) {
          toolbarName.textContent = bi("未打开数据集", "No Dataset Opened");
          toolbarMeta.textContent = state.datasets.length ? bi("本机共 " + state.datasets.length + " 个数据集", state.datasets.length + " local dataset(s)") : "—";
          classesCount.textContent = bi("0 类", "0 cls");
          batchesCount.textContent = bi("0 批", "0 batches");
          noDatasetHint.hidden = false;
          classesWrap.hidden = true;
          classList.innerHTML = "";
          batchPills.innerHTML = '<span class="field-hint">' + esc(bi("打开数据集后展示真实批次分布。", "Open a dataset to inspect batch distribution.")) + "</span>";
          captureClass.innerHTML = "";
          captureTarget.textContent = bi("正在存入：未选择数据集", "Saving to: no dataset selected");
          setCapturePill(bi("未采集", "Idle"), "neutral");
          capturedCount.textContent = "—";
          batchIdNode.textContent = "—";
          totalSamples.textContent = "—";
          state.samples = [];
          state.filterClass = "";
          state.filterBatch = "";
          state.selectedSamplePath = "";
          state.splitInfo = null;
          state.checkInfo = null;
          splitRun.disabled = true;
          splitReason.textContent = bi("请先在左侧选择或创建数据集。", "Select or create a dataset on the left first.");
          splitStatusText.textContent = bi("尚未打开数据集，无法执行按批次划分。", "No dataset opened; batch-grouped split is unavailable.");
          splitResult.innerHTML = "";
          checkResult.innerHTML = '<p class="field-hint">' + esc(bi("先打开数据集以运行体检。", "Open a dataset to run integrity checks.")) + "</p>";
          setTrainLink(false, bi("先完成划分，再进入训练。", "Complete dataset splitting before training."));
          renderThumbs();
          renderSampleInspector();
          renderSteps();
          renderCaptureAvailability();
          return;
        }

        var classes = cur.classes || [];
        toolbarName.textContent = cur.name;
        toolbarMeta.textContent = classes.length + " " + bi("类", "classes") + " · " + (cur.total_samples || 0) + " " + bi("样本", "samples");
        classesCount.textContent = classes.length + " " + bi("类", "cls");
        noDatasetHint.hidden = true;
        classesWrap.hidden = false;
        totalSamples.textContent = String(cur.total_samples || 0);
        capturedCount.textContent = String(cur.captured_in_batch || 0);
        batchIdNode.textContent = cur.current_batch || "—";

        var selected = captureClass.value;
        if (!selected || !classes.some(function (item) { return item.name === selected; })) {
          selected = classes.length ? classes[0].name : "";
        }
        renderClassList(classes, selected);
        renderFilterOptions(classes);
        renderCaptureAvailability();
        setCapturePill(state.capturing ? bi("采集中", "Capturing") : bi("未采集", "Idle"), state.capturing ? "live" : "neutral");

        var hasClasses = classes.length > 0;
        splitRun.disabled = !hasClasses;
        splitReason.textContent = hasClasses ? bi("按采集批次切分，结果写入 split.json。", "Splits whole capture batches and writes split.json.") : bi("先添加至少 2 个类别再划分。", "Add at least 2 classes before splitting.");
        if (hasClasses) loadSplitStatus();
        loadCheck();
        loadSamples();
        renderSampleInspector();
        renderSteps();
      }

      function renderClassList(classes, selected) {
        if (!classes.length) {
          classList.innerHTML = '<p class="field-hint">' + esc(bi("当前数据集尚无类别，在下方添加至少 2 个类别。", "No classes yet—add at least 2 classes below.")) + "</p>";
        } else {
          classList.innerHTML = classes.map(function (item) {
            var active = state.filterClass === item.name;
            return '<div class="ds-class-row' + (active ? " is-active" : "") + '" data-class-row="' + esc(item.name) + '">' +
              '<button type="button" class="ds-class-row__select" data-filter-class="' + esc(item.name) + '">' +
                '<span class="ds-class-row__name">' + esc(item.display_name) + "</span>" +
                '<span class="ds-class-row__meta">' + esc(String(item.count)) + " " + esc(bi("张", "img")) + " · " + esc(String(item.batches)) + " " + esc(bi("批", "b")) + "</span>" +
              "</button>" +
              '<span class="ds-class-row__ops">' +
                '<button class="rp-icon-btn" type="button" data-rename="' + esc(item.name) + '" title="' + esc(bi("重命名类别", "Rename class")) + '">' + ico("edit", 12) + "</button>" +
                '<button class="rp-icon-btn" type="button" data-remove="' + esc(item.name) + '" title="' + esc(bi("删除类别", "Delete class")) + '">' + ico("trash", 12) + "</button>" +
              "</span>" +
            "</div>";
          }).join("");
        }

        captureClass.innerHTML = classes.length
          ? classes.map(function (item) {
              var attr = item.name === selected ? " selected" : "";
              return '<option value="' + esc(item.name) + '"' + attr + ">" +
                esc(item.display_name) + " (" + esc(String(item.count)) + " " + esc(bi("张", "img")) + ")</option>";
            }).join("")
          : '<option value="">' + esc(bi("（还没有类别）", "(No classes yet)")) + "</option>";

        var display = selected;
        classes.forEach(function (item) { if (item.name === selected) display = item.display_name; });
        captureTarget.textContent = bi("正在存入：", "Saving to: ") + state.current.name + " → " + (display || bi("（无类别）", "(none)"));
      }

      function renderFilterOptions(classes) {
        filterSelect.innerHTML = '<option value="">' + esc(bi("全部类别", "All classes")) + " (" +
          esc(String(state.current ? state.current.total_samples : 0)) + " " + esc(bi("张", "img")) + ")</option>" +
          classes.map(function (item) {
            var attr = item.name === state.filterClass ? " selected" : "";
            return '<option value="' + esc(item.name) + '"' + attr + ">" +
              esc(item.display_name) + " (" + esc(String(item.count)) + " " + esc(bi("张", "img")) + ")</option>";
          }).join("");
      }

      function resolveBatchId(sample) {
        if (!sample) return "loose";
        var norm = String(sample.path || "").replace(/\\/g, "/");
        var parts = norm.split("/").filter(Boolean);
        if (parts.length >= 4 && parts[0] === "images") {
          return parts[2];
        }
        return sample.batch || "loose";
      }

      function renderBatchPills() {
        var counts = {};
        state.samples.forEach(function (s) {
          var b = resolveBatchId(s);
          counts[b] = (counts[b] || 0) + 1;
        });
        var keys = Object.keys(counts);
        batchesCount.textContent = keys.length + " " + bi("批", "batches");
        if (!keys.length) {
          batchPills.innerHTML = '<span class="field-hint">' + esc(bi("当前筛选范围下暂无批次样本。", "No batch samples match the current filter.")) + "</span>";
          return;
        }
        var html = '<button type="button" class="ds-batch-pill' + (state.filterBatch === "" ? " is-active" : "") + '" data-batch="">' + esc(bi("全部", "All")) + " (" + state.samples.length + ")</button>";
        keys.forEach(function (b) {
          var shortLabel = b.length > 18 ? (b.slice(0, 10) + "…" + b.slice(-4)) : b;
          html += '<button type="button" class="ds-batch-pill' + (state.filterBatch === b ? " is-active" : "") + '" data-batch="' + esc(b) + '" title="' + esc(b) + '">' + esc(shortLabel) + " (" + counts[b] + ")</button>";
        });
        batchPills.innerHTML = html;
      }

      async function loadSamples() {
        if (!state.current || !state.current.opened) {
          state.samples = [];
          renderBatchPills();
          renderThumbs();
          return;
        }
        try {
          var data = await PVL.api("/api/datasets/samples" +
            (state.filterClass ? "?class=" + encodeURIComponent(state.filterClass) : ""));
          if (destroyed) return;
          state.samples = data.samples || [];
        } catch (error) {
          if (destroyed) return;
          var info = PVL.describeError(error);
          if (info.code !== "no_dataset") PVL.toast(bi("样本列表加载失败：", "Failed to load samples: ") + info.message, "danger");
          state.samples = [];
        }
        if (state.filterBatch && !state.samples.some(function (s) { return resolveBatchId(s) === state.filterBatch; })) {
          state.filterBatch = "";
        }
        renderBatchPills();
        renderThumbs();
        renderSampleInspector();
      }

      function filteredSamples() {
        if (!state.filterBatch) return state.samples;
        return state.samples.filter(function (s) { return resolveBatchId(s) === state.filterBatch; });
      }

      function renderThumbs() {
        var cur = state.current;
        if (!cur || !cur.opened) {
          galleryContext.textContent = bi("尚未打开数据集", "No dataset opened");
          thumbs.innerHTML = "";
          thumbsEmpty.hidden = false;
          thumbsEmptyTitle.textContent = bi("还没有打开数据集", "No Dataset Opened Yet");
          thumbsEmptyDesc.textContent = bi("在左侧选择一个已有数据集，或点击“新建”创建分类数据集后开始采集。", "Select an existing dataset on the left or click New to create one and start capturing.");
          return;
        }

        var list = filteredSamples();
        var ctxParts = [cur.name];
        ctxParts.push(state.filterClass ? (bi("类别：", "Class: ") + state.filterClass) : bi("全部类别", "All classes"));
        if (state.filterBatch) ctxParts.push(bi("批次：", "Batch: ") + state.filterBatch);
        ctxParts.push(bi("共 " + list.length + " 张", list.length + " images"));
        galleryContext.textContent = ctxParts.join(" · ");

        if (!list.length) {
          thumbs.innerHTML = "";
          thumbsEmpty.hidden = false;
          thumbsEmptyTitle.textContent = state.filterClass ? bi("该筛选条件下暂无图片", "No Images Match Filter") : bi("数据集里还没有样本图片", "No Samples Captured Yet");
          thumbsEmptyDesc.textContent = bi("连接旧手机后在右侧“采集”面板抓拍样本；每类至少拍摄 2 个独立批次才能划分验证集。", "Connect your phone and capture samples from the Capture tab on the right; each class needs at least 2 separate batches to split.");
          return;
        }

        thumbsEmpty.hidden = true;
        var shown = list.slice(0, SAMPLE_LIMIT);
        thumbs.innerHTML = shown.map(function (sample) {
          var cls = sample.class || "";
          var batch = resolveBatchId(sample);
          var selected = sample.path === state.selectedSamplePath;
          return '<figure class="ds-photo-tile' + (selected ? " is-selected" : "") + '" data-select-path="' + esc(sample.path) + '">' +
            '<div class="ds-photo-tile__media">' +
              '<img src="' + esc(sample.url) + '" alt="' + esc(bi("样本 ", "Sample ") + sample.path) + '" loading="lazy">' +
              '<button class="ds-photo-tile__del" type="button" data-delete="' + esc(sample.path) + '" title="' + esc(bi("删除此样本", "Delete sample")) + '" aria-label="' + esc(bi("删除样本 ", "Delete sample ") + sample.path) + '">' + ico("trash", 12) + "</button>" +
            "</div>" +
            '<figcaption class="ds-photo-tile__meta">' +
              '<span class="ds-photo-tile__cls">' + esc(cls) + "</span>" +
              '<span class="ds-photo-tile__batch" title="' + esc(batch) + '">' + esc(batch) + "</span>" +
            "</figcaption>" +
          "</figure>";
        }).join("");

        if (list.length > shown.length) {
          thumbs.innerHTML += '<p class="field-hint" style="grid-column:1 / -1">' + esc(bi("当前展示前 " + shown.length + " 张（共 " + list.length + " 张），可使用类别或批次筛选缩小视图。", "Showing first " + shown.length + " of " + list.length + " images. Use class or batch filters to narrow down.")) + "</p>";
        }
      }

      function renderSampleInspector() {
        var cur = state.current;
        if (!cur || !cur.opened) {
          sampleInspector.innerHTML =
            '<div class="studio-section">' +
              '<div class="studio-section__head"><span>' + esc(bi("样本与资产属性", "Sample & Dataset Inspector")) + "</span></div>" +
              '<p class="field-hint">' + esc(bi("尚未打开数据集。打开后点击画廊中任意样本，即可查看高清预览、归属类别、采集批次与本地路径。", "No dataset opened. Once opened, click any gallery image to inspect its preview, class, batch ID, and local path.")) + "</p>" +
            "</div>";
          return;
        }

        var selected = state.samples.find(function (s) { return s.path === state.selectedSamplePath; });
        var html = "";
        if (selected) {
          html +=
            '<div class="studio-section">' +
              '<div class="studio-section__head">' +
                "<span>" + esc(bi("选中样本预览", "Selected Sample")) + "</span>" +
                '<button class="btn btn-danger btn-xs" type="button" id="ds-insp-delete" data-delete="' + esc(selected.path) + '">' + ico("trash", 12) + " " + esc(bi("删除", "Delete")) + "</button>" +
              "</div>" +
              '<div class="ds-preview-box"><img src="' + esc(selected.url) + '" alt="' + esc(selected.path) + '"></div>' +
              '<div class="dev-param-list">' +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("所属类别", "Class")) + '</span><span class="dev-param-row__v">' + esc(selected.class || "—") + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("采集批次", "Capture Batch")) + '</span><span class="dev-param-row__v">' + esc(resolveBatchId(selected)) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("样本文件", "Filename")) + '</span><span class="dev-param-row__v">' + esc(selected.sample || selected.path.split("/").pop()) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("相对路径", "Relative Path")) + '</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal;text-align:right">' + esc(selected.path) + "</span></div>" +
              "</div>" +
            "</div>";
        } else {
          html +=
            '<div class="studio-section">' +
              '<div class="studio-section__head"><span>' + esc(bi("选中样本预览", "Selected Sample")) + "</span></div>" +
              '<p class="field-hint">' + esc(bi("点击中央画廊中的任意图片查看原图详情与批次归属。", "Click any thumbnail in the gallery to inspect full resolution and batch metadata.")) + "</p>" +
            "</div>";
        }

        var totalBatches = (cur.classes || []).reduce(function (acc, c) { return acc + (c.batches || 0); }, 0);
        html +=
          '<div class="studio-section">' +
            '<div class="studio-section__head"><span>' + esc(bi("数据集资产统计", "Dataset Statistics")) + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("数据集名称", "Dataset Name")) + '</span><span class="dev-param-row__v">' + esc(cur.name) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("任务类型", "Task Type")) + '</span><span class="dev-param-row__v">' + esc(bi("图像分类（无框标注）", "Image Classification (no boxes)")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("类别数 / 批次数", "Classes / Batches")) + '</span><span class="dev-param-row__v">' + (cur.classes || []).length + " " + esc(bi("类", "cls")) + " · " + totalBatches + " " + esc(bi("批", "batches")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("样本总数", "Total Samples")) + '</span><span class="dev-param-row__v">' + (cur.total_samples || 0) + " " + esc(bi("张", "images")) + "</span></div>" +
            "</div>" +
            '<div class="dev-note-line mono" style="word-break:break-all">' + esc(cur.root || "") + "</div>" +
          "</div>";

        sampleInspector.innerHTML = html;
      }

      async function pollDevice() {
        if (pollLocks.device || destroyed) return;
        pollLocks.device = true;
        try {
          var status = await PVL.api("/api/device/status");
          if (destroyed) return;
          if (!status.connected) {
            state.deviceConnected = false;
            state.deviceReason = bi("尚未连接手机，请先在设备管理或视觉实验室连接旧手机。", "No phone connected. Connect one in Devices or Vision Lab first.");
          } else if (status.state !== "Streaming") {
            state.deviceConnected = false;
            state.deviceReason = bi("手机未在推流（", "Phone is not streaming (") + trState(status.state, status.state_label) + bi("）。", ").");
          } else if (status.frame_stale) {
            state.deviceConnected = false;
            state.deviceReason = bi("已连接但当前无新帧，请确认手机 App 在前台推流。", "Connected but stream is stalled; keep the Android app active in the foreground.");
          } else {
            state.deviceConnected = true;
            state.deviceReason = "";
          }
          devicePill.classList.remove("pill-neutral", "pill-success", "pill-warning", "pill-danger", "pill-live");
          devicePill.classList.add(state.deviceConnected ? "pill-live" : "pill-neutral");
          devicePillText.textContent = state.deviceConnected ? bi("手机推流就绪", "Phone Stream Ready") : bi("手机未连接（只读浏览）", "Phone Offline (Read-only)");
        } catch (error) {
          if (destroyed) return;
          state.deviceConnected = false;
          state.deviceReason = bi("读取设备状态失败：", "Failed to read device status: ") + PVL.describeError(error).message;
          devicePill.classList.remove("pill-live", "pill-success");
          devicePill.classList.add("pill-warning");
          devicePillText.textContent = bi("设备状态读取失败", "Device status unavailable");
        } finally {
          pollLocks.device = false;
        }
        renderCaptureAvailability();
      }

      async function captureOnce() {
        if (state.captureBusy) return;
        var className = captureClass.value;
        if (!className) {
          PVL.toast(bi("请先添加并选择一个采集类别", "Add and select a target class first"), "warning");
          return;
        }
        state.captureBusy = true;
        renderCaptureAvailability();
        try {
          var result = await PVL.api("/api/datasets/capture/one", { method: "POST", body: { class: className } });
          state.current = result.dataset || state.current;
          capturedCount.textContent = String(result.captured);
          batchIdNode.textContent = result.batch_id || "—";
          totalSamples.textContent = String(state.current ? state.current.total_samples : "—");
          applyCurrentSnapshot();
          if (!state.capturing) {
            loadSamples();
            loadCheck();
            logLine("ok", "dataset", bi("单次采集成功：", "Captured single frame: ") + className + " (" + (result.batch_id || "") + ")");
          }
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast(bi("采集失败：", "Capture failed: ") + info.message, "danger");
          logLine("error", "dataset", bi("采集失败：", "Capture failed: ") + info.message);
          if (state.capturing) {
            stopCaptureTimer(true);
            await stopBackendCapture();
          }
        } finally {
          state.captureBusy = false;
          renderCaptureAvailability();
        }
      }

      function startCaptureTimer() {
        stopCaptureTimer(false);
        var interval = parseInt(intervalInput.value || CAPTURE_INTERVAL_DEFAULT, 10);
        if (!(interval >= CAPTURE_INTERVAL_MIN && interval <= CAPTURE_INTERVAL_MAX)) {
          interval = CAPTURE_INTERVAL_DEFAULT;
          intervalInput.value = String(interval);
          PVL.toast(bi("采集间隔已重置为 ", "Capture interval reset to ") + interval + "ms", "warning");
        }
        state.captureTimer = setInterval(function () {
          if (destroyed || !state.capturing) return;
          captureOnce();
        }, interval);
      }

      function stopCaptureTimer(showToast) {
        if (state.captureTimer) {
          clearInterval(state.captureTimer);
          state.captureTimer = null;
        }
        state.capturing = false;
        renderCaptureAvailability();
        if (showToast) setCapturePill(bi("已停止", "Stopped"), "warning");
      }

      async function stopBackendCapture() {
        try {
          var data = await PVL.api("/api/datasets/capture/stop", { method: "POST", body: {} });
          state.current = data;
          applyCurrentSnapshot();
        } catch (error) {
          PVL.toast(bi("结束采集批次失败：", "Failed to close capture batch: ") + PVL.describeError(error).message, "warning");
        }
      }

      async function startCapture() {
        var className = captureClass.value;
        if (!className) {
          PVL.toast(bi("请先添加并选择一个采集类别", "Add and select a target class first"), "warning");
          return;
        }
        captureStartBtn.disabled = true;
        try {
          var data = await PVL.api("/api/datasets/capture/start", { method: "POST", body: { class: className } });
          state.current = data;
          state.capturing = true;
          setCapturePill(bi("采集中", "Capturing"), "live");
          applyCurrentSnapshot();
          startCaptureTimer();
          logLine("info", "dataset", bi("开启连续采集批次：", "Started burst capture batch: ") + className);
          PVL.toast(bi("已开启连续采集批次", "Burst capture started"), "info");
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast(bi("无法开始采集：", "Unable to start capture: ") + info.message, "danger");
          state.capturing = false;
          renderCaptureAvailability();
          pollDevice();
        }
      }

      async function stopCapture() {
        captureStopBtn.disabled = true;
        stopCaptureTimer(false);
        var saved = capturedCount.textContent;
        await stopBackendCapture();
        loadSamples();
        loadCheck();
        loadSplitStatus();
        setCapturePill(bi("未采集", "Idle"), "neutral");
        logLine("ok", "dataset", bi("结束连续采集，本批次 " + saved + " 张", "Burst capture stopped; saved " + saved + " images"));
        PVL.toast(bi("已停止采集，本批次共 " + saved + " 张", "Capture stopped (" + saved + " images in batch)"), "success");
      }

      async function loadCheck() {
        if (!state.current || !state.current.opened) {
          state.checkInfo = null;
          checkResult.innerHTML = '<p class="field-hint">' + esc(bi("先打开数据集以运行体检。", "Open a dataset to run integrity checks.")) + "</p>";
          renderSteps();
          return;
        }
        try {
          state.checkInfo = await PVL.api("/api/datasets/check");
          if (destroyed) return;
          renderCheck(state.checkInfo);
        } catch (error) {
          if (destroyed) return;
          checkResult.innerHTML = '<div class="banner banner-danger"><strong>' + esc(bi("体检失败", "Check Failed")) + "</strong><p>" + esc(PVL.describeError(error).message) + "</p></div>";
        }
        renderSteps();
      }

      function renderCheck(info) {
        var problems = info.problems || [];
        var warnings = info.warnings || [];
        var counts = info.class_counts || {};
        var html = '<div class="banner ' + (problems.length ? "banner-danger" : "banner-success") + '">' +
          "<strong>" + esc(problems.length ? bi("存在 " + problems.length + " 项阻断问题", problems.length + " blocking issue(s) found") : bi("体检通过，可执行划分", "Health check passed — ready to split")) + "</strong>" +
          "<p>" + esc(problems.length ? bi("需先补齐阻断项，再划分训练/验证集。", "Resolve blocking items before generating a train/val split.") : bi("数据集满足按批次切分条件。", "Dataset satisfies batch-grouped splitting requirements.")) + "</p></div>";

        if (problems.length || warnings.length) {
          html += '<div class="tr-check-list" style="margin-top:8px">';
          problems.forEach(function (p) {
            html += '<div class="tr-check-row"><span class="badge badge-danger">' + esc(bi("阻断", "Blocker")) + "</span><span>" + esc(p) + "</span></div>";
          });
          warnings.forEach(function (w) {
            html += '<div class="tr-check-row"><span class="badge badge-warning">' + esc(bi("提醒", "Warning")) + "</span><span>" + esc(w) + "</span></div>";
          });
          html += "</div>";
        }

        var classLines = Object.keys(counts).map(function (n) { return esc(n) + " " + esc(String(counts[n])); }).join(" · ");
        html += '<div class="dev-param-list" style="margin-top:8px">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("总样本数", "Total Samples")) + '</span><span class="dev-param-row__v">' + esc(String(info.total)) + " " + esc(bi("张", "img")) + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("类别分布", "Per-Class Count")) + '</span><span class="dev-param-row__v">' + (classLines || "—") + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("可否划分", "Ready to Split")) + '</span><span class="dev-param-row__v">' + esc(info.ready ? bi("可以", "Yes") : bi("暂不可", "Not yet")) + "</span></div>" +
        "</div>";
        checkResult.innerHTML = html;
      }

      async function loadSplitStatus() {
        if (!state.current || !state.current.opened) return;
        try {
          state.splitInfo = await PVL.api("/api/datasets/split");
          if (destroyed) return;
          renderSplitStatus(state.splitInfo);
        } catch (error) {
          if (destroyed) return;
          var info = PVL.describeError(error);
          splitStatusText.textContent = bi("读取划分状态失败：", "Failed to read split status: ") + info.message;
        }
        renderSteps();
      }

      function renderSplitCounts(result) {
        var rows = "";
        var byClass = function (label, map) {
          var keys = Object.keys(map || {});
          if (!keys.length) return "";
          return '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(label) + '</span><span class="dev-param-row__v">' +
            keys.map(function (n) { return esc(n) + ":" + esc(String(map[n])); }).join(" · ") + "</span></div>";
        };
        var leakRow = "";
        if (typeof result.has_leakage === "boolean") {
          var sharedCount = (result.shared_batches || []).length;
          leakRow = '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("批次防泄漏检查", "Leakage Verification")) + '</span><span class="dev-param-row__v">' +
            (result.has_leakage
              ? ('<span style="color:var(--status-red)">' + esc(bi("发现 " + sharedCount + " 处跨集批次重叠", sharedCount + " cross-split batch overlap(s)")) + "</span>")
              : '<span style="color:var(--status-green)">' + esc(bi("无批次泄漏", "Zero batch leakage")) + "</span>") +
            "</span></div>";
        }
        rows += '<div class="dev-param-list">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("训练集 / 验证集", "Train / Val")) + '</span><span class="dev-param-row__v">' + esc(String(result.train)) + " / " + esc(String(result.val)) + " " + esc(bi("张", "img")) + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("比例 / 种子", "Ratio / Seed")) + '</span><span class="dev-param-row__v">' + Math.round(result.val_ratio * 100) + "% · seed " + esc(String(result.seed)) + "</span></div>" +
          leakRow +
          byClass(bi("训练按类", "Train by Class"), result.train_by_class) +
          byClass(bi("验证按类", "Val by Class"), result.val_by_class) +
        "</div>";
        (result.problems || []).forEach(function (item) {
          rows += '<div class="banner banner-danger" style="margin-top:6px"><p>' + esc(item) + "</p></div>";
        });
        (result.warnings || []).forEach(function (item) {
          rows += '<div class="banner banner-warning" style="margin-top:6px"><p>' + esc(item) + "</p></div>";
        });
        return rows;
      }

      function renderSplitStatus(status) {
        if (!status.exists) {
          splitStatusText.textContent = bi("尚未生成 split.json：执行按批次划分后，模型训练页才能读取验证集。", "No split.json yet: run a batch-grouped split so Model Training can load the validation set.");
          splitResult.innerHTML = "";
          setTrainLink(false, bi("先完成划分，再进入训练。", "Complete dataset splitting before training."));
          return;
        }
        splitStatusText.textContent = bi("已存在 split.json：", "Active split.json: ") + status.path + " (seed " + status.seed + ", " + bi("目标验证比例 ", "target val ratio ") + Math.round(status.val_ratio * 100) + "%).";
        splitResult.innerHTML = renderSplitCounts({
          train: status.train,
          val: status.val,
          train_by_class: status.train_by_class || {},
          val_by_class: status.val_by_class || {},
          shared_batches: status.shared_batches || [],
          has_leakage: status.has_leakage,
          seed: status.seed,
          val_ratio: status.val_ratio,
          problems: status.problems || [],
          warnings: status.warnings || [],
        });
        setTrainLink(true, bi("划分已就绪：模型训练页将直接加载此 split.json。", "Split ready: Model Training will load this split.json directly."));
      }

      async function runSplit() {
        clearError(splitError);
        var ratio = parseFloat(ratioInput.value);
        var seed = parseInt(seedInput.value || "1234", 10);
        if (!(ratio > 0 && ratio < 1)) {
          showError(splitError, bi("验证集比例必须在 0 和 1 之间（如 0.2）。", "Validation ratio must be strictly between 0 and 1 (e.g., 0.2)."));
          ratioInput.focus();
          return;
        }
        if (!(seed >= 0)) {
          showError(splitError, bi("随机种子必须是非负整数。", "Random seed must be a non-negative integer."));
          seedInput.focus();
          return;
        }
        splitRun.disabled = true;
        splitRun.textContent = bi("划分中…", "Splitting…");
        try {
          var result = await PVL.api("/api/datasets/split", { method: "POST", body: { val_ratio: ratio, seed: seed } });
          state.splitInfo = Object.assign({ exists: true }, result);
          splitResult.innerHTML = renderSplitCounts(result);
          splitStatusText.textContent = bi("划分文件已写入：", "Split written to: ") + result.split_path;
          setTrainLink(true, bi("划分已就绪：模型训练页将直接加载此 split.json。", "Split ready: Model Training will load this split.json directly."));
          logLine("ok", "dataset", bi("按批次划分完成：训练 " + result.train + " / 验证 " + result.val, "Batch split complete: train " + result.train + " / val " + result.val));
          PVL.toast(bi("划分完成：训练 " + result.train + " 张 / 验证 " + result.val + " 张", "Split complete: " + result.train + " train / " + result.val + " val"), "success");
          renderSteps();
          loadCheck();
        } catch (error) {
          var info = PVL.describeError(error);
          showError(splitError, bi("划分失败：", "Split failed: ") + info.message, info.hint);
          PVL.toast(bi("划分失败：", "Split failed: ") + info.message, "danger");
        } finally {
          splitRun.disabled = !(state.current && state.current.opened);
          splitRun.textContent = bi("执行按批次划分", "Run Batch Split");
        }
      }

      async function deleteSample(path) {
        if (!path) return;
        var ok = window.confirm(bi("删除这张样本？\n" + path + "\n删除后无法从本页恢复。", "Delete this sample?\n" + path + "\nThis cannot be undone from the web UI."));
        if (!ok) return;
        try {
          var data = await PVL.api("/api/datasets/samples/delete", { method: "POST", body: { path: path } });
          state.current = data;
          state.samples = state.samples.filter(function (item) { return item.path !== path; });
          if (state.selectedSamplePath === path) state.selectedSamplePath = "";
          PVL.toast(bi("已删除 1 张样本", "Deleted 1 sample"), "info");
          renderBatchPills();
          renderThumbs();
          renderSampleInspector();
          applyCurrentSnapshot();
          renderFilterOptions(state.current.classes || []);
          loadCheck();
        } catch (error) {
          PVL.toast(bi("删除失败：", "Delete failed: ") + PVL.describeError(error).message, "danger");
        }
      }

      toggleCreateBtn.addEventListener("click", function () {
        createForm.hidden = !createForm.hidden;
        if (!createForm.hidden) root.querySelector("#ds-new-name").focus();
      });
      cancelCreateBtn.addEventListener("click", function () {
        createForm.hidden = true;
        clearError(createError);
      });

      createForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        var name = root.querySelector("#ds-new-name").value.trim();
        var classes = root.querySelector("#ds-new-classes").value
          .split(/[,，;；]/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (!name) {
          showError(createError, bi("请填写数据集名称。", "Please enter a dataset name."));
          root.querySelector("#ds-new-name").focus();
          return;
        }
        clearError(createError);
        var btn = root.querySelector("#ds-create-btn");
        btn.disabled = true;
        try {
          var data = await PVL.api("/api/datasets/create", { method: "POST", body: { name: name, classes: classes } });
          state.current = data;
          state.filterClass = "";
          state.filterBatch = "";
          state.selectedSamplePath = "";
          createForm.hidden = true;
          root.querySelector("#ds-new-name").value = "";
          root.querySelector("#ds-new-classes").value = "";
          PVL.toast(bi("已创建并打开数据集 ", "Created and opened dataset ") + (data.name || name), "success");
          await loadDatasets();
          renderCurrent();
          loadSplitStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          showError(createError, bi("创建失败：", "Create failed: ") + info.message, info.hint);
        } finally {
          btn.disabled = false;
        }
      });

      listBox.addEventListener("click", async function (event) {
        var btn = event.target.closest("[data-open]");
        if (!btn) return;
        var openRoot = btn.getAttribute("data-open");
        if (!openRoot || (state.current && state.current.opened && state.current.root === openRoot)) return;
        try {
          var data = await PVL.api("/api/datasets/open", { method: "POST", body: { root: openRoot } });
          state.current = data;
          state.filterClass = "";
          state.filterBatch = "";
          state.selectedSamplePath = "";
          PVL.toast(bi("已切换至数据集 ", "Switched to dataset ") + (data.name || ""), "success");
          await loadDatasets();
          renderCurrent();
          loadSplitStatus();
        } catch (error) {
          PVL.toast(bi("打开失败：", "Open failed: ") + PVL.describeError(error).message, "danger");
        }
      });

      addClassBtn.addEventListener("click", async function () {
        var name = addClassInput.value.trim();
        if (!name) {
          PVL.toast(bi("请填写类别名称", "Please enter a class name"), "warning");
          addClassInput.focus();
          return;
        }
        try {
          var data = await PVL.api("/api/datasets/classes/add", { method: "POST", body: { name: name } });
          state.current = data;
          addClassInput.value = "";
          PVL.toast(bi("已添加类别 ", "Added class ") + name, "success");
          renderCurrent();
        } catch (error) {
          PVL.toast(bi("添加类别失败：", "Failed to add class: ") + PVL.describeError(error).message, "danger");
        }
      });

      addClassInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") {
          ev.preventDefault();
          addClassBtn.click();
        }
      });

      classList.addEventListener("click", async function (event) {
        var renameBtn = event.target.closest("[data-rename]");
        var removeBtn = event.target.closest("[data-remove]");
        var selectBtn = event.target.closest("[data-filter-class]");

        if (renameBtn) {
          var oldName = renameBtn.getAttribute("data-rename");
          var answer = window.prompt(bi("将类别 “" + oldName + "” 重命名为：", "Rename class \"" + oldName + "\" to:"), oldName);
          if (answer === null) return;
          var nextName = answer.trim();
          if (!nextName || nextName === oldName) return;
          try {
            var data = await PVL.api("/api/datasets/classes/rename", { method: "POST", body: { name: oldName, new_name: nextName } });
            state.current = data;
            if (state.filterClass === oldName) state.filterClass = nextName;
            PVL.toast(bi("已重命名为 ", "Renamed to ") + nextName, "success");
            renderCurrent();
          } catch (error) {
            PVL.toast(bi("重命名失败：", "Rename failed: ") + PVL.describeError(error).message, "danger");
          }
          return;
        }
        if (removeBtn) {
          var name = removeBtn.getAttribute("data-remove");
          var ok = window.confirm(bi("删除类别 “" + name + "”？\n该类别下已采集的图片将一并移除且不可恢复。", "Delete class \"" + name + "\"?\nAll captured images in this class will be permanently removed."));
          if (!ok) return;
          try {
            var removed = await PVL.api("/api/datasets/classes/remove", { method: "POST", body: { name: name } });
            state.current = removed;
            if (state.filterClass === name) state.filterClass = "";
            PVL.toast(bi("已删除类别 ", "Deleted class ") + name, "info");
            renderCurrent();
          } catch (error) {
            PVL.toast(bi("删除类别失败：", "Delete failed: ") + PVL.describeError(error).message, "danger");
          }
          return;
        }
        if (selectBtn) {
          var cls = selectBtn.getAttribute("data-filter-class");
          state.filterClass = (state.filterClass === cls) ? "" : cls;
          state.filterBatch = "";
          filterSelect.value = state.filterClass;
          renderClassList((state.current && state.current.classes) || [], captureClass.value);
          loadSamples();
        }
      });

      batchPills.addEventListener("click", function (event) {
        var pill = event.target.closest("[data-batch]");
        if (!pill) return;
        state.filterBatch = pill.getAttribute("data-batch") || "";
        renderBatchPills();
        renderThumbs();
      });

      filterSelect.addEventListener("change", function () {
        state.filterClass = filterSelect.value;
        state.filterBatch = "";
        renderClassList((state.current && state.current.classes) || [], captureClass.value);
        loadSamples();
      });

      densityNormal.addEventListener("click", function () {
        thumbs.classList.remove("is-compact");
        densityNormal.classList.add("is-active");
        densityNormal.setAttribute("aria-pressed", "true");
        densityCompact.classList.remove("is-active");
        densityCompact.setAttribute("aria-pressed", "false");
      });

      densityCompact.addEventListener("click", function () {
        thumbs.classList.add("is-compact");
        densityCompact.classList.add("is-active");
        densityCompact.setAttribute("aria-pressed", "true");
        densityNormal.classList.remove("is-active");
        densityNormal.setAttribute("aria-pressed", "false");
      });

      thumbs.addEventListener("click", function (event) {
        var delBtn = event.target.closest("[data-delete]");
        if (delBtn) {
          event.stopPropagation();
          deleteSample(delBtn.getAttribute("data-delete"));
          return;
        }
        var tile = event.target.closest("[data-select-path]");
        if (tile) {
          state.selectedSamplePath = tile.getAttribute("data-select-path") || "";
          renderThumbs();
          renderSampleInspector();
          switchTab("inspect");
        }
      });

      sampleInspector.addEventListener("click", function (event) {
        var delBtn = event.target.closest("[data-delete]");
        if (delBtn) deleteSample(delBtn.getAttribute("data-delete"));
      });

      captureClass.addEventListener("change", function () {
        var cur = state.current;
        if (!cur || !cur.opened) return;
        var selected = captureClass.value;
        var display = selected;
        (cur.classes || []).forEach(function (item) { if (item.name === selected) display = item.display_name; });
        captureTarget.textContent = bi("正在存入：", "Saving to: ") + cur.name + " → " + display;
      });

      captureOneBtn.addEventListener("click", function () { captureOnce(); });
      captureStartBtn.addEventListener("click", function () { startCapture(); });
      captureStopBtn.addEventListener("click", function () { stopCapture(); });
      checkRefresh.addEventListener("click", function () { loadCheck(); });
      splitRun.addEventListener("click", function () { runSplit(); });

      renderCaptureAvailability();
      renderSteps();
      renderSampleInspector();
      loadDatasets();
      loadCurrent(false);
      pollDevice();

      timers.device = setInterval(pollDevice, DEVICE_POLL_MS);
      timers.current = setInterval(function () {
        if (!destroyed && state.current && state.current.opened) loadCurrent(true);
      }, CURRENT_POLL_MS);

      return function cleanup() {
        destroyed = true;
        if (state.captureTimer) { clearInterval(state.captureTimer); state.captureTimer = null; }
        if (timers.current) { clearInterval(timers.current); timers.current = null; }
        if (timers.device) { clearInterval(timers.device); timers.device = null; }
        state.capturing = false;
        if (state.current && state.current.opened && state.current.capturing) {
          PVL.api("/api/datasets/capture/stop", { method: "POST", body: {} }).catch(function () {});
        }
      };
    },
  };

  window.PVL_PAGES = window.PVL_PAGES || {};
  window.PVL_PAGES.dataset = page;
})();

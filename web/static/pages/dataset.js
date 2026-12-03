/**
 * RePhone AI — 数据集工作区（Phase 4：Apple Photos × Lightroom × Linear 三栏架构）
 *
 * 布局结构：
 *   - 上下文工作流衔接条（设备连接 → 视觉实验 → 数据集采集 → 模型训练… + 第 4 课原理参考）
 *   - 顶工具栏：当前数据集、四步进度胶囊（建集/采集/体检/划分）、手机推流态与进入训练入口
 *   - 左栏（248px）：本机数据集目录（可折叠新建表单）+ 类别管理 + 采集批次分布筛选
 *   - 中央画廊（1fr）：清晰的上下文状态栏 + 分类样本缩略图网格 + 密度切换
 *   - 右侧检查器（308px）：三标签（采集控制 ｜ 体检与划分 ｜ 样本与资产详情）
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

          // ---- 顶部工具栏 ---- //
          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title" id="ds-toolbar-name">未打开数据集</span>' +
              '<span class="studio-toolbar__meta" id="ds-toolbar-meta">—</span>' +
              '<div class="ds-step-strip" aria-label="数据集准备状态">' +
                '<span class="ds-step-chip" id="ds-chip-create">1 建集</span>' +
                '<span class="ds-step-chip" id="ds-chip-capture">2 采集</span>' +
                '<span class="ds-step-chip" id="ds-chip-check">3 体检</span>' +
                '<span class="ds-step-chip" id="ds-chip-split">4 划分</span>' +
              "</div>" +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<span class="pill pill-neutral" id="ds-device-pill">' +
                '<span class="pill-dot" aria-hidden="true"></span>' +
                '<span id="ds-device-pill-text">检测手机连接…</span>' +
              "</span>" +
              '<a class="btn btn-secondary btn-xs is-disabled" href="#/train" id="ds-goto-train" aria-disabled="true">' +
                "进入模型训练 " + ico("arrowRight", 12) + "</a>" +
            "</div>" +
          "</div>" +

          // ---- 三栏主体 ---- //
          '<div class="studio-split">' +

            // === 左栏：资源列表（数据集 + 类别 + 批次） === //
            '<aside class="studio-pane studio-pane--left" aria-label="数据集与类别资源">' +
              '<div class="studio-pane__head">' +
                '<span>数据集目录 <span class="mono" id="ds-count-badge">0</span></span>' +
                '<button class="btn btn-ghost btn-xs" type="button" id="ds-toggle-create">' + ico("plus", 12) + " 新建</button>" +
              "</div>" +
              '<div class="studio-pane__body">' +

                // 折叠新建抽屉
                '<form class="ds-create-drawer" id="ds-create-form" hidden novalidate>' +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-new-name">数据集名称</label>' +
                    '<input class="field-input" id="ds-new-name" type="text" autocomplete="off" spellcheck="false" placeholder="my-objects">' +
                    '<p class="field-hint">字母/数字/<code>_</code>/<code>-</code>/<code>.</code>，存本机不上传。</p>' +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-new-classes">初始类别（逗号分隔）</label>' +
                    '<input class="field-input" id="ds-new-classes" type="text" autocomplete="off" spellcheck="false" placeholder="apple, banana">' +
                  "</div>" +
                  '<p class="field-error" id="ds-create-error" hidden></p>' +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-xs grow" type="submit" id="ds-create-btn">创建并打开</button>' +
                    '<button class="btn btn-ghost btn-xs" type="button" id="ds-cancel-create">取消</button>' +
                  "</div>" +
                "</form>" +

                // 数据集切换列表
                '<div class="studio-section">' +
                  '<div class="ds-resource-list" id="ds-list" role="listbox" aria-label="本机数据集列表"></div>' +
                  '<p class="field-hint" id="ds-list-empty" hidden>本机尚无数据集，点击右上角“新建”创建第一个。</p>' +
                "</div>" +

                // 类别管理
                '<div class="studio-section" id="ds-classes-sec">' +
                  '<div class="studio-section__head">' +
                    "<span>类别管理</span>" +
                    '<span class="mono" id="ds-classes-count">0 类</span>' +
                  "</div>" +
                  '<div id="ds-no-dataset-hint" class="field-hint">请先打开或创建一个数据集。</div>' +
                  '<div id="ds-classes-wrap" hidden>' +
                    '<div class="ds-resource-list" id="ds-class-list"></div>' +
                    '<div style="display:flex;align-items:center;gap:6px;margin-top:8px">' +
                      '<input class="field-input" id="ds-add-class" type="text" autocomplete="off" spellcheck="false" placeholder="新增类别名…" aria-label="新增类别" style="flex:1;min-width:0;height:28px;font-size:12px">' +
                      '<button class="btn btn-secondary btn-xs" type="button" id="ds-add-class-btn" style="flex:none">添加</button>' +
                    "</div>" +
                  "</div>" +
                "</div>" +

                // 采集批次筛选
                '<div class="studio-section" id="ds-batches-sec">' +
                  '<div class="studio-section__head">' +
                    "<span>采集批次</span>" +
                    '<span class="mono" id="ds-batches-count">0 批</span>' +
                  "</div>" +
                  '<div class="ds-batch-pills" id="ds-batch-pills">' +
                    '<span class="field-hint">打开数据集后展示真实批次分布。</span>' +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</aside>" +

            // === 中央：图像画廊（Lightroom / Apple Photos） === //
            '<section class="studio-pane studio-pane--center" aria-label="样本图像画廊">' +
              '<div class="ds-gallery-bar">' +
                '<div class="studio-toolbar__group">' +
                  '<span id="ds-gallery-context" style="color:var(--text-primary);font-weight:550">尚未打开数据集</span>' +
                  '<span class="badge badge-neutral" title="本平台为图像分类工作流，不提供目标检测框标注">图像分类</span>' +
                "</div>" +
                '<div class="studio-toolbar__group">' +
                  '<select class="field-select" id="ds-sample-filter" aria-label="按类别筛选" style="height:26px;font-size:12px;width:auto;min-width:128px">' +
                    '<option value="">全部类别</option>' +
                  "</select>" +
                  '<div class="rp-segmented" role="group" aria-label="画廊视图密度">' +
                    '<button type="button" id="ds-density-normal" class="is-active" aria-pressed="true">标准</button>' +
                    '<button type="button" id="ds-density-compact" aria-pressed="false">紧凑</button>' +
                  "</div>" +
                "</div>" +
              "</div>" +

              '<div class="ds-gallery-scroll">' +
                '<div class="ds-photo-grid" id="ds-thumbs"></div>' +
                '<div class="empty-state" id="ds-thumbs-empty" hidden style="margin-top:28px">' +
                  '<h3 id="ds-thumbs-empty-title">还没有打开数据集</h3>' +
                  '<p id="ds-thumbs-empty-desc">在左侧选择本机数据集，或点击“新建”创建分类数据集。每张样本均归属明确的类别与采集批次。</p>' +
                "</div>" +
              "</div>" +
            "</section>" +

            // === 右栏：属性与作业检查器（采集 ｜ 体检与划分 ｜ 样本详情） === //
            '<aside class="studio-pane studio-pane--right" aria-label="采集、体检与样本检查器">' +
              '<div class="studio-tabbar" role="tablist">' +
                '<button class="studio-tab is-active" type="button" role="tab" aria-selected="true" data-dstab="capture">' +
                  '<span class="status-dot" id="ds-tab-dot-capture"></span>采集' +
                "</button>" +
                '<button class="studio-tab" type="button" role="tab" aria-selected="false" data-dstab="split">' +
                  '<span class="status-dot" id="ds-tab-dot-split"></span>体检与划分' +
                "</button>" +
                '<button class="studio-tab" type="button" role="tab" aria-selected="false" data-dstab="inspect">样本详情</button>' +
              "</div>" +

              // Tab 1: 实时采集
              '<div class="studio-pane__body" id="ds-panel-capture">' +
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>实时图像采集</span>" +
                    '<span class="pill pill-neutral" id="ds-capture-pill"><span class="pill-dot"></span><span id="ds-capture-pill-text">未采集</span></span>' +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-capture-class">存入目标类别</label>' +
                    '<select class="field-select" id="ds-capture-class"></select>' +
                    '<p class="field-hint" id="ds-capture-target">正在存入：未选择数据集</p>' +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="ds-interval">连续采集间隔（毫秒）</label>' +
                    '<input class="field-input mono" id="ds-interval" type="number" min="' + CAPTURE_INTERVAL_MIN + '" max="' + CAPTURE_INTERVAL_MAX + '" step="50" value="' + CAPTURE_INTERVAL_DEFAULT + '">' +
                    '<p class="field-hint">建议 500ms 左右，拍完一批后换角度再启下一批。</p>' +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-secondary btn-sm" type="button" id="ds-capture-one" disabled>' + ico("camera", 13) + " 采集一张</button>" +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="ds-capture-start" disabled>' + ico("play", 12) + " 开始连续采集</button>" +
                    '<button class="btn btn-danger btn-sm grow" type="button" id="ds-capture-stop" disabled hidden>' + ico("stopSquare", 12) + " 停止采集</button>" +
                  "</div>" +
                  '<div class="dev-note-line" id="ds-capture-reason">正在检测手机推流状态…</div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>当前采集批次状态</span></div>' +
                  '<div class="dev-param-list">' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">本批次已采</span><span class="dev-param-row__v" id="ds-captured-count">—</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">当前批次号</span><span class="dev-param-row__v" id="ds-batch-id">—</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">数据集总样本</span><span class="dev-param-row__v" id="ds-total-samples">—</span></div>' +
                  "</div>" +
                  '<p class="field-hint">样本严格来自手机实时 MJPEG 流；离线时不写入空图或示例图。一次“开始 → 停止”记为一个独立批次，划分时绝不拆开。</p>' +
                  '<div class="actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/devices">' + ico("smartphone", 12) + " 设备管理</a>" +
                    '<a class="btn btn-ghost btn-xs" href="#/lab">' + ico("eye", 12) + " 视觉实验室</a>" +
                  "</div>" +
                "</div>" +
              "</div>" +

              // Tab 2: 数据体检与按批次划分
              '<div class="studio-pane__body" id="ds-panel-split" hidden>' +
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>完整性体检（pvl_split）</span>" +
                    '<button class="btn btn-ghost btn-xs" type="button" id="ds-check-refresh">' + ico("refresh", 12) + " 重新体检</button>" +
                  "</div>" +
                  '<div id="ds-check-result"><p class="field-hint">先打开数据集以运行体检。</p></div>' +
                  '<p class="field-hint">每类至少 2 个采集批次才能切出独立验证集，防止相邻连拍帧泄漏导致验证准确率虚高。</p>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>按批次划分训练 / 验证集</span></div>' +
                  '<div class="wb-quick-form__row">' +
                    '<div class="field">' +
                      '<label class="field-label" for="ds-val-ratio">验证集比例</label>' +
                      '<input class="field-input mono" id="ds-val-ratio" type="number" min="0.05" max="0.5" step="0.05" value="0.2">' +
                    "</div>" +
                    '<div class="field">' +
                      '<label class="field-label" for="ds-seed">随机种子</label>' +
                      '<input class="field-input mono" id="ds-seed" type="number" min="0" step="1" value="1234">' +
                    "</div>" +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="ds-split-run" disabled>执行按批次划分</button>' +
                  "</div>" +
                  '<p class="field-hint" id="ds-split-reason">先打开数据集。</p>' +
                  '<p class="field-error" id="ds-split-error" hidden></p>' +
                  '<div id="ds-split-result"></div>' +
                  '<div class="dev-note-line" id="ds-split-status-text">尚未打开数据集。</div>' +
                  '<div class="actions">' +
                    '<a class="btn btn-secondary btn-sm grow is-disabled" href="#/train" id="ds-goto-train-side" aria-disabled="true">前往模型训练 →</a>' +
                  "</div>" +
                  '<p class="field-hint" id="ds-goto-train-reason">先完成划分，再进入训练。</p>' +
                "</div>" +
              "</div>" +

              // Tab 3: 样本预览与数据集属性
              '<div class="studio-pane__body" id="ds-panel-inspect" hidden>' +
                '<div id="ds-sample-inspector"></div>' +
              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

      // ---- DOM 引用 ----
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

      // ---- 页面状态 ----
      var state = {
        datasets: [],
        current: null,
        samples: [],
        filterClass: "",
        filterBatch: "",
        selectedSamplePath: "",
        activeTab: "capture",
        deviceConnected: false,
        deviceReason: "正在检测手机连接状态…",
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
        if (!state.current || !state.current.opened) return "未打开数据集：请先在左侧选择或新建数据集。";
        if (!state.current.classes || !state.current.classes.length) return "当前数据集尚无类别：请先在左侧添加至少一个类别。";
        if (!state.deviceConnected) return "手机未就绪：" + state.deviceReason;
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
          captureReason.textContent = "正在连续采集：点击“停止采集”将闭合当前独立批次。";
        } else {
          captureReason.textContent = "手机实时流就绪：可单张抓拍或开启连续批次采集。";
        }
      }

      function renderSteps() {
        var opened = Boolean(state.current && state.current.opened);
        var classes = opened ? (state.current.classes || []).length : 0;
        var total = opened ? (state.current.total_samples || 0) : 0;
        var ready = Boolean(state.checkInfo && state.checkInfo.ready);
        var splitOk = Boolean(state.splitInfo && state.splitInfo.exists);

        chips.create.className = "ds-step-chip " + (opened ? "is-done" : "is-active");
        chips.create.textContent = opened ? "1 建集 ✓" : "1 建集";

        chips.capture.className = "ds-step-chip " + (total > 0 ? "is-done" : (opened && classes >= 2 ? "is-active" : ""));
        chips.capture.textContent = total > 0 ? ("2 采集 · " + total + "张") : "2 采集";

        var checkBlocked = opened && total > 0 && state.checkInfo && !ready;
        chips.check.className = "ds-step-chip " + (ready ? "is-done" : (checkBlocked ? "is-blocked" : ""));
        chips.check.textContent = !opened ? "3 体检" : (ready ? "3 体检 ✓" : (checkBlocked ? "3 体检 !" : "3 体检"));

        chips.split.className = "ds-step-chip " + (splitOk ? "is-done" : (ready ? "is-active" : ""));
        chips.split.textContent = splitOk ? "4 已划分 ✓" : "4 划分";

        tabDotSplit.className = "status-dot" + (splitOk ? " status-dot--green" : (checkBlocked ? " status-dot--amber" : ""));
      }

      // ---- 数据集列表 ----
      async function loadDatasets() {
        try {
          var data = await PVL.api("/api/datasets");
          if (destroyed) return;
          state.datasets = data.datasets || [];
          renderDatasetList();
        } catch (error) {
          if (destroyed) return;
          listEmpty.hidden = false;
          listEmpty.textContent = "数据集列表加载失败：" + PVL.describeError(error).message;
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
            '<span class="ds-resource-item__meta">' + esc(String(item.classes)) + "类·" + esc(String(item.samples)) + "</span>" +
          "</button>";
        }).join("");
      }

      // ---- 当前数据集 ----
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
            PVL.toast("读取当前数据集失败：" + info.message, "danger");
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
        toolbarMeta.textContent = (cur.classes || []).length + " 类 · " + (cur.total_samples || 0) + " 样本";
        (cur.classes || []).forEach(function (item) {
          var metaEl = classList.querySelector('[data-class-row="' + item.name + '"] .ds-class-row__meta');
          if (metaEl) metaEl.textContent = item.count + " 张 · " + item.batches + " 批";
        });
        if (cur.capturing && !state.capturing) {
          state.capturing = true;
          startCaptureTimer();
        } else if (!cur.capturing && state.capturing) {
          stopCaptureTimer(false);
        }
        setCapturePill(state.capturing ? "采集中" : "未采集", state.capturing ? "live" : "neutral");
        renderCaptureAvailability();
        renderSteps();
      }

      function renderCurrent() {
        var cur = state.current;
        renderDatasetList();
        if (!cur || !cur.opened) {
          toolbarName.textContent = "未打开数据集";
          toolbarMeta.textContent = state.datasets.length ? ("本机共 " + state.datasets.length + " 个数据集") : "—";
          classesCount.textContent = "0 类";
          batchesCount.textContent = "0 批";
          noDatasetHint.hidden = false;
          classesWrap.hidden = true;
          classList.innerHTML = "";
          batchPills.innerHTML = '<span class="field-hint">打开数据集后展示真实批次分布。</span>';
          captureClass.innerHTML = "";
          captureTarget.textContent = "正在存入：未选择数据集";
          setCapturePill("未采集", "neutral");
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
          splitReason.textContent = "请先在左侧选择或创建数据集。";
          splitStatusText.textContent = "尚未打开数据集，无法执行按批次划分。";
          splitResult.innerHTML = "";
          checkResult.innerHTML = '<p class="field-hint">先打开数据集以运行体检。</p>';
          setTrainLink(false, "先完成划分，再进入训练。");
          renderThumbs();
          renderSampleInspector();
          renderSteps();
          renderCaptureAvailability();
          return;
        }

        var classes = cur.classes || [];
        toolbarName.textContent = cur.name;
        toolbarMeta.textContent = classes.length + " 类 · " + (cur.total_samples || 0) + " 样本";
        classesCount.textContent = classes.length + " 类";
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
        setCapturePill(state.capturing ? "采集中" : "未采集", state.capturing ? "live" : "neutral");

        var hasClasses = classes.length > 0;
        splitRun.disabled = !hasClasses;
        splitReason.textContent = hasClasses ? "按采集批次切分，结果写入 split.json。" : "先添加至少 2 个类别再划分。";
        if (hasClasses) loadSplitStatus();
        loadCheck();
        loadSamples();
        renderSampleInspector();
        renderSteps();
      }

      function renderClassList(classes, selected) {
        if (!classes.length) {
          classList.innerHTML = '<p class="field-hint">当前数据集尚无类别，在下方添加至少 2 个类别。</p>';
        } else {
          classList.innerHTML = classes.map(function (item) {
            var active = state.filterClass === item.name;
            return '<div class="ds-class-row' + (active ? " is-active" : "") + '" data-class-row="' + esc(item.name) + '">' +
              '<button type="button" class="ds-class-row__select" data-filter-class="' + esc(item.name) + '">' +
                '<span class="ds-class-row__name">' + esc(item.display_name) + "</span>" +
                '<span class="ds-class-row__meta">' + esc(String(item.count)) + " 张 · " + esc(String(item.batches)) + " 批</span>" +
              "</button>" +
              '<span class="ds-class-row__ops">' +
                '<button class="rp-icon-btn" type="button" data-rename="' + esc(item.name) + '" title="重命名类别">' + ico("edit", 12) + "</button>" +
                '<button class="rp-icon-btn" type="button" data-remove="' + esc(item.name) + '" title="删除类别">' + ico("trash", 12) + "</button>" +
              "</span>" +
            "</div>";
          }).join("");
        }

        captureClass.innerHTML = classes.length
          ? classes.map(function (item) {
              var attr = item.name === selected ? " selected" : "";
              return '<option value="' + esc(item.name) + '"' + attr + ">" +
                esc(item.display_name) + "（" + esc(String(item.count)) + " 张）</option>";
            }).join("")
          : '<option value="">（还没有类别）</option>';

        var display = selected;
        classes.forEach(function (item) { if (item.name === selected) display = item.display_name; });
        captureTarget.textContent = "正在存入：" + state.current.name + " → " + (display || "（无类别）");
      }

      function renderFilterOptions(classes) {
        filterSelect.innerHTML = '<option value="">全部类别（' +
          esc(String(state.current ? state.current.total_samples : 0)) + " 张）</option>" +
          classes.map(function (item) {
            var attr = item.name === state.filterClass ? " selected" : "";
            return '<option value="' + esc(item.name) + '"' + attr + ">" +
              esc(item.display_name) + "（" + esc(String(item.count)) + " 张）</option>";
          }).join("");
      }

      function resolveBatchId(sample) {
        if (!sample) return "loose";
        var norm = String(sample.path || "").replace(/\\/g, "/");
        var parts = norm.split("/").filter(Boolean);
        // 兼容后端 images/<class>/<batch>/<file> 目录结构，真实提取批次目录名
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
        batchesCount.textContent = keys.length + " 批";
        if (!keys.length) {
          batchPills.innerHTML = '<span class="field-hint">当前筛选范围下暂无批次样本。</span>';
          return;
        }
        var html = '<button type="button" class="ds-batch-pill' + (state.filterBatch === "" ? " is-active" : "") + '" data-batch="">全部 (' + state.samples.length + ")</button>";
        keys.forEach(function (b) {
          var shortLabel = b.length > 18 ? (b.slice(0, 10) + "…" + b.slice(-4)) : b;
          html += '<button type="button" class="ds-batch-pill' + (state.filterBatch === b ? " is-active" : "") + '" data-batch="' + esc(b) + '" title="' + esc(b) + '">' + esc(shortLabel) + " (" + counts[b] + ")</button>";
        });
        batchPills.innerHTML = html;
      }

      // ---- 样本与画廊 ----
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
          if (info.code !== "no_dataset") PVL.toast("样本列表加载失败：" + info.message, "danger");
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
          galleryContext.textContent = "尚未打开数据集";
          thumbs.innerHTML = "";
          thumbsEmpty.hidden = false;
          thumbsEmptyTitle.textContent = "还没有打开数据集";
          thumbsEmptyDesc.textContent = "在左侧选择一个已有数据集，或点击“新建”创建分类数据集后开始采集。";
          return;
        }

        var list = filteredSamples();
        var ctxParts = [cur.name];
        ctxParts.push(state.filterClass ? ("类别：" + state.filterClass) : "全部类别");
        if (state.filterBatch) ctxParts.push("批次：" + state.filterBatch);
        ctxParts.push("共 " + list.length + " 张");
        galleryContext.textContent = ctxParts.join(" · ");

        if (!list.length) {
          thumbs.innerHTML = "";
          thumbsEmpty.hidden = false;
          thumbsEmptyTitle.textContent = state.filterClass ? "该筛选条件下暂无图片" : "数据集里还没有样本图片";
          thumbsEmptyDesc.textContent = "连接旧手机后在右侧“采集”面板抓拍样本；每类至少拍摄 2 个独立批次才能划分验证集。";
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
              '<img src="' + esc(sample.url) + '" alt="样本 ' + esc(sample.path) + '" loading="lazy">' +
              '<button class="ds-photo-tile__del" type="button" data-delete="' + esc(sample.path) + '" title="删除此样本" aria-label="删除样本 ' + esc(sample.path) + '">' + ico("trash", 12) + "</button>" +
            "</div>" +
            '<figcaption class="ds-photo-tile__meta">' +
              '<span class="ds-photo-tile__cls">' + esc(cls) + "</span>" +
              '<span class="ds-photo-tile__batch" title="' + esc(batch) + '">' + esc(batch) + "</span>" +
            "</figcaption>" +
          "</figure>";
        }).join("");

        if (list.length > shown.length) {
          thumbs.innerHTML += '<p class="field-hint" style="grid-column:1 / -1">当前展示前 ' + shown.length + " 张（共 " + list.length + " 张），可使用类别或批次筛选缩小视图。</p>";
        }
      }

      function renderSampleInspector() {
        var cur = state.current;
        if (!cur || !cur.opened) {
          sampleInspector.innerHTML =
            '<div class="studio-section">' +
              '<div class="studio-section__head"><span>样本与资产属性</span></div>' +
              '<p class="field-hint">尚未打开数据集。打开后点击画廊中任意样本，即可查看高清预览、归属类别、采集批次与本地路径。</p>' +
            "</div>";
          return;
        }

        var selected = state.samples.find(function (s) { return s.path === state.selectedSamplePath; });
        var html = "";
        if (selected) {
          html +=
            '<div class="studio-section">' +
              '<div class="studio-section__head">' +
                "<span>选中样本预览</span>" +
                '<button class="btn btn-danger btn-xs" type="button" id="ds-insp-delete" data-delete="' + esc(selected.path) + '">' + ico("trash", 12) + " 删除</button>" +
              "</div>" +
              '<div class="ds-preview-box"><img src="' + esc(selected.url) + '" alt="' + esc(selected.path) + '"></div>' +
              '<div class="dev-param-list">' +
                '<div class="dev-param-row"><span class="dev-param-row__k">所属类别</span><span class="dev-param-row__v">' + esc(selected.class || "—") + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">采集批次</span><span class="dev-param-row__v">' + esc(resolveBatchId(selected)) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">样本文件</span><span class="dev-param-row__v">' + esc(selected.sample || selected.path.split("/").pop()) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">相对路径</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal;text-align:right">' + esc(selected.path) + "</span></div>" +
              "</div>" +
            "</div>";
        } else {
          html +=
            '<div class="studio-section">' +
              '<div class="studio-section__head"><span>选中样本预览</span></div>' +
              '<p class="field-hint">点击中央画廊中的任意图片查看原图详情与批次归属。</p>' +
            "</div>";
        }

        var totalBatches = (cur.classes || []).reduce(function (acc, c) { return acc + (c.batches || 0); }, 0);
        html +=
          '<div class="studio-section">' +
            '<div class="studio-section__head"><span>数据集资产统计</span></div>' +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">数据集名称</span><span class="dev-param-row__v">' + esc(cur.name) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">任务类型</span><span class="dev-param-row__v">图像分类（无框标注）</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">类别数 / 批次数</span><span class="dev-param-row__v">' + (cur.classes || []).length + " 类 · " + totalBatches + " 批</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">样本总数</span><span class="dev-param-row__v">' + (cur.total_samples || 0) + " 张</span></div>" +
            "</div>" +
            '<div class="dev-note-line mono" style="word-break:break-all">' + esc(cur.root || "") + "</div>" +
          "</div>";

        sampleInspector.innerHTML = html;
      }

      // ---- 设备状态 ----
      async function pollDevice() {
        if (pollLocks.device || destroyed) return;
        pollLocks.device = true;
        try {
          var status = await PVL.api("/api/device/status");
          if (destroyed) return;
          if (!status.connected) {
            state.deviceConnected = false;
            state.deviceReason = "尚未连接手机，请先在设备管理或视觉实验室连接旧手机。";
          } else if (status.state !== "Streaming") {
            state.deviceConnected = false;
            state.deviceReason = "手机未在推流（" + (status.state_label || status.state) + "）。";
          } else if (status.frame_stale) {
            state.deviceConnected = false;
            state.deviceReason = "已连接但当前无新帧，请确认手机 App 在前台推流。";
          } else {
            state.deviceConnected = true;
            state.deviceReason = "";
          }
          devicePill.classList.remove("pill-neutral", "pill-success", "pill-warning", "pill-danger", "pill-live");
          devicePill.classList.add(state.deviceConnected ? "pill-live" : "pill-neutral");
          devicePillText.textContent = state.deviceConnected ? "手机推流就绪" : "手机未连接（只读浏览）";
        } catch (error) {
          if (destroyed) return;
          state.deviceConnected = false;
          state.deviceReason = "读取设备状态失败：" + PVL.describeError(error).message;
          devicePill.classList.remove("pill-live", "pill-success");
          devicePill.classList.add("pill-warning");
          devicePillText.textContent = "设备状态读取失败";
        } finally {
          pollLocks.device = false;
        }
        renderCaptureAvailability();
      }

      // ---- 采集 ----
      async function captureOnce() {
        if (state.captureBusy) return;
        var className = captureClass.value;
        if (!className) {
          PVL.toast("请先添加并选择一个采集类别", "warning");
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
            logLine("ok", "dataset", "单次采集成功：" + className + " (" + (result.batch_id || "") + ")");
          }
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast("采集失败：" + info.message, "danger");
          logLine("error", "dataset", "采集失败：" + info.message);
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
          PVL.toast("采集间隔已重置为 " + interval + "ms", "warning");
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
        if (showToast) setCapturePill("已停止", "warning");
      }

      async function stopBackendCapture() {
        try {
          var data = await PVL.api("/api/datasets/capture/stop", { method: "POST", body: {} });
          state.current = data;
          applyCurrentSnapshot();
        } catch (error) {
          PVL.toast("结束采集批次失败：" + PVL.describeError(error).message, "warning");
        }
      }

      async function startCapture() {
        var className = captureClass.value;
        if (!className) {
          PVL.toast("请先添加并选择一个采集类别", "warning");
          return;
        }
        captureStartBtn.disabled = true;
        try {
          var data = await PVL.api("/api/datasets/capture/start", { method: "POST", body: { class: className } });
          state.current = data;
          state.capturing = true;
          setCapturePill("采集中", "live");
          applyCurrentSnapshot();
          startCaptureTimer();
          logLine("info", "dataset", "开启连续采集批次：" + className);
          PVL.toast("已开启连续采集批次", "info");
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast("无法开始采集：" + info.message, "danger");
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
        setCapturePill("未采集", "neutral");
        logLine("ok", "dataset", "结束连续采集，本批次 " + saved + " 张");
        PVL.toast("已停止采集，本批次共 " + saved + " 张", "success");
      }

      // ---- 体检 ----
      async function loadCheck() {
        if (!state.current || !state.current.opened) {
          state.checkInfo = null;
          checkResult.innerHTML = '<p class="field-hint">先打开数据集以运行体检。</p>';
          renderSteps();
          return;
        }
        try {
          state.checkInfo = await PVL.api("/api/datasets/check");
          if (destroyed) return;
          renderCheck(state.checkInfo);
        } catch (error) {
          if (destroyed) return;
          checkResult.innerHTML = '<div class="banner banner-danger"><strong>体检失败</strong><p>' + esc(PVL.describeError(error).message) + "</p></div>";
        }
        renderSteps();
      }

      function renderCheck(info) {
        var problems = info.problems || [];
        var warnings = info.warnings || [];
        var counts = info.class_counts || {};
        var html = '<div class="banner ' + (problems.length ? "banner-danger" : "banner-success") + '">' +
          "<strong>" + (problems.length ? ("存在 " + problems.length + " 项阻断问题") : "体检通过，可执行划分") + "</strong>" +
          "<p>" + (problems.length ? "需先补齐阻断项，再划分训练/验证集。" : "数据集满足按批次切分条件。") + "</p></div>";

        if (problems.length || warnings.length) {
          html += '<div class="tr-check-list" style="margin-top:8px">';
          problems.forEach(function (p) {
            html += '<div class="tr-check-row"><span class="badge badge-danger">阻断</span><span>' + esc(p) + "</span></div>";
          });
          warnings.forEach(function (w) {
            html += '<div class="tr-check-row"><span class="badge badge-warning">提醒</span><span>' + esc(w) + "</span></div>";
          });
          html += "</div>";
        }

        var classLines = Object.keys(counts).map(function (n) { return esc(n) + " " + esc(String(counts[n])); }).join(" · ");
        html += '<div class="dev-param-list" style="margin-top:8px">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">总样本数</span><span class="dev-param-row__v">' + esc(String(info.total)) + " 张</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">类别分布</span><span class="dev-param-row__v">' + (classLines || "—") + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">可否划分</span><span class="dev-param-row__v">' + (info.ready ? "可以" : "暂不可") + "</span></div>" +
        "</div>";
        checkResult.innerHTML = html;
      }

      // ---- 划分 ----
      async function loadSplitStatus() {
        if (!state.current || !state.current.opened) return;
        try {
          state.splitInfo = await PVL.api("/api/datasets/split");
          if (destroyed) return;
          renderSplitStatus(state.splitInfo);
        } catch (error) {
          if (destroyed) return;
          var info = PVL.describeError(error);
          splitStatusText.textContent = "读取划分状态失败：" + info.message;
        }
        renderSteps();
      }

      function renderSplitCounts(result) {
        var rows = "";
        var byClass = function (label, map) {
          var keys = Object.keys(map || {});
          if (!keys.length) return "";
          return '<div class="dev-param-row"><span class="dev-param-row__k">' + label + '</span><span class="dev-param-row__v">' +
            keys.map(function (n) { return esc(n) + ":" + esc(String(map[n])); }).join(" · ") + "</span></div>";
        };
        var leakRow = "";
        if (typeof result.has_leakage === "boolean") {
          var sharedCount = (result.shared_batches || []).length;
          leakRow = '<div class="dev-param-row"><span class="dev-param-row__k">批次防泄漏检查</span><span class="dev-param-row__v">' +
            (result.has_leakage
              ? ('<span style="color:var(--status-red)">发现 ' + sharedCount + " 处跨集批次重叠</span>")
              : '<span style="color:var(--status-green)">无批次泄漏</span>') +
            "</span></div>";
        }
        rows += '<div class="dev-param-list">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">训练集 / 验证集</span><span class="dev-param-row__v">' + esc(String(result.train)) + " / " + esc(String(result.val)) + " 张</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">比例 / 种子</span><span class="dev-param-row__v">' + Math.round(result.val_ratio * 100) + "% · seed " + esc(String(result.seed)) + "</span></div>" +
          leakRow +
          byClass("训练按类", result.train_by_class) +
          byClass("验证按类", result.val_by_class) +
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
          splitStatusText.textContent = "尚未生成 split.json：执行按批次划分后，模型训练页才能读取验证集。";
          splitResult.innerHTML = "";
          setTrainLink(false, "先完成划分，再进入训练。");
          return;
        }
        splitStatusText.textContent = "已存在 split.json：" + status.path + "（seed " + status.seed + "，目标验证比例 " + Math.round(status.val_ratio * 100) + "%）。";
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
        setTrainLink(true, "划分已就绪：模型训练页将直接加载此 split.json。");
      }

      async function runSplit() {
        clearError(splitError);
        var ratio = parseFloat(ratioInput.value);
        var seed = parseInt(seedInput.value || "1234", 10);
        if (!(ratio > 0 && ratio < 1)) {
          showError(splitError, "验证集比例必须在 0 和 1 之间（如 0.2）。");
          ratioInput.focus();
          return;
        }
        if (!(seed >= 0)) {
          showError(splitError, "随机种子必须是非负整数。");
          seedInput.focus();
          return;
        }
        splitRun.disabled = true;
        splitRun.textContent = "划分中…";
        try {
          var result = await PVL.api("/api/datasets/split", { method: "POST", body: { val_ratio: ratio, seed: seed } });
          state.splitInfo = Object.assign({ exists: true }, result);
          splitResult.innerHTML = renderSplitCounts(result);
          splitStatusText.textContent = "划分文件已写入：" + result.split_path;
          setTrainLink(true, "划分已就绪：模型训练页将直接加载此 split.json。");
          logLine("ok", "dataset", "按批次划分完成：训练 " + result.train + " / 验证 " + result.val);
          PVL.toast("划分完成：训练 " + result.train + " 张 / 验证 " + result.val + " 张", "success");
          renderSteps();
          loadCheck();
        } catch (error) {
          var info = PVL.describeError(error);
          showError(splitError, "划分失败：" + info.message, info.hint);
          PVL.toast("划分失败：" + info.message, "danger");
        } finally {
          splitRun.disabled = !(state.current && state.current.opened);
          splitRun.textContent = "执行按批次划分";
        }
      }

      // ---- 样本删除 ----
      async function deleteSample(path) {
        if (!path) return;
        var ok = window.confirm("删除这张样本？\n" + path + "\n删除后无法从本页恢复。");
        if (!ok) return;
        try {
          var data = await PVL.api("/api/datasets/samples/delete", { method: "POST", body: { path: path } });
          state.current = data;
          state.samples = state.samples.filter(function (item) { return item.path !== path; });
          if (state.selectedSamplePath === path) state.selectedSamplePath = "";
          PVL.toast("已删除 1 张样本", "info");
          renderBatchPills();
          renderThumbs();
          renderSampleInspector();
          applyCurrentSnapshot();
          renderFilterOptions(state.current.classes || []);
          loadCheck();
        } catch (error) {
          PVL.toast("删除失败：" + PVL.describeError(error).message, "danger");
        }
      }

      // ---- 事件绑定 ----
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
          showError(createError, "请填写数据集名称。");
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
          PVL.toast("已创建并打开数据集 " + (data.name || name), "success");
          await loadDatasets();
          renderCurrent();
          loadSplitStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          showError(createError, "创建失败：" + info.message, info.hint);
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
          PVL.toast("已切换至数据集 " + (data.name || ""), "success");
          await loadDatasets();
          renderCurrent();
          loadSplitStatus();
        } catch (error) {
          PVL.toast("打开失败：" + PVL.describeError(error).message, "danger");
        }
      });

      addClassBtn.addEventListener("click", async function () {
        var name = addClassInput.value.trim();
        if (!name) {
          PVL.toast("请填写类别名称", "warning");
          addClassInput.focus();
          return;
        }
        try {
          var data = await PVL.api("/api/datasets/classes/add", { method: "POST", body: { name: name } });
          state.current = data;
          addClassInput.value = "";
          PVL.toast("已添加类别 " + name, "success");
          renderCurrent();
        } catch (error) {
          PVL.toast("添加类别失败：" + PVL.describeError(error).message, "danger");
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
          var answer = window.prompt("将类别 “" + oldName + "” 重命名为：", oldName);
          if (answer === null) return;
          var nextName = answer.trim();
          if (!nextName || nextName === oldName) return;
          try {
            var data = await PVL.api("/api/datasets/classes/rename", { method: "POST", body: { name: oldName, new_name: nextName } });
            state.current = data;
            if (state.filterClass === oldName) state.filterClass = nextName;
            PVL.toast("已重命名为 " + nextName, "success");
            renderCurrent();
          } catch (error) {
            PVL.toast("重命名失败：" + PVL.describeError(error).message, "danger");
          }
          return;
        }
        if (removeBtn) {
          var name = removeBtn.getAttribute("data-remove");
          var ok = window.confirm("删除类别 “" + name + "”？\n该类别下已采集的图片将一并移除且不可恢复。");
          if (!ok) return;
          try {
            var removed = await PVL.api("/api/datasets/classes/remove", { method: "POST", body: { name: name } });
            state.current = removed;
            if (state.filterClass === name) state.filterClass = "";
            PVL.toast("已删除类别 " + name, "info");
            renderCurrent();
          } catch (error) {
            PVL.toast("删除类别失败：" + PVL.describeError(error).message, "danger");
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
        captureTarget.textContent = "正在存入：" + cur.name + " → " + display;
      });

      captureOneBtn.addEventListener("click", function () { captureOnce(); });
      captureStartBtn.addEventListener("click", function () { startCapture(); });
      captureStopBtn.addEventListener("click", function () { stopCapture(); });
      checkRefresh.addEventListener("click", function () { loadCheck(); });
      splitRun.addEventListener("click", function () { runSplit(); });

      // ---- 启动：先加载列表与当前打开数据集；若当前未打开但本机有数据集，保留诚实状态不越权打开 ----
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

/**
 * Continuum — 模型训练工作台（全双语三区布局）
 *
 * 诚实边界：
 *   - 明确标注训练发生在本地计算主机，不是旧手机；
 *   - 未检测到 GPU 时仅提供 CPU，绝不虚构 GPU 加速；
 *   - 后端 /api/train/status 透传真实 Epoch 历史与快照，无数据时明确展示空态不画假曲线；
 *   - 仅训练完成（state === "done"）才允许导出，一致性校验原样展示后端实测值。
 */
(function () {
  "use strict";

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function wfBar() {
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("train") : "";
  }

  function copySafe(text, msg) {
    if (window.PVL && PVL.copyText) {
      PVL.copyText(text, msg);
      return;
    }
    PVL.toast(bi("当前环境不支持自动复制", "Automatic clipboard copy is unavailable"), "warning");
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.train = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var POLL_MS = 1500;
      var LOG_LIMIT = 200;
      var INPUT_SIZES = [160, 192, 224];
      var unavail = bi("未采集", "Not collected");

      var disposed = false;
      var env = null;
      var envLoadError = "";
      var status = null;
      var preconditions = { opened: false, splitExists: false, classes: [], datasetName: "", train: null, val: null };
      var renderedLogCount = 0;
      var logPinnedToBottom = true;
      var timer = null;
      var pollInFlight = false;
      var historyRunKey = "";
      var historyPoints = [];

      function stateBadge(state) {
        var map = {
          idle: ["badge-neutral", bi("空闲", "Idle")],
          running: ["badge-info", bi("训练中", "Training")],
          cancelling: ["badge-warning", bi("取消中", "Cancelling")],
          done: ["badge-success", bi("训练完成", "Completed")],
          cancelled: ["badge-warning", bi("已取消", "Cancelled")],
          error: ["badge-danger", bi("训练失败", "Failed")],
        };
        var found = map[state] || ["badge-neutral", state || bi("未知", "Unknown")];
        return '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";
      }

      function exportStateBadge(state) {
        var map = {
          idle: ["badge-neutral", bi("未导出", "Not Exported")],
          running: ["badge-info", bi("导出中…", "Exporting…")],
          done: ["badge-success", bi("已导出", "Exported")],
          error: ["badge-danger", bi("导出失败", "Export Failed")],
        };
        var found = map[state] || ["badge-neutral", state || bi("未知", "Unknown")];
        return '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";
      }

      root.innerHTML =
        '<div class="studio-ide" id="tr-ide">' +
          wfBar() +

          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">' + esc(bi("MobileNetV3Small 图像分类训练", "MobileNetV3Small Classification Training")) + "</span>" +
              '<span class="badge badge-neutral" title="' + esc(bi("浏览器与旧手机不执行训练，全部梯度计算在本地主机 Python 服务后台完成", "Neither the browser nor the phone runs training; all computation executes locally on your host Python service")) + '">' +
                ico("server", 12) + " " + esc(bi("运行于本地计算主机（非旧手机）", "Runs on Local Host (Not on Phone)")) + "</span>" +
              '<span id="train-state-badge">' + stateBadge("idle") + "</span>" +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-primary btn-xs" type="button" id="train-start" disabled>' + ico("play", 12) + " " + esc(bi("开始训练", "Start Training")) + "</button>" +
              '<button class="btn btn-danger btn-xs" type="button" id="train-cancel" hidden>' + ico("stopSquare", 12) + " " + esc(bi("取消训练", "Cancel Training")) + "</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/deploy">' + ico("packageBox", 12) + " " + esc(bi("端侧部署", "Deployment")) + "</a>" +
            "</div>" +
          "</div>" +

          '<div class="studio-split">' +

            '<aside class="studio-pane studio-pane--left-wide" aria-label="' + esc(bi("训练配置与环境检测", "Training configuration and runtime checks")) + '">' +
              '<div class="studio-pane__head">' +
                "<span>" + esc(bi("环境、数据与参数配置", "Runtime, Dataset & Hyperparameters")) + "</span>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="train-recheck-btn">' + ico("refresh", 12) + " " + esc(bi("刷新", "Refresh")) + "</button>" +
              "</div>" +
              '<div class="studio-pane__body">' +

                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("本地计算主机依赖", "Local Host Dependencies")) + "</span>" +
                    '<span id="train-env-badge"><span class="badge badge-neutral">' + esc(bi("检测中…", "Checking…")) + "</span></span>" +
                  "</div>" +
                  '<div id="train-env-body"><p class="field-hint">' + esc(bi("正在探测本地 Python / TensorFlow 环境…", "Probing local Python / TensorFlow runtime…")) + "</p></div>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("数据集前置条件", "Dataset Prerequisites")) + "</span>" +
                    '<a class="btn btn-ghost btn-xs" href="#/dataset">' + esc(bi("数据集页", "Datasets")) + "</a>" +
                  "</div>" +
                  '<div id="train-pre-body"><p class="field-hint">' + esc(bi("正在读取当前打开的数据集…", "Checking active dataset…")) + "</p></div>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("MobileNetV3Small 超参数", "MobileNetV3Small Hyperparameters")) + "</span>" +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">' + esc(bi("迁移学习", "Transfer Learning")) + "</span>" +
                  "</div>" +
                  '<div class="wb-quick-form__row">' +
                    '<div class="field">' +
                      '<label class="field-label" for="train-epochs">Epochs (1–50)</label>' +
                      '<input class="field-input mono" id="train-epochs" type="number" min="1" max="50" step="1" value="15">' +
                    "</div>" +
                    '<div class="field">' +
                      '<label class="field-label" for="train-batch">Batch (4–64)</label>' +
                      '<input class="field-input mono" id="train-batch" type="number" min="4" max="64" step="4" value="16">' +
                    "</div>" +
                  "</div>" +
                  '<div class="field">' +
                    '<label class="field-label" for="train-input">' + esc(bi("输入分辨率（px）", "Input Resolution (px)")) + "</label>" +
                    '<select class="field-select mono" id="train-input">' +
                      '<option value="160">' + esc(bi("160 × 160（旧手机更轻量）", "160 × 160 (Lighter for legacy phones)")) + "</option>" +
                      '<option value="192">' + esc(bi("192 × 192（均衡）", "192 × 192 (Balanced)")) + "</option>" +
                      '<option value="224" selected>' + esc(bi("224 × 224（ImageNet 默认）", "224 × 224 (ImageNet default)")) + "</option>" +
                    "</select>" +
                  "</div>" +

                  '<details class="lab-fold" id="train-adv-details">' +
                    "<summary><span>" + esc(bi("高级参数（学习率 · 微调层 · 设备）", "Advanced (Learning Rate · Fine-Tune · Device)")) + "</span><span>▾</span></summary>" +
                    '<div class="lab-fold__body">' +
                      '<div class="wb-quick-form__row">' +
                        '<div class="field">' +
                          '<label class="field-label" for="train-lr">' + esc(bi("学习率", "Learning Rate")) + "</label>" +
                          '<input class="field-input mono" id="train-lr" type="number" min="0.00001" max="0.1" step="0.0001" value="0.001">' +
                        "</div>" +
                        '<div class="field">' +
                          '<label class="field-label" for="train-finetune">' + esc(bi("微调最后 N 层", "Fine-Tune Last N Layers")) + "</label>" +
                          '<input class="field-input mono" id="train-finetune" type="number" min="0" max="200" step="1" value="20">' +
                        "</div>" +
                      "</div>" +
                      '<div class="wb-quick-form__row">' +
                        '<div class="field">' +
                          '<label class="field-label" for="train-seed">' + esc(bi("随机种子", "Random Seed")) + "</label>" +
                          '<input class="field-input mono" id="train-seed" type="number" min="0" max="999999" step="1" value="1234">' +
                        "</div>" +
                        '<div class="field">' +
                          '<label class="field-label" for="train-device">' + esc(bi("计算设备", "Compute Device")) + "</label>" +
                          '<select class="field-select" id="train-device"><option value="cpu" selected>CPU</option></select>' +
                        "</div>" +
                      "</div>" +
                      '<p class="field-hint" id="train-device-hint">' + esc(bi("正在检测 GPU…", "Checking GPU availability…")) + "</p>" +
                    "</div>" +
                  "</details>" +

                  '<div class="dev-note-line" id="train-start-reason">' + esc(bi("正在检查前置条件…", "Checking prerequisites…")) + "</div>" +
                "</div>" +

              "</div>" +
            "</aside>" +

            '<section class="studio-pane studio-pane--center tr-monitor" aria-label="' + esc(bi("训练监控与日志", "Training monitor and logs")) + '">' +
              '<div class="tr-monitor__top">' +

                '<div class="stack stack--sm">' +
                  '<div class="row row--between">' +
                    '<span class="studio-toolbar__title" style="font-size:13px">' + esc(bi("运行进度与实时指标", "Run Progress & Live Metrics")) + "</span>" +
                    '<span class="studio-toolbar__meta" id="train-progress-text">' + esc(bi("尚未开始训练", "No training started yet")) + "</span>" +
                  "</div>" +
                  '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="' + esc(bi("训练进度", "Training progress")) + '" id="train-progress">' +
                    '<div class="progress-bar" id="train-progress-bar" style="width:0%"></div>' +
                  "</div>" +
                "</div>" +

                '<div class="tr-metric-strip" id="train-metrics"></div>' +

                '<div class="tr-chart-panel">' +
                  '<div class="tr-chart-panel__head">' +
                    "<span>" + esc(bi("训练曲线（Loss & 准确率）", "Training Curves (Loss & Accuracy)")) + "</span>" +
                    '<div class="tr-chart-panel__legend">' +
                      '<span><i class="tr-legend-dot" style="background:var(--text-primary)"></i>' + esc(bi("训练集", "Train")) + "</span>" +
                      '<span><i class="tr-legend-dot" style="background:var(--accent)"></i>' + esc(bi("验证集", "Val")) + "</span>" +
                      '<span class="mono" id="train-curve-count">' + esc(bi("0 个采样点", "0 points")) + "</span>" +
                    "</div>" +
                  "</div>" +
                  '<div class="tr-chart-grid">' +
                    '<div class="tr-chart-slot">' +
                      '<span class="field-label">' + esc(bi("Loss 曲线", "Loss Curve")) + "</span>" +
                      '<div id="train-loss-chart" style="flex:1;display:flex"></div>' +
                    "</div>" +
                    '<div class="tr-chart-slot">' +
                      '<span class="field-label">' + esc(bi("准确率曲线", "Accuracy Curve")) + "</span>" +
                      '<div id="train-acc-chart" style="flex:1;display:flex"></div>' +
                    "</div>" +
                  "</div>" +
                "</div>" +

                '<div class="tr-export-bar">' +
                  '<div class="row row--between">' +
                    '<div class="studio-toolbar__group">' +
                      '<span class="studio-toolbar__title" style="font-size:13px">' + esc(bi("模型导出与一致性校验（TFLite float16）", "Model Export & Consistency Check (TFLite float16)")) + "</span>" +
                      '<span id="train-export-badge">' + exportStateBadge("idle") + "</span>" +
                    "</div>" +
                    '<div class="studio-toolbar__group">' +
                      '<button class="btn btn-ghost btn-xs" type="button" id="train-export-copy" hidden>' + ico("copy", 12) + " " + esc(bi("复制模型包路径", "Copy Bundle Path")) + "</button>" +
                      '<button class="btn btn-primary btn-xs" type="button" id="train-export" disabled>' + ico("download", 12) + " " + esc(bi("导出模型包", "Export Bundle")) + "</button>" +
                    "</div>" +
                  "</div>" +
                  '<div id="train-export-body"></div>' +
                  '<p class="field-hint" id="train-export-reason"></p>' +
                "</div>" +

              "</div>" +

              '<section class="tr-terminal" aria-label="' + esc(bi("训练日志终端", "Training output log")) + '">' +
                '<div class="tr-terminal__head">' +
                  '<span class="row" style="gap:6px">' + ico("terminal", 13) + " " + esc(bi("训练输出日志（本地后台线程）", "Training Output Log (Local Background Thread)")) + "</span>" +
                  '<button class="btn btn-ghost btn-xs" type="button" id="train-log-bottom">' + esc(bi("滚至底部", "Jump to Bottom")) + "</button>" +
                "</div>" +
                '<div class="tr-terminal__body" id="train-log" role="log" aria-live="off">' + esc(bi("还没有开始训练。训练在本地主机后台线程运行，切换页面不会中断任务。", "No training started yet. Training executes in a background thread on your local host and continues across page navigation.")) + "</div>" +
              "</section>" +
            "</section>" +

          "</div>" +
        "</div>";

      var envBadge = root.querySelector("#train-env-badge");
      var envBody = root.querySelector("#train-env-body");
      var preBody = root.querySelector("#train-pre-body");
      var recheckBtn = root.querySelector("#train-recheck-btn");
      var deviceSelect = root.querySelector("#train-device");
      var deviceHint = root.querySelector("#train-device-hint");
      var startBtn = root.querySelector("#train-start");
      var cancelBtn = root.querySelector("#train-cancel");
      var startReason = root.querySelector("#train-start-reason");
      var stateBadgeEl = root.querySelector("#train-state-badge");
      var progressEl = root.querySelector("#train-progress");
      var progressBar = root.querySelector("#train-progress-bar");
      var progressText = root.querySelector("#train-progress-text");
      var metricsEl = root.querySelector("#train-metrics");
      var lossChartHost = root.querySelector("#train-loss-chart");
      var accChartHost = root.querySelector("#train-acc-chart");
      var curveCountEl = root.querySelector("#train-curve-count");
      var logEl = root.querySelector("#train-log");
      var logBottomBtn = root.querySelector("#train-log-bottom");
      var exportBadge = root.querySelector("#train-export-badge");
      var exportBody = root.querySelector("#train-export-body");
      var exportBtn = root.querySelector("#train-export");
      var exportCopyBtn = root.querySelector("#train-export-copy");
      var exportReasonEl = root.querySelector("#train-export-reason");

      function setBusy(node, busy, busyText, idleHtml) {
        if (!node) return;
        node.disabled = busy;
        if (busy) node.textContent = busyText;
        else node.innerHTML = idleHtml;
      }

      function renderEnvironment() {
        if (envLoadError) {
          envBadge.innerHTML = '<span class="badge badge-danger">' + esc(bi("检测失败", "Check Failed")) + "</span>";
          envBody.innerHTML = '<div class="banner banner-danger"><p>' + esc(envLoadError) + "</p></div>";
          return;
        }
        if (!env) {
          envBadge.innerHTML = '<span class="badge badge-neutral">' + esc(bi("检测中…", "Checking…")) + "</span>";
          return;
        }
        envBadge.innerHTML = env.ready
          ? '<span class="badge badge-success">' + esc(bi("就绪", "Ready")) + "</span>"
          : '<span class="badge badge-warning">' + esc(bi("未安装依赖", "Missing Deps")) + "</span>";

        var html = '<div class="dev-param-list">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("计算位置", "Compute Host")) + '</span><span class="dev-param-row__v">' + esc(bi("本地计算主机", "Local Host PC")) + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">TensorFlow</span><span class="dev-param-row__v">' +
            (env.tensorflow ? esc(env.tensorflow_version || bi("已安装", "Installed")) : '<span style="color:var(--status-amber)">' + esc(bi("未安装", "Not installed")) + "</span>") + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("GPU 加速", "GPU Acceleration")) + '</span><span class="dev-param-row__v">' +
            (env.gpu ? esc((env.gpu_devices || []).join(", ") || bi("可用", "Available")) : esc(bi("未检测到（使用 CPU）", "Not detected (CPU mode)"))) + "</span></div>" +
        "</div>";

        if (!env.ready) {
          html +=
            '<div class="tr-cmd-box">' + esc(env.fix_command || "pip install -r requirements.txt -r requirements-train.txt") + "</div>" +
            '<div class="actions" style="margin-top:6px">' +
              '<button class="btn btn-secondary btn-xs" type="button" id="train-copy-fix">' + ico("copy", 12) + " " + esc(bi("复制安装命令", "Copy Install Command")) + "</button>" +
            "</div>";
        } else {
          html += '<p class="field-hint" style="margin-top:4px">' + esc(env.reason || "") + "</p>";
        }

        envBody.innerHTML = html;
        var copyBtn = envBody.querySelector("#train-copy-fix");
        if (copyBtn) {
          copyBtn.addEventListener("click", function () {
            copySafe(env.fix_command || "", bi("安装命令已复制", "Install command copied"));
          });
        }

        deviceSelect.innerHTML = '<option value="cpu" selected>CPU</option>';
        if (env.gpu && (env.gpu_devices || []).length) {
          var opt = document.createElement("option");
          opt.value = "gpu";
          opt.textContent = "GPU (" + env.gpu_devices.join(", ") + ")";
          deviceSelect.appendChild(opt);
          deviceHint.textContent = bi("检测到 GPU；服务端启动时将实测可用性，不可用则自动回落至 CPU。", "GPU detected; availability is verified on run start and falls back to CPU if unavailable.");
        } else {
          deviceHint.textContent = bi("未检测到可用 GPU（原生 Windows 上 TensorFlow 默认不支持 GPU），将严格使用 CPU 训练。", "No GPU detected (native Windows TensorFlow defaults to CPU). Training runs strictly on CPU.");
        }
      }

      async function loadPreconditions() {
        var current = null;
        try { current = await PVL.api("/api/datasets/current"); } catch (e) { current = null; }
        var split = null;
        try { split = await PVL.api("/api/datasets/split"); } catch (e) { split = null; }
        preconditions = {
          opened: Boolean(current && current.opened),
          datasetName: (current && current.name) || "",
          classes: (current && current.classes) || [],
          splitExists: Boolean(split && split.exists),
          train: split && split.exists ? split.train : null,
          val: split && split.exists ? split.val : null,
        };
      }

      function renderPreconditions() {
        var rows = [
          {
            ok: preconditions.opened,
            title: preconditions.opened ? (bi("当前数据集：", "Active dataset: ") + preconditions.datasetName) : bi("尚未打开数据集", "No dataset opened"),
            desc: preconditions.opened
              ? bi("包含 " + preconditions.classes.length + " 个类别" + (preconditions.classes.length < 2 ? "（至少需要 2 类）" : ""), preconditions.classes.length + " class(es)" + (preconditions.classes.length < 2 ? " (need at least 2)" : ""))
              : bi("前往数据集工作区创建或打开一个本机数据集。", "Open or create a local dataset in Dataset Workspace."),
          },
          {
            ok: preconditions.opened && preconditions.classes.length >= 2,
            title: bi("分类类别数 ≥ 2", "At least 2 classes"),
            desc: preconditions.opened ? bi("当前 " + preconditions.classes.length + " 类", preconditions.classes.length + " class(es) configured") : bi("等待打开数据集", "Waiting for dataset"),
          },
          {
            ok: preconditions.splitExists,
            title: preconditions.splitExists ? bi("训练 / 验证集已按批次划分", "Batch-grouped train/val split ready") : bi("尚未执行按批次划分", "Not split by batch yet"),
            desc: preconditions.splitExists
              ? bi("训练 " + preconditions.train + " 张 / 验证 " + preconditions.val + " 张（split.json）", preconditions.train + " train / " + preconditions.val + " val (split.json)")
              : bi("在数据集工作区“体检与划分”生成 split.json。", "Generate split.json under Check & Split in Dataset Workspace."),
          },
        ];

        preBody.innerHTML = '<div class="tr-check-list">' + rows.map(function (r) {
          return '<div class="tr-check-row' + (r.ok ? " is-ok" : "") + '">' +
            '<span class="status-dot' + (r.ok ? " status-dot--green" : " status-dot--amber") + '" style="margin-top:5px"></span>' +
            "<div><strong>" + esc(r.title) + "</strong><span>" + esc(r.desc) + "</span></div>" +
          "</div>";
        }).join("") + "</div>";
      }

      function renderCurveSvg(host, keyA, keyB, isAcc) {
        var validA = historyPoints.filter(function (pt) { return pt[keyA] !== null && pt[keyA] !== undefined; });
        var validB = historyPoints.filter(function (pt) { return pt[keyB] !== null && pt[keyB] !== undefined; });
        if (!validA.length && !validB.length) {
          host.innerHTML =
            '<div class="tr-chart-empty">' +
              "<strong>" + esc(bi("暂无真实训练记录", "No Recorded Epochs Yet")) + "</strong>" +
              "<span>" + esc(bi(
                "后端将持久化每个真实 Epoch 的训练与验证指标；开始训练后随真实 Epoch 逐点绘制，切换页面或刷新均可恢复历史曲线，绝不填充示例曲线。",
                "The backend persists real per-epoch train & validation metrics. Curves plot point-by-point as epochs complete and persist across refreshes—never pre-filled with sample curves."
              )) + "</span>" +
            "</div>";
          return;
        }
        var W = 320, H = 120, padL = 34, padR = 10, padT = 10, padB = 20;
        var allVals = [];
        validA.forEach(function (pt) { allVals.push(pt[keyA]); });
        validB.forEach(function (pt) { allVals.push(pt[keyB]); });
        var minY = isAcc ? 0 : Math.min(0, Math.min.apply(null, allVals));
        var maxY = isAcc ? 1 : Math.max(1, Math.max.apply(null, allVals) * 1.1);
        var maxEpoch = Math.max(1, historyPoints[historyPoints.length - 1].epoch || 1);
        var xOf = function (ep) { return padL + ((ep - 1) / Math.max(1, maxEpoch - 1)) * (W - padL - padR); };
        var yOf = function (v) { return padT + (1 - (v - minY) / Math.max(0.0001, maxY - minY)) * (H - padT - padB); };

        var pathOf = function (pts, key) {
          return pts.map(function (pt, idx) {
            return (idx === 0 ? "M" : "L") + xOf(pt.epoch).toFixed(1) + " " + yOf(pt[key]).toFixed(1);
          }).join(" ");
        };

        var gridLines = [0, 0.5, 1].map(function (tVal) {
          var y = padT + tVal * (H - padT - padB);
          var lbl = (maxY - tVal * (maxY - minY)).toFixed(2);
          return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--border-subtle)" stroke-width="1"/>' +
            '<text x="' + (padL - 4) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="var(--text-tertiary)" font-size="9" font-family="var(--font-mono)">' + lbl + "</text>";
        }).join("");

        host.innerHTML =
          '<svg class="tr-chart-svg" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none">' +
            gridLines +
            (validA.length > 1 ? '<path d="' + pathOf(validA, keyA) + '" fill="none" stroke="var(--text-primary)" stroke-width="1.6"/>' : "") +
            (validB.length > 1 ? '<path d="' + pathOf(validB, keyB) + '" fill="none" stroke="var(--accent)" stroke-width="1.6"/>' : "") +
            validA.map(function (pt) { return '<circle cx="' + xOf(pt.epoch).toFixed(1) + '" cy="' + yOf(pt[keyA]).toFixed(1) + '" r="2.4" fill="var(--text-primary)"/>'; }).join("") +
            validB.map(function (pt) { return '<circle cx="' + xOf(pt.epoch).toFixed(1) + '" cy="' + yOf(pt[keyB]).toFixed(1) + '" r="2.4" fill="var(--accent)"/>'; }).join("") +
            '<text x="' + (W - padR) + '" y="' + (H - 4) + '" text-anchor="end" fill="var(--text-tertiary)" font-size="9" font-family="var(--font-mono)">Epoch ' + maxEpoch + "</text>" +
          "</svg>";
      }

      function recordRealSample(s) {
        if (!s) return;
        var runKey = String(s.started_at || "") + "|" + String(s.output_dir || s.history_output_dir || "");
        if (runKey !== historyRunKey) {
          historyRunKey = runKey;
          historyPoints = [];
        }
        if (Array.isArray(s.history) && s.history.length) {
          historyPoints = s.history
            .filter(function (pt) { return pt && pt.epoch; })
            .map(function (pt) {
              return {
                epoch: pt.epoch,
                loss: pt.loss,
                val_loss: pt.val_loss,
                accuracy: pt.accuracy,
                val_accuracy: pt.val_accuracy,
              };
            })
            .sort(function (a, b) { return a.epoch - b.epoch; });
          return;
        }
        var hasMetric = (s.loss !== null && s.loss !== undefined) ||
          (s.accuracy !== null && s.accuracy !== undefined) ||
          (s.val_loss !== null && s.val_loss !== undefined) ||
          (s.val_accuracy !== null && s.val_accuracy !== undefined);
        if (!hasMetric || !s.epoch) return;

        var existing = historyPoints.find(function (pt) { return pt.epoch === s.epoch; });
        var next = {
          epoch: s.epoch,
          loss: s.loss,
          val_loss: s.val_loss,
          accuracy: s.accuracy,
          val_accuracy: s.val_accuracy,
        };
        if (existing) Object.assign(existing, next);
        else historyPoints.push(next);
        historyPoints.sort(function (a, b) { return a.epoch - b.epoch; });
      }

      function renderMetricsAndCurves() {
        var s = status || {};
        var cells = [
          { label: bi("训练 Loss", "Train Loss"), value: s.loss },
          { label: bi("训练准确率", "Train Acc"), value: s.accuracy },
          { label: bi("验证 Loss", "Val Loss"), value: s.val_loss },
          { label: bi("验证准确率", "Val Acc"), value: s.val_accuracy },
          { label: bi("最佳验证准确率", "Best Val Acc"), value: s.best_val_accuracy },
        ];
        metricsEl.innerHTML = cells.map(function (c) {
          return '<div class="tr-metric-cell">' +
            '<span class="tr-metric-cell__label">' + esc(c.label) + "</span>" +
            '<span class="tr-metric-cell__val">' + PVL.metricValue(c.value, "", unavail) + "</span>" +
          "</div>";
        }).join("");

        curveCountEl.textContent = bi(historyPoints.length + " 个实测 Epoch 点", historyPoints.length + " recorded epoch(s)");
        renderCurveSvg(lossChartHost, "loss", "val_loss", false);
        renderCurveSvg(accChartHost, "accuracy", "val_accuracy", true);
      }

      function renderProgress() {
        var s = status;
        if (!s) {
          stateBadgeEl.innerHTML = stateBadge("idle");
          progressText.textContent = bi("正在读取训练状态…", "Reading training status…");
          renderMetricsAndCurves();
          return;
        }
        stateBadgeEl.innerHTML = stateBadge(s.state);
        var percent = Math.max(0, Math.min(100, Number(s.percent) || 0));
        progressBar.style.width = percent + "%";
        progressEl.setAttribute("aria-valuenow", String(percent));
        var epochText = s.total_epochs ? ("Epoch " + s.epoch + "/" + s.total_epochs) : "Epoch —";
        var stepText = s.total_steps ? ("Step " + s.step + "/" + s.total_steps) : "Step —";
        progressText.textContent = epochText + " · " + stepText + " · " + percent + "% · " + bi("已用 ", "Elapsed ") +
          PVL.formatTime(s.elapsed_seconds) + (s.message ? (" · " + s.message) : "");

        recordRealSample(s);
        renderMetricsAndCurves();
      }

      function appendLogs() {
        var s = status;
        var logs = (s && s.logs) || [];
        if (!logs.length) {
          if (renderedLogCount === 0) {
            logEl.textContent = s && s.state === "error"
              ? bi("训练失败，但未收到日志输出。", "Training failed without producing log output.")
              : bi("还没有开始训练。训练将在本地计算主机后台线程运行，切页不中断。", "No training started yet. Training runs in a local background thread and persists across page navigation.");
          }
          return;
        }
        if (logs.length < renderedLogCount) {
          logEl.textContent = "";
          renderedLogCount = 0;
          logPinnedToBottom = true;
        }
        var nearBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 40;
        if (renderedLogCount === 0) logEl.textContent = "";
        for (var i = renderedLogCount; i < logs.length; i += 1) {
          var line = document.createElement("div");
          line.className = "log-line";
          var text = String(logs[i] || "");
          if (/失败|错误|Error|Traceback|异常/i.test(text)) line.classList.add("log-line--error");
          else if (/警告|Warning/i.test(text)) line.classList.add("log-line--warn");
          line.textContent = text;
          logEl.appendChild(line);
        }
        renderedLogCount = Math.min(logs.length, LOG_LIMIT);
        if (logPinnedToBottom || nearBottom) {
          logEl.scrollTop = logEl.scrollHeight;
          logPinnedToBottom = true;
        }
      }

      function renderExport() {
        var s = status;
        var expState = (s && s.export_state) || "idle";
        var trainState = (s && s.state) || "idle";
        exportBadge.innerHTML = exportStateBadge(expState);

        var canExport = trainState === "done" && expState !== "running";
        exportBtn.disabled = !canExport;
        exportBtn.innerHTML = expState === "running" ? esc(bi("导出中…", "Exporting…")) : (ico("download", 12) + " " + esc(bi("导出模型包", "Export Bundle")));

        var reason = "";
        if (expState === "running") reason = bi("正在后台转换 TFLite float16 并执行一致性校验…", "Converting to TFLite float16 and running consistency checks in background…");
        else if (trainState === "running" || trainState === "cancelling") reason = bi("训练尚未完成，完成后才能导出模型包。", "Wait for training to finish before exporting.");
        else if (trainState === "cancelled") reason = bi("本次训练已取消，没有可导出的最终模型。", "Run was cancelled; no final model available to export.");
        else if (trainState === "error") reason = bi("本次训练失败，没有可导出的模型。", "Training failed; no model available to export.");
        else if (trainState === "idle") reason = bi("尚未完成有效训练：导出需要一次成功完成的训练记录。", "No completed training run yet; finish a valid run to enable export.");
        exportReasonEl.textContent = reason;

        var html = "";
        if (expState === "error") {
          html = '<div class="banner banner-danger"><strong>' + esc(bi("导出或一致性校验失败", "Export or Consistency Check Failed")) + "</strong><p>" +
            esc((s && s.export_error) || bi("后端未返回具体原因", "No detailed reason returned by backend")) + "</p></div>";
          exportCopyBtn.hidden = true;
        } else if (expState === "running") {
          html = '<div class="banner banner-info"><strong>' + esc(bi("正在导出 TFLite float16", "Exporting TFLite float16")) + "</strong><p>" + esc(bi("正在用固定验证样本核对 Keras 与 TFLite 输出一致性。", "Comparing Keras and TFLite outputs against fixed validation samples.")) + "</p></div>";
          exportCopyBtn.hidden = true;
        } else if (expState === "done" && s.export_result) {
          var res = s.export_result;
          var c = res.consistency || {};
          var passed = Boolean(c.passed);
          html =
            '<div class="banner ' + (passed ? "banner-success" : "banner-danger") + '">' +
              "<strong>" + esc(passed ? bi("一致性校验通过，模型包已生成", "Consistency verified — model bundle generated") : bi("一致性校验未通过，已拒绝导出", "Consistency check failed — export blocked")) + "</strong>" +
              "<p>" + esc(bi("最大绝对误差 ", "Max Abs Error ")) + PVL.metricValue(c.max_abs_error, "", unavail) + esc(bi("（要求 ≤ ", " (req ≤ ")) + esc(String(c.tolerance != null ? c.tolerance : "0.05")) + ") · " +
              esc(bi("Top-1 一致率 ", "Top-1 Agreement ")) + PVL.metricValue(c.top1_agreement, "", unavail) + esc(bi("（要求 ≥ ", " (req ≥ ")) + esc(String(c.min_top1_agreement != null ? c.min_top1_agreement : "0.98")) + ") · " +
              esc(bi("校验样本 ", "Samples ")) + PVL.metricValue(c.samples, "", unavail) + "</p>" +
            "</div>";
          if (res.package_path) {
            var pkgBytes = res.package_bytes || res.package_size_bytes;
            var tflBytes = res.tflite_bytes || (res.manifest && res.manifest.model && res.manifest.model.bytes);
            var notRec = bi("未记录", "Not recorded");
            var pkgSizeText = pkgBytes ? ((pkgBytes >= 1048576 ? (pkgBytes / 1048576).toFixed(2) + " MB" : (pkgBytes / 1024).toFixed(1) + " KB") + " (" + pkgBytes + " B)") : notRec;
            var tflSizeText = tflBytes ? ((tflBytes >= 1048576 ? (tflBytes / 1048576).toFixed(2) + " MB" : (tflBytes / 1024).toFixed(1) + " KB") + " (" + tflBytes + " B)") : notRec;
            var shaText = res.package_sha256 ? (res.package_sha256.slice(0, 16) + "…") : notRec;
            html +=
              '<div class="dev-param-list" style="margin-top:8px">' +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("模型包路径", "Bundle Path")) + '</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal">' + esc(res.package_path) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("模型包 / TFLite 体积", "Bundle / TFLite Size")) + '</span><span class="dev-param-row__v">' + esc(pkgSizeText) + " · TFLite " + esc(tflSizeText) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("包完整性（SHA-256）", "Integrity (SHA-256)")) + '</span><span class="dev-param-row__v mono" title="' + esc(res.package_sha256 || "") + '">' + esc(shaText) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("TFLite 路径", "TFLite Path")) + '</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal">' + esc(res.tflite_path || notRec) + "</span></div>" +
              "</div>" +
              '<div class="actions" style="margin-top:8px"><a class="btn btn-secondary btn-xs" href="#/deploy">' + esc(bi("前往端侧部署页导入手机 →", "Open Phone Deployment Guide →")) + "</a></div>";
            exportCopyBtn.hidden = false;
            exportCopyBtn.onclick = function () { copySafe(res.package_path, bi("模型包路径已复制", "Bundle path copied")); };
          } else {
            exportCopyBtn.hidden = true;
          }
        } else {
          html = '<p class="field-hint">' + esc(bi(
            "训练成功完成后，系统将把 Keras 权重转为 TFLite（float16）并用固定样本校验误差（max_abs_error ≤ 0.05 且 Top-1 ≥ 98%）；不达标时拒绝产出模型包。",
            "After training finishes, weights convert to TFLite (float16) and are verified against fixed samples (max_abs_error ≤ 0.05 & Top-1 ≥ 98%); export blocks if thresholds fail."
          )) + "</p>";
          exportCopyBtn.hidden = true;
        }
        exportBody.innerHTML = html;
      }

      function renderActions() {
        var s = status;
        var trainState = (s && s.state) || "idle";
        var running = trainState === "running" || trainState === "cancelling";
        var busy = running || (s && s.export_state === "running");
        var envReady = Boolean(env && env.ready);
        var preReady = preconditions.opened && preconditions.splitExists && preconditions.classes.length >= 2;

        startBtn.disabled = busy || !envReady || !preReady;
        cancelBtn.hidden = !running;

        var reason = "";
        if (!envReady) reason = bi("训练环境不可用：请先在本地计算主机安装 TensorFlow（见上方命令）。", "Training runtime unavailable: install TensorFlow on your local host first (see command above).");
        else if (!preconditions.opened) reason = bi("未打开数据集：请先在数据集工作区创建或打开数据集。", "No dataset opened: create or open a dataset in Dataset Workspace first.");
        else if (preconditions.classes.length < 2) reason = bi("分类模型至少需要 2 个类别。", "Classification requires at least 2 classes.");
        else if (!preconditions.splitExists) reason = bi("数据集尚未按批次划分：请先在数据集页生成 split.json。", "Dataset not split yet: generate split.json in Dataset Workspace first.");
        else if (trainState === "running") reason = bi("本地主机正在训练中，可随时安全取消。", "Training active on local host; you can safely cancel at any time.");
        else if (trainState === "cancelling") reason = bi("正在执行协作式取消，请等待当前步骤结束…", "Cooperative cancellation requested; waiting for the current step to finish…");
        else if (s && s.export_state === "running") reason = bi("正在导出模型包，完成后可启动新训练。", "Model export in progress; start a new run once export completes.");
        else reason = bi("前置条件已就绪：点击顶栏“开始训练”在本地计算主机启动任务。", "All prerequisites ready: click Start Training above to launch on your local host.");
        startReason.textContent = reason;
      }

      async function loadEnvironment() {
        try {
          env = await PVL.api("/api/train/environment");
          envLoadError = "";
        } catch (error) {
          env = null;
          envLoadError = PVL.describeError(error).message;
        }
        if (!disposed) {
          renderEnvironment();
          renderActions();
        }
      }

      async function refreshStatus() {
        if (disposed || pollInFlight) return;
        pollInFlight = true;
        try {
          status = await PVL.api("/api/train/status");
        } catch (error) {
          if (!disposed) progressText.textContent = bi("无法读取训练状态：", "Unable to read training status: ") + PVL.describeError(error).message;
          return;
        } finally {
          pollInFlight = false;
        }
        if (disposed) return;
        renderProgress();
        appendLogs();
        renderExport();
        renderActions();
      }

      logEl.addEventListener("scroll", function () {
        logPinnedToBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 40;
      });
      logBottomBtn.addEventListener("click", function () {
        logPinnedToBottom = true;
        logEl.scrollTop = logEl.scrollHeight;
      });

      recheckBtn.addEventListener("click", async function () {
        recheckBtn.disabled = true;
        try {
          await PVL.api("/api/train/environment/recheck", { method: "POST", body: {} }).catch(function () {});
          await loadPreconditions();
          await loadEnvironment();
          renderPreconditions();
          renderActions();
          PVL.toast(bi("已刷新环境与数据前置状态", "Environment & dataset checks refreshed"), "info");
        } finally {
          if (!disposed) recheckBtn.disabled = false;
        }
      });

      startBtn.addEventListener("click", async function () {
        var epochs = parseInt(root.querySelector("#train-epochs").value, 10);
        var batch = parseInt(root.querySelector("#train-batch").value, 10);
        var inputSize = parseInt(root.querySelector("#train-input").value, 10);
        var lr = parseFloat(root.querySelector("#train-lr").value);
        var fineTune = parseInt(root.querySelector("#train-finetune").value, 10);
        var seed = parseInt(root.querySelector("#train-seed").value, 10);
        var device = deviceSelect.value;

        if (!(epochs >= 1 && epochs <= 50)) { PVL.toast(bi("Epochs 需要在 1–50 之间", "Epochs must be between 1 and 50"), "warning"); return; }
        if (!(batch >= 4 && batch <= 64)) { PVL.toast(bi("Batch 需要在 4–64 之间", "Batch size must be between 4 and 64"), "warning"); return; }
        if (INPUT_SIZES.indexOf(inputSize) === -1) { PVL.toast(bi("输入尺寸只能是 160 / 192 / 224", "Input size must be 160, 192, or 224"), "warning"); return; }
        if (!(lr > 0 && lr < 1)) { PVL.toast(bi("学习率需要在 0 到 1 之间", "Learning rate must be between 0 and 1"), "warning"); return; }

        setBusy(startBtn, true, bi("启动中…", "Starting…"), ico("play", 12) + " " + esc(bi("开始训练", "Start Training")));
        try {
          status = await PVL.api("/api/train/start", {
            method: "POST",
            body: {
              epochs: epochs,
              batch_size: batch,
              input_size: inputSize,
              learning_rate: lr,
              fine_tune_last_n: fineTune,
              seed: seed,
              device: device,
            },
          });
          logEl.textContent = "";
          renderedLogCount = 0;
          historyPoints = [];
          logPinnedToBottom = true;
          PVL.toast(bi("训练已启动（本地计算主机后台运行）", "Training started on local host"), "success");
          await refreshStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast(bi("无法开始训练：", "Failed to start training: ") + info.message, "danger");
          progressText.textContent = bi("无法开始训练：", "Failed to start training: ") + info.message;
          await refreshStatus();
        } finally {
          if (!disposed) {
            setBusy(startBtn, false, "", ico("play", 12) + " " + esc(bi("开始训练", "Start Training")));
            renderActions();
          }
        }
      });

      cancelBtn.addEventListener("click", async function () {
        var ok = window.confirm(bi("确定取消本次训练？\n取消会在当前步骤安全停止，不会产出最终模型。", "Cancel the current training run?\nTraining will stop safely after the current step without emitting a final model."));
        if (!ok) return;
        setBusy(cancelBtn, true, bi("取消中…", "Cancelling…"), ico("stopSquare", 12) + " " + esc(bi("取消训练", "Cancel Training")));
        try {
          status = await PVL.api("/api/train/cancel", { method: "POST" });
          PVL.toast(bi("已发送协作式取消请求", "Cancellation requested"), "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast(bi("取消失败：", "Cancel failed: ") + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            setBusy(cancelBtn, false, "", ico("stopSquare", 12) + " " + esc(bi("取消训练", "Cancel Training")));
            renderActions();
          }
        }
      });

      exportBtn.addEventListener("click", async function () {
        setBusy(exportBtn, true, bi("导出中…", "Exporting…"), ico("download", 12) + " " + esc(bi("导出模型包", "Export Bundle")));
        try {
          status = await PVL.api("/api/train/export", { method: "POST" });
          PVL.toast(bi("模型导出已启动，正在执行一致性校验", "Export started — running consistency verification"), "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast(bi("无法导出：", "Export failed: ") + PVL.describeError(error).message, "danger");
          await refreshStatus();
        } finally {
          if (!disposed) {
            setBusy(exportBtn, false, "", ico("download", 12) + " " + esc(bi("导出模型包", "Export Bundle")));
            renderExport();
          }
        }
      });

      renderMetricsAndCurves();
      renderExport();
      loadPreconditions().then(function () {
        if (!disposed) {
          renderPreconditions();
          renderActions();
        }
      });
      refreshStatus();
      loadEnvironment();

      timer = setInterval(refreshStatus, POLL_MS);

      return function cleanup() {
        disposed = true;
        if (timer) { clearInterval(timer); timer = null; }
      };
    },
  };
})();

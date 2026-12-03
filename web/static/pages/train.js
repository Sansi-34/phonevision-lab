/**
 * RePhone AI — 模型训练工作台（Phase 4：专业 ML 实验三区布局）
 *
 * 布局结构：
 *   - 上下文工作流衔接条（+ 第 5 课原理参考）
 *   - 顶部工具栏：MobileNetV3Small 标识、计算位置声明（本地计算主机，非旧手机）、运行控制
 *   - 左栏（316px）：本地依赖检测、数据集前置就绪清单、MobileNetV3Small 真实训练参数
 *   - 右主区：
 *       上：进度条 + 5 项等宽数字核心指标 + 真实 Loss/Accuracy SVG 曲线画布 + 模型导出与一致性校验
 *       下：训练日志实时终端（错误/警告高亮、智能滚底）
 *
 * 诚实边界：
 *   - 明确标注训练发生在本地计算主机，不是旧手机；
 *   - 未检测到 GPU 时仅提供 CPU，绝不虚构 GPU 加速；
 *   - 后端 /api/train/status 仅返回实时快照，训练中按真实 Epoch 追加点绘制曲线，无数据时明确展示空态不画假曲线；
 *   - 仅训练完成（state === "done"）才允许导出，一致性校验原样展示后端实测值。
 */
(function () {
  "use strict";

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
    PVL.toast("当前环境不支持自动复制", "warning");
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.train = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var POLL_MS = 1500;
      var LOG_LIMIT = 200;
      var INPUT_SIZES = [160, 192, 224];

      var disposed = false;
      var env = null;
      var envLoadError = "";
      var status = null;
      var preconditions = { opened: false, splitExists: false, classes: [], datasetName: "", train: null, val: null };
      var renderedLogCount = 0;
      var logPinnedToBottom = true;
      var timer = null;
      var pollInFlight = false;
      // 真实采样曲线点：仅由 /api/train/status 实测返回追加，绝不预填示例值
      var historyRunKey = "";
      var historyPoints = [];

      function stateBadge(state) {
        var map = {
          idle: ["badge-neutral", "空闲"],
          running: ["badge-info", "训练中"],
          cancelling: ["badge-warning", "取消中"],
          done: ["badge-success", "训练完成"],
          cancelled: ["badge-warning", "已取消"],
          error: ["badge-danger", "训练失败"],
        };
        var found = map[state] || ["badge-neutral", state || "未知"];
        return '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";
      }

      function exportStateBadge(state) {
        var map = {
          idle: ["badge-neutral", "未导出"],
          running: ["badge-info", "导出中…"],
          done: ["badge-success", "已导出"],
          error: ["badge-danger", "导出失败"],
        };
        var found = map[state] || ["badge-neutral", state || "未知"];
        return '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";
      }

      root.innerHTML =
        '<div class="studio-ide" id="tr-ide">' +
          wfBar() +

          // ---- 顶部实验工具栏 ---- //
          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">MobileNetV3Small 图像分类训练</span>' +
              '<span class="badge badge-neutral" title="浏览器与旧手机不执行训练，全部梯度计算在本地主机 Python 服务后台完成">' +
                ico("server", 12) + " 运行于本地计算主机（非旧手机）</span>" +
              '<span id="train-state-badge">' + stateBadge("idle") + "</span>" +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-primary btn-xs" type="button" id="train-start" disabled>' + ico("play", 12) + " 开始训练</button>" +
              '<button class="btn btn-danger btn-xs" type="button" id="train-cancel" hidden>' + ico("stopSquare", 12) + " 取消训练</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/deploy">' + ico("packageBox", 12) + " 端侧部署</a>" +
            "</div>" +
          "</div>" +

          // ---- 主分栏：左训练配置与前置 ｜ 右运行监控与日志终端 ---- //
          '<div class="studio-split">' +

            // === 左栏：前置检查与训练参数 === //
            '<aside class="studio-pane studio-pane--left-wide" aria-label="训练配置与环境检测">' +
              '<div class="studio-pane__head">' +
                "<span>环境、数据与参数配置</span>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="train-recheck-btn">' + ico("refresh", 12) + " 刷新</button>" +
              "</div>" +
              '<div class="studio-pane__body">' +

                // 1. 本地训练环境
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>本地计算主机依赖</span>" +
                    '<span id="train-env-badge"><span class="badge badge-neutral">检测中…</span></span>' +
                  "</div>" +
                  '<div id="train-env-body"><p class="field-hint">正在探测本地 Python / TensorFlow 环境…</p></div>' +
                "</div>" +

                // 2. 数据集前置条件
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>数据集前置条件</span>" +
                    '<a class="btn btn-ghost btn-xs" href="#/dataset">数据集页</a>' +
                  "</div>" +
                  '<div id="train-pre-body"><p class="field-hint">正在读取当前打开的数据集…</p></div>' +
                "</div>" +

                // 3. MobileNetV3Small 参数
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>MobileNetV3Small 超参数</span>" +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">迁移学习</span>' +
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
                    '<label class="field-label" for="train-input">输入分辨率（px）</label>' +
                    '<select class="field-select mono" id="train-input">' +
                      '<option value="160">160 × 160（旧手机更轻量）</option>' +
                      '<option value="192">192 × 192（均衡）</option>' +
                      '<option value="224" selected>224 × 224（ImageNet 默认）</option>' +
                    "</select>" +
                  "</div>" +

                  '<details class="lab-fold" id="train-adv-details">' +
                    "<summary><span>高级参数（学习率 · 微调层 · 设备）</span><span>▾</span></summary>" +
                    '<div class="lab-fold__body">' +
                      '<div class="wb-quick-form__row">' +
                        '<div class="field">' +
                          '<label class="field-label" for="train-lr">学习率</label>' +
                          '<input class="field-input mono" id="train-lr" type="number" min="0.00001" max="0.1" step="0.0001" value="0.001">' +
                        "</div>" +
                        '<div class="field">' +
                          '<label class="field-label" for="train-finetune">微调最后 N 层</label>' +
                          '<input class="field-input mono" id="train-finetune" type="number" min="0" max="200" step="1" value="20">' +
                        "</div>" +
                      "</div>" +
                      '<div class="wb-quick-form__row">' +
                        '<div class="field">' +
                          '<label class="field-label" for="train-seed">随机种子</label>' +
                          '<input class="field-input mono" id="train-seed" type="number" min="0" max="999999" step="1" value="1234">' +
                        "</div>" +
                        '<div class="field">' +
                          '<label class="field-label" for="train-device">计算设备</label>' +
                          '<select class="field-select" id="train-device"><option value="cpu" selected>CPU</option></select>' +
                        "</div>" +
                      "</div>" +
                      '<p class="field-hint" id="train-device-hint">正在检测 GPU…</p>' +
                    "</div>" +
                  "</details>" +

                  '<div class="dev-note-line" id="train-start-reason">正在检查前置条件…</div>' +
                "</div>" +

              "</div>" +
            "</aside>" +

            // === 右主区：运行监控 + 曲线 + 导出 + 训练日志终端 === //
            '<section class="studio-pane studio-pane--center tr-monitor" aria-label="训练监控与日志">' +
              '<div class="tr-monitor__top">' +

                // 进度栏
                '<div class="stack stack--sm">' +
                  '<div class="row row--between">' +
                    '<span class="studio-toolbar__title" style="font-size:13px">运行进度与实时指标</span>' +
                    '<span class="studio-toolbar__meta" id="train-progress-text">尚未开始训练</span>' +
                  "</div>" +
                  '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="训练进度" id="train-progress">' +
                    '<div class="progress-bar" id="train-progress-bar" style="width:0%"></div>' +
                  "</div>" +
                "</div>" +

                // 5 项核心指标条
                '<div class="tr-metric-strip" id="train-metrics"></div>' +

                // Loss & Accuracy 曲线面板（仅真实采样点，绝无假曲线）
                '<div class="tr-chart-panel">' +
                  '<div class="tr-chart-panel__head">' +
                    '<span>训练曲线（Loss & 准确率）</span>' +
                    '<div class="tr-chart-panel__legend">' +
                      '<span><i class="tr-legend-dot" style="background:var(--text-primary)"></i>训练集</span>' +
                      '<span><i class="tr-legend-dot" style="background:var(--accent)"></i>验证集</span>' +
                      '<span class="mono" id="train-curve-count">0 个采样点</span>' +
                    "</div>" +
                  "</div>" +
                  '<div class="tr-chart-grid">' +
                    '<div class="tr-chart-slot">' +
                      '<span class="field-label">Loss 曲线</span>' +
                      '<div id="train-loss-chart" style="flex:1;display:flex"></div>' +
                    "</div>" +
                    '<div class="tr-chart-slot">' +
                      '<span class="field-label">准确率曲线</span>' +
                      '<div id="train-acc-chart" style="flex:1;display:flex"></div>' +
                    "</div>" +
                  "</div>" +
                "</div>" +

                // 训练结果与 TFLite 模型导出区
                '<div class="tr-export-bar">' +
                  '<div class="row row--between">' +
                    '<div class="studio-toolbar__group">' +
                      '<span class="studio-toolbar__title" style="font-size:13px">模型导出与一致性校验（TFLite float16）</span>' +
                      '<span id="train-export-badge">' + exportStateBadge("idle") + "</span>" +
                    "</div>" +
                    '<div class="studio-toolbar__group">' +
                      '<button class="btn btn-ghost btn-xs" type="button" id="train-export-copy" hidden>' + ico("copy", 12) + " 复制模型包路径</button>" +
                      '<button class="btn btn-primary btn-xs" type="button" id="train-export" disabled>' + ico("download", 12) + " 导出模型包</button>" +
                    "</div>" +
                  "</div>" +
                  '<div id="train-export-body"></div>' +
                  '<p class="field-hint" id="train-export-reason"></p>' +
                "</div>" +

              "</div>" +

              // 底部训练日志终端
              '<section class="tr-terminal" aria-label="训练日志终端">' +
                '<div class="tr-terminal__head">' +
                  '<span class="row" style="gap:6px">' + ico("terminal", 13) + " 训练输出日志（本地后台线程）</span>" +
                  '<button class="btn btn-ghost btn-xs" type="button" id="train-log-bottom">滚至底部</button>' +
                "</div>" +
                '<div class="tr-terminal__body" id="train-log" role="log" aria-live="off">还没有开始训练。训练在本地主机后台线程运行，切换页面不会中断任务。</div>' +
              "</section>" +
            "</section>" +

          "</div>" +
        "</div>";

      // ---- DOM 引用 ----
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

      // ---- 渲染环境 ----
      function renderEnvironment() {
        if (envLoadError) {
          envBadge.innerHTML = '<span class="badge badge-danger">检测失败</span>';
          envBody.innerHTML = '<div class="banner banner-danger"><p>' + esc(envLoadError) + "</p></div>";
          return;
        }
        if (!env) {
          envBadge.innerHTML = '<span class="badge badge-neutral">检测中…</span>';
          return;
        }
        envBadge.innerHTML = env.ready
          ? '<span class="badge badge-success">就绪</span>'
          : '<span class="badge badge-warning">未安装依赖</span>';

        var html = '<div class="dev-param-list">' +
          '<div class="dev-param-row"><span class="dev-param-row__k">计算位置</span><span class="dev-param-row__v">本地计算主机</span></div>' +
          '<div class="dev-param-row"><span class="dev-param-row__k">TensorFlow</span><span class="dev-param-row__v">' +
            (env.tensorflow ? esc(env.tensorflow_version || "已安装") : '<span style="color:var(--status-amber)">未安装</span>') + "</span></div>" +
          '<div class="dev-param-row"><span class="dev-param-row__k">GPU 加速</span><span class="dev-param-row__v">' +
            (env.gpu ? esc((env.gpu_devices || []).join(", ") || "可用") : "未检测到（使用 CPU）") + "</span></div>" +
        "</div>";

        if (!env.ready) {
          html +=
            '<div class="tr-cmd-box">' + esc(env.fix_command || "pip install -r requirements.txt -r requirements-train.txt") + "</div>" +
            '<div class="actions" style="margin-top:6px">' +
              '<button class="btn btn-secondary btn-xs" type="button" id="train-copy-fix">' + ico("copy", 12) + " 复制安装命令</button>" +
            "</div>";
        } else {
          html += '<p class="field-hint" style="margin-top:4px">' + esc(env.reason || "") + "</p>";
        }

        envBody.innerHTML = html;
        var copyBtn = envBody.querySelector("#train-copy-fix");
        if (copyBtn) {
          copyBtn.addEventListener("click", function () {
            copySafe(env.fix_command || "", "安装命令已复制");
          });
        }

        deviceSelect.innerHTML = '<option value="cpu" selected>CPU</option>';
        if (env.gpu && (env.gpu_devices || []).length) {
          var opt = document.createElement("option");
          opt.value = "gpu";
          opt.textContent = "GPU（" + env.gpu_devices.join("、") + "）";
          deviceSelect.appendChild(opt);
          deviceHint.textContent = "检测到 GPU；服务端启动时将实测可用性，不可用则自动回落至 CPU。";
        } else {
          deviceHint.textContent = "未检测到可用 GPU（原生 Windows 上 TensorFlow 默认不支持 GPU），将严格使用 CPU 训练。";
        }
      }

      // ---- 渲染前置条件 ----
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
            title: preconditions.opened ? ("当前数据集：" + preconditions.datasetName) : "尚未打开数据集",
            desc: preconditions.opened
              ? ("包含 " + preconditions.classes.length + " 个类别" + (preconditions.classes.length < 2 ? "（至少需要 2 类）" : ""))
              : "前往数据集工作区创建或打开一个本机数据集。",
          },
          {
            ok: preconditions.opened && preconditions.classes.length >= 2,
            title: "分类类别数 ≥ 2",
            desc: preconditions.opened ? ("当前 " + preconditions.classes.length + " 类") : "等待打开数据集",
          },
          {
            ok: preconditions.splitExists,
            title: preconditions.splitExists ? "训练 / 验证集已按批次划分" : "尚未执行按批次划分",
            desc: preconditions.splitExists
              ? ("训练 " + preconditions.train + " 张 / 验证 " + preconditions.val + " 张（split.json）")
              : "在数据集工作区“体检与划分”生成 split.json。",
          },
        ];

        preBody.innerHTML = '<div class="tr-check-list">' + rows.map(function (r) {
          return '<div class="tr-check-row' + (r.ok ? " is-ok" : "") + '">' +
            '<span class="status-dot' + (r.ok ? " status-dot--green" : " status-dot--amber") + '" style="margin-top:5px"></span>' +
            '<div><strong>' + esc(r.title) + "</strong><span>" + esc(r.desc) + "</span></div>" +
          "</div>";
        }).join("") + "</div>";
      }

      // ---- SVG 真实训练曲线渲染（绝不画假曲线） ----
      function renderCurveSvg(host, keyA, keyB, isAcc) {
        var validA = historyPoints.filter(function (pt) { return pt[keyA] !== null && pt[keyA] !== undefined; });
        var validB = historyPoints.filter(function (pt) { return pt[keyB] !== null && pt[keyB] !== undefined; });
        if (!validA.length && !validB.length) {
          host.innerHTML =
            '<div class="tr-chart-empty">' +
              "<strong>暂无真实训练记录</strong>" +
              "<span>后端将持久化每个真实 Epoch 的训练与验证指标；开始训练后随真实 Epoch 逐点绘制，切换页面或刷新均可恢复历史曲线，绝不填充示例曲线。</span>" +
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

        var gridLines = [0, 0.5, 1].map(function (t) {
          var y = padT + t * (H - padT - padB);
          var lbl = (maxY - t * (maxY - minY)).toFixed(2);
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
        // 优先使用后端持久化的逐 Epoch 真实历史（切页/刷新/重启后可直接恢复）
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
          { label: "训练 Loss", value: s.loss },
          { label: "训练准确率", value: s.accuracy },
          { label: "验证 Loss", value: s.val_loss },
          { label: "验证准确率", value: s.val_accuracy },
          { label: "最佳验证准确率", value: s.best_val_accuracy },
        ];
        metricsEl.innerHTML = cells.map(function (c) {
          return '<div class="tr-metric-cell">' +
            '<span class="tr-metric-cell__label">' + esc(c.label) + "</span>" +
            '<span class="tr-metric-cell__val">' + PVL.metricValue(c.value, "", "未采集") + "</span>" +
          "</div>";
        }).join("");

        curveCountEl.textContent = historyPoints.length + " 个实测 Epoch 点";
        renderCurveSvg(lossChartHost, "loss", "val_loss", false);
        renderCurveSvg(accChartHost, "accuracy", "val_accuracy", true);
      }

      function renderProgress() {
        var s = status;
        if (!s) {
          stateBadgeEl.innerHTML = stateBadge("idle");
          progressText.textContent = "正在读取训练状态…";
          renderMetricsAndCurves();
          return;
        }
        stateBadgeEl.innerHTML = stateBadge(s.state);
        var percent = Math.max(0, Math.min(100, Number(s.percent) || 0));
        progressBar.style.width = percent + "%";
        progressEl.setAttribute("aria-valuenow", String(percent));
        var epochText = s.total_epochs ? ("Epoch " + s.epoch + "/" + s.total_epochs) : "Epoch —";
        var stepText = s.total_steps ? ("Step " + s.step + "/" + s.total_steps) : "Step —";
        progressText.textContent = epochText + " · " + stepText + " · " + percent + "% · 已用 " +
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
              ? "训练失败，但未收到日志输出。"
              : "还没有开始训练。训练将在本地计算主机后台线程运行，切页不中断。";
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
        exportBtn.innerHTML = expState === "running" ? "导出中…" : (ico("download", 12) + " 导出模型包");

        var reason = "";
        if (expState === "running") reason = "正在后台转换 TFLite float16 并执行一致性校验…";
        else if (trainState === "running" || trainState === "cancelling") reason = "训练尚未完成，完成后才能导出模型包。";
        else if (trainState === "cancelled") reason = "本次训练已取消，没有可导出的最终模型。";
        else if (trainState === "error") reason = "本次训练失败，没有可导出的模型。";
        else if (trainState === "idle") reason = "尚未完成有效训练：导出需要一次成功完成的训练记录。";
        exportReasonEl.textContent = reason;

        var html = "";
        if (expState === "error") {
          html = '<div class="banner banner-danger"><strong>导出或一致性校验失败</strong><p>' +
            esc((s && s.export_error) || "后端未返回具体原因") + "</p></div>";
          exportCopyBtn.hidden = true;
        } else if (expState === "running") {
          html = '<div class="banner banner-info"><strong>正在导出 TFLite float16</strong><p>正在用固定验证样本核对 Keras 与 TFLite 输出一致性。</p></div>';
          exportCopyBtn.hidden = true;
        } else if (expState === "done" && s.export_result) {
          var res = s.export_result;
          var c = res.consistency || {};
          var passed = Boolean(c.passed);
          html =
            '<div class="banner ' + (passed ? "banner-success" : "banner-danger") + '">' +
              "<strong>" + (passed ? "一致性校验通过，模型包已生成" : "一致性校验未通过，已拒绝导出") + "</strong>" +
              "<p>最大绝对误差 " + PVL.metricValue(c.max_abs_error, "", "未采集") + "（要求 ≤ " + esc(String(c.tolerance != null ? c.tolerance : "0.05")) + "）· " +
              "Top-1 一致率 " + PVL.metricValue(c.top1_agreement, "", "未采集") + "（要求 ≥ " + esc(String(c.min_top1_agreement != null ? c.min_top1_agreement : "0.98")) + "）· " +
              "校验样本 " + PVL.metricValue(c.samples, "", "未采集") + "</p>" +
            "</div>";
          if (res.package_path) {
            var pkgBytes = res.package_bytes || res.package_size_bytes;
            var tflBytes = res.tflite_bytes || (res.manifest && res.manifest.model && res.manifest.model.bytes);
            var pkgSizeText = pkgBytes ? ((pkgBytes >= 1048576 ? (pkgBytes / 1048576).toFixed(2) + " MB" : (pkgBytes / 1024).toFixed(1) + " KB") + " (" + pkgBytes + " B)") : "未记录";
            var tflSizeText = tflBytes ? ((tflBytes >= 1048576 ? (tflBytes / 1048576).toFixed(2) + " MB" : (tflBytes / 1024).toFixed(1) + " KB") + " (" + tflBytes + " B)") : "未记录";
            var shaText = res.package_sha256 ? (res.package_sha256.slice(0, 16) + "…") : "未记录";
            html +=
              '<div class="dev-param-list" style="margin-top:8px">' +
                '<div class="dev-param-row"><span class="dev-param-row__k">模型包路径</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal">' + esc(res.package_path) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">模型包 / TFLite 体积</span><span class="dev-param-row__v">' + esc(pkgSizeText) + " · TFLite " + esc(tflSizeText) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">包完整性（SHA-256）</span><span class="dev-param-row__v mono" title="' + esc(res.package_sha256 || "") + '">' + esc(shaText) + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">TFLite 路径</span><span class="dev-param-row__v" style="word-break:break-all;white-space:normal">' + esc(res.tflite_path || "未记录") + "</span></div>" +
              "</div>" +
              '<div class="actions" style="margin-top:8px"><a class="btn btn-secondary btn-xs" href="#/deploy">前往端侧部署页导入手机 →</a></div>';
            exportCopyBtn.hidden = false;
            exportCopyBtn.onclick = function () { copySafe(res.package_path, "模型包路径已复制"); };
          } else {
            exportCopyBtn.hidden = true;
          }
        } else {
          html = '<p class="field-hint">训练成功完成后，系统将把 Keras 权重转为 TFLite（float16）并用固定样本校验误差（max_abs_error ≤ 0.05 且 Top-1 ≥ 98%）；不达标时拒绝产出模型包。</p>';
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
        if (!envReady) reason = "训练环境不可用：请先在本地计算主机安装 TensorFlow（见上方命令）。";
        else if (!preconditions.opened) reason = "未打开数据集：请先在数据集工作区创建或打开数据集。";
        else if (preconditions.classes.length < 2) reason = "分类模型至少需要 2 个类别。";
        else if (!preconditions.splitExists) reason = "数据集尚未按批次划分：请先在数据集页生成 split.json。";
        else if (trainState === "running") reason = "本地主机正在训练中，可随时安全取消。";
        else if (trainState === "cancelling") reason = "正在执行协作式取消，请等待当前步骤结束…";
        else if (s && s.export_state === "running") reason = "正在导出模型包，完成后可启动新训练。";
        else reason = "前置条件已就绪：点击顶栏“开始训练”在本地计算主机启动任务。";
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
          if (!disposed) progressText.textContent = "无法读取训练状态：" + PVL.describeError(error).message;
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

      // ---- 事件绑定 ----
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
          PVL.toast("已刷新环境与数据前置状态", "info");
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

        if (!(epochs >= 1 && epochs <= 50)) { PVL.toast("Epochs 需要在 1–50 之间", "warning"); return; }
        if (!(batch >= 4 && batch <= 64)) { PVL.toast("Batch 需要在 4–64 之间", "warning"); return; }
        if (INPUT_SIZES.indexOf(inputSize) === -1) { PVL.toast("输入尺寸只能是 160 / 192 / 224", "warning"); return; }
        if (!(lr > 0 && lr < 1)) { PVL.toast("学习率需要在 0 到 1 之间", "warning"); return; }

        setBusy(startBtn, true, "启动中…", ico("play", 12) + " 开始训练");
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
          PVL.toast("训练已启动（本地计算主机后台运行）", "success");
          await refreshStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast("无法开始训练：" + info.message, "danger");
          progressText.textContent = "无法开始训练：" + info.message;
          await refreshStatus();
        } finally {
          if (!disposed) {
            setBusy(startBtn, false, "", ico("play", 12) + " 开始训练");
            renderActions();
          }
        }
      });

      cancelBtn.addEventListener("click", async function () {
        var ok = window.confirm("确定取消本次训练？\n取消会在当前步骤安全停止，不会产出最终模型。");
        if (!ok) return;
        setBusy(cancelBtn, true, "取消中…", ico("stopSquare", 12) + " 取消训练");
        try {
          status = await PVL.api("/api/train/cancel", { method: "POST" });
          PVL.toast("已发送协作式取消请求", "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast("取消失败：" + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            setBusy(cancelBtn, false, "", ico("stopSquare", 12) + " 取消训练");
            renderActions();
          }
        }
      });

      exportBtn.addEventListener("click", async function () {
        setBusy(exportBtn, true, "导出中…", ico("download", 12) + " 导出模型包");
        try {
          status = await PVL.api("/api/train/export", { method: "POST" });
          PVL.toast("模型导出已启动，正在执行一致性校验", "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast("无法导出：" + PVL.describeError(error).message, "danger");
          await refreshStatus();
        } finally {
          if (!disposed) {
            setBusy(exportBtn, false, "", ico("download", 12) + " 导出模型包");
            renderExport();
          }
        }
      });

      // ---- 渐进式非阻塞启动（快接口先出，TensorFlow 慢探测不卡页面） ----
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

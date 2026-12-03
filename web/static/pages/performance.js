/**
 * RePhone AI — 性能分析工作台（Phase 4：Apple Instruments 风格）
 *
 * 布局结构：
 *   - 上下文工作流衔接条（+ 第 8 课原理参考）
 *   - 顶部 Instruments 采集控制栏：阶段徽章、预热/时长设置、开始/停止、时间窗进度、导出 CSV/TXT/JSON
 *   - 左主区：
 *       1. 真实时间序列帧率轨道（SVG Track View，仅采样到真实推流帧率时绘制，绝不填随机曲线）
 *       2. 三域严格隔离性能指标表：电脑端传输性能（实测）｜手机端推理性能（未接入）｜硬件执行性能（未接入）
 *       3. 功耗明确标注：不支持
 *   - 右栏（308px）：采样流程与运行环境、导出记录与路径、客观性能诊断
 *
 * 诚实边界：
 *   - null ≠ 0，未采集一律显示“— 未采集”；
 *   - 功耗固定显示“不支持”；
 *   - 严禁使用随机数据、示例数据或估算值填充曲线与指标。
 */
(function () {
  "use strict";

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function wfBar() {
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("performance") : "";
  }

  function copySafe(text, msg) {
    if (window.PVL && PVL.copyText) {
      PVL.copyText(text, msg);
      return;
    }
    PVL.toast("当前环境不支持自动复制", "warning");
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.performance = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var POLL_MS = 1000;
      var UNAVAILABLE = "未采集";

      var disposed = false;
      var status = null;
      var deviceStatus = null;
      var timer = null;
      var pollInFlight = false;
      var exportHistory = [];
      // 真实时间序列轨迹：仅来自运行期真实 /api/perf/status 返回值，绝不随机生成
      var traceSeries = [];
      var lastSampleCount = -1;

      function mmss(seconds) {
        var total = Math.max(0, Math.round(Number(seconds) || 0));
        var m = Math.floor(total / 60);
        var s = total % 60;
        return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
      }

      function metricRow(label, sub, value, unit) {
        return '<div class="pf-row">' +
          '<span class="pf-row__k"><span>' + esc(label) + "</span>" +
            (sub ? '<span class="pf-row__sub">' + esc(sub) + "</span>" : "") +
          "</span>" +
          '<span class="pf-row__v">' + PVL.metricValue(value, unit || "", UNAVAILABLE) + "</span>" +
        "</div>";
      }

      function stageRow(label, sub, stats) {
        var mainVal = null;
        if (stats && typeof stats === "object") {
          if (stats.mean !== null && stats.mean !== undefined) mainVal = stats.mean;
          else if (stats.p50 !== null && stats.p50 !== undefined) mainVal = stats.p50;
        }
        var extra = (stats && typeof stats === "object")
          ? (" · P50 " + PVL.metricValue(stats.p50, " ms", UNAVAILABLE) + " / P95 " + PVL.metricValue(stats.p95, " ms", UNAVAILABLE))
          : "";
        return '<div class="pf-row">' +
          '<span class="pf-row__k"><span>' + esc(label) + "</span>" +
            '<span class="pf-row__sub">' + esc(sub) + "</span>" +
          "</span>" +
          '<span class="pf-row__v">' + PVL.metricValue(mainVal, " ms", UNAVAILABLE) + extra + "</span>" +
        "</div>";
      }

      root.innerHTML =
        '<div class="studio-ide" id="pf-ide">' +
          wfBar() +

          // ---- Instruments 顶部采集控制条 ---- //
          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">性能分析采样台</span>' +
              '<span id="perf-phase-badge"><span class="badge badge-neutral">空闲</span></span>' +
              '<label class="pf-control-input">预热(s)<input class="field-input mono" id="perf-warmup" type="number" min="0" max="60" step="1" value="3"></label>' +
              '<label class="pf-control-input">时长(s)<input class="field-input mono" id="perf-duration" type="number" min="1" max="3600" step="1" value="60"></label>' +
              '<button class="btn btn-primary btn-xs" type="button" id="perf-start">' + ico("play", 12) + " 开始采样</button>" +
              '<button class="btn btn-danger btn-xs" type="button" id="perf-stop" disabled>' + ico("stopSquare", 12) + " 停止</button>" +
              '<span class="studio-toolbar__meta" id="perf-timer-text">00:00 / 01:00</span>' +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-csv" disabled>' + ico("download", 12) + " CSV</button>" +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-txt" disabled>摘要 TXT</button>' +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-json" disabled>JSON</button>' +
            "</div>" +
          "</div>" +

          // ---- 主分栏：左轨道曲线与三域指标 ｜ 右流程环境与诊断 ---- //
          '<div class="studio-split">' +

            '<section class="studio-pane studio-pane--center" aria-label="时间序列曲线与分域指标">' +
              '<div class="studio-pane__body" style="padding:16px 18px;gap:14px">' +

                // 1. Instruments 时间序列轨道
                '<div class="pf-track-card">' +
                  '<div class="pf-track-head">' +
                    '<div class="pf-track-title">' +
                      ico("activity", 14) +
                      "<span>传输帧率时间序列轨道（fps · 仅实测）</span>" +
                    "</div>" +
                    '<div class="tr-chart-panel__legend">' +
                      '<span><i class="tr-legend-dot" style="background:var(--text-primary)"></i>手机采集</span>' +
                      '<span><i class="tr-legend-dot" style="background:var(--status-green-dot)"></i>主机接收</span>' +
                      '<span><i class="tr-legend-dot" style="background:var(--accent)"></i>视口显示</span>' +
                      '<span class="mono" id="perf-trace-meta">0 采样点</span>' +
                    "</div>" +
                  "</div>" +
                  '<div class="pf-track-body" id="perf-trace-host"></div>' +
                "</div>" +

                // 2. 三域严格隔离指标矩阵
                '<div class="pf-domain-grid">' +

                  // 域 A：电脑端传输性能（实测）
                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">电脑端采集与传输性能</span>' +
                      '<span class="badge badge-success">电脑实测</span>' +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-transport"></div>' +
                  "</div>" +

                  // 域 B：手机端推理性能（未接入）
                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">手机端离线推理性能</span>' +
                      '<span class="badge badge-warning">未接入上报</span>' +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-inference"></div>' +
                  "</div>" +

                  // 域 C：硬件执行性能（未接入）
                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">硬件执行与联动性能</span>' +
                      '<span class="badge badge-warning">未接入记录</span>' +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-hardware"></div>' +
                  "</div>" +

                  // 功耗（固定不支持）
                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">端侧功耗监测</span>' +
                      '<span class="badge badge-neutral">不支持</span>' +
                    "</div>" +
                    '<div class="pf-domain-box__body" style="padding-top:12px;gap:8px">' +
                      '<div class="pf-power-banner">' +
                        '<div><strong style="font-size:13px;color:var(--text-primary)">功耗数据：不支持</strong>' +
                        '<p class="field-hint" style="margin-top:3px">主机不测量旧手机实时电流/电压，且严禁将电池电量百分比变化冒充功耗。</p></div>' +
                        '<span class="pf-power-banner__val">不支持</span>' +
                      "</div>" +
                      '<p class="field-hint">仅当外接功率计或设备开放真实电流/电压传感器数据时才允许接入，并须注明实测口径。</p>' +
                    "</div>" +
                  "</div>" +

                "</div>" +

              "</div>" +
            "</section>" +

            // === 右栏：流程配置、环境、导出与客观诊断 === //
            '<aside class="studio-pane studio-pane--right" aria-label="采样流程与性能诊断">' +
              '<div class="studio-pane__head">' +
                "<span>采样流程、环境与诊断</span>" +
                '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">pvl_perf</span>' +
              "</div>" +
              '<div class="studio-pane__body">' +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>采样状态与控制说明</span></div>' +
                  '<p class="field-hint" id="perf-progress-text">尚未开始采样。预热阶段不计入统计。</p>' +
                  '<div class="dev-note-line" id="perf-control-reason">开始采样前需先连接手机推流。</div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>测试流程与运行环境</span></div>' +
                  '<div id="perf-procedure"></div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>性能诊断</span></div>' +
                  '<div id="perf-diagnostics"></div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>实验报告导出</span></div>' +
                  '<p class="field-hint" id="perf-export-reason">运行至少 1 秒采样后可导出 CSV / 摘要 TXT / JSON。</p>' +
                  '<div id="perf-export-history"></div>' +
                "</div>" +

              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

      // ---- DOM 引用 ----
      var phaseBadge = root.querySelector("#perf-phase-badge");
      var warmupInput = root.querySelector("#perf-warmup");
      var durationInput = root.querySelector("#perf-duration");
      var startBtn = root.querySelector("#perf-start");
      var stopBtn = root.querySelector("#perf-stop");
      var timerText = root.querySelector("#perf-timer-text");
      var traceMeta = root.querySelector("#perf-trace-meta");
      var traceHost = root.querySelector("#perf-trace-host");
      var transportEl = root.querySelector("#perf-transport");
      var inferenceEl = root.querySelector("#perf-inference");
      var hardwareEl = root.querySelector("#perf-hardware");
      var progressText = root.querySelector("#perf-progress-text");
      var controlReason = root.querySelector("#perf-control-reason");
      var procedureEl = root.querySelector("#perf-procedure");
      var diagEl = root.querySelector("#perf-diagnostics");
      var exportReason = root.querySelector("#perf-export-reason");
      var exportHistEl = root.querySelector("#perf-export-history");
      var exportButtons = {
        csv: root.querySelector("#perf-export-csv"),
        txt: root.querySelector("#perf-export-txt"),
        json: root.querySelector("#perf-export-json"),
      };

      function renderTraceSvg() {
        traceMeta.textContent = traceSeries.length + " 实测采样点";
        if (!traceSeries.length) {
          traceHost.innerHTML =
            '<div class="tr-chart-empty" style="min-height:142px">' +
              "<strong>暂无时间序列采样数据</strong>" +
              "<span>连接旧手机并点击“开始采样”后，预热结束即每秒按真实测量值绘制手机采集 / 主机接收 / 视口显示三条曲线。本轨道绝不填充随机或示例波形。</span>" +
            "</div>";
          return;
        }
        var W = 640, H = 156, padL = 38, padR = 14, padT = 12, padB = 22;
        var maxV = 30;
        traceSeries.forEach(function (pt) {
          [pt.phone, pt.recv, pt.disp].forEach(function (v) {
            if (v !== null && v !== undefined && v > maxV) maxV = Math.ceil(v / 5) * 5;
          });
        });
        var minT = traceSeries[0].t;
        var maxT = Math.max(minT + 1, traceSeries[traceSeries.length - 1].t);
        var xOf = function (t) { return padL + ((t - minT) / (maxT - minT)) * (W - padL - padR); };
        var yOf = function (v) { return padT + (1 - v / Math.max(1, maxV)) * (H - padT - padB); };

        var lineOf = function (key, color) {
          var valid = traceSeries.filter(function (p) { return p[key] !== null && p[key] !== undefined; });
          if (!valid.length) return "";
          var d = valid.map(function (p, i) { return (i === 0 ? "M" : "L") + xOf(p.t).toFixed(1) + " " + yOf(p[key]).toFixed(1); }).join(" ");
          return (valid.length > 1 ? '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6"/>' : "") +
            valid.map(function (p) { return '<circle cx="' + xOf(p.t).toFixed(1) + '" cy="' + yOf(p[key]).toFixed(1) + '" r="2.2" fill="' + color + '"/>'; }).join("");
        };

        var grid = [0, 0.5, 1].map(function (k) {
          var y = padT + k * (H - padT - padB);
          var lbl = Math.round(maxV * (1 - k));
          return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--border-subtle)" stroke-width="1"/>' +
            '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="var(--text-tertiary)" font-size="9.5" font-family="var(--font-mono)">' + lbl + "</text>";
        }).join("");

        traceHost.innerHTML =
          '<svg class="pf-chart-svg" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none">' +
            grid +
            lineOf("phone", "var(--text-primary)") +
            lineOf("recv", "var(--status-green-dot)") +
            lineOf("disp", "var(--accent)") +
            '<text x="' + padL + '" y="' + (H - 5) + '" fill="var(--text-tertiary)" font-size="9.5" font-family="var(--font-mono)">' + mmss(minT) + "</text>" +
            '<text x="' + (W - padR) + '" y="' + (H - 5) + '" text-anchor="end" fill="var(--text-tertiary)" font-size="9.5" font-family="var(--font-mono)">' + mmss(maxT) + "</text>" +
          "</svg>";
      }

      function appendRealTracePoint(s) {
        if (!s) return;
        // 优先同步后端保存的真实时间序列（切页/刷新均完整保留）
        if (Array.isArray(s.series)) {
          traceSeries = s.series.slice(-300).map(function (pt, idx) {
            var pc = (pt && pt.pc_transport) || {};
            return {
              t: typeof pt.elapsed_seconds === "number" ? pt.elapsed_seconds : idx,
              phone: pc.phone_capture_fps !== undefined ? pc.phone_capture_fps : null,
              recv: pc.pc_receive_fps !== undefined ? pc.pc_receive_fps : null,
              disp: pc.pc_display_fps !== undefined ? pc.pc_display_fps : null,
            };
          });
          var tCount = (s.metrics && s.metrics.capture_and_transport && s.metrics.capture_and_transport.sample_count) || 0;
          lastSampleCount = tCount;
          return;
        }
        if (!s.metrics || !s.metrics.capture_and_transport) return;
        var t = s.metrics.capture_and_transport;
        if (!t.sample_count || t.sample_count === lastSampleCount) return;
        if (t.sample_count < lastSampleCount) traceSeries = [];
        lastSampleCount = t.sample_count;
        if (t.phone_capture_fps === null && t.pc_receive_fps === null && t.pc_display_fps === null) return;
        traceSeries.push({
          t: Number(s.elapsed) || traceSeries.length,
          phone: t.phone_capture_fps,
          recv: t.pc_receive_fps,
          disp: t.pc_display_fps,
        });
        if (traceSeries.length > 300) traceSeries.shift();
      }

      function renderMetrics() {
        var m = (status && status.metrics) || {};
        var t = m.capture_and_transport || {};
        var inf = m.inference || {};
        var hw = m.hardware || {};
        var p = m.procedure || {};
        var env = m.environment || {};

        transportEl.innerHTML =
          metricRow("手机采集帧率", "口径：手机 /ping 自报（手机侧）", t.phone_capture_fps, " fps") +
          metricRow("主机接收帧率", "口径：电脑每秒成功解析帧数", t.pc_receive_fps, " fps") +
          metricRow("视口显示帧率", "口径：浏览器实际绘制回调帧率", t.pc_display_fps, " fps") +
          metricRow("丢弃旧帧", "手机帧号增量 − 主机解析增量", t.dropped_frames, " 帧") +
          metricRow("有效采样次数", "采样窗口内成功采集计数", t.sample_count || null, " 次");

        inferenceEl.innerHTML =
          metricRow("端侧推理帧率", "手机侧实测（尚未上报主机）", inf.phone_inference_fps, " fps") +
          metricRow("完成推理帧 / 跳过帧", "手机侧统计（未接入）", inf.completed, "") +
          stageRow("单帧预处理", "均值 / P50 / P95（未接入）", inf.preprocess) +
          stageRow("单帧模型执行", "TFLite CPU 执行耗时（未接入）", inf.model) +
          stageRow("单帧后处理", "结果解码与排序（未接入）", inf.postprocess);

        hardwareEl.innerHTML =
          metricRow("发送命令总数", "测试窗内下发命令计数（未接入）", hw.commands_sent, "") +
          metricRow("确认已执行数", "控制器回执 executed 计数（未接入）", hw.commands_executed, "") +
          stageRow("命令确认耗时", "下发至收到回执耗时（未接入）", hw.command_ack);

        procedureEl.innerHTML =
          '<div class="dev-param-list">' +
            '<div class="dev-param-row"><span class="dev-param-row__k">预热时长</span><span class="dev-param-row__v">' + PVL.metricValue(p.warmup_seconds, " s", UNAVAILABLE) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">实际采样时长</span><span class="dev-param-row__v">' + PVL.metricValue(p.duration_seconds, " s", UNAVAILABLE) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">客户端版本</span><span class="dev-param-row__v">' + esc(env.client_version || "未记录") + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">设备型号</span><span class="dev-param-row__v">' + esc(env.device_model || "未记录") + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">操作系统</span><span class="dev-param-row__v">' + esc(env.os_version || "未记录") + "</span></div>" +
          "</div>" +
          '<p class="field-hint" style="margin-top:6px">' + esc(p.notes || "预热期数据不计入统计；未采集项导出报告时保持空值。") + "</p>";

        // 客观性能诊断（仅依据真实连接与采样状态判断）
        var diags = [];
        var connected = Boolean(deviceStatus && deviceStatus.connected);
        if (!connected) {
          diags.push({ level: "warn", text: "手机当前离线：无法启动真实帧流性能采样。请先在设备管理或视觉实验室建立推流连接。" });
        } else if (deviceStatus.frame_stale) {
          diags.push({ level: "warn", text: "手机推流帧已陈旧：请确认手机 App 在前台运行，否则采样将记录空帧。" });
        } else {
          diags.push({ level: "ok", text: "手机推流链路在线（" + (deviceStatus.host || "") + ":" + (deviceStatus.port || "") + "），可执行定时长传输采样。" });
        }
        if (t.phone_capture_fps && t.pc_receive_fps && t.pc_receive_fps < t.phone_capture_fps * 0.7) {
          diags.push({ level: "warn", text: "主机接收帧率显著低于手机采集帧率，可能存在局域网 Wi-Fi 带宽拥塞或丢帧。" });
        }
        if (status && status.has_record && !status.running && (t.phone_capture_fps === null || t.phone_capture_fps === undefined)) {
          diags.push({ level: "warn", text: "最近一次采样窗口内未收到有效帧，报告传输字段为空。" });
        }
        diags.push({ level: "info", text: "手机推理耗时、硬件执行耗时与功耗尚未接入主机端，当前保持诚实“未采集 / 不支持”状态。" });

        diagEl.innerHTML = '<div class="tr-check-list">' + diags.map(function (d) {
          var dot = d.level === "ok" ? "status-dot--green" : (d.level === "warn" ? "status-dot--amber" : "");
          return '<div class="tr-check-row"><span class="status-dot ' + dot + '" style="margin-top:5px"></span><span>' + esc(d.text) + "</span></div>";
        }).join("") + "</div>";

        renderTraceSvg();
      }

      function renderControls() {
        var running = Boolean(status && status.running);
        var hasRecord = Boolean(status && status.has_record);
        var phase = (status && status.phase) || "idle";

        var phaseMap = {
          idle: ["badge-neutral", "空闲"],
          warmup: ["badge-info", "预热中"],
          sampling: ["badge-success", "采样中"],
          finished: ["badge-success", "已完成"],
        };
        var found = phaseMap[phase] || ["badge-neutral", phase];
        phaseBadge.innerHTML = '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";

        warmupInput.disabled = running;
        durationInput.disabled = running;
        startBtn.disabled = running;
        startBtn.innerHTML = running ? "采样中…" : (ico("play", 12) + " 开始采样");
        stopBtn.disabled = !running;

        Object.keys(exportButtons).forEach(function (k) { exportButtons[k].disabled = !hasRecord; });

        var totalPlan = (status && status.total) || Number(durationInput.value) || 60;
        if (running) {
          if (phase === "warmup") {
            var warm = Number(status.warmup_seconds) || 0;
            var warmed = Math.max(0, Math.min(warm, warm - (Number(status.elapsed) || 0)));
            timerText.textContent = "预热 " + mmss(warmed) + " / " + mmss(warm);
            progressText.textContent = "预热中（不计入最终统计），预热完成后自动进入正式采样窗口。";
          } else {
            timerText.textContent = mmss(status.elapsed) + " / " + mmss(totalPlan);
            progressText.textContent = "正式采样中，每秒汇总真实传输帧率与丢帧。";
          }
          controlReason.textContent = "采样进行中，预热与时长已锁定以防口径漂移，可随时提前停止。";
        } else if (hasRecord) {
          timerText.textContent = mmss(status.elapsed) + " / " + mmss(totalPlan);
          progressText.textContent = "最近一次采样已结束（实际采样 " + mmss(status.elapsed) + "），可在顶栏导出报告。";
          controlReason.textContent = "可导出 CSV / 摘要 TXT / JSON，或发起新一轮采样。";
        } else {
          timerText.textContent = "00:00 / " + mmss(totalPlan);
          progressText.textContent = "尚未开始采样。按“预热 → 固定时长”采样真实传输帧率。";
          controlReason.textContent = (deviceStatus && deviceStatus.connected)
            ? "手机推流已在线，点击顶栏“开始采样”启动性能测试。"
            : "开始采样需先连接旧手机推流，离线时不会采集任何虚假数值。";
        }

        exportReason.textContent = !hasRecord
          ? "尚无采样记录：完成至少 1 秒有效采样后解锁导出。"
          : (running ? "测试进行中，结束后导出完整报告。" : "已生成采样记录，报告将保存在本机 exports 目录。");
      }

      function renderExportHistory() {
        if (!exportHistory.length) {
          exportHistEl.innerHTML = "";
          return;
        }
        exportHistEl.innerHTML = '<div class="stack stack--sm" style="margin-top:6px">' + exportHistory.map(function (item, idx) {
          return '<div class="tr-check-row is-ok" style="justify-content:space-between;align-items:center">' +
            '<div style="min-width:0"><strong class="mono">' + esc(item.kind.toUpperCase()) + "</strong>" +
            '<span class="mono" style="word-break:break-all;font-size:11px">' + esc(item.path) + "</span></div>" +
            '<button class="btn btn-ghost btn-xs" type="button" data-copy-exp="' + idx + '">' + ico("copy", 12) + "</button>" +
          "</div>";
        }).join("") + "</div>";
      }

      exportHistEl.addEventListener("click", function (ev) {
        var btn = ev.target.closest("[data-copy-exp]");
        if (!btn) return;
        var item = exportHistory[parseInt(btn.getAttribute("data-copy-exp"), 10)];
        if (item) copySafe(item.path, "导出文件路径已复制");
      });

      async function refreshStatus() {
        if (disposed || pollInFlight) return;
        pollInFlight = true;
        try {
          var res = await Promise.allSettled([
            PVL.api("/api/perf/status"),
            PVL.api("/api/device/status"),
          ]);
          if (disposed) return;
          if (res[0].status === "fulfilled") {
            status = res[0].value;
            appendRealTracePoint(status);
          }
          if (res[1].status === "fulfilled") deviceStatus = res[1].value;
        } finally {
          pollInFlight = false;
        }
        if (disposed) return;
        renderControls();
        renderMetrics();
      }

      async function runExport(kind) {
        var btn = exportButtons[kind];
        var idleHtml = { csv: ico("download", 12) + " CSV", txt: "摘要 TXT", json: "JSON" }[kind];
        btn.disabled = true;
        btn.textContent = "导出中…";
        try {
          var data = await PVL.api("/api/perf/export?kind=" + encodeURIComponent(kind));
          var p = (data && data.path) || "";
          if (p) {
            exportHistory.unshift({ kind: kind, path: p });
            exportHistory = exportHistory.slice(0, 6);
            renderExportHistory();
            PVL.toast("已导出：" + p, "success");
          } else {
            PVL.toast("导出完成，但未返回路径", "warning");
          }
        } catch (error) {
          PVL.toast("导出失败：" + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            btn.innerHTML = idleHtml;
            renderControls();
          }
        }
      }

      // ---- 事件绑定 ----
      startBtn.addEventListener("click", async function () {
        var warmup = parseFloat(warmupInput.value);
        var duration = parseFloat(durationInput.value);
        if (!(warmup >= 0 && warmup <= 60)) { PVL.toast("预热秒数需在 0–60 之间", "warning"); return; }
        if (!(duration >= 1 && duration <= 3600)) { PVL.toast("时长秒数需在 1–3600 之间", "warning"); return; }
        startBtn.disabled = true;
        startBtn.textContent = "启动中…";
        try {
          status = await PVL.api("/api/perf/start", { method: "POST", body: { warmup: warmup, duration: duration } });
          traceSeries = [];
          lastSampleCount = -1;
          PVL.toast("性能采样已启动（预热阶段）", "success");
          await refreshStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          controlReason.textContent = "无法启动采样：" + info.message;
          PVL.toast("无法启动采样：" + info.message, "danger");
          await refreshStatus();
        } finally {
          if (!disposed) renderControls();
        }
      });

      stopBtn.addEventListener("click", async function () {
        stopBtn.disabled = true;
        stopBtn.textContent = "停止中…";
        try {
          status = await PVL.api("/api/perf/stop", { method: "POST" });
          PVL.toast("已停止采样，可导出报告", "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast("停止失败：" + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            stopBtn.innerHTML = ico("stopSquare", 12) + " 停止";
            renderControls();
          }
        }
      });

      Object.keys(exportButtons).forEach(function (k) {
        exportButtons[k].addEventListener("click", function () { runExport(k); });
      });

      renderControls();
      renderMetrics();
      await refreshStatus();

      timer = setInterval(refreshStatus, POLL_MS);

      return function cleanup() {
        disposed = true;
        if (timer) { clearInterval(timer); timer = null; }
      };
    },
  };
})();

/**
 * Continuum — 性能分析工作台（全双语三域隔离视图）
 *
 * 诚实边界：
 *   - null ≠ 0，未采集一律显示“— 未采集 / Not collected”；
 *   - 功耗固定显示“不支持 / Unsupported”；
 *   - 严禁使用随机数据、示例数据或估算值填充曲线与指标。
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
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("performance") : "";
  }

  function copySafe(text, msg) {
    if (window.PVL && PVL.copyText) {
      PVL.copyText(text, msg);
      return;
    }
    PVL.toast(bi("当前环境不支持自动复制", "Automatic clipboard copy is unavailable"), "warning");
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.performance = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var POLL_MS = 1000;
      var UNAVAILABLE = bi("未采集", "Not collected");

      var disposed = false;
      var status = null;
      var deviceStatus = null;
      var timer = null;
      var pollInFlight = false;
      var exportHistory = [];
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

          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">' + esc(bi("性能分析采样台", "Performance Profiler")) + "</span>" +
              '<span id="perf-phase-badge"><span class="badge badge-neutral">' + esc(bi("空闲", "Idle")) + "</span></span>" +
              '<label class="pf-control-input">' + esc(bi("预热(s)", "Warmup(s)")) + '<input class="field-input mono" id="perf-warmup" type="number" min="0" max="60" step="1" value="3"></label>' +
              '<label class="pf-control-input">' + esc(bi("时长(s)", "Duration(s)")) + '<input class="field-input mono" id="perf-duration" type="number" min="1" max="3600" step="1" value="60"></label>' +
              '<button class="btn btn-primary btn-xs" type="button" id="perf-start">' + ico("play", 12) + " " + esc(bi("开始采样", "Start Sampling")) + "</button>" +
              '<button class="btn btn-danger btn-xs" type="button" id="perf-stop" disabled>' + ico("stopSquare", 12) + " " + esc(bi("停止", "Stop")) + "</button>" +
              '<span class="studio-toolbar__meta" id="perf-timer-text">00:00 / 01:00</span>' +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-csv" disabled>' + ico("download", 12) + " CSV</button>" +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-txt" disabled>' + esc(bi("摘要 TXT", "Summary TXT")) + "</button>" +
              '<button class="btn btn-secondary btn-xs" type="button" id="perf-export-json" disabled>JSON</button>' +
            "</div>" +
          "</div>" +

          '<div class="studio-split">' +

            '<section class="studio-pane studio-pane--center" aria-label="' + esc(bi("时间序列曲线与分域指标", "Time-series curves and domain metrics")) + '">' +
              '<div class="studio-pane__body" style="padding:16px 18px;gap:14px">' +

                '<div class="pf-track-card">' +
                  '<div class="pf-track-head">' +
                    '<div class="pf-track-title">' +
                      ico("activity", 14) +
                      "<span>" + esc(bi("传输帧率时间序列轨道（fps · 仅实测）", "Transport FPS Time-Series Track (fps · Measured Only)")) + "</span>" +
                    "</div>" +
                    '<div class="tr-chart-panel__legend">' +
                      '<span><i class="tr-legend-dot" style="background:var(--text-primary)"></i>' + esc(bi("手机采集", "Phone Capture")) + "</span>" +
                      '<span><i class="tr-legend-dot" style="background:var(--status-green-dot)"></i>' + esc(bi("主机接收", "Host Receive")) + "</span>" +
                      '<span><i class="tr-legend-dot" style="background:var(--accent)"></i>' + esc(bi("视口显示", "Viewport Display")) + "</span>" +
                      '<span class="mono" id="perf-trace-meta">' + esc(bi("0 采样点", "0 samples")) + "</span>" +
                    "</div>" +
                  "</div>" +
                  '<div class="pf-track-body" id="perf-trace-host"></div>' +
                "</div>" +

                '<div class="pf-domain-grid">' +

                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">' + esc(bi("电脑端采集与传输性能", "Host Capture & Transport")) + "</span>" +
                      '<span class="badge badge-success">' + esc(bi("电脑实测", "Measured on Host")) + "</span>" +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-transport"></div>' +
                  "</div>" +

                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">' + esc(bi("手机端离线推理性能", "On-Device Mobile Inference")) + "</span>" +
                      '<span class="badge badge-warning">' + esc(bi("未接入上报", "Not Connected")) + "</span>" +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-inference"></div>' +
                  "</div>" +

                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">' + esc(bi("硬件执行与联动性能", "Hardware Execution & Control")) + "</span>" +
                      '<span class="badge badge-warning">' + esc(bi("未接入记录", "Not Connected")) + "</span>" +
                    "</div>" +
                    '<div class="pf-domain-box__body" id="perf-hardware"></div>' +
                  "</div>" +

                  '<div class="pf-domain-box">' +
                    '<div class="pf-domain-box__head">' +
                      '<span class="pf-domain-box__title">' + esc(bi("端侧功耗监测", "Edge Power Consumption")) + "</span>" +
                      '<span class="badge badge-neutral">' + esc(bi("不支持", "Unsupported")) + "</span>" +
                    "</div>" +
                    '<div class="pf-domain-box__body" style="padding-top:12px;gap:8px">' +
                      '<div class="pf-power-banner">' +
                        '<div><strong style="font-size:13px;color:var(--text-primary)">' + esc(bi("功耗数据：不支持", "Power Telemetry: Unsupported")) + "</strong>" +
                        '<p class="field-hint" style="margin-top:3px">' + esc(bi("主机不测量旧手机实时电流/电压，且严禁将电池电量百分比变化冒充功耗。", "The host has no current/voltage meter access and strictly refuses to fake wattage from battery percentage deltas.")) + "</p></div>" +
                        '<span class="pf-power-banner__val">' + esc(bi("不支持", "Unsupported")) + "</span>" +
                      "</div>" +
                      '<p class="field-hint">' + esc(bi("仅当外接功率计或设备开放真实电流/电压传感器数据时才允许接入，并须注明实测口径。", "Power metrics may only be added when backed by a real hardware meter or current/voltage sensor with explicit scope.")) + "</p>" +
                    "</div>" +
                  "</div>" +

                "</div>" +

              "</div>" +
            "</section>" +

            '<aside class="studio-pane studio-pane--right" aria-label="' + esc(bi("采样流程与性能诊断", "Sampling procedure and diagnostics")) + '">' +
              '<div class="studio-pane__head">' +
                "<span>" + esc(bi("采样流程、环境与诊断", "Procedure, Runtime & Diagnostics")) + "</span>" +
                '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">pvl_perf</span>' +
              "</div>" +
              '<div class="studio-pane__body">' +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("采样状态与控制说明", "Sampling Status & Notes")) + "</span></div>" +
                  '<p class="field-hint" id="perf-progress-text">' + esc(bi("尚未开始采样。预热阶段不计入统计。", "Sampling idle. Warmup seconds are excluded from summary statistics.")) + "</p>" +
                  '<div class="dev-note-line" id="perf-control-reason">' + esc(bi("开始采样前需先连接手机推流。", "Connect a streaming phone before starting sampling.")) + "</div>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("测试流程与运行环境", "Procedure & Environment")) + "</span></div>" +
                  '<div id="perf-procedure"></div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("性能诊断", "Diagnostics")) + "</span></div>" +
                  '<div id="perf-diagnostics"></div>' +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("实验报告导出", "Report Exports")) + "</span></div>" +
                  '<p class="field-hint" id="perf-export-reason">' + esc(bi("运行至少 1 秒采样后可导出 CSV / 摘要 TXT / JSON。", "Record at least 1 second of samples to unlock CSV / TXT / JSON exports.")) + "</p>" +
                  '<div id="perf-export-history"></div>' +
                "</div>" +

              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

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
        traceMeta.textContent = bi(traceSeries.length + " 实测采样点", traceSeries.length + " measured point(s)");
        if (!traceSeries.length) {
          traceHost.innerHTML =
            '<div class="tr-chart-empty" style="min-height:142px">' +
              "<strong>" + esc(bi("暂无时间序列采样数据", "No Time-Series Samples Yet")) + "</strong>" +
              "<span>" + esc(bi(
                "连接旧手机并点击“开始采样”后，预热结束即每秒按真实测量值绘制手机采集 / 主机接收 / 视口显示三条曲线。本轨道绝不填充随机或示例波形。",
                "Connect your phone and click Start Sampling. Once warmup finishes, real measured Phone Capture, Host Receive, and Viewport Display FPS plot every second—never filled with synthetic waves."
              )) + "</span>" +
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
        var notRec = bi("未记录", "Not recorded");

        transportEl.innerHTML =
          metricRow(bi("手机采集帧率", "Phone Capture FPS"), bi("口径：手机 /ping 自报（手机侧）", "Scope: reported by phone /ping"), t.phone_capture_fps, " fps") +
          metricRow(bi("主机接收帧率", "Host Receive FPS"), bi("口径：电脑每秒成功解析帧数", "Scope: frames decoded/sec on host"), t.pc_receive_fps, " fps") +
          metricRow(bi("视口显示帧率", "Viewport Display FPS"), bi("口径：浏览器实际绘制回调帧率", "Scope: frames painted/sec in browser"), t.pc_display_fps, " fps") +
          metricRow(bi("丢弃旧帧", "Dropped Stale Frames"), bi("手机帧号增量 − 主机解析增量", "Phone frame delta − host parsed delta"), t.dropped_frames, bi(" 帧", " frames")) +
          metricRow(bi("有效采样次数", "Valid Samples"), bi("采样窗口内成功采集计数", "Successful ticks within window"), t.sample_count || null, bi(" 次", ""));

        inferenceEl.innerHTML =
          metricRow(bi("端侧推理帧率", "Mobile Inference FPS"), bi("手机侧实测（尚未上报主机）", "Measured on phone (not yet wired to host)"), inf.phone_inference_fps, " fps") +
          metricRow(bi("完成推理帧 / 跳过帧", "Completed / Skipped Frames"), bi("手机侧统计（未接入）", "Mobile counters (not connected)"), inf.completed, "") +
          stageRow(bi("单帧预处理", "Preprocess Latency"), bi("均值 / P50 / P95（未接入）", "Mean / P50 / P95 (not connected)"), inf.preprocess) +
          stageRow(bi("单帧模型执行", "Model Execution Latency"), bi("TFLite CPU 执行耗时（未接入）", "TFLite CPU timing (not connected)"), inf.model) +
          stageRow(bi("单帧后处理", "Postprocess Latency"), bi("结果解码与排序（未接入）", "Decoding & sorting (not connected)"), inf.postprocess);

        hardwareEl.innerHTML =
          metricRow(bi("发送命令总数", "Commands Sent"), bi("测试窗内下发命令计数（未接入）", "Commands sent in window (not connected)"), hw.commands_sent, "") +
          metricRow(bi("确认已执行数", "Commands Executed"), bi("控制器回执 executed 计数（未接入）", "Confirmed executed receipts (not connected)"), hw.commands_executed, "") +
          stageRow(bi("命令确认耗时", "Command Ack Latency"), bi("下发至收到回执耗时（未接入）", "Send-to-receipt RTT (not connected)"), hw.command_ack);

        procedureEl.innerHTML =
          '<div class="dev-param-list">' +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("预热时长", "Warmup Window")) + '</span><span class="dev-param-row__v">' + PVL.metricValue(p.warmup_seconds, " s", UNAVAILABLE) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("实际采样时长", "Measured Duration")) + '</span><span class="dev-param-row__v">' + PVL.metricValue(p.duration_seconds, " s", UNAVAILABLE) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("客户端版本", "Client Version")) + '</span><span class="dev-param-row__v">' + esc(env.client_version || notRec) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("设备型号", "Device Model")) + '</span><span class="dev-param-row__v">' + esc(env.device_model || notRec) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("操作系统", "OS Version")) + '</span><span class="dev-param-row__v">' + esc(env.os_version || notRec) + "</span></div>" +
          "</div>" +
          '<p class="field-hint" style="margin-top:6px">' + esc(p.notes || bi("预热期数据不计入统计；未采集项导出报告时保持空值。", "Warmup frames are excluded; uncollected metrics remain null in exported reports.")) + "</p>";

        var diags = [];
        var connected = Boolean(deviceStatus && deviceStatus.connected);
        if (!connected) {
          diags.push({ level: "warn", text: bi("手机当前离线：无法启动真实帧流性能采样。请先在设备管理或视觉实验室建立推流连接。", "Phone is offline: live transport sampling requires an active stream. Connect a phone in Devices or Vision Lab first.") });
        } else if (deviceStatus.frame_stale) {
          diags.push({ level: "warn", text: bi("手机推流帧已陈旧：请确认手机 App 在前台运行，否则采样将记录空帧。", "Phone frames are stale: keep the Android app in the foreground so sampling records active frames.") });
        } else {
          diags.push({ level: "ok", text: bi("手机推流链路在线（" + (deviceStatus.host || "") + ":" + (deviceStatus.port || "") + "），可执行定时长传输采样。", "Phone stream online (" + (deviceStatus.host || "") + ":" + (deviceStatus.port || "") + ") — ready for timed transport sampling.") });
        }
        if (t.phone_capture_fps && t.pc_receive_fps && t.pc_receive_fps < t.phone_capture_fps * 0.7) {
          diags.push({ level: "warn", text: bi("主机接收帧率显著低于手机采集帧率，可能存在局域网 Wi-Fi 带宽拥塞或丢帧。", "Host Receive FPS is well below Phone Capture FPS — likely Wi-Fi congestion or decode drops.") });
        }
        if (status && status.has_record && !status.running && (t.phone_capture_fps === null || t.phone_capture_fps === undefined)) {
          diags.push({ level: "warn", text: bi("最近一次采样窗口内未收到有效帧，报告传输字段为空。", "No valid frames arrived during the last sampling window; transport fields remain empty.") });
        }
        diags.push({ level: "info", text: bi("手机推理耗时、硬件执行耗时与功耗尚未接入主机端，当前保持诚实“未采集 / 不支持”状态。", "Mobile inference latency, hardware execution timing, and power are not wired to the host and remain explicitly marked Not collected / Unsupported.") });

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
          idle: ["badge-neutral", bi("空闲", "Idle")],
          warmup: ["badge-info", bi("预热中", "Warmup")],
          sampling: ["badge-success", bi("采样中", "Sampling")],
          finished: ["badge-success", bi("已完成", "Finished")],
        };
        var found = phaseMap[phase] || ["badge-neutral", phase];
        phaseBadge.innerHTML = '<span class="badge ' + found[0] + '">' + esc(found[1]) + "</span>";

        warmupInput.disabled = running;
        durationInput.disabled = running;
        startBtn.disabled = running;
        startBtn.innerHTML = running ? esc(bi("采样中…", "Sampling…")) : (ico("play", 12) + " " + esc(bi("开始采样", "Start Sampling")));
        stopBtn.disabled = !running;

        Object.keys(exportButtons).forEach(function (k) { exportButtons[k].disabled = !hasRecord; });

        var totalPlan = (status && status.total) || Number(durationInput.value) || 60;
        if (running) {
          if (phase === "warmup") {
            var warm = Number(status.warmup_seconds) || 0;
            var warmed = Math.max(0, Math.min(warm, warm - (Number(status.elapsed) || 0)));
            timerText.textContent = bi("预热 ", "Warmup ") + mmss(warmed) + " / " + mmss(warm);
            progressText.textContent = bi("预热中（不计入最终统计），预热完成后自动进入正式采样窗口。", "Warming up (excluded from final stats); formal sampling starts automatically once warmup ends.");
          } else {
            timerText.textContent = mmss(status.elapsed) + " / " + mmss(totalPlan);
            progressText.textContent = bi("正式采样中，每秒汇总真实传输帧率与丢帧。", "Actively sampling measured transport FPS and dropped frames every second.");
          }
          controlReason.textContent = bi("采样进行中，预热与时长已锁定以防口径漂移，可随时提前停止。", "Warmup and duration are locked while sampling to keep measurement scope consistent; stop early at any time.");
        } else if (hasRecord) {
          timerText.textContent = mmss(status.elapsed) + " / " + mmss(totalPlan);
          progressText.textContent = bi("最近一次采样已结束（实际采样 " + mmss(status.elapsed) + "），可在顶栏导出报告。", "Last run completed (" + mmss(status.elapsed) + " sampled). Export reports from the toolbar above.");
          controlReason.textContent = bi("可导出 CSV / 摘要 TXT / JSON，或发起新一轮采样。", "Export CSV / Summary TXT / JSON or start a fresh sampling run.");
        } else {
          timerText.textContent = "00:00 / " + mmss(totalPlan);
          progressText.textContent = bi("尚未开始采样。按“预热 → 固定时长”采样真实传输帧率。", "Idle. Runs Warmup → Timed Sampling to record measured transport FPS.");
          controlReason.textContent = (deviceStatus && deviceStatus.connected)
            ? bi("手机推流已在线，点击顶栏“开始采样”启动性能测试。", "Phone stream online — click Start Sampling above to begin profiling.")
            : bi("开始采样需先连接旧手机推流，离线时不会采集任何虚假数值。", "Connect a streaming phone first; no synthetic numbers are collected offline.");
        }

        exportReason.textContent = !hasRecord
          ? bi("尚无采样记录：完成至少 1 秒有效采样后解锁导出。", "No record yet: complete at least 1 second of sampling to unlock exports.")
          : (running ? bi("测试进行中，结束后导出完整报告。", "Sampling in progress; export full report once finished.") : bi("已生成采样记录，报告将保存在本机 exports 目录。", "Sampling record ready; exports save to your local exports directory."));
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
        if (item) copySafe(item.path, bi("导出文件路径已复制", "Export file path copied"));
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
        var idleHtml = { csv: ico("download", 12) + " CSV", txt: esc(bi("摘要 TXT", "Summary TXT")), json: "JSON" }[kind];
        btn.disabled = true;
        btn.textContent = bi("导出中…", "Exporting…");
        try {
          var data = await PVL.api("/api/perf/export?kind=" + encodeURIComponent(kind));
          var p = (data && data.path) || "";
          if (p) {
            exportHistory.unshift({ kind: kind, path: p });
            exportHistory = exportHistory.slice(0, 6);
            renderExportHistory();
            PVL.toast(bi("已导出：", "Exported: ") + p, "success");
          } else {
            PVL.toast(bi("导出完成，但未返回路径", "Export finished without returning path"), "warning");
          }
        } catch (error) {
          PVL.toast(bi("导出失败：", "Export failed: ") + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            btn.innerHTML = idleHtml;
            renderControls();
          }
        }
      }

      startBtn.addEventListener("click", async function () {
        var warmup = parseFloat(warmupInput.value);
        var duration = parseFloat(durationInput.value);
        if (!(warmup >= 0 && warmup <= 60)) { PVL.toast(bi("预热秒数需在 0–60 之间", "Warmup must be between 0 and 60 seconds"), "warning"); return; }
        if (!(duration >= 1 && duration <= 3600)) { PVL.toast(bi("时长秒数需在 1–3600 之间", "Duration must be between 1 and 3600 seconds"), "warning"); return; }
        startBtn.disabled = true;
        startBtn.textContent = bi("启动中…", "Starting…");
        try {
          status = await PVL.api("/api/perf/start", { method: "POST", body: { warmup: warmup, duration: duration } });
          traceSeries = [];
          lastSampleCount = -1;
          PVL.toast(bi("性能采样已启动（预热阶段）", "Performance sampling started (warmup)"), "success");
          await refreshStatus();
        } catch (error) {
          var info = PVL.describeError(error);
          controlReason.textContent = bi("无法启动采样：", "Unable to start sampling: ") + info.message;
          PVL.toast(bi("无法启动采样：", "Unable to start sampling: ") + info.message, "danger");
          await refreshStatus();
        } finally {
          if (!disposed) renderControls();
        }
      });

      stopBtn.addEventListener("click", async function () {
        stopBtn.disabled = true;
        stopBtn.textContent = bi("停止中…", "Stopping…");
        try {
          status = await PVL.api("/api/perf/stop", { method: "POST" });
          PVL.toast(bi("已停止采样，可导出报告", "Sampling stopped — ready to export"), "info");
          await refreshStatus();
        } catch (error) {
          PVL.toast(bi("停止失败：", "Stop failed: ") + PVL.describeError(error).message, "danger");
        } finally {
          if (!disposed) {
            stopBtn.innerHTML = ico("stopSquare", 12) + " " + esc(bi("停止", "Stop"));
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

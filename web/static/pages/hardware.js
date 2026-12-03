/**
 * RePhone AI — 硬件联动工作台（Phase 4：软硬件四节点协同 + 命令四态回执）
 *
 * 布局结构：
 *   - 上下文工作流衔接条（+ 第 7 课原理参考）
 *   - 顶部工具栏：连接状态徽章、真机未全面验证说明、快速切回真机/断开
 *   - 软件模拟设备显式隔离警示条（模拟态常驻）
 *   - 左/主区：
 *       1. RePhone AI 四节点协同拓扑蓝图（Android 手机 ⇢ 本地主机 ── ESP32/模拟 ── LED0 执行器）
 *       2. 手动命令执行台（LED 开 / LED 关 / 停止 / 查询状态 / 亮度 0-255）
 *       3. 命令四态图例 + 实时事件回执时序表
 *   - 右栏（308px）：控制器连接配置、执行器 LED 状态、自动联动边界说明（手机端执行，无假开关）
 *
 * 诚实边界：
 *   - 严格区分真实 ESP32 控制器与软件模拟设备；
 *   - 严格展示 sent / received / executed / failed 四态，绝不将发送或已接收等同于硬件已执行；
 *   - LED 固件只回 received 时明确标注“状态未知，请目视确认”。
 */
(function () {
  "use strict";

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function bp(kind, tone) {
    return (window.PVL && PVL.blueprint) ? PVL.blueprint(kind, tone) : "";
  }

  function wfBar() {
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("hardware") : "";
  }

  function logLine(level, src, msg) {
    if (window.PVL && PVL.log) PVL.log(level, src, msg);
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.hardware = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var POLL_MS = 2000;
      var MIN_SEND_MS = 400;
      var DEFAULT_PORT = 8081;

      var STATUS_BADGE = {
        sent: "badge-info",
        received: "badge-warning",
        executed: "badge-success",
        failed: "badge-danger",
      };
      var STATUS_LABELS = {
        sent: "sent · 已发送",
        received: "received · 已接收",
        executed: "executed · 已执行",
        failed: "failed · 失败",
        info: "系统信息",
        warning: "注意",
        error: "错误",
      };

      var disposed = false;
      var status = null;
      var deviceStatus = null;
      var events = [];
      var timer = null;
      var pollInFlight = false;
      var sending = {};

      function statusBadge(val) {
        var cls = STATUS_BADGE[val] || "badge-neutral";
        var label = STATUS_LABELS[val] || val || "未知";
        return '<span class="badge ' + cls + '">' + esc(label) + "</span>";
      }

      function formatRtt(val) {
        if (val === null || val === undefined) return '<span class="metric-unavailable">—</span>';
        return '<span class="mono">' + esc(String(val)) + " ms</span>";
      }

      root.innerHTML =
        '<div class="studio-ide" id="hw-ide">' +
          wfBar() +

          // ---- 顶部工具栏 ---- //
          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">软硬件协同与执行器联调</span>' +
              '<span id="hw-conn-badge"><span class="badge badge-neutral">未连接</span></span>' +
              '<span class="badge badge-neutral" title="协议与固件已实现，但完整真机物理点亮链路尚未全面验收">真机链路待全面验收</span>' +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-ghost btn-xs" type="button" id="hw-refresh-btn">' + ico("refresh", 12) + " 刷新</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/devices">' + ico("smartphone", 12) + " 设备管理</a>" +
            "</div>" +
          "</div>" +

          // ---- 软件模拟设备隔离警示条 ---- //
          '<div class="hw-sim-strip" id="hw-simulated-banner" hidden>' +
            '<div class="row" style="gap:8px">' +
              ico("alertTriangle", 14) +
              "<span><strong>当前为软件模拟设备（非真实硬件）</strong> — 仅用于演练命令四态与事件回执，不会驱动物理 LED，也不代表真机可用。</span>" +
            "</div>" +
            '<button class="btn btn-secondary btn-xs" type="button" id="hw-back-to-real">断开并切回真实设备</button>' +
          "</div>" +

          // ---- 主分栏：左协同拓扑/控制/事件时序 ｜ 右连接与状态检查器 ---- //
          '<div class="studio-split">' +

            // === 左主工作区 === //
            '<section class="studio-pane studio-pane--center" aria-label="硬件协同拓扑与命令时序">' +
              '<div class="studio-pane__body" style="padding:16px 18px;gap:14px">' +

                // 1. 四节点软硬件关系视图
                '<div class="stack stack--sm">' +
                  '<div class="row row--between">' +
                    '<span class="studio-section__head">软硬件协同拓扑（自动规则在手机端，本页执行主机手动调试）</span>' +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">HTTP /control :8081</span>' +
                  "</div>" +
                  '<div class="hw-topology" id="hw-topology"></div>' +
                "</div>" +

                // 2. 手动控制执行台
                '<div class="hw-command-deck">' +
                  '<div class="stack stack--sm">' +
                    '<span class="studio-section__head">手动命令发送（目标 led0）</span>' +
                    '<div class="actions">' +
                      '<button class="btn btn-primary btn-sm" type="button" id="hw-led-on" disabled>' + ico("zap", 13) + " LED 开</button>" +
                      '<button class="btn btn-secondary btn-sm" type="button" id="hw-led-off" disabled>LED 关</button>' +
                      '<button class="btn btn-secondary btn-sm" type="button" id="hw-stop" disabled>停止</button>' +
                      '<button class="btn btn-ghost btn-sm" type="button" id="hw-query-status" disabled>查询状态</button>' +
                    "</div>" +
                    '<span class="field-hint" id="hw-control-reason">控制器未连接：请在右侧连接真实 ESP32 或启用软件模拟。</span>' +
                  "</div>" +

                  '<div class="stack stack--sm">' +
                    '<div class="row row--between">' +
                      '<label class="field-label" for="hw-brightness">PWM 亮度（0–255）</label>' +
                      '<output class="mono" style="font-size:12px;font-weight:600" id="hw-brightness-value" for="hw-brightness">128</output>' +
                    "</div>" +
                    '<div class="row" style="gap:10px">' +
                      '<input class="slider" id="hw-brightness" type="range" min="0" max="255" step="1" value="128" disabled style="flex:1">' +
                      '<button class="btn btn-secondary btn-xs" type="button" id="hw-set-led" disabled>发送亮度</button>' +
                    "</div>" +
                    '<span class="field-hint" id="hw-brightness-reason">舵机与电机尚未验证，本页不暴露未实现动作。</span>' +
                  "</div>" +
                "</div>" +

                // 3. 四态语义图例
                '<div class="hw-legend-row" aria-label="命令四态回执说明">' +
                  '<span class="hw-legend-item">' + statusBadge("sent") + "<span>已发出待回应</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("received") + "<span>控制器已收包（不等同于物理发光）</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("executed") + "<span>设备已确认动作完成</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("failed") + "<span>超时或中断（不自动重放）</span></span>" +
                "</div>" +

                // 4. 命令回执事件时序表
                '<div class="stack stack--sm" style="flex:1">' +
                  '<div class="row row--between">' +
                    '<span class="studio-section__head">命令回执事件时序</span>' +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)" id="hw-events-count">0 条记录</span>' +
                  "</div>" +
                  '<div class="doc-surface">' +
                    '<table class="table">' +
                      "<thead><tr><th style=\"width:82px\">时间</th><th style=\"width:140px\">动作 / 来源</th><th style=\"width:146px\">回执状态</th><th style=\"width:88px\">往返耗时</th><th>说明</th></tr></thead>" +
                      '<tbody id="hw-events-body"><tr><td colspan="5" class="table-empty">尚无命令事件记录。</td></tr></tbody>' +
                    "</table>" +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</section>" +

            // === 右栏：连接配置、执行器状态、自动控制说明 === //
            '<aside class="studio-pane studio-pane--right" aria-label="控制器连接与执行器检查器">' +
              '<div class="studio-pane__head">' +
                "<span>控制器连接与状态</span>" +
                '<span id="hw-led-badge"><span class="badge badge-neutral">未连接</span></span>' +
              "</div>" +
              '<div class="studio-pane__body">' +

                // 1. 连接表单
                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>ESP32 / 模拟设备连接</span></div>' +
                  '<div class="wb-quick-form__row">' +
                    '<div class="field">' +
                      '<label class="field-label" for="hw-host">ESP32 局域网 IP</label>' +
                      '<input class="field-input mono" id="hw-host" type="text" placeholder="192.168.1.50" autocomplete="off" spellcheck="false">' +
                    "</div>" +
                    '<div class="field">' +
                      '<label class="field-label" for="hw-port">端口</label>' +
                      '<input class="field-input mono" id="hw-port" type="number" min="1" max="65535" value="8081">' +
                    "</div>" +
                  "</div>" +
                  '<label class="field-check">' +
                    '<input type="checkbox" id="hw-simulated">' +
                    "<span>使用软件模拟设备（无物理硬件，仅演练四态）</span>" +
                  "</label>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="hw-connect">连接控制器</button>' +
                    '<button class="btn btn-danger btn-sm" type="button" id="hw-disconnect" disabled>断开</button>' +
                  "</div>" +
                  '<div class="dev-note-line" id="hw-conn-reason">填写局域网私网 IP，或勾选软件模拟先演练命令四态。</div>' +
                "</div>" +

                // 2. 执行器状态
                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>执行器状态（诚实回执）</span></div>' +
                  '<div class="dev-param-list">' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">设备类型</span><span class="dev-param-row__v" id="hw-kind-text">离线</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">目标通道</span><span class="dev-param-row__v" id="hw-target">led0</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">最近验证</span><span class="dev-param-row__v" id="hw-verified">未验证</span></div>' +
                  "</div>" +
                  '<p class="field-hint" id="hw-led-text">尚未连接控制器，无法读取执行器状态。</p>' +
                "</div>" +

                // 3. 自动联动说明（不放假开关）
                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>自动联动规则</span>" +
                    '<span class="badge badge-neutral">仅手机端执行</span>' +
                  "</div>" +
                  '<p class="field-hint">分类推理完全发生在旧手机端，主机端没有实时分类输出，因此本页刻意不提供“自动控制开关”。</p>' +
                  '<ol class="goal-list" style="margin-top:4px">' +
                    "<li>确认旧手机与 ESP32 接入同一局域网 Wi-Fi。</li>" +
                    "<li>在手机 App 推理页输入控制器 IP 与端口（8081）。</li>" +
                    "<li>先在手机端手动触发 LED 开/关并目视确认亮灭。</li>" +
                    "<li>确认无误后再在手机端启用含滞回与冷却的自动规则。</li>" +
                  "</ol>" +
                "</div>" +

              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

      // ---- DOM 引用 ----
      var connBadge = root.querySelector("#hw-conn-badge");
      var simulatedBanner = root.querySelector("#hw-simulated-banner");
      var backToRealBtn = root.querySelector("#hw-back-to-real");
      var refreshBtn = root.querySelector("#hw-refresh-btn");
      var topologyEl = root.querySelector("#hw-topology");

      var hostInput = root.querySelector("#hw-host");
      var portInput = root.querySelector("#hw-port");
      var simulatedInput = root.querySelector("#hw-simulated");
      var connectBtn = root.querySelector("#hw-connect");
      var disconnectBtn = root.querySelector("#hw-disconnect");
      var connReason = root.querySelector("#hw-conn-reason");

      var ledBadge = root.querySelector("#hw-led-badge");
      var kindText = root.querySelector("#hw-kind-text");
      var ledText = root.querySelector("#hw-led-text");
      var verifiedEl = root.querySelector("#hw-verified");
      var targetEl = root.querySelector("#hw-target");

      var ledOnBtn = root.querySelector("#hw-led-on");
      var ledOffBtn = root.querySelector("#hw-led-off");
      var stopBtn = root.querySelector("#hw-stop");
      var queryBtn = root.querySelector("#hw-query-status");
      var controlReason = root.querySelector("#hw-control-reason");
      var brightnessSlider = root.querySelector("#hw-brightness");
      var brightnessValue = root.querySelector("#hw-brightness-value");
      var setLedBtn = root.querySelector("#hw-set-led");
      var eventsBody = root.querySelector("#hw-events-body");
      var eventsCount = root.querySelector("#hw-events-count");

      function renderTopology() {
        var phoneOnline = Boolean(deviceStatus && deviceStatus.connected);
        var hwConnected = Boolean(status && status.connected);
        var isSim = Boolean(hwConnected && status.simulated);
        var ledOn = Boolean(hwConnected && status.led_state_known && status.led_on);

        topologyEl.innerHTML =
          '<div class="hw-topo-node' + (phoneOnline ? " is-online" : "") + '">' +
            '<div class="hw-topo-node__svg">' + bp("phone", phoneOnline ? "online" : "idle") + "</div>" +
            '<span class="hw-topo-node__name">Android 旧手机</span>' +
            '<span class="hw-topo-node__role">' + (phoneOnline ? "推流在线 · 自动规则端" : "离线 · 自动联动运行端") + "</span>" +
          "</div>" +
          '<div class="hw-topo-arrow"><span>LAN</span><span>⇢</span></div>' +
          '<div class="hw-topo-node is-online">' +
            '<div class="hw-topo-node__svg">' + bp("host", "online") + "</div>" +
            '<span class="hw-topo-node__name">本地计算主机</span>' +
            '<span class="hw-topo-node__role">127.0.0.1 · 手动指令与日志</span>' +
          "</div>" +
          '<div class="hw-topo-arrow"><span>:8081</span><span>→</span></div>' +
          '<div class="hw-topo-node' + (isSim ? " is-sim" : (hwConnected ? " is-online" : "")) + '">' +
            '<div class="hw-topo-node__svg">' + bp(isSim ? "simulated" : "esp32", isSim ? "warn" : (hwConnected ? "online" : "idle")) + "</div>" +
            '<span class="hw-topo-node__name">' + (isSim ? "软件模拟控制器" : "ESP32 控制器") + "</span>" +
            '<span class="hw-topo-node__role">' + (hwConnected ? (isSim ? "模拟链路 · 非真机" : esc(status.host + ":" + status.port)) : "离线 · HTTP /control") + "</span>" +
          "</div>" +
          '<div class="hw-topo-arrow"><span>GPIO</span><span>→</span></div>' +
          '<div class="hw-topo-node' + (ledOn ? " is-online" : (isSim ? " is-sim" : "")) + '">' +
            '<div class="hw-topo-node__svg">' + bp("led", ledOn ? "online" : (hwConnected ? "warn" : "idle")) + "</div>" +
            '<span class="hw-topo-node__name">执行器 ' + esc((status && status.target) || "led0") + "</span>" +
            '<span class="hw-topo-node__role">' + (hwConnected ? (status.led_state_known ? (ledOn ? "回执已点亮" : "回执已熄灭") : "无传感器 · 需目视确认") : "等待控制器连接") + "</span>" +
          "</div>";
      }

      function renderConnection() {
        var connected = Boolean(status && status.connected);
        var simulated = Boolean(status && status.simulated);
        connBadge.innerHTML = connected
          ? (simulated
              ? '<span class="badge badge-warning">软件模拟 · 非真机</span>'
              : '<span class="badge badge-success">真实 ESP32 在线</span>')
          : '<span class="badge badge-neutral">未连接</span>';

        simulatedBanner.hidden = !simulated;
        connectBtn.disabled = connected;
        disconnectBtn.disabled = !connected;
        simulatedInput.disabled = connected;
        hostInput.disabled = connected || simulatedInput.checked;
        portInput.disabled = connected || simulatedInput.checked;

        if (connected) {
          connReason.textContent = simulated
            ? "当前连接为软件模拟设备（SimulatedDevice），断开后可改连真实 ESP32。"
            : ("已连接真实控制器 " + status.host + ":" + status.port + "，断开后可修改地址。");
        } else {
          connReason.textContent = "未连接：所有手动控制按钮禁用。填写局域网 ESP32 IP，或勾选软件模拟演练四态。";
        }

        if (!hostInput.value && PVL.store && PVL.store.lastControllerAddress) {
          hostInput.value = PVL.store.lastControllerAddress;
        }
      }

      function renderLed() {
        var connected = Boolean(status && status.connected);
        var simulated = Boolean(status && status.simulated);
        var known = Boolean(status && status.led_state_known);
        var on = Boolean(status && status.led_on);

        kindText.textContent = connected ? (simulated ? "软件模拟（非真机）" : "真实 ESP32 控制器") : "离线";

        if (!connected) {
          ledBadge.innerHTML = '<span class="badge badge-neutral">离线</span>';
          ledText.textContent = "尚未连接控制器，无法读取执行器状态。";
        } else if (known && on) {
          ledBadge.innerHTML = '<span class="badge ' + (simulated ? "badge-warning" : "badge-success") + '">' + (simulated ? "模拟已点亮" : "已点亮") + "</span>";
          ledText.textContent = simulated
            ? "软件模拟设备回执 executed（仅内存状态，无物理发光）。"
            : "控制器回执已执行并点亮。";
        } else if (known && !on) {
          ledBadge.innerHTML = '<span class="badge badge-neutral">' + (simulated ? "模拟已熄灭" : "已熄灭") + "</span>";
          ledText.textContent = simulated
            ? "软件模拟设备回执已熄灭（仅内存状态）。"
            : "控制器回执已执行并熄灭。";
        } else {
          ledBadge.innerHTML = '<span class="badge badge-warning">状态未知</span>';
          ledText.textContent = "控制器仅回执 received（未确认执行），LED 实际亮灭请目视确认。";
        }

        verifiedEl.innerHTML = (status && status.verified_at)
          ? esc(status.verified_at)
          : '<span class="metric-unavailable">未验证</span>';
        targetEl.textContent = (status && status.target) || "led0";
      }

      function renderControls() {
        var connected = Boolean(status && status.connected);
        var btns = [
          { el: ledOnBtn, action: "led_on", html: ico("zap", 13) + " LED 开" },
          { el: ledOffBtn, action: "led_off", html: "LED 关" },
          { el: stopBtn, action: "stop", html: "停止" },
          { el: queryBtn, action: "status", html: "查询状态" },
          { el: setLedBtn, action: "set_led", html: "发送亮度" },
        ];
        btns.forEach(function (b) {
          b.el.disabled = !connected || Boolean(sending[b.action]);
          if (sending[b.action]) b.el.textContent = "发送中…";
          else b.el.innerHTML = b.html;
        });
        brightnessSlider.disabled = !connected;
        controlReason.textContent = connected
          ? (status.simulated
              ? "模拟链路就绪：可触发命令观察四态回执与时序表（不会点亮真实 LED）。"
              : "真实控制器就绪：点击后等待 HTTP 回执并按真实档位落账。")
          : "控制器未连接：请先在右侧连接真实 ESP32（端口 8081）或启用软件模拟设备。";
      }

      function renderEvents() {
        eventsCount.textContent = events.length + " 条记录";
        if (!events.length) {
          eventsBody.innerHTML = '<tr><td colspan="5" class="table-empty">尚无命令事件记录。连接控制器并发送命令后，真实回执将在此按时间倒序展示。</td></tr>';
          return;
        }
        eventsBody.innerHTML = events.map(function (ev) {
          var simTag = ev.simulated ? ' <span class="badge badge-warning">模拟</span>' : "";
          var label = ev.action_label || STATUS_LABELS[ev.status] || ev.action || "—";
          return "<tr>" +
            '<td class="mono">' + esc(ev.time || "—") + "</td>" +
            "<td>" + esc(label) + simTag + "</td>" +
            "<td>" + statusBadge(ev.status) + "</td>" +
            "<td>" + formatRtt(ev.rtt_ms) + "</td>" +
            '<td style="color:var(--text-secondary)">' + esc(ev.message || "—") + "</td>" +
          "</tr>";
        }).join("");
      }

      async function refreshAll() {
        if (disposed || pollInFlight) return;
        pollInFlight = true;
        try {
          var results = await Promise.allSettled([
            PVL.api("/api/hardware/status"),
            PVL.api("/api/hardware/events"),
            PVL.api("/api/device/status"),
          ]);
          if (disposed) return;
          if (results[0].status === "fulfilled") status = results[0].value;
          if (results[1].status === "fulfilled") events = (results[1].value && results[1].value.events) || [];
          if (results[2].status === "fulfilled") deviceStatus = results[2].value;
        } finally {
          pollInFlight = false;
        }
        if (disposed) return;
        renderConnection();
        renderLed();
        renderControls();
        renderTopology();
        renderEvents();
      }

      async function sendCommand(action, params) {
        var started = Date.now();
        sending[action] = true;
        renderControls();
        var ev = null;
        var failure = "";
        try {
          var data = await PVL.api("/api/hardware/send", { method: "POST", body: { action: action, params: params || {} } });
          ev = (data && data.event) || null;
        } catch (error) {
          failure = PVL.describeError(error).message;
        }
        var waited = Date.now() - started;
        if (waited < MIN_SEND_MS) {
          await new Promise(function (r) { setTimeout(r, MIN_SEND_MS - waited); });
        }
        sending[action] = false;
        if (disposed) return;
        renderControls();

        if (failure) {
          PVL.toast("命令失败：" + failure, "danger");
          logLine("error", "hardware", action + " 失败：" + failure);
        } else if (ev) {
          if (ev.status === "executed") PVL.toast("回执：executed（已执行）", "success");
          else if (ev.status === "received") PVL.toast("回执：received（仅已接收，请目视确认物理状态）", "warning");
          else if (ev.status === "sent") PVL.toast("回执：sent（已发出待响应）", "info");
          else PVL.toast("回执：failed（执行失败）", "danger");
          logLine("info", "hardware", (ev.simulated ? "[模拟] " : "") + action + " → " + ev.status);
        }
        await refreshAll();
      }

      // ---- 事件绑定 ----
      simulatedInput.addEventListener("change", function () {
        if (!status || !status.connected) {
          hostInput.disabled = simulatedInput.checked;
          portInput.disabled = simulatedInput.checked;
        }
      });

      brightnessSlider.addEventListener("input", function () {
        brightnessValue.textContent = brightnessSlider.value;
      });

      ledOnBtn.addEventListener("click", function () { sendCommand("led_on", {}); });
      ledOffBtn.addEventListener("click", function () { sendCommand("led_off", {}); });
      stopBtn.addEventListener("click", function () { sendCommand("stop", {}); });
      queryBtn.addEventListener("click", function () { sendCommand("status", {}); });
      setLedBtn.addEventListener("click", function () {
        sendCommand("set_led", { brightness: parseInt(brightnessSlider.value, 10) });
      });

      refreshBtn.addEventListener("click", function () { refreshAll(); });

      connectBtn.addEventListener("click", async function () {
        var host = hostInput.value.trim();
        var port = parseInt(portInput.value, 10) || DEFAULT_PORT;
        var simulated = simulatedInput.checked;
        if (!simulated && !host) { PVL.toast("请先填写 ESP32 控制器 IP 地址", "warning"); hostInput.focus(); return; }
        if (!(port >= 1 && port <= 65535)) { PVL.toast("端口需要在 1–65535 之间", "warning"); return; }
        connectBtn.disabled = true;
        connectBtn.textContent = "连接中…";
        try {
          status = await PVL.api("/api/hardware/connect", { method: "POST", body: { host: host, port: port, simulated: simulated } });
          if (host && PVL.store) {
            PVL.store.lastControllerAddress = host;
            PVL.saveStore();
          }
          PVL.toast(simulated ? "已连接软件模拟设备（非真机）" : ("已连接控制器 " + host + ":" + port), simulated ? "warning" : "success");
          logLine("ok", "hardware", simulated ? "已连接软件模拟设备" : ("已连接 ESP32 " + host + ":" + port));
          await refreshAll();
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast("连接失败：" + info.message, "danger");
          connReason.textContent = "连接失败：" + info.message;
          await refreshAll();
        } finally {
          if (!disposed) {
            connectBtn.textContent = "连接控制器";
            renderConnection();
          }
        }
      });

      async function doDisconnect(uncheckSim) {
        disconnectBtn.disabled = true;
        try {
          status = await PVL.api("/api/hardware/disconnect", { method: "POST" });
          if (uncheckSim) simulatedInput.checked = false;
          PVL.toast("已断开控制器连接", "info");
          logLine("info", "hardware", "已断开硬件控制器");
        } catch (error) {
          PVL.toast("断开失败：" + PVL.describeError(error).message, "danger");
        }
        await refreshAll();
      }

      disconnectBtn.addEventListener("click", function () { doDisconnect(false); });
      backToRealBtn.addEventListener("click", function () { doDisconnect(true); });

      renderTopology();
      renderConnection();
      renderLed();
      renderControls();
      renderEvents();
      await refreshAll();

      timer = setInterval(refreshAll, POLL_MS);

      return function cleanup() {
        disposed = true;
        if (timer) { clearInterval(timer); timer = null; }
      };
    },
  };
})();

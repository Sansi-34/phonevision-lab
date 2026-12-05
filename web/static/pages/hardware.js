/**
 * Continuum — 硬件联动工作台（全双语四节点协同 + 命令四态回执）
 *
 * 诚实边界：
 *   - 严格区分真实 ESP32 控制器与软件模拟设备；
 *   - 严格展示 sent / received / executed / failed 四态，绝不将发送或已接收等同于硬件已执行；
 *   - LED 固件只回 received 时明确标注“状态未知，请目视确认”。
 */
(function () {
  "use strict";

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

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
        sent: bi("sent · 已发送", "sent · Dispatched"),
        received: bi("received · 已接收", "received · Acknowledged"),
        executed: bi("executed · 已执行", "executed · Completed"),
        failed: bi("failed · 失败", "failed · Failed"),
        info: bi("系统信息", "Info"),
        warning: bi("注意", "Warning"),
        error: bi("错误", "Error"),
      };
      var ACTION_LABELS_EN = {
        led_on: "LED On",
        led_off: "LED Off",
        set_led: "Set LED Brightness",
        stop: "Stop",
        status: "Query Status",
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
        var label = STATUS_LABELS[val] || val || bi("未知", "Unknown");
        return '<span class="badge ' + cls + '">' + esc(label) + "</span>";
      }

      function formatRtt(val) {
        if (val === null || val === undefined) return '<span class="metric-unavailable">—</span>';
        return '<span class="mono">' + esc(String(val)) + " ms</span>";
      }

      root.innerHTML =
        '<div class="studio-ide" id="hw-ide">' +
          wfBar() +

          '<div class="studio-toolbar">' +
            '<div class="studio-toolbar__group">' +
              '<span class="studio-toolbar__title">' + esc(bi("软硬件协同与执行器联调", "Hardware Co-Design & Actuator Console")) + "</span>" +
              '<span id="hw-conn-badge"><span class="badge badge-neutral">' + esc(bi("未连接", "Disconnected")) + "</span></span>" +
              '<span class="badge badge-neutral" title="' + esc(bi("协议与固件已实现，但完整真机物理点亮链路尚未全面验收", "Protocol and firmware are implemented, but full physical LED sign-off is pending")) + '">' + esc(bi("真机链路待全面验收", "Physical Sign-Off Pending")) + "</span>" +
            "</div>" +
            '<div class="studio-toolbar__group">' +
              '<button class="btn btn-ghost btn-xs" type="button" id="hw-refresh-btn">' + ico("refresh", 12) + " " + esc(bi("刷新", "Refresh")) + "</button>" +
              '<a class="btn btn-secondary btn-xs" href="#/devices">' + ico("smartphone", 12) + " " + esc(bi("设备管理", "Devices")) + "</a>" +
            "</div>" +
          "</div>" +

          '<div class="hw-sim-strip" id="hw-simulated-banner" hidden>' +
            '<div class="row" style="gap:8px">' +
              ico("alertTriangle", 14) +
              "<span>" + bi(
                "<strong>当前为软件模拟设备（非真实硬件）</strong> — 仅用于演练命令四态与事件回执，不会驱动物理 LED，也不代表真机可用。",
                "<strong>Software Simulator Active (Not Physical Hardware)</strong> — For practicing 4-state command receipts only; does not drive physical LEDs or replace hardware verification."
              ) + "</span>" +
            "</div>" +
            '<button class="btn btn-secondary btn-xs" type="button" id="hw-back-to-real">' + esc(bi("断开并切回真实设备", "Disconnect & Switch to Real Hardware")) + "</button>" +
          "</div>" +

          '<div class="studio-split">' +

            '<section class="studio-pane studio-pane--center" aria-label="' + esc(bi("硬件协同拓扑与命令时序", "Hardware topology and command timeline")) + '">' +
              '<div class="studio-pane__body" style="padding:16px 18px;gap:14px">' +

                '<div class="stack stack--sm">' +
                  '<div class="row row--between">' +
                    '<span class="studio-section__head">' + esc(bi("软硬件协同拓扑（自动规则在手机端，本页执行主机手动调试）", "Hardware Topology (Automated Rules Run on Phone; Manual Debug on Host)")) + "</span>" +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)">HTTP /control :8081</span>' +
                  "</div>" +
                  '<div class="hw-topology" id="hw-topology"></div>' +
                "</div>" +

                '<div class="hw-command-deck">' +
                  '<div class="stack stack--sm">' +
                    '<span class="studio-section__head">' + esc(bi("手动命令发送（目标 led0）", "Manual Commands (Target: led0)")) + "</span>" +
                    '<div class="actions">' +
                      '<button class="btn btn-primary btn-sm" type="button" id="hw-led-on" disabled>' + ico("zap", 13) + " " + esc(bi("LED 开", "LED On")) + "</button>" +
                      '<button class="btn btn-secondary btn-sm" type="button" id="hw-led-off" disabled>' + esc(bi("LED 关", "LED Off")) + "</button>" +
                      '<button class="btn btn-secondary btn-sm" type="button" id="hw-stop" disabled>' + esc(bi("停止", "Stop")) + "</button>" +
                      '<button class="btn btn-ghost btn-sm" type="button" id="hw-query-status" disabled>' + esc(bi("查询状态", "Query Status")) + "</button>" +
                    "</div>" +
                    '<span class="field-hint" id="hw-control-reason">' + esc(bi("控制器未连接：请在右侧连接真实 ESP32 或启用软件模拟。", "Controller offline: connect a real ESP32 or enable the software simulator on the right.")) + "</span>" +
                  "</div>" +

                  '<div class="stack stack--sm">' +
                    '<div class="row row--between">' +
                      '<label class="field-label" for="hw-brightness">' + esc(bi("PWM 亮度（0–255）", "PWM Brightness (0–255)")) + "</label>" +
                      '<output class="mono" style="font-size:12px;font-weight:600" id="hw-brightness-value" for="hw-brightness">128</output>' +
                    "</div>" +
                    '<div class="row" style="gap:10px">' +
                      '<input class="slider" id="hw-brightness" type="range" min="0" max="255" step="1" value="128" disabled style="flex:1">' +
                      '<button class="btn btn-secondary btn-xs" type="button" id="hw-set-led" disabled>' + esc(bi("发送亮度", "Set Brightness")) + "</button>" +
                    "</div>" +
                    '<span class="field-hint" id="hw-brightness-reason">' + esc(bi("舵机与电机尚未验证，本页不暴露未实现动作。", "Servos and motors are unverified and intentionally omitted from this console.")) + "</span>" +
                  "</div>" +
                "</div>" +

                '<div class="hw-legend-row" aria-label="' + esc(bi("命令四态回执说明", "4-state command receipt legend")) + '">' +
                  '<span class="hw-legend-item">' + statusBadge("sent") + "<span>" + esc(bi("已发出待回应", "Sent, awaiting reply")) + "</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("received") + "<span>" + esc(bi("控制器已收包（不等同于物理发光）", "Payload received (does not guarantee physical light)")) + "</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("executed") + "<span>" + esc(bi("设备已确认动作完成", "Actuation confirmed by device")) + "</span></span>" +
                  '<span class="hw-legend-item">' + statusBadge("failed") + "<span>" + esc(bi("超时或中断（不自动重放）", "Timed out or failed (never replayed)")) + "</span></span>" +
                "</div>" +

                '<div class="stack stack--sm" style="flex:1">' +
                  '<div class="row row--between">' +
                    '<span class="studio-section__head">' + esc(bi("命令回执事件时序", "Command Receipt Timeline")) + "</span>" +
                    '<span class="mono" style="font-size:11px;color:var(--text-tertiary)" id="hw-events-count">' + esc(bi("0 条记录", "0 events")) + "</span>" +
                  "</div>" +
                  '<div class="doc-surface">' +
                    '<table class="table">' +
                      '<thead><tr><th style="width:82px">' + esc(bi("时间", "Time")) + '</th><th style="width:146px">' + esc(bi("动作 / 来源", "Action / Source")) + '</th><th style="width:168px">' + esc(bi("回执状态", "Receipt State")) + '</th><th style="width:88px">' + esc(bi("往返耗时", "RTT")) + "</th><th>" + esc(bi("说明", "Details")) + "</th></tr></thead>" +
                      '<tbody id="hw-events-body"><tr><td colspan="5" class="table-empty">' + esc(bi("尚无命令事件记录。", "No command events recorded yet.")) + "</td></tr></tbody>" +
                    "</table>" +
                  "</div>" +
                "</div>" +

              "</div>" +
            "</section>" +

            '<aside class="studio-pane studio-pane--right" aria-label="' + esc(bi("控制器连接与执行器检查器", "Controller connection and actuator inspector")) + '">' +
              '<div class="studio-pane__head">' +
                "<span>" + esc(bi("控制器连接与状态", "Controller Connection & State")) + "</span>" +
                '<span id="hw-led-badge"><span class="badge badge-neutral">' + esc(bi("未连接", "Offline")) + "</span></span>" +
              "</div>" +
              '<div class="studio-pane__body">' +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("ESP32 / 模拟设备连接", "ESP32 / Simulator Connection")) + "</span></div>" +
                  '<div class="wb-quick-form__row">' +
                    '<div class="field">' +
                      '<label class="field-label" for="hw-host">' + esc(bi("ESP32 局域网 IP", "ESP32 LAN IP")) + "</label>" +
                      '<input class="field-input mono" id="hw-host" type="text" placeholder="192.168.1.50" autocomplete="off" spellcheck="false">' +
                    "</div>" +
                    '<div class="field">' +
                      '<label class="field-label" for="hw-port">' + esc(bi("端口", "Port")) + "</label>" +
                      '<input class="field-input mono" id="hw-port" type="number" min="1" max="65535" value="8081">' +
                    "</div>" +
                  "</div>" +
                  '<label class="field-check">' +
                    '<input type="checkbox" id="hw-simulated">' +
                    "<span>" + esc(bi("使用软件模拟设备（无物理硬件，仅演练四态）", "Use software simulator (no physical hardware, 4-state practice)")) + "</span>" +
                  "</label>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="button" id="hw-connect">' + esc(bi("连接控制器", "Connect Controller")) + "</button>" +
                    '<button class="btn btn-danger btn-sm" type="button" id="hw-disconnect" disabled>' + esc(bi("断开", "Disconnect")) + "</button>" +
                  "</div>" +
                  '<div class="dev-note-line" id="hw-conn-reason">' + esc(bi("填写局域网私网 IP，或勾选软件模拟先演练命令四态。", "Enter a private LAN IP or enable the simulator to practice 4-state receipts.")) + "</div>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head"><span>' + esc(bi("执行器状态（诚实回执）", "Actuator Status (Honest Receipts)")) + "</span></div>" +
                  '<div class="dev-param-list">' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("设备类型", "Device Type")) + '</span><span class="dev-param-row__v" id="hw-kind-text">' + esc(bi("离线", "Offline")) + "</span></div>" +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("目标通道", "Target Channel")) + '</span><span class="dev-param-row__v" id="hw-target">led0</span></div>' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("最近验证", "Last Verified")) + '</span><span class="dev-param-row__v" id="hw-verified">' + esc(bi("未验证", "Unverified")) + "</span></div>" +
                  "</div>" +
                  '<p class="field-hint" id="hw-led-text">' + esc(bi("尚未连接控制器，无法读取执行器状态。", "Controller offline; cannot read actuator state.")) + "</p>" +
                "</div>" +

                '<div class="studio-section">' +
                  '<div class="studio-section__head">' +
                    "<span>" + esc(bi("自动联动规则", "Automated Trigger Rules")) + "</span>" +
                    '<span class="badge badge-neutral">' + esc(bi("仅手机端执行", "Phone Only")) + "</span>" +
                  "</div>" +
                  '<p class="field-hint">' + esc(bi("分类推理完全发生在旧手机端，主机端没有实时分类输出，因此本页刻意不提供“自动控制开关”。", "Image classification runs solely on the Android phone; the host receives no classification stream and therefore omits fake automation toggles.")) + "</p>" +
                  '<ol class="goal-list" style="margin-top:4px">' +
                    "<li>" + esc(bi("确认旧手机与 ESP32 接入同一局域网 Wi-Fi。", "Join both the Android phone and ESP32 to the same LAN Wi-Fi.")) + "</li>" +
                    "<li>" + esc(bi("在手机 App 推理页输入控制器 IP 与端口（8081）。", "Enter the controller IP and port (8081) on the phone's inference screen.")) + "</li>" +
                    "<li>" + esc(bi("先在手机端手动触发 LED 开/关并目视确认亮灭。", "Test LED On/Off manually on the phone and visually confirm illumination.")) + "</li>" +
                    "<li>" + esc(bi("确认无误后再在手机端启用含滞回与冷却的自动规则。", "Once verified, enable hysteresis + cooldown automated rules inside the mobile app.")) + "</li>" +
                  "</ol>" +
                "</div>" +

              "</div>" +
            "</aside>" +

          "</div>" +
        "</div>";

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
            '<span class="hw-topo-node__name">' + esc(bi("Android 旧手机", "Android Phone")) + "</span>" +
            '<span class="hw-topo-node__role">' + esc(phoneOnline ? bi("推流在线 · 自动规则端", "Streaming · Auto-rule host") : bi("离线 · 自动联动运行端", "Offline · Auto-rule host")) + "</span>" +
          "</div>" +
          '<div class="hw-topo-arrow"><span>LAN</span><span>⇢</span></div>' +
          '<div class="hw-topo-node is-online">' +
            '<div class="hw-topo-node__svg">' + bp("host", "online") + "</div>" +
            '<span class="hw-topo-node__name">' + esc(bi("本地计算主机", "Local Host PC")) + "</span>" +
            '<span class="hw-topo-node__role">' + esc(bi("127.0.0.1 · 手动指令与日志", "127.0.0.1 · Manual commands")) + "</span>" +
          "</div>" +
          '<div class="hw-topo-arrow"><span>:8081</span><span>→</span></div>' +
          '<div class="hw-topo-node' + (isSim ? " is-sim" : (hwConnected ? " is-online" : "")) + '">' +
            '<div class="hw-topo-node__svg">' + bp(isSim ? "simulated" : "esp32", isSim ? "warn" : (hwConnected ? "online" : "idle")) + "</div>" +
            '<span class="hw-topo-node__name">' + esc(isSim ? bi("软件模拟控制器", "Simulated Controller") : bi("ESP32 控制器", "ESP32 Controller")) + "</span>" +
            '<span class="hw-topo-node__role">' + esc(hwConnected ? (isSim ? bi("模拟链路 · 非真机", "Simulated · Not hardware") : (status.host + ":" + status.port)) : bi("离线 · HTTP /control", "Offline · HTTP /control")) + "</span>" +
          "</div>" +
          '<div class="hw-topo-arrow"><span>GPIO</span><span>→</span></div>' +
          '<div class="hw-topo-node' + (ledOn ? " is-online" : (isSim ? " is-sim" : "")) + '">' +
            '<div class="hw-topo-node__svg">' + bp("led", ledOn ? "online" : (hwConnected ? "warn" : "idle")) + "</div>" +
            '<span class="hw-topo-node__name">' + esc(bi("执行器 ", "Actuator ")) + esc((status && status.target) || "led0") + "</span>" +
            '<span class="hw-topo-node__role">' + esc(hwConnected ? (status.led_state_known ? (ledOn ? bi("回执已点亮", "Confirmed On") : bi("回执已熄灭", "Confirmed Off")) : bi("无传感器 · 需目视确认", "No sensor · Check visually")) : bi("等待控制器连接", "Awaiting controller")) + "</span>" +
          "</div>";
      }

      function renderConnection() {
        var connected = Boolean(status && status.connected);
        var simulated = Boolean(status && status.simulated);
        connBadge.innerHTML = connected
          ? (simulated
              ? '<span class="badge badge-warning">' + esc(bi("软件模拟 · 非真机", "Simulated · Not Hardware")) + "</span>"
              : '<span class="badge badge-success">' + esc(bi("真实 ESP32 在线", "Physical ESP32 Online")) + "</span>")
          : '<span class="badge badge-neutral">' + esc(bi("未连接", "Disconnected")) + "</span>";

        simulatedBanner.hidden = !simulated;
        connectBtn.disabled = connected;
        disconnectBtn.disabled = !connected;
        simulatedInput.disabled = connected;
        hostInput.disabled = connected || simulatedInput.checked;
        portInput.disabled = connected || simulatedInput.checked;

        if (connected) {
          connReason.textContent = simulated
            ? bi("当前连接为软件模拟设备（SimulatedDevice），断开后可改连真实 ESP32。", "Connected to SimulatedDevice. Disconnect first to connect a physical ESP32.")
            : bi("已连接真实控制器 " + status.host + ":" + status.port + "，断开后可修改地址。", "Connected to real controller " + status.host + ":" + status.port + ". Disconnect to change address.");
        } else {
          connReason.textContent = bi("未连接：所有手动控制按钮禁用。填写局域网 ESP32 IP，或勾选软件模拟演练四态。", "Disconnected: manual buttons are locked. Enter a LAN ESP32 IP or enable the simulator.");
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

        kindText.textContent = connected ? (simulated ? bi("软件模拟（非真机）", "Software Simulator") : bi("真实 ESP32 控制器", "Physical ESP32")) : bi("离线", "Offline");

        if (!connected) {
          ledBadge.innerHTML = '<span class="badge badge-neutral">' + esc(bi("离线", "Offline")) + "</span>";
          ledText.textContent = bi("尚未连接控制器，无法读取执行器状态。", "Controller offline; cannot inspect actuator state.");
        } else if (known && on) {
          ledBadge.innerHTML = '<span class="badge ' + (simulated ? "badge-warning" : "badge-success") + '">' + esc(simulated ? bi("模拟已点亮", "Sim: On") : bi("已点亮", "On")) + "</span>";
          ledText.textContent = simulated
            ? bi("软件模拟设备回执 executed（仅内存状态，无物理发光）。", "Simulator returned executed (in-memory only, no physical LED).")
            : bi("控制器回执已执行并点亮。", "Controller confirmed LED turned on.");
        } else if (known && !on) {
          ledBadge.innerHTML = '<span class="badge badge-neutral">' + esc(simulated ? bi("模拟已熄灭", "Sim: Off") : bi("已熄灭", "Off")) + "</span>";
          ledText.textContent = simulated
            ? bi("软件模拟设备回执已熄灭（仅内存状态）。", "Simulator confirmed LED off (in-memory only).")
            : bi("控制器回执已执行并熄灭。", "Controller confirmed LED turned off.");
        } else {
          ledBadge.innerHTML = '<span class="badge badge-warning">' + esc(bi("状态未知", "Unknown")) + "</span>";
          ledText.textContent = bi("控制器仅回执 received（未确认执行），LED 实际亮灭请目视确认。", "Controller only acknowledged received (not physical execution); verify LED visually.");
        }

        verifiedEl.innerHTML = (status && status.verified_at)
          ? esc(status.verified_at)
          : '<span class="metric-unavailable">' + esc(bi("未验证", "Unverified")) + "</span>";
        targetEl.textContent = (status && status.target) || "led0";
      }

      function renderControls() {
        var connected = Boolean(status && status.connected);
        var btns = [
          { el: ledOnBtn, action: "led_on", html: ico("zap", 13) + " " + esc(bi("LED 开", "LED On")) },
          { el: ledOffBtn, action: "led_off", html: esc(bi("LED 关", "LED Off")) },
          { el: stopBtn, action: "stop", html: esc(bi("停止", "Stop")) },
          { el: queryBtn, action: "status", html: esc(bi("查询状态", "Query Status")) },
          { el: setLedBtn, action: "set_led", html: esc(bi("发送亮度", "Set Brightness")) },
        ];
        btns.forEach(function (b) {
          b.el.disabled = !connected || Boolean(sending[b.action]);
          if (sending[b.action]) b.el.textContent = bi("发送中…", "Sending…");
          else b.el.innerHTML = b.html;
        });
        brightnessSlider.disabled = !connected;
        controlReason.textContent = connected
          ? (status.simulated
              ? bi("模拟链路就绪：可触发命令观察四态回执与时序表（不会点亮真实 LED）。", "Simulator ready: send commands to inspect 4-state receipts and timeline (no physical LED).")
              : bi("真实控制器就绪：点击后等待 HTTP 回执并按真实档位落账。", "Real controller ready: commands await HTTP receipts and log exact states."))
          : bi("控制器未连接：请先在右侧连接真实 ESP32（端口 8081）或启用软件模拟设备。", "Controller offline: connect an ESP32 (:8081) or enable the simulator on the right.");
      }

      function renderEvents() {
        eventsCount.textContent = bi(events.length + " 条记录", events.length + " event(s)");
        if (!events.length) {
          eventsBody.innerHTML = '<tr><td colspan="5" class="table-empty">' + esc(bi("尚无命令事件记录。连接控制器并发送命令后，真实回执将在此按时间倒序展示。", "No command events yet. Connect a controller and send a command to see live receipts here.")) + "</td></tr>";
          return;
        }
        var en = Boolean(window.PVL && PVL.isEn && PVL.isEn());
        eventsBody.innerHTML = events.map(function (ev) {
          var simTag = ev.simulated ? (' <span class="badge badge-warning">' + esc(bi("模拟", "Sim")) + "</span>") : "";
          var label = en
            ? (ACTION_LABELS_EN[ev.action] || ev.action || STATUS_LABELS[ev.status] || "—")
            : (ev.action_label || STATUS_LABELS[ev.status] || ev.action || "—");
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
          PVL.toast(bi("命令失败：", "Command failed: ") + failure, "danger");
          logLine("error", "hardware", action + bi(" 失败：", " failed: ") + failure);
        } else if (ev) {
          if (ev.status === "executed") PVL.toast(bi("回执：executed（已执行）", "Receipt: executed (completed)"), "success");
          else if (ev.status === "received") PVL.toast(bi("回执：received（仅已接收，请目视确认物理状态）", "Receipt: received (verify physical state visually)"), "warning");
          else if (ev.status === "sent") PVL.toast(bi("回执：sent（已发出待响应）", "Receipt: sent (awaiting reply)"), "info");
          else PVL.toast(bi("回执：failed（执行失败）", "Receipt: failed"), "danger");
          logLine("info", "hardware", (ev.simulated ? bi("[模拟] ", "[Sim] ") : "") + action + " → " + ev.status);
        }
        await refreshAll();
      }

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
        if (!simulated && !host) { PVL.toast(bi("请先填写 ESP32 控制器 IP 地址", "Please enter the ESP32 IP address"), "warning"); hostInput.focus(); return; }
        if (!(port >= 1 && port <= 65535)) { PVL.toast(bi("端口需要在 1–65535 之间", "Port must be between 1 and 65535"), "warning"); return; }
        connectBtn.disabled = true;
        connectBtn.textContent = bi("连接中…", "Connecting…");
        try {
          status = await PVL.api("/api/hardware/connect", { method: "POST", body: { host: host, port: port, simulated: simulated } });
          if (host && PVL.store) {
            PVL.store.lastControllerAddress = host;
            PVL.saveStore();
          }
          PVL.toast(simulated ? bi("已连接软件模拟设备（非真机）", "Connected to software simulator (not hardware)") : (bi("已连接控制器 ", "Connected controller ") + host + ":" + port), simulated ? "warning" : "success");
          logLine("ok", "hardware", simulated ? bi("已连接软件模拟设备", "Connected software simulator") : (bi("已连接 ESP32 ", "Connected ESP32 ") + host + ":" + port));
          await refreshAll();
        } catch (error) {
          var info = PVL.describeError(error);
          PVL.toast(bi("连接失败：", "Connection failed: ") + info.message, "danger");
          connReason.textContent = bi("连接失败：", "Connection failed: ") + info.message;
          await refreshAll();
        } finally {
          if (!disposed) {
            connectBtn.textContent = bi("连接控制器", "Connect Controller");
            renderConnection();
          }
        }
      });

      async function doDisconnect(uncheckSim) {
        disconnectBtn.disabled = true;
        try {
          status = await PVL.api("/api/hardware/disconnect", { method: "POST" });
          if (uncheckSim) simulatedInput.checked = false;
          PVL.toast(bi("已断开控制器连接", "Controller disconnected"), "info");
          logLine("info", "hardware", bi("已断开硬件控制器", "Disconnected hardware controller"));
        } catch (error) {
          PVL.toast(bi("断开失败：", "Disconnect failed: ") + PVL.describeError(error).message, "danger");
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

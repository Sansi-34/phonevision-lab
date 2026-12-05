/**
 * Continuum — 设备管理 (#/devices) · 全双语精修版
 *
 * 围绕“旧手机”作为核心边缘计算对象构建 Master-Detail 工作台：
 *   - 明确区分六类真实状态：真实手机 / 本地计算主机 / 真实 ESP32 控制器 /
 *     软件模拟设备 / 离线设备 / 尚未采集的指标；
 *   - 右侧检查器聚焦设备本体：精密硬件线框蓝图、设备标识、连接控制、紧凑参数表；
 *   - 主动断开连接时立即清空过期遥测，杜绝残留。
 */
(function () {
  "use strict";

  var POLL_MS = 2500;

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

  function trState(state, zhLabel) {
    return (window.PVL && typeof PVL.trDeviceState === "function")
      ? PVL.trDeviceState(state, zhLabel)
      : (zhLabel || state || "");
  }

  function ico(name, size) {
    return PVL.icon ? PVL.icon(name, size || 15) : "";
  }

  function bp(kind, tone) {
    return PVL.blueprint ? PVL.blueprint(kind, tone) : "";
  }

  function formatKb(bytes) {
    if (bytes === null || bytes === undefined) return null;
    return Number((bytes / 1024).toFixed(1));
  }

  window.PVL_PAGES = window.PVL_PAGES || {};
  window.PVL_PAGES.devices = {
    render: async function (root) {
      var disposed = false;
      var esc = PVL.escapeHtml;
      var selectedNode = "phone";
      var filterKind = "all";
      var inspectorCollapsed = false;
      var pollTimer = null;
      var pollInFlight = false;

      var state = {
        device: null,
        hardware: null,
        env: null,
        health: null,
      };

      root.innerHTML =
        '<div class="dev-studio">' +
          '<div class="dev-toolbar">' +
            '<div class="dev-toolbar__left">' +
              '<div class="rp-segmented" id="dev-filter-seg" role="group" aria-label="' + esc(bi("按节点类型筛选", "Filter by node type")) + '">' +
                '<button type="button" data-filter="all" aria-pressed="true" class="is-active">' + esc(bi("全部节点", "All Nodes")) + "</button>" +
                '<button type="button" data-filter="vision" aria-pressed="false">' + esc(bi("旧手机终端", "Android Phone")) + "</button>" +
                '<button type="button" data-filter="hardware" aria-pressed="false">' + esc(bi("外部控制器", "Controller")) + "</button>" +
                '<button type="button" data-filter="compute" aria-pressed="false">' + esc(bi("本地主机", "Local Host")) + "</button>" +
              "</div>" +
              '<span class="badge badge-neutral mono" id="dev-online-summary">' + esc(bi("检测中…", "Checking…")) + "</span>" +
            "</div>" +
            '<div class="dev-toolbar__right">' +
              '<button class="btn btn-secondary btn-sm" type="button" id="dev-refresh-btn">' + ico("refresh", 13) + " " + esc(bi("刷新", "Refresh")) + "</button>" +
              '<button class="btn btn-primary btn-sm" type="button" id="dev-focus-connect-btn">' + ico("wifi", 13) + " " + esc(bi("连接旧手机", "Connect Phone")) + "</button>" +
              '<button class="rp-icon-btn is-active" type="button" id="dev-inspector-toggle" title="' + esc(bi("折叠 / 展开右侧设备检查器", "Toggle device inspector")) + '" aria-pressed="true">' +
                ico("panelRight", 15) + "</button>" +
            "</div>" +
          "</div>" +

          '<div class="dev-split">' +
            '<div class="dev-master">' +
              '<div class="dev-list-head" aria-hidden="true">' +
                "<span>" + esc(bi("边缘节点", "Edge Node")) + "</span><span>" + esc(bi("真实状态", "Live Status")) + "</span><span>" + esc(bi("端点协议", "Endpoint")) + "</span><span>" + esc(bi("实时指标 / 环境", "Telemetry / Env")) + '</span><span style="text-align:right">' + esc(bi("工作区", "Workspace")) + "</span>" +
              "</div>" +
              '<div id="dev-list-body" role="listbox" aria-label="' + esc(bi("设备节点列表", "Device node list")) + '"></div>' +

              '<div class="dev-subpanel">' +
                '<div class="dev-subpanel__title">' + esc(bi("最近连接记录（点击自动填入右侧连接区）", "Recent Addresses (click to autofill inspector)")) + "</div>" +
                '<div class="dev-chip-row" id="dev-recent-chips"></div>' +
              "</div>" +

              '<div class="dev-topology">' +
                '<div class="dev-subpanel__title">' + esc(bi("软硬件协同角色与能力边界", "Hardware Roles & Capability Boundaries")) + "</div>" +
                '<div class="dev-topology__grid">' +
                  '<div class="dev-topology__item">' +
                    "<strong><span>" + esc(bi("Android 旧手机", "Repurposed Android Phone")) + '</span><span class="badge badge-neutral">' + esc(bi("传感器 / 端侧", "Sensor / Edge")) + "</span></strong>" +
                    "<p>" + esc(bi(
                      "推流模式通过 Camera2 + NanoHTTPD 提供局域网 MJPEG 流（:8080）；离线模式使用 TFLite 2.16.1（CPU 默认，Android 5.0+）。功耗、温度与端侧推理耗时未上报主机。",
                      "Streaming mode serves LAN MJPEG via Camera2 + NanoHTTPD (:8080); offline mode runs TFLite 2.16.1 (CPU default, Android 5.0+). Power, temperature, and on-device inference latency are not sent to the host."
                    )) + "</p>" +
                  "</div>" +
                  '<div class="dev-topology__item">' +
                    "<strong><span>" + esc(bi("本地计算主机", "Local Compute Host")) + '</span><span class="badge badge-neutral">' + esc(bi("处理 / 训练", "Process / Train")) + "</span></strong>" +
                    "<p>" + esc(bi(
                      "解析视频流执行 5 种 OpenCV 处理，管理本机数据集与 MobileNetV3Small 迁移学习及 TFLite 一致性校验。服务严格绑定 127.0.0.1，零云端遥测。",
                      "Decodes frames for 5 OpenCV modes, manages local datasets, runs MobileNetV3Small transfer learning, and verifies TFLite export consistency. Strictly bound to 127.0.0.1 with zero cloud telemetry."
                    )) + "</p>" +
                  "</div>" +
                  '<div class="dev-topology__item">' +
                    "<strong><span>" + esc(bi("ESP32 / 模拟设备", "ESP32 / Simulator")) + '</span><span class="badge badge-neutral">' + esc(bi("执行器 · :8081", "Actuator · :8081")) + "</span></strong>" +
                    "<p>" + esc(bi(
                      "真实控制器通过局域网 HTTP 接收 LED 指令并回传四态回执；软件模拟设备仅演练链路不驱动物理硬件。自动规则仅在手机端执行。",
                      "A real controller accepts LAN HTTP LED commands with 4-state receipts; the software simulator practices protocols without driving physical hardware. Automated rules execute solely on the phone."
                    )) + "</p>" +
                  "</div>" +
                "</div>" +
              "</div>" +
            "</div>" +

            '<aside class="dev-inspector" id="dev-inspector" aria-label="' + esc(bi("设备详情检查器", "Device inspector")) + '"></aside>' +
          "</div>" +
        "</div>";

      var filterSeg = root.querySelector("#dev-filter-seg");
      var onlineSummary = root.querySelector("#dev-online-summary");
      var listBody = root.querySelector("#dev-list-body");
      var recentChips = root.querySelector("#dev-recent-chips");
      var inspector = root.querySelector("#dev-inspector");
      var refreshBtn = root.querySelector("#dev-refresh-btn");
      var focusConnectBtn = root.querySelector("#dev-focus-connect-btn");
      var inspectorToggle = root.querySelector("#dev-inspector-toggle");

      function phoneStatusMeta() {
        var d = state.device;
        if (!d || !d.connected) {
          return { dot: "", badgeClass: "badge-neutral", label: bi("离线", "Offline"), figureClass: "", tone: "idle" };
        }
        if (d.state === "Streaming" && !d.frame_stale) {
          return { dot: "green", badgeClass: "badge-success", label: bi("真机 · 推流中", "Phone · Streaming"), figureClass: "is-online", tone: "online" };
        }
        if (d.state === "Error") {
          return { dot: "red", badgeClass: "badge-danger", label: bi("连接异常", "Error"), figureClass: "is-error", tone: "error" };
        }
        return {
          dot: "amber",
          badgeClass: "badge-warning",
          label: d.frame_stale ? bi("画面中断", "Stream Stalled") : trState(d.state, d.state_label),
          figureClass: "is-warn",
          tone: "warn",
        };
      }

      function renderRecentAddresses() {
        var phones = (PVL.store && Array.isArray(PVL.store.recentPhones)) ? PVL.store.recentPhones.slice() : [];
        if (PVL.store && PVL.store.lastPhoneAddress && phones.indexOf(PVL.store.lastPhoneAddress) === -1) {
          phones.unshift(PVL.store.lastPhoneAddress);
        }
        var ctrl = PVL.store && PVL.store.lastControllerAddress;
        var html = "";
        phones.forEach(function (addr) {
          html += '<button class="dev-addr-chip" type="button" data-fill-phone="' + esc(addr) + '">' +
            ico("smartphone", 12) + " " + esc(addr) + "</button>";
        });
        if (ctrl) {
          html += '<button class="dev-addr-chip" type="button" data-fill-ctrl="' + esc(ctrl) + '">' +
            ico("plug", 12) + " " + esc(ctrl) + ":8081</button>";
        }
        if (!html) {
          html = '<span class="field-hint">' + esc(bi("暂无历史设备记录。成功连接后将自动保存在本机浏览器。", "No saved addresses yet. Successful connections are remembered locally in this browser.")) + "</span>";
        }
        recentChips.innerHTML = html;
      }

      function renderNodeList() {
        var d = state.device;
        var h = state.hardware;
        var e = state.env;
        var pm = phoneStatusMeta();

        var onlineCount = (state.health ? 1 : 0) + (d && d.connected ? 1 : 0) + (h && h.connected ? 1 : 0);
        onlineSummary.textContent = bi("在线 ", "Online ") + onlineCount + " / 3";

        var nodes = [
          {
            id: "phone",
            kind: "vision",
            icon: "smartphone",
            name: (d && d.connected && d.device) ? d.device : bi("Android 旧手机终端", "Android Vision Phone"),
            sub: (d && d.connected) ? bi("真实手机 · MJPEG 视频源", "Physical phone · MJPEG source") : bi("真实手机（当前离线）", "Physical phone (offline)"),
            dot: pm.dot,
            badgeClass: pm.badgeClass,
            badgeText: pm.label,
            endpoint: (d && d.connected) ? (d.host + ":" + d.port) : "HTTP :8080",
            telemetry: (d && d.connected)
              ? ((d.width && d.height ? (d.width + "×" + d.height) : "—") + " · " +
                 (d.receive_fps !== null && d.receive_fps !== undefined ? (d.receive_fps + " fps") : bi("— 未采集", "— Not collected")))
              : bi("— 未采集", "— Not collected"),
            actionHref: "#/lab",
            actionLabel: bi("视觉实验", "Vision Lab"),
          },
          {
            id: "controller",
            kind: "hardware",
            icon: "plug",
            name: (h && h.connected && h.simulated) ? bi("软件模拟控制器", "Simulated Controller") : bi("ESP32 硬件控制器", "ESP32 Hardware Controller"),
            sub: (h && h.connected && h.simulated) ? bi("软件模拟设备 · 无真实硬件", "Software simulator · No physical hardware") : (bi("真实控制器 · 目标 ", "Real controller · Target ") + ((h && h.target) || "led0")),
            dot: h && h.connected ? (h.simulated ? "amber" : "green") : "",
            badgeClass: h && h.connected ? (h.simulated ? "badge-warning" : "badge-success") : "badge-neutral",
            badgeText: h && h.connected ? (h.simulated ? bi("软件模拟", "Simulated") : bi("真实控制器", "Real Controller")) : bi("离线", "Offline"),
            endpoint: (h && h.connected) ? (h.simulated ? "simulated" : (h.host + ":" + h.port)) : "HTTP :8081",
            telemetry: h && h.connected
              ? (h.led_state_known ? (h.led_on ? bi("LED 已点亮", "LED On") : bi("LED 已熄灭", "LED Off")) : bi("LED 状态未知", "LED Unknown"))
              : bi("— 未采集", "— Not collected"),
            actionHref: "#/hardware",
            actionLabel: bi("硬件联动", "Hardware"),
          },
          {
            id: "host",
            kind: "compute",
            icon: "server",
            name: bi("本地计算主机", "Local Compute Host"),
            sub: bi("OpenCV 视觉处理 · 数据集与训练服务", "OpenCV pipeline · Datasets & training service"),
            dot: state.health ? "green" : "amber",
            badgeClass: state.health ? "badge-success" : "badge-warning",
            badgeText: state.health ? bi("主机在线", "Host Online") : bi("探测中", "Probing"),
            endpoint: "127.0.0.1",
            telemetry: e
              ? (e.ready ? ("TF " + (e.tensorflow_version || "") + (e.gpu ? " · GPU" : " · CPU")) : bi("未安装 TF · CPU", "No TF · CPU"))
              : bi("检测中…", "Checking…"),
            actionHref: "#/train",
            actionLabel: bi("训练环境", "Training"),
          },
        ];

        var visible = nodes.filter(function (n) {
          return filterKind === "all" || n.kind === filterKind;
        });

        listBody.innerHTML = visible.map(function (n) {
          var isSel = n.id === selectedNode;
          return '<div class="dev-node-row' + (isSel ? " is-selected" : "") + '" role="option" ' +
            'aria-selected="' + String(isSel) + '" tabindex="0" data-node="' + n.id + '">' +
            '<div class="dev-node-identity">' +
              '<span class="dev-node-glyph">' + ico(n.icon, 16) + "</span>" +
              '<div style="min-width:0">' +
                '<div class="dev-node-name"><span>' + esc(n.name) + "</span></div>" +
                '<div class="dev-node-sub">' + esc(n.sub) + "</div>" +
              "</div>" +
            "</div>" +
            '<div><span class="badge ' + n.badgeClass + '">' +
              '<span class="status-dot' + (n.dot ? " status-dot--" + n.dot : "") + '"></span> ' +
              esc(n.badgeText) + "</span></div>" +
            '<div class="dev-cell-mono">' + esc(n.endpoint) + "</div>" +
            '<div class="dev-cell-mono" style="color:var(--text-secondary)">' + esc(n.telemetry) + "</div>" +
            '<div style="text-align:right"><a class="btn btn-ghost btn-xs" href="' + n.actionHref + '">' + esc(n.actionLabel) + "</a></div>" +
          "</div>";
        }).join("");
      }

      function renderInspector(force) {
        if (!force && inspector.contains(document.activeElement) &&
            /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
          patchLiveTelemetryOnly();
          return;
        }
        if (selectedNode === "phone") renderPhoneInspector();
        else if (selectedNode === "controller") renderControllerInspector();
        else renderHostInspector();
      }

      function renderPhoneInspector() {
        var d = state.device || { connected: false };
        var pm = phoneStatusMeta();
        var saved = String((PVL.store && PVL.store.lastPhoneAddress) || "").split(":");
        var hostVal = (d.connected && d.host) ? d.host : (saved[0] || "");
        var portVal = (d.connected && d.port) ? String(d.port) : (saved[1] || "8080");
        var resText = (d.connected && d.width && d.height) ? (d.width + " × " + d.height) : null;
        var jpegKb = d.connected ? formatKb(d.average_jpeg_bytes) : null;
        var unavail = bi("未采集", "Not collected");

        inspector.innerHTML =
          '<div class="dev-blueprint-hero">' +
            '<div class="dev-blueprint-figure ' + pm.figureClass + '">' + bp("phone", pm.tone) + "</div>" +
            '<div class="dev-inspector__title-wrap">' +
              '<div class="row row--between">' +
                '<h2 class="dev-inspector__title truncate">' + esc(d.connected ? (d.device || bi("Android 终端", "Android Device")) : bi("Android 旧手机", "Repurposed Android Phone")) + "</h2>" +
                '<span class="badge ' + pm.badgeClass + '" id="insp-phone-badge">' + esc(pm.label) + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(d.connected ? ("http://" + d.host + ":" + d.port + "/stream") : bi("离线 · 局域网 MJPEG over HTTP", "Offline · LAN MJPEG over HTTP")) + "</span>" +
              '<div class="actions" style="margin-top:4px">' +
                '<a class="btn btn-secondary btn-xs" href="#/lab">' + ico("eye", 12) + " " + esc(bi("视觉实验室", "Vision Lab")) + "</a>" +
                (d.connected && d.stream_url
                  ? '<button class="btn btn-ghost btn-xs" type="button" id="insp-copy-url">' + ico("copy", 12) + " " + esc(bi("复制流地址", "Copy Stream URL")) + "</button>"
                  : "") +
              "</div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("连接控制", "Connection Controls")) + '</span><span class="mono">LAN :8080</span></div>' +
            '<form class="stack stack--sm" id="insp-phone-form" novalidate>' +
              '<div class="wb-quick-form__row">' +
                '<div class="field">' +
                  '<label class="field-label" for="insp-phone-host">' + esc(bi("手机局域网 IP", "Phone LAN IP")) + "</label>" +
                  '<input class="field-input mono" id="insp-phone-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.1.24" value="' + esc(hostVal) + '">' +
                "</div>" +
                '<div class="field">' +
                  '<label class="field-label" for="insp-phone-port">' + esc(bi("端口", "Port")) + "</label>" +
                  '<input class="field-input mono" id="insp-phone-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(portVal) + '">' +
                "</div>" +
              "</div>" +
              '<div class="actions">' +
                '<button class="btn btn-primary btn-sm" type="submit" id="insp-phone-connect">' + esc(d.connected ? bi("重新连接", "Reconnect") : bi("连接设备", "Connect")) + "</button>" +
                '<button class="btn btn-secondary btn-sm" type="button" id="insp-phone-reconnect"' + (d.connected ? "" : " disabled") + ">" + esc(bi("重连", "Retry")) + "</button>" +
                '<button class="btn btn-danger btn-sm" type="button" id="insp-phone-disconnect"' + (d.connected ? "" : " disabled") + ">" + esc(bi("断开", "Disconnect")) + "</button>" +
              "</div>" +
              '<div class="banner banner-danger" id="insp-phone-err"' + (d.last_error ? "" : " hidden") + ">" +
                (d.last_error ? ("<strong>" + esc(bi("最近错误", "Last Error")) + "</strong><span>" + esc(d.last_error) + "</span>") : "") +
              "</div>" +
            "</form>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("实时链路参数", "Live Stream Telemetry")) + '</span><span class="mono" id="insp-frame-age">' +
              esc(d.connected ? (bi("帧龄 ", "Age ") + String(d.frame_age_seconds || 0) + "s") : bi("离线", "Offline")) + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row" title="' + esc(bi("口径：手机 /ping 自报采集帧率", "Scope: capture FPS reported by phone /ping")) + '"><span class="dev-param-row__k">' + esc(bi("手机采集帧率", "Phone Capture FPS")) + '</span><span class="dev-param-row__v" id="insp-m-pfps">' + PVL.metricValue(d.connected ? d.phone_fps : null, " fps", unavail) + "</span></div>" +
              '<div class="dev-param-row" title="' + esc(bi("口径：主机每秒成功解析帧数", "Scope: frames decoded per second on host")) + '"><span class="dev-param-row__k">' + esc(bi("主机接收帧率", "Host Receive FPS")) + '</span><span class="dev-param-row__v" id="insp-m-rfps">' + PVL.metricValue(d.connected ? d.receive_fps : null, " fps", unavail) + "</span></div>" +
              '<div class="dev-param-row" title="' + esc(bi("口径：分辨率（手机自报）", "Scope: resolution reported by phone")) + '"><span class="dev-param-row__k">' + esc(bi("画面分辨率", "Resolution")) + '</span><span class="dev-param-row__v" id="insp-m-res">' + PVL.metricValue(resText, "", unavail) + "</span></div>" +
              '<div class="dev-param-row" title="' + esc(bi("口径：下行 MJPEG 实时带宽与帧体积", "Scope: incoming MJPEG bandwidth and average frame size")) + '"><span class="dev-param-row__k">' + esc(bi("下行带宽 / 平均帧", "Bandwidth / Avg Frame")) + '</span><span class="dev-param-row__v" id="insp-m-bw">' +
                (d.connected && d.bandwidth_mbps !== null ? (PVL.metricValue(d.bandwidth_mbps, " Mbps", unavail) + (jpegKb !== null ? (" · " + jpegKb + " KB") : "")) : PVL.metricValue(null, "", unavail)) + "</span></div>" +
              '<div class="dev-param-row" title="' + esc(bi("口径：估算丢帧与解码失败帧", "Scope: dropped stale frames and malformed frames")) + '"><span class="dev-param-row__k">' + esc(bi("丢帧 / 无效帧", "Dropped / Invalid")) + '</span><span class="dev-param-row__v" id="insp-m-drop">' +
                (d.connected && d.dropped_frames !== null ? (esc(String(d.dropped_frames)) + " / " + esc(String(d.invalid_frames || 0)) + " " + esc(bi("帧", "frames"))) : PVL.metricValue(null, "", unavail)) + "</span></div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("端侧运行规格与诚实边界", "On-Device Specs & Honest Boundaries")) + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("推理运行时", "Inference Runtime")) + '</span><span class="dev-param-row__v">' + esc(bi("TFLite 2.16.1 (CPU 默认)", "TFLite 2.16.1 (CPU default)")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("兼容系统", "OS Compatibility")) + '</span><span class="dev-param-row__v">Android 5.0+ (minSdk 21)</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("端侧推理遥测", "Mobile Inference Telemetry")) + '</span><span class="dev-param-row__v"><span class="metric-unavailable">— ' + esc(bi("未接入", "Not connected")) + "</span></span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("功耗 / 温度", "Power / Thermals")) + '</span><span class="dev-param-row__v"><span class="metric-unavailable">' + esc(bi("不支持", "Unsupported")) + "</span></span></div>" +
            "</div>" +
            '<div class="dev-note-line">' +
              bi(
                "推流连接成功仅代表局域网视频通道就绪，<strong>不等同于端侧推理可用</strong>。离线推理需在手机 App 中手动导入已导出的 .pvlmodel.zip 模型包。",
                "An active video stream only confirms LAN camera delivery—<strong>it does not imply on-device inference is configured</strong>. Offline inference requires manually importing an exported .pvlmodel.zip bundle inside the Android app."
              ) + "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("接入检查", "Setup Checklist")) + "</span></div>" +
            '<ol class="dev-checklist">' +
              '<li class="' + (d.connected ? "is-done" : "") + '"><span class="dev-checklist__num">1</span><span>' + esc(bi("旧手机与电脑接入同一局域网 Wi-Fi（关闭 AP 隔离）。", "Join both phone and computer to the same LAN Wi-Fi (disable AP isolation).")) + "</span></li>" +
              '<li class="' + (d.connected ? "is-done" : "") + '"><span class="dev-checklist__num">2</span><span>' + esc(bi("在手机 App 点击“开始推流”，记下界面显示的 IP 与端口。", "Tap Start Streaming in the Android app and note the displayed IP and port.")) + "</span></li>" +
              '<li class="' + (d.connected && d.state === "Streaming" ? "is-done" : "") + '"><span class="dev-checklist__num">3</span><span>' + esc(bi("输入上方 IP 点击连接，通过 /ping 握手后即开始拉流。", "Enter the IP above and click Connect; streaming starts once /ping succeeds.")) + "</span></li>" +
            "</ol>" +
          "</div>";

        bindPhoneInspectorEvents();
      }

      function patchLiveTelemetryOnly() {
        if (selectedNode !== "phone") return;
        var d = state.device || { connected: false };
        var resText = (d.connected && d.width && d.height) ? (d.width + " × " + d.height) : null;
        var jpegKb = d.connected ? formatKb(d.average_jpeg_bytes) : null;
        var unavail = bi("未采集", "Not collected");
        var set = function (id, html) {
          var node = inspector.querySelector("#" + id);
          if (node) node.innerHTML = html;
        };
        set("insp-m-pfps", PVL.metricValue(d.connected ? d.phone_fps : null, " fps", unavail));
        set("insp-m-rfps", PVL.metricValue(d.connected ? d.receive_fps : null, " fps", unavail));
        set("insp-m-res", PVL.metricValue(resText, "", unavail));
        set("insp-m-bw", (d.connected && d.bandwidth_mbps !== null)
          ? (PVL.metricValue(d.bandwidth_mbps, " Mbps", unavail) + (jpegKb !== null ? (" · " + jpegKb + " KB") : ""))
          : PVL.metricValue(null, "", unavail));
        set("insp-m-drop", (d.connected && d.dropped_frames !== null)
          ? (esc(String(d.dropped_frames)) + " / " + esc(String(d.invalid_frames || 0)) + " " + esc(bi("帧", "frames")))
          : PVL.metricValue(null, "", unavail));
        var ageEl = inspector.querySelector("#insp-frame-age");
        if (ageEl) ageEl.textContent = d.connected ? (bi("帧龄 ", "Age ") + String(d.frame_age_seconds || 0) + "s") : bi("离线", "Offline");
      }

      function bindPhoneInspectorEvents() {
        var form = inspector.querySelector("#insp-phone-form");
        var hostEl = inspector.querySelector("#insp-phone-host");
        var portEl = inspector.querySelector("#insp-phone-port");
        var connBtn = inspector.querySelector("#insp-phone-connect");
        var reconnBtn = inspector.querySelector("#insp-phone-reconnect");
        var discBtn = inspector.querySelector("#insp-phone-disconnect");
        var errBox = inspector.querySelector("#insp-phone-err");
        var copyUrlBtn = inspector.querySelector("#insp-copy-url");

        if (copyUrlBtn) {
          copyUrlBtn.addEventListener("click", function () {
            if (state.device && state.device.stream_url && PVL.copyText) {
              PVL.copyText(state.device.stream_url, bi("MJPEG 流地址已复制", "MJPEG stream URL copied"));
            }
          });
        }

        if (form) {
          form.addEventListener("submit", async function (event) {
            event.preventDefault();
            var host = hostEl.value.trim();
            var port = parseInt(portEl.value.trim() || "8080", 10);
            errBox.hidden = true;
            if (!host) {
              errBox.hidden = false;
              errBox.innerHTML = "<strong>" + esc(bi("缺少地址", "Missing Address")) + "</strong><span>" + esc(bi("请输入手机局域网 IP 地址。", "Please enter the phone's LAN IP address.")) + "</span>";
              hostEl.focus();
              return;
            }
            if (!(port >= 1 && port <= 65535)) {
              errBox.hidden = false;
              errBox.innerHTML = "<strong>" + esc(bi("端口无效", "Invalid Port")) + "</strong><span>" + esc(bi("端口必须在 1–65535 之间。", "Port must be between 1 and 65535.")) + "</span>";
              portEl.focus();
              return;
            }
            connBtn.disabled = true;
            connBtn.textContent = bi("握手中…", "Connecting…");
            try {
              state.device = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
              if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
              if (PVL.log) PVL.log("ok", "device", bi("已连接 Android 终端 ", "Connected Android device ") + host + ":" + port);
              PVL.toast(bi("已连接 ", "Connected ") + host + ":" + port, "success");
              PVL.refreshGlobalStatus();
              renderRecentAddresses();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              var info = PVL.describeError(error);
              errBox.hidden = false;
              errBox.innerHTML = "<strong>" + esc(bi("连接失败", "Connection Failed")) + "</strong><span>" + esc(info.message) + "</span>" +
                (info.hint ? "<span>" + esc(info.hint) + "</span>" : "");
              if (PVL.log) PVL.log("error", "device", bi("连接手机失败: ", "Phone connect failed: ") + info.message);
              PVL.toast(bi("连接失败：", "Connection failed: ") + info.message, "danger");
              connBtn.disabled = false;
              connBtn.textContent = state.device && state.device.connected ? bi("重新连接", "Reconnect") : bi("连接设备", "Connect");
            }
          });
        }

        if (reconnBtn) {
          reconnBtn.addEventListener("click", async function () {
            reconnBtn.disabled = true;
            try {
              state.device = await PVL.api("/api/device/reconnect", { method: "POST", body: {} });
              if (PVL.log) PVL.log("info", "device", bi("已请求重新连接手机推流", "Requested phone stream reconnect"));
              PVL.toast(bi("已发起重连", "Reconnect initiated"), "info");
              PVL.refreshGlobalStatus();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast(bi("重连失败：", "Reconnect failed: ") + PVL.describeError(error).message, "danger");
              reconnBtn.disabled = false;
            }
          });
        }

        if (discBtn) {
          discBtn.addEventListener("click", async function () {
            try {
              await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
              state.device = { connected: false, state: "disconnected", state_label: "未连接" };
              if (PVL.log) PVL.log("info", "device", bi("已断开手机连接", "Disconnected phone"));
              PVL.toast(bi("已断开连接", "Disconnected"), "info");
              PVL.refreshGlobalStatus();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast(bi("断开失败：", "Disconnect failed: ") + PVL.describeError(error).message, "danger");
            }
          });
        }
      }

      function renderControllerInspector() {
        var h = state.hardware || { connected: false };
        var isSim = Boolean(h.connected && h.simulated);
        var hostVal = (h.connected && !h.simulated && h.host) ? h.host : ((PVL.store && PVL.store.lastControllerAddress) || "");
        var portVal = (h.connected && h.port) ? String(h.port) : "8081";

        inspector.innerHTML =
          '<div class="dev-blueprint-hero">' +
            '<div class="dev-blueprint-figure ' + (isSim ? "is-sim" : (h.connected ? "is-online" : "")) + '">' +
              bp(isSim ? "simulated" : "esp32", isSim ? "warn" : (h.connected ? "online" : "idle")) +
            "</div>" +
            '<div class="dev-inspector__title-wrap">' +
              '<div class="row row--between">' +
                '<h2 class="dev-inspector__title">' + esc(isSim ? bi("软件模拟控制器", "Simulated Controller") : bi("ESP32 控制器", "ESP32 Controller")) + "</h2>" +
                '<span class="badge ' + (h.connected ? (isSim ? "badge-warning" : "badge-success") : "badge-neutral") + '">' +
                  esc(h.connected ? (isSim ? bi("软件模拟", "Simulated") : bi("真实控制器", "Real Controller")) : bi("离线", "Offline")) + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(h.connected ? (isSim ? bi("SimulatedDevice · 无真实硬件", "SimulatedDevice · No hardware") : (h.host + ":" + h.port)) : bi("离线 · HTTP :8081", "Offline · HTTP :8081")) + "</span>" +
              '<div class="actions" style="margin-top:4px">' +
                '<a class="btn btn-secondary btn-xs" href="#/hardware">' + ico("plug", 12) + " " + esc(bi("硬件联动台", "Hardware Console")) + "</a>" +
              "</div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("连接控制", "Connection Controls")) + "</span></div>" +
            '<form class="stack stack--sm" id="insp-hw-form" novalidate>' +
              '<div class="wb-quick-form__row">' +
                '<div class="field">' +
                  '<label class="field-label" for="insp-hw-host">' + esc(bi("控制器 IP", "Controller IP")) + "</label>" +
                  '<input class="field-input mono" id="insp-hw-host" type="text" placeholder="192.168.1.50" value="' + esc(hostVal) + '"' + (h.connected ? " disabled" : "") + ">" +
                "</div>" +
                '<div class="field">' +
                  '<label class="field-label" for="insp-hw-port">' + esc(bi("端口", "Port")) + "</label>" +
                  '<input class="field-input mono" id="insp-hw-port" type="number" value="' + esc(portVal) + '"' + (h.connected ? " disabled" : "") + ">" +
                "</div>" +
              "</div>" +
              '<label class="field-check">' +
                '<input type="checkbox" id="insp-hw-sim"' + (isSim ? " checked" : "") + (h.connected ? " disabled" : "") + ">" +
                "<span>" + esc(bi("软件模拟模式（仅演练命令四态，不驱动物理 LED）", "Software simulation mode (4-state practice only, no physical LED)")) + "</span>" +
              "</label>" +
              '<div class="actions">' +
                '<button class="btn btn-primary btn-sm" type="submit" id="insp-hw-connect"' + (h.connected ? " disabled" : "") + ">" + esc(bi("连接控制器", "Connect Controller")) + "</button>" +
                '<button class="btn btn-danger btn-sm" type="button" id="insp-hw-disconnect"' + (h.connected ? "" : " disabled") + ">" + esc(bi("断开", "Disconnect")) + "</button>" +
              "</div>" +
            "</form>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("执行器状态与诚实边界", "Actuator Status & Boundaries")) + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("设备类型", "Device Kind")) + '</span><span class="dev-param-row__v">' + esc(h.connected ? (isSim ? bi("软件模拟（非真机）", "Software Simulator") : bi("真实 ESP32", "Physical ESP32")) : bi("离线", "Offline")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("目标通道", "Target Channel")) + '</span><span class="dev-param-row__v">' + esc(h.target || "led0") + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("LED 确认状态", "Confirmed LED State")) + '</span><span class="dev-param-row__v">' +
                (h.connected ? esc(h.led_state_known ? (h.led_on ? bi("已点亮", "On") : bi("已熄灭", "Off")) : bi("未知（需目视确认）", "Unknown (verify visually)")) : '<span class="metric-unavailable">— ' + esc(bi("未采集", "Not collected")) + "</span>") + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("最近验证", "Last Verified")) + '</span><span class="dev-param-row__v">' + esc(h.verified_at || bi("未验证", "Unverified")) + "</span></div>" +
            "</div>" +
            '<div class="dev-note-line">' + esc(bi("ESP32 LED 固件仅回执 received，不保证物理发光；自动联动规则仅在手机端执行。", "ESP32 LED firmware acknowledges 'received' only and cannot confirm physical light; automated rules execute solely on the phone.")) + "</div>" +
          "</div>";

        var form = inspector.querySelector("#insp-hw-form");
        var discBtn = inspector.querySelector("#insp-hw-disconnect");
        if (form) {
          form.addEventListener("submit", async function (event) {
            event.preventDefault();
            var host = inspector.querySelector("#insp-hw-host").value.trim();
            var port = parseInt(inspector.querySelector("#insp-hw-port").value || "8081", 10);
            var sim = inspector.querySelector("#insp-hw-sim").checked;
            if (!sim && !host) {
              PVL.toast(bi("请填写控制器 IP 或勾选软件模拟模式", "Enter controller IP or enable simulation mode"), "warning");
              return;
            }
            try {
              state.hardware = await PVL.api("/api/hardware/connect", { method: "POST", body: { host: host, port: port, simulated: sim } });
              if (host) {
                PVL.store.lastControllerAddress = host;
                PVL.saveStore();
              }
              if (PVL.log) PVL.log("ok", "hardware", sim ? bi("已连接软件模拟控制器", "Connected simulated controller") : (bi("已连接 ESP32 ", "Connected ESP32 ") + host + ":" + port));
              PVL.toast(sim ? bi("已连接软件模拟设备", "Connected simulated device") : bi("已连接 ESP32 控制器", "Connected ESP32 controller"), "success");
              renderRecentAddresses();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast(bi("连接失败：", "Connection failed: ") + PVL.describeError(error).message, "danger");
            }
          });
        }
        if (discBtn) {
          discBtn.addEventListener("click", async function () {
            try {
              state.hardware = await PVL.api("/api/hardware/disconnect", { method: "POST" });
              if (PVL.log) PVL.log("info", "hardware", bi("已断开硬件控制器", "Disconnected hardware controller"));
              PVL.toast(bi("已断开控制器", "Controller disconnected"), "info");
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast(bi("断开失败：", "Disconnect failed: ") + PVL.describeError(error).message, "danger");
            }
          });
        }
      }

      function renderHostInspector() {
        var e = state.env;
        inspector.innerHTML =
          '<div class="dev-blueprint-hero">' +
            '<div class="dev-blueprint-figure ' + (state.health ? "is-online" : "") + '">' + bp("host", state.health ? "online" : "idle") + "</div>" +
            '<div class="dev-inspector__title-wrap">' +
              '<div class="row row--between">' +
                '<h2 class="dev-inspector__title">' + esc(bi("本地计算主机", "Local Compute Host")) + "</h2>" +
                '<span class="badge ' + (state.health ? "badge-success" : "badge-warning") + '">' + esc(state.health ? bi("在线", "Online") : bi("探测中", "Probing")) + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(bi("127.0.0.1 · 仅本机回环访问", "127.0.0.1 · Local loopback only")) + "</span>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("运行环境与训练依赖", "Runtime & Training Dependencies")) + "</span>" +
              '<button class="btn btn-ghost btn-xs" type="button" id="insp-recheck-env">' + ico("refresh", 12) + " " + esc(bi("重新检测", "Re-check")) + "</button></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">OpenCV / NumPy</span><span class="dev-param-row__v" style="color:var(--status-green)">' + esc(bi("内置可用", "Ready")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">TensorFlow</span><span class="dev-param-row__v">' +
                (e ? (e.tensorflow ? esc(e.tensorflow_version || bi("已安装", "Installed")) : '<span style="color:var(--status-amber)">' + esc(bi("未安装", "Not installed")) + "</span>") : esc(bi("检测中…", "Checking…"))) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("可用 GPU", "Available GPU")) + '</span><span class="dev-param-row__v">' +
                (e ? (e.gpu ? esc((e.gpu_devices || []).join(", ")) : esc(bi("未检测到（使用 CPU）", "None detected (CPU mode)"))) : esc(bi("检测中…", "Checking…"))) + "</span></div>" +
            "</div>" +
            (e && e.reason ? '<p class="field-hint">' + esc(e.reason) + "</p>" : "") +
            (e && !e.ready && e.fix_command
              ? '<div class="banner banner-warning"><strong>' + esc(bi("安装可选训练依赖", "Install Optional Training Dependencies")) + "</strong>" +
                  '<div class="log-console" style="margin-top:4px">' + esc(e.fix_command) + "</div>" +
                  '<div class="banner-actions"><button class="btn btn-secondary btn-xs" type="button" id="insp-copy-fix">' + esc(bi("复制安装命令", "Copy Install Command")) + "</button></div>" +
                "</div>"
              : "") +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>' + esc(bi("安全与数据边界", "Security & Data Boundaries")) + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("Host / Origin 保护", "Host / Origin Guard")) + '</span><span class="dev-param-row__v">' + esc(bi("已启用", "Enabled")) + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("本地数据目录", "Local Data Folder")) + '</span><span class="dev-param-row__v">%LOCALAPPDATA%\\PhoneVisionLab</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("云端与遥测", "Cloud & Telemetry")) + '</span><span class="dev-param-row__v">' + esc(bi("无账号 · 零上报", "No accounts · Zero telemetry")) + "</span></div>" +
            "</div>" +
          "</div>";

        var recheckBtn = inspector.querySelector("#insp-recheck-env");
        if (recheckBtn) {
          recheckBtn.addEventListener("click", async function () {
            recheckBtn.disabled = true;
            try {
              state.env = await PVL.api("/api/train/environment/recheck", { method: "POST" });
              if (PVL.log) PVL.log("info", "host", bi("已重新检测本地训练环境", "Re-checked local training runtime"));
              PVL.toast(bi("环境检测已更新", "Environment check updated"), "info");
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast(bi("重新检测失败：", "Re-check failed: ") + PVL.describeError(error).message, "danger");
              recheckBtn.disabled = false;
            }
          });
        }
        var copyFix = inspector.querySelector("#insp-copy-fix");
        if (copyFix && e && e.fix_command) {
          copyFix.addEventListener("click", function () {
            if (PVL.copyText) PVL.copyText(e.fix_command, bi("安装命令已复制", "Install command copied"));
          });
        }
      }

      function pollAll(forceInspector) {
        if (disposed || pollInFlight) return;
        pollInFlight = true;
        Promise.all([
          PVL.api("/api/device/status").then(function (r) { state.device = r; }).catch(function () {}),
          PVL.api("/api/hardware/status").then(function (r) { state.hardware = r; }).catch(function () {}),
          PVL.api("/api/health").then(function (r) { state.health = r; }).catch(function () { state.health = null; }),
        ]).then(function () {
          pollInFlight = false;
          if (disposed) return;
          renderNodeList();
          renderInspector(Boolean(forceInspector));
        }, function () {
          pollInFlight = false;
        });

        if (state.env === null) {
          PVL.api("/api/train/environment").then(function (r) {
            state.env = r;
            if (disposed) return;
            renderNodeList();
            if (selectedNode === "host") renderInspector(true);
          }).catch(function () {});
        }
      }

      filterSeg.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-filter]");
        if (!btn) return;
        filterKind = btn.getAttribute("data-filter");
        filterSeg.querySelectorAll("button").forEach(function (b) {
          var active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        renderNodeList();
      });

      listBody.addEventListener("click", function (event) {
        if (event.target.closest("a")) return;
        var row = event.target.closest("[data-node]");
        if (!row) return;
        selectedNode = row.getAttribute("data-node");
        if (inspectorCollapsed) {
          inspectorCollapsed = false;
          inspector.classList.remove("is-collapsed");
          inspectorToggle.classList.add("is-active");
          inspectorToggle.setAttribute("aria-pressed", "true");
        }
        renderNodeList();
        renderInspector(true);
      });

      listBody.addEventListener("keydown", function (event) {
        var order = ["phone", "controller", "host"];
        var idx = order.indexOf(selectedNode);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          selectedNode = order[(idx + 1) % order.length];
          renderNodeList();
          renderInspector(true);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          selectedNode = order[(idx - 1 + order.length) % order.length];
          renderNodeList();
          renderInspector(true);
        }
      });

      listBody.addEventListener("contextmenu", function (event) {
        var row = event.target.closest("[data-node]");
        if (!row || !PVL.showContextMenu) return;
        event.preventDefault();
        var id = row.getAttribute("data-node");
        selectedNode = id;
        renderNodeList();
        renderInspector(true);

        if (id === "phone") {
          var conn = Boolean(state.device && state.device.connected);
          PVL.showContextMenu(event.clientX, event.clientY, [
            { label: bi("打开视觉实验室", "Open Vision Lab"), shortcut: "G L", action: function () { location.hash = "#/lab"; } },
            { label: bi("进入性能采样", "Open Performance"), shortcut: "G P", action: function () { location.hash = "#/performance"; } },
            { sep: true },
            { label: bi("复制设备地址", "Copy Device Address"), disabled: !conn, action: function () { if (conn && PVL.copyText) PVL.copyText(state.device.host + ":" + state.device.port); } },
            { label: bi("断开连接", "Disconnect"), danger: true, disabled: !conn, action: function () { var b = inspector.querySelector("#insp-phone-disconnect"); if (b) b.click(); } },
          ]);
        } else if (id === "controller") {
          PVL.showContextMenu(event.clientX, event.clientY, [
            { label: bi("打开硬件联动台", "Open Hardware Control"), shortcut: "G H", action: function () { location.hash = "#/hardware"; } },
          ]);
        } else {
          PVL.showContextMenu(event.clientX, event.clientY, [
            { label: bi("重新检测训练环境", "Re-check Training Runtime"), action: function () { var b = inspector.querySelector("#insp-recheck-env"); if (b) b.click(); } },
            { label: bi("关于与能力清单", "About & Capabilities"), action: function () { location.hash = "#/about"; } },
          ]);
        }
      });

      recentChips.addEventListener("click", function (event) {
        var phoneChip = event.target.closest("[data-fill-phone]");
        if (phoneChip) {
          var parts = phoneChip.getAttribute("data-fill-phone").split(":");
          selectedNode = "phone";
          renderNodeList();
          renderInspector(true);
          var hIn = inspector.querySelector("#insp-phone-host");
          var pIn = inspector.querySelector("#insp-phone-port");
          if (hIn) { hIn.value = parts[0] || ""; hIn.focus(); }
          if (pIn && parts[1]) pIn.value = parts[1];
          return;
        }
        var ctrlChip = event.target.closest("[data-fill-ctrl]");
        if (ctrlChip) {
          selectedNode = "controller";
          renderNodeList();
          renderInspector(true);
          var cIn = inspector.querySelector("#insp-hw-host");
          if (cIn) { cIn.value = ctrlChip.getAttribute("data-fill-ctrl") || ""; cIn.focus(); }
        }
      });

      refreshBtn.addEventListener("click", function () {
        pollAll(true);
        PVL.refreshGlobalStatus();
      });

      focusConnectBtn.addEventListener("click", function () {
        selectedNode = "phone";
        inspectorCollapsed = false;
        inspector.classList.remove("is-collapsed");
        inspectorToggle.classList.add("is-active");
        inspectorToggle.setAttribute("aria-pressed", "true");
        renderNodeList();
        renderInspector(true);
        var hostEl = inspector.querySelector("#insp-phone-host");
        if (hostEl) hostEl.focus();
      });

      inspectorToggle.addEventListener("click", function () {
        inspectorCollapsed = !inspectorCollapsed;
        inspector.classList.toggle("is-collapsed", inspectorCollapsed);
        inspectorToggle.classList.toggle("is-active", !inspectorCollapsed);
        inspectorToggle.setAttribute("aria-pressed", String(!inspectorCollapsed));
      });

      renderRecentAddresses();
      renderNodeList();
      renderInspector(true);
      pollAll(true);
      pollTimer = setInterval(function () { pollAll(false); }, POLL_MS);

      return function cleanup() {
        disposed = true;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      };
    },
  };
})();

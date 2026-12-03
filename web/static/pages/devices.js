/**
 * RePhone AI — 设备管理 (#/devices) · Phase 3.1 精修版
 *
 * 围绕“旧手机”作为核心边缘计算对象构建 Master-Detail 工作台：
 *   - 明确区分六类真实状态：真实手机 / 本地计算主机 / 真实 ESP32 控制器 /
 *     软件模拟设备 / 离线设备 / 尚未采集的指标；
 *   - 右侧检查器聚焦设备本体：精密硬件线框蓝图、设备标识、连接控制、紧凑参数表
 *     （弱化喧宾夺主的大遥测宫格），明确声明“连接成功不等同于端侧推理可用”；
 *   - 主动断开连接时立即清空过期遥测，杜绝残留。
 */
(function () {
  "use strict";

  var POLL_MS = 2500;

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
      var selectedNode = "phone"; // phone | controller | host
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
              '<div class="rp-segmented" id="dev-filter-seg" role="group" aria-label="按节点类型筛选">' +
                '<button type="button" data-filter="all" aria-pressed="true" class="is-active">全部节点</button>' +
                '<button type="button" data-filter="vision" aria-pressed="false">旧手机终端</button>' +
                '<button type="button" data-filter="hardware" aria-pressed="false">外部控制器</button>' +
                '<button type="button" data-filter="compute" aria-pressed="false">本地主机</button>' +
              "</div>" +
              '<span class="badge badge-neutral mono" id="dev-online-summary">检测中…</span>' +
            "</div>" +
            '<div class="dev-toolbar__right">' +
              '<button class="btn btn-secondary btn-sm" type="button" id="dev-refresh-btn">' + ico("refresh", 13) + " 刷新</button>" +
              '<button class="btn btn-primary btn-sm" type="button" id="dev-focus-connect-btn">' + ico("wifi", 13) + " 连接旧手机</button>" +
              '<button class="rp-icon-btn is-active" type="button" id="dev-inspector-toggle" title="折叠 / 展开右侧设备检查器" aria-pressed="true">' +
                ico("panelRight", 15) + "</button>" +
            "</div>" +
          "</div>" +

          '<div class="dev-split">' +
            '<div class="dev-master">' +
              '<div class="dev-list-head" aria-hidden="true">' +
                "<span>边缘节点</span><span>真实状态</span><span>端点协议</span><span>实时指标 / 环境</span><span style=\"text-align:right\">工作区</span>" +
              "</div>" +
              '<div id="dev-list-body" role="listbox" aria-label="设备节点列表"></div>' +

              '<div class="dev-subpanel">' +
                '<div class="dev-subpanel__title">最近连接记录（点击自动填入右侧连接区）</div>' +
                '<div class="dev-chip-row" id="dev-recent-chips"></div>' +
              "</div>" +

              '<div class="dev-topology">' +
                '<div class="dev-subpanel__title">软硬件协同角色与能力边界</div>' +
                '<div class="dev-topology__grid">' +
                  '<div class="dev-topology__item">' +
                    '<strong><span>Android 旧手机</span><span class="badge badge-neutral">传感器 / 端侧</span></strong>' +
                    "<p>推流模式通过 Camera2 + NanoHTTPD 提供局域网 MJPEG 流（:8080）；离线模式使用 TFLite 2.16.1（CPU 默认，Android 5.0+）。功耗、温度与端侧推理耗时未上报主机。</p>" +
                  "</div>" +
                  '<div class="dev-topology__item">' +
                    '<strong><span>本地计算主机</span><span class="badge badge-neutral">处理 / 训练</span></strong>' +
                    "<p>解析视频流执行 5 种 OpenCV 处理，管理本机数据集与 MobileNetV3Small 迁移学习及 TFLite 一致性校验。服务严格绑定 127.0.0.1，零云端遥测。</p>" +
                  "</div>" +
                  '<div class="dev-topology__item">' +
                    '<strong><span>ESP32 / 模拟设备</span><span class="badge badge-neutral">执行器 · :8081</span></strong>' +
                    "<p>真实控制器通过局域网 HTTP 接收 LED 指令并回传四态回执；软件模拟设备仅演练链路不驱动物理硬件。自动规则仅在手机端执行。</p>" +
                  "</div>" +
                "</div>" +
              "</div>" +
            "</div>" +

            '<aside class="dev-inspector" id="dev-inspector" aria-label="设备详情检查器"></aside>' +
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
          return { dot: "", badgeClass: "badge-neutral", label: "离线", figureClass: "", tone: "idle" };
        }
        if (d.state === "Streaming" && !d.frame_stale) {
          return { dot: "green", badgeClass: "badge-success", label: "真机 · 推流中", figureClass: "is-online", tone: "online" };
        }
        if (d.state === "Error") {
          return { dot: "red", badgeClass: "badge-danger", label: "连接异常", figureClass: "is-error", tone: "error" };
        }
        return {
          dot: "amber",
          badgeClass: "badge-warning",
          label: d.frame_stale ? "画面中断" : (d.state_label || d.state),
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
          html = '<span class="field-hint">暂无历史设备记录。成功连接后将自动保存在本机浏览器。</span>';
        }
        recentChips.innerHTML = html;
      }

      function renderNodeList() {
        var d = state.device;
        var h = state.hardware;
        var e = state.env;
        var pm = phoneStatusMeta();

        var onlineCount = (state.health ? 1 : 0) + (d && d.connected ? 1 : 0) + (h && h.connected ? 1 : 0);
        onlineSummary.textContent = "在线 " + onlineCount + " / 3";

        var nodes = [
          {
            id: "phone",
            kind: "vision",
            icon: "smartphone",
            name: (d && d.connected && d.device) ? d.device : "Android 旧手机终端",
            sub: (d && d.connected) ? "真实手机 · MJPEG 视频源" : "真实手机（当前离线）",
            dot: pm.dot,
            badgeClass: pm.badgeClass,
            badgeText: pm.label,
            endpoint: (d && d.connected) ? (d.host + ":" + d.port) : "HTTP :8080",
            telemetry: (d && d.connected)
              ? ((d.width && d.height ? (d.width + "×" + d.height) : "—") + " · " +
                 (d.receive_fps !== null && d.receive_fps !== undefined ? (d.receive_fps + " fps") : "— 未采集"))
              : "— 未采集",
            actionHref: "#/lab",
            actionLabel: "视觉实验",
          },
          {
            id: "controller",
            kind: "hardware",
            icon: "plug",
            name: (h && h.connected && h.simulated) ? "软件模拟控制器" : "ESP32 硬件控制器",
            sub: (h && h.connected && h.simulated) ? "软件模拟设备 · 无真实硬件" : ("真实控制器 · 目标 " + ((h && h.target) || "led0")),
            dot: h && h.connected ? (h.simulated ? "amber" : "green") : "",
            badgeClass: h && h.connected ? (h.simulated ? "badge-warning" : "badge-success") : "badge-neutral",
            badgeText: h && h.connected ? (h.simulated ? "软件模拟" : "真实控制器") : "离线",
            endpoint: (h && h.connected) ? (h.simulated ? "simulated" : (h.host + ":" + h.port)) : "HTTP :8081",
            telemetry: h && h.connected
              ? (h.led_state_known ? (h.led_on ? "LED 已点亮" : "LED 已熄灭") : "LED 状态未知")
              : "— 未采集",
            actionHref: "#/hardware",
            actionLabel: "硬件联动",
          },
          {
            id: "host",
            kind: "compute",
            icon: "server",
            name: "本地计算主机",
            sub: "OpenCV 视觉处理 · 数据集与训练服务",
            dot: state.health ? "green" : "amber",
            badgeClass: state.health ? "badge-success" : "badge-warning",
            badgeText: state.health ? "主机在线" : "探测中",
            endpoint: "127.0.0.1",
            telemetry: e
              ? (e.ready ? ("TF " + (e.tensorflow_version || "") + (e.gpu ? " · GPU" : " · CPU")) : "未安装 TF · CPU")
              : "检测中…",
            actionHref: "#/train",
            actionLabel: "训练环境",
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

        inspector.innerHTML =
          '<div class="dev-blueprint-hero">' +
            '<div class="dev-blueprint-figure ' + pm.figureClass + '">' + bp("phone", pm.tone) + "</div>" +
            '<div class="dev-inspector__title-wrap">' +
              '<div class="row row--between">' +
                '<h2 class="dev-inspector__title truncate">' + esc(d.connected ? (d.device || "Android 终端") : "Android 旧手机") + "</h2>" +
                '<span class="badge ' + pm.badgeClass + '" id="insp-phone-badge">' + esc(pm.label) + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(d.connected ? ("http://" + d.host + ":" + d.port + "/stream") : "离线 · 局域网 MJPEG over HTTP") + "</span>" +
              '<div class="actions" style="margin-top:4px">' +
                '<a class="btn btn-secondary btn-xs" href="#/lab">' + ico("eye", 12) + " 视觉实验室</a>" +
                (d.connected && d.stream_url
                  ? '<button class="btn btn-ghost btn-xs" type="button" id="insp-copy-url">' + ico("copy", 12) + " 复制流地址</button>"
                  : "") +
              "</div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>连接控制</span><span class="mono">LAN :8080</span></div>' +
            '<form class="stack stack--sm" id="insp-phone-form" novalidate>' +
              '<div class="wb-quick-form__row">' +
                '<div class="field">' +
                  '<label class="field-label" for="insp-phone-host">手机局域网 IP</label>' +
                  '<input class="field-input mono" id="insp-phone-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.1.24" value="' + esc(hostVal) + '">' +
                "</div>" +
                '<div class="field">' +
                  '<label class="field-label" for="insp-phone-port">端口</label>' +
                  '<input class="field-input mono" id="insp-phone-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(portVal) + '">' +
                "</div>" +
              "</div>" +
              '<div class="actions">' +
                '<button class="btn btn-primary btn-sm" type="submit" id="insp-phone-connect">' + (d.connected ? "重新连接" : "连接设备") + "</button>" +
                '<button class="btn btn-secondary btn-sm" type="button" id="insp-phone-reconnect"' + (d.connected ? "" : " disabled") + ">重连</button>" +
                '<button class="btn btn-danger btn-sm" type="button" id="insp-phone-disconnect"' + (d.connected ? "" : " disabled") + ">断开</button>" +
              "</div>" +
              '<div class="banner banner-danger" id="insp-phone-err"' + (d.last_error ? "" : " hidden") + ">" +
                (d.last_error ? ("<strong>最近错误</strong><span>" + esc(d.last_error) + "</span>") : "") +
              "</div>" +
            "</form>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>实时链路参数</span><span class="mono" id="insp-frame-age">' +
              (d.connected ? ("帧龄 " + esc(String(d.frame_age_seconds || 0)) + "s") : "离线") + "</span></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row" title="口径：手机 /ping 自报采集帧率"><span class="dev-param-row__k">手机采集帧率</span><span class="dev-param-row__v" id="insp-m-pfps">' + PVL.metricValue(d.connected ? d.phone_fps : null, " fps", "未采集") + "</span></div>" +
              '<div class="dev-param-row" title="口径：主机每秒成功解析帧数"><span class="dev-param-row__k">主机接收帧率</span><span class="dev-param-row__v" id="insp-m-rfps">' + PVL.metricValue(d.connected ? d.receive_fps : null, " fps", "未采集") + "</span></div>" +
              '<div class="dev-param-row" title="口径：分辨率（手机自报）"><span class="dev-param-row__k">画面分辨率</span><span class="dev-param-row__v" id="insp-m-res">' + PVL.metricValue(resText, "", "未采集") + "</span></div>" +
              '<div class="dev-param-row" title="口径：下行 MJPEG 实时带宽与帧体积"><span class="dev-param-row__k">下行带宽 / 平均帧</span><span class="dev-param-row__v" id="insp-m-bw">' +
                (d.connected && d.bandwidth_mbps !== null ? (PVL.metricValue(d.bandwidth_mbps, " Mbps", "未采集") + (jpegKb !== null ? (" · " + jpegKb + " KB") : "")) : PVL.metricValue(null, "", "未采集")) + "</span></div>" +
              '<div class="dev-param-row" title="口径：估算丢帧与解码失败帧"><span class="dev-param-row__k">丢帧 / 无效帧</span><span class="dev-param-row__v" id="insp-m-drop">' +
                (d.connected && d.dropped_frames !== null ? (esc(String(d.dropped_frames)) + " / " + esc(String(d.invalid_frames || 0)) + " 帧") : PVL.metricValue(null, "", "未采集")) + "</span></div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>端侧运行规格与诚实边界</span></div>' +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">推理运行时</span><span class="dev-param-row__v">TFLite 2.16.1 (CPU 默认)</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">兼容系统</span><span class="dev-param-row__v">Android 5.0+ (minSdk 21)</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">端侧推理遥测</span><span class="dev-param-row__v"><span class="metric-unavailable">— 未接入</span></span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">功耗 / 温度</span><span class="dev-param-row__v"><span class="metric-unavailable">不支持</span></span></div>' +
            "</div>" +
            '<div class="dev-note-line">推流连接成功仅代表局域网视频通道就绪，<strong>不等同于端侧推理可用</strong>。离线推理需在手机 App 中手动导入已导出的 .pvlmodel.zip 模型包。</div>' +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>接入检查</span></div>' +
            '<ol class="dev-checklist">' +
              '<li class="' + (d.connected ? "is-done" : "") + '"><span class="dev-checklist__num">1</span><span>旧手机与电脑接入同一局域网 Wi-Fi（关闭 AP 隔离）。</span></li>' +
              '<li class="' + (d.connected ? "is-done" : "") + '"><span class="dev-checklist__num">2</span><span>在手机 App 点击“开始推流”，记下界面显示的 IP 与端口。</span></li>' +
              '<li class="' + (d.connected && d.state === "Streaming" ? "is-done" : "") + '"><span class="dev-checklist__num">3</span><span>输入上方 IP 点击连接，通过 /ping 握手后即开始拉流。</span></li>' +
            "</ol>" +
          "</div>";

        bindPhoneInspectorEvents();
      }

      function patchLiveTelemetryOnly() {
        if (selectedNode !== "phone") return;
        var d = state.device || { connected: false };
        var resText = (d.connected && d.width && d.height) ? (d.width + " × " + d.height) : null;
        var jpegKb = d.connected ? formatKb(d.average_jpeg_bytes) : null;
        var set = function (id, html) {
          var node = inspector.querySelector("#" + id);
          if (node) node.innerHTML = html;
        };
        set("insp-m-pfps", PVL.metricValue(d.connected ? d.phone_fps : null, " fps", "未采集"));
        set("insp-m-rfps", PVL.metricValue(d.connected ? d.receive_fps : null, " fps", "未采集"));
        set("insp-m-res", PVL.metricValue(resText, "", "未采集"));
        set("insp-m-bw", (d.connected && d.bandwidth_mbps !== null)
          ? (PVL.metricValue(d.bandwidth_mbps, " Mbps", "未采集") + (jpegKb !== null ? (" · " + jpegKb + " KB") : ""))
          : PVL.metricValue(null, "", "未采集"));
        set("insp-m-drop", (d.connected && d.dropped_frames !== null)
          ? (esc(String(d.dropped_frames)) + " / " + esc(String(d.invalid_frames || 0)) + " 帧")
          : PVL.metricValue(null, "", "未采集"));
        var ageEl = inspector.querySelector("#insp-frame-age");
        if (ageEl) ageEl.textContent = d.connected ? ("帧龄 " + String(d.frame_age_seconds || 0) + "s") : "离线";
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
              PVL.copyText(state.device.stream_url, "MJPEG 流地址已复制");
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
              errBox.innerHTML = "<strong>缺少地址</strong><span>请输入手机局域网 IP 地址。</span>";
              hostEl.focus();
              return;
            }
            if (!(port >= 1 && port <= 65535)) {
              errBox.hidden = false;
              errBox.innerHTML = "<strong>端口无效</strong><span>端口必须在 1–65535 之间。</span>";
              portEl.focus();
              return;
            }
            connBtn.disabled = true;
            connBtn.textContent = "握手中…";
            try {
              state.device = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
              if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
              if (PVL.log) PVL.log("ok", "device", "已连接 Android 终端 " + host + ":" + port);
              PVL.toast("已连接 " + host + ":" + port, "success");
              PVL.refreshGlobalStatus();
              renderRecentAddresses();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              var info = PVL.describeError(error);
              errBox.hidden = false;
              errBox.innerHTML = "<strong>连接失败</strong><span>" + esc(info.message) + "</span>" +
                (info.hint ? "<span>" + esc(info.hint) + "</span>" : "");
              if (PVL.log) PVL.log("error", "device", "连接手机失败: " + info.message);
              PVL.toast("连接失败：" + info.message, "danger");
              connBtn.disabled = false;
              connBtn.textContent = state.device && state.device.connected ? "重新连接" : "连接设备";
            }
          });
        }

        if (reconnBtn) {
          reconnBtn.addEventListener("click", async function () {
            reconnBtn.disabled = true;
            try {
              state.device = await PVL.api("/api/device/reconnect", { method: "POST", body: {} });
              if (PVL.log) PVL.log("info", "device", "已请求重新连接手机推流");
              PVL.toast("已发起重连", "info");
              PVL.refreshGlobalStatus();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast("重连失败：" + PVL.describeError(error).message, "danger");
              reconnBtn.disabled = false;
            }
          });
        }

        if (discBtn) {
          discBtn.addEventListener("click", async function () {
            try {
              await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
              // 主动断开：彻底清零旧遥测与状态，绝不残留
              state.device = { connected: false, state: "disconnected", state_label: "未连接" };
              if (PVL.log) PVL.log("info", "device", "已断开手机连接");
              PVL.toast("已断开连接", "info");
              PVL.refreshGlobalStatus();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast("断开失败：" + PVL.describeError(error).message, "danger");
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
                '<h2 class="dev-inspector__title">' + esc(isSim ? "软件模拟控制器" : "ESP32 控制器") + "</h2>" +
                '<span class="badge ' + (h.connected ? (isSim ? "badge-warning" : "badge-success") : "badge-neutral") + '">' +
                  (h.connected ? (isSim ? "软件模拟" : "真实控制器") : "离线") + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(h.connected ? (isSim ? "SimulatedDevice · 无真实硬件" : (h.host + ":" + h.port)) : "离线 · HTTP :8081") + "</span>" +
              '<div class="actions" style="margin-top:4px">' +
                '<a class="btn btn-secondary btn-xs" href="#/hardware">' + ico("plug", 12) + " 硬件联动台</a>" +
              "</div>" +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>连接控制</span></div>' +
            '<form class="stack stack--sm" id="insp-hw-form" novalidate>' +
              '<div class="wb-quick-form__row">' +
                '<div class="field">' +
                  '<label class="field-label" for="insp-hw-host">控制器 IP</label>' +
                  '<input class="field-input mono" id="insp-hw-host" type="text" placeholder="192.168.1.50" value="' + esc(hostVal) + '"' + (h.connected ? " disabled" : "") + ">" +
                "</div>" +
                '<div class="field">' +
                  '<label class="field-label" for="insp-hw-port">端口</label>' +
                  '<input class="field-input mono" id="insp-hw-port" type="number" value="' + esc(portVal) + '"' + (h.connected ? " disabled" : "") + ">" +
                "</div>" +
              "</div>" +
              '<label class="field-check">' +
                '<input type="checkbox" id="insp-hw-sim"' + (isSim ? " checked" : "") + (h.connected ? " disabled" : "") + ">" +
                "<span>软件模拟模式（仅演练命令四态，不驱动物理 LED）</span>" +
              "</label>" +
              '<div class="actions">' +
                '<button class="btn btn-primary btn-sm" type="submit" id="insp-hw-connect"' + (h.connected ? " disabled" : "") + ">连接控制器</button>" +
                '<button class="btn btn-danger btn-sm" type="button" id="insp-hw-disconnect"' + (h.connected ? "" : " disabled") + ">断开</button>" +
              "</div>" +
            "</form>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>执行器状态与诚实边界</span></div>' +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">设备类型</span><span class="dev-param-row__v">' + (h.connected ? (isSim ? "软件模拟（非真机）" : "真实 ESP32") : "离线") + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">目标通道</span><span class="dev-param-row__v">' + esc(h.target || "led0") + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">LED 确认状态</span><span class="dev-param-row__v">' +
                (h.connected ? (h.led_state_known ? (h.led_on ? "已点亮" : "已熄灭") : "未知（需目视确认）") : '<span class="metric-unavailable">— 未采集</span>') + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">最近验证</span><span class="dev-param-row__v">' + esc(h.verified_at || "未验证") + "</span></div>" +
            "</div>" +
            '<div class="dev-note-line">ESP32 LED 固件仅回执 received，不保证物理发光；自动联动规则仅在手机端执行。</div>' +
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
              PVL.toast("请填写控制器 IP 或勾选软件模拟模式", "warning");
              return;
            }
            try {
              state.hardware = await PVL.api("/api/hardware/connect", { method: "POST", body: { host: host, port: port, simulated: sim } });
              if (host) {
                PVL.store.lastControllerAddress = host;
                PVL.saveStore();
              }
              if (PVL.log) PVL.log("ok", "hardware", sim ? "已连接软件模拟控制器" : ("已连接 ESP32 " + host + ":" + port));
              PVL.toast(sim ? "已连接软件模拟设备" : "已连接 ESP32 控制器", "success");
              renderRecentAddresses();
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast("连接失败：" + PVL.describeError(error).message, "danger");
            }
          });
        }
        if (discBtn) {
          discBtn.addEventListener("click", async function () {
            try {
              state.hardware = await PVL.api("/api/hardware/disconnect", { method: "POST" });
              if (PVL.log) PVL.log("info", "hardware", "已断开硬件控制器");
              PVL.toast("已断开控制器", "info");
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast("断开失败：" + PVL.describeError(error).message, "danger");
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
                '<h2 class="dev-inspector__title">本地计算主机</h2>' +
                '<span class="badge ' + (state.health ? "badge-success" : "badge-warning") + '">' + (state.health ? "在线" : "探测中") + "</span>" +
              "</div>" +
              '<span class="dev-inspector__endpoint">127.0.0.1 · 仅本机回环访问</span>' +
            "</div>" +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>运行环境与训练依赖</span>' +
              '<button class="btn btn-ghost btn-xs" type="button" id="insp-recheck-env">' + ico("refresh", 12) + " 重新检测</button></div>" +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">OpenCV / NumPy</span><span class="dev-param-row__v" style="color:var(--status-green)">内置可用</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">TensorFlow</span><span class="dev-param-row__v">' +
                (e ? (e.tensorflow ? esc(e.tensorflow_version || "已安装") : '<span style="color:var(--status-amber)">未安装</span>') : "检测中…") + "</span></div>" +
              '<div class="dev-param-row"><span class="dev-param-row__k">可用 GPU</span><span class="dev-param-row__v">' +
                (e ? (e.gpu ? esc((e.gpu_devices || []).join(", ")) : "未检测到（使用 CPU）") : "检测中…") + "</span></div>" +
            "</div>" +
            (e && e.reason ? '<p class="field-hint">' + esc(e.reason) + "</p>" : "") +
            (e && !e.ready && e.fix_command
              ? '<div class="banner banner-warning"><strong>安装可选训练依赖</strong>' +
                  '<div class="log-console" style="margin-top:4px">' + esc(e.fix_command) + "</div>" +
                  '<div class="banner-actions"><button class="btn btn-secondary btn-xs" type="button" id="insp-copy-fix">复制安装命令</button></div>' +
                "</div>"
              : "") +
          "</div>" +

          '<div class="dev-inspector__section">' +
            '<div class="dev-inspector__section-title"><span>安全与数据边界</span></div>' +
            '<div class="dev-param-list">' +
              '<div class="dev-param-row"><span class="dev-param-row__k">Host / Origin 保护</span><span class="dev-param-row__v">已启用</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">本地数据目录</span><span class="dev-param-row__v">%LOCALAPPDATA%\\PhoneVisionLab</span></div>' +
              '<div class="dev-param-row"><span class="dev-param-row__k">云端与遥测</span><span class="dev-param-row__v">无账号 · 零上报</span></div>' +
            "</div>" +
          "</div>";

        var recheckBtn = inspector.querySelector("#insp-recheck-env");
        if (recheckBtn) {
          recheckBtn.addEventListener("click", async function () {
            recheckBtn.disabled = true;
            try {
              state.env = await PVL.api("/api/train/environment/recheck", { method: "POST" });
              if (PVL.log) PVL.log("info", "host", "已重新检测本地训练环境");
              PVL.toast("环境检测已更新", "info");
              renderNodeList();
              renderInspector(true);
            } catch (error) {
              PVL.toast("重新检测失败：" + PVL.describeError(error).message, "danger");
              recheckBtn.disabled = false;
            }
          });
        }
        var copyFix = inspector.querySelector("#insp-copy-fix");
        if (copyFix && e && e.fix_command) {
          copyFix.addEventListener("click", function () {
            if (PVL.copyText) PVL.copyText(e.fix_command, "安装命令已复制");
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
            { label: "打开视觉实验室", shortcut: "G L", action: function () { location.hash = "#/lab"; } },
            { label: "进入性能采样", shortcut: "G P", action: function () { location.hash = "#/performance"; } },
            { sep: true },
            { label: "复制设备地址", disabled: !conn, action: function () { if (conn && PVL.copyText) PVL.copyText(state.device.host + ":" + state.device.port); } },
            { label: "断开连接", danger: true, disabled: !conn, action: function () { var b = inspector.querySelector("#insp-phone-disconnect"); if (b) b.click(); } },
          ]);
        } else if (id === "controller") {
          PVL.showContextMenu(event.clientX, event.clientY, [
            { label: "打开硬件联动台", shortcut: "G H", action: function () { location.hash = "#/hardware"; } },
          ]);
        } else {
          PVL.showContextMenu(event.clientX, event.clientY, [
            { label: "重新检测训练环境", action: function () { var b = inspector.querySelector("#insp-recheck-env"); if (b) b.click(); } },
            { label: "查看能力清单", action: function () { location.hash = "#/about"; } },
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

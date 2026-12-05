/**
 * Continuum — 工作台 (#/) · 全双语精修版
 *
 * 边缘 AI 实验入口：
 *   - 顶部紧凑指挥条 + 自然融入的 7 阶段软硬件闭环路径条（基于真实后端状态，绝不虚构进度、不锁死顺序）；
 *   - 上下文“下一步可执行操作”建议行（动态推导，温和引导）；
 *   - 独立渐进式数据加载与错误隔离（单模块失败绝不影响其余模块）；
 *   - 活跃设备与任务、本机数据集资产、最近记录、可折叠闭环课程与内联快捷连接。
 */
(function () {
  "use strict";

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

  function statusDot(kind) {
    return '<span class="status-dot' + (kind ? " status-dot--" + kind : "") + '" aria-hidden="true"></span>';
  }

  function formatStamp(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0") + " " +
      String(d.getHours()).padStart(2, "0") + ":" +
      String(d.getMinutes()).padStart(2, "0");
  }

  window.PVL_PAGES = window.PVL_PAGES || {};
  window.PVL_PAGES.home = {
    render: async function (root) {
      var disposed = false;
      var esc = PVL.escapeHtml;
      var order = PVL.lessonOrder();
      var courses = (typeof PVL.coursesLocalized === "function") ? PVL.coursesLocalized() : PVL.courses();
      var completed = PVL.store.completedLessons || [];
      var doneCount = order.filter(function (id) { return completed.includes(id); }).length;
      var nextLessonId = order.find(function (id) { return !completed.includes(id); }) || order[0];
      var nextCourse = (nextLessonId && courses[nextLessonId]) || {};
      var pct = order.length ? Math.round((doneCount / order.length) * 100) : 0;

      var lastAddr = String((PVL.store && PVL.store.lastPhoneAddress) || "").split(":");
      var initHost = lastAddr[0] || "";
      var initPort = lastAddr[1] || "8080";

      root.innerHTML =
        '<div class="wb-page">' +
          '<header class="wb-header">' +
            '<div class="wb-header__left">' +
              '<h1 class="wb-header__title">' + esc(bi("工作台", "Workbench")) + "</h1>" +
              '<div class="wb-header__meta">' +
                '<span id="wb-service-meta">' + statusDot("green") + " " + esc(bi("本地服务在线 (127.0.0.1)", "Local server online (127.0.0.1)")) + "</span>" +
                '<span class="wb-header__sep" aria-hidden="true">·</span>' +
                '<span id="wb-env-meta">' + esc(bi("训练环境探测中…", "Checking training runtime…")) + "</span>" +
                '<span class="wb-header__sep" aria-hidden="true">·</span>' +
                '<span id="wb-dataset-meta">' + esc(bi("正在扫描数据集…", "Scanning datasets…")) + "</span>" +
              "</div>" +
            "</div>" +
            '<div class="wb-header__actions">' +
              '<a class="btn btn-primary" href="#/lab">' + ico("eye", 14) + " " + esc(bi("进入视觉实验室", "Open Vision Lab")) + "</a>" +
              '<a class="btn btn-secondary" href="#/devices">' + ico("smartphone", 14) + " " + esc(bi("设备管理", "Devices")) + "</a>" +
            "</div>" +
          "</header>" +

          '<section class="wb-pipeline-wrap" aria-label="' + esc(bi("边缘视觉实验路径", "Edge vision workflow pipeline")) + '">' +
            '<nav class="wb-pipeline-rail" id="wb-pipeline-rail" aria-label="' + esc(bi("实验环节导航", "Pipeline stage navigation")) + '"></nav>' +
            '<div class="wb-next-strip" id="wb-next-strip">' +
              '<span class="wb-next-strip__text"><strong>' + esc(bi("当前状态", "Current Status")) + "</strong><span>" + esc(bi("正在读取真实设备与资产状态…", "Loading live device and asset status…")) + "</span></span>" +
            "</div>" +
          "</section>" +

          '<div class="wb-grid">' +
            '<div class="wb-primary">' +

              '<section class="ws-section" aria-labelledby="wb-sec-nodes">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-nodes">' +
                    ico("activity", 13) + " " + esc(bi("节点与后台任务", "Nodes & Background Jobs")) +
                    '<span class="ws-section-head__count">4</span>' +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<button class="btn btn-ghost btn-xs" type="button" id="wb-refresh-btn">' + ico("refresh", 12) + " " + esc(bi("刷新", "Refresh")) + "</button>" +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-nodes-list">' +
                  '<div class="ws-empty-row"><span>' + esc(bi("正在读取设备与任务状态…", "Loading device and task status…")) + "</span></div>" +
                "</div>" +
              "</section>" +

              '<section class="ws-section" aria-labelledby="wb-sec-assets">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-assets">' +
                    ico("database", 13) + " " + esc(bi("本机数据集与实验资产", "Local Datasets & Artifacts")) +
                    '<span class="ws-section-head__count" id="wb-ds-count">—</span>' +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/dataset">' + esc(bi("全部数据集", "All Datasets")) + "</a>" +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-datasets-list">' +
                  '<div class="ws-empty-row"><span>' + esc(bi("正在读取本地数据集…", "Loading local datasets…")) + "</span></div>" +
                "</div>" +
                '<div id="wb-lastrun-slot"></div>' +
              "</section>" +

              '<section class="ws-section" aria-labelledby="wb-sec-recent">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-recent">' + ico("layout", 13) + " " + esc(bi("最近工作记录", "Recent Activity")) + "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/progress">' + esc(bi("完整记录", "View All")) + "</a>" +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-recent-list"></div>' +
              "</section>" +

              '<section class="ws-section" aria-labelledby="wb-sec-learn">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-learn">' +
                    ico("book", 13) + " " + esc(bi("入门与原理指南", "Curriculum & Fundamentals")) +
                    '<span class="ws-section-head__count">' + doneCount + "/" + order.length + "</span>" +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/learn">' + esc(bi("学习中心", "Learning Center")) + "</a>" +
                    '<a class="btn btn-ghost btn-xs" href="#/opensource">' + esc(bi("开源路线", "Open Source")) + "</a>" +
                  "</div>" +
                "</div>" +
                '<div class="wb-progress-inline">' +
                  '<div class="wb-progress-inline__bar"><div class="progress"><div class="progress-bar" style="width:' + pct + '%"></div></div></div>' +
                  '<span class="ws-row__sub" style="flex:1">' +
                    (nextLessonId
                      ? (esc(bi("下一节：", "Up next: ")) + esc(nextCourse.title || nextLessonId))
                      : esc(bi("已完成全部 8 节基础课程。", "All 8 core lessons completed."))) +
                  "</span>" +
                  '<a class="btn btn-secondary btn-xs" href="' + (nextLessonId ? "#/learn/" + esc(nextLessonId) : "#/lab") + '">' +
                    esc(doneCount > 0 ? bi("继续阅读", "Continue") : bi("开始第 1 课", "Start Lesson 1")) + "</a>" +
                "</div>" +
                '<details class="wb-lesson-details">' +
                  "<summary><span>" + esc(bi("展开全部 " + order.length + " 节课程目录", "Show all " + order.length + " lessons")) + "</span><span>" + pct + "% " + esc(bi("已完成", "completed")) + "</span></summary>" +
                  '<div class="ws-list" id="wb-lessons-list"></div>' +
                "</details>" +
              "</section>" +

            "</div>" +

            '<aside class="wb-aside" aria-label="' + esc(bi("快速连接与运行环境", "Quick connect and runtime")) + '">' +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">' + esc(bi("连接旧手机", "Connect Phone")) + "</h2>" +
                  '<span class="badge badge-neutral" id="wb-quick-badge">' + esc(bi("离线", "Offline")) + "</span>" +
                "</div>" +
                '<form class="wb-quick-form" id="wb-quick-connect" novalidate>' +
                  '<div class="wb-quick-form__row">' +
                    '<input class="field-input mono" id="wb-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.x.x" value="' + esc(initHost) + '" aria-label="' + esc(bi("手机局域网 IP", "Phone LAN IP")) + '">' +
                    '<input class="field-input mono" id="wb-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(initPort) + '" aria-label="' + esc(bi("端口", "Port")) + '">' +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="submit" id="wb-connect-btn">' + esc(bi("连接终端", "Connect Device")) + "</button>" +
                    '<button class="btn btn-secondary btn-sm" type="button" id="wb-disconnect-btn" disabled>' + esc(bi("断开", "Disconnect")) + "</button>" +
                  "</div>" +
                  '<p class="field-error" id="wb-connect-err" hidden></p>' +
                  '<p class="field-hint">' + esc(bi("手机与电脑连同一 Wi-Fi，在 App 点击“开始推流”（默认端口 8080）。", "Connect phone and PC to the same Wi-Fi and tap Start Streaming in the app (default port 8080).")) + "</p>" +
                "</form>" +
              "</section>" +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">' + esc(bi("快捷跳转", "Quick Jump")) + "</h2>" +
                  '<kbd class="kbd">⌘K</kbd>' +
                "</div>" +
                '<div class="wb-action-list">' +
                  '<a class="wb-action-item" href="#/devices"><span class="wb-action-item__left">' + ico("smartphone", 14) + " " + esc(bi("设备管理", "Devices")) + '</span><kbd class="kbd">G D</kbd></a>' +
                  '<a class="wb-action-item" href="#/lab"><span class="wb-action-item__left">' + ico("eye", 14) + " " + esc(bi("视觉实验室", "Vision Lab")) + '</span><kbd class="kbd">G L</kbd></a>' +
                  '<a class="wb-action-item" href="#/dataset"><span class="wb-action-item__left">' + ico("database", 14) + " " + esc(bi("数据集工作区", "Dataset Workspace")) + '</span><kbd class="kbd">G S</kbd></a>' +
                  '<a class="wb-action-item" href="#/train"><span class="wb-action-item__left">' + ico("cpu", 14) + " " + esc(bi("模型训练", "Model Training")) + '</span><kbd class="kbd">G T</kbd></a>' +
                  '<a class="wb-action-item" href="#/hardware"><span class="wb-action-item__left">' + ico("plug", 14) + " " + esc(bi("硬件联动", "Hardware Control")) + '</span><kbd class="kbd">G H</kbd></a>' +
                  '<a class="wb-action-item" href="#/performance"><span class="wb-action-item__left">' + ico("activity", 14) + " " + esc(bi("性能分析", "Performance")) + '</span><kbd class="kbd">G P</kbd></a>' +
                "</div>" +
              "</section>" +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">' + esc(bi("本机运行环境", "Local Runtime")) + "</h2>" +
                  '<a class="btn btn-ghost btn-xs" href="#/about">' + esc(bi("关于与边界", "About")) + "</a>" +
                "</div>" +
                '<div class="wb-kv" id="wb-runtime-kv">' +
                  '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">' + esc(bi("检测中…", "Checking…")) + "</span></div>" +
                  '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("计算后端", "Compute")) + '</span><span class="wb-kv__v">' + esc(bi("检测中…", "Checking…")) + "</span></div>" +
                  '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("数据隐私", "Privacy")) + '</span><span class="wb-kv__v">' + esc(bi("纯本地 · 无遥测", "Local-only · No telemetry")) + "</span></div>" +
                  '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("服务地址", "Bind Host")) + '</span><span class="wb-kv__v">127.0.0.1</span></div>' +
                "</div>" +
              "</section>" +

            "</aside>" +
          "</div>" +
        "</div>";

      var pipelineRail = root.querySelector("#wb-pipeline-rail");
      var nextStrip = root.querySelector("#wb-next-strip");
      var nodesList = root.querySelector("#wb-nodes-list");
      var dsList = root.querySelector("#wb-datasets-list");
      var dsCount = root.querySelector("#wb-ds-count");
      var lastRunSlot = root.querySelector("#wb-lastrun-slot");
      var recentList = root.querySelector("#wb-recent-list");
      var lessonsList = root.querySelector("#wb-lessons-list");
      var envMeta = root.querySelector("#wb-env-meta");
      var dsMeta = root.querySelector("#wb-dataset-meta");
      var runtimeKv = root.querySelector("#wb-runtime-kv");
      var quickBadge = root.querySelector("#wb-quick-badge");
      var quickForm = root.querySelector("#wb-quick-connect");
      var hostInput = root.querySelector("#wb-host");
      var portInput = root.querySelector("#wb-port");
      var connectBtn = root.querySelector("#wb-connect-btn");
      var disconnectBtn = root.querySelector("#wb-disconnect-btn");
      var connectErr = root.querySelector("#wb-connect-err");
      var refreshBtn = root.querySelector("#wb-refresh-btn");

      lessonsList.innerHTML = order.map(function (id, idx) {
        var c = courses[id] || {};
        var isDone = completed.includes(id);
        return '<a class="ws-row" href="#/learn/' + esc(id) + '">' +
          '<span class="ws-row__lead mono" style="font-size:11px">' + String(idx + 1).padStart(2, "0") + "</span>" +
          '<span class="ws-row__main">' +
            '<span class="ws-row__title">' + esc(c.title || id) + "</span>" +
            '<span class="ws-row__sub">' + esc(c.subtitle || "") + "</span>" +
          "</span>" +
          '<span class="ws-row__meta">' +
            '<span class="mono">' + esc(bi("约 " + (c.minutes || 10) + " min", "~" + (c.minutes || 10) + " min")) + "</span>" +
            '<span class="badge ' + (isDone ? "badge-success" : "badge-neutral") + '">' + esc(isDone ? bi("已完成", "Done") : bi("未完成", "Pending")) + "</span>" +
          "</span>" +
        "</a>";
      }).join("");

      var pageNames = {
        devices: { name: bi("设备管理", "Devices"), desc: bi("旧手机、ESP32 与本地主机状态检查", "Repurposed phone, ESP32, and local host inspection"), icon: "smartphone" },
        lab: { name: bi("视觉实验室", "Vision Lab"), desc: bi("实时帧流与 5 种 OpenCV 处理管线", "Live stream and 5 OpenCV processing modes"), icon: "eye" },
        dataset: { name: bi("数据集工作区", "Dataset Workspace"), desc: bi("按采集批次管理样本、体检与划分", "Manage samples, health checks, and batch splits"), icon: "database" },
        train: { name: bi("模型训练", "Model Training"), desc: bi("MobileNetV3Small 迁移学习与导出", "MobileNetV3Small transfer learning & export"), icon: "cpu" },
        deploy: { name: bi("手机部署与推理", "Phone Deployment"), desc: bi("TFLite 模型包离线导入指南", "Offline TFLite bundle import guide"), icon: "download" },
        hardware: { name: bi("硬件联动", "Hardware Control"), desc: bi("ESP32 手动验证与四态回执记录", "Manual ESP32 verification & 4-state receipts"), icon: "plug" },
        performance: { name: bi("性能分析", "Performance Analysis"), desc: bi("传输帧率实测采样与报告导出", "Measured transport FPS sampling & export"), icon: "activity" },
      };

      function renderRecent() {
        var recent = (PVL.store && PVL.store.lastVisited) || [];
        if (!recent.length) {
          recentList.innerHTML =
            '<div class="ws-empty-row">' +
              "<span>" + esc(bi("尚无最近打开记录。无需连接手机即可在视觉实验室加载本地示例图，或直接查看本机数据集。", "No recent workspace visits yet. Try the built-in sample image in Vision Lab offline or inspect local datasets.")) + "</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/lab">' + esc(bi("打开视觉实验室", "Open Vision Lab")) + "</a>" +
            "</div>";
          return;
        }
        recentList.innerHTML = recent.slice(0, 5).map(function (item) {
          var meta = pageNames[item.page] || { name: item.page, desc: "", icon: "layout" };
          return '<a class="ws-row" href="#/' + esc(item.page) + '">' +
            '<span class="ws-row__lead">' + ico(meta.icon, 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title">' + esc(meta.name) + "</span>" +
              '<span class="ws-row__sub">' + esc(meta.desc) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta"><span class="mono">' + esc(formatStamp(item.at)) + "</span>" + ico("arrowRight", 13) + "</span>" +
          "</a>";
        }).join("");
      }

      var state = {
        device: null,
        hardware: null,
        train: null,
        perf: null,
        env: null,
        datasets: null,
        datasetsError: "",
        currentDs: null,
        lastRun: null,
      };

      function renderPipelineAndNext() {
        var d = state.device;
        var h = state.hardware;
        var t = state.train;
        var p = state.perf;
        var e = state.env;
        var dsListData = Array.isArray(state.datasets) ? state.datasets : [];
        var lr = state.lastRun;

        var phoneOnline = Boolean(d && d.connected && d.state === "Streaming" && !d.frame_stale);
        var phoneConn = Boolean(d && d.connected);
        var hasExport = Boolean(lr && lr.export_state === "done" && lr.export_result && lr.export_result.package_path);
        var trainRunning = Boolean(t && (t.state === "running" || t.state === "cancelling"));

        var steps = [
          {
            href: "#/devices",
            name: bi("连接旧手机", "Connect Phone"),
            dot: phoneOnline ? "green" : (phoneConn ? "amber" : ""),
            state: phoneOnline ? bi("已推流", "Streaming") : (phoneConn ? trState(d.state, d.state_label || "连接中") : bi("离线", "Offline")),
          },
          {
            href: "#/lab",
            name: bi("视觉实验", "Vision Lab"),
            dot: phoneOnline ? "green" : "",
            state: phoneOnline ? bi("实时流就绪", "Live ready") : bi("可本地演练", "Sample ready"),
          },
          {
            href: "#/dataset",
            name: bi("数据集采集", "Dataset"),
            dot: dsListData.length > 0 ? "green" : "",
            state: state.datasets === null ? bi("读取中…", "Loading…") : (dsListData.length ? bi(dsListData.length + " 个数据集", dsListData.length + (dsListData.length === 1 ? " dataset" : " datasets")) : bi("尚未创建", "None yet")),
          },
          {
            href: "#/train",
            name: bi("模型训练", "Training"),
            dot: trainRunning ? "blue" : (e && e.ready ? "green" : (e ? "amber" : "")),
            state: trainRunning ? bi("训练中 " + (t.percent || 0) + "%", "Training " + (t.percent || 0) + "%") : (e ? (e.ready ? bi("环境就绪", "Env ready") : bi("需安装 TF", "Needs TF")) : bi("检测中…", "Checking…")),
          },
          {
            href: "#/deploy",
            name: bi("端侧部署", "Deploy"),
            dot: hasExport ? "green" : "",
            state: hasExport ? bi("已有模型包", "Bundle ready") : bi("手机手动导入", "Manual import"),
          },
          {
            href: "#/hardware",
            name: bi("硬件联动", "Hardware"),
            dot: h && h.connected ? (h.simulated ? "amber" : "green") : "",
            state: h && h.connected ? (h.simulated ? bi("软件模拟", "Simulated") : bi("已连接", "Connected")) : bi("离线", "Offline"),
          },
          {
            href: "#/performance",
            name: bi("性能分析", "Performance"),
            dot: p && p.running ? "blue" : (p && p.has_record ? "green" : ""),
            state: p && p.running ? bi("采样中", "Sampling") : (p && p.has_record ? bi("已有记录", "Recorded") : bi("待采样", "Idle")),
          },
        ];

        pipelineRail.innerHTML = steps.map(function (s, idx) {
          return (idx > 0 ? '<span class="wb-pipe-arrow" aria-hidden="true">→</span>' : "") +
            '<a class="wb-pipe-step" href="' + s.href + '" title="' + esc(s.name + " · " + s.state) + '">' +
              statusDot(s.dot) +
              '<span class="wb-pipe-step__body">' +
                '<span class="wb-pipe-step__name">' + esc(s.name) + "</span>" +
                '<span class="wb-pipe-step__state">' + esc(s.state) + "</span>" +
              "</span>" +
            "</a>";
        }).join("");

        var summary = "";
        var ctaLabel = "";
        var ctaHref = "";
        if (trainRunning) {
          summary = bi("后台训练任务正在执行（" + (t.percent || 0) + "%），可查看实时曲线与日志。", "Background training is running (" + (t.percent || 0) + "%). Inspect live loss curves and logs.");
          ctaLabel = bi("查看训练进度", "View Training");
          ctaHref = "#/train";
        } else if (p && p.running) {
          summary = bi("性能采样正在运行，保持当前推流稳定以获得准确传输口径。", "Performance sampling is active. Keep the camera scene steady for consistent transport metrics.");
          ctaLabel = bi("查看采样", "View Sampling");
          ctaHref = "#/performance";
        } else if (phoneOnline) {
          summary = bi("旧手机 " + (d.device || d.host) + " 正在推流，可直接测试 5 种 OpenCV 视觉模式或前往采集样本。", "Phone " + (d.device || d.host) + " is streaming. Test all 5 OpenCV modes in Vision Lab or capture dataset samples.");
          ctaLabel = bi("打开视觉实验室", "Open Vision Lab");
          ctaHref = "#/lab";
        } else if (hasExport) {
          summary = bi("检测到已导出的 TFLite 模型包，可按指南手动导入手机 App 执行本地离线推理。", "Exported TFLite bundle detected. Follow the guide to manually import it into the Android app for offline inference.");
          ctaLabel = bi("查看部署步骤", "Deployment Steps");
          ctaHref = "#/deploy";
        } else if (dsListData.length > 0) {
          summary = bi("当前未连接旧手机；本机已有 " + dsListData.length + " 个数据集，可先在右侧连接手机，或直接进入视觉实验室用本地示例图演练算法。", "No phone connected; " + dsListData.length + " local dataset(s) found. Connect a phone on the right or practice filters offline in Vision Lab.");
          ctaLabel = bi("管理设备 / 连接", "Manage Devices");
          ctaHref = "#/devices";
        } else {
          summary = bi("当前未连接旧手机。可在右侧输入手机局域网 IP 建立推流，或无需硬件直接在视觉实验室加载本地示例图体验滤波。", "No phone connected yet. Enter your phone's LAN IP on the right, or load the built-in sample image in Vision Lab without hardware.");
          ctaLabel = bi("打开视觉实验室", "Open Vision Lab");
          ctaHref = "#/lab";
        }

        nextStrip.innerHTML =
          '<span class="wb-next-strip__text">' +
            statusDot(trainRunning || (p && p.running) ? "blue" : (phoneOnline ? "green" : "")) +
            "<strong>" + esc(bi("可执行下一步", "Recommended Next Step")) + "</strong>" +
            '<span class="truncate">' + esc(summary) + "</span>" +
          "</span>" +
          '<a class="btn btn-secondary btn-xs" href="' + ctaHref + '">' + esc(ctaLabel) + "</a>";
      }

      function renderNodes() {
        var d = state.device;
        var h = state.hardware;
        var t = state.train;
        var p = state.perf;

        var devDot = "";
        var devBadge = '<span class="badge badge-neutral">' + esc(bi("离线", "Offline")) + "</span>";
        var devSub = bi("未建立局域网 MJPEG 会话 · 默认端口 8080", "No active LAN MJPEG session · Default port 8080");
        var devMetric = bi("— 未采集", "— Not collected");
        if (d && d.connected) {
          if (d.state === "Streaming" && !d.frame_stale) {
            devDot = "green";
            devBadge = '<span class="badge badge-success">' + esc(bi("推流中", "Streaming")) + "</span>";
          } else if (d.state === "Error") {
            devDot = "red";
            devBadge = '<span class="badge badge-danger">' + esc(bi("连接异常", "Error")) + "</span>";
          } else {
            devDot = "amber";
            devBadge = '<span class="badge badge-warning">' + esc(d.frame_stale ? bi("画面中断", "Stalled") : trState(d.state, d.state_label)) + "</span>";
          }
          devSub = (d.device || bi("Android 终端", "Android Device")) + " · " + (d.host || "") + ":" + (d.port || 8080) +
            (d.width && d.height ? (" · " + d.width + "×" + d.height) : "");
          devMetric = d.receive_fps !== null && d.receive_fps !== undefined ? (d.receive_fps + " fps") : bi("— 未采集", "— Not collected");
        }

        var hwDot = h && h.connected ? (h.simulated ? "amber" : "green") : "";
        var hwBadge = h && h.connected
          ? (h.simulated ? '<span class="badge badge-warning">' + esc(bi("软件模拟", "Simulated")) + "</span>" : '<span class="badge badge-success">' + esc(bi("真实控制器", "Real Controller")) + "</span>")
          : '<span class="badge badge-neutral">' + esc(bi("离线", "Offline")) + "</span>";
        var hwSub = h && h.connected
          ? (h.simulated ? bi("软件模拟链路（不驱动真实硬件 LED）", "Software simulation (does not drive physical LEDs)") : (h.host + ":" + h.port + " · " + bi("目标 ", "Target ") + (h.target || "led0")))
          : bi("ESP32 局域网控制器（:8081），也支持无硬件软件模拟", "LAN ESP32 controller (:8081), or built-in software simulator");

        var trStateVal = (t && t.state) || "idle";
        var trDot = trStateVal === "running" || trStateVal === "cancelling" ? "blue"
          : (trStateVal === "done" ? "green" : (trStateVal === "error" ? "red" : ""));
        var trMap = {
          idle: ["badge-neutral", bi("空闲", "Idle")],
          running: ["badge-info", bi("训练中 ", "Training ") + ((t && t.percent) || 0) + "%"],
          cancelling: ["badge-warning", bi("取消中", "Cancelling")],
          done: ["badge-success", bi("已完成", "Completed")],
          cancelled: ["badge-warning", bi("已取消", "Cancelled")],
          error: ["badge-danger", bi("失败", "Failed")],
        };
        var trInfo = trMap[trStateVal] || ["badge-neutral", trStateVal];
        var trSub = trStateVal === "running"
          ? (bi("数据集 ", "Dataset ") + (t.dataset_name || "—") + " · Epoch " + (t.epoch || 0) + "/" + (t.total_epochs || 0))
          : (state.env && !state.env.ready
              ? bi("未安装 TensorFlow（仅影响模型训练与导出，预览与采集不受影响）", "TensorFlow not installed (affects training/export only; live preview and capture work normally)")
              : bi("本地后台线程就绪，支持 MobileNetV3Small 迁移学习", "Local background worker ready for MobileNetV3Small transfer learning"));

        var pfPhase = (p && p.phase) || "idle";
        var pfDot = p && p.running ? "blue" : (pfPhase === "finished" ? "green" : "");
        var pfBadge = p && p.running
          ? '<span class="badge badge-info">' + esc(pfPhase === "warmup" ? bi("预热中", "Warmup") : bi("采样中", "Sampling")) + "</span>"
          : (pfPhase === "finished" ? '<span class="badge badge-success">' + esc(bi("已有记录", "Recorded")) + "</span>" : '<span class="badge badge-neutral">' + esc(bi("空闲", "Idle")) + "</span>");
        var pfSub = p && p.running
          ? (bi("采样进行中 ", "Sampling in progress ") + PVL.formatTime(p.elapsed) + " / " + PVL.formatTime(p.total))
          : (pfPhase === "finished" ? bi("已完成实测采样，可导出 CSV / 摘要 / JSON", "Measured run complete; export CSV / summary / JSON") : bi("连接手机后按“预热 → 固定时长”统计真实传输帧率", "Connect a phone to record measured transport FPS after warmup"));

        nodesList.innerHTML =
          '<div class="ws-row ws-row--interactive" data-href="#/devices" data-ctx="phone">' +
            '<span class="ws-row__lead">' + ico("smartphone", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(devDot) + '<span class="ws-row__title">' + esc(bi("Android 旧手机视觉终端", "Repurposed Android Vision Node")) + "</span>" + devBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(devSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta">' +
              '<span class="mono">' + esc(devMetric) + "</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/lab">' + esc(bi("视觉实验", "Vision Lab")) + "</a>" +
            "</span>" +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/hardware">' +
            '<span class="ws-row__lead">' + ico("plug", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(hwDot) + '<span class="ws-row__title">' + esc(bi("ESP32 硬件控制器", "ESP32 Hardware Controller")) + "</span>" + hwBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(hwSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta">' +
              '<span class="mono">' + esc(h && h.connected && !h.simulated ? (h.host + ":" + h.port) : "—") + "</span>" +
              '<a class="btn btn-ghost btn-xs" href="#/hardware">' + esc(bi("管理", "Manage")) + "</a>" +
            "</span>" +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/train">' +
            '<span class="ws-row__lead">' + ico("cpu", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(trDot) + '<span class="ws-row__title">' + esc(bi("本地模型训练引擎", "Local Model Training Engine")) + '</span><span class="badge ' + trInfo[0] + '">' + esc(trInfo[1]) + "</span></span>" +
              '<span class="ws-row__sub">' + esc(trSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta"><a class="btn btn-ghost btn-xs" href="#/train">' + esc(bi("打开", "Open")) + "</a></span>" +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/performance">' +
            '<span class="ws-row__lead">' + ico("activity", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(pfDot) + '<span class="ws-row__title">' + esc(bi("传输性能采样任务", "Transport Performance Sampler")) + "</span>" + pfBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(pfSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta"><a class="btn btn-ghost btn-xs" href="#/performance">' + esc(bi("查看", "Inspect")) + "</a></span>" +
          "</div>";

        if (d && d.connected) {
          quickBadge.textContent = d.state === "Streaming" ? bi("在线", "Online") : trState(d.state, d.state_label || "连接中");
          quickBadge.className = "badge " + (d.state === "Streaming" ? "badge-success" : "badge-warning");
          disconnectBtn.disabled = false;
          connectBtn.textContent = bi("重新连接", "Reconnect");
          if (d.host && !hostInput.value) hostInput.value = d.host;
          if (d.port) portInput.value = String(d.port);
        } else {
          quickBadge.textContent = bi("离线", "Offline");
          quickBadge.className = "badge badge-neutral";
          disconnectBtn.disabled = true;
          connectBtn.textContent = bi("连接终端", "Connect Device");
        }
        renderPipelineAndNext();
      }

      function renderDatasets() {
        if (state.datasetsError) {
          dsCount.textContent = "!";
          dsMeta.textContent = bi("数据集读取异常", "Dataset load error");
          dsList.innerHTML = '<div class="ws-empty-row"><span>' + esc(bi("读取本机数据集失败：", "Failed to read local datasets: ")) + esc(state.datasetsError) + "</span></div>";
          return;
        }
        var list = Array.isArray(state.datasets) ? state.datasets : [];
        dsCount.textContent = String(list.length);
        dsMeta.textContent = list.length
          ? (bi("本机数据集 " + list.length + " 个", list.length + " local dataset(s)") + (state.currentDs && state.currentDs.opened ? (bi(" · 当前打开 ", " · Active: ") + state.currentDs.name) : ""))
          : bi("本机暂无数据集", "No local datasets yet");

        if (!list.length) {
          dsList.innerHTML =
            '<div class="ws-empty-row">' +
              "<span>" + esc(bi("本机尚未创建数据集。进入数据集工作区可按类别与批次采集样本。", "No datasets created yet. Open Dataset Workspace to organize classes and capture batches.")) + "</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/dataset">' + ico("plus", 12) + " " + esc(bi("创建数据集", "New Dataset")) + "</a>" +
            "</div>";
        } else {
          dsList.innerHTML = list.slice(0, 6).map(function (item) {
            var isOpen = Boolean(state.currentDs && state.currentDs.opened && state.currentDs.root === item.root);
            return '<div class="ws-row" data-ds-root="' + esc(item.root) + '">' +
              '<span class="ws-row__lead">' + ico("database", 14) + "</span>" +
              '<span class="ws-row__main">' +
                '<span class="ws-row__title-line">' +
                  '<span class="ws-row__title">' + esc(item.name) + "</span>" +
                  (isOpen ? '<span class="badge badge-info">' + esc(bi("当前打开", "Active")) + "</span>" : "") +
                "</span>" +
                '<span class="ws-row__sub mono">' + esc(item.root) + "</span>" +
              "</span>" +
              '<span class="ws-row__meta">' +
                '<span class="mono">' + esc(String(item.classes)) + " " + esc(bi("类", item.classes === 1 ? "class" : "classes")) + " · " + esc(String(item.samples)) + " " + esc(bi("样本", item.samples === 1 ? "sample" : "samples")) + "</span>" +
                '<button class="btn btn-secondary btn-xs" type="button" data-open-ds="' + esc(item.root) + '">' +
                  esc(isOpen ? bi("进入工作区", "Open Workspace") : bi("打开", "Open")) + "</button>" +
              "</span>" +
            "</div>";
          }).join("");
        }

        var lr = state.lastRun;
        if (lr && (lr.output_dir || (lr.export_result && lr.export_result.package_path))) {
          var pkg = (lr.export_result && lr.export_result.package_path) || "";
          var pkgName = pkg ? pkg.replace(/\\/g, "/").split("/").pop() : "";
          lastRunSlot.innerHTML =
            '<div class="ws-row">' +
              '<span class="ws-row__lead">' + ico("download", 14) + "</span>" +
              '<span class="ws-row__main">' +
                '<span class="ws-row__title-line">' +
                  '<span class="ws-row__title">' + esc(bi("最近模型产物：", "Latest Model Artifact: ")) + esc(pkgName || lr.dataset_name || bi("训练输出", "Training Output")) + "</span>" +
                  '<span class="badge ' + (lr.export_state === "done" ? "badge-success" : "badge-neutral") + '">' +
                    esc(lr.export_state === "done" ? bi("已导出 TFLite", "TFLite Exported") : bi("未导出", "Not Exported")) + "</span>" +
                "</span>" +
                '<span class="ws-row__sub mono">' + esc(pkg || lr.output_dir) + "</span>" +
              "</span>" +
              '<span class="ws-row__meta">' +
                (pkg ? '<button class="btn btn-ghost btn-xs" type="button" id="wb-copy-pkg">' + esc(bi("复制路径", "Copy Path")) + "</button>" : "") +
                '<a class="btn btn-secondary btn-xs" href="#/deploy">' + esc(bi("部署指南", "Deploy Guide")) + "</a>" +
              "</span>" +
            "</div>";
          var copyBtn = lastRunSlot.querySelector("#wb-copy-pkg");
          if (copyBtn) {
            copyBtn.addEventListener("click", function () {
              if (PVL.copyText) PVL.copyText(pkg, bi("模型包路径已复制", "Bundle path copied"));
            });
          }
        } else {
          lastRunSlot.innerHTML = "";
        }
        renderPipelineAndNext();
      }

      function renderEnv() {
        var e = state.env;
        if (!e) {
          envMeta.textContent = bi("训练环境未知", "Training runtime unknown");
          runtimeKv.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">—</span></div>' +
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("数据隐私", "Privacy")) + '</span><span class="wb-kv__v">' + esc(bi("纯本地 · 无遥测", "Local-only · No telemetry")) + "</span></div>" +
            '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("服务地址", "Bind Host")) + '</span><span class="wb-kv__v">127.0.0.1</span></div>';
          return;
        }
        envMeta.textContent = e.ready
          ? ("TensorFlow " + (e.tensorflow_version || "") + (e.gpu ? bi(" · GPU 就绪", " · GPU ready") : bi(" · CPU 模式", " · CPU mode")))
          : bi("未安装训练依赖（预览与采集可用）", "Training deps missing (preview & capture available)");

        runtimeKv.innerHTML =
          '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">' +
            (e.tensorflow ? esc(e.tensorflow_version || bi("已安装", "Installed")) : '<span style="color:var(--status-amber)">' + esc(bi("未安装", "Not installed")) + "</span>") + "</span></div>" +
          '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("计算后端", "Compute")) + '</span><span class="wb-kv__v">' +
            (e.gpu ? esc((e.gpu_devices || []).join(", ")) : "CPU") + "</span></div>" +
          '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("数据隐私", "Privacy")) + '</span><span class="wb-kv__v">' + esc(bi("纯本地 · 无遥测", "Local-only · No telemetry")) + "</span></div>" +
          '<div class="wb-kv__row"><span class="wb-kv__k">' + esc(bi("服务地址", "Bind Host")) + '</span><span class="wb-kv__v">127.0.0.1</span></div>';
        renderPipelineAndNext();
      }

      function loadAll() {
        Promise.all([
          PVL.api("/api/device/status").then(function (r) { state.device = r; }).catch(function () { state.device = null; }),
          PVL.api("/api/hardware/status").then(function (r) { state.hardware = r; }).catch(function () { state.hardware = null; }),
          PVL.api("/api/train/status").then(function (r) { state.train = r; }).catch(function () { state.train = null; }),
          PVL.api("/api/perf/status").then(function (r) { state.perf = r; }).catch(function () { state.perf = null; }),
        ]).then(function () {
          if (!disposed) renderNodes();
        });

        Promise.all([
          PVL.api("/api/datasets").then(function (r) {
            state.datasets = (r && r.datasets) || [];
            state.datasetsError = "";
          }).catch(function (err) {
            state.datasets = [];
            state.datasetsError = PVL.describeError(err).message;
          }),
          PVL.api("/api/datasets/current").then(function (r) { state.currentDs = r; }).catch(function () { state.currentDs = null; }),
          PVL.api("/api/train/last-run").then(function (r) { state.lastRun = r; }).catch(function () { state.lastRun = null; }),
        ]).then(function () {
          if (!disposed) renderDatasets();
        });

        PVL.api("/api/train/environment").then(function (r) {
          state.env = r;
          if (!disposed) {
            renderEnv();
            renderNodes();
          }
        }).catch(function () {
          state.env = null;
          if (!disposed) renderEnv();
        });
      }

      nodesList.addEventListener("click", function (event) {
        if (event.target.closest("a, button")) return;
        var row = event.target.closest("[data-href]");
        if (row) location.hash = row.getAttribute("data-href");
      });

      nodesList.addEventListener("contextmenu", function (event) {
        var row = event.target.closest('[data-ctx="phone"]');
        if (!row || !PVL.showContextMenu) return;
        event.preventDefault();
        var connected = Boolean(state.device && state.device.connected);
        PVL.showContextMenu(event.clientX, event.clientY, [
          { label: bi("打开设备管理", "Open Devices"), shortcut: "G D", action: function () { location.hash = "#/devices"; } },
          { label: bi("打开视觉实验室", "Open Vision Lab"), shortcut: "G L", action: function () { location.hash = "#/lab"; } },
          { sep: true },
          {
            label: bi("复制设备地址", "Copy Device Address"),
            disabled: !connected,
            action: function () {
              if (connected && PVL.copyText) PVL.copyText(state.device.host + ":" + state.device.port, bi("已复制设备地址", "Device address copied"));
            },
          },
          { label: bi("断开设备连接", "Disconnect Device"), danger: true, disabled: !connected, action: function () { disconnectBtn.click(); } },
        ]);
      });

      dsList.addEventListener("click", async function (event) {
        var btn = event.target.closest("[data-open-ds]");
        if (!btn) return;
        var dsRoot = btn.getAttribute("data-open-ds");
        btn.disabled = true;
        try {
          await PVL.api("/api/datasets/open", { method: "POST", body: { root: dsRoot } });
          location.hash = "#/dataset";
        } catch (error) {
          PVL.toast(bi("打开数据集失败：", "Failed to open dataset: ") + PVL.describeError(error).message, "danger");
          btn.disabled = false;
        }
      });

      quickForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        var host = hostInput.value.trim();
        var port = parseInt(portInput.value.trim() || "8080", 10);
        connectErr.hidden = true;
        if (!host) {
          connectErr.hidden = false;
          connectErr.textContent = bi("请输入手机局域网 IP 地址", "Please enter the phone's LAN IP address");
          hostInput.focus();
          return;
        }
        if (!(port >= 1 && port <= 65535)) {
          connectErr.hidden = false;
          connectErr.textContent = bi("端口需在 1–65535 之间", "Port must be between 1 and 65535");
          portInput.focus();
          return;
        }
        connectBtn.disabled = true;
        connectBtn.textContent = bi("握手中…", "Connecting…");
        try {
          state.device = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
          if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
          if (PVL.log) PVL.log("ok", "device", bi("已从工作台连接手机 ", "Connected phone from Workbench: ") + host + ":" + port);
          PVL.toast(bi("已连接 ", "Connected ") + host + ":" + port, "success");
          PVL.refreshGlobalStatus();
          renderNodes();
        } catch (error) {
          var info = PVL.describeError(error);
          connectErr.hidden = false;
          connectErr.textContent = info.message;
          if (PVL.log) PVL.log("error", "device", bi("工作台连接失败: ", "Workbench connect failed: ") + info.message);
          PVL.toast(bi("连接失败：", "Connection failed: ") + info.message, "danger");
        } finally {
          if (!disposed) {
            connectBtn.disabled = false;
            connectBtn.textContent = state.device && state.device.connected ? bi("重新连接", "Reconnect") : bi("连接终端", "Connect Device");
          }
        }
      });

      disconnectBtn.addEventListener("click", async function () {
        try {
          await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
          state.device = { connected: false, state: "disconnected", state_label: "未连接" };
          if (PVL.log) PVL.log("info", "device", bi("已从工作台断开手机", "Disconnected phone from Workbench"));
          PVL.toast(bi("已断开手机连接", "Phone disconnected"), "info");
          PVL.refreshGlobalStatus();
          renderNodes();
        } catch (error) {
          PVL.toast(bi("断开失败：", "Disconnect failed: ") + PVL.describeError(error).message, "danger");
        }
      });

      refreshBtn.addEventListener("click", function () {
        loadAll();
        PVL.refreshGlobalStatus();
      });

      function onDeviceEvent(event) {
        if (disposed || !event || !event.detail) return;
        state.device = event.detail;
        renderNodes();
      }
      document.addEventListener("pvl:device-status", onDeviceEvent);

      renderRecent();
      renderPipelineAndNext();
      loadAll();

      return function cleanup() {
        disposed = true;
        document.removeEventListener("pvl:device-status", onDeviceEvent);
      };
    },
  };
})();

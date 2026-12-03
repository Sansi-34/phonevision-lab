/**
 * RePhone AI — 工作台 (#/) · Phase 3.1 精修版
 *
 * 边缘 AI 实验入口：
 *   - 顶部紧凑指挥条 + 自然融入的 7 阶段软硬件闭环路径条（基于真实后端状态，绝不虚构进度、不锁死顺序）；
 *   - 上下文“下一步可执行操作”建议行（动态推导，温和引导）；
 *   - 独立渐进式数据加载与错误隔离（单模块失败绝不影响其余模块）；
 *   - 活跃设备与任务、本机数据集资产、最近记录、可折叠闭环课程与内联快捷连接。
 */
(function () {
  "use strict";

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
      var courses = PVL.courses();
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
          // ---- 顶部工作区头 ---- //
          '<header class="wb-header">' +
            '<div class="wb-header__left">' +
              '<h1 class="wb-header__title">工作台</h1>' +
              '<div class="wb-header__meta">' +
                '<span id="wb-service-meta">' + statusDot("green") + " 本地服务在线 (127.0.0.1)</span>" +
                '<span class="wb-header__sep" aria-hidden="true">·</span>' +
                '<span id="wb-env-meta">训练环境探测中…</span>' +
                '<span class="wb-header__sep" aria-hidden="true">·</span>' +
                '<span id="wb-dataset-meta">正在扫描数据集…</span>' +
              "</div>" +
            "</div>" +
            '<div class="wb-header__actions">' +
              '<a class="btn btn-primary" href="#/lab">' + ico("eye", 14) + " 进入视觉实验室</a>" +
              '<a class="btn btn-secondary" href="#/devices">' + ico("smartphone", 14) + " 设备管理</a>" +
            "</div>" +
          "</header>" +

          // ---- RePhone AI 边缘闭环路径条（真实状态驱动，非大卡片） ---- //
          '<section class="wb-pipeline-wrap" aria-label="边缘视觉实验路径">' +
            '<nav class="wb-pipeline-rail" id="wb-pipeline-rail" aria-label="实验环节导航"></nav>' +
            '<div class="wb-next-strip" id="wb-next-strip">' +
              '<span class="wb-next-strip__text"><strong>当前状态</strong><span>正在读取真实设备与资产状态…</span></span>' +
            "</div>" +
          "</section>" +

          // ---- 主体双栏工作区 ---- //
          '<div class="wb-grid">' +
            '<div class="wb-primary">' +

              // 1. 活跃节点与运行任务
              '<section class="ws-section" aria-labelledby="wb-sec-nodes">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-nodes">' +
                    ico("activity", 13) + " 节点与后台任务" +
                    '<span class="ws-section-head__count">4</span>' +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<button class="btn btn-ghost btn-xs" type="button" id="wb-refresh-btn">' + ico("refresh", 12) + " 刷新</button>" +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-nodes-list">' +
                  '<div class="ws-empty-row"><span>正在读取设备与任务状态…</span></div>' +
                "</div>" +
              "</section>" +

              // 2. 本机数据集与模型产物
              '<section class="ws-section" aria-labelledby="wb-sec-assets">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-assets">' +
                    ico("database", 13) + " 本机数据集与实验资产" +
                    '<span class="ws-section-head__count" id="wb-ds-count">—</span>' +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/dataset">全部数据集</a>' +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-datasets-list">' +
                  '<div class="ws-empty-row"><span>正在读取本地数据集…</span></div>' +
                "</div>" +
                '<div id="wb-lastrun-slot"></div>' +
              "</section>" +

              // 3. 最近工作记录
              '<section class="ws-section" aria-labelledby="wb-sec-recent">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-recent">' + ico("layout", 13) + " 最近工作记录</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/progress">完整记录</a>' +
                  "</div>" +
                "</div>" +
                '<div class="ws-list" id="wb-recent-list"></div>' +
              "</section>" +

              // 4. 紧凑闭环学习指南
              '<section class="ws-section" aria-labelledby="wb-sec-learn">' +
                '<div class="ws-section-head">' +
                  '<span class="ws-section-head__title" id="wb-sec-learn">' +
                    ico("book", 13) + " 入门与原理指南" +
                    '<span class="ws-section-head__count">' + doneCount + "/" + order.length + "</span>" +
                  "</span>" +
                  '<div class="ws-section-head__actions">' +
                    '<a class="btn btn-ghost btn-xs" href="#/learn">学习中心</a>' +
                    '<a class="btn btn-ghost btn-xs" href="#/opensource">开源路线</a>' +
                  "</div>" +
                "</div>" +
                '<div class="wb-progress-inline">' +
                  '<div class="wb-progress-inline__bar"><div class="progress"><div class="progress-bar" style="width:' + pct + '%"></div></div></div>' +
                  '<span class="ws-row__sub" style="flex:1">' +
                    (nextLessonId
                      ? ("下一节：" + esc(nextCourse.title || nextLessonId))
                      : "已完成全部 8 节基础课程。") +
                  "</span>" +
                  '<a class="btn btn-secondary btn-xs" href="' + (nextLessonId ? "#/learn/" + esc(nextLessonId) : "#/lab") + '">' +
                    (doneCount > 0 ? "继续阅读" : "开始第 1 课") + "</a>" +
                "</div>" +
                '<details class="wb-lesson-details">' +
                  "<summary><span>展开全部 " + order.length + " 节课程目录</span><span>" + pct + "% 已完成</span></summary>" +
                  '<div class="ws-list" id="wb-lessons-list"></div>' +
                "</details>" +
              "</section>" +

            "</div>" +

            // ---- 右侧上下文边栏 ---- //
            '<aside class="wb-aside" aria-label="快速连接与运行环境">' +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">连接旧手机</h2>' +
                  '<span class="badge badge-neutral" id="wb-quick-badge">离线</span>' +
                "</div>" +
                '<form class="wb-quick-form" id="wb-quick-connect" novalidate>' +
                  '<div class="wb-quick-form__row">' +
                    '<input class="field-input mono" id="wb-host" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.x.x" value="' + esc(initHost) + '" aria-label="手机局域网 IP">' +
                    '<input class="field-input mono" id="wb-port" type="text" inputmode="numeric" autocomplete="off" value="' + esc(initPort) + '" aria-label="端口">' +
                  "</div>" +
                  '<div class="actions">' +
                    '<button class="btn btn-primary btn-sm grow" type="submit" id="wb-connect-btn">连接终端</button>' +
                    '<button class="btn btn-secondary btn-sm" type="button" id="wb-disconnect-btn" disabled>断开</button>' +
                  "</div>" +
                  '<p class="field-error" id="wb-connect-err" hidden></p>' +
                  '<p class="field-hint">手机与电脑连同一 Wi-Fi，在 App 点击“开始推流”（默认端口 8080）。</p>' +
                "</form>" +
              "</section>" +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">快捷跳转</h2>' +
                  '<kbd class="kbd">⌘K</kbd>' +
                "</div>" +
                '<div class="wb-action-list">' +
                  '<a class="wb-action-item" href="#/devices"><span class="wb-action-item__left">' + ico("smartphone", 14) + ' 设备管理</span><kbd class="kbd">G D</kbd></a>' +
                  '<a class="wb-action-item" href="#/lab"><span class="wb-action-item__left">' + ico("eye", 14) + ' 视觉实验室</span><kbd class="kbd">G L</kbd></a>' +
                  '<a class="wb-action-item" href="#/dataset"><span class="wb-action-item__left">' + ico("database", 14) + ' 数据集工作区</span><kbd class="kbd">G S</kbd></a>' +
                  '<a class="wb-action-item" href="#/train"><span class="wb-action-item__left">' + ico("cpu", 14) + ' 模型训练</span><kbd class="kbd">G T</kbd></a>' +
                  '<a class="wb-action-item" href="#/hardware"><span class="wb-action-item__left">' + ico("plug", 14) + ' 硬件联动</span><kbd class="kbd">G H</kbd></a>' +
                  '<a class="wb-action-item" href="#/performance"><span class="wb-action-item__left">' + ico("activity", 14) + ' 性能分析</span><kbd class="kbd">G P</kbd></a>' +
                "</div>" +
              "</section>" +

              '<section class="wb-aside-block">' +
                '<div class="wb-aside-block__head">' +
                  '<h2 class="wb-aside-block__title">本机运行环境</h2>' +
                  '<a class="btn btn-ghost btn-xs" href="#/about">能力清单</a>' +
                "</div>" +
                '<div class="wb-kv" id="wb-runtime-kv">' +
                  '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">检测中…</span></div>' +
                  '<div class="wb-kv__row"><span class="wb-kv__k">计算后端</span><span class="wb-kv__v">检测中…</span></div>' +
                  '<div class="wb-kv__row"><span class="wb-kv__k">数据隐私</span><span class="wb-kv__v">纯本地 · 无遥测</span></div>' +
                  '<div class="wb-kv__row"><span class="wb-kv__k">服务地址</span><span class="wb-kv__v">127.0.0.1</span></div>' +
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
            '<span class="mono">约 ' + esc(c.minutes || 10) + " min</span>" +
            '<span class="badge ' + (isDone ? "badge-success" : "badge-neutral") + '">' + (isDone ? "已完成" : "未完成") + "</span>" +
          "</span>" +
        "</a>";
      }).join("");

      var pageNames = {
        devices: { name: "设备管理", desc: "旧手机、ESP32 与本地主机状态检查", icon: "smartphone" },
        lab: { name: "视觉实验室", desc: "实时帧流与 5 种 OpenCV 处理管线", icon: "eye" },
        dataset: { name: "数据集工作区", desc: "按采集批次管理样本、体检与划分", icon: "database" },
        train: { name: "模型训练", desc: "MobileNetV3Small 迁移学习与导出", icon: "cpu" },
        deploy: { name: "手机部署与推理", desc: "TFLite 模型包离线导入指南", icon: "download" },
        hardware: { name: "硬件联动", desc: "ESP32 手动验证与四态回执记录", icon: "plug" },
        performance: { name: "性能分析", desc: "传输帧率实测采样与报告导出", icon: "activity" },
      };

      function renderRecent() {
        var recent = (PVL.store && PVL.store.lastVisited) || [];
        if (!recent.length) {
          recentList.innerHTML =
            '<div class="ws-empty-row">' +
              "<span>尚无最近打开记录。无需连接手机即可在视觉实验室加载本地示例图，或直接查看本机数据集。</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/lab">打开视觉实验室</a>' +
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

      // 根据真实 API 状态渲染 7 阶段路径条与诚实的“下一步建议”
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
            name: "连接旧手机",
            dot: phoneOnline ? "green" : (phoneConn ? "amber" : ""),
            state: phoneOnline ? "已推流" : (phoneConn ? (d.state_label || "连接中") : "离线"),
          },
          {
            href: "#/lab",
            name: "视觉实验",
            dot: phoneOnline ? "green" : "",
            state: phoneOnline ? "实时流就绪" : "可本地演练",
          },
          {
            href: "#/dataset",
            name: "数据集采集",
            dot: dsListData.length > 0 ? "green" : "",
            state: state.datasets === null ? "读取中…" : (dsListData.length ? (dsListData.length + " 个数据集") : "尚未创建"),
          },
          {
            href: "#/train",
            name: "模型训练",
            dot: trainRunning ? "blue" : (e && e.ready ? "green" : (e ? "amber" : "")),
            state: trainRunning ? ("训练中 " + (t.percent || 0) + "%") : (e ? (e.ready ? "环境就绪" : "需安装 TF") : "检测中…"),
          },
          {
            href: "#/deploy",
            name: "端侧部署",
            dot: hasExport ? "green" : "",
            state: hasExport ? "已有模型包" : "手机手动导入",
          },
          {
            href: "#/hardware",
            name: "硬件联动",
            dot: h && h.connected ? (h.simulated ? "amber" : "green") : "",
            state: h && h.connected ? (h.simulated ? "软件模拟" : "已连接") : "离线",
          },
          {
            href: "#/performance",
            name: "性能分析",
            dot: p && p.running ? "blue" : (p && p.has_record ? "green" : ""),
            state: p && p.running ? "采样中" : (p && p.has_record ? "已有记录" : "待采样"),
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

        // 推导真实、诚实、不强迫顺序的“可执行下一步”
        var summary = "";
        var ctaLabel = "";
        var ctaHref = "";
        if (trainRunning) {
          summary = "后台训练任务正在执行（" + (t.percent || 0) + "%），可查看实时曲线与日志。";
          ctaLabel = "查看训练进度";
          ctaHref = "#/train";
        } else if (p && p.running) {
          summary = "性能采样正在运行，保持当前推流稳定以获得准确传输口径。";
          ctaLabel = "查看采样";
          ctaHref = "#/performance";
        } else if (phoneOnline) {
          summary = "旧手机 " + (d.device || d.host) + " 正在推流，可直接测试 5 种 OpenCV 视觉模式或前往采集样本。";
          ctaLabel = "打开视觉实验室";
          ctaHref = "#/lab";
        } else if (hasExport) {
          summary = "检测到已导出的 TFLite 模型包，可按指南手动导入手机 App 执行本地离线推理。";
          ctaLabel = "查看部署步骤";
          ctaHref = "#/deploy";
        } else if (dsListData.length > 0) {
          summary = "当前未连接旧手机；本机已有 " + dsListData.length + " 个数据集，可先在右侧连接手机，或直接进入视觉实验室用本地示例图演练算法。";
          ctaLabel = "管理设备 / 连接";
          ctaHref = "#/devices";
        } else {
          summary = "当前未连接旧手机。可在右侧输入手机局域网 IP 建立推流，或无需硬件直接在视觉实验室加载本地示例图体验滤波。";
          ctaLabel = "打开视觉实验室";
          ctaHref = "#/lab";
        }

        nextStrip.innerHTML =
          '<span class="wb-next-strip__text">' +
            statusDot(trainRunning || (p && p.running) ? "blue" : (phoneOnline ? "green" : "")) +
            "<strong>可执行下一步</strong>" +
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
        var devBadge = '<span class="badge badge-neutral">离线</span>';
        var devSub = "未建立局域网 MJPEG 会话 · 默认端口 8080";
        var devMetric = "— 未采集";
        if (d && d.connected) {
          if (d.state === "Streaming" && !d.frame_stale) {
            devDot = "green";
            devBadge = '<span class="badge badge-success">推流中</span>';
          } else if (d.state === "Error") {
            devDot = "red";
            devBadge = '<span class="badge badge-danger">连接异常</span>';
          } else {
            devDot = "amber";
            devBadge = '<span class="badge badge-warning">' + esc(d.frame_stale ? "画面中断" : (d.state_label || d.state)) + "</span>";
          }
          devSub = (d.device || "Android 终端") + " · " + (d.host || "") + ":" + (d.port || 8080) +
            (d.width && d.height ? (" · " + d.width + "×" + d.height) : "");
          devMetric = d.receive_fps !== null && d.receive_fps !== undefined ? (d.receive_fps + " fps") : "— 未采集";
        }

        var hwDot = h && h.connected ? (h.simulated ? "amber" : "green") : "";
        var hwBadge = h && h.connected
          ? (h.simulated ? '<span class="badge badge-warning">软件模拟</span>' : '<span class="badge badge-success">真实控制器</span>')
          : '<span class="badge badge-neutral">离线</span>';
        var hwSub = h && h.connected
          ? (h.simulated ? "软件模拟链路（不驱动真实硬件 LED）" : (h.host + ":" + h.port + " · 目标 " + (h.target || "led0")))
          : "ESP32 局域网控制器（:8081），也支持无硬件软件模拟";

        var trState = (t && t.state) || "idle";
        var trDot = trState === "running" || trState === "cancelling" ? "blue"
          : (trState === "done" ? "green" : (trState === "error" ? "red" : ""));
        var trMap = {
          idle: ["badge-neutral", "空闲"],
          running: ["badge-info", "训练中 " + ((t && t.percent) || 0) + "%"],
          cancelling: ["badge-warning", "取消中"],
          done: ["badge-success", "已完成"],
          cancelled: ["badge-warning", "已取消"],
          error: ["badge-danger", "失败"],
        };
        var trInfo = trMap[trState] || ["badge-neutral", trState];
        var trSub = trState === "running"
          ? ("数据集 " + (t.dataset_name || "—") + " · Epoch " + (t.epoch || 0) + "/" + (t.total_epochs || 0))
          : (state.env && !state.env.ready
              ? "未安装 TensorFlow（仅影响模型训练与导出，预览与采集不受影响）"
              : "本地后台线程就绪，支持 MobileNetV3Small 迁移学习");

        var pfPhase = (p && p.phase) || "idle";
        var pfDot = p && p.running ? "blue" : (pfPhase === "finished" ? "green" : "");
        var pfBadge = p && p.running
          ? '<span class="badge badge-info">' + (pfPhase === "warmup" ? "预热中" : "采样中") + "</span>"
          : (pfPhase === "finished" ? '<span class="badge badge-success">已有记录</span>' : '<span class="badge badge-neutral">空闲</span>');
        var pfSub = p && p.running
          ? ("采样进行中 " + PVL.formatTime(p.elapsed) + " / " + PVL.formatTime(p.total))
          : (pfPhase === "finished" ? "已完成实测采样，可导出 CSV / 摘要 / JSON" : "连接手机后按“预热 → 固定时长”统计真实传输帧率");

        nodesList.innerHTML =
          '<div class="ws-row ws-row--interactive" data-href="#/devices" data-ctx="phone">' +
            '<span class="ws-row__lead">' + ico("smartphone", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(devDot) + '<span class="ws-row__title">Android 旧手机视觉终端</span>' + devBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(devSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta">' +
              '<span class="mono">' + esc(devMetric) + "</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/lab">视觉实验</a>' +
            "</span>" +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/hardware">' +
            '<span class="ws-row__lead">' + ico("plug", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(hwDot) + '<span class="ws-row__title">ESP32 硬件控制器</span>' + hwBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(hwSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta">' +
              '<span class="mono">' + esc(h && h.connected && !h.simulated ? (h.host + ":" + h.port) : "—") + "</span>" +
              '<a class="btn btn-ghost btn-xs" href="#/hardware">管理</a>' +
            "</span>" +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/train">' +
            '<span class="ws-row__lead">' + ico("cpu", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(trDot) + '<span class="ws-row__title">本地模型训练引擎</span><span class="badge ' + trInfo[0] + '">' + esc(trInfo[1]) + "</span></span>" +
              '<span class="ws-row__sub">' + esc(trSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta"><a class="btn btn-ghost btn-xs" href="#/train">打开</a></span>' +
          "</div>" +

          '<div class="ws-row ws-row--interactive" data-href="#/performance">' +
            '<span class="ws-row__lead">' + ico("activity", 15) + "</span>" +
            '<span class="ws-row__main">' +
              '<span class="ws-row__title-line">' + statusDot(pfDot) + '<span class="ws-row__title">传输性能采样任务</span>' + pfBadge + "</span>" +
              '<span class="ws-row__sub">' + esc(pfSub) + "</span>" +
            "</span>" +
            '<span class="ws-row__meta"><a class="btn btn-ghost btn-xs" href="#/performance">查看</a></span>' +
          "</div>";

        if (d && d.connected) {
          quickBadge.textContent = d.state === "Streaming" ? "在线" : (d.state_label || "连接中");
          quickBadge.className = "badge " + (d.state === "Streaming" ? "badge-success" : "badge-warning");
          disconnectBtn.disabled = false;
          connectBtn.textContent = "重新连接";
          if (d.host && !hostInput.value) hostInput.value = d.host;
          if (d.port) portInput.value = String(d.port);
        } else {
          quickBadge.textContent = "离线";
          quickBadge.className = "badge badge-neutral";
          disconnectBtn.disabled = true;
          connectBtn.textContent = "连接终端";
        }
        renderPipelineAndNext();
      }

      function renderDatasets() {
        if (state.datasetsError) {
          dsCount.textContent = "!";
          dsMeta.textContent = "数据集读取异常";
          dsList.innerHTML = '<div class="ws-empty-row"><span>读取本机数据集失败：' + esc(state.datasetsError) + "</span></div>";
          return;
        }
        var list = Array.isArray(state.datasets) ? state.datasets : [];
        dsCount.textContent = String(list.length);
        dsMeta.textContent = list.length
          ? ("本机数据集 " + list.length + " 个" + (state.currentDs && state.currentDs.opened ? (" · 当前打开 " + state.currentDs.name) : ""))
          : "本机暂无数据集";

        if (!list.length) {
          dsList.innerHTML =
            '<div class="ws-empty-row">' +
              "<span>本机尚未创建数据集。进入数据集工作区可按类别与批次采集样本。</span>" +
              '<a class="btn btn-secondary btn-xs" href="#/dataset">' + ico("plus", 12) + " 创建数据集</a>" +
            "</div>";
        } else {
          dsList.innerHTML = list.slice(0, 6).map(function (item) {
            var isOpen = Boolean(state.currentDs && state.currentDs.opened && state.currentDs.root === item.root);
            return '<div class="ws-row" data-ds-root="' + esc(item.root) + '">' +
              '<span class="ws-row__lead">' + ico("database", 14) + "</span>" +
              '<span class="ws-row__main">' +
                '<span class="ws-row__title-line">' +
                  '<span class="ws-row__title">' + esc(item.name) + "</span>" +
                  (isOpen ? '<span class="badge badge-info">当前打开</span>' : "") +
                "</span>" +
                '<span class="ws-row__sub mono">' + esc(item.root) + "</span>" +
              "</span>" +
              '<span class="ws-row__meta">' +
                '<span class="mono">' + esc(String(item.classes)) + " 类 · " + esc(String(item.samples)) + " 样本</span>" +
                '<button class="btn btn-secondary btn-xs" type="button" data-open-ds="' + esc(item.root) + '">' +
                  (isOpen ? "进入工作区" : "打开") + "</button>" +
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
                  '<span class="ws-row__title">最近模型产物：' + esc(pkgName || lr.dataset_name || "训练输出") + "</span>" +
                  '<span class="badge ' + (lr.export_state === "done" ? "badge-success" : "badge-neutral") + '">' +
                    (lr.export_state === "done" ? "已导出 TFLite" : "未导出") + "</span>" +
                "</span>" +
                '<span class="ws-row__sub mono">' + esc(pkg || lr.output_dir) + "</span>" +
              "</span>" +
              '<span class="ws-row__meta">' +
                (pkg ? '<button class="btn btn-ghost btn-xs" type="button" id="wb-copy-pkg">复制路径</button>' : "") +
                '<a class="btn btn-secondary btn-xs" href="#/deploy">部署指南</a>' +
              "</span>" +
            "</div>";
          var copyBtn = lastRunSlot.querySelector("#wb-copy-pkg");
          if (copyBtn) {
            copyBtn.addEventListener("click", function () {
              if (PVL.copyText) PVL.copyText(pkg, "模型包路径已复制");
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
          envMeta.textContent = "训练环境未知";
          runtimeKv.innerHTML =
            '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">—</span></div>' +
            '<div class="wb-kv__row"><span class="wb-kv__k">数据隐私</span><span class="wb-kv__v">纯本地 · 无遥测</span></div>' +
            '<div class="wb-kv__row"><span class="wb-kv__k">服务地址</span><span class="wb-kv__v">127.0.0.1</span></div>';
          return;
        }
        envMeta.textContent = e.ready
          ? ("TensorFlow " + (e.tensorflow_version || "") + (e.gpu ? " · GPU 就绪" : " · CPU 模式"))
          : "未安装训练依赖（预览与采集可用）";

        runtimeKv.innerHTML =
          '<div class="wb-kv__row"><span class="wb-kv__k">TensorFlow</span><span class="wb-kv__v">' +
            (e.tensorflow ? esc(e.tensorflow_version || "已安装") : '<span style="color:var(--status-amber)">未安装</span>') + "</span></div>" +
          '<div class="wb-kv__row"><span class="wb-kv__k">计算后端</span><span class="wb-kv__v">' +
            (e.gpu ? esc((e.gpu_devices || []).join(", ")) : "CPU") + "</span></div>" +
          '<div class="wb-kv__row"><span class="wb-kv__k">数据隐私</span><span class="wb-kv__v">纯本地 · 无遥测</span></div>' +
          '<div class="wb-kv__row"><span class="wb-kv__k">服务地址</span><span class="wb-kv__v">127.0.0.1</span></div>';
        renderPipelineAndNext();
      }

      // 独立渐进式加载：单接口失败隔离在各自区块，不互相阻断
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
          { label: "打开设备管理", shortcut: "G D", action: function () { location.hash = "#/devices"; } },
          { label: "打开视觉实验室", shortcut: "G L", action: function () { location.hash = "#/lab"; } },
          { sep: true },
          {
            label: "复制设备地址",
            disabled: !connected,
            action: function () {
              if (connected && PVL.copyText) PVL.copyText(state.device.host + ":" + state.device.port, "已复制设备地址");
            },
          },
          { label: "断开设备连接", danger: true, disabled: !connected, action: function () { disconnectBtn.click(); } },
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
          PVL.toast("打开数据集失败：" + PVL.describeError(error).message, "danger");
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
          connectErr.textContent = "请输入手机局域网 IP 地址";
          hostInput.focus();
          return;
        }
        if (!(port >= 1 && port <= 65535)) {
          connectErr.hidden = false;
          connectErr.textContent = "端口需在 1–65535 之间";
          portInput.focus();
          return;
        }
        connectBtn.disabled = true;
        connectBtn.textContent = "握手中…";
        try {
          state.device = await PVL.api("/api/device/connect", { method: "POST", body: { host: host, port: port } });
          if (PVL.rememberPhoneAddress) PVL.rememberPhoneAddress(host + ":" + port);
          if (PVL.log) PVL.log("ok", "device", "已从工作台连接手机 " + host + ":" + port);
          PVL.toast("已连接 " + host + ":" + port, "success");
          PVL.refreshGlobalStatus();
          renderNodes();
        } catch (error) {
          var info = PVL.describeError(error);
          connectErr.hidden = false;
          connectErr.textContent = info.message;
          if (PVL.log) PVL.log("error", "device", "工作台连接失败: " + info.message);
          PVL.toast("连接失败：" + info.message, "danger");
        } finally {
          if (!disposed) {
            connectBtn.disabled = false;
            connectBtn.textContent = state.device && state.device.connected ? "重新连接" : "连接终端";
          }
        }
      });

      disconnectBtn.addEventListener("click", async function () {
        try {
          await PVL.api("/api/device/disconnect", { method: "POST", body: {} });
          state.device = { connected: false, state: "disconnected", state_label: "未连接" };
          if (PVL.log) PVL.log("info", "device", "已从工作台断开手机");
          PVL.toast("已断开手机连接", "info");
          PVL.refreshGlobalStatus();
          renderNodes();
        } catch (error) {
          PVL.toast("断开失败：" + PVL.describeError(error).message, "danger");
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

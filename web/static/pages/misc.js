/**
 * Continuum — 学习进度、使用帮助、关于 Continuum（全双语参考文档体系）
 *
 * 诚实原则：
 *   - 进度只保存在本机浏览器 localStorage，无账号、无云同步、无遥测；
 *   - “关于 Continuum”展示真实版本号、项目介绍、运行环境、能力边界与 GitHub 开源仓库链接；
 *   - 中英文表达内容 100% 一致，绝不虚构未实现能力。
 */
(function () {
  "use strict";

  function bi(zh, en) {
    return (window.PVL && typeof PVL.bi === "function") ? PVL.bi(zh, en) : zh;
  }

  function isEn() {
    return Boolean(window.PVL && typeof PVL.isEn === "function" && PVL.isEn());
  }

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function capabilityRow(name, tone, statusLabel, description) {
    var esc = PVL.escapeHtml;
    var badge = {
      success: "badge-success",
      info: "badge-info",
      warning: "badge-warning",
      neutral: "badge-neutral",
    }[tone] || "badge-neutral";
    return "<tr>" +
      "<td><strong>" + esc(name) + "</strong></td>" +
      '<td><span class="badge ' + badge + '">' + esc(statusLabel) + "</span></td>" +
      '<td style="color:var(--text-secondary)">' + esc(description) + "</td>" +
    "</tr>";
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  // ---- 1. 学习进度 / Learning Progress ----
  window.PVL_PAGES.progress = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var order = PVL.lessonOrder();
      var courses = (typeof PVL.coursesLocalized === "function") ? PVL.coursesLocalized() : PVL.courses();
      var completed = PVL.store.completedLessons || [];
      var doneCount = order.filter(function (id) { return completed.includes(id); }).length;
      var percent = order.length ? Math.round((doneCount / order.length) * 100) : 0;
      var recent = PVL.store.lastVisited || [];

      var rows = order.map(function (id, index) {
        var course = courses[id] || {};
        var isDone = completed.includes(id);
        return "<tr>" +
          '<td class="mono" style="color:var(--text-tertiary)">' + String(index + 1).padStart(2, "0") + "</td>" +
          '<td><a href="#/learn/' + esc(id) + '">' + esc(course.title || id) + "</a></td>" +
          '<td class="mono" style="color:var(--text-secondary)">' + esc(String(course.minutes || 10)) + " " + esc(bi("分钟", "min")) + "</td>" +
          '<td><span class="badge ' + (isDone ? "badge-success" : "badge-neutral") + '">' + esc(isDone ? bi("已完成", "Completed") : bi("未完成", "Not started")) + "</span></td>" +
          '<td style="text-align:right"><a class="btn btn-ghost btn-xs" href="#/learn/' + esc(id) + '">' + esc(isDone ? bi("复习", "Review") : bi("开始", "Start")) + "</a></td>" +
        "</tr>";
      }).join("");

      var pageNames = {
        devices: bi("设备管理", "Devices"),
        lab: bi("视觉实验室", "Vision Lab"),
        dataset: bi("数据集工作区", "Dataset Workspace"),
        train: bi("模型训练", "Model Training"),
        deploy: bi("手机部署与推理", "Phone Deployment"),
        hardware: bi("硬件联动", "Hardware Control"),
        performance: bi("性能分析", "Performance Analysis"),
      };
      var locale = isEn() ? "en-US" : "zh-CN";
      var recentRows = recent.length
        ? recent.map(function (item) {
            var when = item.at ? new Date(item.at) : null;
            var stamp = when && !isNaN(when.getTime()) ? when.toLocaleString(locale, { hour12: false }) : "";
            return '<div class="dev-param-row">' +
              '<a href="#/' + esc(item.page) + '" style="color:var(--text-primary);font-weight:500">' + esc(pageNames[item.page] || item.page) + "</a>" +
              '<span class="dev-param-row__v" style="color:var(--text-tertiary)">' + esc(stamp) + "</span>" +
            "</div>";
          }).join("")
        : '<p class="field-hint">' + esc(bi("尚未记录近期访问的工作台页面。", "No recently visited workbench pages recorded yet.")) + "</p>";

      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div><h1>" + esc(bi("学习进度与访问记录", "Learning Progress & Activity")) + "</h1>" +
              '<p class="page-lede">' + esc(bi(
                "进度仅保存在本机浏览器 localStorage 中，不上传云端。清除浏览器存储将重置本地记录。",
                "Progress is stored strictly in local browser localStorage and never uploaded to the cloud. Clearing browser storage resets local records."
              )) + "</p></div>" +
              '<a class="btn btn-secondary btn-sm" href="#/learn">' + ico("book", 13) + " " + esc(bi("前往学习中心", "Open Learning Center")) + "</a>" +
            "</div>" +
          "</section>" +

          '<div class="doc-summary-grid">' +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">' + esc(bi("已完成课程", "Completed Lessons")) + '</span><span class="doc-summary-cell__v">' + doneCount + " / " + order.length + " " + esc(bi("课", "lessons")) + "</span></div>" +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">' + esc(bi("完成比例", "Completion Rate")) + '</span><span class="doc-summary-cell__v">' + percent + "%</span></div>" +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">' + esc(bi("最近访问工作台", "Recent Workbench Visits")) + '</span><span class="doc-summary-cell__v">' + recent.length + " " + esc(bi("条记录", "entries")) + "</span></div>" +
          "</div>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("checkCircle", 14) + " " + esc(bi("课程完成明细", "Lesson Completion Breakdown")) + "</span></div>" +
            '<div class="doc-surface">' +
              '<table class="table"><thead><tr><th style="width:48px">#</th><th>' + esc(bi("课程名称", "Lesson")) + '</th><th style="width:92px">' + esc(bi("预计时长", "Est. Time")) + '</th><th style="width:110px">' + esc(bi("状态", "Status")) + '</th><th style="width:82px"></th></tr></thead>' +
              "<tbody>" + rows + "</tbody></table>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("activity", 14) + " " + esc(bi("最近访问的实验工作台", "Recently Visited Workspaces")) + "</span></div>" +
            '<div class="doc-surface doc-surface--padded"><div class="dev-param-list">' + recentRows + "</div></div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + esc(bi("版本边界（当前版本不做）", "Scope Boundaries (Not Included in This Release)")) + "</span></div>" +
            '<div class="doc-surface doc-surface--padded">' +
              '<ul class="goal-list">' +
                "<li>" + esc(bi("账号系统与云端同步（与纯本地隐私优先定位不符）", "User accounts and cloud sync (intentionally excluded to preserve local-first privacy)")) + "</li>" +
                "<li>" + esc(bi("多设备集群同时接入（当前一次连接一部旧手机）", "Multi-device fleet connections (currently connects to one repurposed phone at a time)")) + "</li>" +
                "<li>" + esc(bi("目标检测、实例分割与 YOLO 训练（当前仅支持 MobileNetV3Small 图像分类）", "Object detection, instance segmentation, and YOLO training (currently supports MobileNetV3Small image classification only)")) + "</li>" +
                "<li>" + esc(bi("网页端自动推送模型至手机（需手动传输并在手机 App 导入）", "Automatic OTA model push from the browser (requires manual transfer and import in the Android app)")) + "</li>" +
              "</ul>" +
            "</div>" +
          "</section>" +
        "</div>";
    },
  };

  // ---- 2. 使用帮助 / Help & Troubleshooting ----
  window.PVL_PAGES.help = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div><h1>" + esc(bi("使用帮助与故障排查", "Help & Troubleshooting")) + "</h1>" +
              '<p class="page-lede">' + esc(bi(
                "从连接第一部旧手机到导出离线分类模型，遇到异常按现象对照下方排查表处理。",
                "From connecting your first repurposed Android phone to exporting an offline classification model—match any issue against the diagnostics table below."
              )) + "</p></div>" +
              '<a class="btn btn-secondary btn-sm" href="#/devices">' + ico("smartphone", 13) + " " + esc(bi("前往设备管理", "Open Devices")) + "</a>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("layers", 14) + " " + esc(bi("快速上手：五步闭环", "Quick Start: Five-Step Loop")) + "</span></div>" +
            '<ol class="dp-step-list">' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">1</span><div><div class="dp-step-row__title">' + esc(bi("同局域网 Wi-Fi 准备", "Join the Same LAN Wi-Fi")) + '</div><div class="dp-step-row__body">' + esc(bi(
                "确认电脑与旧手机连接至同一 Wi-Fi（关闭 AP 隔离，避免访客网络或蜂窝流量）。",
                "Ensure both your computer and Android phone are on the same Wi-Fi network (disable AP isolation; avoid guest Wi-Fi or cellular data)."
              )) + "</div></div></li>" +
              '<li class="dp-step-row"><span class="dp-step-row__idx">2</span><div><div class="dp-step-row__title">' + esc(bi("旧手机开启视频推流", "Start Video Streaming on the Phone")) + '</div><div class="dp-step-row__body">' + esc(bi(
                "在旧手机启动 PhoneVision Lab App，点击“开始推流”并记下界面显示的局域网 IP（默认端口 8080）。",
                "Launch the PhoneVision Lab Android app, tap Start Streaming, and note the displayed LAN IP address (default port 8080)."
              )) + "</div></div></li>" +
              '<li class="dp-step-row"><span class="dp-step-row__idx">3</span><div><div class="dp-step-row__title">' + esc(bi("接入视觉实验室验证画面", "Verify Live Stream in Vision Lab")) + '</div><div class="dp-step-row__body">' +
                bi(
                  '在 <a href="#/devices">设备管理</a> 或 <a href="#/lab">视觉实验室</a> 填写 IP 连接；手边无手机时可先加载内置本地示例图体验 5 种 OpenCV 模式。',
                  'Enter the IP in <a href="#/devices">Devices</a> or <a href="#/lab">Vision Lab</a> to connect; if no phone is handy, load the built-in sample image to try all 5 OpenCV modes.'
                ) + "</div></div></li>" +
              '<li class="dp-step-row"><span class="dp-step-row__idx">4</span><div><div class="dp-step-row__title">' + esc(bi("分批次采集并划分数据集", "Capture Batches & Split the Dataset")) + '</div><div class="dp-step-row__body">' +
                bi(
                  '在 <a href="#/dataset">数据集工作区</a> 建立至少 2 个类别，每类至少分 2 个独立批次采集，通过体检后执行按批次划分。',
                  'In <a href="#/dataset">Dataset Workspace</a>, create at least 2 classes, capture at least 2 separate batches per class, pass integrity checks, and run a batch-grouped split.'
                ) + "</div></div></li>" +
              '<li class="dp-step-row"><span class="dp-step-row__idx">5</span><div><div class="dp-step-row__title">' + esc(bi("本地训练、导出并导入手机", "Train Locally, Export & Import on Phone")) + '</div><div class="dp-step-row__body">' +
                bi(
                  '在 <a href="#/train">模型训练</a> 完成本地主机训练并导出 <code>.pvlmodel.zip</code>，再按 <a href="#/deploy">端侧部署</a> 清单手动导入手机离线推理。',
                  'Complete local host training in <a href="#/train">Model Training</a>, export <code>.pvlmodel.zip</code>, and follow the <a href="#/deploy">Phone Deployment</a> checklist for offline mobile inference.'
                ) + "</div></div></li>" +
            "</ol>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("alertTriangle", 14) + " " + esc(bi("常见问题排查表", "Troubleshooting Guide")) + "</span></div>" +
            '<div class="doc-surface">' +
              '<table class="table">' +
                '<thead><tr><th style="width:230px">' + esc(bi("异常现象", "Symptom")) + "</th><th>" + esc(bi("原因与处理建议", "Likely Cause & Resolution")) + "</th></tr></thead><tbody>" +
                "<tr><td><strong>" + esc(bi("无法连接旧手机", "Cannot connect to phone")) + "</strong></td><td>" + esc(bi(
                  "依次检查：手机 App 是否点击开始推流；IP 是否误填占位示例；电脑与手机是否同一子网；Windows 防火墙是否放行 Python 本地服务。",
                  "Check in order: streaming is active in the Android app; IP is not a placeholder; both devices share the same subnet; Windows Firewall allows the local Python process."
                )) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("已连接但画面冻结", "Connected but image is frozen")) + "</strong></td><td>" + esc(bi(
                  "查看顶栏与设备状态是否进入“重连中”或“画面中断”：旧手机息屏或切后台可能暂停相机推流，请保持 App 在前台并点“重连”。",
                  "Check whether status shows Reconnecting or Stream Stalled: screen lock or backgrounding can pause camera capture on older phones. Keep the app in the foreground and click Reconnect."
                )) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("采集提示“无新画面”", "Capture reports “No new frame”")) + "</strong></td><td>" + esc(bi(
                  "系统内置帧号去重以防同一帧重复写入数据集；手机帧率偏低时请稍候或调大连续采集间隔。",
                  "Frame-number deduplication prevents saving duplicate frames into the dataset. When phone FPS is low, wait briefly or increase the burst capture interval."
                )) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("开始训练按钮禁用", "Start Training button is disabled")) + "</strong></td><td>" +
                  bi(
                    "查看模型训练页左侧前置检查清单：常见原因为未安装 TensorFlow（<code>requirements-train.txt</code>）或数据集尚未生成 <code>split.json</code>。",
                    "Inspect the readiness checklist on the left of Model Training: usually TensorFlow (<code>requirements-train.txt</code>) is not installed or <code>split.json</code> has not been generated yet."
                  ) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("导出一致性校验不通过", "Export consistency verification failed")) + "</strong></td><td>" + esc(bi(
                  "说明 TFLite float16 转换误差超出阈值，系统主动拒绝产出有缺陷模型包；建议调整输入尺寸或补充训练样本后重训导出。",
                  "The TFLite float16 conversion drift exceeded the safety threshold, so the exporter refused to emit a defective bundle. Adjust input size or gather more samples, then retrain and re-export."
                )) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("硬件命令“已接收”但灯不亮", "Hardware command “received” but LED stays off")) + "</strong></td><td>" +
                  bi(
                    "<code>received</code> 仅表示 ESP32 收到数据包，不代表物理发光；LED 无物理回读传感器，请目视核验连线与供电。",
                    "<code>received</code> only confirms that the ESP32 received the HTTP payload—not physical illumination. Without a feedback sensor, inspect wiring and power visually."
                  ) + "</td></tr>" +
                "<tr><td><strong>" + esc(bi("性能分析多项显示“— 未采集”", "Performance shows “— Not collected”")) + "</strong></td><td>" + esc(bi(
                  "“— 未采集”不等于 0。当前仅主机传输帧率实测接入，手机端推理、硬件执行耗时尚未上报，功耗固定“不支持”。",
                  "“— Not collected” does not mean zero. Currently only host transport FPS is measured live; mobile inference and hardware execution latency are not yet reported, and power consumption is fixed as Unsupported."
                )) + "</td></tr>" +
                "</tbody>" +
              "</table>" +
            "</div>" +
          "</section>" +

          '<div class="dev-note-line"><strong>' + esc(bi("网络安全边界", "Network Security Boundary")) + "</strong>: " +
            bi(
              "手机局域网推流无身份认证，请仅在可信局域网使用；本地 Web 服务默认仅监听回环地址 <code>127.0.0.1</code>，且不向外部发起任何网络请求。",
              "Phone LAN streaming has no built-in authentication—use it only on trusted local networks. The local web server binds strictly to loopback <code>127.0.0.1</code> and makes zero outbound cloud requests."
            ) + "</div>" +
        "</div>";
    },
  };

  // ---- 3. 关于 Continuum / About Continuum ----
  window.PVL_PAGES.about = {
    render: function (root) {
      var esc = PVL.escapeHtml;
      var disposed = false;
      var meta = (typeof PVL.projectMeta === "function") ? PVL.projectMeta() : {
        brand: "Continuum",
        tagline: "Edge Studio",
        engine: "PhoneVision Lab",
        version: "0.2.0-alpha.1",
        releaseStage: "pre-release",
        license: "MIT License",
        author: "Sansi-34",
        repository: "https://github.com/Sansi-34/phonevision-lab",
        issues: "https://github.com/Sansi-34/phonevision-lab/issues",
        copyrightYear: "2026",
      };

      var health = null;
      var env = null;
      var envLoaded = false;

      function paint() {
        if (disposed) return;
        var version = (health && health.version) ? String(health.version) : meta.version;
        var repoUrl = (health && health.repository) ? String(health.repository) : meta.repository;
        var issuesUrl = repoUrl.replace(/\/+$/, "") + "/issues";
        var licenseLabel = (health && health.license) ? (String(health.license) + " License") : meta.license;
        var engineName = (health && health.engine) ? String(health.engine) : meta.engine;
        var stageLabel = bi("开发预览版", "Pre-release");
        var trainEnvText = !envLoaded
          ? bi("正在检测本地训练环境…", "Checking local training runtime…")
          : (env && env.ready
              ? ("TensorFlow " + (env.tensorflow_version || "") + (env.gpu ? bi(" · GPU 可用", " · GPU available") : bi(" · CPU 模式", " · CPU mode")))
              : bi("未安装训练依赖（requirements-train.txt）", "Optional training deps not installed (requirements-train.txt)"));

        var copySummary = [
          "Continuum (Edge Studio)",
          "Engine: " + engineName,
          "Version: v" + version + " (pre-release)",
          "License: " + licenseLabel,
          "Training Runtime: " + (env && env.ready ? ("TensorFlow " + (env.tensorflow_version || "ready") + (env.gpu ? " (GPU)" : " (CPU)")) : "Not installed / checking"),
          "Repository: " + repoUrl,
        ].join("\n");

        root.innerHTML =
          '<div class="doc-page">' +

            // 1. 品牌身份卡（图标、名称、版本号、项目简介、快捷动作）
            '<section class="about-hero" aria-label="' + esc(bi("项目概览", "Project Identity")) + '">' +
              '<div class="about-hero__main">' +
                '<div class="about-hero__icon"><img src="/icon.svg" alt="Continuum Logo" width="60" height="60"></div>' +
                '<div class="about-hero__copy">' +
                  '<div class="about-hero__title-row">' +
                    '<h1 class="about-hero__title">Continuum</h1>' +
                    '<span class="about-hero__subtitle">Edge Studio</span>' +
                  "</div>" +
                  '<div class="about-hero__badges">' +
                    '<span class="badge badge-info mono">v' + esc(version) + "</span>" +
                    '<span class="badge badge-neutral">' + esc(stageLabel) + "</span>" +
                    '<span class="badge badge-success">' + esc(licenseLabel) + "</span>" +
                    '<span class="badge badge-neutral">' + esc(bi("纯本地运行", "Local-First")) + "</span>" +
                  "</div>" +
                  '<p class="about-hero__desc">' + esc(bi(
                    "Continuum 是一个面向边缘视觉 AI 学习与工程实践的本地化实验工作台（底层引擎：PhoneVision Lab）。它将闲置 Android 手机转化为局域网视觉传感器与端侧推理节点，串联起实时 OpenCV 图像管线、按批次数据集采集与防泄漏划分、本地 MobileNetV3Small 迁移学习、TFLite 一致性导出与 ESP32 硬件联动。",
                    "Continuum is a local-first workbench for hands-on Edge Vision AI learning and engineering (powered by the PhoneVision Lab core engine). It repurposes idle Android phones into LAN vision sensors and on-device inference nodes—unifying live OpenCV pipelines, batch-grouped dataset capture, local MobileNetV3Small transfer learning, verified TFLite export, and ESP32 hardware control."
                  )) + "</p>" +
                "</div>" +
              "</div>" +
              '<div class="about-hero__actions">' +
                '<button class="btn btn-secondary btn-sm" type="button" id="about-copy-info">' + ico("copy", 13) + " " + esc(bi("复制版本信息", "Copy System Info")) + "</button>" +
                '<a class="btn btn-secondary btn-sm" href="/welcome.html">' + esc(bi("项目概览页 ↗", "Project Overview ↗")) + "</a>" +
              "</div>" +
            "</section>" +

            // 2. 核心项目要素四格卡
            '<div class="about-meta-grid">' +
              '<div class="about-meta-cell">' +
                '<span class="about-meta-cell__k">' + esc(bi("当前版本", "Version")) + "</span>" +
                '<span class="about-meta-cell__v mono">v' + esc(version) + "</span>" +
                '<span class="about-meta-cell__sub">' + esc(bi("唯一事实源：version.py", "Source: version.py")) + "</span>" +
              "</div>" +
              '<div class="about-meta-cell">' +
                '<span class="about-meta-cell__k">' + esc(bi("底层引擎", "Core Engine")) + "</span>" +
                '<span class="about-meta-cell__v">' + esc(engineName) + "</span>" +
                '<span class="about-meta-cell__sub">' + esc(bi("与桌面端共享本地数据格式", "Shared format with Desktop")) + "</span>" +
              "</div>" +
              '<div class="about-meta-cell">' +
                '<span class="about-meta-cell__k">' + esc(bi("开源协议", "License")) + "</span>" +
                '<span class="about-meta-cell__v">' + esc(licenseLabel) + "</span>" +
                '<span class="about-meta-cell__sub">' + esc(bi("开放源码 · 自由学习与复用", "Open source & permissive")) + "</span>" +
              "</div>" +
              '<div class="about-meta-cell">' +
                '<span class="about-meta-cell__k">' + esc(bi("隐私与部署架构", "Privacy & Runtime")) + "</span>" +
                '<span class="about-meta-cell__v mono">127.0.0.1</span>' +
                '<span class="about-meta-cell__sub">' + esc(bi("无账号 · 无云端 · 无遥测", "No account · No cloud")) + "</span>" +
              "</div>" +
            "</div>" +

            // 3. 三大设计理念
            '<section class="doc-section">' +
              '<div class="doc-section__head"><span class="doc-section__title">' + ico("layers", 14) + " " + esc(bi("项目理念与设计原则", "Core Design Principles")) + "</span></div>" +
              '<div class="about-pillars">' +
                '<div class="about-pillar">' +
                  '<div class="about-pillar__title">' + ico("smartphone", 14) + " " + esc(bi("旧设备新生", "Repurpose Existing Hardware")) + "</div>" +
                  '<div class="about-pillar__body">' + esc(bi(
                    "不依赖昂贵的专用边缘开发板，用抽屉里的闲置 Android 手机即可完成摄像头推流、数据采集与离线端侧分类推理。",
                    "No costly dedicated edge board required—turn an idle Android phone into a LAN camera node and offline on-device classifier."
                  )) + "</div>" +
                "</div>" +
                '<div class="about-pillar">' +
                  '<div class="about-pillar__title">' + ico("cpu", 14) + " " + esc(bi("完整端到端闭环", "End-to-End Local Loop")) + "</div>" +
                  '<div class="about-pillar__body">' + esc(bi(
                    "从灰度/Canny/HSV/轮廓实验起步，完整覆盖按批次防泄漏划分、本地迁移学习训练、TFLite 导出验证与 ESP32 硬件响应。",
                    "Move seamlessly from grayscale/Canny/HSV/contour filters through leakage-safe batch splits, local transfer learning, verified TFLite export, and ESP32 control."
                  )) + "</div>" +
                "</div>" +
                '<div class="about-pillar">' +
                  '<div class="about-pillar__title">' + ico("shield", 14) + " " + esc(bi("工程诚实与可审计", "Honest & Auditable Telemetry")) + "</div>" +
                  '<div class="about-pillar__body">' + esc(bi(
                    "绝不捏造延迟、精度或硬件执行回执。每一项实测指标、未采集项与已知边界都在界面中如实标注。",
                    "Never fabricates latency, accuracy, or hardware acknowledgements. Every measured metric, uncollected field, and known limit is stated explicitly."
                  )) + "</div>" +
                "</div>" +
              "</div>" +
            "</section>" +

            // 4. 模块真实能力边界矩阵
            '<section class="doc-section">' +
              '<div class="doc-section__head"><span class="doc-section__title">' + ico("checkCircle", 14) + " " + esc(bi("模块真实能力矩阵与边界", "Module Capability Matrix & Boundaries")) + "</span></div>" +
              '<div class="doc-surface">' +
                '<table class="table">' +
                  '<thead><tr><th style="width:190px">' + esc(bi("功能模块", "Module")) + '</th><th style="width:128px">' + esc(bi("当前状态", "Status")) + "</th><th>" + esc(bi("真实实现与边界说明", "Implementation & Boundaries")) + "</th></tr></thead><tbody>" +
                  capabilityRow(
                    bi("旧手机 MJPEG 推流", "Android MJPEG Streaming"),
                    "info",
                    bi("需连接手机", "Phone Required"),
                    bi(
                      "Android App 通过局域网 Camera2 + NanoHTTPD 推送 MJPEG 流，本地服务采用帧号长轮询单帧接口低延迟拉取。尚未在全部老旧机型逐台验收。",
                      "The Android app streams MJPEG over LAN via Camera2 + NanoHTTPD, while the local server delivers low-latency frames via frame-indexed long polling. Not exhaustively verified on every legacy device model."
                    )
                  ) +
                  capabilityRow(
                    bi("OpenCV 五种视觉模式", "5 OpenCV Vision Modes"),
                    "success",
                    bi("现有", "Available"),
                    bi(
                      "原始 / 灰度 / Canny 边缘 / HSV 颜色 / 轮廓（外接框与质心），复用 pc-client 同一套 OpenCV 实现；无真机时支持本地示例图离线滤波演练。",
                      "Original, Grayscale, Canny Edges, HSV Color, and Contours (bounding box + centroid), reusing the exact pc-client OpenCV backend; supports offline sample-image filtering when no phone is connected."
                    )
                  ) +
                  capabilityRow(
                    bi("分类数据集与批次划分", "Dataset & Batch-Grouped Split"),
                    "success",
                    bi("现有", "Available"),
                    bi(
                      "支持创建/切换、类别管理、单次与连续采集、完整性体检与按批次划分 split.json（零跨集泄漏校验）。不包含目标检测标注框功能。",
                      "Supports create/open, class management, single/burst capture, integrity checks, and batch-grouped split.json generation with zero cross-split leakage. Object detection bounding-box annotation is not included."
                    )
                  ) +
                  capabilityRow(
                    bi("本地模型训练", "Local Model Training"),
                    !envLoaded ? "neutral" : (env && env.ready ? "success" : "warning"),
                    !envLoaded ? bi("检测中", "Checking") : (env && env.ready ? bi("环境可用", "Ready") : bi("需训练依赖", "Deps Required")),
                    !envLoaded
                      ? bi("正在探测本地计算主机 TensorFlow 环境…", "Probing local host TensorFlow environment…")
                      : (env && env.ready
                          ? bi(
                              "运行于本地计算主机（非手机）。已检测到 TensorFlow " + (env.tensorflow_version || "") + (env.gpu ? "，检测到 GPU" : "，未检测到 GPU（CPU 训练，不承诺加速）") + "。",
                              "Runs on the local host machine (not on the phone). Detected TensorFlow " + (env.tensorflow_version || "") + (env.gpu ? " with GPU support." : " on CPU (no GPU acceleration promised).")
                            )
                          : bi(
                              "运行于本地计算主机（非手机）。本机尚未安装 TensorFlow（requirements-train.txt），安装后刷新即可启用 MobileNetV3Small 迁移学习。",
                              "Runs on the local host machine (not on the phone). TensorFlow (requirements-train.txt) is not yet installed; install it and re-check to enable MobileNetV3Small transfer learning."
                            ))
                  ) +
                  capabilityRow(
                    bi("TFLite 导出与一致性校验", "TFLite Export & Verification"),
                    "warning",
                    bi("需训练依赖", "Deps Required"),
                    bi(
                      "将 Keras 模型转为 TFLite float16，并用固定验证样本比对 max_abs_error ≤ 0.05 且 Top-1 ≥ 98%；不通过则拒绝产出模型包。",
                      "Converts the trained Keras model to TFLite float16 and validates fixed samples against max_abs_error ≤ 0.05 and Top-1 ≥ 98%; blocks bundle emission if verification fails."
                    )
                  ) +
                  capabilityRow(
                    bi("手机本机离线推理", "On-Device Offline Inference"),
                    "warning",
                    bi("手机端操作", "On-Phone Action"),
                    bi(
                      "需将 .pvlmodel.zip 手动拷贝至旧手机并在 App 内导入，使用 TFLite 2.16.1（CPU 默认）离线推理。网页端不支持自动推送部署。",
                      "Manually copy .pvlmodel.zip to the Android phone and import it inside the app for offline TFLite 2.16.1 (CPU default) inference. Browser OTA push is not supported."
                    )
                  ) +
                  capabilityRow(
                    bi("ESP32 硬件联动", "ESP32 Hardware Control"),
                    "warning",
                    bi("未全面验证", "Partially Verified"),
                    bi(
                      "支持真实局域网 ESP32 HTTP /control 与软件模拟设备四态演练（sent/received/executed/failed）。真机物理点亮链路待全面验收；舵机/电机未开放。",
                      "Supports real LAN ESP32 HTTP /control and a software simulator for 4-state receipts (sent/received/executed/failed). Full physical hardware sign-off is pending; servos/motors are not exposed."
                    )
                  ) +
                  capabilityRow(
                    bi("自动联动规则", "Automated Trigger Rules"),
                    "warning",
                    bi("手机端执行", "Runs on Phone"),
                    bi(
                      "自动规则（连续确认/滞回/冷却）仅在手机端运行；主机端无分类推理输入，网页不提供虚假开关。",
                      "Automated rules (consecutive confirmation, hysteresis, cooldown) execute solely on the phone; the host does not run mobile classification and never exposes fake toggles."
                    )
                  ) +
                  capabilityRow(
                    bi("性能分析与报告导出", "Performance & Report Export"),
                    "warning",
                    bi("部分接入", "Partial Telemetry"),
                    bi(
                      "主机传输帧率（手机采集/主机接收/视口显示/丢帧）为实测数据并支持 CSV/TXT/JSON 导出；手机推理耗时、硬件执行耗时未接入显示“未采集”，功耗固定“不支持”。",
                      "Host transport FPS (camera/receive/display/dropped) is measured live with CSV/TXT/JSON export; mobile inference and hardware latency report “Not collected”, and power consumption is fixed as “Unsupported”."
                    )
                  ) +
                  "</tbody>" +
                "</table>" +
              "</div>" +
            "</section>" +

            // 5. 运行环境与技术栈详情
            '<section class="doc-section">' +
              '<div class="doc-section__head"><span class="doc-section__title">' + ico("server", 14) + " " + esc(bi("技术栈与本地运行环境", "Tech Stack & Local Runtime Environment")) + "</span></div>" +
              '<div class="doc-surface doc-surface--padded">' +
                '<div class="dev-param-list">' +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("产品名称与引擎", "Product & Engine")) + '</span><span class="dev-param-row__v">Continuum · Edge Studio (' + esc(engineName) + ")</span></div>" +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("版本与发布阶段", "Version & Stage")) + '</span><span class="dev-param-row__v mono">v' + esc(version) + " (" + esc(stageLabel) + ")</span></div>" +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("核心技术栈", "Tech Stack")) + '</span><span class="dev-param-row__v">Python 3 · OpenCV · TensorFlow / TFLite · Vanilla JS · Android Camera2 · ESP32 HTTP</span></div>' +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("本地训练依赖", "Training Runtime")) + '</span><span class="dev-param-row__v">' + esc(trainEnvText) + "</span></div>" +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("服务地址与隐私策略", "Endpoint & Privacy")) + '</span><span class="dev-param-row__v">' + esc(bi("127.0.0.1 纯本地 · 无账号 · 无云端 · 无外部 CDN", "127.0.0.1 local loopback · No accounts · No cloud · No external CDN")) + "</span></div>" +
                  '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("本地持久化位置", "Local Persistence")) + '</span><span class="dev-param-row__v mono">localStorage + %LOCALAPPDATA%\\PhoneVisionLab</span></div>' +
                "</div>" +
                '<p class="field-hint" style="margin-top:10px">' + esc(bi(
                  "Web 工作台与 PySide6 桌面客户端、Android App 并列，直接复用 pc-client 同一套 Python 数据集、训练、导出、硬件与性能模块，保持磁盘格式与协议完全一致。",
                  "This Web Workbench runs alongside the PySide6 desktop client and Android app, directly reusing the same pc-client Python modules for datasets, training, export, hardware, and telemetry with identical on-disk formats."
                )) + "</p>" +
              "</div>" +
            "</section>" +

            // 6. 页面最下方：GitHub 开源地址与版权页脚（醒目、可点击新标签页跳转）
            '<section class="doc-section" aria-label="' + esc(bi("开源仓库与作者链接", "Open Source Repository & Author")) + '">' +
              '<div class="doc-section__head"><span class="doc-section__title">' + ico("github", 14) + " " + esc(bi("开源仓库与项目主页", "Open-Source Repository & GitHub")) + "</span></div>" +
              '<div class="about-github-card">' +
                '<div class="about-github-card__left">' +
                  '<div class="about-github-card__icon" aria-hidden="true">' + ico("github", 20) + "</div>" +
                  "<div>" +
                    '<div class="about-github-card__title">' + esc(bi("GitHub 官方仓库", "Official GitHub Repository")) + " · " + esc(meta.author) + "/phonevision-lab</div>" +
                    '<a class="about-github-card__url" id="about-github-link" href="' + esc(repoUrl) + '" target="_blank" rel="noopener noreferrer">' +
                      "<span>" + esc(repoUrl) + "</span>" + ico("externalLink", 12) +
                    "</a>" +
                    '<p class="about-github-card__desc">' + esc(bi(
                      "查看完整源码、Android 端与 ESP32 示例、模型契约文档、版本发布记录，或提交 Issue 反馈问题与改进建议。",
                      "Browse full source code, Android & ESP32 implementations, model contract specs, release history, or open an Issue for bug reports and feature suggestions."
                    )) + "</p>" +
                  "</div>" +
                "</div>" +
                '<div class="about-github-card__actions">' +
                  '<a class="btn btn-primary btn-sm" href="' + esc(repoUrl) + '" target="_blank" rel="noopener noreferrer">' + ico("github", 13) + " " + esc(bi("打开 GitHub ↗", "Open on GitHub ↗")) + "</a>" +
                  '<a class="btn btn-secondary btn-sm" href="' + esc(issuesUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(bi("反馈问题 ↗", "Issues ↗")) + "</a>" +
                  '<button class="btn btn-ghost btn-sm" type="button" id="about-copy-repo">' + ico("copy", 13) + " " + esc(bi("复制地址", "Copy URL")) + "</button>" +
                "</div>" +
              "</div>" +
              '<div class="about-footer-legal">' +
                "<span>© " + esc(meta.copyrightYear) + " " + esc(meta.author) + " · Continuum (" + esc(engineName) + ") · " + esc(licenseLabel) + "</span>" +
                '<span><a href="' + esc(repoUrl) + '" target="_blank" rel="noopener noreferrer">GitHub: ' + esc(meta.author) + "/phonevision-lab ↗</a></span>" +
              "</div>" +
            "</section>" +
          "</div>";

        var copyInfoBtn = root.querySelector("#about-copy-info");
        if (copyInfoBtn) {
          copyInfoBtn.addEventListener("click", function () {
            if (PVL.copyText) {
              PVL.copyText(copySummary, bi("已复制 Continuum 版本与环境信息", "Copied Continuum version and environment info"));
            }
          });
        }
        var copyRepoBtn = root.querySelector("#about-copy-repo");
        if (copyRepoBtn) {
          copyRepoBtn.addEventListener("click", function () {
            if (PVL.copyText) {
              PVL.copyText(repoUrl, bi("已复制 GitHub 仓库地址", "Copied GitHub repository URL"));
            }
          });
        }
      }

      // 首帧即时渲染，避免被 TensorFlow 慢探测阻塞出现短暂白屏
      paint();

      PVL.api("/api/health").then(function (data) {
        health = data;
        paint();
      }).catch(function () {});

      PVL.api("/api/train/environment").then(function (data) {
        env = data;
        envLoaded = true;
        paint();
      }).catch(function () {
        env = null;
        envLoaded = true;
        paint();
      });

      return function cleanup() {
        disposed = true;
      };
    },
  };
})();

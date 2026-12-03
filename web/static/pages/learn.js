/**
 * RePhone AI — 学习中心、课程详情与开源学习路线（Phase 4 统一文档体系）
 *
 * 课程数据来自 courses.js，开源路线来自 open-source.js，纯离线可阅读。
 * 与实验工作台双向衔接：每个核心实验页顶部都有直达对应课程的“原理参考”链接，
 * 课程页底部直达关联实验工作台。
 */
(function () {
  "use strict";

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  // ---- 1. 学习中心 ----
  window.PVL_PAGES.learn = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var order = PVL.lessonOrder();
      var courses = PVL.courses();
      var completed = PVL.store.completedLessons || [];
      var doneCount = order.filter(function (id) { return completed.includes(id); }).length;
      var percent = order.length ? Math.round((doneCount / order.length) * 100) : 0;

      var rows = order.map(function (id, index) {
        var course = courses[id] || {};
        var isDone = completed.includes(id);
        var minutes = course.minutes || 10;
        return '<a class="course-card' + (isDone ? " is-done" : "") + '" href="#/learn/' + esc(id) + '">' +
          '<div class="course-card-head">' +
            '<span class="course-num">' + String(index + 1).padStart(2, "0") + "</span>" +
            '<span class="badge ' + (isDone ? "badge-success" : "badge-neutral") + '">' + (isDone ? "已完成" : "未完成") + "</span>" +
          "</div>" +
          '<h3 class="course-title">' + esc(course.title || id) + "</h3>" +
          '<p class="course-sub">' + esc(course.subtitle || "") + "</p>" +
          '<p class="course-meta">约 ' + minutes + " 分钟 · " + esc(course.level || "入门") + "</p>" +
        "</a>";
      }).join("");

      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div>" +
                "<h1>学习中心</h1>" +
                '<p class="page-lede">八节边缘视觉 AI 原理与实践指南，覆盖“设备接入 → 实时视觉 → 数据集划分 → 模型训练 → 端侧推理 → 硬件联动 → 性能口径”。无手机时也可完整阅读。</p>' +
              "</div>" +
              '<div class="actions">' +
                '<a class="btn btn-secondary btn-sm" href="#/opensource">' + ico("externalLink", 13) + " 开源学习路线</a>" +
                '<a class="btn btn-secondary btn-sm" href="#/lab">' + ico("eye", 13) + " 视觉实验室</a>" +
              "</div>" +
            "</div>" +
            '<div class="row" style="gap:12px;margin-top:6px">' +
              '<div class="progress" style="flex:1;max-width:340px" role="progressbar" aria-valuenow="' + percent + '" aria-valuemin="0" aria-valuemax="100" aria-label="总体学习进度">' +
                '<div class="progress-bar" style="width:' + percent + '%"></div>' +
              "</div>" +
              '<span class="mono" style="font-size:12px;color:var(--text-secondary)">已完成 ' + doneCount + " / " + order.length + " 课（" + percent + "%）</span>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head">' +
              '<span class="doc-section__title">' + ico("book", 14) + " 课程目录</span>" +
              '<span class="field-hint">进度保存在本机浏览器</span>' +
            "</div>" +
            '<div class="course-grid">' + rows + "</div>" +
          "</section>" +

          '<aside class="source-invitation">' +
            "<div>" +
              "<h2>延伸阅读：上游开源项目源码路线</h2>" +
              "<p>沿着 OpenCV、scikit-learn、TensorFlow、TFLite 与 ESP-IDF 官方源码，把平台实验与工程实现打通。</p>" +
            "</div>" +
            '<a class="btn btn-secondary btn-sm" href="#/opensource">查看开源学习路线 →</a>' +
          "</aside>" +

          '<div class="dev-note-line">学习模式仅使用静态图文与示意，无需连接设备；进入各实验工作台后，所有状态与指标均来自真实本地服务与硬件回执。</div>' +
        "</div>";
    },
  };

  // ---- 2. 课程详情 ----
  window.PVL_PAGES.lesson = {
    render: async function (root, params) {
      var esc = PVL.escapeHtml;
      var id = params.id;
      var course = PVL.courseMap()[id];
      if (!course) {
        root.innerHTML =
          '<div class="doc-page"><div class="empty-state">' +
            "<h2>课程不存在</h2>" +
            "<p>没有找到对应课程：" + esc(id) + "</p>" +
            '<a class="btn btn-primary btn-sm" href="#/learn">返回学习中心</a>' +
          "</div></div>";
        return;
      }

      var order = PVL.lessonOrder();
      var index = order.indexOf(id);
      var isDone = PVL.isLessonComplete(id);

      var sectionsHtml = (course.sections || []).map(function (section) {
        var body = (section.paragraphs || []).map(function (text) {
          return '<p class="lesson-p">' + esc(text) + "</p>";
        }).join("");
        if (section.bullets && section.bullets.length) {
          body += '<ul class="goal-list">' + section.bullets.map(function (item) {
            return "<li>" + esc(item) + "</li>";
          }).join("") + "</ul>";
        }
        if (section.steps && section.steps.length) {
          body += '<ol class="dp-step-list" style="margin-top:6px">' + section.steps.map(function (item, i) {
            return '<li class="dp-step-row"><span class="dp-step-row__idx">' + (i + 1) +
              '</span><div class="dp-step-row__body">' + esc(item) + "</div></li>";
          }).join("") + "</ol>";
        }
        if (section.note) {
          body += '<p class="lesson-note">' + esc(section.note) + "</p>";
        }
        return '<section class="doc-surface doc-surface--padded stack stack--sm">' +
          '<h2 style="font-size:15px;font-weight:600;color:var(--text-primary)">' + esc(section.heading) + "</h2>" +
          body +
        "</section>";
      }).join("");

      var demo = course.demo || {};
      var demoRoutes = {
        "image-processing": "/lab",
        dataset: "/dataset",
        training: "/train",
        deploy: "/deploy",
        hardware: "/hardware",
        performance: "/performance",
      };
      var demoHtml = (demo.type && demoRoutes[demo.type])
        ? ('<section class="lesson-demo-strip">' +
            "<div>" +
              '<span class="badge badge-info" style="margin-bottom:4px">对应实验工作台</span>' +
              '<h3 style="font-size:14px;font-weight:600;color:var(--text-primary)">' + esc(demo.title || "前往实验") + "</h3>" +
              '<p class="field-hint" style="margin-top:2px">' + esc(demo.description || "") + "</p>" +
            "</div>" +
            '<a class="btn btn-primary btn-sm" href="#' + demoRoutes[demo.type] + '">进入对应工作台 →</a>' +
          "</section>")
        : "";

      var related = (window.PVL_OPEN_SOURCE || []).filter(function (item) {
        return Array.isArray(item.lessons) && item.lessons.includes(id);
      });
      var relatedHtml = related.length
        ? ('<section class="lesson-sources">' +
            "<h2>关联开源源码阅读</h2>" +
            "<p>延伸对照上游项目实现：</p>" +
            related.map(function (item) {
              return '<a href="#/opensource?stage=' + esc(item.id) + '">' + esc(item.project) + " · " + esc(item.title) + " →</a>";
            }).join("") +
          "</section>")
        : "";

      root.innerHTML =
        '<div class="doc-page">' +
          '<nav class="breadcrumb" aria-label="课程位置">' +
            '<a href="#/learn">学习中心</a><span aria-hidden="true">/</span>' +
            "<span>第 " + (index + 1) + " 课</span>" +
          "</nav>" +

          '<article class="lesson">' +
            '<header class="lesson-head">' +
              '<p class="lesson-eyebrow">第 ' + String(index + 1).padStart(2, "0") + " 课 · 约 " + (course.minutes || 10) + " 分钟</p>" +
              "<h1>" + esc(course.title) + "</h1>" +
              '<p class="lesson-sub">' + esc(course.subtitle || "") + "</p>" +
            "</header>" +

            '<div class="lesson-meta-grid">' +
              '<section class="doc-surface doc-surface--padded stack stack--sm">' +
                '<h2 style="font-size:13px;font-weight:600;color:var(--text-primary)">学习目标</h2>' +
                '<ul class="goal-list">' + (course.goals || []).map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("") + "</ul>" +
              "</section>" +
              '<section class="doc-surface doc-surface--padded stack stack--sm">' +
                '<h2 style="font-size:13px;font-weight:600;color:var(--text-primary)">需要准备</h2>' +
                '<ul class="goal-list">' + (course.prerequisites || []).map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" +
              "</section>" +
            "</div>" +

            '<div class="lesson-sections">' + sectionsHtml + "</div>" +

            '<section class="doc-surface doc-surface--padded stack stack--sm">' +
              '<h2 style="font-size:13px;font-weight:600;color:var(--text-primary)">完成自检标志</h2>' +
              '<ul class="goal-list">' + (course.checklist || []).map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" +
            "</section>" +

            demoHtml +

            '<div class="lesson-actions-bar">' +
              '<label class="checkbox-label">' +
                '<input type="checkbox" id="lesson-done"' + (isDone ? " checked" : "") + ">" +
                "<span>标记本课已完成</span>" +
              "</label>" +
              '<div class="lesson-nav">' +
                (index > 0
                  ? '<a class="btn btn-secondary btn-sm" href="#/learn/' + esc(order[index - 1]) + '">← 上一课</a>'
                  : '<a class="btn btn-secondary btn-sm" href="#/learn">返回目录</a>') +
                (index < order.length - 1
                  ? '<a class="btn btn-primary btn-sm" href="#/learn/' + esc(order[index + 1]) + '">下一课 →</a>'
                  : '<a class="btn btn-primary btn-sm" href="#/lab">进入视觉实验室 →</a>') +
              "</div>" +
            "</div>" +

            relatedHtml +
          "</article>" +
        "</div>";

      var checkbox = root.querySelector("#lesson-done");
      if (checkbox) {
        checkbox.addEventListener("change", function () {
          PVL.markLessonComplete(id, checkbox.checked);
          PVL.toast(checkbox.checked ? "已标记本课完成" : "已取消完成标记", "success");
          PVL.render();
        });
      }
    },
  };

  // ---- 3. 开源学习路线 ----
  window.PVL_PAGES.opensource = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var projects = window.PVL_OPEN_SOURCE || [];
      var hashQuery = (typeof location !== "undefined" && location.hash) ? (location.hash.split("?")[1] || "") : "";
      var params = new URLSearchParams(hashQuery);
      var item = projects.find(function (p) { return p.id === params.get("stage"); }) || projects[0];
      if (!item || !item.guide) {
        root.innerHTML = '<div class="doc-page"><div class="empty-state"><h2>开源路线资料暂未加载</h2><p>请刷新页面重试，或返回学习中心。</p><a class="btn btn-primary btn-sm" href="#/learn">返回学习中心</a></div></div>';
        return;
      }

      var g = item.guide;
      var index = projects.indexOf(item);
      function ext(url, label) {
        return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + " ↗</a>";
      }

      var nav = projects.map(function (p, i) {
        return '<a class="route-stop" href="#/opensource?stage=' + esc(p.id) + '"' + (p === item ? ' aria-current="step"' : "") + ">" +
          '<span class="route-stop-number">' + (i === 5 ? "选" : String(i + 1).padStart(2, "0")) + "</span>" +
          "<span><strong>" + esc(p.category) + "</strong><small>" + esc(p.project) + "</small></span>" +
        "</a>";
      }).join("");

      var reading = g.reading.map(function (r, i) {
        return '<li><span class="reading-order">' + String(i + 1).padStart(2, "0") + "</span><div>" + ext(r[1], r[0]) + "<p>" + esc(r[2]) + "</p></div></li>";
      }).join("");

      root.innerHTML =
        '<div class="doc-page"><div class="source-guide">' +
          '<header class="route-intro">' +
            "<div><h2>沿着开源代码，走通完整边缘视觉项目</h2><p>对应 OpenCV、scikit-learn、TensorFlow、TFLite 与 ESP-IDF 上游文档，每站包含概念重点、源码入口、练习任务与排错清单。</p></div>" +
            '<div class="route-scope"><strong>5 站主线 · 1 条选学支线</strong><span>与 RePhone AI 工作台逐站映射</span></div>' +
          "</header>" +

          '<div class="source-guide-layout">' +
            '<aside class="route-outline">' +
              '<nav class="source-stations" aria-label="选择开源学习阶段"><h2>学习路线</h2>' + nav + "</nav>" +
              '<div class="route-mobile-picker">' +
                '<label class="field-label" for="source-stage-selector">选择学习阶段</label>' +
                '<select class="field-select" id="source-stage-selector">' +
                  projects.map(function (p, i) {
                    return '<option value="' + esc(p.id) + '"' + (p === item ? " selected" : "") + ">" +
                      (i === 5 ? "选学" : String(i + 1).padStart(2, "0")) + " / " + esc(p.category) + " / " + esc(p.project) + "</option>";
                  }).join("") +
                "</select>" +
              "</div>" +
              '<div class="route-outline-note">' +
                '<p>刚接触边缘视觉 AI？</p><a href="#/learn">先读 8 节入门课程 →</a>' +
                "<p>相机开发为选学支线，直接使用现成手机 App 可跳过。</p>" +
              "</div>" +
            "</aside>" +

            '<article class="route-article source-project" id="source-' + esc(item.id) + '" aria-labelledby="route-title">' +
              '<header class="route-article-head">' +
                '<div class="route-position"><span class="badge badge-neutral">' + (index === 5 ? "开发支线" : ("主线第 " + (index + 1) + " 站")) + "</span><span>" + esc(item.level) + "</span></div>" +
                '<h2 id="route-title">' + esc(item.title) + "</h2>" +
                "<p>" + esc(item.why) + "</p>" +
                '<div class="route-project-links">' + ext(item.repo, item.project + " 仓库") + ext(item.entry, item.entryLabel) + "</div>" +
              "</header>" +

              '<dl class="route-preparation">' +
                "<div><dt>需要准备</dt><dd>" + esc(g.equipment) + "</dd></div>" +
                "<div><dt>资料语言</dt><dd>" + esc(item.language) + "</dd></div>" +
              "</dl>" +
              '<div class="route-prep-copy"><p>' + esc(item.prepare) + "</p><span>对应平台课程：" +
                item.lessons.map(function (lid) { return '<a href="#/learn/' + esc(lid) + '">第 ' + esc(lid.slice(1)) + " 课</a>"; }).join("、") +
              "</span></div>" +

              '<nav class="route-inpage" aria-label="本阶段内容">' +
                '<a href="#/opensource?stage=' + esc(item.id) + '&section=concepts">知识重点</a>' +
                '<a href="#/opensource?stage=' + esc(item.id) + '&section=reading">阅读清单</a>' +
                '<a href="#/opensource?stage=' + esc(item.id) + '&section=practice">动手练习</a>' +
                '<a href="#/opensource?stage=' + esc(item.id) + '&section=check">学习自查</a>' +
              "</nav>" +

              '<section class="route-section" id="source-concepts" tabindex="-1">' +
                '<div class="route-section-title"><h3>先理解这三个概念</h3><span>' + esc(g.focus) + "</span></div>" +
                '<dl class="concept-list">' + g.concepts.map(function (c) { return "<div><dt>" + esc(c[0]) + "</dt><dd>" + esc(c[1]) + "</dd></div>"; }).join("") + "</dl>" +
              "</section>" +

              '<section class="route-section" id="source-reading" tabindex="-1">' +
                '<div class="route-section-title"><h3>带着问题读源码</h3><span>按顺序阅读上游资料</span></div>' +
                '<ol class="reading-list">' + reading + "</ol>" +
                '<p class="route-reading-note">先梳理输入、处理与输出边界，再回到工作台对照实测。</p>' +
              "</section>" +

              '<section class="route-section" id="source-practice" tabindex="-1">' +
                '<div class="route-section-title"><h3>动手练习</h3><span>本站设计的实践任务</span></div>' +
                '<div class="practice-brief">' +
                  "<h4>" + esc(g.workshop.title) + "</h4><p>" + esc(g.workshop.brief) + "</p>" +
                  "<ol>" + g.workshop.tasks.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ol>" +
                  '<div class="practice-outputs"><strong>本次练习产物</strong><ul>' + g.workshop.outputs.map(function (o) { return "<li>" + esc(o) + "</li>"; }).join("") + "</ul></div>" +
                  '<a class="btn btn-primary btn-sm" href="#/' + esc(item.practice) + '">' + esc(item.practiceLabel) + " →</a>" +
                "</div>" +
              "</section>" +

              '<section class="route-section" id="source-check" tabindex="-1">' +
                '<div class="route-section-title"><h3>合上资料自查</h3><span>不计入课程进度</span></div>' +
                '<ol class="route-questions">' + g.checks.map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ol>" +
                '<p class="route-success"><strong>本阶段完成目标</strong>' + esc(item.result) + "</p>" +
              "</section>" +

              '<section class="route-section">' +
                "<h3>常见排查</h3>" +
                '<div class="route-pitfalls">' + g.pitfalls.map(function (p) { return "<details><summary>" + esc(p[0]) + "</summary><p>" + esc(p[1]) + "</p></details>"; }).join("") + "</div>" +
                '<p class="source-note">' + esc(item.note) + "</p>" +
              "</section>" +

              '<nav class="route-pagination" aria-label="切换学习阶段">' +
                (index > 0
                  ? '<a href="#/opensource?stage=' + esc(projects[index - 1].id) + '"><small>← 上一站</small><strong>' + esc(projects[index - 1].category) + "</strong></a>"
                  : '<a href="#/learn"><small>← 先补基础</small><strong>平台入门课程</strong></a>') +
                (index < projects.length - 1
                  ? '<a href="#/opensource?stage=' + esc(projects[index + 1].id) + '"><small>' + (index === 4 ? "选学支线 →" : "下一站 →") + "</small><strong>" + esc(projects[index + 1].category) + "</strong></a>"
                  : '<a href="#/lab"><small>回到实践 →</small><strong>进入视觉实验室</strong></a>') +
              "</nav>" +

              '<p class="source-provenance">阅读指引与练习由本站整理，原文以上游文档为准（核对日期 2026-11-02）。打开外部上游文档需联网，示例未逐一在实机复现。</p>' +
            "</article>" +
          "</div>" +
        "</div></div>";

      var selector = root.querySelector("#source-stage-selector");
      if (selector) {
        selector.addEventListener("change", function () {
          if (projects.some(function (p) { return p.id === selector.value; })) {
            location.hash = "#/opensource?stage=" + selector.value;
          }
        });
      }
      var section = params.get("section");
      if (["concepts", "reading", "practice", "check"].includes(section) && typeof requestAnimationFrame === "function") {
        requestAnimationFrame(function () {
          var target = root.querySelector("#source-" + section);
          if (target) { target.scrollIntoView({ block: "start" }); target.focus({ preventScroll: true }); }
        });
      }
    },
  };
})();

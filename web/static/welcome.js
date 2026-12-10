/* Continuum Overview Page — Bilingual, Light/Dark Theme Sync, and Browser-Side Sobel Study. */
(function () {
  'use strict';

  var STORAGE_KEY = 'phonevision-lab-web/v1';

  var STRINGS = {
    'zh-CN': {
      title: 'Continuum · Edge Studio — 旧手机，新本领。',
      skip: '跳到正文',
      navJourney: '怎么学',
      navSource: '开源路线',
      navPrepare: '开始准备',
      navAbout: '关于',
      navEnter: '进入工作台',
      themeTitle: '切换浅色 / 深色主题',
      heroEyebrow: '本地优先 · 边缘视觉 AI 学习与实践工作台',
      heroTitle: '旧手机，<br><em>新本领。</em>',
      heroDesc: '让抽屉里的旧手机，<br>成为你学习视觉 AI 的第一台设备。',
      heroDetail: '拍下身边的物体，在本地训练自己的分类模型，再部署回手机离线运行。每一步，都在同一套工作台里亲手完成。',
      heroCta: '从第一课开始',
      heroSecondary: '进入工作台',
      heroNote: '不必先准备硬件，打开课程就能直接体验。',
      specTopL: '视觉观察 · Sobel 边缘管线',
      specTopR: '640 × 465 · 静态样本',
      origLabel: '原图',
      edgeLabel: '边缘',
      splitLabel: '拖动滑块，实时对比原图与 Sobel 边缘',
      demoNoteInit: '一张照片，可以从颜色、亮度和边缘去观察。',
      demoNoteReady: '左侧为浏览器端 Sobel 边缘提取，右侧为原始静态样本。',
      demoNoteFail: '边缘预览暂不可用，你仍可查看原图和阅读课程。',
      demoNoteErr: '示例照片未能加载，你仍可通过下方入口开始学习。',
      photoCredit: '示例照片，非实时画面',
      fact1: '节体系化入门课程<br>从像素理解到手机离线推理',
      fact2: '条完整边缘视觉闭环<br>采集 → 体检 → 训练 → 部署',
      fact3: '100% 运行在本地设备<br>零云端上传 · 无需注册账号',
      jEyebrow: '01 / 从好奇，到做出来',
      jTitle: '先看懂一张图，<br>再教手机认出它。',
      jSub: '概念与实验放进同一套界面。读完一课，立刻动手验证一步。',
      step1: 'STEP 01', step1R: '课程 01—03',
      vis1: 'R · G · B<br>↓<br>灰度 / Canny',
      j1Title: '看见图像里的信息',
      j1Body: '连接 Continuum 手机端推流，实时切换灰度、边缘与 HSV 过滤。支持前后摄切换、补光与省电防烧屏模式。',
      j1Link: '看看图像处理课',
      step2: 'STEP 02', step2R: '课程 04—05',
      vis2a: '叶片<small>Class A</small>',
      vis2b: '杯子<small>Class B</small>',
      vis2c: '背景<small>Class C</small>',
      j2Title: '教模型分辨身边的物体',
      j2Body: '按批次采集图片、做数据体检、按批次划分训练与验证集。训练轻量分类模型，再诚实复盘它的误判边界。',
      j2Link: '打开数据集工作区',
      step3: 'STEP 03', step3R: '课程 06—08',
      vis3: 'TFLite 包<small>↓ 手机离线运行</small>',
      j3Title: '让学到的东西，运行起来',
      j3Body: '导出经一致性核验的 .pvlmodel.zip，导入 Continuum Android App 离线推理，并可联动 ESP32 硬件与实测帧率延迟。',
      j3Link: '了解手机部署',
      jFoot: '模型训练需要本地 TensorFlow 环境；手机部署在 Continuum Android App 内完成；硬件实验需另备控制器。',
      sEyebrow: '02 / 顺着源码，继续往里走',
      sTitle: '学完课程，<br>还有下一站。',
      sBody: '从 OpenCV 到手机端推理，我们把上游开源项目整理成清晰的学习路线，每站均附阅读重点、实验练习与自查清单。',
      sCta: '查看完整开源路线',
      sNote: '5 个主线阶段 + Android 相机扩展',
      s1: '从像素、颜色空间到边缘轮廓',
      s2: '理解数据划分与诚实的模型评估',
      s3: '用迁移学习训练自己的轻量分类器',
      s4Title: 'Android 图像分类示例',
      s4: '理解手机端预处理与 TFLite 推理',
      s5: '让端侧识别结果连接真实硬件动作',
      pEyebrow: '03 / 开始之前',
      pTitle: '从手边已有的东西开始。',
      pSub: '先读课程，准备好后再连接手机与硬件设备。',
      kitTitle: '你的第一套实验装备',
      kit1: '一台运行 Continuum 桌面端或本地服务的电脑',
      kit2: '一部安装 Continuum Android App 的旧安卓手机',
      kit3: '一个共同连接的局域网 Wi-Fi',
      kit4: '几件你想让模型学会识别的日常物品',
      kitLink: '查看安装与连接指南',
      q1: '没有 AI 基础，也能开始吗？',
      a1: '可以先从第一课认识图像与视觉 AI。8 节入门课程按实践顺序展开；读课程不需要先连接设备。进入训练和部署时，再跟着指南准备环境。',
      q2: '需要先买专门的硬件吗？',
      a2: '图像采集与手机推理围绕电脑和安卓手机进行。ESP32 等控制器用于后续的硬件联动实验，可以等走到那一步再准备，也支持无硬件软件模拟。',
      q3: '训练好的模型怎么放到手机上？',
      a3: '在电脑上安装训练依赖，完成训练并导出 .pvlmodel.zip 模型包，再到 Continuum Android App 中导入即可离线运行。部署课程会说明完整步骤。',
      q4: '图片会上传到云端吗？',
      a4: '平台完全在本地运行，采集和训练数据保存在本地电脑。手机推流请使用可信局域网；仅访问开源学习路线中的外部文档链接时需要联网。',
      cEyebrow: '下一步，只需要开始。',
      cTitle: '把旧手机拿出来。<br>给好奇心找个实验台。',
      cBtn: '开始学习',
      cSec: '设备准备好了？直接进入视觉实验室 →',
      footerNote: 'v0.2.0-alpha.1 · MIT License · 从一张图像开始，做出自己的视觉实验。',
      footerAbout: '关于项目 ↗',
      langBtn: 'EN',
      splitText: function (v) { return '边缘图占 ' + v + '%'; },
    },
    'en-US': {
      title: 'Continuum · Edge Studio — Old Phone, New Vision.',
      skip: 'Skip to main content',
      navJourney: 'How It Works',
      navSource: 'Open Source',
      navPrepare: 'Starter Kit',
      navAbout: 'About',
      navEnter: 'Open Workbench',
      themeTitle: 'Toggle Light / Dark Theme',
      heroEyebrow: 'Local-First · Edge Vision AI Learning & Lab Workbench',
      heroTitle: 'Old Phone,<br><em>New Vision.</em>',
      heroDesc: 'Turn an idle Android phone in your drawer<br>into your first Edge Vision AI lab.',
      heroDetail: 'Photograph everyday objects, train your own classifier locally, and deploy it back to the phone offline—all inside one cohesive workbench.',
      heroCta: 'Start Lesson 1',
      heroSecondary: 'Open Workbench',
      heroNote: 'No hardware needed upfront—start exploring right away.',
      specTopL: 'Vision Study · Sobel Edge Pipeline',
      specTopR: '640 × 465 · Static Sample',
      origLabel: 'Original',
      edgeLabel: 'Edges',
      splitLabel: 'Drag to compare original vs. Sobel edges',
      demoNoteInit: 'A single photograph can be studied by color, brightness, and edges.',
      demoNoteReady: 'Left runs client-side Sobel edge extraction; right shows the original photo.',
      demoNoteFail: 'Edge preview unavailable; you can still inspect the photo and read the lessons.',
      demoNoteErr: 'Sample image failed to load; you can still start the lessons below.',
      photoCredit: 'Static sample photo, not a live camera feed',
      fact1: 'Guided Lessons<br>From pixels to on-device inference',
      fact2: 'End-to-End Loop<br>Capture → Audit → Train → Deploy',
      fact3: '100% Local on Your Machine<br>No cloud upload · No account required',
      jEyebrow: '01 / From curiosity to a working system',
      jTitle: 'Understand an image first,<br>then teach a phone to recognize it.',
      jSub: 'Concepts live right inside the same workbench. Read one lesson, test one step.',
      step1: 'STEP 01', step1R: 'Lessons 01–03',
      vis1: 'R · G · B<br>↓<br>Gray / Canny',
      j1Title: 'See the data inside an image',
      j1Body: 'Stream from the Continuum Android app with aspect-locked preview, front/rear lens switching, torch light, and an OLED power-saver veil.',
      j1Link: 'Read Image Processing Lesson',
      step2: 'STEP 02', step2R: 'Lessons 04–05',
      vis2a: 'Leaf<small>Class A</small>',
      vis2b: 'Cup<small>Class B</small>',
      vis2c: 'Bg<small>Class C</small>',
      j2Title: 'Teach a model your own objects',
      j2Body: 'Capture batches, audit class balance, run batch-grouped train/val splits, train a lightweight classifier, and inspect real mistakes.',
      j2Link: 'Open Dataset Workspace',
      step3: 'STEP 03', step3R: 'Lessons 06–08',
      vis3: 'TFLite Bundle<small>↓ Run Offline</small>',
      j3Title: 'Run what you built offline',
      j3Body: 'Export a consistency-checked .pvlmodel.zip, import it into Continuum Android for offline inference, link optional ESP32 hardware, and measure FPS.',
      j3Link: 'Read Deployment Lesson',
      jFoot: 'Training requires a local TensorFlow environment; deployment runs inside the Continuum Android app; hardware labs require an optional ESP32 controller.',
      sEyebrow: '02 / Continue into upstream source code',
      sTitle: 'Finished the lessons?<br>Go straight to the source.',
      sBody: 'From OpenCV to mobile inference, we curated upstream open-source projects into a clear roadmap with reading notes, workshops, and self-checks.',
      sCta: 'Explore Open-Source Roadmap',
      sNote: '5 core stations + Android camera elective',
      s1: 'From pixels and color spaces to contours',
      s2: 'Data splitting and honest model validation',
      s3: 'Train your own classifier via transfer learning',
      s4Title: 'Android Image Classification Sample',
      s4: 'Trace mobile preprocessing and TFLite inference',
      s5: 'Turn recognition results into hardware actions',
      pEyebrow: '03 / Before you begin',
      pTitle: 'Start with what you already have.',
      pSub: 'Read the curriculum first, then connect devices when ready.',
      kitTitle: 'Your Starter Kit',
      kit1: 'A computer running Continuum desktop or local server',
      kit2: 'An idle Android phone with the Continuum Android app',
      kit3: 'One shared local Wi-Fi network',
      kit4: 'A few everyday objects to classify',
      kitLink: 'Read Setup & Connection Guide',
      q1: 'Can I start without any AI background?',
      a1: 'Yes. Lesson 1 introduces images and Edge Vision AI from scratch. All 8 lessons follow a practical order and can be read offline before connecting any hardware.',
      q2: 'Do I need to buy special hardware upfront?',
      a2: 'Capture and mobile inference only need a PC and an Android phone. An ESP32 board is optional for Lesson 7 hardware control—software simulation is built in too.',
      q3: 'How does my trained model reach the phone?',
      a3: 'Install optional training dependencies on your PC, train and export a .pvlmodel.zip bundle, then import it in the Continuum Android app to run fully offline.',
      q4: 'Are my photos uploaded to the cloud?',
      a4: 'No. Everything runs locally on 127.0.0.1 and stays on your computer. Use phone streaming only on a trusted LAN; only external open-source docs links require internet.',
      cEyebrow: 'All that remains is to begin.',
      cTitle: 'Grab that old phone.<br>Give your curiosity a workbench.',
      cBtn: 'Start Learning',
      cSec: 'Hardware ready? Jump straight into Vision Lab →',
      footerNote: 'v0.2.0-alpha.1 · MIT License · Start from one image and build your own Edge Vision lab.',
      footerAbout: 'About Project ↗',
      langBtn: '中文',
      splitText: function (v) { return 'Edge map ' + v + '%'; },
    }
  };

  function readStore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function writeStore(patch) {
    try {
      var next = readStore();
      Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (e) { /* ignore */ }
  }

  function loadLang() {
    try {
      var qp = new URLSearchParams(location.search).get('lang');
      if (qp) return qp.toLowerCase().indexOf('en') === 0 ? 'en-US' : 'zh-CN';
      var parsed = readStore();
      if (parsed && String(parsed.language || '').toLowerCase().indexOf('en') === 0) return 'en-US';
    } catch (e) { /* ignore */ }
    return 'zh-CN';
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme, persist) {
    var next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    var sun = document.getElementById('welcome-icon-sun');
    var moon = document.getElementById('welcome-icon-moon');
    if (sun && moon) {
      if (next === 'dark') {
        sun.removeAttribute('hidden');
        moon.setAttribute('hidden', '');
      } else {
        sun.setAttribute('hidden', '');
        moon.removeAttribute('hidden');
      }
    }
    var meta = document.getElementById('welcome-theme-meta');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#101112' : '#FAFAFA');
    if (persist) writeStore({ theme: next });
  }

  var lang = loadLang();
  var demoState = 'init';

  var photo = document.getElementById('photo');
  var canvas = document.getElementById('edges');
  var comparison = document.getElementById('comparison');
  var range = document.getElementById('split');
  var note = document.getElementById('demo-note');
  var langToggle = document.getElementById('welcome-lang-toggle');
  var themeToggle = document.getElementById('welcome-theme-toggle');

  function applyWelcomeLang() {
    var s = STRINGS[lang] || STRINGS['zh-CN'];
    document.documentElement.setAttribute('lang', lang);
    document.title = s.title;
    document.querySelectorAll('[data-wi]').forEach(function (el) {
      var key = el.getAttribute('data-wi');
      if (s[key] !== undefined) el.textContent = s[key];
    });
    document.querySelectorAll('[data-wi-html]').forEach(function (el) {
      var key = el.getAttribute('data-wi-html');
      if (s[key] !== undefined) el.innerHTML = s[key];
    });
    if (langToggle) langToggle.textContent = s.langBtn;
    if (themeToggle) {
      themeToggle.title = s.themeTitle;
      themeToggle.setAttribute('aria-label', s.themeTitle);
    }
    if (note) {
      if (demoState === 'ready') note.textContent = s.demoNoteReady;
      else if (demoState === 'fail') note.textContent = s.demoNoteFail;
      else if (demoState === 'err') note.textContent = s.demoNoteErr;
      else note.textContent = s.demoNoteInit;
    }
    if (range) range.setAttribute('aria-valuetext', s.splitText(range.value));
  }

  if (langToggle) {
    langToggle.addEventListener('click', function () {
      lang = lang === 'en-US' ? 'zh-CN' : 'en-US';
      writeStore({ language: lang });
      applyWelcomeLang();
    });
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
    });
  }

  function render() {
    if (!photo || !photo.naturalWidth) return;
    var context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    try {
      var w = canvas.width, h = canvas.height;
      context.drawImage(photo, 0, 0, w, h);
      var source = context.getImageData(0, 0, w, h);
      var gray = new Float32Array(w * h);
      for (var i = 0; i < gray.length; i++) {
        gray[i] = source.data[i * 4] * 0.299 + source.data[i * 4 + 1] * 0.587 + source.data[i * 4 + 2] * 0.114;
      }
      var output = context.createImageData(w, h);
      // Achromatic graphite + crisp silver-white edges matching Vision Lab Canny canvas
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var idx = y * w + x;
        var edge = 0;
        if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
          var gx = -gray[idx - w - 1] + gray[idx - w + 1] - 2 * gray[idx - 1] + 2 * gray[idx + 1] - gray[idx + w - 1] + gray[idx + w + 1];
          var gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
          edge = Math.min(238, Math.hypot(gx, gy) * 1.05);
        }
        output.data[idx * 4] = 14 + edge;
        output.data[idx * 4 + 1] = 15 + edge;
        output.data[idx * 4 + 2] = 17 + edge;
        output.data[idx * 4 + 3] = 255;
      }
      context.putImageData(output, 0, 0);
      canvas.hidden = false;
      document.querySelector('.split-line').hidden = false;
      document.querySelector('.edge-label').hidden = false;
      document.querySelector('.comparison-control').hidden = false;
      demoState = 'ready';
      applyWelcomeLang();
    } catch (_) {
      canvas.hidden = true;
      demoState = 'fail';
      applyWelcomeLang();
    }
  }

  if (photo) {
    photo.addEventListener('load', render, { once: true });
    photo.addEventListener('error', function () { demoState = 'err'; applyWelcomeLang(); });
    if (photo.complete) {
      if (photo.naturalWidth) render();
      else { demoState = 'err'; applyWelcomeLang(); }
    }
    photo.addEventListener('dragstart', function (event) { event.preventDefault(); });
  }

  function updateSplit() {
    comparison.style.setProperty('--split', range.value + '%');
    var s = STRINGS[lang] || STRINGS['zh-CN'];
    range.setAttribute('aria-valuetext', s.splitText(range.value));
  }
  if (range) range.addEventListener('input', updateSplit);

  var dragging = false;
  function moveSplit(event) {
    var bounds = comparison.getBoundingClientRect();
    range.value = String(Math.round(Math.max(0, Math.min(100,
      (event.clientX - bounds.left) / bounds.width * 100))));
    updateSplit();
  }
  if (comparison) {
    comparison.addEventListener('pointerdown', function (event) {
      if (canvas.hidden || !event.isPrimary || event.button !== 0) return;
      dragging = true;
      comparison.setPointerCapture(event.pointerId);
      moveSplit(event);
    });
    comparison.addEventListener('pointermove', function (event) { if (dragging) moveSplit(event); });
    comparison.addEventListener('pointerup', function () { dragging = false; });
    comparison.addEventListener('pointercancel', function () { dragging = false; });
    comparison.addEventListener('lostpointercapture', function () { dragging = false; });
  }

  applyTheme(currentTheme(), false);
  applyWelcomeLang();
})();

/* A local photograph processed in the browser, never presented as live inference. */
(function () {
  'use strict';

  var STORAGE_KEY = 'phonevision-lab-web/v1';

  var STRINGS = {
    'zh-CN': {
      title: 'Continuum · PhoneVision Lab — 旧手机，新本领。',
      skip: '跳到正文',
      navJourney: '怎么学',
      navSource: '开源路线',
      navAbout: '关于',
      navEnter: '进入工作台',
      heroEyebrow: '给喜欢动手的你 · 边缘视觉 AI 学习与实践',
      heroTitle: '旧手机，<br><em>新本领。</em>',
      heroDesc: '让抽屉里的旧手机，<br>成为你学习视觉 AI 的第一台设备。',
      heroDetail: '拍下身边的物体，训练自己的分类模型，<br>再把它放回手机。每一步，都有地方动手。',
      heroCta: '从第一课开始',
      heroNote: '不必先准备硬件，打开课程就能学。',
      specTopL: '图像观察 · 001',
      specTopR: '一株玉树的另一面',
      origLabel: '原图',
      edgeLabel: '边缘',
      splitLabel: '拖动，看看图像的另一面',
      demoNoteInit: '一张照片，可以从颜色、亮度和边缘去观察。',
      demoNoteReady: '左侧是 Sobel 边缘处理，右侧是原始照片。',
      demoNoteFail: '边缘预览暂不可用，你仍可查看原图和阅读课程。',
      demoNoteErr: '示例照片未能加载，你仍可通过下方入口开始学习。',
      photoCredit: '示例照片，非实时画面',
      fact1: '节入门课程<br>从认识图像到手机推理',
      fact2: '条实践主线<br>采集 → 训练 → 部署',
      fact3: '在自己的电脑上运行<br>学习无需注册账号',
      jEyebrow: '01 / 从好奇，到做出来',
      jTitle: '先看懂一张图，<br>再教手机认出它。',
      jSub: '概念和实验放在一起。读完一课，就试一步。',
      step1: '第一步', step1R: '课程 01—03',
      vis1: 'R · G · B<br>↓<br>亮度 / 边缘',
      j1Title: '看见图像里的信息',
      j1Body: '连接手机摄像头，切换灰度、边缘与颜色过滤。观察同一个物体，为什么会有不同的“样子”。',
      j1Link: '看看图像处理课',
      step2: '第二步', step2R: '课程 04—05',
      vis2a: '叶片<br><small>类别 A</small>',
      vis2b: '杯子<br><small>类别 B</small>',
      vis2c: '背景<br><small>类别 C</small>',
      j2Title: '教模型分辨身边的物体',
      j2Body: '自己采集图片、整理类别、划分训练与验证数据。训练一个分类模型，再看看它在哪些地方会认错。',
      j2Link: '打开数据集工作区',
      step3: '第三步', step3R: '课程 06—08',
      vis3: '你的模型<br><small>↓ 导入手机</small>',
      j3Title: '让学到的东西，运行起来',
      j3Body: '导出模型包，在 Android App 中导入并运行。继续探索硬件联动，了解帧率与延迟该怎么测。',
      j3Link: '了解手机部署',
      jFoot: '模型训练需要本地 TensorFlow 环境；手机部署在 Android App 内完成；硬件实验需另备控制器。',
      sEyebrow: '02 / 顺着源码，继续往里走',
      sTitle: '学完课程，<br>还有下一站。',
      sBody: '从 OpenCV 到手机端推理，我们把相关开源项目整理成一条学习路线。每站都有阅读重点、练习和自查问题。',
      sCta: '查看完整开源路线',
      sNote: '5 个主线阶段 + Android 相机扩展',
      s1: '从像素、颜色到轮廓',
      s2: '理解数据划分与模型评估',
      s3: '用迁移学习训练自己的分类器',
      s4Title: 'Android 图像分类示例',
      s4: '理解手机端模型输入与推理',
      s5: '让识别结果连接硬件动作',
      pEyebrow: '03 / 开始之前',
      pTitle: '从手边已有的东西开始。',
      pSub: '先读课程，准备好了再连接设备。',
      kitTitle: '你的第一套实验装备',
      kit1: '一台运行本地服务的电脑',
      kit2: '一部兼容项目 App 的安卓手机',
      kit3: '一个共同连接的 Wi-Fi',
      kit4: '几件你想让模型认识的物品',
      kitLink: '查看安装与连接指南',
      q1: '没有 AI 基础，也能开始吗？',
      a1: '可以先从第一课认识图像与视觉 AI。8 节入门课程按实践顺序展开；读课程不需要先连接设备。进入训练和部署时，再跟着指南准备环境。',
      q2: '需要先买专门的硬件吗？',
      a2: '图像采集与手机推理围绕电脑和安卓手机进行。ESP32 等控制器用于后续的硬件联动实验，可以等走到那一步再准备。手机是否兼容，请先查看安装指南。',
      q3: '训练好的模型怎么放到手机上？',
      a3: '在电脑上安装训练依赖，完成训练并导出模型包，再到 Android App 中手动导入。部署课程会说明具体步骤；网页不会自动把模型推送到手机。',
      q4: '图片会上传到云端吗？',
      a4: '平台在本地运行，采集和训练数据保存在本地电脑。手机推流请使用可信局域网。开源学习路线中的外部资料需要联网访问。',
      cEyebrow: '下一步，只需要开始。',
      cTitle: '把旧手机拿出来。<br>给好奇心找个实验台。',
      cBtn: '开始学习',
      cSec: '设备准备好了？直接进入实验台 →',
      footerNote: 'v0.1.0-alpha.1 · MIT License · 从一张图像开始，做出自己的视觉实验。',
      footerAbout: '关于项目 ↗',
      langBtn: 'EN',
      splitText: function (v) { return '边缘图占 ' + v + '%'; },
    },
    'en-US': {
      title: 'Continuum · PhoneVision Lab — Old Phone, New Vision.',
      skip: 'Skip to main content',
      navJourney: 'How It Works',
      navSource: 'Open Source',
      navAbout: 'About',
      navEnter: 'Open Workbench',
      heroEyebrow: 'For hands-on builders · Edge Vision AI Learning & Lab',
      heroTitle: 'Old Phone,<br><em>New Vision.</em>',
      heroDesc: 'Turn an idle Android phone in your drawer<br>into your first Edge Vision AI lab.',
      heroDetail: 'Photograph everyday objects, train your own classifier locally,<br>and run it back on the phone—hands-on at every step.',
      heroCta: 'Start Lesson 1',
      heroNote: 'No hardware needed upfront—start reading right away.',
      specTopL: 'IMAGE STUDY · 001',
      specTopR: 'Another side of a jade plant',
      origLabel: 'Original',
      edgeLabel: 'Edges',
      splitLabel: 'Drag to compare original vs. Sobel edges',
      demoNoteInit: 'A single photograph can be studied by color, brightness, and edges.',
      demoNoteReady: 'Left shows Sobel edge extraction; right shows the original photo.',
      demoNoteFail: 'Edge preview unavailable; you can still inspect the photo and read the lessons.',
      demoNoteErr: 'Sample image failed to load; you can still start the lessons below.',
      photoCredit: 'Static sample photo, not a live camera feed',
      fact1: 'Guided Lessons<br>From pixels to on-device inference',
      fact2: 'End-to-End Loop<br>Capture → Train → Deploy',
      fact3: 'Runs Locally on Your PC<br>No account, no cloud upload',
      jEyebrow: '01 / From curiosity to a working system',
      jTitle: 'Understand an image first,<br>then teach a phone to recognize it.',
      jSub: 'Concepts sit right next to live labs. Read one lesson, try one step.',
      step1: 'Step 1', step1R: 'Lessons 01–03',
      vis1: 'R · G · B<br>↓<br>Luma / Edges',
      j1Title: 'See the data inside an image',
      j1Body: 'Connect your phone camera and switch across grayscale, Canny edges, and HSV color filters to see how algorithms interpret the same scene.',
      j1Link: 'Read Image Processing Lesson',
      step2: 'Step 2', step2R: 'Lessons 04–05',
      vis2a: 'Leaf<br><small>Class A</small>',
      vis2b: 'Cup<br><small>Class B</small>',
      vis2c: 'Bg<br><small>Class C</small>',
      j2Title: 'Teach a model your own objects',
      j2Body: 'Capture batches, organize classes, run batch-grouped train/val splits, train a lightweight classifier, and inspect where it makes mistakes.',
      j2Link: 'Open Dataset Workspace',
      step3: 'Step 3', step3R: 'Lessons 06–08',
      vis3: 'Your Model<br><small>↓ Import on Phone</small>',
      j3Title: 'Run what you built offline',
      j3Body: 'Export a verified TFLite bundle, import it into the Android app, explore ESP32 hardware actuation, and measure real transport FPS.',
      j3Link: 'Read Deployment Lesson',
      jFoot: 'Training requires a local TensorFlow environment; deployment runs inside the Android app; hardware labs require an optional ESP32 controller.',
      sEyebrow: '02 / Continue into upstream source code',
      sTitle: 'Finished the lessons?<br>Go straight to the source.',
      sBody: 'From OpenCV to mobile inference, we curated upstream open-source projects into a clear roadmap with reading notes, workshops, and self-checks.',
      sCta: 'Explore Open-Source Roadmap',
      sNote: '5 core stations + Android camera elective',
      s1: 'From pixels and color spaces to contours',
      s2: 'Data splitting and honest model validation',
      s3: 'Train your own classifier via transfer learning',
      s4Title: 'Android Image Classification Sample',
      s4: 'Trace mobile camera preprocessing and inference',
      s5: 'Turn recognition results into hardware actions',
      pEyebrow: '03 / Before you begin',
      pTitle: 'Start with what you already have.',
      pSub: 'Read the curriculum first, then connect devices when ready.',
      kitTitle: 'Your Starter Kit',
      kit1: 'A computer running the local web service',
      kit2: 'A compatible Android phone with the project app',
      kit3: 'One shared local Wi-Fi network',
      kit4: 'A few everyday objects to classify',
      kitLink: 'Read Setup & Connection Guide',
      q1: 'Can I start without any AI background?',
      a1: 'Yes. Lesson 1 introduces images and Edge Vision AI from scratch. All 8 lessons follow a practical order and can be read offline before connecting any hardware.',
      q2: 'Do I need to buy special hardware upfront?',
      a2: 'Capture and mobile inference only need a PC and an Android phone. An ESP32 board is optional for Lesson 7 hardware control—wait until you reach that stage.',
      q3: 'How does my trained model reach the phone?',
      a3: 'Install optional training dependencies on your PC, train and export a .pvlmodel.zip bundle, then copy and import it manually in the Android app. The browser never pushes models silently.',
      q4: 'Are my photos uploaded to the cloud?',
      a4: 'No. Everything runs locally on 127.0.0.1 and stays on your computer. Use phone streaming only on a trusted LAN; only external open-source docs links require internet.',
      cEyebrow: 'All that remains is to begin.',
      cTitle: 'Grab that old phone.<br>Give your curiosity a workbench.',
      cBtn: 'Start Learning',
      cSec: 'Hardware ready? Jump straight into Vision Lab →',
      footerNote: 'v0.1.0-alpha.1 · MIT License · Start from one image and build your own Edge Vision lab.',
      footerAbout: 'About Project ↗',
      langBtn: '中文',
      splitText: function (v) { return 'Edge map ' + v + '%'; },
    }
  };

  function loadLang() {
    try {
      var qp = new URLSearchParams(location.search).get('lang');
      if (qp) return qp.toLowerCase().indexOf('en') === 0 ? 'en-US' : 'zh-CN';
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && String(parsed.language || '').toLowerCase().indexOf('en') === 0) return 'en-US';
      }
    } catch (e) { /* ignore */ }
    return 'zh-CN';
  }

  function saveLang(lang) {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      parsed.language = lang;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    } catch (e) { /* ignore */ }
  }

  var lang = loadLang();
  var demoState = 'init';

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
    var langBtn = document.getElementById('welcome-lang-toggle');
    if (langBtn) langBtn.textContent = s.langBtn;
    if (note) {
      if (demoState === 'ready') note.textContent = s.demoNoteReady;
      else if (demoState === 'fail') note.textContent = s.demoNoteFail;
      else if (demoState === 'err') note.textContent = s.demoNoteErr;
      else note.textContent = s.demoNoteInit;
    }
    if (range) range.setAttribute('aria-valuetext', s.splitText(range.value));
  }

  var photo = document.getElementById('photo');
  var canvas = document.getElementById('edges');
  var comparison = document.getElementById('comparison');
  var range = document.getElementById('split');
  var note = document.getElementById('demo-note');
  var langToggle = document.getElementById('welcome-lang-toggle');

  if (langToggle) {
    langToggle.addEventListener('click', function () {
      lang = lang === 'en-US' ? 'zh-CN' : 'en-US';
      saveLang(lang);
      applyWelcomeLang();
    });
  }

  function render() {
    if (!photo.naturalWidth) return;
    var context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    try {
      var w = canvas.width, h = canvas.height;
      context.drawImage(photo, 0, 0, w, h);
      var source = context.getImageData(0, 0, w, h);
      var gray = new Float32Array(w * h);
      for (var i = 0; i < gray.length; i++) {
        gray[i] = source.data[i * 4] * .299 + source.data[i * 4 + 1] * .587 + source.data[i * 4 + 2] * .114;
      }
      var output = context.createImageData(w, h);
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var idx = y * w + x;
        var edge = 0;
        if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
          var gx = -gray[idx - w - 1] + gray[idx - w + 1] - 2 * gray[idx - 1] + 2 * gray[idx + 1] - gray[idx + w - 1] + gray[idx + w + 1];
          var gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
          edge = Math.min(220, Math.hypot(gx, gy));
        }
        output.data[idx * 4] = 23 + edge;
        output.data[idx * 4 + 1] = 36 + edge;
        output.data[idx * 4 + 2] = 28 + edge;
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
  photo.addEventListener('load', render, { once: true });
  photo.addEventListener('error', function () { demoState = 'err'; applyWelcomeLang(); });
  if (photo.complete) {
    if (photo.naturalWidth) render();
    else { demoState = 'err'; applyWelcomeLang(); }
  }
  function updateSplit() {
    comparison.style.setProperty('--split', range.value + '%');
    var s = STRINGS[lang] || STRINGS['zh-CN'];
    range.setAttribute('aria-valuetext', s.splitText(range.value));
  }
  range.addEventListener('input', updateSplit);
  var dragging = false;
  function moveSplit(event) {
    var bounds = comparison.getBoundingClientRect();
    range.value = String(Math.round(Math.max(0, Math.min(100,
      (event.clientX - bounds.left) / bounds.width * 100))));
    updateSplit();
  }
  comparison.addEventListener('pointerdown', function (event) {
    if (canvas.hidden || !event.isPrimary || event.button !== 0) return;
    dragging = true;
    comparison.setPointerCapture(event.pointerId);
    moveSplit(event);
  });
  comparison.addEventListener('pointermove', function (event) {
    if (dragging) moveSplit(event);
  });
  comparison.addEventListener('pointerup', function () { dragging = false; });
  comparison.addEventListener('pointercancel', function () { dragging = false; });
  comparison.addEventListener('lostpointercapture', function () { dragging = false; });
  photo.addEventListener('dragstart', function (event) {
    event.preventDefault();
  });

  applyWelcomeLang();
})();

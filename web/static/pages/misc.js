/**
 * RePhone AI — 学习进度、使用帮助、关于与能力清单（Phase 4 统一参考文档体系）
 *
 * 诚实原则：
 *   - 进度只保存在本机浏览器 localStorage，无账号、无云同步、无遥测；
 *   - “关于与能力清单”如实呈现每一项能力的真实状态与未验证边界。
 */
(function () {
  "use strict";

  function ico(name, size) {
    return (window.PVL && PVL.icon) ? PVL.icon(name, size || 14) : "";
  }

  function capabilityRow(name, status, description) {
    var esc = PVL.escapeHtml;
    var badge = {
      "现有": "badge-success",
      "环境可用": "badge-success",
      "需连接手机": "badge-info",
      "需训练依赖": "badge-warning",
      "手机端操作": "badge-warning",
      "手机端执行": "badge-warning",
      "未全面验证": "badge-warning",
      "部分接入": "badge-warning",
      "规划中": "badge-neutral",
    }[status] || "badge-neutral";
    return "<tr>" +
      "<td><strong>" + esc(name) + "</strong></td>" +
      '<td><span class="badge ' + badge + '">' + esc(status) + "</span></td>" +
      '<td style="color:var(--text-secondary)">' + esc(description) + "</td>" +
    "</tr>";
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  // ---- 1. 学习进度 ----
  window.PVL_PAGES.progress = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var order = PVL.lessonOrder();
      var courses = PVL.courses();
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
          '<td class="mono" style="color:var(--text-secondary)">' + esc(String(course.minutes || 10)) + " 分钟</td>" +
          '<td><span class="badge ' + (isDone ? "badge-success" : "badge-neutral") + '">' + (isDone ? "已完成" : "未完成") + "</span></td>" +
          '<td style="text-align:right"><a class="btn btn-ghost btn-xs" href="#/learn/' + esc(id) + '">' + (isDone ? "复习" : "开始") + "</a></td>" +
        "</tr>";
      }).join("");

      var pageNames = {
        devices: "设备管理",
        lab: "视觉实验室",
        dataset: "数据集工作区",
        train: "模型训练",
        deploy: "手机部署与推理",
        hardware: "硬件联动",
        performance: "性能分析",
      };
      var recentRows = recent.length
        ? recent.map(function (item) {
            var when = item.at ? new Date(item.at) : null;
            var stamp = when && !isNaN(when.getTime()) ? when.toLocaleString("zh-CN", { hour12: false }) : "";
            return '<div class="dev-param-row">' +
              '<a href="#/' + esc(item.page) + '" style="color:var(--text-primary);font-weight:500">' + esc(pageNames[item.page] || item.page) + "</a>" +
              '<span class="dev-param-row__v" style="color:var(--text-tertiary)">' + esc(stamp) + "</span>" +
            "</div>";
          }).join("")
        : '<p class="field-hint">尚未记录近期访问的工作台页面。</p>';

      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div><h1>学习进度与访问记录</h1>" +
              '<p class="page-lede">进度仅保存在本机浏览器 localStorage 中，不上传云端。清除浏览器存储将重置本地记录。</p></div>' +
              '<a class="btn btn-secondary btn-sm" href="#/learn">' + ico("book", 13) + " 前往学习中心</a>" +
            "</div>" +
          "</section>" +

          '<div class="doc-summary-grid">' +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">已完成课程</span><span class="doc-summary-cell__v">' + doneCount + " / " + order.length + " 课</span></div>" +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">完成比例</span><span class="doc-summary-cell__v">' + percent + "%</span></div>" +
            '<div class="doc-summary-cell"><span class="doc-summary-cell__k">最近访问工作台</span><span class="doc-summary-cell__v">' + recent.length + " 条记录</span></div>" +
          "</div>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("checkCircle", 14) + " 课程完成明细</span></div>" +
            '<div class="doc-surface">' +
              '<table class="table"><thead><tr><th style="width:48px">#</th><th>课程名称</th><th style="width:92px">预计时长</th><th style="width:96px">状态</th><th style="width:76px"></th></tr></thead>' +
              "<tbody>" + rows + "</tbody></table>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("activity", 14) + " 最近访问的实验工作台</span></div>" +
            '<div class="doc-surface doc-surface--padded"><div class="dev-param-list">' + recentRows + "</div></div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">版本边界（当前版本不做）</span></div>' +
            '<div class="doc-surface doc-surface--padded">' +
              '<ul class="goal-list">' +
                "<li>账号系统与云端同步（与纯本地隐私优先定位不符）</li>" +
                "<li>多设备集群同时接入（当前一次连接一部旧手机）</li>" +
                "<li>目标检测、实例分割与 YOLO 训练（当前仅支持 MobileNetV3Small 图像分类）</li>" +
                "<li>网页端自动推送模型至手机（需手动传输并在手机 App 导入）</li>" +
              "</ul>" +
            "</div>" +
          "</section>" +
        "</div>";
    },
  };

  // ---- 2. 使用帮助 ----
  window.PVL_PAGES.help = {
    render: async function (root) {
      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div><h1>使用帮助与故障排查</h1>" +
              '<p class="page-lede">从连接第一部旧手机到导出离线分类模型，遇到异常按现象对照下方排查表处理。</p></div>' +
              '<a class="btn btn-secondary btn-sm" href="#/devices">' + ico("smartphone", 13) + " 前往设备管理</a>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("layers", 14) + " 快速上手：五步闭环</span></div>" +
            '<ol class="dp-step-list">' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">1</span><div><div class="dp-step-row__title">同局域网 Wi-Fi 准备</div><div class="dp-step-row__body">确认电脑与旧手机连接至同一 Wi-Fi（关闭 AP 隔离，避免访客网络或蜂窝流量）。</div></div></li>' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">2</span><div><div class="dp-step-row__title">旧手机开启视频推流</div><div class="dp-step-row__body">在旧手机启动 PhoneVision Lab App，点击“开始推流”并记下界面显示的局域网 IP（默认端口 8080）。</div></div></li>' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">3</span><div><div class="dp-step-row__title">接入视觉实验室验证画面</div><div class="dp-step-row__body">在 <a href="#/devices">设备管理</a> 或 <a href="#/lab">视觉实验室</a> 填写 IP 连接；手边无手机时可先加载内置本地示例图体验 5 种 OpenCV 模式。</div></div></li>' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">4</span><div><div class="dp-step-row__title">分批次采集并划分数据集</div><div class="dp-step-row__body">在 <a href="#/dataset">数据集工作区</a> 建立至少 2 个类别，每类至少分 2 个独立批次采集，通过体检后执行按批次划分。</div></div></li>' +
              '<li class="dp-step-row"><span class="dp-step-row__idx">5</span><div><div class="dp-step-row__title">本地训练、导出并导入手机</div><div class="dp-step-row__body">在 <a href="#/train">模型训练</a> 完成本地主机训练并导出 <code>.pvlmodel.zip</code>，再按 <a href="#/deploy">端侧部署</a> 清单手动导入手机离线推理。</div></div></li>' +
            "</ol>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("alertTriangle", 14) + " 常见问题排查表</span></div>" +
            '<div class="doc-surface">' +
              '<table class="table">' +
                '<thead><tr><th style="width:220px">异常现象</th><th>原因与处理建议</th></tr></thead><tbody>' +
                '<tr><td><strong>无法连接旧手机</strong></td><td>依次检查：手机 App 是否点击开始推流；IP 是否误填占位示例；电脑与手机是否同一子网；Windows 防火墙是否放行 Python 本地服务。</td></tr>' +
                '<tr><td><strong>已连接但画面冻结</strong></td><td>查看顶栏与设备状态是否进入“重连中”或“画面中断”：旧手机息屏或切后台可能暂停相机推流，请保持 App 在前台并点“重连”。</td></tr>' +
                '<tr><td><strong>采集提示“无新画面”</strong></td><td>系统内置帧号去重以防同一帧重复写入数据集；手机帧率偏低时请稍候或调大连续采集间隔。</td></tr>' +
                '<tr><td><strong>开始训练按钮禁用</strong></td><td>查看模型训练页左侧前置检查清单：常见原因为未安装 TensorFlow（<code>requirements-train.txt</code>）或数据集尚未生成 <code>split.json</code>。</td></tr>' +
                '<tr><td><strong>导出一致性校验不通过</strong></td><td>说明 TFLite float16 转换误差超出阈值，系统主动拒绝产出有缺陷模型包；建议调整输入尺寸或补充训练样本后重训导出。</td></tr>' +
                '<tr><td><strong>硬件命令“已接收”但灯不亮</strong></td><td><code>received</code> 仅表示 ESP32 收到数据包，不代表物理发光；LED 无物理回读传感器，请目视核验连线与供电。</td></tr>' +
                '<tr><td><strong>性能分析多项显示“— 未采集”</strong></td><td>“— 未采集”不等于 0。当前仅主机传输帧率实测接入，手机端推理、硬件执行耗时尚未上报，功耗固定“不支持”。</td></tr>' +
                "</tbody>" +
              "</table>" +
            "</div>" +
          "</section>" +

          '<div class="dev-note-line"><strong>网络安全边界</strong>：手机局域网推流无身份认证，请仅在可信局域网使用；本地 Web 服务默认仅监听回环地址 <code>127.0.0.1</code>，且不向外部发起任何网络请求。</div>' +
        "</div>";
    },
  };

  // ---- 3. 关于与能力清单 ----
  window.PVL_PAGES.about = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var env = null;
      try {
        env = await PVL.api("/api/train/environment");
      } catch (error) {
        env = null;
      }

      root.innerHTML =
        '<div class="doc-page">' +
          '<section class="page-head">' +
            '<div class="page-head__row">' +
              "<div><h1>关于 RePhone AI 与能力清单</h1>" +
              '<p class="page-lede">如实声明平台每一项模块的当前状态与工程边界，绝不将未实现或未验证能力包装为已就绪。</p></div>' +
              '<a class="btn btn-secondary btn-sm" href="/welcome.html">项目概览页 ↗</a>' +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("shield", 14) + " 模块真实能力矩阵</span></div>" +
            '<div class="doc-surface">' +
              '<table class="table">' +
                '<thead><tr><th style="width:170px">功能模块</th><th style="width:116px">当前状态</th><th>真实实现与边界说明</th></tr></thead><tbody>' +
                capabilityRow("旧手机 MJPEG 推流", "需连接手机", "Android App 通过局域网 Camera2 + NanoHTTPD 推送 MJPEG 流，本地服务串行解析为单帧接口。尚未在全部老旧机型逐台验收。") +
                capabilityRow("OpenCV 五种视觉模式", "现有", "原始 / 灰度 / Canny 边缘 / HSV 颜色 / 轮廓（外接框与质心），复用 pc-client 同一套 OpenCV 实现；无真机时支持本地示例图离线滤波演练。") +
                capabilityRow("分类数据集与批次划分", "现有", "创建/切换、类别管理、单次与连续采集、完整性体检与按批次划分 split.json。不包含目标检测标注框功能。") +
                capabilityRow("本地模型训练", env && env.ready ? "环境可用" : "需训练依赖",
                  env && env.ready
                    ? ("运行于本地计算主机（非手机）。已检测到 TensorFlow " + (env.tensorflow_version || "") + (env.gpu ? "，检测到 GPU" : "，未检测到 GPU（CPU 训练，不承诺加速）") + "。")
                    : "运行于本地计算主机（非手机）。本机尚未安装 TensorFlow（requirements-train.txt），安装后刷新即可启用 MobileNetV3Small 迁移学习。") +
                capabilityRow("TFLite 导出与一致性校验", "需训练依赖", "将 Keras 模型转为 TFLite float16，并用固定验证样本比对 max_abs_error ≤ 0.05 且 Top-1 ≥ 98%；不通过则拒绝产出模型包。") +
                capabilityRow("手机本机离线推理", "手机端操作", "需将 .pvlmodel.zip 手动拷贝至旧手机并在 App 内导入，使用 TFLite 2.16.1（CPU 默认）离线推理。网页端不支持自动推送部署。") +
                capabilityRow("ESP32 硬件联动", "未全面验证", "支持真实局域网 ESP32 HTTP /control 与软件模拟设备四态演练（sent/received/executed/failed）。真机物理点亮链路待全面验收；舵机/电机未开放。") +
                capabilityRow("自动联动规则", "手机端执行", "自动规则（连续确认/滞回/冷却）仅在手机端运行；主机端无分类推理输入，网页不提供虚假开关。") +
                capabilityRow("性能分析与报告导出", "部分接入", "主机传输帧率（手机采集/主机接收/视口显示/丢帧）为实测数据并支持 CSV/TXT/JSON 导出；手机推理耗时、硬件执行耗时未接入显示“未采集”，功耗固定“不支持”。") +
                "</tbody>" +
              "</table>" +
            "</div>" +
          "</section>" +

          '<section class="doc-section">' +
            '<div class="doc-section__head"><span class="doc-section__title">' + ico("server", 14) + " 运行环境与架构关系</span></div>" +
            '<div class="doc-surface doc-surface--padded">' +
              '<div class="dev-param-list">' +
                '<div class="dev-param-row"><span class="dev-param-row__k">产品名称与底层引擎</span><span class="dev-param-row__v">RePhone AI · Edge AI Studio（PhoneVision Lab 引擎）</span></div>' +
                '<div class="dev-param-row"><span class="dev-param-row__k">服务地址与隐私策略</span><span class="dev-param-row__v">127.0.0.1 纯本地 · 无账号 · 无云端 · 无外部 CDN</span></div>' +
                '<div class="dev-param-row"><span class="dev-param-row__k">训练依赖状态</span><span class="dev-param-row__v">' + (env && env.ready ? ("TensorFlow " + esc(env.tensorflow_version || "已就绪")) : "未安装（requirements-train.txt）") + "</span></div>" +
                '<div class="dev-param-row"><span class="dev-param-row__k">本地持久化</span><span class="dev-param-row__v">浏览器 localStorage + %LOCALAPPDATA%\\PhoneVisionLab</span></div>' +
              "</div>" +
              '<p class="field-hint" style="margin-top:10px">Web 工作台与 PySide6 桌面客户端、Android App 并列，直接复用 pc-client 同一套 Python 数据集、训练、导出、硬件与性能模块，保持磁盘格式与协议完全一致。</p>' +
            "</div>" +
          "</section>" +
        "</div>";
    },
  };
})();

/**
 * Continuum — 端侧部署与推理（全双语模型生命周期视图）
 *
 * 核心原则（诚实边界）：
 *   - 6 阶段生命周期严格区分主机阶段与手机端无回执阶段；
 *   - 前三项读取真实 /api/train/last-run；后三项发生在手机端且无回执通道，
 *     明确标示“待手动完成 / 无网页回执”，绝不伪造部署成功。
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
    return (window.PVL && PVL.workflowBar) ? PVL.workflowBar("deploy") : "";
  }

  function copySafe(text, msg) {
    if (window.PVL && PVL.copyText) {
      PVL.copyText(text, msg);
      return;
    }
    PVL.toast(bi("当前环境不支持自动复制", "Automatic clipboard copy is unavailable"), "warning");
  }

  function formatBytes(bytes) {
    if (bytes === null || bytes === undefined || !isFinite(Number(bytes))) return null;
    var n = Number(bytes);
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  }

  window.PVL_PAGES = window.PVL_PAGES || {};

  window.PVL_PAGES.deploy = {
    render: async function (root) {
      var esc = PVL.escapeHtml;
      var disposed = false;
      var unavail = bi("未采集", "Not collected");

      root.innerHTML =
        '<div style="display:flex;flex-direction:column;min-height:100%">' +
          wfBar() +
          '<div class="wb-page">' +

            '<header class="wb-header">' +
              '<div class="wb-header__left">' +
                '<h1 class="wb-header__title">' + esc(bi("端侧部署与离线推理", "On-Device Deployment & Offline Inference")) + "</h1>" +
                '<div class="wb-header__meta">' +
                  "<span>" + esc(bi("模型格式：.pvlmodel.zip（TFLite float16）", "Format: .pvlmodel.zip (TFLite float16)")) + "</span>" +
                  '<span class="wb-header__sep">·</span>' +
                  "<span>" + esc(bi("部署方式：手动拷贝至 Android 旧手机导入", "Transfer: Manual copy & import on Android")) + "</span>" +
                  '<span class="wb-header__sep">·</span>' +
                  "<span>" + esc(bi("推理位置：手机本机完全离线运行", "Inference: Fully offline on-device")) + "</span>" +
                "</div>" +
              "</div>" +
              '<div class="wb-header__actions">' +
                '<a class="btn btn-secondary btn-sm" href="#/train">' + ico("cpu", 13) + " " + esc(bi("返回模型训练", "Back to Training")) + "</a>" +
                '<a class="btn btn-secondary btn-sm" href="#/hardware">' + ico("plug", 13) + " " + esc(bi("硬件联动", "Hardware Control")) + "</a>" +
              "</div>" +
            "</header>" +

            '<section class="stack stack--sm" aria-label="' + esc(bi("模型端侧生命周期", "On-device model lifecycle")) + '">' +
              '<div class="row row--between">' +
                '<span class="studio-section__head">' + esc(bi("模型端侧生命周期（严格区分主机阶段与手机端无回执阶段）", "On-Device Model Lifecycle (Host-Verified vs. Phone-Side Manual Steps)")) + "</span>" +
                '<span class="badge badge-warning">' + esc(bi("无远程推送通道 · 需手动导入", "No OTA Push · Manual Import Required")) + "</span>" +
              "</div>" +
              '<div class="dp-lifecycle" id="dp-lifecycle"></div>' +
            "</section>" +

            '<div class="wb-grid">' +
              '<div class="wb-main">' +

                '<section class="ws-section">' +
                  '<div class="ws-section-head">' +
                    '<span class="ws-section-head__title">' + ico("packageBox", 13) + " " + esc(bi("模型包产物与一致性规格", "Exported Bundle & Consistency Spec")) + "</span>" +
                    '<span id="dp-artifact-badge"><span class="badge badge-neutral">' + esc(bi("读取中…", "Loading…")) + "</span></span>" +
                  "</div>" +
                  '<div id="dp-artifact-body"><div class="ws-empty-row"><span>' + esc(bi("正在读取最近一次训练产物…", "Loading latest training artifact…")) + "</span></div></div>" +
                "</section>" +

                '<section class="ws-section">' +
                  '<div class="ws-section-head">' +
                    '<span class="ws-section-head__title">' + ico("download", 13) + " " + esc(bi("端侧导入与运行验证清单", "On-Device Import & Verification Steps")) + "</span>" +
                    '<span class="field-hint">' + esc(bi("跨主机与旧手机两台设备", "Spans both host PC and Android phone")) + "</span>" +
                  "</div>" +
                  '<ol class="dp-step-list" id="dp-steps"></ol>' +
                "</section>" +

                '<section class="ws-section">' +
                  '<div class="ws-section-head">' +
                    '<span class="ws-section-head__title">' + ico("alertTriangle", 13) + " " + esc(bi("手动导入与推理排查", "Import & Inference Troubleshooting")) + "</span>" +
                  "</div>" +
                  '<div class="doc-surface">' +
                    '<table class="table">' +
                      '<thead><tr><th style="width:155px">' + esc(bi("现象", "Symptom")) + "</th><th>" + esc(bi("核对方向与处理", "Checklist & Resolution")) + "</th></tr></thead><tbody>" +
                      "<tr><td><strong>" + esc(bi("导入被拒", "Import rejected")) + "</strong></td><td>" + esc(bi(
                        "按手机 App 给出的原因逐项核对：① 模型包格式版本；② 输入尺寸与形状；③ 颜色顺序（RGB/BGR）；④ 归一化规则（raw/unit/imagenet）；⑤ 必需文件完整（model.tflite / manifest.json / labels.json）。切勿改名或解压 .pvlmodel.zip。",
                        "Inspect the reason shown in the Android app: (1) bundle schema version; (2) input size & tensor shape; (3) color order (RGB/BGR); (4) normalization (raw/unit/imagenet); (5) required files intact (model.tflite, manifest.json, labels.json). Never rename or re-zip .pvlmodel.zip."
                      )) + "</td></tr>" +
                      "<tr><td><strong>" + esc(bi("预测偏差大", "Poor accuracy")) + "</strong></td><td>" + esc(bi(
                        "确认导入的是最新导出的模型包；检查拍摄光照、角度与训练批次是否一致；必要时补充多角度批次后重新训练并导出。",
                        "Verify you imported the newest bundle; compare lighting, distance, and background against training batches; add varied batches, retrain, and re-export if needed."
                      )) + "</td></tr>" +
                      "<tr><td><strong>" + esc(bi("无画面 / 无预测", "Blank preview / no output")) + "</strong></td><td>" + esc(bi(
                        "确认手机已授予相机权限且摄像头未被占用；低算力旧机可改用 160×160 输入尺寸重训。",
                        "Confirm camera permission is granted and no other app holds the camera; for older low-end phones, consider retraining at 160×160 input size."
                      )) + "</td></tr>" +
                      "<tr><td><strong>" + esc(bi("导入后闪退", "App crash after import")) + "</strong></td><td>" + esc(bi(
                        "确认目标机型 ABI 在支持范围（arm64-v8a / armeabi-v7a / x86 / x86_64）且系统为 Android 5.0+（API 21+）。",
                        "Verify device ABI is supported (arm64-v8a, armeabi-v7a, x86, x86_64) and OS is Android 5.0+ (API 21+)."
                      )) + "</td></tr>" +
                      "</tbody>" +
                    "</table>" +
                  "</div>" +
                "</section>" +

              "</div>" +

              '<aside class="wb-aside" aria-label="' + esc(bi("目标设备与能力边界", "Target device and boundaries")) + '">' +

                '<section class="wb-aside-block">' +
                  '<div class="wb-aside-block__head">' +
                    '<h2 class="wb-aside-block__title">' + esc(bi("目标端侧设备", "Target Edge Device")) + "</h2>" +
                    '<span id="dp-device-badge"><span class="badge badge-neutral">' + esc(bi("检测中", "Checking")) + "</span></span>" +
                  "</div>" +
                  '<div id="dp-device-box"></div>' +
                "</section>" +

                '<section class="wb-aside-block">' +
                  '<div class="wb-aside-block__head">' +
                    '<h2 class="wb-aside-block__title">' + esc(bi("诚实能力边界", "Honest Boundaries")) + "</h2>" +
                  "</div>" +
                  '<div class="dev-param-list">' +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("网页推送模型至手机", "Browser OTA Push")) + '</span><span class="dev-param-row__v"><span class="badge badge-danger">' + esc(bi("不支持", "Unsupported")) + "</span></span></div>" +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("手机端离线推理", "Mobile Offline Inference")) + '</span><span class="dev-param-row__v"><span class="badge badge-warning">' + esc(bi("Android 端实现", "Android App")) + "</span></span></div>" +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("推理断网可用", "Works Without Wi-Fi")) + '</span><span class="dev-param-row__v"><span class="badge badge-success">' + esc(bi("完全离线", "100% Offline")) + "</span></span></div>" +
                    '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("网页回传推理结果", "Mobile Telemetry to Web")) + '</span><span class="dev-param-row__v"><span class="badge badge-neutral">' + esc(bi("未接入", "Not connected")) + "</span></span></div>" +
                  "</div>" +
                  '<div class="dev-note-line" style="margin-top:8px">' + esc(bi("完整跨设备链路尚未在大量真机上逐台验收。本页仅展示真实本地产物与标准操作路径，绝不伪造部署成功回执。", "Cross-device flows are not exhaustively verified across all Android devices. This page shows real local artifacts and exact steps without faking phone-side acknowledgements.")) + "</div>" +
                "</section>" +

              "</aside>" +
            "</div>" +

          "</div>" +
        "</div>";

      var lifecycleEl = root.querySelector("#dp-lifecycle");
      var artifactBadge = root.querySelector("#dp-artifact-badge");
      var artifactBody = root.querySelector("#dp-artifact-body");
      var stepsEl = root.querySelector("#dp-steps");
      var deviceBadge = root.querySelector("#dp-device-badge");
      var deviceBox = root.querySelector("#dp-device-box");

      function renderLifecycle(lastRun) {
        var trainState = (lastRun && lastRun.state) || "idle";
        var exportState = (lastRun && lastRun.export_state) || "idle";
        var res = (lastRun && lastRun.export_result) || null;
        var pkgPath = (res && res.package_path) || "";
        var consistency = (res && res.consistency) || null;

        var trained = trainState === "done";
        var exported = exportState === "done" && Boolean(pkgPath);
        var verified = Boolean(exported && consistency && consistency.passed);
        var verifyFailed = Boolean(exportState === "error" || (consistency && consistency.passed === false));

        var stages = [
          {
            num: "01",
            title: bi("模型训练成功", "Model Trained"),
            cls: trained ? "is-done" : (trainState === "error" ? "is-error" : ""),
            state: trained ? bi("已完成（本地主机）", "Done (Local Host)") : (trainState === "running" ? bi("训练进行中", "Training active") : (trainState === "error" ? bi("最近训练失败", "Last run failed") : bi("尚未完成训练", "Not trained yet"))),
          },
          {
            num: "02",
            title: bi("TFLite 导出成功", "TFLite Exported"),
            cls: exported ? "is-done" : (exportState === "error" ? "is-error" : ""),
            state: exported ? bi("已生成 .pvlmodel.zip", ".pvlmodel.zip ready") : (exportState === "running" ? bi("导出转换中…", "Converting…") : (exportState === "error" ? bi("导出失败", "Export failed") : bi("尚未导出", "Not exported"))),
          },
          {
            num: "03",
            title: bi("一致性验证成功", "Consistency Verified"),
            cls: verified ? "is-done" : (verifyFailed ? "is-error" : ""),
            state: verified ? bi("误差与 Top-1 通过", "Error & Top-1 passed") : (verifyFailed ? bi("校验未通过（已拒绝）", "Failed (Blocked)") : bi("等待导出校验", "Pending export")),
          },
          {
            num: "04",
            title: bi("已传输至手机", "Copied to Phone"),
            cls: "is-manual",
            state: bi("需手动拷贝 · 无网页回执", "Manual copy · No receipt"),
          },
          {
            num: "05",
            title: bi("手机已加载模型", "Imported in App"),
            cls: "is-manual",
            state: bi("手机 App 导入 · 无回执", "Android import · No receipt"),
          },
          {
            num: "06",
            title: bi("手机实际推理成功", "Live Phone Inference"),
            cls: "is-manual",
            state: bi("手机屏幕目视确认 · 未上报", "Verify on screen · Unreported"),
          },
        ];

        lifecycleEl.innerHTML = stages.map(function (st) {
          return '<div class="dp-stage ' + st.cls + '">' +
            '<span class="dp-stage__num"><span>' + st.num + "</span>" +
              (st.cls === "is-done" ? ico("check", 12) : "") +
            "</span>" +
            '<span class="dp-stage__title">' + esc(st.title) + "</span>" +
            '<span class="dp-stage__state">' + esc(st.state) + "</span>" +
          "</div>";
        }).join("");
      }

      function renderArtifact(lastRun, loadError) {
        if (loadError) {
          artifactBadge.innerHTML = '<span class="badge badge-danger">' + esc(bi("读取失败", "Load Failed")) + "</span>";
          artifactBody.innerHTML = '<div class="banner banner-danger"><strong>' + esc(bi("无法读取训练产物", "Unable to Load Artifact")) + "</strong><p>" + esc(loadError) + "</p></div>";
          return;
        }

        var exportState = (lastRun && lastRun.export_state) || "idle";
        var res = (lastRun && lastRun.export_result) || null;
        var pkgPath = (res && res.package_path) || "";
        var pkgName = pkgPath ? pkgPath.replace(/\\/g, "/").split("/").pop() : "";

        if (exportState !== "done" || !pkgPath) {
          artifactBadge.innerHTML = '<span class="badge badge-neutral">' + esc(bi("尚未导出", "Not Exported")) + "</span>";
          var detail = bi("本机当前尚无已通过一致性校验的模型包。请先前往模型训练页完成训练并导出 TFLite 模型包。", "No verified model bundle found locally yet. Complete training and export a TFLite bundle on the Model Training page.");
          if (exportState === "running") detail = bi("模型正在后台转换与一致性校验中，完成后刷新本页即可看到产物路径。", "Conversion and consistency verification are running in the background; refresh shortly to view the bundle path.");
          else if (exportState === "error") detail = bi("最近一次导出失败：", "Last export failed: ") + ((res && res.error) || bi("后端未返回具体原因", "No reason returned"));
          else if (lastRun && lastRun.state === "running") detail = bi("后台训练仍在进行中，训练成功完成后方可执行导出。", "Training is still in progress; export unlocks once training finishes.");

          artifactBody.innerHTML =
            '<div class="doc-surface doc-surface--padded stack stack--sm">' +
              '<div class="row row--between">' +
                '<strong style="font-size:13.5px;color:var(--text-primary)">' + esc(bi("尚未生成可部署的模型包", "No Deployable Bundle Yet")) + "</strong>" +
                '<a class="btn btn-primary btn-xs" href="#/train">' + esc(bi("去模型训练页导出 →", "Export in Model Training →")) + "</a>" +
              "</div>" +
              '<p class="field-hint">' + esc(detail) + "</p>" +
            "</div>";
          return;
        }

        artifactBadge.innerHTML = '<span class="badge badge-success">' + esc(bi("已导出本地产物", "Local Bundle Ready")) + "</span>";
        var c = res.consistency || {};
        var manifest = res.manifest || {};
        var modelInfo = manifest.model || {};
        var inputInfo = modelInfo.input || {};
        var outputInfo = modelInfo.output || {};
        var preprocess = manifest.preprocess || {};
        var sizeStr = formatBytes(res.package_bytes || res.package_size_bytes || res.size_bytes);
        var tfliteSizeStr = formatBytes(res.tflite_bytes || modelInfo.bytes || modelInfo.size_bytes);
        var pkgSha = res.package_sha256 || (res.integrity && res.integrity.package_sha256) || "";
        var notRec = bi("未记录", "Not recorded");
        var inputShape = inputInfo.shape ? inputInfo.shape.join(" × ") : (preprocess.input_size ? (preprocess.input_size + " × " + preprocess.input_size + " × 3") : notRec);
        var classesCount = (manifest.labels && manifest.labels.count) || (outputInfo.shape ? outputInfo.shape[outputInfo.shape.length - 1] : null);

        artifactBody.innerHTML =
          '<div class="dp-spec-grid">' +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("产物文件名", "Artifact Filename")) + '</span><span class="dp-spec-cell__v">' + esc(pkgName) + "</span></div>" +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("模型格式", "Model Format")) + '</span><span class="dp-spec-cell__v">.pvlmodel.zip · TFLite float16</span></div>' +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("模型包 / TFLite 大小", "Bundle / TFLite Size")) + '</span><span class="dp-spec-cell__v">' +
              (sizeStr ? (esc(sizeStr) + (tfliteSizeStr ? (" · TFLite " + esc(tfliteSizeStr)) : "")) : '<span class="metric-unavailable">— ' + esc(bi("后端未上报", "Not reported")) + "</span>") +
            "</span></div>" +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("输入规格", "Input Spec")) + '</span><span class="dp-spec-cell__v">' + esc(inputShape) + " · " + esc(inputInfo.color_order || preprocess.color_order || "RGB") + "</span></div>" +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("归一化 / 输出类别", "Normalization / Classes")) + '</span><span class="dp-spec-cell__v">' + esc(preprocess.normalization || "raw") + " · " + (classesCount ? (esc(String(classesCount)) + " " + esc(bi("类", "classes"))) : esc(notRec)) + "</span></div>" +
            '<div class="dp-spec-cell"><span class="dp-spec-cell__k">' + esc(bi("一致性 / SHA-256", "Consistency / SHA-256")) + '</span><span class="dp-spec-cell__v" title="' + esc(pkgSha) + '">' +
              (c.passed ? '<span style="color:var(--status-green)">' + esc(bi("通过", "Passed")) + "</span>" : '<span style="color:var(--status-red)">' + esc(bi("未通过", "Failed")) + "</span>") +
              " · Δ" + PVL.metricValue(c.max_abs_error, "", unavail) + " · Top1 " + PVL.metricValue(c.top1_agreement, "", unavail) +
              (pkgSha ? (' · <span class="mono">' + esc(pkgSha.slice(0, 12)) + "…</span>") : "") +
            "</span></div>" +
          "</div>" +
          '<div class="doc-surface doc-surface--padded" style="margin-top:8px">' +
            '<div class="row row--between" style="gap:10px">' +
              '<span class="mono" style="font-size:11.5px;color:var(--text-secondary);word-break:break-all">' + esc(pkgPath) + "</span>" +
              '<div class="actions" style="flex:none">' +
                '<button class="btn btn-secondary btn-xs" type="button" id="dp-copy-path">' + ico("copy", 12) + " " + esc(bi("复制路径", "Copy Path")) + "</button>" +
                '<button class="btn btn-ghost btn-xs" type="button" id="dp-copy-adb">' + ico("terminal", 12) + " " + esc(bi("复制 adb 命令", "Copy adb push")) + "</button>" +
              "</div>" +
            "</div>" +
          "</div>";

        var copyBtn = artifactBody.querySelector("#dp-copy-path");
        var adbBtn = artifactBody.querySelector("#dp-copy-adb");
        if (copyBtn) copyBtn.addEventListener("click", function () { copySafe(pkgPath, bi("模型包路径已复制", "Bundle path copied")); });
        if (adbBtn) adbBtn.addEventListener("click", function () { copySafe('adb push "' + pkgPath + '" /sdcard/Download/', bi("adb push 命令已复制", "adb push command copied")); });
      }

      function renderSteps(lastRun) {
        var res = (lastRun && lastRun.export_result) || null;
        var pkgPath = (res && res.package_path) || "";
        var pkgName = pkgPath ? pkgPath.replace(/\\/g, "/").split("/").pop() : "";
        var exported = Boolean(lastRun && lastRun.export_state === "done" && pkgPath);

        var items = [
          {
            idx: "1",
            done: exported,
            title: bi("主机端导出并通过一致性校验", "Export and verify consistency on local host"),
            body: exported
              ? bi('已生成 <span class="mono">' + esc(pkgName) + "</span>。请保持原始压缩包完整，不要解压或修改文件名。", 'Generated <span class="mono">' + esc(pkgName) + "</span>. Keep the archive intact—do not extract or rename it.")
              : bi('当前尚未导出。先在 <a href="#/train">模型训练</a> 页完成训练并执行导出。', 'Not exported yet. Complete training and export on the <a href="#/train">Model Training</a> page first.'),
          },
          {
            idx: "2",
            done: false,
            title: bi("手动将 .pvlmodel.zip 传输到旧手机存储", "Copy .pvlmodel.zip manually to Android storage"),
            body: bi(
              "网页无权直接写入手机文件系统，任选以下方式传输：<ul>" +
                "<li><strong>USB 数据线</strong>：直连电脑复制至手机 <code>Download/</code> 目录（最稳妥、无损）。</li>" +
                '<li><strong>adb push</strong>：<code>adb push ' + esc(pkgPath || "<模型包路径>") + " /sdcard/Download/</code>。</li>" +
                "<li><strong>局域网文件工具</strong>：传输后请核对字节数，避免聊天软件二次压缩。</li></ul>",
              "Browsers cannot write directly to phone storage—choose any lossless transfer method:<ul>" +
                "<li><strong>USB Cable</strong>: Copy directly to the phone's <code>Download/</code> folder (most reliable).</li>" +
                '<li><strong>adb push</strong>: <code>adb push ' + esc(pkgPath || "<bundle-path>") + " /sdcard/Download/</code>.</li>" +
                "<li><strong>LAN File Transfer</strong>: Verify exact byte size afterwards; avoid chat apps that re-compress files.</li></ul>"
            ),
          },
          {
            idx: "3",
            done: false,
            title: bi("在旧手机打开 Continuum / PhoneVision Lab App 的“本机 AI 推理”", "Open On-Device AI Inference in the Android app"),
            body: esc(bi("进入手机端本机推理界面，确认已授予相机权限。", "Navigate to the local inference screen and confirm camera permission is granted.")),
          },
          {
            idx: "4",
            done: false,
            title: bi("点击“导入模型”并选择该 .pvlmodel.zip", "Tap Import Model and pick the .pvlmodel.zip file"),
            body: esc(bi("App 将校验格式版本、必需文件、输入形状、颜色顺序与归一化规则；任一项不符将拒载并显示明确原因。", "The app validates bundle schema, required files, tensor shape, color order, and normalization; any mismatch is rejected with an explicit reason.")),
          },
          {
            idx: "5",
            done: false,
            title: bi("对准目标物体确认预测类别与置信度", "Point at target objects and verify predictions"),
            body: esc(bi("手机端屏幕出现稳定类别与置信度即验证成功。此时即使断开电脑与 Wi-Fi，模型仍可在手机本机完全离线推理。", "Once steady class predictions and confidence scores appear on screen, verification succeeds—inference continues completely offline even with Wi-Fi disabled.")),
          },
        ];

        stepsEl.innerHTML = items.map(function (st) {
          return '<li class="dp-step-row' + (st.done ? " is-done" : "") + '">' +
            '<span class="dp-step-row__idx">' + (st.done ? ico("check", 12) : st.idx) + "</span>" +
            '<div><div class="dp-step-row__title">' + esc(st.title) + '</div><div class="dp-step-row__body">' + st.body + "</div></div>" +
          "</li>";
        }).join("");
      }

      function renderTargetDevice(dev) {
        var connected = Boolean(dev && dev.connected);
        deviceBadge.innerHTML = connected
          ? '<span class="badge badge-success">' + esc(bi("推流在线", "Stream Online")) + "</span>"
          : '<span class="badge badge-neutral">' + esc(bi("离线", "Offline")) + "</span>";

        deviceBox.innerHTML =
          '<div class="dev-blueprint-hero" style="padding:10px 0;border-bottom:1px solid var(--border-subtle)">' +
            '<div class="dev-blueprint-figure ' + (connected ? "is-online" : "") + '">' + bp("phone", connected ? "online" : "idle") + "</div>" +
            '<div class="dev-inspector__title-wrap">' +
              '<div class="dev-inspector__title" style="font-size:13.5px">' + esc(connected ? (dev.device || bi("Android 旧手机", "Android Phone")) : bi("Android 旧手机终端", "Android Edge Phone")) + "</div>" +
              '<span class="dev-inspector__endpoint">' + esc(connected ? (dev.host + ":" + dev.port) : bi("当前未连接局域网推流", "No active LAN stream")) + "</span>" +
            "</div>" +
          "</div>" +
          '<div class="dev-param-list" style="margin-top:8px">' +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("推理运行时", "Inference Runtime")) + '</span><span class="dev-param-row__v">TFLite 2.16.1</span></div>' +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("计算后端", "Backend")) + '</span><span class="dev-param-row__v">' + esc(bi("CPU 默认（未启用 NNAPI）", "CPU default (NNAPI off)")) + "</span></div>" +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("最低系统", "Minimum OS")) + '</span><span class="dev-param-row__v">Android 5.0+ (API 21)</span></div>' +
            '<div class="dev-param-row"><span class="dev-param-row__k">' + esc(bi("端侧推理遥测", "Mobile Telemetry")) + '</span><span class="dev-param-row__v"><span class="metric-unavailable">— ' + esc(unavail) + "</span></span></div>" +
          "</div>" +
          '<div class="dev-note-line" style="margin-top:8px">' + esc(bi("局域网推流连接仅用于视频采集与预览，不等同于支持向手机自动推送模型。", "An active LAN video stream is used for preview and capture only—it does not enable automatic model push.")) + "</div>";
      }

      renderLifecycle(null);
      renderSteps(null);
      renderTargetDevice(null);

      PVL.api("/api/train/last-run").then(function (data) {
        if (disposed) return;
        renderLifecycle(data);
        renderArtifact(data, "");
        renderSteps(data);
      }).catch(function (error) {
        if (disposed) return;
        renderArtifact(null, PVL.describeError(error).message);
      });

      PVL.api("/api/device/status").then(function (dev) {
        if (!disposed) renderTargetDevice(dev);
      }).catch(function () {
        if (!disposed) renderTargetDevice(null);
      });

      return function cleanup() {
        disposed = true;
      };
    },
  };
})();

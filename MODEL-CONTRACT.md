# RePhone AI (PhoneVision Lab) — 端侧模型接口契约（MODEL-CONTRACT）

> **文档状态**：Phase 5A 正式工程契约（与当前仓库代码逐字段对齐，供 Phase 5B Android 端侧推理直接复用）  
> **适用范围**：PC 端训练 / 导出（[pvl_preprocess.py](pc-client/pvl_preprocess.py)、[pvl_train.py](pc-client/pvl_train.py)、[pvl_export.py](pc-client/pvl_export.py)）↔ Android 端导入 / 预处理 / TFLite 推理（[ModelPackage.kt](android/app/src/main/java/com/phonevisionlab/app/ModelPackage.kt)、[Preprocessor.kt](android/app/src/main/java/com/phonevisionlab/app/Preprocessor.kt)、[InferenceEngine.kt](android/app/src/main/java/com/phonevisionlab/app/InferenceEngine.kt)）  
> **设计原则**：模型包完全自描述；双端必须以 `manifest.json` 与 `labels.json` 为唯一事实来源，任一关键字段不匹配时必须在导入期明确拒绝，绝不静默降级或猜测预处理参数。

---

## 1. 契约版本与模型包容器格式

### 1.1 版本号

| 契约项 | 当前值 | 代码常量锚点 | 变更策略 |
| --- | --- | --- | --- |
| 模型包格式版本 (`format_version`) | `1` | PC: `pvl_export.MODEL_PACKAGE_FORMAT_VERSION` / Android: `ModelPackage.FORMAT_VERSION` | 破坏性目录结构或必填字段变更时递增；不匹配一律拒导 |
| 预处理契约版本 (`preprocess.contract_version`) | `1` | PC: `pvl_preprocess.PREPROCESS_CONTRACT_VERSION` / Android: `PreprocessSpec.CONTRACT_VERSION` | 缩放/裁剪/归一化语义变更时递增；不匹配一律拒导 |

### 1.2 模型包目录结构（`.pvlmodel.zip`）

导出产物为标准 `ZIP_DEFLATED` 压缩归档（扩展名 `.pvlmodel.zip`），禁止嵌套外层目录，禁止相对路径穿越（`..`）：

| 包内路径 | 必填性 | 说明 |
| --- | --- | --- |
| `model.tflite` | **必填** | TFLite 模型二进制文件（默认 `MobileNetV3Small`，float16 权重量化） |
| `manifest.json` | **必填** | 完整自描述元数据（输入/输出规格、预处理、标签索引、训练参数、预训练溯源、SHA-256） |
| `labels.json` | **必填** | 类别索引到规范化名称与展示名称的映射 |
| `consistency.json` | 推荐（PC 导出必带） | 导出前后固定样本 Keras vs TFLite 一致性校验记录 |
| `README.txt` | 推荐（PC 导出必带） | 人类可读模型说明与许可信息 |

### 1.3 Android 导入安全限额（已在 `ModelPackage.kt` 强制实施）

- ZIP 压缩包总大小上限：`80 MB`（`MAX_ARCHIVE_BYTES = 80 * 1024 * 1024`）
- `model.tflite` 合法字节范围：`1,024 B <= bytes <= 64 MB`
- 单个元数据 JSON 大小上限：`1 MB`
- ZIP 内条目数量上限：`16`

---

## 2. 模型输入规格（Input Tensor Contract）

| 规格项 | 标准值（MobileNetV3Small 新训练） | 允许范围 / 兼容说明 |
| --- | --- | --- |
| 输入张量数量 | `1` | `InferenceEngine` 硬性要求 `inputTensorCount == 1` |
| 输入尺寸 (`input_size`) | `224`（像素，方形） | 训练允许 `32..1024`；Android 校验允许 `1..1024`；低算力旧机可选 `160` |
| 输入形状 (`shape`) | `[1, 224, 224, 3]` | `[1, input_size, input_size, 3]`，仅支持 `batch_size = 1` 与 3 通道 |
| 张量布局 (`layout`) | `"NHWC"` | Android `ModelPackage.kt` 硬性要求 `NHWC`（行主序 `[H][W][C]`） |
| 颜色通道排列 (`color_order`) | `"RGB"` | 第 0 通道 R、第 1 通道 G、第 2 通道 B；PC 端 OpenCV BGR 帧须先交换 R/B |
| 输入数据类型 (`dtype`) | `"float32"`（`DataType.FLOAT32`） | `1 * 224 * 224 * 3 * 4 = 602,112` 字节（小端原生字节序 `ByteOrder.nativeOrder()`） |
| 旋转与镜像 | **不在预处理内执行** | 由相机采集层在送入 `Preprocessor` 之前完成方向对齐（如 Android `Bitmap.rotated()`） |

---

## 3. 图像预处理规范（Resize / Crop / Normalization）

PC 端 [pvl_preprocess.py](pc-client/pvl_preprocess.py) 与 Android 端 [Preprocessor.kt](android/app/src/main/java/com/phonevisionlab/app/Preprocessor.kt) 必须严格按以下 4 步顺序执行：

### 3.1 Resize 与 Crop 策略

默认 `center_crop = true`（保留原始宽高比构图，不拉伸变形）：

1. **短边等比计算**：
   - `scale = input_size / min(src_h, src_w)`
   - `new_w = max(1, round(src_w * scale))`
   - `new_h = max(1, round(src_h * scale))`
2. **插值策略（严格区分缩小与放大）**：
   - **缩小**（`new_w < src_w` 或 `new_h < src_h`）：使用**可分离区域平均采样**（Box/Area Filter，对应 PC `_resize_area` 与 Android `areaPixel`）：先沿纵轴对每个目标行覆盖的源行区间求均值，再沿横轴对目标列覆盖的源列区间求均值，最后加 `0.5` 四舍五入并截断到 `[0, 255]`。
   - **放大**（`new_w >= src_w` 且 `new_h >= src_h`）或 `center_crop = false`（直接拉伸至 `input_size × input_size`）：使用**中心对齐双线性插值**，源坐标映射为 `coord = clamp((i + 0.5) * src / dst - 0.5, 0, src - 1)`（对应 PC `_resize_bilinear` 与 Android `bilinearPixel`）。
3. **极窄边保护与中心裁剪**：
   - 若因极端长宽比导致 `new_h < input_size` 或 `new_w < input_size`，边缘复制补齐至 `input_size`；
   - 计算 `top = max(0, (h - input_size) // 2)`、`left = max(0, (w - input_size) // 2)`，裁取 `[top : top + input_size, left : left + input_size]`。

### 3.2 通道顺序转换

- 当 `color_order == "RGB"`：
  - PC 端输入为 OpenCV `BGR` 时，交换通道 0 与通道 2 得 `RGB`；
  - Android 端 `Bitmap` 像素按 `R = (p >> 16) & 0xFF`、`G = (p >> 8) & 0xFF`、`B = p & 0xFF` 直接提取 `RGB`。
- 当 `color_order == "BGR"`（兼容旧包）：按需交换 R 与 B。

### 3.3 归一化方法（在 `float32` 域执行）

| `normalization` 取值 | 计算公式（输入像素 $x \in [0, 255]$） | 适用场景 |
| --- | --- | --- |
| **`"raw"`（新训练唯一标准）** | $y = \text{float32}(x) \in [0.0, 255.0]$ | **MobileNetV3Small 迁移学习默认强制模式**（`tf.keras.applications.MobileNetV3Small(include_preprocessing=True)` 在模型内部已固化 `Rescaling` 层将 `[0, 255]` 映射至 `[-1, 1]`；推理端绝不可重复 `/255` 或减均值） |
| `"unit"`（兼容保留） | $y = \text{float32}(x) / 255.0 \in [0.0, 1.0]$ | 兼容无内置预处理层的旧模型或自定义实验模型 |
| `"imagenet"`（兼容保留） | $y_c = (\text{float32}(x_c) / 255.0 - \mu_c) / \sigma_c$ | 兼容旧模型；默认 RGB $\mu = [0.485, 0.456, 0.406]$，$\sigma = [0.229, 0.224, 0.225]$ |

> **硬性约束**：`pvl_train.py` 训练 MobileNetV3Small 时强制校验 `color_order == "RGB"`、`layout == "NHWC"`、`normalization == "raw"` 且 `preprocess.input_size == config.input_size`。

---

## 4. 模型输出规格与置信度计算方式

### 4.1 输出张量规格

| 规格项 | 标准值 | 校验规则 |
| --- | --- | --- |
| 输出张量数量 | `1` | `InferenceEngine` 硬性要求 `outputTensorCount == 1` |
| 输出形状 (`shape`) | `[1, num_classes]` | `num_classes >= 2`，且必须严格等于 `labels.json` 中的类别数 |
| 输出数据类型 (`dtype`) | `"float32"`（`DataType.FLOAT32`） | `num_classes * 4` 字节 |
| 语义解释 (`interpretation`) | Softmax 概率分布 | 模型顶层固定为 `Dense(num_classes, activation="softmax")`，输出满足 $p_i \in [0, 1]$ 且 $\sum_i p_i \approx 1.0$ |

### 4.2 类别顺序（Class Index Mapping）

- 类别索引严格从 `0` 开始连续递增，顺序由训练配置 `TrainConfig.class_names` 固定并同时写入 `labels.json` 与 `manifest.json -> labels`：
  - `index_to_name`：规范化类别键名（用于程序逻辑、规则触发与日志对齐，例如 `"0": "phone"`, `"1": "cup"`, `"2": "mouse"`）；
  - `index_to_display`：人类可读展示名称（用于 UI 展示，例如 `"0": "手机"`, `"1": "水杯"`, `"2": "鼠标"`）。
- 导入端必须按整数索引 `0 .. count - 1` 逐一读取，禁止依赖 JSON 字典键遍历顺序；缺任一索引一律拒导。

### 4.3 置信度与 Top-1 计算方式

1. 概率归一化防御（PC 端 `pvl_export.compare_outputs` 已实施）：
   - 若输出向量满足 $\sum_i o_i \le 0$ 或 $|\sum_i o_i - 1.0| > 0.05$（例如模型末层输出未归一化 logits），先执行数值稳定 Softmax：
     $$p_i = \frac{\exp(o_i - \max_j o_j)}{\sum_k \exp(o_k - \max_j o_j)}$$
   - 否则直接使用 $p_i = o_i$。
2. Top-1 预测与置信度：
   - $\text{topIndex} = \arg\max_i p_i$
   - $\text{confidence} = p_{\text{topIndex}} \in [0.0, 1.0]$
   - `topLabel = index_to_name[topIndex]`，`topDisplayLabel = index_to_display[topIndex]`。
3. **Phase 5B Android 对齐备注**：
   - 当前 `InferenceEngine.kt` 第 171–178 行直接取 `outputBuffer` 最大元素作为 `confidence`，未对非归一化 logits 做兜底 Softmax；
   - 因此 **Phase 5A 导出的所有模型保证末层含 `softmax`**，同时建议 **Phase 5B** 在 `InferenceEngine.kt` 补充与 PC 端完全一致的概率和检查与数值稳定 `softmax` 兜底，并增加 Top-K 概率返回以便调试。

---

## 5. 量化方式与量化参数

| 参数项 | 当前标准配置 | 说明 |
| --- | --- | --- |
| 导出量化模式 (`model.quantization`) | `"float16"` | `TFLiteConverter`: `optimizations = [Optimize.DEFAULT]`, `target_spec.supported_types = [tf.float16]` |
| 权重存储精度 | `FP16`（半精度浮点） | 显著缩减 `.tflite` 体积（MobileNetV3Small 通常约 2–3 MB），在旧手机 CPU 上兼容度高 |
| I/O 张量实际 `dtype` | 输入 `float32` / 输出 `float32` | float16 权重量化不改变 I/O 接口类型，推理运行时自动解包/执行 |
| I/O 量化参数 (`quantization`) | `scale = 0.0`, `zero_point = 0`, `scales = []`, `zero_points = []`, `quantized_dimension = 0` | 非量化浮点张量默认零值，由 `pvl_export.inspect_tflite_io()` 实测提取并写入 `manifest.json` |
| 运行时加速器 (`runtime.accelerator`) | `"cpu"`（默认唯一承诺路径） | Android `minSdk = 21`，ABI `arm64-v8a / armeabi-v7a / x86 / x86_64`；NNAPI / GPU 委派在真机验收前默认禁用（`Config.USE_NNAPI = false`） |

> 若未来引入 `int8` 全整型量化（需要代表性数据集校准），必须同时更新 `model.quantization = "int8"`、记录实测 `scale`/`zero_point`，并在 Phase 5B+ 的 `InferenceEngine.kt` 中支持 `UINT8/INT8` 张量量化输入与反量化输出。

---

## 6. 一致性校验与完整性校验契约

### 6.1 Keras vs TFLite 一致性硬门槛（`consistency.json`）

导出流程必须在相同预处理流水线（`pvl_preprocess.preprocess`）下，对比原 Keras 模型与转换后 TFLite 模型输出：

- 最大绝对概率误差：`max_abs_error <= 0.05`（`MAX_ABS_ERROR_TOLERANCE = 0.05`）
- Top-1 预测一致率：`top1_agreement >= 0.98`（`MIN_TOP1_AGREEMENT = 0.98`）
- 任一条件不通过时，`export_model()` 必须返回 `success = false` 并**拒绝写出 `.pvlmodel.zip`**。

### 6.2 完整性校验摘要（SHA-256）

自 Phase 5A（BE-04）起，导出端同步计算并持久化以下真实完整性摘要：

1. `manifest.json -> model.bytes` 与 `manifest.json -> model.sha256`：`model.tflite` 原始字节数与 64 位小写十六进制 SHA-256；
2. 后端 API（`GET /api/train/status`、`GET /api/train/last-run`、`POST /api/train/export`）及磁盘 `export_summary.json` 返回：
   - `tflite_bytes` / `tflite_sha256`
   - `package_bytes`（兼保留 `package_size_bytes`） / `package_sha256`
   - `input_spec` / `output_spec`（由 `tf.lite.Interpreter` 实测提取的真实 `shape`、`dtype`、`quantization`）
   - `integrity`：`{"algorithm": "sha256", "package_bytes": ..., "package_sha256": ..., "files": [{"name", "bytes", "compressed_bytes", "sha256"}, ...]}`
3. **Phase 5B 建议**：Android 端 `ModelPackage.kt` 在导入校验第 3 步读取 `manifest.model.sha256`（若非空）并与解压出的 `model.tflite` 实算 SHA-256 逐字节比对，不一致则直接拒绝导入。

---

## 7. 标准 `manifest.json` 契约示例（Schema）

```json
{
  "format_version": 1,
  "app": "PhoneVisionLab",
  "created_at": "2026-12-03T13:30:00+0800",
  "model": {
    "file": "model.tflite",
    "format": "tflite",
    "bytes": 2150400,
    "sha256": "<64-hex-sha256-of-model.tflite>",
    "architecture": "MobileNetV3Small",
    "quantization": "float16",
    "input": {
      "shape": [1, 224, 224, 3],
      "layout": "NHWC",
      "dtype": "float32",
      "color_order": "RGB",
      "quantization": {
        "scale": 0.0,
        "zero_point": 0,
        "scales": [],
        "zero_points": [],
        "quantized_dimension": 0
      }
    },
    "output": {
      "shape": [1, 3],
      "dtype": "float32",
      "quantization": {
        "scale": 0.0,
        "zero_point": 0,
        "scales": [],
        "zero_points": [],
        "quantized_dimension": 0
      },
      "interpretation": "softmax 概率分布，索引对应 labels.json 的顺序"
    }
  },
  "labels": {
    "file": "labels.json",
    "count": 3,
    "index_to_name": { "0": "phone", "1": "cup", "2": "mouse" },
    "index_to_display": { "0": "手机", "1": "水杯", "2": "鼠标" }
  },
  "preprocess": {
    "input_size": 224,
    "layout": "NHWC",
    "color_order": "RGB",
    "normalization": "raw",
    "mean": [0.485, 0.456, 0.406],
    "std": [0.229, 0.224, 0.225],
    "center_crop": true,
    "contract_version": 1
  },
  "training": {
    "dataset_root": "<dataset-root>",
    "epochs": 15,
    "batch_size": 16,
    "learning_rate": 0.001,
    "seed": 1234,
    "device": "cpu",
    "val_ratio": 0.2,
    "fine_tune_last_n": 20
  },
  "pretrained": {
    "architecture": "MobileNetV3Small",
    "source": "tensorflow.keras.applications.MobileNetV3Small",
    "weights": "imagenet",
    "license": "Apache-2.0"
  },
  "runtime": {
    "android_min_sdk": 21,
    "abis": ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"],
    "accelerator": "cpu"
  }
}
```

---

## 8. 实测模型产物校验记录

> **当前真实状态（Phase 5A）**：尚未获得 3 类别（手机 / 水杯 / 鼠标）多独立批次真实采集图像数据集及真实训练执行授权，因此**本栏暂不填入任何模拟或合成模型的大小与 SHA-256**。  
> 获准完成真实训练、独立测试集评估与 TFLite 导出后，将把真实实测数据回填至下表：

| 字段 | 实测值 |
| --- | --- |
| 模型包文件名 | 待真实训练导出后填写 |
| 模型版本 | `format_version=1` / `preprocess.contract_version=1` |
| 类别顺序（`index_to_name`） | 待真实数据集确定（建议：`0=phone, 1=cup, 2=mouse`） |
| `model.tflite` 大小（字节） | 待实测 |
| `model.tflite` SHA-256 | 待实测 |
| `.pvlmodel.zip` 大小（字节） | 待实测 |
| `.pvlmodel.zip` SHA-256 | 待实测 |
| 测试集准确率（Keras / TFLite） | 待实测 |
| 一致性最大绝对误差 / Top-1 一致率 | 待实测 |

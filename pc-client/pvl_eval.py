"""
PhoneVision Lab — 真实测试集评估、混淆矩阵与 Keras/TFLite 一致性核验工具。

职责：
  - 在独立测试集（或指定子集）上计算真实分类准确率、混淆矩阵、逐类 Precision/Recall/F1；
  - 对同一批真实图像运行原 Keras 模型与导出的 TFLite 模型，对比预测一致率与概率最大绝对误差；
  - 绝不生成虚假或模拟指标；输入为空时明确报错。
"""
from __future__ import annotations

import os


def compute_confusion_matrix(y_true: list[int], y_pred: list[int],
                             class_names: list[str]) -> dict:
    """基于真实标签与预测标签计算混淆矩阵及逐类指标。

    约定：matrix[true_idx][pred_idx] = 真实为 true_idx 且预测为 pred_idx 的样本数。
    """
    n_classes = len(class_names)
    if n_classes < 2:
        raise ValueError("至少需要 2 个类别才能计算多分类混淆矩阵")
    if len(y_true) != len(y_pred):
        raise ValueError("y_true 与 y_pred 长度必须一致")
    total = len(y_true)
    if total == 0:
        raise ValueError("评估样本为空，不能生成虚假准确率或混淆矩阵")

    matrix = [[0 for _ in range(n_classes)] for _ in range(n_classes)]
    correct = 0
    for truth, pred in zip(y_true, y_pred):
        if not (0 <= truth < n_classes) or not (0 <= pred < n_classes):
            raise ValueError(f"类别索引越界: truth={truth}, pred={pred}, num_classes={n_classes}")
        matrix[truth][pred] += 1
        if truth == pred:
            correct += 1

    per_class = []
    for idx, name in enumerate(class_names):
        tp = matrix[idx][idx]
        support = sum(matrix[idx])
        predicted = sum(matrix[row][idx] for row in range(n_classes))
        precision = (tp / predicted) if predicted > 0 else 0.0
        recall = (tp / support) if support > 0 else 0.0
        f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
        per_class.append({
            "index": idx,
            "name": name,
            "support": support,
            "predicted": predicted,
            "correct": tp,
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
        })

    return {
        "labels": list(class_names),
        "total": total,
        "correct": correct,
        "accuracy": round(correct / float(total), 6),
        "matrix": matrix,
        "per_class": per_class,
    }


def evaluate_keras_and_tflite(keras_path: str, tflite_path: str, spec,
                              samples: list, dataset_root: str,
                              class_names: list[str]) -> dict:
    """在真实样本集上同时评估原 Keras 模型与 TFLite 模型并核算数值一致性。"""
    if not samples:
        raise ValueError("评估样本列表为空，无法执行真实评估")
    if not os.path.isfile(keras_path):
        raise FileNotFoundError(f"Keras 模型不存在: {keras_path}")
    if not os.path.isfile(tflite_path):
        raise FileNotFoundError(f"TFLite 模型不存在: {tflite_path}")

    import numpy as np
    import tensorflow as tf
    from PIL import Image

    from pvl_export import (
        MAX_ABS_ERROR_TOLERANCE, MIN_TOP1_AGREEMENT, inspect_tflite_io,
    )
    from pvl_preprocess import PreprocessSpec, preprocess, softmax, top_k

    spec = spec if isinstance(spec, PreprocessSpec) else PreprocessSpec.from_dict(spec or {})
    problems = spec.validate()
    if problems:
        raise ValueError("预处理配置非法：" + "；".join(problems))

    keras_model = tf.keras.models.load_model(keras_path)
    interpreter = tf.lite.Interpreter(model_path=tflite_path)
    interpreter.allocate_tensors()
    in_detail = interpreter.get_input_details()[0]
    out_detail = interpreter.get_output_details()[0]

    class_index = {name: idx for idx, name in enumerate(class_names)}
    y_true: list[int] = []
    keras_preds: list[int] = []
    tflite_preds: list[int] = []
    abs_errors: list[float] = []
    per_sample: list[dict] = []
    agree_count = 0

    for item in samples:
        if item.class_name not in class_index:
            raise ValueError(f"未知类别: {item.class_name}")
        full_path = os.path.join(dataset_root, item.relative_path)
        with Image.open(full_path) as img:
            rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)
        bgr = rgb[:, :, ::-1]
        tensor = preprocess(bgr, spec)

        keras_prob = np.asarray(keras_model(tensor, training=False))[0].astype(np.float32)
        interpreter.set_tensor(in_detail["index"], tensor)
        interpreter.invoke()
        raw_tfl = np.asarray(interpreter.get_tensor(out_detail["index"]))[0]
        if float(np.sum(raw_tfl)) <= 0 or abs(float(np.sum(raw_tfl)) - 1.0) > 0.05:
            tfl_prob = softmax(raw_tfl)
        else:
            tfl_prob = raw_tfl.astype(np.float32)

        truth_idx = class_index[item.class_name]
        k_idx, k_conf = top_k(keras_prob, 1)[0]
        t_idx, t_conf = top_k(tfl_prob, 1)[0]
        err = float(np.max(np.abs(keras_prob - tfl_prob)))

        y_true.append(truth_idx)
        keras_preds.append(k_idx)
        tflite_preds.append(t_idx)
        abs_errors.append(err)
        if k_idx == t_idx:
            agree_count += 1
        per_sample.append({
            "sample": item.relative_path,
            "batch": getattr(item, "batch_id", ""),
            "true_class": item.class_name,
            "keras_top1": class_names[k_idx],
            "keras_confidence": round(k_conf, 6),
            "tflite_top1": class_names[t_idx],
            "tflite_confidence": round(t_conf, 6),
            "max_abs_error": round(err, 6),
            "top1_agree": k_idx == t_idx,
        })

    max_err = max(abs_errors)
    mean_err = sum(abs_errors) / float(len(abs_errors))
    agreement = agree_count / float(len(samples))

    return {
        "samples": len(samples),
        "io_spec": inspect_tflite_io(tflite_path),
        "keras": compute_confusion_matrix(y_true, keras_preds, class_names),
        "tflite": compute_confusion_matrix(y_true, tflite_preds, class_names),
        "consistency": {
            "samples": len(samples),
            "max_abs_error": round(max_err, 6),
            "mean_abs_error": round(mean_err, 6),
            "top1_agreement": round(agreement, 4),
            "tolerance": MAX_ABS_ERROR_TOLERANCE,
            "min_top1_agreement": MIN_TOP1_AGREEMENT,
            "passed": (max_err <= MAX_ABS_ERROR_TOLERANCE
                       and agreement >= MIN_TOP1_AGREEMENT),
        },
        "per_sample": per_sample,
    }

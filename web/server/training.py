"""
PhoneVision Lab Web — 训练与导出任务服务（后台运行 + 可查询进度）。

职责：把 pc-client 的 pvl_train / pvl_export / pvl_split 包成"任务"，
让网页可以启动训练、轮询进度、取消、导出，而不阻塞 HTTP 请求。

为什么这样设计：
  - 浏览器不能直接跑现有 Python 训练代码（TensorFlow 不在浏览器里），
    因此训练必须跑在本服务进程/线程中；页面只发命令 + 轮询进度。
  - 训练用 pvl_train.Trainer 的协作式取消（should_stop），与桌面客户端
    完全同一套实现，不复制训练逻辑。
  - 环境检测独立成函数：没装 TensorFlow 时返回明确的缺失原因与修复命令，
    前端把"开始训练"置灰并展示原因，而不是留一个不能点的按钮。
  - 导出走 pvl_export.export_model：一致性校验不通过时它会拒绝产出模型包，
    本服务只如实转发结果，绝不把失败包装成成功。
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
import traceback

_PC_CLIENT = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "pc-client")
if _PC_CLIENT not in sys.path:
    sys.path.insert(0, _PC_CLIENT)

from .util import (  # noqa: E402
    ApiError, ERR_BUSY, ERR_TRAIN_ENV, StoppableThread, safe_float, safe_int,
    traceback_text,
)


# 环境检测缓存：导入 TensorFlow 需要数秒，没必要每次请求都重新 import。
_ENV_CACHE: dict | None = None
_ENV_CACHE_LOCK = threading.Lock()


def training_environment() -> dict:
    """检测训练环境（真实结果，不猜测）。结果缓存到进程内。"""
    global _ENV_CACHE
    with _ENV_CACHE_LOCK:
        if _ENV_CACHE is not None:
            return dict(_ENV_CACHE)

    info = {
        "tensorflow": False,
        "tensorflow_version": "",
        "gpu": False,
        "gpu_devices": [],
        "ready": False,
        "reason": "",
        "fix_command": "pip install -r requirements.txt -r requirements-train.txt",
        "missing": [],
    }
    try:
        import tensorflow as tf  # noqa: F401
    except Exception as exc:  # noqa: BLE001 - 导入失败就是没装/装坏了
        info["reason"] = f"未检测到 TensorFlow（{exc.__class__.__name__}）"
        info["missing"].append("tensorflow")
        with _ENV_CACHE_LOCK:
            _ENV_CACHE = dict(info)
        return info

    info["tensorflow"] = True
    info["tensorflow_version"] = getattr(tf, "__version__", "")
    try:
        gpus = [g.name for g in tf.config.list_physical_devices("GPU")]
    except Exception:  # noqa: BLE001
        gpus = []
    info["gpu"] = bool(gpus)
    info["gpu_devices"] = gpus
    if not gpus:
        info["reason"] = ("未检测到可用 GPU，将使用 CPU 训练（速度较慢但可复现；"
                          "TensorFlow 在原生 Windows 上默认不支持 GPU）")
    else:
        info["reason"] = "已检测到 GPU，可选择 GPU 训练"
    info["ready"] = True
    with _ENV_CACHE_LOCK:
        _ENV_CACHE = dict(info)
    return info


def reset_environment_cache() -> None:
    """清除环境检测缓存（安装依赖后由"重新检测"按钮调用）。"""
    global _ENV_CACHE
    with _ENV_CACHE_LOCK:
        _ENV_CACHE = None


class TrainingJob:
    """一次训练/导出任务的可变状态（线程内更新，HTTP 线程读取）。"""

    def __init__(self):
        self._lock = threading.RLock()
        self._thread: StoppableThread | None = None
        self._state = "idle"        # idle/running/done/cancelled/error
        self._progress = None
        self._logs: list[str] = []
        self._started_at = 0.0
        self._config = None
        self._output_dir = ""
        self._dataset_root = ""
        self._dataset_name = ""
        self._export_state = "idle"  # idle/running/done/error
        self._export_result = None
        self._export_error = ""

    # ------------------------------------------------------------------

    def is_running(self) -> bool:
        with self._lock:
            return self._thread is not None and self._thread.is_alive()

    def _discover_latest_run_dir(self) -> str:
        """扫描 runs_dir() 找最近一次落盘过真实训练记录的目录；无记录返回空串。"""
        from pvl_paths import runs_dir
        base = runs_dir()
        if not os.path.isdir(base):
            return ""
        candidates = []
        try:
            entries = os.listdir(base)
        except OSError:
            return ""
        for name in entries:
            full = os.path.join(base, name)
            if not os.path.isdir(full):
                continue
            markers = [
                os.path.join(full, fname)
                for fname in ("epoch_history.json", "history.json", "export_summary.json", "config.json")
                if os.path.isfile(os.path.join(full, fname))
            ]
            if not markers:
                continue
            try:
                mtime = max(os.path.getmtime(p) for p in markers)
            except OSError:
                continue
            candidates.append((mtime, full))
        if not candidates:
            return ""
        candidates.sort(key=lambda item: item[0], reverse=True)
        return candidates[0][1]

    @staticmethod
    def _enrich_export_result(data: dict | None, output_dir: str = "") -> dict | None:
        """确保导出结果中携带真实磁盘字节数与 SHA-256 完整性摘要。"""
        if not isinstance(data, dict):
            return None
        out = dict(data)
        from pvl_export import _sha256_file, inspect_package_integrity

        tflite_path = str(out.get("tflite_path") or "")
        if not tflite_path and output_dir:
            candidate = os.path.join(output_dir, "model.tflite")
            if os.path.isfile(candidate):
                tflite_path = candidate
                out["tflite_path"] = candidate
        if tflite_path and os.path.isfile(tflite_path):
            if not out.get("tflite_bytes"):
                out["tflite_bytes"] = os.path.getsize(tflite_path)
            if not out.get("tflite_sha256"):
                out["tflite_sha256"] = _sha256_file(tflite_path)

        package_path = str(out.get("package_path") or "")
        if package_path and os.path.isfile(package_path):
            if (not out.get("package_bytes") or not out.get("package_sha256")
                    or not out.get("integrity")):
                integrity = inspect_package_integrity(package_path)
                out["package_bytes"] = integrity["package_bytes"]
                out["package_size_bytes"] = integrity["package_bytes"]
                out["package_sha256"] = integrity["package_sha256"]
                out["integrity"] = integrity
            elif "package_size_bytes" not in out:
                out["package_size_bytes"] = int(out["package_bytes"])

        manifest = out.get("manifest") if isinstance(out.get("manifest"), dict) else {}
        model_info = manifest.get("model") if isinstance(manifest.get("model"), dict) else {}
        if not out.get("input_spec") and isinstance(model_info.get("input"), dict):
            out["input_spec"] = dict(model_info["input"])
        if not out.get("output_spec") and isinstance(model_info.get("output"), dict):
            out["output_spec"] = dict(model_info["output"])
        return out

    def _read_persisted_run(self, output_dir: str) -> dict | None:
        """从磁盘目录只读恢复一次真实训练及导出产物（不虚构任何字段）。"""
        if not output_dir or not os.path.isdir(output_dir):
            return None
        from pvl_export import load_export_summary
        from pvl_train import TRAIN_LOG_FILENAME, load_epoch_history

        hist = load_epoch_history(output_dir)
        history_json_path = os.path.join(output_dir, "history.json")
        has_final_history = os.path.isfile(history_json_path)

        config_data = {}
        config_path = os.path.join(output_dir, "config.json")
        if os.path.isfile(config_path):
            try:
                with open(config_path, encoding="utf-8") as fh:
                    parsed = json.load(fh)
                if isinstance(parsed, dict):
                    config_data = parsed
            except (OSError, ValueError):
                config_data = {}

        dataset_name = ""
        ds_root = str(config_data.get("dataset_root") or "")
        if ds_root:
            dataset_name = os.path.basename(os.path.normpath(ds_root))

        export_data = load_export_summary(output_dir)
        export_data = self._enrich_export_result(export_data, output_dir)
        export_state = "idle"
        if export_data is not None:
            export_state = "done" if export_data.get("success") else "error"

        logs = []
        log_path = os.path.join(output_dir, TRAIN_LOG_FILENAME)
        if os.path.isfile(log_path):
            try:
                with open(log_path, encoding="utf-8") as fh:
                    logs = [line.rstrip("\r\n") for line in fh.readlines()[-200:]]
            except OSError:
                logs = []

        state = hist["state"] if hist["exists"] else ("done" if has_final_history else "idle")
        if has_final_history:
            state = "done"

        return {
            "output_dir": output_dir,
            "dataset_name": dataset_name,
            "state": state,
            "total_epochs": hist["total_epochs"],
            "total_steps": hist["total_steps"],
            "best_val_accuracy": hist["best_val_accuracy"],
            "elapsed_seconds": hist["elapsed_seconds"],
            "device": hist["device"],
            "device_note": hist["device_note"],
            "history": list(hist["epochs"]),
            "export_state": export_state,
            "export_result": export_data,
            "config": config_data,
            "logs": logs,
        }

    def snapshot(self) -> dict:
        from pvl_train import TrainProgress, load_epoch_history
        with self._lock:
            progress = self._progress
            if progress is None:
                progress = TrainProgress(state=self._state)
            total = max(1, progress.total_steps)
            has_step = progress.step > 0
            epoch_history = list(getattr(progress, "epoch_history", None) or [])
            history_output_dir = self._output_dir
            if not epoch_history and self._output_dir:
                persisted = load_epoch_history(self._output_dir)
                epoch_history = list(persisted["epochs"])
            elif not epoch_history and self._state == "idle" and not self._output_dir:
                latest_dir = self._discover_latest_run_dir()
                if latest_dir:
                    persisted = load_epoch_history(latest_dir)
                    if persisted["epochs"]:
                        epoch_history = list(persisted["epochs"])
                        history_output_dir = latest_dir
            has_epoch = progress.epoch > 0 or bool(getattr(progress, "epoch_history", None))
            export_result = self._enrich_export_result(self._export_result, self._output_dir)
            return {
                "state": self._state,
                "epoch": progress.epoch,
                "total_epochs": progress.total_epochs,
                "step": progress.step,
                "total_steps": progress.total_steps,
                "percent": min(100, int(progress.step * 100 / total))
                if progress.total_steps else 0,
                "loss": round(progress.loss, 4) if has_step else None,
                "accuracy": round(progress.accuracy, 4) if has_step else None,
                "val_loss": round(progress.val_loss, 4) if has_epoch else None,
                "val_accuracy": round(progress.val_accuracy, 4) if has_epoch else None,
                "best_val_accuracy": (round(progress.best_val_accuracy, 4)
                                      if has_epoch else None),
                "elapsed_seconds": round(progress.elapsed_seconds, 1),
                "message": progress.message,
                "logs": list(self._logs[-200:]),
                "history": epoch_history,
                "history_output_dir": history_output_dir,
                "output_dir": self._output_dir,
                "dataset_name": self._dataset_name,
                "export_state": self._export_state,
                "export_result": export_result,
                "export_error": self._export_error,
                "started_at": self._started_at,
            }

    def history(self, output_dir: str | None = None) -> dict:
        """返回当前或最近一次真实训练的持久化逐 Epoch 指标曲线。"""
        from pvl_train import load_epoch_history
        with self._lock:
            target = output_dir or self._output_dir
            if target and target == self._output_dir and self._progress is not None:
                epochs = list(getattr(self._progress, "epoch_history", None) or [])
                if not epochs:
                    persisted = load_epoch_history(target)
                    epochs = list(persisted["epochs"])
                return {
                    "exists": bool(epochs),
                    "output_dir": target,
                    "dataset_name": self._dataset_name,
                    "state": self._state,
                    "total_epochs": self._progress.total_epochs or len(epochs),
                    "total_steps": self._progress.step or self._progress.total_steps,
                    "best_val_accuracy": (round(self._progress.best_val_accuracy, 6)
                                          if epochs else None),
                    "epochs": epochs,
                }
        if not target:
            target = self._discover_latest_run_dir()
        if not target:
            return {
                "exists": False,
                "output_dir": "",
                "dataset_name": "",
                "state": "idle",
                "total_epochs": 0,
                "total_steps": 0,
                "best_val_accuracy": None,
                "epochs": [],
            }
        persisted = self._read_persisted_run(target)
        if persisted is None:
            return {
                "exists": False,
                "output_dir": target,
                "dataset_name": "",
                "state": "idle",
                "total_epochs": 0,
                "total_steps": 0,
                "best_val_accuracy": None,
                "epochs": [],
            }
        return {
            "exists": bool(persisted["history"]),
            "output_dir": persisted["output_dir"],
            "dataset_name": persisted["dataset_name"],
            "state": persisted["state"],
            "total_epochs": persisted["total_epochs"],
            "total_steps": persisted["total_steps"],
            "best_val_accuracy": persisted["best_val_accuracy"],
            "epochs": persisted["history"],
        }

    # ------------------------------------------------------------------

    def start(self, dataset_root: str, dataset_name: str, params: dict) -> dict:
        """启动训练。返回当前快照。

        前置条件（真实检查，不默认满足）：
          - 训练环境可用（TensorFlow 可导入）；
          - 数据集已划分 split.json；
          - 划分里训练集与验证集都非空；
          - 类别数 ≥ 2。
        任一条不满足 → 抛出带原因的 ApiError，前端展示原因与下一步。
        """
        from pvl_dataset import DatasetStore
        from pvl_preprocess import PreprocessSpec
        from pvl_split import load_split

        split_path = os.path.join(dataset_root, "split.json")
        if not os.path.isfile(split_path):
            raise ApiError("no_split",
                           "数据集还没有划分训练/验证集，请先在数据集工作区执行“数据体检并划分”")
        split = load_split(split_path)
        if not split.train or not split.val:
            raise ApiError("no_split",
                           "训练集或验证集为空：每个类别至少需要 2 个采集批次（避免相邻帧跨集合导致指标虚高）")

        store = DatasetStore(dataset_root)
        dataset = store.open(dataset_root)
        class_names = dataset.class_names()
        if len(class_names) < 2:
            raise ApiError("bad_request",
                           "至少需要 2 个类别才能训练分类模型")

        # 环境检测会 import TensorFlow（数秒～数十秒）。放在数据前置检查之后：
        # 数据没准备好时先用便宜、更可操作的错误回答，不让用户为一个必然失败的
        # 请求等环境探测。
        env = training_environment()
        if not env["ready"]:
            raise ApiError(ERR_TRAIN_ENV, env["reason"])

        from pvl_train import DEFAULT_BATCH_SIZE, DEFAULT_EPOCHS, TrainConfig

        params = params or {}
        # 训练参数同样来自 HTTP：非法值统一 400，而不是在 int()/float() 上崩成 500。
        epochs = safe_int(params.get("epochs") or DEFAULT_EPOCHS,
                          DEFAULT_EPOCHS, minimum=1, maximum=1000)
        batch_size = safe_int(params.get("batch_size") or DEFAULT_BATCH_SIZE,
                              DEFAULT_BATCH_SIZE, minimum=1, maximum=1024)
        input_size = safe_int(params.get("input_size") or 224, 224,
                              minimum=32, maximum=1024)
        learning_rate = safe_float(params.get("learning_rate") or 1e-3, 1e-3,
                                   minimum=1e-6, maximum=1.0, strict=True)
        fine_tune_last_n = safe_int(params.get("fine_tune_last_n") or 20, 20,
                                    minimum=0, maximum=10000)
        seed = safe_int(params.get("seed") or 1234, 1234,
                        minimum=0, maximum=2**31 - 1)
        requested_device = str(params.get("device") or "cpu")
        val_ratio = float(split.val_ratio or 0.2)

        spec = PreprocessSpec(input_size=input_size, normalization="raw")
        problems = spec.validate()
        if problems:
            raise ApiError("bad_request", "预处理配置非法：" + "；".join(problems))

        config = TrainConfig(
            dataset_root=dataset_root,
            input_size=input_size,
            epochs=epochs,
            batch_size=batch_size,
            learning_rate=learning_rate,
            fine_tune_last_n=fine_tune_last_n,
            seed=seed,
            device=requested_device,
            val_ratio=val_ratio,
            class_names=class_names,
            display_names=dataset.display_names(),
            preprocess=spec.to_dict(),
        )

        from uuid import uuid4
        from pvl_paths import runs_dir
        run_name = f"run-{DatasetStore.sanitize_name(dataset_name)}-" \
                   f"{time.strftime('%Y%m%d-%H%M%S')}-{uuid4().hex[:8]}"
        output_dir = os.path.join(runs_dir(), run_name)
        os.makedirs(output_dir, exist_ok=False)
        run_split_path = os.path.join(output_dir, "split.json")
        import shutil
        shutil.copyfile(split_path, run_split_path)

        with self._lock:
            if self.is_running():
                raise ApiError(ERR_BUSY, "已有训练任务在进行中，请先取消或等待完成")
            self._state = "running"
            self._progress = None
            self._logs = []
            self._started_at = time.time()
            self._config = config
            self._output_dir = output_dir
            self._dataset_root = dataset_root
            self._dataset_name = dataset_name
            self._export_state = "idle"
            self._export_result = None
            self._export_error = ""

            from pvl_train import Trainer
            trainer = Trainer(config, run_split_path, output_dir)
            self._trainer = trainer

            def _run(stop_event):
                def _should_stop():
                    return stop_event.is_set()

                def _on_progress(p):
                    with self._lock:
                        self._progress = p
                        if p.state in ("done", "cancelled", "error"):
                            self._state = p.state

                def _log(text):
                    with self._lock:
                        self._logs.append(text)
                        if len(self._logs) > 500:
                            self._logs = self._logs[-500:]

                try:
                    trainer.progress.state = "running"
                    from pvl_train import train_model
                    train_model(config, run_split_path, output_dir,
                                should_stop=_should_stop,
                                on_progress=_on_progress, log=_log)
                except Exception as exc:  # noqa: BLE001 - 后台失败转状态
                    _log(f"训练失败: {exc}")
                    _log(traceback_text())
                    with self._lock:
                        self._state = "error"
                finally:
                    trainer.join(timeout=2.0)

            self._thread = StoppableThread(_run, name="pvl-web-training")

        self._thread.start()
        return self.snapshot()

    def cancel(self) -> dict:
        with self._lock:
            thread = self._thread
        if thread is not None:
            thread.stop()
        with self._lock:
            if self._state == "running":
                self._state = "cancelling"
                if self._progress is not None:
                    self._progress.state = "cancelled"
                    self._progress.message = "已请求取消，正在安全停止…"
        return self.snapshot()

    # ------------------------------------------------------------------

    def export(self) -> dict:
        """导出模型包（后台线程 + 轮询）。只允许训练完成后调用。"""
        with self._lock:
            if self.is_running():
                raise ApiError(ERR_BUSY, "训练仍在进行，请等待完成后再导出")
            if self._state != "done":
                raise ApiError("not_ready",
                               "训练尚未成功完成，不能导出模型包（避免导出未训练的模型）")
            if self._export_state == "running":
                raise ApiError(ERR_BUSY, "导出已在进行中")
            config = self._config
            output_dir = self._output_dir
            run_split_path = os.path.join(output_dir, "split.json")
            self._export_state = "running"
            self._export_result = None
            self._export_error = ""

        env = training_environment()
        if not env["ready"]:
            with self._lock:
                self._export_state = "error"
                self._export_error = env["reason"]
            raise ApiError(ERR_TRAIN_ENV, env["reason"])

        def _run(stop_event):
            try:
                from pvl_export import export_model
                from pvl_preprocess import PreprocessSpec
                spec = PreprocessSpec.from_dict(config.preprocess or {})
                keras_path = os.path.join(output_dir, "best.keras")
                result = export_model(keras_path, config, spec, output_dir,
                                      run_split_path,
                                      package_name=os.path.basename(output_dir))
                with self._lock:
                    self._export_state = "done" if result.success else "error"
                    self._export_result = result.to_dict()
                    self._export_error = result.error
            except Exception as exc:  # noqa: BLE001
                with self._lock:
                    self._export_state = "error"
                    self._export_error = f"导出失败: {exc}"

        thread = StoppableThread(_run, name="pvl-web-export")
        with self._lock:
            self._export_thread = thread
        thread.start()
        return self.snapshot()

    def last_run(self) -> dict:
        """最近一次训练的真实产物与持久化指标（供训练页/部署页切页及重启后读取）。"""
        from pvl_train import load_epoch_history
        with self._lock:
            if self._output_dir:
                history = list(getattr(self._progress, "epoch_history", None) or [])
                if not history:
                    history = list(load_epoch_history(self._output_dir)["epochs"])
                export_result = self._enrich_export_result(
                    self._export_result, self._output_dir)
                return {
                    "output_dir": self._output_dir,
                    "dataset_name": self._dataset_name,
                    "state": self._state,
                    "history": history,
                    "export_state": self._export_state,
                    "export_result": export_result,
                }
        latest_dir = self._discover_latest_run_dir()
        if not latest_dir:
            return {
                "output_dir": "",
                "dataset_name": "",
                "state": "idle",
                "history": [],
                "export_state": "idle",
                "export_result": None,
            }
        persisted = self._read_persisted_run(latest_dir)
        if persisted is None:
            return {
                "output_dir": "",
                "dataset_name": "",
                "state": "idle",
                "history": [],
                "export_state": "idle",
                "export_result": None,
            }
        return {
            "output_dir": persisted["output_dir"],
            "dataset_name": persisted["dataset_name"],
            "state": persisted["state"],
            "history": persisted["history"],
            "total_epochs": persisted["total_epochs"],
            "total_steps": persisted["total_steps"],
            "best_val_accuracy": persisted["best_val_accuracy"],
            "elapsed_seconds": persisted["elapsed_seconds"],
            "device": persisted["device"],
            "device_note": persisted["device_note"],
            "export_state": persisted["export_state"],
            "export_result": persisted["export_result"],
            "logs": persisted["logs"],
        }

    def traceback(self) -> str:
        return traceback_text()

"""
PhoneVision Lab Web — Phase 5A 后端修复回归测试（BE-01 ~ BE-05）。

覆盖：
  - BE-01：同路径多 HTTP 方法（GET/POST /api/datasets/split）正确分发，不支持方法返回 405 与 Allow 头；
  - BE-02：样本 class/batch/sample 字段与真实目录对应、游离文件归类 loose、删除样本同步批次计数、按批次划分无跨集泄漏；
  - BE-03：逐 Epoch 真实训练指标持久化落盘，重建服务/刷新后可读回历史曲线；未完成/取消任务不伪造指标且不可绕过导出门禁；
  - BE-04：TFLite 模型包真实字节数、SHA-256 哈希与包内成员完整性摘要校验；
  - BE-05：性能采样真实时间序列持久化、三类指标域（电脑/手机/MCU）严格分离、单指标 None 不误当 0、JSON 导出包含 time_series。
"""
import hashlib
import http.client
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
import zipfile

_WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _WEB not in sys.path:
    sys.path.insert(0, _WEB)

_REPO = os.path.dirname(_WEB)
_PC_CLIENT = os.path.join(_REPO, "pc-client")
if _PC_CLIENT not in sys.path:
    sys.path.insert(0, _PC_CLIENT)


def _make_jpeg_bytes(rgb=(80, 120, 160), size=(64, 64)) -> bytes:
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", size, rgb).save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _create_sample_dataset(data_dir: str, name: str, classes: list[str],
                           batches_per_class: int = 2, per_batch: int = 3):
    from pvl_dataset import DatasetStore
    from pvl_paths import datasets_dir

    root = os.path.join(datasets_dir(), name)
    store = DatasetStore(root)
    store.create(name, classes)
    created_batches: dict[str, list[str]] = {c: [] for c in classes}
    for ci, cls in enumerate(classes):
        for bi in range(batches_per_class):
            batch = store.start_batch(cls)
            created_batches[cls].append(batch.batch_id)
            color = ((40 + ci * 70) % 255, (90 + bi * 50) % 255, 160)
            for _ in range(per_batch):
                store.save_frame(cls, batch.batch_id, _make_jpeg_bytes(color))
            store.end_batch(cls, batch.batch_id)
    return store, created_batches


class RouteDispatchRegressionTest(unittest.TestCase):
    """BE-01：同一路径 GET 与 POST 正确分发，非法方法返回 405 + Allow 头。"""

    def setUp(self):
        from server import app as web_app

        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-http-")
        os.environ["PVL_DATA_DIR"] = self.tmp
        with web_app._services_lock:
            web_app._services.clear()
        self.server = web_app.create_server("127.0.0.1", 0)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        from server import app as web_app
        self.server.shutdown()
        self.server.server_close()
        with web_app._services_lock:
            web_app._services.clear()
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _request(self, method: str, path: str, body: dict | None = None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            headers = {"Host": f"127.0.0.1:{self.port}"}
            payload = None
            if body is not None:
                payload = json.dumps(body).encode("utf-8")
                headers["Content-Type"] = "application/json"
            conn.request(method, path, body=payload, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8")
            return resp.status, dict(resp.getheaders()), json.loads(raw)
        finally:
            conn.close()

    def test_split_get_and_post_both_dispatch(self):
        store, _batches = _create_sample_dataset(
            self.tmp, "split-demo", ["cat", "dog"], batches_per_class=2, per_batch=3
        )
        status, _, body = self._request("POST", "/api/datasets/open", {"root": store.root})
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])

        # 未划分前：GET /api/datasets/split 必须返回 200 且 exists=False（绝非 405）
        status, _, body = self._request("GET", "/api/datasets/split")
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertFalse(body["data"]["exists"])

        # POST /api/datasets/split 正常执行划分
        status, _, body = self._request(
            "POST", "/api/datasets/split", {"val_ratio": 0.25, "seed": 42}
        )
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertGreater(body["data"]["train"], 0)
        self.assertGreater(body["data"]["val"], 0)
        self.assertFalse(body["data"]["has_leakage"])
        self.assertEqual(body["data"]["shared_batches"], [])

        # 划分后：GET /api/datasets/split 返回真实已落盘状态与按类统计
        status, _, body = self._request("GET", "/api/datasets/split")
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertTrue(body["data"]["exists"])
        self.assertEqual(body["data"]["seed"], 42)
        self.assertFalse(body["data"]["has_leakage"])
        self.assertEqual(body["data"]["shared_batches"], [])
        self.assertEqual(set(body["data"]["train_by_class"].keys()), {"cat", "dog"})
        self.assertEqual(set(body["data"]["val_by_class"].keys()), {"cat", "dog"})

        # 不允许的方法（DELETE）必须返回 405，并在 Allow 中同时声明 POST 和 GET
        status, headers, body = self._request("DELETE", "/api/datasets/split")
        self.assertEqual(status, 405)
        self.assertFalse(body["ok"])
        self.assertEqual(body["error"]["code"], "method_not_allowed")
        allow_header = headers.get("Allow", "")
        self.assertIn("GET", allow_header)
        self.assertIn("POST", allow_header)

    def test_train_history_endpoint_exists_and_empty_when_idle(self):
        status, _, body = self._request("GET", "/api/train/history")
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertFalse(body["data"]["exists"])
        self.assertEqual(body["data"]["epochs"], [])


class SampleBatchAndLeakageRegressionTest(unittest.TestCase):
    """BE-02：样本 class/batch/sample 精确解析、批次计数同步、划分零泄漏。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-ds-")
        os.environ["PVL_DATA_DIR"] = self.tmp

    def tearDown(self):
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_samples_parse_real_class_batch_sample_and_loose(self):
        from server.dataset import DatasetService

        store, created_batches = _create_sample_dataset(
            self.tmp, "batch-parse", ["apple", "orange"],
            batches_per_class=2, per_batch=2,
        )
        # 在 apple 下额外放入一张游离图片（直接放在 images/apple/）
        loose_path = os.path.join(store.dataset.class_dir("apple"), "loose-sample.jpg")
        with open(loose_path, "wb") as fh:
            fh.write(_make_jpeg_bytes((200, 30, 30)))

        svc = DatasetService()
        svc.open(store.root)
        items = svc.samples()
        self.assertEqual(len(items), 9)

        loose_items = [it for it in items if it["sample"] == "loose-sample.jpg"]
        self.assertEqual(len(loose_items), 1)
        self.assertEqual(loose_items[0]["class"], "apple")
        self.assertEqual(loose_items[0]["batch"], "loose")

        batched_items = [it for it in items if it["sample"] != "loose-sample.jpg"]
        for it in batched_items:
            parts = it["path"].replace("\\", "/").split("/")
            self.assertEqual(parts[0], "images")
            self.assertEqual(it["class"], parts[1])
            self.assertEqual(it["batch"], parts[2])
            self.assertEqual(it["sample"], parts[3])
            self.assertNotEqual(it["batch"], it["class"])
            self.assertIn(it["batch"], created_batches[it["class"]])

        # 删除一条批次样本，验证 batch.count 真实递减
        victim = batched_items[0]
        before_batch = next(
            b.count for b in store.dataset.batches
            if b.class_name == victim["class"] and b.batch_id == victim["batch"]
        )
        svc.delete_sample(victim["path"])
        after_store_batches = svc._store.dataset.batches
        after_batch = next(
            b.count for b in after_store_batches
            if b.class_name == victim["class"] and b.batch_id == victim["batch"]
        )
        self.assertEqual(after_batch, before_batch - 1)

    def test_split_by_batch_has_zero_leakage(self):
        from pvl_split import load_split
        from server.dataset import DatasetService

        store, _ = _create_sample_dataset(
            self.tmp, "leak-check", ["cls_a", "cls_b"],
            batches_per_class=3, per_batch=4,
        )
        svc = DatasetService()
        svc.open(store.root)
        res = svc.split(val_ratio=0.34, seed=7)

        self.assertFalse(res["has_leakage"])
        self.assertEqual(res["shared_batches"], [])

        # 底层 split.json 逐条核验：同一 (class, batch) 与同一 relative_path 绝不跨集
        raw_split = load_split(res["split_path"])
        train_pairs = {(s.class_name, s.batch_id) for s in raw_split.train}
        val_pairs = {(s.class_name, s.batch_id) for s in raw_split.val}
        self.assertEqual(train_pairs & val_pairs, set())
        train_paths = {s.relative_path for s in raw_split.train}
        val_paths = {s.relative_path for s in raw_split.val}
        self.assertEqual(train_paths & val_paths, set())


class TrainingHistoryPersistenceRegressionTest(unittest.TestCase):
    """BE-03：逐 Epoch 真实指标持久化、重启读回，且不绕过导出门禁。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-train-")
        os.environ["PVL_DATA_DIR"] = self.tmp

    def tearDown(self):
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_persisted_epoch_history_survives_service_restart(self):
        from pvl_paths import runs_dir
        from pvl_train import TrainProgress, _persist_epoch_history, _persist_train_log
        from server.training import TrainingJob

        run_dir = os.path.join(runs_dir(), "run-demo-20261203-000001")
        os.makedirs(run_dir, exist_ok=True)
        with open(os.path.join(run_dir, "config.json"), "w", encoding="utf-8") as fh:
            json.dump({"dataset_root": os.path.join(self.tmp, "datasets", "demo"), "epochs": 2}, fh)

        progress = TrainProgress(
            state="done", epoch=2, total_epochs=2, step=10, total_steps=10,
            loss=0.41, accuracy=0.85, val_loss=0.48, val_accuracy=0.82,
            best_val_accuracy=0.82, elapsed_seconds=12.4,
            epoch_history=[
                {"epoch": 1, "total_epochs": 2, "stage": "head", "step": 5,
                 "loss": 0.65, "accuracy": 0.70, "val_loss": 0.61, "val_accuracy": 0.75,
                 "best_val_accuracy": 0.75, "is_best": True, "elapsed_seconds": 6.1},
                {"epoch": 2, "total_epochs": 2, "stage": "fine_tune", "step": 10,
                 "loss": 0.41, "accuracy": 0.85, "val_loss": 0.48, "val_accuracy": 0.82,
                 "best_val_accuracy": 0.82, "is_best": True, "elapsed_seconds": 12.4},
            ],
        )
        _persist_epoch_history(run_dir, progress, state="done", device="cpu", device_note="CPU")
        _persist_train_log(run_dir, ["Epoch 1 完成", "Epoch 2 完成"])
        with open(os.path.join(run_dir, "history.json"), "w", encoding="utf-8") as fh:
            json.dump({
                "state": "done",
                "total_epochs": 2,
                "total_steps": 10,
                "best_val_accuracy": 0.82,
                "epochs": progress.epoch_history,
            }, fh)

        # 全新 TrainingJob 实例（模拟页面刷新或服务重启）
        job = TrainingJob()
        hist = job.history()
        self.assertTrue(hist["exists"])
        self.assertEqual(hist["state"], "done")
        self.assertEqual(len(hist["epochs"]), 2)
        self.assertEqual(hist["epochs"][0]["epoch"], 1)
        self.assertAlmostEqual(hist["epochs"][1]["val_accuracy"], 0.82, places=4)

        last = job.last_run()
        self.assertEqual(last["state"], "done")
        self.assertEqual(last["dataset_name"], "demo")
        self.assertEqual(len(last["history"]), 2)
        self.assertEqual(last["logs"], ["Epoch 1 完成", "Epoch 2 完成"])

        # snapshot 保持 idle 瞬时进度不伪造，但附带持久化历史曲线供切页还原
        snap = job.snapshot()
        self.assertEqual(snap["state"], "idle")
        self.assertEqual(snap["step"], 0)
        self.assertIsNone(snap["loss"])
        self.assertEqual(len(snap["history"]), 2)
        self.assertEqual(snap["history_output_dir"], run_dir)

    def test_cancelled_epoch_history_does_not_bypass_export_gate(self):
        from pvl_export import export_model
        from pvl_preprocess import PreprocessSpec
        from pvl_train import TrainConfig, TrainProgress, _persist_epoch_history, load_epoch_history

        out_dir = os.path.join(self.tmp, "cancelled-run")
        os.makedirs(out_dir, exist_ok=True)
        keras_path = os.path.join(out_dir, "best.keras")
        with open(keras_path, "wb") as fh:
            fh.write(b"partial weights")

        progress = TrainProgress(
            state="cancelled", epoch=1, total_epochs=5, step=3, total_steps=15,
            epoch_history=[
                {"epoch": 1, "total_epochs": 5, "stage": "head", "step": 3,
                 "loss": 0.72, "accuracy": 0.60, "val_loss": 0.70, "val_accuracy": 0.62,
                 "best_val_accuracy": 0.62, "is_best": True, "elapsed_seconds": 3.0},
            ],
        )
        _persist_epoch_history(out_dir, progress, state="cancelled")

        # 已完成 Epoch 可读回，但 history.json 绝不存在，导出仍被拦截
        loaded = load_epoch_history(out_dir)
        self.assertTrue(loaded["exists"])
        self.assertEqual(loaded["state"], "cancelled")
        self.assertEqual(len(loaded["epochs"]), 1)
        self.assertFalse(os.path.exists(os.path.join(out_dir, "history.json")))

        res = export_model(
            keras_path, TrainConfig(class_names=["a", "b"]),
            PreprocessSpec(normalization="raw"),
            out_dir, os.path.join(out_dir, "split.json"),
        )
        self.assertFalse(res.success)
        self.assertIn("训练未完成", res.error)


class ModelPackageIntegrityRegressionTest(unittest.TestCase):
    """BE-04：模型包真实字节数、SHA-256 哈希与完整性摘要校验。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-exp-")
        os.environ["PVL_DATA_DIR"] = self.tmp

    def tearDown(self):
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_package_bytes_and_sha256_match_disk_truth(self):
        from pvl_export import (
            ExportResult, _sha256_bytes, build_manifest,
            inspect_package_integrity, write_package,
        )
        from pvl_preprocess import PreprocessSpec
        from pvl_train import TrainConfig
        from server.training import TrainingJob

        fake_tflite = b"TFL3" + os.urandom(4096)
        tflite_sha = hashlib.sha256(fake_tflite).hexdigest()
        self.assertEqual(_sha256_bytes(fake_tflite), tflite_sha)

        spec = PreprocessSpec(input_size=224, normalization="raw")
        cfg = TrainConfig(
            dataset_root=self.tmp, input_size=224, epochs=4,
            class_names=["a", "b"], display_names=["A", "B"],
            preprocess=spec.to_dict(),
        )
        manifest = build_manifest(
            cfg, spec, ["a", "b"], ["A", "B"],
            len(fake_tflite), tflite_sha256=tflite_sha,
        )
        self.assertEqual(manifest["model"]["bytes"], len(fake_tflite))
        self.assertEqual(manifest["model"]["sha256"], tflite_sha)

        tflite_path = os.path.join(self.tmp, "model.tflite")
        with open(tflite_path, "wb") as fh:
            fh.write(fake_tflite)
        pkg_path = os.path.join(self.tmp, "demo.pvlmodel.zip")
        consistency = {"samples": 4, "max_abs_error": 0.001, "top1_agreement": 1.0, "passed": True}
        write_package(pkg_path, fake_tflite, manifest, ["a", "b"], ["A", "B"], consistency)

        integrity = inspect_package_integrity(pkg_path)
        with open(pkg_path, "rb") as fh:
            disk_bytes = fh.read()
        self.assertEqual(integrity["package_bytes"], len(disk_bytes))
        self.assertEqual(integrity["package_sha256"], hashlib.sha256(disk_bytes).hexdigest())
        self.assertEqual(integrity["algorithm"], "sha256")

        member_map = {m["name"]: m for m in integrity["files"]}
        self.assertEqual(
            set(member_map.keys()),
            {"model.tflite", "manifest.json", "labels.json", "consistency.json", "README.txt"},
        )
        self.assertEqual(member_map["model.tflite"]["bytes"], len(fake_tflite))
        self.assertEqual(member_map["model.tflite"]["sha256"], tflite_sha)

        with zipfile.ZipFile(pkg_path, "r") as zf:
            for name, entry in member_map.items():
                raw = zf.read(name)
                self.assertEqual(entry["bytes"], len(raw))
                self.assertEqual(entry["sha256"], hashlib.sha256(raw).hexdigest())

        res = ExportResult(
            success=True,
            package_path=pkg_path,
            tflite_path=tflite_path,
            tflite_bytes=len(fake_tflite),
            tflite_sha256=tflite_sha,
            package_bytes=integrity["package_bytes"],
            package_sha256=integrity["package_sha256"],
            integrity=integrity,
            manifest=manifest,
            consistency=consistency,
        ).to_dict()
        self.assertEqual(res["package_bytes"], len(disk_bytes))
        self.assertEqual(res["package_size_bytes"], len(disk_bytes))
        self.assertEqual(res["tflite_bytes"], len(fake_tflite))
        self.assertEqual(res["package_sha256"], integrity["package_sha256"])

        # 验证缺少字节/哈希的旧导出摘要也能通过 _enrich_export_result 从磁盘真实补齐
        enriched = TrainingJob._enrich_export_result(
            {
                "success": True,
                "package_path": pkg_path,
                "tflite_path": tflite_path,
                "manifest": manifest,
            },
            self.tmp,
        )
        self.assertEqual(enriched["package_bytes"], len(disk_bytes))
        self.assertEqual(enriched["package_sha256"], integrity["package_sha256"])
        self.assertEqual(enriched["tflite_bytes"], len(fake_tflite))
        self.assertEqual(enriched["tflite_sha256"], tflite_sha)
        self.assertEqual(enriched["input_spec"]["shape"], [1, 224, 224, 3])
        self.assertEqual(enriched["input_spec"]["dtype"], "float32")
        self.assertEqual(enriched["output_spec"]["shape"], [1, 2])
        self.assertEqual(enriched["output_spec"]["dtype"], "float32")
        self.assertIn("quantization", enriched["input_spec"])


class ThreeWaySplitAndEvalRegressionTest(unittest.TestCase):
    """三集合按批次划分（train/val/test 零泄漏）与混淆矩阵真实评估回归测试。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-split3-")
        os.environ["PVL_DATA_DIR"] = self.tmp

    def tearDown(self):
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_three_way_batch_split_has_zero_leakage(self):
        from pvl_split import load_split
        from server.dataset import DatasetService

        store, _ = _create_sample_dataset(
            self.tmp, "objects-demo", ["phone", "cup", "mouse"],
            batches_per_class=5, per_batch=3,
        )
        svc = DatasetService()
        svc.open(store.root)
        res = svc.split(val_ratio=0.2, test_ratio=0.2, seed=1234)

        self.assertGreater(res["train"], 0)
        self.assertGreater(res["val"], 0)
        self.assertGreater(res["test"], 0)
        self.assertFalse(res["has_leakage"])
        self.assertEqual(res["shared_batches"], [])
        self.assertEqual(set(res["test_by_class"].keys()), {"phone", "cup", "mouse"})

        # 落盘后的 split.json 重新加载：三集合样本与 (class, batch) 两两无交集
        loaded = load_split(res["split_path"])
        self.assertEqual(loaded.batch_leakage(), [])
        t_set = {(s.class_name, s.batch_id) for s in loaded.train}
        v_set = {(s.class_name, s.batch_id) for s in loaded.val}
        te_set = {(s.class_name, s.batch_id) for s in loaded.test}
        self.assertEqual(t_set & v_set, set())
        self.assertEqual(t_set & te_set, set())
        self.assertEqual(v_set & te_set, set())
        self.assertEqual(len(loaded.train) + len(loaded.val) + len(loaded.test), 45)

        status = svc.split_status()
        self.assertTrue(status["exists"])
        self.assertEqual(status["test"], len(loaded.test))
        self.assertFalse(status["has_leakage"])

    def test_two_batches_warns_instead_of_leaking_test_set(self):
        from server.dataset import DatasetService

        store, _ = _create_sample_dataset(
            self.tmp, "two-batch", ["phone", "cup"],
            batches_per_class=2, per_batch=3,
        )
        svc = DatasetService()
        svc.open(store.root)
        res = svc.split(val_ratio=0.2, test_ratio=0.2, seed=1234)
        self.assertEqual(res["test"], 0)
        self.assertFalse(res["has_leakage"])
        self.assertTrue(any("至少需要 3 个独立批次" in w for w in res["warnings"]))

    def test_confusion_matrix_and_empty_guard(self):
        from pvl_eval import compute_confusion_matrix

        report = compute_confusion_matrix(
            y_true=[0, 0, 1, 1, 2, 2],
            y_pred=[0, 1, 1, 1, 2, 0],
            class_names=["phone", "cup", "mouse"],
        )
        self.assertEqual(report["total"], 6)
        self.assertEqual(report["correct"], 4)
        self.assertAlmostEqual(report["accuracy"], 4 / 6, places=5)
        self.assertEqual(report["matrix"], [[1, 1, 0], [0, 2, 0], [1, 0, 1]])
        with self.assertRaises(ValueError):
            compute_confusion_matrix([], [], ["phone", "cup"])


class PerformanceSeriesDomainRegressionTest(unittest.TestCase):
    """BE-05：性能时间序列持久化、三域严格隔离与空指标保护。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pvl-p5a-perf-")
        os.environ["PVL_DATA_DIR"] = self.tmp

    def tearDown(self):
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_series_recorded_and_domains_strictly_separated(self):
        from pvl_paths import exports_dir
        from server.performance import PerformanceService

        samples = [
            {"phone_capture_fps": 12.0, "pc_receive_fps": 11.5, "pc_display_fps": None,
             "dropped_frames": 2, "bandwidth_mbps": 4.2, "average_jpeg_bytes": 32000, "resolution": "640x480"},
            {"phone_capture_fps": 14.0, "pc_receive_fps": 13.5, "pc_display_fps": None,
             "dropped_frames": 5, "bandwidth_mbps": 4.8, "average_jpeg_bytes": 33000, "resolution": "640x480"},
        ]

        class SteppingDevice:
            is_connected = True

            def __init__(self):
                self._i = 0

            def transport_metrics(self):
                item = samples[min(self._i, len(samples) - 1)]
                self._i += 1
                return dict(item)

        svc = PerformanceService()
        self.assertEqual(svc.snapshot()["series"], [])
        self.assertEqual(svc.snapshot()["domains"]["phone_inference"]["status"], "unconnected")
        self.assertEqual(svc.snapshot()["domains"]["mcu_hardware"]["status"], "unconnected")

        dev = SteppingDevice()
        svc.start(0, 30, dev)
        svc.tick(dev)
        svc.tick(dev)

        snap = svc.snapshot()
        self.assertEqual(len(snap["series"]), 2)
        # pc_display_fps 始终未采到 → 必须保持 None，绝不被误算为 0.0
        self.assertIsNone(snap["metrics"]["capture_and_transport"]["pc_display_fps"])
        self.assertAlmostEqual(snap["metrics"]["capture_and_transport"]["phone_capture_fps"], 13.0, places=2)
        self.assertAlmostEqual(snap["metrics"]["capture_and_transport"]["pc_receive_fps"], 12.5, places=2)
        self.assertEqual(snap["metrics"]["capture_and_transport"]["dropped_frames"], 3)

        # 检查三域严格分离
        self.assertTrue(snap["domains"]["pc_transport"]["available"])
        self.assertFalse(snap["domains"]["phone_inference"]["available"])
        self.assertEqual(snap["domains"]["phone_inference"]["status"], "unconnected")
        self.assertFalse(snap["domains"]["mcu_hardware"]["available"])
        self.assertEqual(snap["domains"]["mcu_hardware"]["status"], "unconnected")

        pt1, pt2 = snap["series"]
        self.assertEqual(pt1["index"], 1)
        self.assertEqual(pt2["index"], 2)
        self.assertEqual(pt2["pc_transport"]["dropped_delta"], 3)
        self.assertIsNone(pt2["pc_transport"]["pc_display_fps"])
        self.assertFalse(pt2["phone_inference"]["available"])
        self.assertIsNone(pt2["phone_inference"]["phone_inference_fps"])
        self.assertFalse(pt2["mcu_hardware"]["available"])
        self.assertIsNone(pt2["mcu_hardware"]["commands_sent"])

        svc.stop()
        # 验证持久化文件已落盘
        latest_path = os.path.join(exports_dir(), "perf-series-latest.json")
        self.assertTrue(os.path.isfile(latest_path))
        with open(latest_path, encoding="utf-8") as fh:
            latest = json.load(fh)
        self.assertEqual(len(latest["series"]), 2)

        # 验证 JSON 导出包含真实 time_series 与 domains 且无跨设备时间差字段
        json_path = svc.export("json")
        with open(json_path, encoding="utf-8") as fh:
            exported = json.load(fh)
        self.assertIn("time_series", exported)
        self.assertEqual(len(exported["time_series"]), 2)
        self.assertEqual(exported["power"]["source"], "unsupported")
        self.assertEqual(exported["domains"]["phone_inference"]["status"], "unconnected")
        self.assertEqual(exported["domains"]["mcu_hardware"]["status"], "unconnected")
        # 绝不出现跨设备时钟相减字段
        text_dump = json.dumps(exported)
        self.assertNotIn("e2e_latency", text_dump)


class LowLatencyFramePipelineTest(unittest.TestCase):
    """Web 端低延迟预览管线：帧编码缓存、长轮询 204/即时唤醒、批量 displayed 统计。"""

    def setUp(self):
        from server import app as web_app

        self.tmp = tempfile.mkdtemp(prefix="pvl-lowlat-")
        os.environ["PVL_DATA_DIR"] = self.tmp
        with web_app._services_lock:
            web_app._services.clear()
        self.server = web_app.create_server("127.0.0.1", 0)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        from server import app as web_app
        self.server.shutdown()
        self.server.server_close()
        with web_app._services_lock:
            web_app._services.clear()
        os.environ.pop("PVL_DATA_DIR", None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _raw_request(self, method: str, path: str, body: dict | None = None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            headers = {"Host": f"127.0.0.1:{self.port}"}
            payload = None
            if body is not None:
                payload = json.dumps(body).encode("utf-8")
                headers["Content-Type"] = "application/json"
            conn.request(method, path, body=payload, headers=headers)
            resp = conn.getresponse()
            raw = resp.read()
            return resp.status, dict(resp.getheaders()), raw
        finally:
            conn.close()

    def test_frame_cache_204_wait_and_batch_displayed(self):
        from unittest import mock
        import numpy as np
        from server import app as web_app

        frame1 = np.zeros((48, 64, 3), dtype=np.uint8)
        frame1[:] = (20, 120, 220)
        frame2 = np.zeros((48, 64, 3), dtype=np.uint8)
        frame2[:] = (220, 40, 20)

        class FakeModel:
            def __init__(self):
                self.current = (frame1, 10)
                self.refresh_calls = 0
                self.displayed_calls = 0

            def refresh(self):
                self.refresh_calls += 1

            def get_latest_frame(self):
                return self.current

            def mark_frame_displayed(self):
                self.displayed_calls += 1

            def stop(self):
                pass

        fake_model = FakeModel()
        dev = web_app.services()["device"]
        dev._model = fake_model

        # 1) 同一帧连续请求命中 JPEG 编码缓存，cv2.imencode 仅调用 1 次
        with mock.patch("server.device.cv2.imencode", wraps=__import__("cv2").imencode) as spy:
            st1, h1, b1 = self._raw_request("GET", "/api/vision/frame?quality=76")
            st2, h2, b2 = self._raw_request("GET", "/api/vision/frame?quality=76")
            self.assertEqual(st1, 200)
            self.assertEqual(st2, 200)
            self.assertEqual(b1, b2)
            self.assertTrue(b1.startswith(b"\xff\xd8"))
            self.assertEqual(h1.get("X-Frame-Number"), "10")
            self.assertEqual(h2.get("X-Frame-Number"), "10")
            self.assertEqual(spy.call_count, 1)
        self.assertGreaterEqual(fake_model.refresh_calls, 2)

        # 2) 携带 after=10&v=0&wait=40 且无新帧 → 返回 204 No Content（零流量）
        ver = h1.get("X-Vision-Version")
        st_nc, h_nc, b_nc = self._raw_request(
            "GET", f"/api/vision/frame?quality=76&after=10&v={ver}&wait=40"
        )
        self.assertEqual(st_nc, 204)
        self.assertEqual(b_nc, b"")
        self.assertEqual(h_nc.get("X-Frame-Number"), "10")

        # 3) 切换模式后 vision_version 自增，即使帧号仍为 10 也立刻返回 200 新画面
        dev.set_mode("gray")
        st_mode, h_mode, b_mode = self._raw_request(
            "GET", f"/api/vision/frame?quality=76&after=10&v={ver}&wait=40"
        )
        self.assertEqual(st_mode, 200)
        self.assertNotEqual(h_mode.get("X-Vision-Version"), ver)
        self.assertTrue(b_mode.startswith(b"\xff\xd8"))

        # 4) 新帧到达（帧号 11）立刻返回 200
        fake_model.current = (frame2, 11)
        st_new, h_new, _ = self._raw_request(
            "GET", f"/api/vision/frame?quality=76&after=10&v={h_mode.get('X-Vision-Version')}&wait=40"
        )
        self.assertEqual(st_new, 200)
        self.assertEqual(h_new.get("X-Frame-Number"), "11")

        # 5) 批量上报 displayed 准确累加
        st_d, _, _ = self._raw_request("POST", "/api/vision/displayed", {"count": 6})
        self.assertEqual(st_d, 200)
        self.assertEqual(fake_model.displayed_calls, 6)


if __name__ == "__main__":
    unittest.main()

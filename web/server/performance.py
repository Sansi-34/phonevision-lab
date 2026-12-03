"""
PhoneVision Lab Web — 性能采样服务（只记录真实数据，未接入项标"未采集"）。

职责：按"预热 → 固定时长 → 固定配置"流程采样传输指标，用 pvl_perf 汇总并
导出 CSV / 摘要 / JSON。

为什么这样设计：
  - 复用 pvl_perf.PerfRecord / PerfSampler / export_*：分位数、口径、导出格式
    与桌面客户端完全一致，网页不另造一套统计。
  - 采样值来自 DeviceSession.transport_metrics()，即手机 /ping 自报的采集帧率、
    PC 解析出的接收帧率、前端显示回调累加出的显示帧率。没有真实连接时全部为
    None，界面显示"—（未采集）"，绝不用 0 或示例值填充。
  - 手机推理帧率、推理各阶段耗时、硬件命令耗时、功耗在本服务中无数据来源，
    明确标为"未采集/暂不支持"（pvl_perf 的 power_source 默认就是 unsupported）。
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time

_PC_CLIENT = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "pc-client")
if _PC_CLIENT not in sys.path:
    sys.path.insert(0, _PC_CLIENT)

from .util import ApiError  # noqa: E402


class PerformanceService:
    """一次性能测试的生命周期（含真实时间序列与三域严格隔离）。"""

    _MAX_SERIES_POINTS = 3600

    def __init__(self):
        self._lock = threading.RLock()
        self._record = None
        self._sampler = None
        self._running = False
        self._warmup_seconds = 3.0
        self._duration = 60.0
        self._sample_at = 0.0
        self._end_at = 0.0
        self._latest_transport = None
        self._last_dropped = None
        self._sums = [0.0, 0.0, 0.0]
        self._metric_counts = [0, 0, 0]
        self._count = 0
        self._early_stop = False
        self._series: list[dict] = []

    # ------------------------------------------------------------------

    def start(self, warmup_seconds: float, duration_seconds: float,
              device_session) -> dict:
        if not device_session.is_connected:
            raise ApiError("not_connected",
                           "尚未连接手机：性能测试需要真实推流数据，请先连接设备")
        if warmup_seconds < 0 or duration_seconds <= 0:
            raise ApiError("bad_request", "预热时间不能为负，测试时长必须大于 0")

        from pvl_perf import new_record
        with self._lock:
            if self._running:
                raise ApiError("busy", "已有性能测试在进行中")
            self._record = new_record(client_version="phonevision-lab-web")
            self._record.notes = (
                "网页客户端采样：仅包含手机推流与电脑接收/显示口径；"
                "手机推理、硬件命令与功耗数据未接入。")
            self._sampler = None
            self._warmup_seconds = float(warmup_seconds)
            self._duration = float(duration_seconds)
            now = time.monotonic()
            self._sample_at = now + float(warmup_seconds)
            self._end_at = self._sample_at + float(duration_seconds)
            self._latest_transport = None
            self._last_dropped = None
            self._sums = [0.0, 0.0, 0.0]
            self._metric_counts = [0, 0, 0]
            self._count = 0
            self._early_stop = False
            self._series = []
            self._running = True
        return self.snapshot()

    def stop(self) -> dict:
        with self._lock:
            if not self._running:
                raise ApiError("bad_request", "当前没有进行中的性能测试")
            record = self._record
            if record is not None:
                elapsed = max(0.0, min(self._duration,
                                       time.monotonic() - self._sample_at))
                record.duration_seconds = elapsed
                record.warmup_seconds = self._warmup_seconds
                if self._early_stop:
                    record.notes += f"（提前结束：实际 {elapsed:.0f}s / 计划 {self._duration:.0f}s）"
            self._running = False
            self._persist_series_locked()
        return self.snapshot()

    def tick(self, device_session) -> None:
        """由后台线程周期调用：在采样窗口内累加真实指标并追加时间序列点。"""
        with self._lock:
            if not self._running or self._record is None:
                return
            now = time.monotonic()
            if not (self._sample_at <= now <= self._end_at):
                if now > self._end_at:
                    self._record.duration_seconds = self._duration
                    self._record.warmup_seconds = self._warmup_seconds
                    self._running = False
                    self._persist_series_locked()
                return
            record = self._record
            sample_at = self._sample_at

        try:
            metrics = device_session.transport_metrics()
        except Exception:  # noqa: BLE001 - 取指标失败本次跳过
            return
        phone_fps = metrics.get("phone_capture_fps")
        receive_fps = metrics.get("pc_receive_fps")
        display_fps = metrics.get("pc_display_fps")
        dropped = metrics.get("dropped_frames")
        bandwidth = metrics.get("bandwidth_mbps")
        avg_jpeg = metrics.get("average_jpeg_bytes")
        resolution = metrics.get("resolution")

        if phone_fps is None and receive_fps is None:
            # 没有真实数据：不写入任何数值（保持"未采集"）
            return

        with self._lock:
            self._count += 1
            for index, value in enumerate((phone_fps, receive_fps, display_fps)):
                if value is not None:
                    self._sums[index] += float(value)
                    self._metric_counts[index] += 1
            record.phone_capture_fps = (
                self._sums[0] / self._metric_counts[0]
                if self._metric_counts[0] else 0.0
            )
            record.pc_receive_fps = (
                self._sums[1] / self._metric_counts[1]
                if self._metric_counts[1] else 0.0
            )
            record.pc_display_fps = (
                self._sums[2] / self._metric_counts[2]
                if self._metric_counts[2] else 0.0
            )
            record.transport_available = True
            record.transport_sample_count = self._count

            dropped_delta = None
            if self._last_dropped is not None and dropped is not None:
                dropped_delta = max(0, int(dropped) - int(self._last_dropped))
                record.dropped_frames += dropped_delta
            if dropped is not None:
                self._last_dropped = int(dropped)

            point = {
                "index": self._count,
                "elapsed_seconds": round(max(0.0, now - sample_at), 2),
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                "pc_transport": {
                    "available": True,
                    "phone_capture_fps": (round(float(phone_fps), 2)
                                          if phone_fps is not None else None),
                    "pc_receive_fps": (round(float(receive_fps), 2)
                                       if receive_fps is not None else None),
                    "pc_display_fps": (round(float(display_fps), 2)
                                       if display_fps is not None else None),
                    "dropped_delta": dropped_delta,
                    "dropped_total": int(record.dropped_frames),
                    "bandwidth_mbps": (round(float(bandwidth), 2)
                                       if bandwidth is not None else None),
                    "average_jpeg_bytes": (int(avg_jpeg)
                                           if avg_jpeg is not None else None),
                    "resolution": resolution,
                },
                "phone_inference": {
                    "available": False,
                    "status": "unconnected",
                    "phone_inference_fps": None,
                    "preprocess_ms": None,
                    "model_ms": None,
                    "postprocess_ms": None,
                },
                "mcu_hardware": {
                    "available": False,
                    "status": "unconnected",
                    "commands_sent": None,
                    "commands_executed": None,
                    "command_ack_ms": None,
                },
            }
            self._series.append(point)
            if len(self._series) > self._MAX_SERIES_POINTS:
                self._series = self._series[-self._MAX_SERIES_POINTS:]
            self._latest_transport = point["pc_transport"]
            self._persist_series_locked()

    def _persist_series_locked(self) -> None:
        """将当前真实时间序列原子落盘，便于刷新/排查时核对原始采样轨迹。"""
        if self._record is None:
            return
        try:
            from pvl_paths import exports_dir
            directory = exports_dir()
            os.makedirs(directory, exist_ok=True)
            path = os.path.join(directory, "perf-series-latest.json")
            tmp = f"{path}.tmp"
            payload = {
                "started_at": self._record.started_at,
                "warmup_seconds": self._warmup_seconds,
                "duration_seconds": self._record.duration_seconds,
                "domains": self._domain_status(self._record),
                "series": list(self._series),
            }
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        except OSError:
            pass

    @staticmethod
    def _domain_status(record) -> dict:
        """显式区分电脑端、手机端、MCU 硬件三类指标域与未接入状态。"""
        pc_ok = bool(record is not None and record.transport_available)
        phone_ok = bool(record is not None and record.inference_available)
        mcu_ok = bool(record is not None and record.hardware_available)
        return {
            "pc_transport": {
                "label": "电脑端传输与显示",
                "available": pc_ok,
                "status": "active" if pc_ok else "uncollected",
                "sample_count": int(record.transport_sample_count) if record else 0,
            },
            "phone_inference": {
                "label": "手机端推理",
                "available": phone_ok,
                "status": "active" if phone_ok else "unconnected",
                "note": "尚未接入手机端推理上报（未采集）",
            },
            "mcu_hardware": {
                "label": "MCU 硬件联动",
                "available": mcu_ok,
                "status": "active" if mcu_ok else "unconnected",
                "note": "尚未接入真实 MCU 执行回执（未采集）",
            },
        }

    # ------------------------------------------------------------------

    def snapshot(self) -> dict:
        with self._lock:
            record = self._record
            running = self._running
            warmup, duration = self._warmup_seconds, self._duration
            sample_at, end_at = self._sample_at, self._end_at
            series = list(self._series)
            metric_counts = tuple(self._metric_counts)
        if record is None:
            return {
                "running": False,
                "has_record": False,
                "phase": "idle",
                "elapsed": 0.0,
                "warmup_seconds": warmup,
                "duration_seconds": duration,
                "metrics": None,
                "domains": self._domain_status(None),
                "series": [],
                "exports": [],
            }
        now = time.monotonic()
        if running:
            phase = ("warmup" if now < sample_at else "sampling")
            elapsed = max(0.0, now - sample_at)
        else:
            phase = "finished"
            elapsed = record.duration_seconds or 0.0
        return {
            "running": running,
            "has_record": True,
            "phase": phase,
            "elapsed": round(elapsed, 1),
            "total": round(duration, 1),
            "warmup_seconds": warmup,
            "duration_seconds": duration,
            "metrics": self._metric_view(record, metric_counts),
            "domains": self._domain_status(record),
            "series": series,
            "exports": [],
        }

    @staticmethod
    def _metric_view(record, metric_counts=(0, 0, 0)) -> dict:
        def stage(stats):
            if stats.count == 0:
                return None
            return {
                "mean": round(stats.mean, 3),
                "p50": round(stats.p50, 3),
                "p95": round(stats.p95, 3),
                "count": stats.count,
            }

        has_phone = record.transport_available and metric_counts[0] > 0
        has_recv = record.transport_available and metric_counts[1] > 0
        has_disp = record.transport_available and metric_counts[2] > 0

        return {
            "capture_and_transport": {
                "phone_capture_fps": (round(record.phone_capture_fps, 2)
                                      if has_phone else None),
                "pc_receive_fps": (round(record.pc_receive_fps, 2)
                                   if has_recv else None),
                "pc_display_fps": (round(record.pc_display_fps, 2)
                                   if has_disp else None),
                "dropped_frames": (record.dropped_frames
                                   if record.transport_available else None),
                "sample_count": record.transport_sample_count,
            },
            "inference": {
                "phone_inference_fps": (round(record.phone_inference_fps, 2)
                                        if record.inference_available else None),
                "completed": (record.inference_completed
                              if record.inference_available else None),
                "skipped": (record.inference_skipped
                            if record.inference_available else None),
                "preprocess": stage(record.preprocess),
                "model": stage(record.model),
                "postprocess": stage(record.postprocess),
            },
            "hardware": {
                "commands_sent": (record.commands_sent
                                  if record.hardware_available else None),
                "commands_executed": (record.commands_executed
                                      if record.hardware_available else None),
                "command_ack": stage(record.command_rtt_ms),
            },
            "power": {
                "source": record.power_source,
                "value": record.power_value,
                "note": record.power_note,
            },
            "procedure": {
                "warmup_seconds": record.warmup_seconds,
                "duration_seconds": record.duration_seconds,
                "notes": record.notes,
            },
            "environment": record.to_dict().get("environment", {}),
        }

    # ------------------------------------------------------------------

    def export(self, kind: str) -> str:
        from pvl_perf import export_csv, export_json, export_summary
        from pvl_paths import exports_dir
        with self._lock:
            record = self._record
            series = list(self._series)
        if record is None:
            raise ApiError("bad_request", "还没有可导出的测试记录，请先运行一次性能测试")
        stamp = time.strftime("%Y%m%d-%H%M%S")
        directory = exports_dir()
        path = os.path.join(directory, f"perf-web-{stamp}.{kind}")
        if kind == "csv":
            export_csv(record, path)
        elif kind == "txt":
            export_summary(record, path)
        elif kind == "json":
            export_json(record, path)
            with open(path, encoding="utf-8") as fh:
                payload = json.load(fh)
            payload["domains"] = self._domain_status(record)
            payload["time_series"] = series
            tmp = f"{path}.tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        else:
            raise ApiError("bad_request", f"未知导出格式: {kind}")
        return path

    def has_record(self) -> bool:
        with self._lock:
            return self._record is not None

from __future__ import annotations

import json
import mimetypes
import shutil
from pathlib import Path

from services.pts_service import PTSService


class InspectionService(PTSService):
    def __init__(self, base_dir: Path):
        super().__init__(base_dir)
        self.runner_path = self.base_dir / "services" / "inspection_batch_runner.js"
        self.uploaded_dir = Path("/Users/shulei/Downloads/巡检报告集合-已审核/已上传的文档")
        self.uploaded_dir.mkdir(parents=True, exist_ok=True)

    def run_tasks(self, tasks: list[dict]) -> dict:
        if not tasks:
            raise ValueError("没有可执行的巡检任务。")

        items = []
        for task in tasks:
            encoded_task = dict(task)
            encoded_task["reportFiles"] = [
                {
                    "name": item["name"],
                    "path": item["path"],
                    "mimeType": mimetypes.guess_type(item["name"])[0] or "application/octet-stream",
                }
                for item in task.get("reportFiles", [])
            ]

            config_prefix = "window.__PTS_INSPECTION_CONFIG__ = " + json.dumps(
                {"task": encoded_task}, ensure_ascii=True
            ) + ";\n"
            try:
                raw = self._run_script(
                    config_prefix + self.runner_path.read_text(encoding="utf-8"),
                    timeout_seconds=240,
                )
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                trace = self._read_last_trace()
                items.append(
                    {
                        "ok": False,
                        "manual": False,
                        "row_id": task.get("row_id") or "",
                        "workOrderId": task.get("workOrderId") or "",
                        "workOrderLink": task.get("workOrderLink") or "",
                        "customerName": task.get("customerName") or "",
                        "error": "巡检流程返回内容无法解析",
                        "rawPreview": (raw or "")[:400],
                        "step": trace.get("step") or "",
                        "trace": trace,
                    }
                )
                continue
            except Exception as exc:
                trace = self._read_last_trace()
                items.append(
                    {
                        "ok": False,
                        "manual": False,
                        "row_id": task.get("row_id") or "",
                        "workOrderId": task.get("workOrderId") or "",
                        "workOrderLink": task.get("workOrderLink") or "",
                        "customerName": task.get("customerName") or "",
                        "error": self._normalize_exec_error(exc),
                        "step": trace.get("step") or "",
                        "trace": trace,
                    }
                )
                continue
            if parsed.get("ok") and parsed.get("allExpectedReportsAttached"):
                uploaded_names = set(parsed.get("uploadedReportNames") or [])
                uploaded_files = [
                    item for item in task.get("reportFiles", [])
                    if item.get("name") in uploaded_names
                ]
                self._archive_uploaded_reports(uploaded_files)
            items.append(parsed)

        return {"items": items}

    def _normalize_exec_error(self, exc: Exception) -> str:
        message = str(exc or "").strip()
        if message.startswith("ERR_SCRIPT_TIMEOUT:"):
            return message
        if "timed out" in message.lower():
            return "ERR_SCRIPT_TIMEOUT:240s"
        return message or "巡检执行失败"

    def _read_last_trace(self) -> dict:
        try:
            raw = self._run_script(
                r"""
(function () {
  try {
    var value = localStorage.getItem("__PTS_INSPECTION_TRACE__") || "";
    return value || "{}";
  } catch (e) {
    return JSON.stringify({error: String(e && e.message ? e.message : e)});
  }
})();
""",
                timeout_seconds=12,
            )
            parsed = json.loads(raw or "{}")
            if isinstance(parsed, dict):
                return parsed
            return {"raw": str(parsed)}
        except Exception as exc:
            return {"error": str(exc)}

    def _archive_uploaded_reports(self, report_files: list[dict]) -> None:
        for file_info in report_files:
            source = Path(file_info.get("path") or "")
            if not source.exists() or not source.is_file():
                continue
            # 已经位于归档目录的文件不再重复移动，避免被重命名为 (2)/(3)。
            if self.uploaded_dir in source.parents:
                continue
            target = self._resolve_uploaded_target(source.name)
            shutil.move(str(source), str(target))

    def _resolve_uploaded_target(self, file_name: str) -> Path:
        target = self.uploaded_dir / file_name
        if not target.exists():
            return target

        stem = Path(file_name).stem
        suffix = Path(file_name).suffix
        index = 2
        while True:
            candidate = self.uploaded_dir / f"{stem} ({index}){suffix}"
            if not candidate.exists():
                return candidate
            index += 1

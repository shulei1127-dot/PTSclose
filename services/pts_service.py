from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path


PTS_URL = "https://pts.chaitin.net/return-visit/list"


class PTSService:
    def __init__(self, base_dir: Path):
        self.base_dir = Path(base_dir)
        self.runner_path = self.base_dir / "services" / "pts_batch_runner.js"

    def run_tasks(self, tasks: list[dict]) -> dict:
        if not tasks:
            raise ValueError("没有可执行的任务。")

        config_prefix = "window.__PTS_BATCH_CONFIG__ = " + json.dumps(
            {"tasks": tasks}, ensure_ascii=True
        ) + ";\n"
        raw = self._run_script(config_prefix + self.runner_path.read_text(encoding="utf-8"))

        if not raw:
            raise RuntimeError("PTS 返回了空结果，请确认 Chrome 已登录。")

        try:
            return json.loads(raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"PTS 返回内容无法解析：{raw[:500]}") from exc

    def _run_script(self, script_content: str) -> str:
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as handle:
            handle.write(script_content)
            temp_script = handle.name

        try:
            return self._execute_script(temp_script)
        finally:
            Path(temp_script).unlink(missing_ok=True)

    def _execute_script(self, script_path: str) -> str:
        applescript = f"""
tell application "Google Chrome"
  activate
  if (count of windows) = 0 then
    make new window
  end if
  set URL of active tab of front window to "{PTS_URL}"
  delay 2
  with timeout of 3600 seconds
    set js to read POSIX file "{script_path}"
    return execute active tab of front window javascript js
  end timeout
end tell
"""
        completed = subprocess.run(
            ["osascript", "-e", applescript],
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            raise RuntimeError((completed.stderr or completed.stdout).strip() or "osascript 执行失败")
        return completed.stdout.strip()

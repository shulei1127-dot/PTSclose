from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path


PTS_URL = "https://pts.chaitin.net/return-visit/list"


class PTSService:
    DEFAULT_SCRIPT_TIMEOUT_SECONDS = 300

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

    def _run_script(self, script_content: str, timeout_seconds: int | None = None) -> str:
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as handle:
            handle.write(script_content)
            temp_script = handle.name

        try:
            return self._execute_script(temp_script, timeout_seconds=timeout_seconds)
        finally:
            Path(temp_script).unlink(missing_ok=True)

    def get_session_context(self) -> dict:
        raw = self._run_script(
            r"""
(function () {
  try {
    var xhr = new XMLHttpRequest();
    xhr.open("POST", "/query", false);
    xhr.withCredentials = true;
    xhr.setRequestHeader("content-type", "application/json");
    xhr.send(JSON.stringify({ query: "query { me { id name username } }" }));

    var payload = {};
    try {
      payload = JSON.parse(xhr.responseText || "{}");
    } catch (_e) {
      payload = {};
    }

    var me = (payload.data && payload.data.me) || null;
    var errorText = "";
    if (payload.errors && payload.errors.length) {
      errorText = payload.errors.map(function (item) {
        return item && item.message ? item.message : String(item || "");
      }).join("; ");
    }

    return JSON.stringify({
      ok: !!(me && me.id),
      userId: me ? me.id : "",
      userName: me ? (me.name || "") : "",
      username: me ? (me.username || "") : "",
      host: location.host || "",
      href: location.href || "",
      error: errorText
    });
  } catch (e) {
    return JSON.stringify({
      ok: false,
      userId: "",
      userName: "",
      username: "",
      host: "",
      href: "",
      error: e && e.message ? e.message : String(e)
    });
  }
})();
"""
        )

        if not raw:
            raise RuntimeError("PTS 会话检测返回空结果，请确认 Chrome 已登录 PTS。")

        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"PTS 会话检测结果无法解析：{raw[:500]}") from exc

        if not parsed.get("ok"):
            message = parsed.get("error") or "当前 PTS 会话无效，请确认已登录。"
            raise RuntimeError(message)
        return parsed

    def _execute_script(self, script_path: str, timeout_seconds: int | None = None) -> str:
        applescript = f"""
tell application "Google Chrome"
  activate
  set fallbackWindowIndex to 0
  set targetWindowIndex to 0
  set targetTabIndex to 0

  if (count of windows) > 0 then
    repeat with windowIndex from 1 to count of windows
      if mode of window windowIndex is "normal" then
        if fallbackWindowIndex is 0 then
          set fallbackWindowIndex to windowIndex
        end if
        set tabCount to count of tabs of window windowIndex
        repeat with tabIndex from 1 to tabCount
          if (URL of tab tabIndex of window windowIndex contains "pts.chaitin.net") then
            set targetWindowIndex to windowIndex
            set targetTabIndex to tabIndex
            exit repeat
          end if
        end repeat
        if targetWindowIndex is not 0 then
          exit repeat
        end if
      end if
    end repeat
  end if

  if targetWindowIndex is 0 then
    if fallbackWindowIndex is 0 then
      make new window
      set targetWindowIndex to 1
      set targetTabIndex to active tab index of front window
    else
      set targetWindowIndex to fallbackWindowIndex
      set targetTabIndex to active tab index of window fallbackWindowIndex
    end if
    set URL of tab targetTabIndex of window targetWindowIndex to "{PTS_URL}"
    delay 2
  end if

  set targetWindow to window targetWindowIndex
  set index of targetWindow to 1
  set active tab index of targetWindow to targetTabIndex
  delay 0.2

  with timeout of 3600 seconds
    set js to read POSIX file "{script_path}"
    return execute active tab of targetWindow javascript js
  end timeout
end tell
"""
        try:
            completed = subprocess.run(
                ["osascript", "-e", applescript],
                capture_output=True,
                text=True,
                check=False,
                timeout=int(timeout_seconds or self.DEFAULT_SCRIPT_TIMEOUT_SECONDS),
            )
        except subprocess.TimeoutExpired as exc:
            seconds = int(timeout_seconds or self.DEFAULT_SCRIPT_TIMEOUT_SECONDS)
            raise RuntimeError(f"ERR_SCRIPT_TIMEOUT:{seconds}s") from exc
        if completed.returncode != 0:
            raise RuntimeError((completed.stderr or completed.stdout).strip() or "osascript 执行失败")
        return completed.stdout.strip()

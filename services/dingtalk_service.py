from __future__ import annotations

import datetime as dt
import json
import subprocess
import tempfile
import time
import urllib.parse
from pathlib import Path
from zoneinfo import ZoneInfo

import browser_cookie3
import requests


INSPECTION_FIELDS = {
    "month": "01ZM8y7",
    "work_order": "3y6GgZx",
    "customer_name": "mHe1U1b",
    "product_name": "etNirF0",
    "owner_name": "EiZExf0",
    "appointment_note": "nfk0vvn",
    "completion_flag": "gCf7Ogd",
    "closure_time": "lH1p1cT",
    "liaison_method": "gyFcljH",
    "service_mode": "IhF5YEz",
    "contact_name": "LrNDUhi",
    "contact_phone": "OGBM9uX",
    "contact_email": "E9t6fjb",
}

INSPECTION_VALUE_LABELS = {
    INSPECTION_FIELDS["liaison_method"]: {
        "OnYhWK7ztO": "企微群",
    },
    INSPECTION_FIELDS["service_mode"]: {
        "UV5qDgoohp": "现场",
        "D1EAdVaJJj": "远程",
        "SUvl9ENzx1": "电话",
    },
}

# 巡检台账当前业务口径:
# 1. 只取当月记录
# 2. 只取“巡检是否完成”这一列为完成态的记录
# 3. 当前舒磊闭环队列实际落在陈丽铧 / 舒磊这两类执行行上
INSPECTION_ALLOWED_OWNER_NAMES = {"陈丽铧", "舒磊"}
INSPECTION_COMPLETED_FLAG = "mXXBBYE0Vu"


class DingTalkService:
    def __init__(self, base_dir: Path):
        self.base_dir = Path(base_dir)
        self.runner_path = self.base_dir / "services" / "dingtalk_runner.js"

    def import_rows(self, source: dict, workflow: str) -> dict:
        if workflow == "inspection":
            return self._import_inspection_rows(source)

        match_fragments = source.get("match_fragments") or []
        if not match_fragments:
            raise ValueError("缺少钉钉文档匹配标识。")

        config_prefix = "window.__DINGTALK_IMPORT_CONFIG__ = " + json.dumps(
            {"workflow": workflow, "sourceId": source.get("id", "")},
            ensure_ascii=True,
        ) + ";\n"
        last_error = None
        for attempt in range(3):
            raw = self._run_script(
                source.get("label") or "钉钉文档",
                match_fragments,
                source.get("title_fragments") or [],
                config_prefix + self.runner_path.read_text(encoding="utf-8"),
                delay_seconds=6 + attempt * 4,
            )
            if not raw:
                last_error = RuntimeError("钉钉文档没有返回数据，请确认 Chrome 已登录且文档可打开。")
                time.sleep(1)
                continue

            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError as exc:
                raise RuntimeError(f"钉钉文档返回内容无法解析：{raw[:500]}") from exc

            if parsed.get("ok"):
                return parsed

            if str(parsed.get("errorCode") or "").upper() == "NO_HEADERS" and attempt < 2:
                last_error = RuntimeError(self._format_error(parsed))
                time.sleep(1.2 + attempt * 0.8)
                continue

            raise RuntimeError(self._format_error(parsed))

        raise last_error or RuntimeError("读取钉钉文档失败。")

    def _format_error(self, parsed: dict) -> str:
        error_code = str(parsed.get("errorCode") or "").strip().upper()
        details = parsed.get("details") or {}

        if error_code == "NO_HEADERS":
            grid_cell_count = details.get("gridCellCount") or 0
            if grid_cell_count:
                return "钉钉文档已经打开，但当前表格还没稳定加载完成。请停留在数据表视图后重试一次。"
            return "没有识别到钉钉表格表头，请确认文档已打开且当前是数据表视图。"

        if error_code == "RUNNER_ERROR":
            return f"钉钉文档读取脚本执行失败：{parsed.get('error') or '未知错误'}"

        message = parsed.get("error")
        if message:
            return str(message)
        return "读取钉钉文档失败。"

    def _import_inspection_rows(self, source: dict) -> dict:
        iframe_url = source.get("iframe_url") or ""
        if not iframe_url:
            raise ValueError("巡检钉钉文档缺少 iframe 配置，无法直接读取。")

        parsed_url = urllib.parse.urlparse(iframe_url)
        query = urllib.parse.parse_qs(parsed_url.query)
        sheet_id = (query.get("sheetId") or [""])[0]
        doc_key = (query.get("docKey") or [""])[0]
        dentry_key = (query.get("dentryKey") or [""])[0]
        if not sheet_id or not doc_key or not dentry_key:
            raise ValueError("巡检钉钉文档缺少 sheetId/docKey/dentryKey，无法直接读取。")

        binary = self._fetch_sheet_binary(sheet_id=sheet_id, doc_key=doc_key, dentry_key=dentry_key)
        rows = self._parse_inspection_binary(binary)
        current_month_ms = self._current_month_start_ms()
        filtered_rows = [
            row
            for row in rows
            if row.get("__month_ms") == current_month_ms
            and row.get("__completion_flag") == INSPECTION_COMPLETED_FLAG
            and row.get("__owner_name") in INSPECTION_ALLOWED_OWNER_NAMES
        ]

        filtered_rows.sort(
            key=lambda item: (
                item.get("工单计划完成时间") or "",
                item.get("公司名称") or "",
                item.get("工单 ID") or "",
            )
        )

        row_indexes = list(range(1, len(filtered_rows) + 1))
        return {
            "ok": True,
            "title": source.get("label") or "巡检钉钉文档",
            "headers": [
                "工单 ID",
                "公司名称",
                "产品名称",
                "工单计划完成时间",
                "巡检是否完成",
                "执行人",
                "预约备注",
                "建联方式",
                "服务方式",
                "客户联系人",
                "电话",
                "客户邮箱",
            ],
            "rows": filtered_rows,
            "rowIndexes": row_indexes,
            "rowRange": {
                "start": row_indexes[0] if row_indexes else 0,
                "end": row_indexes[-1] if row_indexes else 0,
            },
            "workflow": "inspection",
            "sourceId": source.get("id") or "",
        }

    def _fetch_sheet_binary(self, sheet_id: str, doc_key: str, dentry_key: str) -> bytes:
        try:
            cookies = browser_cookie3.chrome()
        except Exception as exc:
            raise RuntimeError("读取本机 Chrome 钉钉登录态失败，请确认 Chrome 已登录钉钉文档。") from exc

        session = requests.Session()
        session.cookies.update(cookies)
        headers = {
            "User-Agent": "Mozilla/5.0",
            "Referer": "https://alidocs.dingtalk.com/",
        }
        token_response = session.get(
            "https://alidocs.dingtalk.com/core/api/accessToken",
            headers=headers,
            timeout=30,
        )
        token_response.raise_for_status()
        token_data = token_response.json()
        token = token_data.get("data") or token_data.get("token")
        if not token:
            raise RuntimeError("没有拿到钉钉访问令牌，请确认当前浏览器登录态有效。")

        binary_response = session.get(
            f"https://alidocs.dingtalk.com/nt/api/sheets/{sheet_id}/records/binary/parallelV2",
            params={"version": 17, "sheetType": "", "limit": 2001},
            headers={
                **headers,
                "A-TOKEN": str(token),
                "A-DOC-KEY": doc_key,
                "A-DENTRY-KEY": dentry_key,
            },
            timeout=60,
        )
        binary_response.raise_for_status()
        if not binary_response.content:
            raise RuntimeError("钉钉返回了空数据，请稍后再试。")
        return binary_response.content

    def _parse_inspection_binary(self, payload: bytes) -> list[dict]:
        row_pattern = rb"\n\n([A-Za-z0-9]{10})\x12"
        row_positions = [match.start() for match in __import__("re").finditer(row_pattern, payload)]
        rows: list[dict] = []
        for index, start in enumerate(row_positions):
            end = row_positions[index + 1] if index + 1 < len(row_positions) else len(payload)
            parsed_row = self._parse_binary_row(payload[start:end])
            normalized = self._normalize_inspection_row(parsed_row)
            if normalized.get("工单 ID") and normalized.get("公司名称"):
                rows.append(normalized)
        return rows

    def _parse_binary_row(self, chunk: bytes) -> dict:
        row_id = ""
        cells: dict[str, dict] = {}
        for field, wire_type, value in self._parse_fields(chunk):
            if field == 1 and wire_type == 2 and not row_id:
                row_id = self._safe_decode(value)
            elif field == 2 and wire_type == 2:
                field_id = ""
                inner_value: dict | None = None
                for cell_field, cell_wire, cell_value in self._parse_fields(value):
                    if cell_field == 5 and cell_wire == 2:
                        field_id = self._safe_decode(cell_value)
                    elif cell_field == 3 and cell_wire == 2:
                        inner_value = self._decode_inner_value(cell_value)
                if field_id:
                    normalized_inner = inner_value or {"kind": None, "text": "", "json": None, "number": None}
                    normalized_inner["field_id"] = field_id
                    cells[field_id] = normalized_inner
        return {"row_id": row_id, "cells": cells}

    def _normalize_inspection_row(self, parsed_row: dict) -> dict:
        cells = parsed_row.get("cells") or {}
        month_ms = self._cell_number(cells.get(INSPECTION_FIELDS["month"]))
        work_order_link = self._cell_display(cells.get(INSPECTION_FIELDS["work_order"]))
        customer_name = self._cell_display(cells.get(INSPECTION_FIELDS["customer_name"]))
        product_name = self._cell_display(cells.get(INSPECTION_FIELDS["product_name"]))
        owner_name = self._cell_display(cells.get(INSPECTION_FIELDS["owner_name"]))
        appointment_note = self._cell_display(cells.get(INSPECTION_FIELDS["appointment_note"]))
        completion_flag = self._cell_key(cells.get(INSPECTION_FIELDS["completion_flag"]))
        closure_time = self._cell_display(cells.get(INSPECTION_FIELDS["closure_time"]))
        liaison_method = self._cell_display(cells.get(INSPECTION_FIELDS["liaison_method"]))
        service_mode = self._cell_display(cells.get(INSPECTION_FIELDS["service_mode"]))
        contact_name = self._cell_display(cells.get(INSPECTION_FIELDS["contact_name"]))
        contact_phone = self._cell_display(cells.get(INSPECTION_FIELDS["contact_phone"]))
        contact_email = self._cell_display(cells.get(INSPECTION_FIELDS["contact_email"]))

        return {
            "__row_id": parsed_row.get("row_id") or "",
            "__month_ms": month_ms,
            "__completion_flag": completion_flag,
            "__owner_name": owner_name,
            "工单 ID": work_order_link,
            "公司名称": customer_name,
            "产品名称": product_name,
            "工单计划完成时间": closure_time,
            "巡检是否完成": "是" if completion_flag == INSPECTION_COMPLETED_FLAG else "",
            "执行人": owner_name,
            "预约备注": appointment_note,
            "建联方式": liaison_method,
            "服务方式": service_mode,
            "客户联系人": contact_name,
            "电话": contact_phone,
            "客户邮箱": contact_email,
        }

    def _current_month_start_ms(self) -> int:
        today = dt.date.today()
        first_day = today.replace(day=1)
        first_day_dt = dt.datetime.combine(first_day, dt.time.min, tzinfo=ZoneInfo("Asia/Shanghai"))
        return int(first_day_dt.timestamp() * 1000)

    def _cell_key(self, value: dict | None):
        if not value:
            return ""
        json_value = value.get("json")
        if isinstance(json_value, dict):
            return json_value.get("identifier") or json_value.get("sequence") or ""
        return value.get("text") or value.get("number") or ""

    def _cell_display(self, value: dict | None) -> str:
        if not value:
            return ""
        json_value = value.get("json")
        if isinstance(json_value, dict):
            label_map = INSPECTION_VALUE_LABELS.get(value.get("field_id"), {})
            identifier = json_value.get("identifier") or ""
            sequence = json_value.get("sequence") or ""
            return label_map.get(identifier) or label_map.get(sequence) or sequence or identifier
        number = value.get("number")
        if number is not None:
            return str(number)
        return value.get("text") or ""

    def _cell_number(self, value: dict | None) -> int | None:
        if not value:
            return None
        number = value.get("number")
        if isinstance(number, int):
            return number
        try:
            return int(number) if number is not None else None
        except (TypeError, ValueError):
            return None

    def _decode_inner_value(self, buffer: bytes) -> dict:
        kind = None
        result = {"kind": None, "text": "", "json": None, "number": None}
        for field, wire_type, value in self._parse_fields(buffer):
            if field == 1 and wire_type == 0:
                kind = value
                result["kind"] = kind
            elif field == 2 and wire_type == 2:
                decoded = self._safe_decode(value)
                if kind == 6:
                    try:
                        result["json"] = json.loads(decoded) if decoded else None
                    except json.JSONDecodeError:
                        result["json"] = decoded
                else:
                    result["text"] = decoded
            elif field == 3 and wire_type == 0:
                result["number"] = value
        return result

    def _parse_fields(self, buffer: bytes) -> list[tuple[int, int, object]]:
        index = 0
        fields: list[tuple[int, int, object]] = []
        while index < len(buffer):
            key, index = self._read_varint(buffer, index)
            field_number = key >> 3
            wire_type = key & 7
            if wire_type == 0:
                value, index = self._read_varint(buffer, index)
            elif wire_type == 1:
                value = buffer[index:index + 8]
                index += 8
            elif wire_type == 2:
                length, index = self._read_varint(buffer, index)
                value = buffer[index:index + length]
                index += length
            elif wire_type == 5:
                value = buffer[index:index + 4]
                index += 4
            else:
                raise RuntimeError(f"钉钉二进制解析失败：不支持的 wire type {wire_type}。")
            fields.append((field_number, wire_type, value))
        return fields

    def _read_varint(self, buffer: bytes, index: int) -> tuple[int, int]:
        shift = 0
        result = 0
        while True:
            current = buffer[index]
            index += 1
            result |= (current & 0x7F) << shift
            if not current & 0x80:
                return result, index
            shift += 7

    @staticmethod
    def _safe_decode(value: bytes) -> str:
        try:
            return value.decode("utf-8")
        except UnicodeDecodeError:
            return value.decode("utf-8", errors="ignore")

    def _run_script(
        self,
        label: str,
        match_fragments: list[str],
        title_fragments: list[str],
        script_content: str,
        delay_seconds: int = 6,
    ) -> str:
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as handle:
            handle.write(script_content)
            temp_script = handle.name

        try:
            valid_fragments = [fragment.replace('"', '\\"') for fragment in match_fragments if fragment]
            fragment_list = "{" + ", ".join(f'"{fragment}"' for fragment in valid_fragments) + "}"
            valid_titles = [fragment.replace('"', '\\"') for fragment in title_fragments if fragment]
            title_list = "{" + ", ".join(f'"{fragment}"' for fragment in valid_titles) + "}"
            applescript = f"""
tell application "Google Chrome"
  activate
  if (count of windows) = 0 then
    make new window
  end if
  set foundTab to missing value
  set targetFragments to {fragment_list}
  set targetTitles to {title_list}
  repeat with windowIndex from 1 to count of windows
    set theWindow to window windowIndex
    set tabCount to count of tabs of theWindow
    repeat with tabIndex from 1 to tabCount
      set theTab to tab tabIndex of theWindow
      set tabURL to URL of theTab
      set tabTitle to title of theTab
      repeat with fragmentValue in targetFragments
        if tabURL contains (contents of fragmentValue) then
          set index of theWindow to 1
          set active tab index of theWindow to tabIndex
          set foundTab to theTab
          exit repeat
        end if
      end repeat
      if foundTab is missing value then
        repeat with titleValue in targetTitles
          if tabTitle contains (contents of titleValue) then
            set index of theWindow to 1
            set active tab index of theWindow to tabIndex
            set foundTab to theTab
            exit repeat
          end if
        end repeat
      end if
      if foundTab is not missing value then
        exit repeat
      end if
    end repeat
    if foundTab is not missing value then exit repeat
  end repeat
  if foundTab is missing value then error "TAB_NOT_FOUND"
  delay {max(1, int(delay_seconds))}
  set js to read POSIX file "{temp_script}"
  return execute active tab of front window javascript js
end tell
"""
            completed = subprocess.run(
                ["osascript", "-e", applescript],
                capture_output=True,
                text=True,
                check=False,
            )
            if completed.returncode != 0:
                raw_error = (completed.stderr or completed.stdout).strip() or "osascript 执行失败"
                if "TAB_NOT_FOUND" in raw_error:
                    raise RuntimeError(f"请先在 Chrome 打开“{label}”对应标签页。")
                raise RuntimeError(raw_error)
            return completed.stdout.strip()
        finally:
            Path(temp_script).unlink(missing_ok=True)

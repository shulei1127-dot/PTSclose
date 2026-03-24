from __future__ import annotations

import re
from pathlib import Path

from openpyxl import load_workbook


PTS_LINK_RE = re.compile(r"https://pts\.chaitin\.net/project/[0-9a-f]{24}#base", re.IGNORECASE)
WORK_ORDER_LINK_RE = re.compile(r"https://pts\.chaitin\.net/[^\s]*[0-9a-f]{24}[^\s]*", re.IGNORECASE)
DELIVERY_ID_RE = re.compile(r"\b[0-9a-f]{24}\b", re.IGNORECASE)

LINK_HEADERS = ("pts", "链接", "url", "地址")
ID_HEADERS = ("交付id", "deliveryid", "delivery_id", "项目id")
CUSTOMER_HEADERS = ("客户", "企业", "公司")
CONTACT_HEADERS = ("联系人", "使用人", "客户侧", "对接人")
WORK_ORDER_HEADERS = ("工单链接", "巡检工单", "工单地址", "工单url", "inspection")
INSPECTION_DONE_HEADERS = ("巡检是否完成", "巡检完成", "是否完成", "完成状态", "是否已完成")


def normalize_header(value: str) -> str:
    return re.sub(r"\s+", "", (value or "").strip().lower())


def parse_workbook(file_path: str | Path) -> dict:
    workbook = load_workbook(filename=file_path, data_only=True)
    all_rows = []
    sheet_summaries = []

    for sheet in workbook.worksheets:
        rows = list(sheet.iter_rows(values_only=True))
        header_index = _find_header_row(rows)
        if header_index is None:
            sheet_summaries.append(
                {
                    "sheet_name": sheet.title,
                    "row_count": 0,
                    "usable": False,
                    "message": "没有识别到表头。",
                }
            )
            continue

        headers = [str(cell).strip() if cell is not None else "" for cell in rows[header_index]]
        for row_offset, values in enumerate(rows[header_index + 1 :], start=header_index + 2):
            if not any(value not in (None, "") for value in values):
                continue

            row_map = {
                headers[index]: ("" if index >= len(values) or values[index] is None else str(values[index]).strip())
                for index in range(len(headers))
            }
            extracted = _extract_row(row_map)
            all_rows.append(
                {
                    "id": f"{sheet.title}:{row_offset}",
                    "sheet_name": sheet.title,
                    "row_number": row_offset,
                    "raw": row_map,
                    **extracted,
                }
            )

        sheet_summaries.append(
            {
                "sheet_name": sheet.title,
                "row_count": len([row for row in all_rows if row["sheet_name"] == sheet.title]),
                "usable": True,
                "message": "",
            }
        )

    return {
        "rows": all_rows,
        "sheets": sheet_summaries,
        "summary": {
            "total_rows": len(all_rows),
            "recognized_links": len([row for row in all_rows if row["pts_link"]]),
            "recognized_ids": len([row for row in all_rows if row["delivery_id"]]),
            "recognized_work_orders": len([row for row in all_rows if row["work_order_link"]]),
            "inspection_ready_rows": len([row for row in all_rows if row["inspection_valid"]]),
        },
    }


def _find_header_row(rows: list[tuple]) -> int | None:
    for index, row in enumerate(rows[:10]):
        normalized = [normalize_header(str(cell)) if cell is not None else "" for cell in row]
        if not any(normalized):
            continue
        if any(any(keyword in cell for keyword in LINK_HEADERS + ID_HEADERS + CUSTOMER_HEADERS + CONTACT_HEADERS) for cell in normalized):
            return index
    for index, row in enumerate(rows[:10]):
        if any(cell not in (None, "") for cell in row):
            return index
    return None


def _extract_row(row_map: dict[str, str]) -> dict:
    pts_link = ""
    delivery_id = ""
    customer_name = ""
    preferred_contact_name = ""
    work_order_link = ""
    work_order_id = ""
    inspection_done_raw = ""

    for header, value in row_map.items():
        normalized = normalize_header(header)
        if not value:
            continue

        if not pts_link and any(keyword in normalized for keyword in LINK_HEADERS):
            pts_link = _extract_link(value)
        if not delivery_id and any(keyword in normalized for keyword in ID_HEADERS):
            delivery_id = _extract_delivery_id(value)
        if not customer_name and any(keyword in normalized for keyword in CUSTOMER_HEADERS):
            customer_name = value
        if not preferred_contact_name and any(keyword in normalized for keyword in CONTACT_HEADERS):
            preferred_contact_name = value
        if not work_order_link and any(keyword in normalized for keyword in WORK_ORDER_HEADERS):
            work_order_link = _extract_work_order_link(value)
        if not inspection_done_raw and any(keyword in normalized for keyword in INSPECTION_DONE_HEADERS):
            inspection_done_raw = value

    if not pts_link or not delivery_id:
        for value in row_map.values():
            if not pts_link:
                pts_link = _extract_link(value)
            if not delivery_id:
                delivery_id = _extract_delivery_id(value)

    if work_order_link:
        work_order_id = _extract_delivery_id(work_order_link)

    inspection_done = _parse_yesno(inspection_done_raw)
    visit_valid = bool(pts_link or delivery_id)
    inspection_valid = bool(work_order_link and work_order_id and inspection_done)

    return {
        "pts_link": pts_link,
        "delivery_id": delivery_id,
        "customer_name": customer_name,
        "preferred_contact_name": preferred_contact_name,
        "work_order_link": work_order_link,
        "work_order_id": work_order_id,
        "inspection_done_raw": inspection_done_raw,
        "inspection_done": inspection_done,
        "visit_valid": visit_valid,
        "inspection_valid": inspection_valid,
        "valid": visit_valid,
    }


def _extract_link(value: str) -> str:
    match = PTS_LINK_RE.search(value or "")
    return match.group(0) if match else ""


def _extract_delivery_id(value: str) -> str:
    if not value:
        return ""
    link_match = re.search(r"/project/([0-9a-f]{24})", value, re.IGNORECASE)
    if link_match:
        return link_match.group(1)
    match = DELIVERY_ID_RE.search(value)
    return match.group(0) if match else ""


def _extract_work_order_link(value: str) -> str:
    match = WORK_ORDER_LINK_RE.search(value or "")
    return match.group(0) if match else ""


def _parse_yesno(value: str) -> bool:
    normalized = normalize_header(value)
    return normalized in {"是", "y", "yes", "true", "已完成", "完成"} or normalized.startswith("是")

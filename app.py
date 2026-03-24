from __future__ import annotations

import json
import re
import uuid
from pathlib import Path

from flask import Flask, jsonify, render_template, request

from services.dingtalk_service import DingTalkService
from services.excel_parser import parse_workbook
from services.inspection_service import InspectionService
from services.proactive_visit_service import ProactiveVisitService
from services.pts_service import PTSService
from services.report_matcher import REPORT_ROOT, ReportMatcher


BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = Flask(__name__)
app.config["JSON_AS_ASCII"] = False

UPLOAD_CACHE: dict[str, dict] = {}
REPORT_MATCHER = ReportMatcher(REPORT_ROOT)

VISIT_PRESETS = {
    "delivery": {
        "label": "交付满意度评价",
        "feedback": "\n".join(
            [
                "产品是否稳定运行：是",
                "交付满意度：满意",
                "交付其他建议：无",
                "售后服务规划：常规",
                "售后其他建议：无",
            ]
        ),
    },
    "client": {
        "label": "客户满意度调研",
        "feedback": "\n".join(
            [
                "产品是否稳定运行：是",
                "售后服务规划：常规",
                "售后其他建议：无",
            ]
        ),
    },
}

WORKFLOW_PRESETS = {
    "visit": {
        "label": "回访闭环",
        "description": "创建回访工单，处理并完成回访。",
    },
    "inspection": {
        "label": "巡检闭环",
        "description": "指定工单负责人、上传巡检报告并推进到审核阶段。",
    },
    "proactive": {
        "label": "超半年主动回访",
        "description": "根据钉钉主动回访台账创建客户满意度调研工单，并按备注自动闭环。",
    },
}

DINGTALK_SOURCES = {
    "visit": {
        "id": "visit_doc",
        "label": "回访钉钉文档",
        "page_url": "https://alidocs.dingtalk.com/i/nodes/o14dA3GK8g5LavPaT7dDQqoxV9ekBD76?iframeQuery=entrance%3Ddata%26sheetId%3DIgz9TVd%26viewId%3DAKOehLK&rnd=0.5721070284996064",
        "iframe_url": "https://alidocs.dingtalk.com/iframe/notable?dt_editor_toolbar=true&biz_ver=10&docId=4j6OJ5jPAGa8eq3p&from=dingnote&dd_user_keyboard=false&dd_full_screen=true&utm_scene=person_space&mainsiteOrigin=mainsite&workspaceId=lPDmrjEgQVYr3mxd&docKey=4j6OJ5jPAGa8eq3p&dentryKey=dYjLwGnPZcmxBbeB&utm_source=portal&utm_medium=portal_space_file_tree&channelId=wiki-notable-iframe&disableGuide=false&entrance=data&sheetId=Igz9TVd&viewId=AKOehLK&scene=cloudSpace",
        "match_fragments": ["o14dA3GK8g5LavPaT7dDQqoxV9ekBD76", "docId=4j6OJ5jPAGa8eq3p"],
        "read_only": True,
    },
    "inspection": {
        "id": "inspection_doc",
        "label": "巡检钉钉文档",
        "page_url": "https://alidocs.dingtalk.com/i/nodes/QOG9lyrgJP3gRn7RSXw4yo1eVzN67Mw4?iframeQuery=entrance%3Ddata%26sheetId%3DhERWDMS%26viewId%3DqvGDAH2",
        "iframe_url": "https://alidocs.dingtalk.com/iframe/notable?dt_editor_toolbar=true&biz_ver=10&docId=Lk3lbmbmGPP8QOm9&from=dingnote&dd_user_keyboard=false&dd_full_screen=true&utm_scene=person_space&mainsiteOrigin=mainsite&workspaceId=lPDmrjEgQVYr3mxd&docKey=Lk3lbmbmGPP8QOm9&dentryKey=pAABZWYJ5TAeaqra&utm_source=portal&utm_medium=portal_space_file_tree&channelId=wiki-notable-iframe&disableGuide=false&entrance=data&sheetId=hERWDMS&viewId=qvGDAH2&scene=cloudSpace",
        "match_fragments": ["sheetId=hERWDMS", "viewId=qvGDAH2", "docId=Lk3lbmbmGPP8QOm9", "QOG9lyrgJP3gRn7RSXw4yo1eVzN67Mw4", "增值服务进度明细"],
        "title_fragments": ["增值服务进度明细"],
        "read_only": True,
        "infer_inspection_done": True,
        "assume_executor": "舒磊",
        "current_view_only": False,
        "current_view_hint": "系统会直接读取巡检钉钉台账的实时底层数据，并按当前闭环口径自动筛出本月待处理巡检工单。",
    },
    "proactive": {
        "id": "proactive_doc",
        "label": "超半年主动回访钉钉文档",
        "page_url": "https://alidocs.dingtalk.com/i/nodes/KGZLxjv9VG37XNDXS45epDXYV6EDybno?corpId=ding56395822e2c6d50035c2f4657eb6378f&iframeQuery=entrance%3Ddata%26sheetId%3DZ991EZV%26viewId%3Df20Z2ZJ&sideCollapsed=true",
        "iframe_url": "https://alidocs.dingtalk.com/iframe/notable?dt_editor_toolbar=true&biz_ver=10&docId=J9LnW6jQKp6yelvD&from=dingnote&dd_user_keyboard=false&dd_full_screen=true&utm_scene=person_space&mainsiteOrigin=mainsite&workspaceId=lPDmrjEgQVYr3mxd&docKey=J9LnW6jQKp6yelvD&dentryKey=pkEZPjVb9HGZX53X&utm_source=portal&utm_medium=portal_space_file_tree&channelId=wiki-notable-iframe&disableGuide=false&entrance=data&sheetId=Z991EZV&viewId=f20Z2ZJ&scene=cloudSpace",
        "match_fragments": ["KGZLxjv9VG37XNDXS45epDXYV6EDybno", "docId=J9LnW6jQKp6yelvD"],
        "read_only": True,
    },
}

INSPECTION_REQUIRED_HEADERS = {"工单 ID", "公司名称"}


def _json_error(message: str, status: int = 400):
    return jsonify({"ok": False, "error": message}), status


@app.get("/")
def index():
    return render_template(
        "index.html",
        presets=VISIT_PRESETS,
        workflows=WORKFLOW_PRESETS,
        report_root=str(REPORT_ROOT),
        dingtalk_sources=DINGTALK_SOURCES,
    )


@app.get("/api/presets")
def presets():
    return jsonify(
        {
            "ok": True,
            "presets": VISIT_PRESETS,
            "workflows": WORKFLOW_PRESETS,
            "dingtalk_sources": DINGTALK_SOURCES,
        }
    )


@app.post("/api/upload")
def upload_excel():
    file = request.files.get("file")
    if not file:
        return _json_error("请先选择一个 Excel 文件。")

    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".xlsx", ".xlsm", ".xltx", ".xltm"}:
        return _json_error("目前只支持 .xlsx / .xlsm 格式。")

    upload_id = uuid.uuid4().hex
    file_path = UPLOAD_DIR / f"{upload_id}{suffix}"
    file.save(file_path)

    parsed = parse_workbook(file_path)
    _enrich_rows(parsed["rows"])
    UPLOAD_CACHE[upload_id] = {
        "file_path": str(file_path),
        "file_name": file.filename,
        "parsed": parsed,
    }

    return jsonify(
        {
            "ok": True,
            "upload_id": upload_id,
            "file_name": file.filename,
            "rows": parsed["rows"],
            "sheets": parsed["sheets"],
            "summary": parsed["summary"],
        }
    )


@app.post("/api/dingtalk/sync")
def sync_dingtalk():
    payload = request.get_json(silent=True) or {}
    workflow = payload.get("workflow") or "visit"
    source = DINGTALK_SOURCES.get(workflow)
    if workflow not in WORKFLOW_PRESETS or not source:
        return _json_error("当前工作流没有可用的钉钉文档配置。")

    try:
        parsed = DingTalkService(BASE_DIR).import_rows(source, workflow)
    except Exception as exc:
        return _json_error(f"读取钉钉文档失败：{exc}", status=500)

    sheet_name = _clean_dingtalk_title(parsed.get("title") or source["label"])
    rows = _build_dingtalk_rows(workflow, parsed.get("rows") or [], source, sheet_name)
    _enrich_rows(rows)

    upload_id = uuid.uuid4().hex
    summary = {
        "total_rows": len(rows),
        "recognized_links": len([row for row in rows if row["pts_link"]]),
        "recognized_ids": len([row for row in rows if row["delivery_id"]]),
        "recognized_work_orders": len([row for row in rows if row["work_order_link"]]),
        "inspection_ready_rows": len([row for row in rows if row["inspection_valid"]]),
        "recognized_product_links": len([row for row in rows if row.get("product_link")]),
        "proactive_ready_rows": len([row for row in rows if row.get("proactive_valid")]),
        "proactive_manual_rows": len([row for row in rows if row.get("proactive_manual_only")]),
        "captured_headers": parsed.get("headers") or [],
        "captured_header_count": len(parsed.get("headers") or []),
        "captured_row_indexes": parsed.get("rowIndexes") or [],
        "captured_row_range": parsed.get("rowRange") or {},
    }
    if workflow == "inspection":
        captured_headers = set(summary["captured_headers"])
        missing_headers = sorted(INSPECTION_REQUIRED_HEADERS - captured_headers)
        summary["inspection_missing_required_headers"] = missing_headers
        summary["inspection_layout_complete"] = not missing_headers
    sheets = [
        {
            "sheet_name": sheet_name,
            "row_count": len(rows),
            "usable": True,
            "message": "只读同步自钉钉文档当前视图。",
        }
    ]

    UPLOAD_CACHE[upload_id] = {
        "file_path": "",
        "file_name": source["label"],
        "parsed": {"rows": rows, "sheets": sheets, "summary": summary},
        "source_type": "dingtalk",
        "source_meta": source,
    }

    return jsonify(
        {
            "ok": True,
            "upload_id": upload_id,
            "file_name": source["label"],
            "rows": rows,
            "sheets": sheets,
            "summary": summary,
            "source_type": "dingtalk",
            "source_label": source["label"],
        }
    )


@app.post("/api/process")
def process_rows():
    payload = request.get_json(silent=True) or {}
    upload_id = payload.get("upload_id")
    workflow = payload.get("workflow") or "visit"
    row_configs = payload.get("rows") or []

    if not upload_id or upload_id not in UPLOAD_CACHE:
        return _json_error("上传记录不存在，请重新上传 Excel。")
    if not row_configs:
        return _json_error("请至少选择一行要处理的数据。")
    if workflow not in WORKFLOW_PRESETS:
        return _json_error("工作流类型无效。")

    cached = UPLOAD_CACHE[upload_id]["parsed"]
    rows_by_id = {row["id"]: row for row in cached["rows"]}

    if workflow == "visit":
        tasks, skipped = _build_visit_tasks(row_configs, rows_by_id)
        if not tasks:
            return _json_error("没有可处理的有效行。")

        service = PTSService(BASE_DIR)
    elif workflow == "inspection":
        tasks, skipped = _build_inspection_tasks(row_configs, rows_by_id)
        if not tasks:
            return _json_error("没有可处理的巡检工单。")

        service = InspectionService(BASE_DIR)
    else:
        tasks, skipped = _build_proactive_tasks(row_configs, rows_by_id)
        if not tasks:
            return _json_error("没有可处理的主动回访工单。")

        service = ProactiveVisitService(BASE_DIR)

    try:
        result = service.run_tasks(tasks)
    except Exception as exc:
        return _json_error(f"执行 PTS 流程失败：{exc}", status=500)

    if result.get("fatal"):
        return _json_error(f"执行 PTS 流程失败：{result['fatal']}", status=500)

    result["skipped"] = skipped
    return jsonify({"ok": True, "result": result})


def _extract_delivery_id(value: str | None) -> str:
    if not value:
        return ""
    match = re.search(r"/project/(?:order/)?([0-9a-f]{24})", value)
    if match:
        return match.group(1)
    value = value.strip()
    if re.fullmatch(r"[0-9a-f]{24}", value):
        return value
    return ""


def _clean_dingtalk_title(value: str | None) -> str:
    cleaned = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+", "", value or "")
    return cleaned.strip() or "钉钉文档"


def _extract_product_info_id(value: str | None) -> str:
    if not value:
        return ""
    match = re.search(r"/project/product/([0-9a-f]{24})", value)
    if match:
        return match.group(1)
    value = value.strip()
    if re.fullmatch(r"[0-9a-f]{24}", value):
        return value
    return ""


def _is_linked_status(value: str | None) -> bool:
    normalized = re.sub(r"\s+", "", (value or "").strip().lower())
    return normalized in {"已建联", "已联系", "已触达", "是", "yes", "true"}


def _build_visit_tasks(row_configs: list[dict], rows_by_id: dict[str, dict]) -> tuple[list[dict], list[dict]]:
    tasks = []
    skipped = []

    for config in row_configs:
        row_id = config.get("id")
        row = rows_by_id.get(row_id)
        if not row:
            skipped.append({"id": row_id, "error": "对应行不存在。"})
            continue
        if not config.get("selected", True):
            continue

        delivery_id = row.get("delivery_id") or _extract_delivery_id(config.get("pts_link") or row.get("pts_link"))
        visit_type = config.get("visit_type")
        feedback_note = config.get("feedback_note")

        if not delivery_id:
            skipped.append({"id": row_id, "error": "这一行没有识别到交付 ID 或 PTS 链接。"})
            continue
        if visit_type not in VISIT_PRESETS:
            skipped.append({"id": row_id, "error": "回访类型无效。"})
            continue
        if not feedback_note:
            skipped.append({"id": row_id, "error": "客户意见反馈不能为空。"})
            continue

        tasks.append(
            {
                "row_id": row_id,
                "deliveryId": delivery_id,
                "ptsLink": config.get("pts_link") or row.get("pts_link") or "",
                "customerName": config.get("customer_name") or row.get("customer_name") or "",
                "preferredContactName": (config.get("preferred_contact_name") or row.get("preferred_contact_name") or "").strip(),
                "visitType": visit_type,
                "feedbackNote": feedback_note,
                "rowNumber": row.get("row_number"),
                "sheetName": row.get("sheet_name"),
            }
        )

    return tasks, skipped


def _build_inspection_tasks(row_configs: list[dict], rows_by_id: dict[str, dict]) -> tuple[list[dict], list[dict]]:
    tasks = []
    skipped = []

    for config in row_configs:
        row_id = config.get("id")
        row = rows_by_id.get(row_id)
        if not row:
            skipped.append({"id": row_id, "error": "对应行不存在。"})
            continue
        if not config.get("selected", True):
            continue

        if not row.get("inspection_done"):
            skipped.append({"id": row_id, "error": "巡检是否完成不是“是”，已跳过。"})
            continue

        work_order_link = config.get("work_order_link") or row.get("work_order_link") or ""
        work_order_id = config.get("work_order_id") or row.get("work_order_id") or _extract_delivery_id(work_order_link)
        report_match_name = (config.get("report_match_name") or row.get("report_match_name") or row.get("customer_name") or "").strip()
        report_files = REPORT_MATCHER.match(report_match_name)

        if not work_order_id:
            skipped.append({"id": row_id, "error": "这一行没有识别到巡检工单 ID 或工单链接。"})
            continue
        if not report_files:
            skipped.append({"id": row_id, "error": f"没有在报告目录中匹配到 “{report_match_name or '客户名称'}” 的巡检报告。"})
            continue

        tasks.append(
            {
                "row_id": row_id,
                "workOrderId": work_order_id,
                "workOrderLink": work_order_link,
                "customerName": config.get("customer_name") or row.get("customer_name") or "",
                "reportMatchName": report_match_name,
                "reportFiles": report_files,
                "rowNumber": row.get("row_number"),
                "sheetName": row.get("sheet_name"),
            }
        )

    return tasks, skipped


def _build_proactive_tasks(row_configs: list[dict], rows_by_id: dict[str, dict]) -> tuple[list[dict], list[dict]]:
    tasks = []
    skipped = []

    for config in row_configs:
        row_id = config.get("id")
        row = rows_by_id.get(row_id)
        if not row:
            skipped.append({"id": row_id, "error": "对应行不存在。"})
            continue
        if not config.get("selected", True):
            continue

        linked_status = (config.get("liaison_status") or row.get("liaison_status") or "").strip()
        if not _is_linked_status(linked_status):
            skipped.append({"id": row_id, "error": "客户建联状态不是“已建联”，已跳过。"})
            continue

        product_link = config.get("product_link") or row.get("product_link") or ""
        product_info_id = config.get("product_info_id") or row.get("product_info_id") or _extract_product_info_id(product_link)
        engineer_name = (config.get("engineer_name") or row.get("engineer_name") or "").strip()
        preferred_contact_name = (config.get("preferred_contact_name") or row.get("preferred_contact_name") or "").strip()
        preferred_contact_phone = (config.get("preferred_contact_phone") or row.get("preferred_contact_phone") or "").strip()
        satisfaction_raw = (config.get("satisfaction_raw") or row.get("satisfaction_raw") or "").strip()
        feedback_note = (config.get("feedback_note") or row.get("feedback_note") or "").strip()
        manual_only = not feedback_note

        if not product_info_id:
            skipped.append({"id": row_id, "error": "这一行没有识别到产品 ID 链接。"})
            continue
        if not engineer_name:
            skipped.append({"id": row_id, "error": "这一行缺少对接工程师。"})
            continue
        if not manual_only and not satisfaction_raw:
            skipped.append({"id": row_id, "error": "这一行缺少产品使用满意度，无法自动闭环。"})
            continue

        tasks.append(
            {
                "row_id": row_id,
                "productInfoId": product_info_id,
                "productLink": product_link,
                "customerName": config.get("customer_name") or row.get("customer_name") or "",
                "engineerName": engineer_name,
                "preferredContactName": preferred_contact_name,
                "preferredContactPhone": preferred_contact_phone,
                "satisfactionRaw": satisfaction_raw,
                "feedbackNote": feedback_note,
                "manualOnly": manual_only,
                "liaisonStatus": linked_status,
                "rowNumber": row.get("row_number"),
                "sheetName": row.get("sheet_name"),
            }
        )

    return tasks, skipped


def _enrich_rows(rows: list[dict]) -> None:
    for row in rows:
        report_match_name = row.get("customer_name") or ""
        report_matches = REPORT_MATCHER.match(report_match_name)
        row["report_match_name"] = report_match_name
        row["report_matches"] = report_matches
        if "inspection_valid" in row:
            row["inspection_valid"] = bool(
                row.get("inspection_done") and row.get("work_order_id") and report_matches
            )


def _build_dingtalk_rows(workflow: str, records: list[dict], source: dict, sheet_name: str) -> list[dict]:
    rows: list[dict] = []

    for index, record in enumerate(records, start=1):
        row_map = {str(key).strip(): ("" if value is None else str(value).strip()) for key, value in record.items()}
        customer_name = (
            row_map.get("客户名称")
            or row_map.get("公司名称")
            or row_map.get("客户")
            or ""
        )

        product_link = ""
        product_info_id = ""
        liaison_status = ""
        engineer_name = ""
        preferred_contact_phone = ""
        satisfaction_raw = ""
        feedback_note = ""
        proactive_valid = False
        proactive_manual_only = False

        if workflow == "visit":
            pts_link = row_map.get("PTS交付链接") or row_map.get("PTS 交付链接") or ""
            delivery_id = _extract_delivery_id(pts_link)
            preferred_contact_name = row_map.get("对接人") or row_map.get("回访联系人") or ""
            inspection_done = False
            inspection_valid = False
            work_order_link = ""
            work_order_id = ""
            inspection_done_raw = ""
            visit_valid = bool(pts_link or delivery_id)
        elif workflow == "inspection":
            work_order_link = row_map.get("工单 ID") or row_map.get("巡检工单链接") or ""
            work_order_id = _extract_delivery_id(work_order_link)
            inspection_done_raw = row_map.get("巡检是否完成") or "钉钉当前视图已筛选"
            inspection_done = True if source.get("infer_inspection_done") else (inspection_done_raw == "是")
            inspection_valid = bool(work_order_link and work_order_id and inspection_done)
            pts_link = ""
            delivery_id = ""
            preferred_contact_name = ""
            engineer_name = row_map.get("执行人") or source.get("assume_executor") or ""
            visit_valid = False
        else:
            pts_link = ""
            delivery_id = ""
            work_order_link = ""
            work_order_id = ""
            inspection_done_raw = ""
            inspection_done = False
            inspection_valid = False
            visit_valid = False
            product_link = row_map.get("产品ID链接") or row_map.get("产品 ID 链接") or row_map.get("产品链接") or ""
            product_info_id = _extract_product_info_id(product_link)
            liaison_status = row_map.get("客户建联状态") or row_map.get("建联状态") or ""
            engineer_name = row_map.get("对接工程师") or row_map.get("交付负责人") or ""
            preferred_contact_name = row_map.get("客户联系人") or row_map.get("联系人") or ""
            preferred_contact_phone = row_map.get("客户联系方式") or row_map.get("联系方式") or row_map.get("电话") or ""
            satisfaction_raw = row_map.get("产品使用满意度") or row_map.get("使用满意度") or ""
            feedback_note = row_map.get("备注") or ""
            proactive_valid = bool(product_link and product_info_id and _is_linked_status(liaison_status) and engineer_name)
            proactive_manual_only = proactive_valid and not feedback_note

        rows.append(
            {
                "id": f"dingtalk:{workflow}:{index}",
                "sheet_name": sheet_name,
                "row_number": index,
                "raw": row_map,
                "source_type": "dingtalk",
                "pts_link": pts_link,
                "delivery_id": delivery_id,
                "customer_name": customer_name,
                "preferred_contact_name": preferred_contact_name,
                "preferred_contact_phone": preferred_contact_phone,
                "work_order_link": work_order_link,
                "work_order_id": work_order_id,
                "inspection_done_raw": inspection_done_raw,
                "inspection_done": inspection_done,
                "product_link": product_link,
                "product_info_id": product_info_id,
                "liaison_status": liaison_status,
                "engineer_name": engineer_name,
                "satisfaction_raw": satisfaction_raw,
                "feedback_note": feedback_note,
                "visit_valid": visit_valid,
                "inspection_valid": inspection_valid,
                "proactive_valid": proactive_valid,
                "proactive_manual_only": proactive_manual_only,
                "valid": visit_valid if workflow == "visit" else inspection_valid if workflow == "inspection" else proactive_valid,
            }
        )

    return rows


if __name__ == "__main__":
    app.run(debug=True, port=5050)

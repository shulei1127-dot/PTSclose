const state = {
  uploadId: null,
  rows: [],
  precheck: null,
  workflow: "visit",
  sourceMode: "excel",
};

const WORKFLOW_COPY = {
  visit: {
    uploadTitle: "导入回访任务表",
    uploadDescription:
      "支持 `.xlsx` / `.xlsm`。建议使用回访任务表，系统会识别 `PTS交付链接`、`交付ID`、`客户名称`、`回访联系人` 等字段。",
    uploadBoxTitle: "拖入或选择回访任务表",
    uploadTipPrimary: "回访建议列：PTS交付链接 / 交付ID / 客户名称 / 回访联系人",
    uploadTipSecondary: "同步钉钉时，请先在 Chrome 打开对应回访文档标签页。",
    uploadActionCopy: "系统会先筛出“已回访 + 回访人舒磊 + 回访类型为交付满意度评价/客户满意度调研 + 回访链接为空”的记录，再默认勾选可处理行。",
    mappingTitle: "设定本次批量规则",
    mappingHint: "你可以统一回访类型，再按行微调联系人；客户意见反馈会自动使用该行备注字段。",
    rowsHint: "这里只展示回访钉钉台账中符合“已回访、回访人舒磊、回访类型为交付满意度评价/客户满意度调研、回访链接为空”的待闭环记录。",
    processText: "创建并闭环回访工单",
    processHint: "同步钉钉只会读取数据，真正执行建单与闭环要点击这个按钮。",
    resultsHint: "成功的回访工单会在这里直接给出链接。",
    sourceCopyExcel: "支持上传本地 Excel，适合一次性批量处理。",
    sourceCopyDingTalk: "直接读取回访钉钉文档实时数据，并先筛出待闭环记录，不需要下载离线表。",
  },
  inspection: {
    uploadTitle: "导入巡检任务表",
    uploadDescription:
      "支持 `.xlsx` / `.xlsm`。建议使用巡检完成表，系统会识别 `巡检工单链接`、`巡检是否完成`、`客户名称` 等字段。",
    uploadBoxTitle: "拖入或选择巡检任务表",
    uploadTipPrimary: "巡检建议列：客户名称 / 巡检工单链接 / 巡检是否完成",
    uploadTipSecondary: "同步钉钉时，只需要确保 Chrome 已登录对应巡检文档；系统会直接读取台账实时数据。",
    uploadActionCopy: "系统会按巡检台账当前闭环口径预览待处理巡检行，并默认勾选已匹配报告的记录。",
    mappingTitle: "确认巡检闭环规则",
    mappingHint: "系统会把工单负责人指定为舒磊，并按客户名称自动匹配巡检报告后推进到审核阶段。钉钉同步会直接从实时台账里筛出待闭环巡检。",
    rowsHint: "先看一眼本次同步到的客户范围和报告匹配情况；只有“已匹配报告”的行会默认勾选，点击执行后才会真正闭环。",
    processText: "指派负责人并闭环巡检工单",
    processHint: "同步钉钉只会读取并预览数据，真正执行指派、上传和推进要点击这个按钮。",
    resultsHint: "需要人工处理的客户名和工单链接也会在这里直接返回。",
    sourceCopyExcel: "支持上传本地 Excel，适合按导出表统一处理巡检工单。",
    sourceCopyDingTalk: "直接读取巡检钉钉文档实时台账，自动筛出巡检闭环队列。",
  },
  proactive: {
    uploadTitle: "导入主动回访任务表",
    uploadDescription:
      "推荐直接同步主动回访钉钉文档。系统会识别 `客户建联状态`、`产品ID链接`、`对接工程师`、`客户联系人`、`客户联系方式`、`产品使用满意度`、`备注`。",
    uploadBoxTitle: "拖入或选择主动回访任务表",
    uploadTipPrimary: "主动回访建议列：客户建联状态 / 产品ID链接 / 对接工程师 / 客户联系人 / 客户联系方式",
    uploadTipSecondary: "同步钉钉时，请先在 Chrome 打开对应主动回访文档标签页。",
    uploadActionCopy: "系统会自动识别已建联且可处理的主动回访行，并默认勾选。",
    mappingTitle: "确认主动回访规则",
    mappingHint: "系统会固定创建 `客户满意度调研` 工单，回访人取对接工程师，备注为空时只创建不闭环。",
    rowsHint: "重点看建联状态、对接工程师和备注状态；备注为空的行会只创建工单供你人工补充。",
    processText: "创建并推进主动回访工单",
    processHint: "同步钉钉只会读取数据，真正执行建单与闭环要点击这个按钮。",
    resultsHint: "备注为空的行会在这里标记为“待人工补充”。",
    sourceCopyExcel: "支持上传主动回访 Excel，但更推荐直接同步钉钉实时台账。",
    sourceCopyDingTalk: "直接读取主动回访钉钉文档实时数据，适合做实时主动服务闭环。",
  },
};

const elements = {
  workflowMode: document.getElementById("workflow-mode"),
  workflowTitle: document.getElementById("workflow-title"),
  workflowHint: document.getElementById("workflow-hint"),
  uploadTitle: document.getElementById("upload-title"),
  uploadDescription: document.getElementById("upload-description"),
  uploadBox: document.getElementById("upload-box"),
  uploadBoxTitle: document.getElementById("upload-box-title"),
  uploadTipPrimary: document.getElementById("upload-tip-primary"),
  uploadTipSecondary: document.getElementById("upload-tip-secondary"),
  uploadActionCopy: document.getElementById("upload-action-copy"),
  workflowVisitCard: document.getElementById("workflow-visit-card"),
  workflowInspectionCard: document.getElementById("workflow-inspection-card"),
  workflowProactiveCard: document.getElementById("workflow-proactive-card"),
  sourceExcel: document.getElementById("source-excel"),
  sourceDingtalk: document.getElementById("source-dingtalk"),
  sourceCopy: document.getElementById("source-copy"),
  fileInput: document.getElementById("excel-file"),
  fileName: document.getElementById("file-name"),
  uploadForm: document.getElementById("upload-form"),
  dingtalkPanel: document.getElementById("dingtalk-panel"),
  dingtalkTitle: document.getElementById("dingtalk-title"),
  dingtalkDescription: document.getElementById("dingtalk-description"),
  dingtalkLink: document.getElementById("dingtalk-link"),
  dingtalkHint: document.getElementById("dingtalk-hint"),
  syncDingtalk: document.getElementById("sync-dingtalk"),
  uploadSummary: document.getElementById("upload-summary"),
  mappingPanel: document.getElementById("mapping-panel"),
  mappingTitle: document.getElementById("mapping-title"),
  mappingHint: document.getElementById("mapping-hint"),
  visitControls: document.getElementById("visit-controls"),
  inspectionControls: document.getElementById("inspection-controls"),
  proactiveControls: document.getElementById("proactive-controls"),
  rowsPanel: document.getElementById("rows-panel"),
  rowsHead: document.getElementById("rows-head"),
  rowsHint: document.getElementById("rows-hint"),
  rowsBody: document.getElementById("rows-body"),
  precheckSummary: document.getElementById("precheck-summary"),
  globalVisitType: document.getElementById("global-visit-type"),
  globalFeedback: document.getElementById("global-feedback"),
  applyGlobal: document.getElementById("apply-global"),
  selectAll: document.getElementById("select-all"),
  unselectAll: document.getElementById("unselect-all"),
  processBtn: document.getElementById("process-btn"),
  processHint: document.getElementById("process-hint"),
  resultsPanel: document.getElementById("results-panel"),
  resultsHint: document.getElementById("results-hint"),
  resultsBody: document.getElementById("results-body"),
};

function currentWorkflow() {
  return state.workflow;
}

function currentSource() {
  return state.sourceMode;
}

function workflowMeta() {
  return window.WORKFLOWS[currentWorkflow()] || window.WORKFLOWS.visit;
}

function currentCopy() {
  return WORKFLOW_COPY[currentWorkflow()] || WORKFLOW_COPY.visit;
}

function currentDingtalkSource() {
  return window.DINGTALK_SOURCES?.[currentWorkflow()] || null;
}

function isVisitWorkflow() {
  return currentWorkflow() === "visit";
}

function isInspectionWorkflow() {
  return currentWorkflow() === "inspection";
}

function isProactiveWorkflow() {
  return currentWorkflow() === "proactive";
}

function resetWorkflowData() {
  state.uploadId = null;
  state.rows = [];
  state.precheck = null;
  elements.uploadSummary.classList.add("hidden");
  elements.mappingPanel.classList.add("hidden");
  elements.rowsPanel.classList.add("hidden");
  elements.precheckSummary.classList.add("hidden");
  elements.resultsPanel.classList.add("hidden");
  elements.rowsHead.innerHTML = "";
  elements.rowsBody.innerHTML = "";
  elements.precheckSummary.innerHTML = "";
  elements.resultsBody.innerHTML = "";
}

function presetFeedback(type) {
  return window.PRESETS[type]?.feedback || "";
}

function presetLabel(type) {
  return window.PRESETS[type]?.label || type;
}

function updateGlobalFeedbackByType() {
  if (elements.globalVisitType) {
    if (isVisitWorkflow()) {
      elements.globalFeedback.value = "自动读取每一行“备注”字段作为客户意见反馈";
      elements.globalFeedback.disabled = true;
      return;
    }
    elements.globalFeedback.value = presetFeedback(elements.globalVisitType.value);
    elements.globalFeedback.disabled = false;
  }
}

function setSourceUI() {
  const copy = currentCopy();
  const dingtalkSource = currentDingtalkSource();
  const useExcel = currentSource() === "excel";

  elements.sourceExcel.classList.toggle("active", useExcel);
  elements.sourceDingtalk.classList.toggle("active", !useExcel);
  elements.uploadForm.classList.toggle("hidden", !useExcel);
  elements.dingtalkPanel.classList.toggle("hidden", useExcel);
  elements.sourceCopy.textContent = useExcel ? copy.sourceCopyExcel : copy.sourceCopyDingTalk;

  if (dingtalkSource) {
    elements.dingtalkTitle.textContent = `${dingtalkSource.label} 实时同步`;
    elements.dingtalkDescription.textContent = `直接读取你当前已登录 Chrome 会话中的${dingtalkSource.label}数据，不会回写或修改原表。`;
    elements.dingtalkLink.href = dingtalkSource.page_url;
    elements.dingtalkLink.textContent = dingtalkSource.label;
    elements.dingtalkHint.textContent =
      dingtalkSource.current_view_hint ||
      "同步前请先在 Chrome 中打开这张钉钉文档的正确标签页；同步动作只读取并预览数据，不会直接执行闭环。";
  }
}

function setWorkflowUI() {
  const workflow = workflowMeta();
  const copy = currentCopy();

  elements.workflowTitle.textContent = workflow.label;
  elements.workflowHint.textContent = workflow.description;
  elements.uploadTitle.textContent = copy.uploadTitle;
  elements.uploadDescription.textContent = copy.uploadDescription;
  elements.uploadBoxTitle.textContent = copy.uploadBoxTitle;
  elements.uploadTipPrimary.textContent = copy.uploadTipPrimary;
  elements.uploadTipSecondary.textContent = copy.uploadTipSecondary;
  elements.uploadActionCopy.textContent = copy.uploadActionCopy;
  elements.mappingTitle.textContent = copy.mappingTitle;
  elements.mappingHint.textContent = copy.mappingHint;
  elements.rowsHint.textContent = copy.rowsHint;
  elements.processBtn.textContent = copy.processText;
  elements.processHint.textContent = copy.processHint;
  elements.resultsHint.textContent = copy.resultsHint;

  elements.visitControls.classList.toggle("hidden", !isVisitWorkflow());
  elements.inspectionControls.classList.toggle("hidden", !isInspectionWorkflow());
  elements.proactiveControls.classList.toggle("hidden", !isProactiveWorkflow());

  elements.workflowVisitCard.classList.toggle("active", isVisitWorkflow());
  elements.workflowInspectionCard.classList.toggle("active", isInspectionWorkflow());
  elements.workflowProactiveCard.classList.toggle("active", isProactiveWorkflow());

  elements.uploadBox.dataset.mode = currentWorkflow();
  setSourceUI();
  updateGlobalFeedbackByType();
}

function setPanelVisibility() {
  const hasRows = state.rows.length > 0;
  elements.mappingPanel.classList.toggle("hidden", !hasRows);
  elements.rowsPanel.classList.toggle("hidden", !hasRows);
}

function renderSummary(summary) {
  elements.uploadSummary.classList.remove("hidden");
  const totalRows = summary.total_rows || 0;

  if (isVisitWorkflow()) {
    const missingHeaders = summary.visit_filter_missing_headers || [];
    const scan = summary.captured_scan || {};
    const filterWarning = summary.visit_filter_available === false
      ? `
      <article class="summary-card warning wide">
        <strong>当前回访视图缺少筛选列</strong>
        <span>缺少 ${missingHeaders.join(" / ")}，所以本次先展示已识别到的客户名称、交付ID 和 PTS 链接，方便你回表排查；还没有应用“已回访 / 舒磊 / 回访类型 / 回访链接为空”的预筛选。</span>
      </article>
    `
      : "";
    elements.uploadSummary.innerHTML = `
      ${filterWarning}
      <article class="summary-card">
        <strong>${totalRows}</strong>
        <span>识别到的总行数</span>
      </article>
      <article class="summary-card">
        <strong>${summary.recognized_links || 0}</strong>
        <span>识别到的 PTS 交付链接</span>
      </article>
      <article class="summary-card">
        <strong>${Math.max(summary.recognized_links || 0, summary.recognized_ids || 0)}</strong>
        <span>预计可处理回访行数</span>
      </article>
      <article class="summary-card">
        <strong>${scan.collectedRows || totalRows}</strong>
        <span>钉钉全量扫描行数</span>
      </article>
    `;
    return;
  }

  if (isInspectionWorkflow()) {
    const rowRange = summary.captured_row_range || {};
    const rowRangeText =
      rowRange.start && rowRange.end ? `${rowRange.start}-${rowRange.end}` : "未识别";
    const missingHeaders = summary.inspection_missing_required_headers || [];
    const scan = summary.captured_scan || {};
    const sourceStats = summary.source_stats || {};
    const sourceHint = sourceStats.current_month_key
      ? `${sourceStats.current_month_key}（当月）`
      : "当月";
    const layoutWarning = missingHeaders.length
      ? `
      <article class="summary-card warning wide">
        <strong>巡检台账关键字段缺失</strong>
        <span>缺少 ${missingHeaders.join(" / ")}，所以暂时无法正确识别客户名、工单链接和本地巡检报告。请确认巡检钉钉文档权限与台账结构正常后再同步。</span>
      </article>
    `
      : "";
    elements.uploadSummary.innerHTML = `
      ${layoutWarning}
      <article class="summary-card">
        <strong>${totalRows}</strong>
        <span>本次识别到的巡检行数</span>
      </article>
      <article class="summary-card">
        <strong>${summary.recognized_work_orders || 0}</strong>
        <span>识别到的巡检工单链接</span>
      </article>
      <article class="summary-card">
        <strong>${summary.inspection_ready_rows || 0}</strong>
        <span>已匹配报告且可闭环的巡检行数</span>
      </article>
      <article class="summary-card">
        <strong>${rowRangeText}</strong>
        <span>本次返回的行号范围</span>
      </article>
      <article class="summary-card">
        <strong>${summary.captured_header_count || 0}</strong>
        <span>本次同步抓到的表头数量</span>
      </article>
      <article class="summary-card">
        <strong>${scan.collectedRows || totalRows}</strong>
        <span>抓取全量巡检行（扫描）</span>
      </article>
      <article class="summary-card">
        <strong>${sourceStats.source_total_rows || totalRows}</strong>
        <span>巡检台账总行数</span>
      </article>
      <article class="summary-card">
        <strong>${sourceStats.pending_close_rows || totalRows}</strong>
        <span>${escapeHtml(sourceHint)} 舒磊+已完成+未闭环</span>
      </article>
    `;
    return;
  }

  elements.uploadSummary.innerHTML = `
    <article class="summary-card">
      <strong>${totalRows}</strong>
      <span>识别到的总行数</span>
    </article>
    <article class="summary-card">
      <strong>${summary.recognized_product_links || 0}</strong>
      <span>识别到的产品 ID 链接</span>
    </article>
    <article class="summary-card">
      <strong>${summary.proactive_ready_rows || 0}</strong>
      <span>可自动处理的主动回访行数</span>
    </article>
    <article class="summary-card">
      <strong>${summary.proactive_manual_rows || 0}</strong>
      <span>备注为空的待人工补充行数</span>
    </article>
    <article class="summary-card">
      <strong>${(summary.captured_scan || {}).collectedRows || totalRows}</strong>
      <span>钉钉全量扫描行数</span>
    </article>
  `;
}

function statusPill(label, kind) {
  return `<span class="status-pill ${kind}">${label}</span>`;
}

function linkHtml(link) {
  if (!link) return `<small>未识别到链接</small>`;
  return `<a class="inline-link" href="${link}" target="_blank" rel="noreferrer">${escapeHtml(link)}</a>`;
}

function reportFilesHtml(row) {
  const reports = row.report_matches || [];
  if (!reports.length) {
    return `<small>没有在报告目录中匹配到文件</small>`;
  }
  return reports
    .map((item) => {
      const sizeMb = Number(item.size || 0) / 1024 / 1024;
      const oversize = sizeMb > 80;
      const sizeText = Number.isFinite(sizeMb) && sizeMb > 0 ? ` · ${Math.round(sizeMb * 10) / 10}MB` : "";
      const archivedTag = item.archived ? " · 已上传目录" : "";
      return `<span class="file-chip ${oversize ? "oversize" : ""}">${escapeHtml(item.name)}${escapeHtml(sizeText)}${escapeHtml(archivedTag)}</span>`;
    })
    .join("");
}

function inspectionMissingTypesText(row) {
  const missing = row.report_missing_types || [];
  return missing.length ? missing.join(" / ") : "";
}

function inspectionOversizeText(row) {
  const files = row.report_oversize_files || [];
  return files.map((item) => item.name || "").filter(Boolean).join(" / ");
}

function rowStatusHtml(row) {
  if (isVisitWorkflow()) {
    if (!String(row.feedback_note || "").trim()) {
      return statusPill("备注为空", "warn");
    }
    return row.visit_valid ? statusPill("可处理", "valid") : statusPill("缺少交付信息", "invalid");
  }

  if (isInspectionWorkflow()) {
    if (!row.inspection_done) return statusPill("巡检未完成", "warn");
    if (!row.work_order_id) return statusPill("缺少工单 ID", "invalid");
    if (!(row.report_matches || []).length) return statusPill("未匹配报告", "warn");
    if (row.report_size_blocked) return statusPill("文档超过80MB", "invalid");
    if (!row.report_complete) return statusPill(`缺少${inspectionMissingTypesText(row)}报告`, "warn");
    return statusPill("可尝试闭环", "valid");
  }

  if (!row.product_info_id) return statusPill("缺少产品 ID", "invalid");
  if (!row.liaison_status || !String(row.liaison_status).includes("已建联")) return statusPill("未建联", "warn");
  if (!row.engineer_name) return statusPill("缺少对接工程师", "invalid");
  if (row.proactive_manual_only) return statusPill("仅建单待补充", "warn");
  if (!row.satisfaction_raw) return statusPill("缺少满意度", "warn");
  return row.proactive_valid ? statusPill("可处理", "valid") : statusPill("待校验", "warn");
}

function yesNoHtml(value) {
  return value ? statusPill("是", "valid") : statusPill("否", "invalid");
}

function resolveVisitTypeKey(row) {
  const rawType = String(
    row.visit_type ||
      row.raw?.["回访类型"] ||
      row.raw?.["回访类别"] ||
      ""
  ).trim();
  for (const [key, preset] of Object.entries(window.PRESETS || {})) {
    if (rawType === String(preset?.label || "").trim()) {
      return key;
    }
  }
  return elements.globalVisitType.value;
}

function renderTableHead() {
  if (isVisitWorkflow()) {
    elements.rowsHead.innerHTML = `
      <tr>
        <th>选择</th>
        <th>客户</th>
        <th>交付ID</th>
        <th>PTS链接</th>
        <th>回访类型</th>
        <th>首选联系人</th>
        <th>状态</th>
      </tr>
    `;
    return;
  }

  if (isInspectionWorkflow()) {
    elements.rowsHead.innerHTML = `
      <tr>
        <th>选择</th>
        <th>客户</th>
        <th>巡检工单ID</th>
        <th>巡检工单链接</th>
        <th>巡检是否完成</th>
        <th>报告匹配名</th>
        <th>匹配到的巡检报告</th>
        <th>状态</th>
      </tr>
    `;
    return;
  }

  elements.rowsHead.innerHTML = `
    <tr>
      <th>选择</th>
      <th>客户</th>
      <th>产品ID链接</th>
      <th>建联状态</th>
      <th>对接工程师</th>
      <th>客户联系人</th>
      <th>客户联系方式</th>
      <th>产品使用满意度</th>
      <th>备注状态</th>
      <th>状态</th>
    </tr>
  `;
}

function renderVisitRows() {
  elements.rowsBody.innerHTML = state.rows
    .map((row) => {
      const raw = row.raw || {};
      const customerName =
        row.customer_name ||
        raw["客户名称"] ||
        raw["公司名称"] ||
        raw["客户"] ||
        "";
      const ptsLink =
        row.pts_link ||
        raw["PTS交付链接"] ||
        raw["PTS 交付链接"] ||
        raw["PTS链接"] ||
        raw["交付链接"] ||
        "";
      const deliveryId = row.delivery_id || raw["交付ID"] || "";
      const preferredContact =
        row.preferred_contact_name ||
        raw["回访联系人"] ||
        raw["对接人"] ||
        raw["客户联系人"] ||
        "";
      const visitTypeKey = resolveVisitTypeKey(row);
      return `
      <tr data-row-id="${row.id}">
        <td class="col-check"><input type="checkbox" class="row-select" ${row.visit_valid ? "checked" : ""} ${row.visit_valid ? "" : "disabled"}></td>
        <td class="col-customer"><div class="cell-stack"><strong class="cell-title">${escapeHtml(customerName)}</strong><small>${escapeHtml(row.sheet_name)} · 第 ${row.row_number} 行</small></div></td>
        <td class="col-id"><code class="cell-code">${escapeHtml(deliveryId)}</code></td>
        <td class="col-link">${linkHtml(ptsLink)}</td>
        <td>
          <select class="row-visit-type">
            ${Object.entries(window.PRESETS)
              .map(
                ([key, preset]) =>
                  `<option value="${key}" ${key === visitTypeKey ? "selected" : ""}>${preset.label}</option>`
              )
              .join("")}
          </select>
        </td>
        <td class="col-input"><input type="text" class="row-contact" value="${escapeAttribute(preferredContact)}" placeholder="可留空，系统自动选择"></td>
        <td class="col-status">${rowStatusHtml(row)}</td>
      </tr>
    `
    })
    .join("");
}

function renderInspectionRows() {
  const visibleRows = state.rows.filter((row) => (row.report_matches || []).length > 0);
  elements.rowsBody.innerHTML = visibleRows
    .map(
      (row) => `
      <tr data-row-id="${row.id}">
        <td class="col-check"><input type="checkbox" class="row-select" ${row.inspection_valid ? "checked" : ""} ${row.inspection_valid ? "" : "disabled"}></td>
        <td class="col-customer"><div class="cell-stack"><strong class="cell-title">${escapeHtml(row.customer_name || "")}</strong><small>${escapeHtml(row.sheet_name)} · 第 ${row.row_number} 行${row.engineer_name ? ` · 执行人 ${escapeHtml(row.engineer_name)}` : ""}</small></div></td>
        <td class="col-id"><code class="cell-code">${escapeHtml(row.work_order_id || "")}</code></td>
        <td class="col-link">${linkHtml(row.work_order_link)}</td>
        <td class="col-badge">${yesNoHtml(row.inspection_done)}</td>
        <td class="col-input"><input type="text" class="row-report-match-name" value="${escapeAttribute(row.report_match_name || row.customer_name || "")}" placeholder="用于匹配报告文件"></td>
        <td class="col-files"><div class="file-chip-list">${reportFilesHtml(row)}</div></td>
        <td class="col-status">${rowStatusHtml(row)}</td>
      </tr>
    `
    )
    .join("");
}

function renderProactiveRows() {
  elements.rowsBody.innerHTML = state.rows
    .map(
      (row) => `
      <tr data-row-id="${row.id}">
        <td class="col-check"><input type="checkbox" class="row-select" ${row.proactive_valid ? "checked" : ""} ${row.proactive_valid ? "" : "disabled"}></td>
        <td class="col-customer"><div class="cell-stack"><strong class="cell-title">${escapeHtml(row.customer_name || "")}</strong><small>${escapeHtml(row.sheet_name)} · 第 ${row.row_number} 行</small></div></td>
        <td class="col-link">${linkHtml(row.product_link)}</td>
        <td class="col-badge">${escapeHtml(row.liaison_status || "")}</td>
        <td class="col-meta">${escapeHtml(row.engineer_name || "")}</td>
        <td class="col-meta">${escapeHtml(row.preferred_contact_name || "")}</td>
        <td class="col-meta">${escapeHtml(row.preferred_contact_phone || "")}</td>
        <td class="col-meta">${escapeHtml(row.satisfaction_raw || "")}</td>
        <td class="col-status">${row.feedback_note ? statusPill("已填写", "valid") : statusPill("为空", "warn")}</td>
        <td class="col-status">${rowStatusHtml(row)}</td>
      </tr>
    `
    )
    .join("");
}

function renderRows() {
  renderTableHead();
  if (isVisitWorkflow()) {
    renderVisitRows();
    return;
  }
  if (isInspectionWorkflow()) {
    renderInspectionRows();
    return;
  }
  renderProactiveRows();
}

function collectRowsForProcess() {
  const sourceRows = isInspectionWorkflow()
    ? state.rows.filter((row) => (row.report_matches || []).length > 0)
    : state.rows;

  return sourceRows.map((row) => {
    const tr = elements.rowsBody.querySelector(`tr[data-row-id="${CSS.escape(row.id)}"]`);
    const base = {
      id: row.id,
      selected: tr.querySelector(".row-select").checked,
      customer_name: row.customer_name,
    };

    if (isVisitWorkflow()) {
      const raw = row.raw || {};
      return {
        ...base,
        pts_link: row.pts_link,
        preferred_contact_name: tr.querySelector(".row-contact").value.trim(),
        visit_type: tr.querySelector(".row-visit-type").value,
        feedback_note: String(
          row.feedback_note ||
            raw["备注"] ||
            ""
        ).trim(),
      };
    }

    if (isInspectionWorkflow()) {
      return {
        ...base,
        work_order_link: row.work_order_link,
        work_order_id: row.work_order_id,
        report_match_name: tr.querySelector(".row-report-match-name").value.trim(),
      };
    }

    return {
      ...base,
      product_link: row.product_link,
      product_info_id: row.product_info_id,
      liaison_status: row.liaison_status,
      engineer_name: row.engineer_name,
      preferred_contact_name: row.preferred_contact_name,
      preferred_contact_phone: row.preferred_contact_phone,
      satisfaction_raw: row.satisfaction_raw,
      feedback_note: row.feedback_note,
    };
  });
}

function renderPrecheck(precheck) {
  state.precheck = precheck || null;
  if (!precheck) {
    elements.precheckSummary.classList.add("hidden");
    elements.precheckSummary.innerHTML = "";
    return;
  }

  const accountOk = !!precheck?.session?.accountOk;
  const sessionOk = precheck?.session?.ok !== false;
  const expectedUser = precheck?.session?.expectedUserName || "";
  const currentUser = precheck?.session?.userName || "未知";
  const sessionError = precheck?.session?.error || "";
  const sampleSkipped = precheck.sampleSkipped || [];
  const skipPreview = sampleSkipped.length
    ? `
      <div class="precheck-skip-list">
        ${sampleSkipped
          .map(
            (item) => `
          <small>· ${escapeHtml(item.customerName || item.id || "未命名行")}：${escapeHtml(readableError(item.error || ""))}</small>
        `
          )
          .join("")}
      </div>
    `
    : "";

  elements.precheckSummary.classList.remove("hidden");
  elements.precheckSummary.innerHTML = `
    <article class="summary-card ${accountOk ? "" : "warning"}">
      <strong>${sessionOk ? accountOk ? "账号校验通过" : "账号校验失败" : "账号状态未确认"}</strong>
      <span>${expectedUser ? `当前 ${escapeHtml(currentUser)}，要求 ${escapeHtml(expectedUser)}` : `当前 ${escapeHtml(currentUser)}`}</span>
      ${sessionError ? `<span>会话检测提示：${escapeHtml(readableError(sessionError))}</span>` : ""}
    </article>
    <article class="summary-card">
      <strong>${precheck.selectedCount || 0}</strong>
      <span>本次勾选行数</span>
    </article>
    <article class="summary-card">
      <strong>${precheck.queuedCount || 0}</strong>
      <span>预检可执行任务</span>
    </article>
    <article class="summary-card">
      <strong>${precheck.skippedCount || 0}</strong>
      <span>预检跳过任务</span>
    </article>
    ${skipPreview}
  `;
}

function renderSkipped(result) {
  return (result.skipped || [])
    .map(
      (item) => `
        <article class="result-item error">
          <strong>跳过</strong>
          <div class="result-main">
            <div>客户：${escapeHtml(item.customerName || "")}</div>
            <div>工单ID：${escapeHtml(item.workOrderId || "")}</div>
            <div>数据行：${escapeHtml(item.id || "")}</div>
            <div>任务状态：${escapeHtml(item.taskState || "SKIPPED")}</div>
          </div>
          ${item.workOrderLink ? `<div class="result-link">工单链接：<a href="${item.workOrderLink}" target="_blank" rel="noreferrer">${escapeHtml(item.workOrderLink)}</a></div>` : ""}
          <small>${escapeHtml(readableError(item.error || ""))}</small>
        </article>
      `
    )
    .join("");
}

function isHiddenInspectionNoReportItem(item) {
  return /没有在报告目录中匹配到/i.test(String(item?.error || item?.reason || ""));
}

function renderVisitResults(result) {
  const parts = [renderSkipped(result)];
  for (const item of result.items || []) {
    parts.push(`
      <article class="result-item ${item.ok ? "success" : "error"}">
        <strong>${item.ok ? "成功" : "失败"}</strong>
        <div class="result-main">
          <div>客户：${escapeHtml(item.companyName || item.customerName || "")}</div>
          <div>交付ID：${escapeHtml(item.deliveryId || "")}</div>
          <div>联系人：${escapeHtml(item.contactName || item.preferredContactName || "")}</div>
          <div>回访类型：${escapeHtml(presetLabel(item.visitType || ""))}</div>
          <div>任务状态：${escapeHtml(item.taskState || (item.ok ? "COMPLETED" : "FAILED"))}</div>
        </div>
        ${item.visitLink ? `<div class="result-link">工单链接：<a href="${item.visitLink}" target="_blank" rel="noreferrer">${escapeHtml(item.visitLink)}</a></div>` : ""}
        ${item.error ? `<small>${escapeHtml(readableError(item.error))}</small>` : ""}
      </article>
    `);
  }
  return parts.join("");
}

function renderInspectionResults(result) {
  const visibleAbnormal = (result.abnormal || []).filter((item) => !isHiddenInspectionNoReportItem(item));
  const parts = [];
  if (visibleAbnormal.length) {
    parts.push(`
      <article class="result-item warn">
        <strong>未正常闭环工单</strong>
        <div class="result-main">
          <div>异常数量：${escapeHtml(visibleAbnormal.length)}</div>
          <div>说明：以下客户未正常关闭，可直接按链接回看处理。</div>
        </div>
      </article>
    `);
  }
  const visibleSkipped = (result.skipped || [])
    .filter((item) => item.customerName || item.workOrderLink || item.workOrderId)
    .filter((item) => !isHiddenInspectionNoReportItem(item));
  parts.push(
    renderSkipped({
      ...result,
      skipped: visibleSkipped,
    })
  );
  for (const item of result.items || []) {
    const resolvedStep =
      (item.step && item.step !== "FAILED" ? item.step : "") ||
      (item.trace?.lastStep || "") ||
      (item.trace?.step || "") ||
      "";
    const kind = item.ok ? "success" : item.manual ? "warn" : "error";
    const label = item.ok ? "成功" : item.manual ? "需人工处理" : "失败";
    parts.push(`
      <article class="result-item ${kind}">
        <strong>${label}</strong>
        <div class="result-main">
          <div>客户：${escapeHtml(item.customerName || "")}</div>
          <div>工单ID：${escapeHtml(item.workOrderId || "")}</div>
          <div>负责人：${escapeHtml(item.assigneeName || "舒磊")}</div>
          <div>最终阶段：${escapeHtml(item.finalStage || "")}</div>
          <div>任务状态：${escapeHtml(item.taskState || (item.ok ? "COMPLETED" : item.manual ? "MANUAL_REQUIRED" : "FAILED"))}</div>
          <div>执行步骤：${escapeHtml(resolvedStep)}</div>
          ${item.trace?.at ? `<div>步骤时间：${escapeHtml(item.trace.at)}</div>` : ""}
          ${item.currentUser ? `<div>当前登录账号：${escapeHtml(item.currentUser)}</div>` : ""}
        </div>
        ${item.workOrderLink ? `<div class="result-link">工单链接：<a href="${item.workOrderLink}" target="_blank" rel="noreferrer">${escapeHtml(item.workOrderLink)}</a></div>` : ""}
        ${item.reportNames?.length ? `<small>期望报告：${escapeHtml(item.reportNames.join(" / "))}</small>` : ""}
        ${(item.uploadedReportNames || []).length ? `<small>本次上传：${escapeHtml(item.uploadedReportNames.join(" / "))}</small>` : ""}
        ${item.uploadSkippedReason ? `<small>${escapeHtml(item.uploadSkippedReason)}</small>` : ""}
        ${typeof item.attachedReportCount === "number" ? `<small>已附带报告：${escapeHtml(`${item.attachedReportCount}/${item.expectedReportCount || item.reportNames?.length || 0}`)}</small>` : ""}
        ${item.error ? `<small>${escapeHtml(readableError(item.error))}</small>` : ""}
      </article>
    `);
  }
  return parts.join("");
}

function renderProactiveResults(result) {
  const parts = [renderSkipped(result)];
  for (const item of result.items || []) {
    const kind = item.ok ? "success" : item.manual ? "warn" : "error";
    const label = item.ok ? "成功" : item.manual ? "待人工补充" : "失败";
    parts.push(`
      <article class="result-item ${kind}">
        <strong>${label}</strong>
        <div class="result-main">
          <div>客户：${escapeHtml(item.customerName || "")}</div>
          <div>产品ID：${escapeHtml(item.productInfoId || "")}</div>
          <div>交付ID：${escapeHtml(item.deliveryId || "")}</div>
          <div>回访人：${escapeHtml(item.engineerName || "")}</div>
          <div>任务状态：${escapeHtml(item.taskState || (item.ok ? "COMPLETED" : item.manual ? "MANUAL_REQUIRED" : "FAILED"))}</div>
        </div>
        ${item.visitLink ? `<div class="result-link">工单链接：<a href="${item.visitLink}" target="_blank" rel="noreferrer">${escapeHtml(item.visitLink)}</a></div>` : ""}
        ${item.error ? `<small>${escapeHtml(readableError(item.error))}</small>` : ""}
        ${item.manual ? `<small>备注为空，系统只创建工单，未继续处理与完成回访。</small>` : ""}
      </article>
    `);
  }
  return parts.join("");
}

function renderRunSummary(result) {
  const summary = result.summary || {};
  const session = result.session || {};
  const cards = [
    `<article class="summary-card"><strong>${summary.queuedCount || 0}</strong><span>执行队列</span></article>`,
    `<article class="summary-card"><strong>${summary.successCount || 0}</strong><span>成功</span></article>`,
    `<article class="summary-card"><strong>${summary.manualCount || 0}</strong><span>需人工处理</span></article>`,
    `<article class="summary-card"><strong>${summary.failedCount || 0}</strong><span>失败</span></article>`,
    `<article class="summary-card"><strong>${summary.skippedCount || 0}</strong><span>跳过</span></article>`,
  ];
  const sessionLine = session.userName || session.error
    ? `<article class="summary-card ${(session.ok === false || (session.expectedUserName && session.userName !== session.expectedUserName)) ? "warning" : ""}"><strong>${escapeHtml(session.userName || "未知账号")}</strong><span>执行账号 ${session.expectedUserName ? `（要求 ${escapeHtml(session.expectedUserName)}）` : ""}</span>${session.error ? `<span>会话检测提示：${escapeHtml(readableError(session.error))}</span>` : ""}</article>`
    : "";
  return `<div class="summary run-summary">${cards.join("")}${sessionLine}</div>`;
}

function renderResults(result) {
  elements.resultsPanel.classList.remove("hidden");
  const summaryHtml = renderRunSummary(result);
  if (isVisitWorkflow()) {
    elements.resultsBody.innerHTML = `${summaryHtml}${renderVisitResults(result)}`;
    return;
  }
  if (isInspectionWorkflow()) {
    elements.resultsBody.innerHTML = `${summaryHtml}${renderInspectionResults(result)}`;
    return;
  }
  elements.resultsBody.innerHTML = `${summaryHtml}${renderProactiveResults(result)}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 120000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function readableError(message) {
  const text = String(message || "");
  if (message === "ERR_NOT_SHULEI_ACCOUNT") return "当前登录账号不是舒磊，请切换到舒磊账号后重试";
  if (message === "ERR_ASSIGN_PERMISSION_CONTACT_INITIATOR") return "请联系工单发起人指定工单";
  if (message === "ERR_ASSIGN_NOT_EFFECTIVE") return "修改工单负责人未生效，请手动把负责人改为舒磊后再重试";
  if (message === "NO_FINISH_DEAL_PERMISSION") return "没有完成工单处理权限";
  if (message === "NO_SUBMIT_REVIEW_PERMISSION") return "没有提交工单审核权限";
  if (/^ERR_SCRIPT_TIMEOUT:/i.test(text)) return `执行超时（${text.split(":")[1] || "240s"}），请查看“执行步骤”定位卡点后重试`;
  if (message === "ERR_FRONTEND_TIMEOUT") return "请求超时，系统已停止等待。请重试一次或缩小勾选范围。";
  if (/Failed to set the 'timeout' property on 'XMLHttpRequest'/i.test(text)) {
    return "浏览器脚本使用了不兼容的超时写法（已修复）。请强制刷新页面后重试（Mac: Command+Shift+R）。";
  }
  if (/Failed to execute 'send' on 'XMLHttpRequest'|Failed to fetch/i.test(text)) {
    return "浏览器会话拦截了脚本接口请求，请确认使用 Google Chrome 普通窗口并保持 PTS 页面已登录后重试。";
  }
  return message || "";
}

async function handleUploadResponse(response) {
  const data = await response.json();
  if (!response.ok || !data.ok) {
    alert(readableError(data.error || data.message || "处理失败。"));
    return null;
  }
  state.uploadId = data.upload_id;
  state.rows = data.rows || [];
  state.precheck = null;
  renderPrecheck(null);
  renderSummary(data.summary || {});
  setPanelVisibility();
  renderRows();
  setWorkflowUI();
  return data;
}

elements.workflowMode.addEventListener("change", () => {
  state.workflow = elements.workflowMode.value;
  resetWorkflowData();
  setWorkflowUI();
});

elements.sourceExcel.addEventListener("click", () => {
  state.sourceMode = "excel";
  setSourceUI();
});

elements.sourceDingtalk.addEventListener("click", () => {
  state.sourceMode = "dingtalk";
  setSourceUI();
});

elements.fileInput.addEventListener("change", () => {
  const file = elements.fileInput.files[0];
  elements.fileName.textContent = file ? file.name : "未选择文件";
});

elements.globalVisitType.addEventListener("change", updateGlobalFeedbackByType);

elements.applyGlobal.addEventListener("click", () => {
  const type = elements.globalVisitType.value;
  for (const select of elements.rowsBody.querySelectorAll(".row-visit-type")) {
    select.value = type;
  }
});

elements.selectAll.addEventListener("click", () => {
  for (const checkbox of elements.rowsBody.querySelectorAll(".row-select")) {
    if (!checkbox.disabled) checkbox.checked = true;
  }
});

elements.unselectAll.addEventListener("click", () => {
  for (const checkbox of elements.rowsBody.querySelectorAll(".row-select")) {
    if (!checkbox.disabled) checkbox.checked = false;
  }
});

elements.uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = elements.fileInput.files[0];
  if (!file) {
    alert("请先选择一个 Excel 文件。");
    return;
  }

  const formData = new FormData();
  formData.append("file", file);

  elements.uploadSummary.classList.add("hidden");
  elements.resultsPanel.classList.add("hidden");
  elements.processBtn.disabled = true;
  try {
    const response = await fetchWithTimeout("/api/upload", {
      method: "POST",
      body: formData,
    }, 120000);

    const data = await handleUploadResponse(response);
    elements.processBtn.disabled = false;
    if (!data) return;
    updateGlobalFeedbackByType();
  } catch (error) {
    elements.processBtn.disabled = false;
    const message = error?.name === "AbortError" ? readableError("ERR_FRONTEND_TIMEOUT") : (error?.message || String(error));
    alert(`上传失败：${message}`);
  }
});

elements.syncDingtalk.addEventListener("click", async () => {
  const source = currentDingtalkSource();
  if (!source) {
    alert("当前工作流没有配置钉钉文档。");
    return;
  }

  elements.uploadSummary.classList.add("hidden");
  elements.resultsPanel.classList.add("hidden");
  elements.processBtn.disabled = true;
  elements.syncDingtalk.disabled = true;
  elements.syncDingtalk.textContent = "同步中...";
  try {
    const response = await fetchWithTimeout("/api/dingtalk/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workflow: currentWorkflow() }),
    }, 180000);

    elements.syncDingtalk.disabled = false;
    elements.syncDingtalk.textContent = "同步并预览当前钉钉文档";

    const data = await handleUploadResponse(response);
    elements.processBtn.disabled = false;
    if (!data) return;
    updateGlobalFeedbackByType();
  } catch (error) {
    elements.syncDingtalk.disabled = false;
    elements.syncDingtalk.textContent = "同步并预览当前钉钉文档";
    elements.processBtn.disabled = false;
    const message = error?.name === "AbortError" ? readableError("ERR_FRONTEND_TIMEOUT") : (error?.message || String(error));
    alert(`同步失败：${message}`);
  }
});

elements.processBtn.addEventListener("click", async () => {
  if (!state.uploadId) {
    alert(currentSource() === "dingtalk" ? "请先同步钉钉文档。" : "请先上传 Excel。");
    return;
  }

  const rows = collectRowsForProcess();
  const selectedCount = rows.filter((row) => row.selected).length;
  if (!selectedCount) {
    alert("请至少勾选一行。");
    return;
  }

  elements.processBtn.disabled = true;
  elements.processBtn.textContent = "预检中...";

  try {
    const precheckResponse = await fetchWithTimeout("/api/precheck", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        upload_id: state.uploadId,
        workflow: currentWorkflow(),
        rows,
      }),
    }, 60000);
    const precheckData = await precheckResponse.json();
    if (!precheckResponse.ok || !precheckData.ok) {
      elements.processBtn.disabled = false;
      setWorkflowUI();
      alert(readableError(precheckData.error || precheckData.message || "预检失败。"));
      return;
    }

    renderPrecheck(precheckData.precheck || null);
    if (!precheckData?.precheck?.ready) {
      elements.processBtn.disabled = false;
      setWorkflowUI();
      alert("预检后没有可执行任务，请先处理预检提示再重试。");
      return;
    }
    if (precheckData?.precheck?.session?.ok !== false && precheckData?.precheck?.session?.accountOk === false) {
      elements.processBtn.disabled = false;
      setWorkflowUI();
      alert("当前登录账号不是舒磊，请切换到舒磊账号后再执行。");
      return;
    }

    elements.processBtn.textContent = "处理中...";

    const response = await fetchWithTimeout("/api/process", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        upload_id: state.uploadId,
        workflow: currentWorkflow(),
        precheck_id: precheckData?.precheck?.id || "",
      }),
    }, 260000);
    const data = await response.json();

    elements.processBtn.disabled = false;
    setWorkflowUI();

    if (!response.ok || !data.ok) {
      alert(readableError(data.error || data.message || "处理失败。"));
      return;
    }

    renderResults(data.result);
  } catch (error) {
    elements.processBtn.disabled = false;
    setWorkflowUI();
    const message = error?.name === "AbortError" ? readableError("ERR_FRONTEND_TIMEOUT") : (error?.message || String(error));
    alert(`处理失败：${message}`);
  }
});

updateGlobalFeedbackByType();
setWorkflowUI();

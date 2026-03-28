(() => {
  const config = window.__PTS_INSPECTION_CONFIG__ || {};
  const task = config.task || {};
  const LOCAL_API_BASE = "http://127.0.0.1:5050";
  const TRACE_KEY = "__PTS_INSPECTION_TRACE__";
  let currentStep = "INIT";

  function writeTrace(step, extra) {
    const lastStep = currentStep;
    if (step !== "FAILED") {
      currentStep = step;
    }
    try {
      localStorage.setItem(
        TRACE_KEY,
        JSON.stringify({
          workflow: "inspection",
          step,
          lastStep,
          at: new Date().toISOString(),
          workOrderId: task.workOrderId || "",
          customerName: task.customerName || "",
          ...(extra || {}),
        })
      );
    } catch (_error) {
      // ignore
    }
  }

  function gql(query, variables) {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/query", false);
    xhr.withCredentials = true;
    xhr.setRequestHeader("content-type", "application/json");
    try {
      xhr.send(JSON.stringify({ query, variables }));
    } catch (error) {
      throw new Error(`ERR_GQL_REQUEST:${currentStep}:${error && error.message ? error.message : String(error)}`);
    }
    if (xhr.status === 0) {
      throw new Error(`ERR_GQL_STATUS0:${currentStep}`);
    }
    const parsed = JSON.parse(xhr.responseText || "{}");
    if (parsed.errors && parsed.errors.length) {
      throw new Error(parsed.errors.map((item) => item.message).join("; "));
    }
    return parsed.data;
  }

  function queryMe() {
    return gql(
      `
      query {
        me {
          id
          name
          username
        }
      }
      `
    ).me;
  }

  function queryUser(search) {
    return gql(
      `
      query Users($search: UserSearchParam!, $pagination: Pagination) {
        listUser(search: $search, pagination: $pagination) {
          total
          data {
            id
            name
            username
            enabled
          }
        }
      }
      `,
      {
        search,
        pagination: { skip: 0, limit: 20 },
      }
    ).listUser;
  }

  function workOrderByID(id) {
    return gql(
      `
      query Detail($id: ID!) {
        workOrderByID(id: $id) {
          id
          type
          desc
          is_finished
          company {
            id
            name
            common_name
          }
          delivery {
            id
            user_list {
              id
              name
              username
            }
          }
          claim_by {
            id
            name
            username
          }
          check_by {
            id
            name
            username
          }
          current_stage {
            id
            name
            sequence
            finished_at
          }
          stages {
            id
            name
            sequence
            finished_at
            transactor {
              id
              name
            }
          }
          info {
            id
            note
            stage
            file {
              id
              filename
              archive
            }
          }
        }
      }
      `,
      { id }
    ).workOrderByID;
  }

  function updateDeliveryUsers(deliveryId, userIds) {
    return gql(
      `
      mutation UpdateDeliveryUsers($id: ID!, $user: [String!]!) {
        update_product_delivery_user_list(id: $id, user: $user)
      }
      `,
      { id: deliveryId, user: userIds }
    );
  }

  function updateClaimBy(id, claimBy) {
    return gql(
      `
      mutation UpdateClaimBy($id: ID!, $claim_by: ID!) {
        update_work_order_claim_by(id: $id, claim_by: $claim_by)
      }
      `,
      { id, claim_by: claimBy }
    );
  }

  function confirmStage(id, claimBy) {
    return gql(
      `
      mutation ConfirmStage($id: ID!, $claim_by: ID) {
        confirm_work_order_stage(id: $id, claim_by: $claim_by)
      }
      `,
      { id, claim_by: claimBy || null }
    );
  }

  function addWorkOrderInfo(id, note, fileIds) {
    return gql(
      `
      mutation AddInfo($id: ID!, $note: String, $file: [ID!]) {
        add_work_order_info(id: $id, note: $note, file: $file)
      }
      `,
      {
        id,
        note,
        file: fileIds,
      }
    );
  }

  function fetchLocalFileBytes(fileInfo) {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${LOCAL_API_BASE}/api/local-report-bytes`, false);
    xhr.setRequestHeader("content-type", "application/json");
    xhr.overrideMimeType("text/plain; charset=x-user-defined");
    try {
      xhr.send(JSON.stringify({ path: fileInfo.path }));
    } catch (error) {
      throw new Error(`读取本地巡检报告失败(${currentStep})：${error && error.message ? error.message : String(error)}`);
    }
    if (xhr.status < 200 || xhr.status >= 300) {
      let message = "";
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        message = parsed.error || "";
      } catch (_error) {
        message = xhr.responseText || "";
      }
      throw new Error(message || `读取本地巡检报告失败：${fileInfo.name || fileInfo.path || ""}`);
    }
    const text = xhr.responseText || "";
    const bytes = new Uint8Array(text.length);
    for (let index = 0; index < text.length; index += 1) {
      bytes[index] = text.charCodeAt(index) & 0xff;
    }
    return {
      name: xhr.getResponseHeader("X-Local-File-Name") || fileInfo.name,
      mimeType: xhr.getResponseHeader("Content-Type") || fileInfo.mimeType || "application/octet-stream",
      bytes,
    };
  }

  function uploadFile(fileInfo) {
    const localFile = fetchLocalFileBytes(fileInfo);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload", false);
    xhr.withCredentials = true;
    const form = new FormData();
    const blob = new Blob([localFile.bytes], { type: localFile.mimeType || fileInfo.mimeType || "application/octet-stream" });
    form.append("file", blob, localFile.name || fileInfo.name);
    try {
      xhr.send(form);
    } catch (error) {
      throw new Error(`上传巡检报告失败(${currentStep})：${error && error.message ? error.message : String(error)}`);
    }
    const parsed = JSON.parse(xhr.responseText || "{}");
    if (xhr.status < 200 || xhr.status >= 300 || parsed.err !== 0 || !parsed.id) {
      throw new Error(parsed.msg || `上传巡检报告失败：${localFile.name || fileInfo.name || ""}`);
    }
    return {
      ...parsed,
      filename: fileInfo.name || localFile.name || parsed.filename,
    };
  }

  function createDisplayNote(uploadedFiles) {
    return uploadedFiles.map((item) => `[${item.filename}](/f/${item.id})`).join("\\n");
  }

  function collectAttachedFileNames(infoList) {
    const names = new Set();
    for (const item of infoList || []) {
      for (const file of item.file || []) {
        if (file && file.filename) {
          names.add(file.filename);
        }
      }
    }
    return names;
  }

  function getMissingReportFiles(infoList, reportFiles) {
    const existingNames = collectAttachedFileNames(infoList);
    return (reportFiles || []).filter((item) => !existingNames.has(item.name));
  }

  function hasAttachedFiles(infoList, fileNames) {
    const existingNames = collectAttachedFileNames(infoList);
    return fileNames.every((name) => existingNames.has(name));
  }

  function supportedAutoStages() {
    return ["begin_deal", "deal_complete", "check_work_order", "finished"];
  }

  function normalizeIdentity(value) {
    return String(value || "")
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
      .replace(/\s+/g, "")
      .trim()
      .toLowerCase();
  }

  function isShuleiUser(user) {
    if (!user) return false;
    const normalizedName = normalizeIdentity(user.name);
    const normalizedUsername = normalizeIdentity(user.username);
    return normalizedName === normalizeIdentity("舒磊") || normalizedUsername === "lei.shu";
  }

  function ensureShulei(me) {
    if (isShuleiUser(me)) {
      return me;
    }
    const list = queryUser({ username: "lei.shu" });
    if (list.data && list.data.length) {
      return list.data[0];
    }
    throw new Error("未找到用户 舒磊");
  }

  function fail(message, detail) {
    writeTrace("FAILED", { error: message });
    return JSON.stringify({
      ok: false,
      manual: false,
      error: message,
      step: currentStep,
      ...detail,
    });
  }

  try {
    writeTrace("VALIDATE_INPUT");
    if (!task.workOrderId) {
      return fail("缺少巡检工单 ID", { row_id: task.row_id });
    }

    writeTrace("QUERY_ME");
    const me = queryMe();
    if (!isShuleiUser(me)) {
      return fail("ERR_NOT_SHULEI_ACCOUNT", {
        row_id: task.row_id,
        currentUser: me ? me.name : "",
        currentUsername: me ? me.username : "",
      });
    }
    writeTrace("RESOLVE_SHULEI_USER");
    const shulei = ensureShulei(me);
    const result = {
      ok: false,
      manual: false,
      row_id: task.row_id,
      workOrderId: task.workOrderId,
      workOrderLink: task.workOrderLink || "",
      customerName: task.customerName || "",
      assigneeName: shulei.name,
      reportNames: (task.reportFiles || []).map((item) => item.name),
      expectedReportCount: (task.reportFiles || []).length,
      uploadedReportCount: 0,
      attachedReportCount: 0,
      missingReportNames: [],
      uploadedReportNames: [],
      uploadSkippedReason: "",
      allExpectedReportsAttached: false,
      finalStage: null,
      error: null,
      step: currentStep,
    };

    writeTrace("LOAD_WORK_ORDER");
    let detail = workOrderByID(task.workOrderId);
    if (!detail) {
      throw new Error("未找到巡检工单详情");
    }

    result.customerName = result.customerName || (detail.company && detail.company.name) || "";

    const permissionSensitive = (error) =>
      /permission|权限|forbidden|not allowed|no permission/i.test(error.message || String(error));

    const alreadyAssignedToShulei = detail.claim_by && detail.claim_by.id === shulei.id;
    if (!alreadyAssignedToShulei) {
      try {
        writeTrace("ASSIGN_OWNER_PREPARE");
        const existingUserIds = new Set((detail.delivery && detail.delivery.user_list || []).map((item) => item.id));
        if (!existingUserIds.has(shulei.id)) {
          writeTrace("ASSIGN_OWNER_ADD_TO_DELIVERY");
          const userIds = Array.from(existingUserIds);
          userIds.push(shulei.id);
          updateDeliveryUsers(detail.delivery.id, userIds);
          detail = workOrderByID(task.workOrderId);
        }

        if (!detail.claim_by || detail.claim_by.id !== shulei.id) {
          writeTrace("ASSIGN_OWNER_UPDATE_CLAIMER");
          updateClaimBy(task.workOrderId, shulei.id);
          detail = workOrderByID(task.workOrderId);
        }
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "ERR_ASSIGN_PERMISSION_CONTACT_INITIATOR";
          result.step = currentStep;
          writeTrace("FAILED", { error: result.error });
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (!detail.claim_by || detail.claim_by.id !== shulei.id) {
      result.manual = true;
      result.error = "ERR_ASSIGN_NOT_EFFECTIVE";
      result.step = currentStep;
      writeTrace("FAILED", { error: result.error });
      return JSON.stringify(result);
    }

    if (!detail.current_stage) {
      throw new Error("巡检工单缺少当前阶段");
    }

    if (detail.current_stage.id === "assign_cliamer") {
      try {
        writeTrace("ASSIGN_OWNER_CONFIRM_STAGE");
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "ERR_ASSIGN_PERMISSION_CONTACT_INITIATOR";
          result.step = currentStep;
          writeTrace("FAILED", { error: result.error });
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (!supportedAutoStages().includes(detail.current_stage.id)) {
      throw new Error(`当前阶段不支持自动闭环：${detail.current_stage.name}`);
    }

    const fileNames = (task.reportFiles || []).map((item) => item.name);
    writeTrace("CHECK_REPORT_ATTACHMENT", { expectedReportCount: fileNames.length });
    let missingReportFiles = getMissingReportFiles(detail.info, task.reportFiles || []);
    result.missingReportNames = missingReportFiles.map((item) => item.name);
    if (task.reportFiles && task.reportFiles.length && missingReportFiles.length) {
      const uploadedFiles = [];
      const uploadErrors = [];
      for (const item of missingReportFiles) {
        try {
          writeTrace("UPLOAD_REPORT", { reportName: item.name });
          uploadedFiles.push(uploadFile(item));
        } catch (error) {
          uploadErrors.push(`${item.name}: ${error && error.message ? error.message : String(error)}`);
        }
      }
      if (uploadErrors.length) {
        result.error = `巡检报告上传失败：${uploadErrors.join(" ; ")}`;
        result.step = currentStep;
        writeTrace("FAILED", { error: result.error });
        return JSON.stringify(result);
      }
      writeTrace("ADD_WORK_ORDER_INFO");
      addWorkOrderInfo(task.workOrderId, createDisplayNote(uploadedFiles), uploadedFiles.map((item) => item.id));
      result.uploadedReportCount = uploadedFiles.length;
      result.uploadedReportNames = uploadedFiles.map((item) => item.filename);
      writeTrace("RELOAD_WORK_ORDER_AFTER_UPLOAD");
      detail = workOrderByID(task.workOrderId);
      missingReportFiles = getMissingReportFiles(detail.info, task.reportFiles || []);
      result.missingReportNames = missingReportFiles.map((item) => item.name);
      result.attachedReportCount = fileNames.length - result.missingReportNames.length;
      result.allExpectedReportsAttached = result.missingReportNames.length === 0;
    } else {
      if ((task.reportFiles || []).length) {
        result.uploadSkippedReason = "工单已存在同名报告，本次未重复上传";
      }
      result.attachedReportCount = fileNames.length - result.missingReportNames.length;
      result.allExpectedReportsAttached = hasAttachedFiles(detail.info, fileNames);
    }
    if (!result.allExpectedReportsAttached) {
      result.error = `巡检报告未上传完整，缺少：${result.missingReportNames.join(" / ") || "未知文件"}`;
      result.step = currentStep;
      writeTrace("FAILED", { error: result.error });
      return JSON.stringify(result);
    }

    if (detail.current_stage.id === "begin_deal") {
      try {
        writeTrace("CONFIRM_BEGIN_DEAL");
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "NO_FINISH_DEAL_PERMISSION";
          result.step = currentStep;
          writeTrace("FAILED", { error: result.error });
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (detail.current_stage.id === "deal_complete") {
      try {
        writeTrace("CONFIRM_DEAL_COMPLETE");
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "NO_SUBMIT_REVIEW_PERMISSION";
          result.step = currentStep;
          writeTrace("FAILED", { error: result.error });
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    result.finalStage = detail.current_stage ? detail.current_stage.id : null;
    result.ok = ["check_work_order", "finished"].includes(result.finalStage) && result.allExpectedReportsAttached;
    if (!result.ok) {
      result.error = result.error || "巡检工单未成功推进到审核阶段";
      writeTrace("FAILED", { error: result.error, finalStage: result.finalStage || "" });
    } else {
      writeTrace("DONE", { finalStage: result.finalStage || "" });
    }
    result.step = currentStep;

    return JSON.stringify(result);
  } catch (error) {
    writeTrace("FAILED", { error: error && error.message ? error.message : String(error) });
    return JSON.stringify({
      ok: false,
      manual: false,
      row_id: task.row_id,
      workOrderId: task.workOrderId || "",
      workOrderLink: task.workOrderLink || "",
      customerName: task.customerName || "",
      error: error && error.message ? error.message : String(error),
      step: currentStep,
    });
  }
})();

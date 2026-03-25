(() => {
  const config = window.__PTS_INSPECTION_CONFIG__ || {};
  const task = config.task || {};
  const LOCAL_API_BASE = "http://127.0.0.1:5050";

  function gql(query, variables) {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/query", false);
    xhr.withCredentials = true;
    xhr.setRequestHeader("content-type", "application/json");
    xhr.send(JSON.stringify({ query, variables }));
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
    xhr.send(JSON.stringify({ path: fileInfo.path }));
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
    xhr.send(form);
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

  function ensureShulei(me) {
    if (me && me.name === "舒磊") {
      return me;
    }
    const list = queryUser({ username: "lei.shu" });
    if (list.data && list.data.length) {
      return list.data[0];
    }
    throw new Error("未找到用户 舒磊");
  }

  function fail(message, detail) {
    return JSON.stringify({
      ok: false,
      manual: false,
      error: message,
      ...detail,
    });
  }

  try {
    if (!task.workOrderId) {
      return fail("缺少巡检工单 ID", { row_id: task.row_id });
    }

    const me = queryMe();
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
      allExpectedReportsAttached: false,
      finalStage: null,
      error: null,
    };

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
        const existingUserIds = new Set((detail.delivery && detail.delivery.user_list || []).map((item) => item.id));
        if (!existingUserIds.has(shulei.id)) {
          const userIds = Array.from(existingUserIds);
          userIds.push(shulei.id);
          updateDeliveryUsers(detail.delivery.id, userIds);
          detail = workOrderByID(task.workOrderId);
        }

        if (!detail.claim_by || detail.claim_by.id !== shulei.id) {
          updateClaimBy(task.workOrderId, shulei.id);
          detail = workOrderByID(task.workOrderId);
        }
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "没有指定工单负责人权限";
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (!detail.current_stage) {
      throw new Error("巡检工单缺少当前阶段");
    }

    if (detail.current_stage.id === "assign_cliamer") {
      try {
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "没有指定工单负责人权限";
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (!supportedAutoStages().includes(detail.current_stage.id)) {
      throw new Error(`当前阶段不支持自动闭环：${detail.current_stage.name}`);
    }

    const fileNames = (task.reportFiles || []).map((item) => item.name);
    let missingReportFiles = getMissingReportFiles(detail.info, task.reportFiles || []);
    result.missingReportNames = missingReportFiles.map((item) => item.name);
    if (task.reportFiles && task.reportFiles.length && missingReportFiles.length) {
      const uploadedFiles = missingReportFiles.map((item) => uploadFile(item));
      addWorkOrderInfo(task.workOrderId, createDisplayNote(uploadedFiles), uploadedFiles.map((item) => item.id));
      result.uploadedReportCount = uploadedFiles.length;
      result.uploadedReportNames = uploadedFiles.map((item) => item.filename);
      detail = workOrderByID(task.workOrderId);
      result.missingReportNames = [];
      result.attachedReportCount = fileNames.length;
      result.allExpectedReportsAttached = uploadedFiles.length === fileNames.length;
    } else {
      result.attachedReportCount = fileNames.length - result.missingReportNames.length;
      result.allExpectedReportsAttached = hasAttachedFiles(detail.info, fileNames);
    }
    if (!result.allExpectedReportsAttached) {
      result.error = `巡检报告未上传完整，缺少：${result.missingReportNames.join(" / ") || "未知文件"}`;
      return JSON.stringify(result);
    }

    if (detail.current_stage.id === "begin_deal") {
      try {
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "NO_FINISH_DEAL_PERMISSION";
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    if (detail.current_stage.id === "deal_complete") {
      try {
        confirmStage(task.workOrderId, shulei.id);
        detail = workOrderByID(task.workOrderId);
      } catch (error) {
        if (permissionSensitive(error)) {
          result.manual = true;
          result.error = "NO_SUBMIT_REVIEW_PERMISSION";
          return JSON.stringify(result);
        }
        throw error;
      }
    }

    result.finalStage = detail.current_stage ? detail.current_stage.id : null;
    result.ok = ["check_work_order", "finished"].includes(result.finalStage) && result.allExpectedReportsAttached;
    if (!result.ok) {
      result.error = result.error || "巡检工单未成功推进到审核阶段";
    }

    return JSON.stringify(result);
  } catch (error) {
    return JSON.stringify({
      ok: false,
      manual: false,
      row_id: task.row_id,
      workOrderId: task.workOrderId || "",
      workOrderLink: task.workOrderLink || "",
      customerName: task.customerName || "",
      error: error && error.message ? error.message : String(error),
    });
  }
})();

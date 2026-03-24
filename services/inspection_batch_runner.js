(() => {
  const config = window.__PTS_INSPECTION_CONFIG__ || {};
  const task = config.task || {};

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

  function hexToBytes(hex) {
    const length = Math.floor(hex.length / 2);
    const bytes = new Uint8Array(length);
    for (let index = 0; index < length; index += 1) {
      bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
  }

  function uploadFile(fileInfo) {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload", false);
    xhr.withCredentials = true;
    const form = new FormData();
    const bytes = hexToBytes(fileInfo.base64 || "");
    const blob = new Blob([bytes], { type: fileInfo.mimeType || "application/octet-stream" });
    form.append("file", blob, fileInfo.name);
    xhr.send(form);
    const parsed = JSON.parse(xhr.responseText || "{}");
    if (xhr.status < 200 || xhr.status >= 300 || parsed.err !== 0 || !parsed.id) {
      throw new Error(parsed.msg || "上传巡检报告失败");
    }
    return parsed;
  }

  function createDisplayNote(uploadedFiles) {
    return uploadedFiles.map((item) => `[${item.filename}](/f/${item.id})`).join("\\n");
  }

  function hasAttachedFiles(infoList, fileNames) {
    return (infoList || []).some((item) => {
      const existingNames = new Set((item.file || []).map((file) => file.filename));
      return fileNames.every((name) => existingNames.has(name));
    });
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
      uploadedReportCount: 0,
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

    if (detail.current_stage.id === "begin_deal") {
      confirmStage(task.workOrderId, null);
      detail = workOrderByID(task.workOrderId);
    }

    if (!["deal_complete", "check_work_order", "finished"].includes(detail.current_stage.id)) {
      throw new Error(`当前阶段不支持自动闭环：${detail.current_stage.name}`);
    }

    const fileNames = (task.reportFiles || []).map((item) => item.name);
    if (task.reportFiles && task.reportFiles.length && !hasAttachedFiles(detail.info, fileNames)) {
      const uploadedFiles = (task.reportFiles || []).map((item) => uploadFile(item));
      addWorkOrderInfo(task.workOrderId, createDisplayNote(uploadedFiles), uploadedFiles.map((item) => item.id));
      result.uploadedReportCount = uploadedFiles.length;
      detail = workOrderByID(task.workOrderId);
    }

    if (detail.current_stage.id === "deal_complete") {
      confirmStage(task.workOrderId, null);
      detail = workOrderByID(task.workOrderId);
    }

    result.finalStage = detail.current_stage ? detail.current_stage.id : null;
    result.ok = ["check_work_order", "finished"].includes(result.finalStage);
    if (!result.ok) {
      result.error = "巡检工单未成功推进到审核阶段";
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

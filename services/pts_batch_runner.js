(() => {
  const config = window.__PTS_BATCH_CONFIG__ || {};
  const tasks = config.tasks || [];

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

  function scoreContact(item, preferredName) {
    const contact = item.contact;
    const text = [contact.name, contact.duty, contact.meta].filter(Boolean).join(" ");
    let score = 0;

    if (preferredName) {
      if (contact.name === preferredName) score += 100;
      else if (contact.name && contact.name.includes(preferredName)) score += 60;
      else if (preferredName.includes(contact.name)) score += 40;
    }

    if (item.return_visit) score += 25;
    if (contact.phone) score += 3;
    if (contact.email) score += 2;
    if (/(运维|管理员|工程师|技术|安全|负责人|使用|接口人|经办|老师|主任)/.test(text)) score += 20;
    if (/(经理|总监)/.test(text)) score += 5;
    if (/(采购|销售|商务|财务|法务|招标|合同)/.test(text)) score -= 30;

    return score;
  }

  function pickContact(detail, preferredName) {
    const seen = new Map();
    const deliveryContacts = (detail.contact_list || []).map((item) => ({
      contact: item.contact,
      return_visit: !!item.return_visit,
    }));
    const companyContacts = ((detail.project || {}).company || {}).contact || [];

    for (const item of deliveryContacts) {
      if (item.contact && item.contact.id) seen.set(item.contact.id, item);
    }
    for (const contact of companyContacts) {
      if (!contact || !contact.id) continue;
      if (!seen.has(contact.id)) seen.set(contact.id, { contact, return_visit: false });
    }

    return (
      Array.from(seen.values())
        .map((item) => ({ ...item, score: scoreContact(item, preferredName) }))
        .sort((a, b) => b.score - a.score)[0] || null
    );
  }

  function uniqueProducts(detail) {
    const map = new Map();
    const all = [];
    for (const item of detail.product_info || []) {
      if (item && item.product_detail) all.push(item.product_detail);
    }
    for (const item of detail.item_list || []) {
      if (item && item.product_detail) all.push(item.product_detail);
    }
    for (const item of all) {
      if (!item.product || !item.form) continue;
      const key = `${item.product.id}__${item.form.id}`;
      if (!map.has(key)) map.set(key, item);
    }
    return Array.from(map.values());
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

  function queryDelivery(deliveryId) {
    return gql(
      `
      query Delivery($id: ID!) {
        product_delivery_by_id(id: $id) {
          id
          project {
            id
            name
            company {
              id
              name
              contact {
                id
                name
                phone
                email
                duty
                meta
                need_notice
              }
            }
          }
          contact_list {
            contact {
              id
              name
              phone
              email
              duty
              meta
              need_notice
            }
            return_visit
          }
          product_info {
            id
            product_detail {
              product {
                id
                name
              }
              form {
                id
                name
              }
            }
          }
          item_list {
            id
            product_detail {
              product {
                id
                name
              }
              form {
                id
                name
              }
            }
          }
        }
      }
      `,
      { id: deliveryId }
    ).product_delivery_by_id;
  }

  function visitParamDataByCompany(companyId) {
    return gql(
      `
      query VisitParam($companyId: String!) {
        visit_param_data_by_company_id(company_id: $companyId) {
          delivery_id
          delivery_type
          project_name
          products {
            product {
              id
              name
            }
            form {
              id
              name
            }
          }
        }
      }
      `,
      { companyId }
    ).visit_param_data_by_company_id;
  }

  function listVisits(deliveryId) {
    return gql(
      `
      query Visits($deliveryId: ID!) {
        list_visit(
          search: { delivery_id: $deliveryId }
          pagination: { skip: 0, limit: 100 }
        ) {
          total
          data {
            id
            type
            finished
            created_at
            visitor {
              id
              name
            }
            content_list {
              id
              product_detail {
                product {
                  id
                  name
                }
                form {
                  id
                  name
                }
              }
            }
          }
        }
      }
      `,
      { deliveryId }
    ).list_visit;
  }

  function createVisit(input) {
    return gql(
      `
      mutation CreateVisit($input: InputVisit!) {
        create_visit(input: $input)
      }
      `,
      { input }
    );
  }

  function processVisit(visitId, contactId, contentList, feedbackNote) {
    return gql(
      `
      mutation ProcessVisit(
        $id: ID!
        $contact_list: [InputVisitContact!]!
        $way: VisitWay!
        $visit_time: Time!
        $content_list: [InputProcessVisitContent!]!
      ) {
        process_visit(
          id: $id
          contact_list: $contact_list
          way: $way
          visit_time: $visit_time
          content_list: $content_list
        )
      }
      `,
      {
        id: visitId,
        contact_list: [
          {
            contact_id: contactId,
            visit_object: true,
            note: "无",
          },
        ],
        way: "phone",
        visit_time: new Date().toISOString(),
        content_list: contentList.map((item) => ({
          id: item.id,
          score: "five",
          feedback_note: feedbackNote,
        })),
      }
    );
  }

  function finishVisit(visitId) {
    return gql(
      `
      mutation FinishVisit($id: ID!) {
        finish_visit(id: $id)
      }
      `,
      { id: visitId }
    );
  }

  function visitDetail(visitId) {
    return gql(
      `
      query VisitDetail($id: ID!) {
        visit_detail(id: $id) {
          id
          type
          finished
          way
          visit_time
          visitor {
            id
            name
          }
          contact_list {
            contact {
              id
              name
            }
            visit_object
            note
          }
          content_list {
            id
            score
            feedback_note
            product_detail {
              product {
                id
                name
              }
              form {
                id
                name
              }
            }
          }
        }
      }
      `,
      { id: visitId }
    ).visit_detail;
  }

  function findNewVisit(before, after, meId, visitType) {
    const beforeIds = new Set((before.data || []).map((item) => item.id));
    return (
      (after.data || [])
        .filter((item) => !beforeIds.has(item.id) && item.type === visitType && item.visitor && item.visitor.id === meId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null
    );
  }

  function verifyProcessed(visit, meId, visitType, feedbackNote) {
    const scoreOk = (visit.content_list || []).every((item) => item.score === "five");
    const noteOk = (visit.content_list || []).every((item) => item.feedback_note === feedbackNote);
    return (
      visit &&
      visit.type === visitType &&
      visit.visitor &&
      visit.visitor.id === meId &&
      visit.way === "phone" &&
      !!visit.visit_time &&
      scoreOk &&
      noteOk
    );
  }

  const result = { me: null, items: [] };

  try {
    const me = queryMe();
    result.me = me;

    for (const task of tasks) {
      const row = {
        row_id: task.row_id,
        deliveryId: task.deliveryId,
        ptsLink: task.ptsLink || "",
        customerName: task.customerName || "",
        preferredContactName: task.preferredContactName || "",
        visitType: task.visitType,
        ok: false,
        companyName: null,
        contactName: null,
        visitId: null,
        visitLink: null,
        processedVerified: false,
        finishedVerified: false,
        error: null,
      };

      try {
        const detail = queryDelivery(task.deliveryId);
        if (!detail) throw new Error("未查询到交付详情");

        row.companyName = detail.project && detail.project.company ? detail.project.company.name : "";
        const contactChoice = pickContact(detail, task.preferredContactName);
        if (!contactChoice) throw new Error("未找到可用联系人");
        row.contactName = contactChoice.contact.name;

        let products = uniqueProducts(detail);
        if (task.visitType === "client") {
          const companyId = detail.project && detail.project.company ? detail.project.company.id : null;
          const visitParams = companyId ? visitParamDataByCompany(companyId) : [];
          const matched = (visitParams || []).find(
            (item) => item.delivery_id === task.deliveryId && item.delivery_type === "product_delivery"
          );
          if (!matched) throw new Error("未找到客户满意度调研可用商品");
          products = matched.products || [];
        }
        if (!products.length) throw new Error("未找到商品类别");

        const before = listVisits(task.deliveryId);

        createVisit({
          company_id: detail.project.company.id,
          visitor_id: me.id,
          type: task.visitType,
          contact_list: [
            {
              contact_id: contactChoice.contact.id,
              visit_object: true,
              note: "无",
            },
          ],
          content_list: products.map((item) => ({
            product_detail: {
              product: item.product.id,
              form: item.form.id,
            },
            delivery_list: [
              {
                delivery_id: task.deliveryId,
                delivery_type: "product_delivery",
              },
            ],
          })),
        });

        const afterCreate = listVisits(task.deliveryId);
        const created = findNewVisit(before, afterCreate, me.id, task.visitType);
        if (!created) throw new Error("创建后未找到新回访单");

        row.visitId = created.id;
        row.visitLink = `${location.origin}/return-visit/detail/${created.id}`;

        const createdDetail = visitDetail(created.id);
        processVisit(created.id, contactChoice.contact.id, createdDetail.content_list || [], task.feedbackNote);

        const processed = visitDetail(created.id);
        row.processedVerified = verifyProcessed(processed, me.id, task.visitType, task.feedbackNote);
        if (!row.processedVerified) {
          throw new Error("处理后校验失败，未执行完成回访");
        }

        finishVisit(created.id);

        const finished = visitDetail(created.id);
        row.finishedVerified = !!finished.finished;
        row.ok = row.processedVerified && row.finishedVerified;
        if (!row.ok) throw new Error("完成回访后校验失败");
      } catch (error) {
        row.error = error && error.message ? error.message : String(error);
      }

      result.items.push(row);
    }
  } catch (error) {
    result.fatal = error && error.message ? error.message : String(error);
  }

  return JSON.stringify(result);
})()

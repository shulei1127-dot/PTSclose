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

  function normalize(value) {
    return String(value || "").replace(/\s+/g, "").trim().toLowerCase();
  }

  function mapSatisfactionScore(raw) {
    const value = normalize(raw);
    if (!value) return null;
    if (["十分满意", "非常满意", "很满意", "5", "五星", "五分"].includes(value)) return "five";
    if (["满意", "4", "四星", "四分"].includes(value)) return "four";
    if (["一般", "3", "三星", "三分"].includes(value)) return "three";
    if (["不满意", "2", "二星", "二分"].includes(value)) return "two";
    if (["十分不满意", "非常不满意", "很不满意", "1", "一星", "一分"].includes(value)) return "one";
    return null;
  }

  function scoreContact(item, preferredName, preferredPhone) {
    const contact = item.contact;
    const text = [contact.name, contact.duty, contact.meta].filter(Boolean).join(" ");
    let score = 0;

    if (preferredName) {
      if (contact.name === preferredName) score += 120;
      else if (contact.name && contact.name.includes(preferredName)) score += 70;
      else if (preferredName.includes(contact.name)) score += 50;
    }

    if (preferredPhone) {
      const phone = String(contact.phone || "").replace(/\D+/g, "");
      const target = String(preferredPhone || "").replace(/\D+/g, "");
      if (phone && target) {
        if (phone === target) score += 120;
        else if (phone.endsWith(target) || target.endsWith(phone)) score += 80;
      }
    }

    if (item.return_visit) score += 25;
    if (contact.phone) score += 8;
    if (contact.email) score += 2;
    if (/(运维|管理员|工程师|技术|安全|负责人|使用|接口人|经办|老师|主任)/.test(text)) score += 20;
    if (/(经理|总监)/.test(text)) score += 4;
    if (/(采购|销售|商务|财务|法务|招标|合同)/.test(text)) score -= 30;

    return score;
  }

  function pickContact(detail, preferredName, preferredPhone) {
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
        .map((item) => ({ ...item, score: scoreContact(item, preferredName, preferredPhone) }))
        .sort((a, b) => b.score - a.score)[0] || null
    );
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
        }
      }
      `,
      { id: deliveryId }
    ).product_delivery_by_id;
  }

  function resolveDeliveryFromProduct(productInfoId) {
    const info = gql(
      `
      query ProductInfo($id: ID!) {
        productInfoByID(id: $id) {
          id
          delivery {
            id
            is_finish
            delivery_status
            project {
              id
              name
              company {
                id
                name
              }
            }
          }
          delivery_list {
            related_at
            delivery {
              id
              is_finish
              delivery_status
              project {
                id
                name
                company {
                  id
                  name
                }
              }
            }
          }
        }
      }
      `,
      { id: productInfoId }
    ).productInfoByID;

    if (!info) return null;
    if (info.delivery && info.delivery.id) return info.delivery;

    const candidates = (info.delivery_list || [])
      .map((item) => item.delivery)
      .filter((item) => item && item.id);

    const unfinished = candidates.find((item) => !item.is_finish);
    return unfinished || candidates[0] || null;
  }

  function queryEngineer(name) {
    const items = gql(
      `
      query FindUser($search: UserSearchParam!, $pagination: Pagination) {
        listUser(search: $search, pagination: $pagination) {
          data {
            id
            name
            username
            enabled
          }
        }
      }
      `,
      { search: { name, enabled: true }, pagination: { skip: 0, limit: 20 } }
    ).listUser.data;

    const exact = (items || []).find((item) => item.name === name);
    return exact || (items || []).find((item) => item.name && item.name.includes(name)) || null;
  }

  function visitParamDataByCompany(companyId) {
    return gql(
      `
      query VisitParam($companyId: String!) {
        visit_param_data_by_company_id(company_id: $companyId) {
          delivery_id
          delivery_type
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

  function processVisit(visitId, contactId, contentList, feedbackNote, score) {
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
          score,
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
          content_list {
            id
            score
            feedback_note
          }
        }
      }
      `,
      { id: visitId }
    ).visit_detail;
  }

  function findNewVisit(before, after, visitorId) {
    const beforeIds = new Set((before.data || []).map((item) => item.id));
    return (
      (after.data || [])
        .filter((item) => !beforeIds.has(item.id) && item.type === "client" && item.visitor && item.visitor.id === visitorId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null
    );
  }

  function verifyProcessed(visit, visitorId, feedbackNote, score) {
    const scoreOk = (visit.content_list || []).every((item) => item.score === score);
    const noteOk = (visit.content_list || []).every((item) => item.feedback_note === feedbackNote);
    return (
      visit &&
      visit.type === "client" &&
      visit.visitor &&
      visit.visitor.id === visitorId &&
      visit.way === "phone" &&
      !!visit.visit_time &&
      scoreOk &&
      noteOk
    );
  }

  const result = { items: [] };

  try {
    for (const task of tasks) {
      const row = {
        row_id: task.row_id,
        customerName: task.customerName || "",
        productInfoId: task.productInfoId || "",
        productLink: task.productLink || "",
        deliveryId: "",
        engineerName: task.engineerName || "",
        contactName: "",
        visitType: "client",
        visitId: null,
        visitLink: null,
        manual: false,
        ok: false,
        error: null,
      };

      try {
        const delivery = resolveDeliveryFromProduct(task.productInfoId);
        if (!delivery || !delivery.id) throw new Error("没有从产品 ID 解析到交付 ID");
        row.deliveryId = delivery.id;
        row.customerName = row.customerName || (((delivery.project || {}).company || {}).name || "");

        const detail = queryDelivery(delivery.id);
        if (!detail) throw new Error("未查询到交付详情");

        const engineer = queryEngineer(task.engineerName);
        if (!engineer) throw new Error(`没有找到对接工程师“${task.engineerName}”`);

        const contactChoice = pickContact(detail, task.preferredContactName, task.preferredContactPhone);
        if (!contactChoice) throw new Error("未找到可用回访联系人");
        row.contactName = contactChoice.contact.name;

        const companyId = detail.project && detail.project.company ? detail.project.company.id : null;
        const visitParams = companyId ? visitParamDataByCompany(companyId) : [];
        const matched = (visitParams || []).find(
          (item) => item.delivery_id === delivery.id && item.delivery_type === "product_delivery"
        );
        if (!matched || !(matched.products || []).length) {
          throw new Error("未找到客户满意度调研可用商品");
        }

        const before = listVisits(delivery.id);
        createVisit({
          company_id: detail.project.company.id,
          visitor_id: engineer.id,
          type: "client",
          contact_list: [
            {
              contact_id: contactChoice.contact.id,
              visit_object: true,
              note: "无",
            },
          ],
          content_list: (matched.products || []).map((item) => ({
            product_detail: {
              product: item.product.id,
              form: item.form.id,
            },
            delivery_list: [
              {
                delivery_id: delivery.id,
                delivery_type: "product_delivery",
              },
            ],
          })),
        });

        const afterCreate = listVisits(delivery.id);
        const created = findNewVisit(before, afterCreate, engineer.id);
        if (!created) throw new Error("创建后未找到新回访单");

        row.visitId = created.id;
        row.visitLink = `${location.origin}/return-visit/detail/${created.id}`;

        if (task.manualOnly) {
          row.manual = true;
          result.items.push(row);
          continue;
        }

        const score = mapSatisfactionScore(task.satisfactionRaw);
        if (!score) throw new Error(`无法识别产品使用满意度“${task.satisfactionRaw}”`);

        const createdDetail = visitDetail(created.id);
        processVisit(created.id, contactChoice.contact.id, createdDetail.content_list || [], task.feedbackNote, score);

        const processed = visitDetail(created.id);
        if (!verifyProcessed(processed, engineer.id, task.feedbackNote, score)) {
          throw new Error("处理后校验失败，未执行完成回访");
        }

        finishVisit(created.id);
        const finished = visitDetail(created.id);
        row.ok = !!finished.finished;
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
})();

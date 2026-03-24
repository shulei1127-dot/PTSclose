(() => {
  const config = window.__DINGTALK_IMPORT_CONFIG__ || {};
  let activeDocument = document;

  function normalizeText(value) {
    return String(value || "").replace(/\n+/g, " / ").replace(/\s+/g, " ").trim();
  }

  function wait(milliseconds) {
    const endAt = Date.now() + milliseconds;
    while (Date.now() < endAt) {
      // Busy wait is acceptable here because the script runs synchronously in Chrome automation.
    }
  }

  function queryAll(selector) {
    return [...activeDocument.querySelectorAll(selector)];
  }

  function resolveDocument() {
    const iframe = document.querySelector("iframe#wiki-notable-iframe") || document.querySelector("iframe");
    const iframeDocument = iframe?.contentDocument || null;
    const localHeaders = [...document.querySelectorAll(".header-title")];
    const iframeHeaders = iframeDocument ? [...iframeDocument.querySelectorAll(".header-title")] : [];

    if (iframeHeaders.length) {
      activeDocument = iframeDocument;
      return iframeDocument;
    }

    if (localHeaders.length) {
      activeDocument = document;
      return document;
    }

    activeDocument = iframeDocument || document;
    return activeDocument;
  }

  function waitForGrid(maxAttempts = 80, interval = 250) {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const resolvedDocument = resolveDocument();
      const headers = [...resolvedDocument.querySelectorAll(".header-title")];
      const gridCells = [...resolvedDocument.querySelectorAll("[role=gridcell]")];
      if (headers.length && gridCells.length) {
        return resolvedDocument;
      }
      wait(interval);
    }
    return resolveDocument();
  }

  function uniqueHeaders() {
    const items = queryAll(".header-title")
      .map((element) => ({
        text: normalizeText(element.innerText),
        col: element.parentElement?.parentElement?.getAttribute("aria-colindex") || "",
        left: Math.round(element.getBoundingClientRect().left),
      }))
      .filter((item) => item.text);

    items.sort((a, b) => {
      const colA = Number(itemOrDefault(a.col));
      const colB = Number(itemOrDefault(b.col));
      if (colA && colB) return colA - colB;
      return a.left - b.left;
    });

    const deduped = [];
    for (const item of items) {
      const last = deduped[deduped.length - 1];
      if (last && ((last.col && item.col && last.col === item.col) || (last.text === item.text && Math.abs(last.left - item.left) <= 8))) {
        continue;
      }
      deduped.push(item);
    }
    return deduped;
  }

  function itemOrDefault(value) {
    return value || "";
  }

  function findScroller(headers) {
    const preferred =
      activeDocument.querySelector(".grid-view.normal-grid") ||
      activeDocument.querySelector(".grid-view") ||
      activeDocument.querySelector("[role=grid]")?.parentElement ||
      queryAll("div")
        .filter((element) => element.scrollHeight > element.clientHeight + 100)
        .sort((a, b) => b.clientHeight - a.clientHeight)[0];
    if (preferred && preferred.clientHeight > 200 && preferred.scrollHeight > preferred.clientHeight + 100) {
      return preferred;
    }

    const expectedText = headers.slice(0, 2).map((item) => item.text).join("\n");
    const candidates = queryAll("div")
      .filter((element) => {
        if (!element || element.clientHeight < 240) return false;
        if (element.scrollHeight <= element.clientHeight + 120) return false;
        const text = element.innerText || "";
        return !expectedText || text.includes(headers[0]?.text || "") || text.includes(expectedText);
      })
      .sort((a, b) => b.clientHeight - a.clientHeight);

    return candidates[0] || activeDocument.querySelector("[role=grid]") || activeDocument.scrollingElement;
  }

  function groupVisibleRows(headers) {
    const headerByCol = new Map(headers.map((item) => [String(item.col || ""), item.text]));
    const cells = queryAll("[role=gridcell]")
      .map((element) => {
        const text = normalizeText(element.innerText);
        const href = element.querySelector("a")?.href || "";
        return {
          text: href || text,
          col: String(element.getAttribute("aria-colindex") || ""),
          row: String(element.parentElement?.getAttribute("aria-rowindex") || ""),
          left: Math.round(element.getBoundingClientRect().left),
          top: Math.round(element.getBoundingClientRect().top),
        };
      })
      .filter((item) => item.text);

    const rows = new Map();
    for (const cell of cells) {
      const key = cell.row || `top:${cell.top}`;
      let row = rows.get(key);
      if (!row) {
        row = { key, top: cell.top, cells: [] };
        rows.set(key, row);
      }
      row.cells.push(cell);
    }

    return [...rows.values()]
      .sort((a, b) => a.top - b.top)
      .map((row) => {
        const ordered = row.cells.sort((a, b) => {
          const colA = Number(itemOrDefault(a.col));
          const colB = Number(itemOrDefault(b.col));
          if (colA && colB) return colA - colB;
          return a.left - b.left;
        });
        const mapped = {};
        for (let index = 0; index < ordered.length; index += 1) {
          const item = ordered[index];
          const header = headerByCol.get(item.col) || headers[index]?.text || `__extra_${index + 1}`;
          mapped[header] = item.text;
        }
        mapped.__rowindex = row.key;
        return mapped;
      })
      .filter((row) => Object.values(row).some(Boolean));
  }

  function rowKey(row) {
    return (
      row.__rowindex ||
      row["产品ID链接"] ||
      row["PTS交付链接"] ||
      row["PTS 交付链接"] ||
      row["工单 ID"] ||
      row["巡检工单链接"] ||
      [row["客户名称"], row["公司名称"], row["审核日期"], row["工单计划完成时间"]].filter(Boolean).join("|")
    );
  }

  function collectAllRows(headers, scroller) {
    const results = new Map();
    const horizontalSteps = scroller ? Math.max(1, Math.ceil((scroller.scrollWidth - scroller.clientWidth) / Math.max(1, scroller.clientWidth * 0.8)) + 1) : 1;
    const verticalSteps = scroller ? Math.max(1, Math.ceil((scroller.scrollHeight - scroller.clientHeight) / Math.max(1, scroller.clientHeight * 0.8)) + 1) : 1;

    for (let x = 0; x < horizontalSteps; x += 1) {
      if (scroller) {
        const nextLeft = horizontalSteps === 1 ? 0 : Math.round((scroller.scrollWidth - scroller.clientWidth) * (x / (horizontalSteps - 1)));
        scroller.scrollLeft = nextLeft;
        wait(80);
      }

      const currentHeaders = uniqueHeaders();
      for (let y = 0; y < verticalSteps; y += 1) {
        if (scroller) {
          const nextTop = verticalSteps === 1 ? 0 : Math.round((scroller.scrollHeight - scroller.clientHeight) * (y / (verticalSteps - 1)));
          scroller.scrollTop = nextTop;
          wait(80);
        }

        const visibleRows = groupVisibleRows(currentHeaders);
        for (const row of visibleRows) {
          const key = rowKey(row);
          if (!key) continue;
          const previous = results.get(key) || {};
          results.set(key, { ...previous, ...row });
        }
      }
    }

    if (scroller) {
      scroller.scrollTop = 0;
      scroller.scrollLeft = 0;
    }

    return [...results.values()].sort((a, b) => {
      const rowA = Number(String(a.__rowindex || "").replace(/\D+/g, "")) || 0;
      const rowB = Number(String(b.__rowindex || "").replace(/\D+/g, "")) || 0;
      return rowA - rowB;
    });
  }

  function extractRowIndexes(rows) {
    return rows
      .map((row) => Number(String(row.__rowindex || "").replace(/\D+/g, "")) || 0)
      .filter((value) => value > 0)
      .sort((a, b) => a - b);
  }

  function fail(errorCode, message, details = {}) {
    return JSON.stringify({ ok: false, errorCode, error: message || errorCode, details });
  }

  try {
    waitForGrid();
    const headers = uniqueHeaders();
    if (!headers.length) {
      return fail("NO_HEADERS", "No DingTalk table headers were detected.", {
        documentTitle: document.title,
        readyState: document.readyState,
        bodyPreview: normalizeText(activeDocument.body?.innerText || "").slice(0, 300),
        gridCellCount: queryAll("[role=gridcell]").length,
      });
    }

    const scroller = findScroller(headers);
    const rows = collectAllRows(headers, scroller);
    const rowIndexes = extractRowIndexes(rows);
    const rowRange = rowIndexes.length
      ? { start: rowIndexes[0], end: rowIndexes[rowIndexes.length - 1] }
      : { start: 0, end: 0 };

    return JSON.stringify({
      ok: true,
      title: document.title,
      headers: headers.map((item) => item.text),
      rows,
      rowIndexes,
      rowRange,
      workflow: config.workflow || "",
      sourceId: config.sourceId || "",
    });
  } catch (error) {
    return fail("RUNNER_ERROR", error?.message || String(error));
  }
})();

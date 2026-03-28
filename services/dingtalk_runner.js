(() => {
  const config = window.__DINGTALK_IMPORT_CONFIG__ || {};
  let activeDocument = document;
  const HEADER_SELECTORS = [
    ".header-title",
    "[role=columnheader] .header-title",
    "[role=columnheader]",
    "[data-role*=ColumnHeader]",
    ".DataColumnHeader",
  ];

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

  function queryHeaders(doc) {
    const result = [];
    const seen = new Set();
    for (const selector of HEADER_SELECTORS) {
      for (const element of [...(doc?.querySelectorAll(selector) || [])]) {
        if (!element || seen.has(element)) continue;
        seen.add(element);
        result.push(element);
      }
    }
    return result;
  }

  function resolveDocument() {
    const iframe = document.querySelector("iframe#wiki-notable-iframe") || document.querySelector("iframe");
    const iframeDocument = iframe?.contentDocument || null;
    const localHeaders = queryHeaders(document);
    const iframeHeaders = iframeDocument ? queryHeaders(iframeDocument) : [];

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
      const headers = queryHeaders(resolvedDocument);
      const gridCells = [...resolvedDocument.querySelectorAll("[role=gridcell]")];
      const dataCells = [...resolvedDocument.querySelectorAll(".DataCellWrapper,[data-role*=GridCell]")];
      if (headers.length && (gridCells.length || dataCells.length)) {
        return resolvedDocument;
      }
      wait(interval);
    }
    return resolveDocument();
  }

  function uniqueHeaders() {
    const items = queryHeaders(activeDocument)
      .map((element) => ({
        text: normalizeText(element.innerText),
        col:
          element.getAttribute("aria-colindex") ||
          element.parentElement?.getAttribute("aria-colindex") ||
          element.parentElement?.parentElement?.getAttribute("aria-colindex") ||
          "",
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
    const grid = activeDocument.querySelector("[role=grid]");
    const expectedText = headers.slice(0, 2).map((item) => item.text).join("\n");
    const seed = [
      activeDocument.querySelector(".grid-view.normal-grid"),
      activeDocument.querySelector(".grid-view"),
      grid?.parentElement,
      activeDocument.scrollingElement,
    ].filter(Boolean);

    const candidates = [
      ...seed,
      ...queryAll("div").filter((element) => {
        if (!element || element.clientHeight < 220) return false;
        if (element.scrollHeight <= element.clientHeight + 30) return false;
        const text = element.innerText || "";
        return !expectedText || text.includes(headers[0]?.text || "") || text.includes(expectedText);
      }),
    ].filter((item, index, arr) => arr.indexOf(item) === index);

    function rowSignature() {
      const visible = groupVisibleRows(headers);
      return visible.map((row) => String(row.__rowindex || "")).join("|");
    }

    const beforeSignature = rowSignature();
    for (const candidate of candidates) {
      const oldTop = candidate.scrollTop || 0;
      const step = Math.max(120, Math.round((candidate.clientHeight || 360) * 0.65));
      candidate.scrollTop = oldTop + step;
      wait(70);
      const changed = rowSignature() !== beforeSignature;
      candidate.scrollTop = oldTop;
      wait(40);
      if (changed) return candidate;
    }

    return candidates[0] || grid || activeDocument.scrollingElement;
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

  function nudgeGridDown(headers) {
    const grid = activeDocument.querySelector("[role=grid]") || activeDocument.body;
    if (!grid) return false;
    const before = groupVisibleRows(headers)
      .map((row) => String(row.__rowindex || ""))
      .join("|");
    if (grid.focus) grid.focus();
    grid.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    wait(120);
    const after = groupVisibleRows(headers)
      .map((row) => String(row.__rowindex || ""))
      .join("|");
    return before !== after;
  }

  function collectAllRows(headers, scroller) {
    const results = new Map();
    const scan = {
      usedScroller: !!scroller,
      horizontalPasses: 0,
      verticalMoves: 0,
      stabilityRounds: 0,
      collectedRows: 0,
    };
    const horizontalSteps = scroller ? Math.max(1, Math.ceil((scroller.scrollWidth - scroller.clientWidth) / Math.max(1, scroller.clientWidth * 0.75)) + 1) : 1;

    for (let x = 0; x < horizontalSteps; x += 1) {
      scan.horizontalPasses += 1;
      if (scroller) {
        const nextLeft = horizontalSteps === 1 ? 0 : Math.round((scroller.scrollWidth - scroller.clientWidth) * (x / (horizontalSteps - 1)));
        scroller.scrollLeft = nextLeft;
        wait(90);
      }

      const currentHeaders = uniqueHeaders();
      let stableRounds = 0;
      let guard = 0;

      while (guard < 420 && stableRounds < 10) {
        guard += 1;
        let addedCount = 0;
        const visibleRows = groupVisibleRows(currentHeaders);
        for (const row of visibleRows) {
          const key = rowKey(row);
          if (!key) continue;
          const previous = results.get(key);
          if (!previous) {
            addedCount += 1;
            results.set(key, row);
          } else {
            const merged = { ...previous, ...row };
            results.set(key, merged);
          }
        }

        scan.collectedRows = results.size;
        if (addedCount > 0) stableRounds = 0;
        else stableRounds += 1;
        scan.stabilityRounds = Math.max(scan.stabilityRounds, stableRounds);

        if (!scroller) break;

        const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
        const step = Math.max(120, Math.round((scroller.clientHeight || 360) * 0.75));
        const oldTop = scroller.scrollTop || 0;
        const nextTop = Math.min(maxTop, oldTop + step);

        if (nextTop > oldTop) {
          scroller.scrollTop = nextTop;
          scan.verticalMoves += 1;
          wait(95);
          continue;
        }

        const nudged = nudgeGridDown(currentHeaders);
        if (nudged) {
          scan.verticalMoves += 1;
          wait(80);
          continue;
        }
        stableRounds += 2;
      }
    }

    if (scroller) {
      scroller.scrollTop = 0;
      scroller.scrollLeft = 0;
    }

    const rows = [...results.values()].sort((a, b) => {
      const rowA = Number(String(a.__rowindex || "").replace(/\D+/g, "")) || 0;
      const rowB = Number(String(b.__rowindex || "").replace(/\D+/g, "")) || 0;
      return rowA - rowB;
    });
    return { rows, scan };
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
    const collected = collectAllRows(headers, scroller);
    const rows = collected.rows;
    const rowIndexes = extractRowIndexes(rows);
    const rowRange = rowIndexes.length
      ? { start: rowIndexes[0], end: rowIndexes[rowIndexes.length - 1] }
      : { start: 0, end: 0 };

    return JSON.stringify({
      ok: true,
      title: document.title,
      headers: headers.map((item) => item.text),
      rows,
      scan: collected.scan,
      rowIndexes,
      rowRange,
      workflow: config.workflow || "",
      sourceId: config.sourceId || "",
    });
  } catch (error) {
    return fail("RUNNER_ERROR", error?.message || String(error));
  }
})();

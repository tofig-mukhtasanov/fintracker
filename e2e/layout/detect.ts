export type Severity = "error" | "warning" | "info";

export type Finding = {
  kind: string;
  severity: Severity;
  where: string;
  text: string;
  detail: string;
};

// Runs inside the page, so everything it needs is defined inside it.
// It outlines each finding (red for errors, amber for warnings, blue for info)
// so the screenshot shows where it is; clearLayoutMarks removes the outlines.
export function detectLayoutIssues(): Finding[] {
  const findings: Finding[] = [];
  const width = document.documentElement.clientWidth;
  const colors = { error: "#e11d48", warning: "#d97706", info: "#2563eb" };

  const style = (el: Element) => getComputedStyle(el);
  const hidden = (el: Element) => {
    if (el.closest(".sr-only, svg, script, style, template, noscript"))
      return true;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return true;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const s = style(node);
      if (
        s.display === "none" ||
        s.visibility === "hidden" ||
        s.opacity === "0"
      )
        return true;
    }
    return false;
  };
  const text = (el: Element) =>
    (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const ownText = (el: Element) =>
    [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "",
    );
  const where = (el: Element) => {
    const parts: string[] = [];
    for (
      let node: Element | null = el;
      node && node !== document.body && parts.length < 4;
    ) {
      let part = node.tagName.toLowerCase();
      const label =
        node.getAttribute("aria-labelledby") ?? node.getAttribute("aria-label");
      if (node.id) part += `#${node.id}`;
      else if (label) part += `[${label.slice(0, 30)}]`;
      const classes = [...node.classList]
        .filter((c) => !c.includes(":"))
        .slice(0, 3);
      if (classes.length) part += "." + classes.join(".");
      parts.unshift(part);
      node = node.parentElement;
    }
    const heading = el
      .closest("section, article, li, dialog, form")
      ?.querySelector("h1, h2, h3");
    return (
      parts.join(" > ") +
      (heading ? `  (under "${text(heading).slice(0, 40)}")` : "")
    );
  };
  const lineRects = (el: Element) => {
    const rects: DOMRect[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (
        !node.textContent!.trim() ||
        node.parentElement?.closest("svg, .sr-only")
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      rects.push(...range.getClientRects());
    }
    return rects.filter((r) => r.width > 0.5 && r.height > 0.5);
  };
  const lineCount = (el: Element) => {
    const tops: number[] = [];
    for (const rect of lineRects(el)) {
      if (!tops.some((top) => Math.abs(top - rect.top) < rect.height / 2))
        tops.push(rect.top);
    }
    return tops.length;
  };
  const lastLineWidth = (el: Element) => {
    const rects = lineRects(el);
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const last = rects.filter(
      (r) => Math.abs(r.bottom - bottom) < r.height / 2,
    );
    return (
      Math.max(...last.map((r) => r.right)) -
      Math.min(...last.map((r) => r.left))
    );
  };
  // Where the element's inline text breaks onto a new line. Text inside a nested
  // block sits on its own line by design and is skipped; with `boxes`, each
  // inline-block child counts as part of the line, as in a list of parts.
  type Break = {
    offset: number;
    before: string;
    after: string;
    spaced: boolean;
  };
  const lineBreaks = (el: Element, boxes = false) => {
    const breaks: Break[] = [];
    let flow = "";
    let prevTop: number | null = null;
    let prevHeight = 0;
    let prevChar = "";
    let spaced = false;
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let inline = true;
      for (let p = node.parentElement; p && p !== el; p = p.parentElement) {
        const display = style(p).display;
        const isBox =
          boxes && display === "inline-block" && p.parentElement === el;
        if ((display !== "inline" && !isBox) || p.matches("svg, .sr-only")) {
          inline = false;
          break;
        }
        if (isBox && node === p.firstChild) spaced = true;
      }
      if (!inline) continue;
      const value = node.textContent!;
      for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        if (/\s/.test(ch)) {
          spaced = true;
          continue;
        }
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r || r.height === 0) continue;
        const gap = spaced && flow !== "" ? " " : "";
        if (
          prevTop !== null &&
          Math.abs(r.top - prevTop) > Math.min(r.height, prevHeight) / 2
        ) {
          breaks.push({
            offset: flow.length + gap.length,
            before: prevChar,
            after: ch,
            spaced,
          });
        }
        flow += gap + ch;
        spaced = false;
        prevTop = r.top;
        prevHeight = r.height;
        prevChar = ch;
      }
    }
    return { flow, breaks };
  };
  const around = (flow: string, offset: number) =>
    `"${flow.slice(Math.max(0, offset - 12), offset)} / ${flow.slice(offset, offset + 12)}"`;
  const insideMatch = (flow: string, offset: number, pattern: RegExp) => {
    for (const m of flow.matchAll(pattern)) {
      if (offset > m.index && offset < m.index + m[0].length) return m[0];
    }
    return null;
  };
  const datePattern =
    /\b(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}(?:, \d{4})?/g;
  const amountPattern = /[-+\u2212]?\s?[$\u20ac\u00a3]\s?\d[\d,]*(?:\.\d+)?/g;
  const besideControl = (el: Element, rect: DOMRect) => {
    let row = el.parentElement;
    for (let i = 0; row && i < 3; i++, row = row.parentElement) {
      const s = style(row);
      if (s.display.includes("flex") && s.flexDirection.startsWith("row"))
        break;
    }
    if (!row) return false;
    return [...row.querySelectorAll("button, a, [role=button]")].some((c) => {
      if (el.contains(c) || hidden(c)) return false;
      const r = c.getBoundingClientRect();
      return r.top < rect.bottom && r.bottom > rect.top && r.left >= rect.right;
    });
  };
  const flagged = new Map<Element, string>();
  const add = (
    el: Element,
    kind: string,
    severity: Severity,
    detail: string,
  ) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (flagged.get(node) === kind) return;
    }
    flagged.set(el, kind);
    findings.push({
      kind,
      severity,
      where: where(el),
      text: text(el).slice(0, 80),
      detail,
    });
    (el as HTMLElement).dataset.layoutIssue = severity;
    (el as HTMLElement).style.setProperty(
      "outline",
      `2px solid ${colors[severity]}`,
      "important",
    );
    (el as HTMLElement).style.setProperty(
      "outline-offset",
      "-1px",
      "important",
    );
  };
  const scrollsSideways = (el: Element) => {
    for (
      let node = el.parentElement;
      node && node !== document.body;
      node = node.parentElement
    ) {
      const x = style(node).overflowX;
      if (x === "auto" || x === "scroll" || x === "hidden" || x === "clip")
        return true;
    }
    return false;
  };

  if (document.documentElement.scrollWidth > width + 1) {
    findings.push({
      kind: "page-scrolls-sideways",
      severity: "error",
      where: "html",
      text: "",
      detail: `content is ${document.documentElement.scrollWidth}px wide in a ${width}px viewport`,
    });
  }

  const controls =
    "button, [role=button], [role=tab], [role=menuitem], a.btn, .btn, .chip, th, label > span, nav a, summary, legend, option";
  const amountOrDate =
    /^([-+\u2212]\s?)?([$\u20ac\u00a3]\s?)?\d[\d,.\s]*(\s?[$\u20ac\u00a3A-Z]{1,3})?$|^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/;

  for (const el of document.body.querySelectorAll("*")) {
    if (hidden(el)) continue;
    const rect = el.getBoundingClientRect();
    if ((rect.right > width + 1 || rect.left < -1) && !scrollsSideways(el)) {
      add(
        el,
        "beyond-viewport",
        "error",
        `spans ${Math.round(rect.left)} to ${Math.round(rect.right)}px of ${width}px`,
      );
      continue;
    }

    const s = style(el);
    if (
      (s.overflowX === "hidden" || s.overflowX === "clip") &&
      el.scrollWidth > el.clientWidth + 1 &&
      text(el) !== ""
    ) {
      if (s.textOverflow === "ellipsis") {
        add(el, "truncated", "info", "cut off with an ellipsis");
      } else if (s.whiteSpace === "nowrap" || ownText(el)) {
        add(
          el,
          "clipped-text",
          "error",
          `text is ${el.scrollWidth}px in a ${el.clientWidth}px box, cut off without an ellipsis`,
        );
      }
      continue;
    }

    const boxes = [...el.children].filter(
      (c) => style(c).display === "inline-block" && text(c) !== "",
    );
    if (boxes.length >= 2 && !ownText(el)) {
      const { flow, breaks } = lineBreaks(el, true);
      const starts = [0, ...breaks.map((b) => b.offset)];
      const rows = starts.map((s, i) =>
        flow.slice(s, starts[i + 1] ?? flow.length).trim(),
      );
      const lone = rows.length > 1 && rows.find((r) => !r.includes(" "));
      const wrapped = boxes.find((b) => lineCount(b) > 1);
      if (wrapped)
        add(
          el,
          "part-wraps",
          "warning",
          `the part "${text(wrapped)}" breaks inside itself: ${rows.map((r) => `"${r}"`).join(" / ")}`,
        );
      else if (lone)
        add(
          el,
          "lonely-word-line",
          "warning",
          `a line holds only "${lone}": ${rows.map((r) => `"${r}"`).join(" / ")}`,
        );
      continue;
    }

    if (s.display.includes("flex") && s.flexWrap === "wrap") {
      const items = [...el.children].filter((c) => !hidden(c));
      const rows: { top: number; bottom: number }[] = [];
      const rowOf = (item: Element) => {
        const r = item.getBoundingClientRect();
        const middle = (r.top + r.bottom) / 2;
        return rows.findIndex(
          (row) => middle >= row.top && middle <= row.bottom,
        );
      };
      for (const item of items) {
        const r = item.getBoundingClientRect();
        if (rowOf(item) === -1) rows.push({ top: r.top, bottom: r.bottom });
      }
      const lastRow = rows.reduce(
        (last, row, i) => (row.top > rows[last].top ? i : last),
        0,
      );
      const onLast = items.filter((c) => rowOf(c) === lastRow).length;
      if (
        items.length >= 4 &&
        items.length <= 6 &&
        rows.length > 1 &&
        rows.length < items.length &&
        onLast === 1
      )
        add(
          el,
          "lonely-wrapped-item",
          "warning",
          `${items.length} items wrap onto ${rows.length} rows, the last holding one`,
        );
    }

    if (!ownText(el)) continue;
    const content = text(el);
    const words = content.split(" ").length;
    const lines = lineCount(el);
    if (lines < 2) continue;

    const { flow, breaks } = lineBreaks(el);
    const letter = /[\p{L}\p{N}]/u;
    const split = breaks.find(
      (b) => !b.spaced && letter.test(b.before) && letter.test(b.after),
    );
    if (split) {
      add(
        el,
        "word-split",
        "error",
        `a word breaks in the middle: ${around(flow, split.offset)}`,
      );
      continue;
    }
    const inDate = breaks
      .map(
        (b) =>
          insideMatch(flow, b.offset, datePattern) ??
          insideMatch(flow, b.offset, amountPattern),
      )
      .find(Boolean);
    if (inDate && !amountOrDate.test(content)) {
      add(
        el,
        "date-or-amount-splits",
        "error",
        `"${inDate}" breaks across lines`,
      );
      continue;
    }
    const separator = breaks.find((b) => b.after === "\u00b7");
    if (separator) {
      add(
        el,
        "separator-starts-line",
        "warning",
        `a line starts with the separator: ${around(flow, separator.offset)}`,
      );
    }
    const hyphen = breaks.find((b) => !b.spaced && b.before === "-");
    if (hyphen && (words <= 8 || el.closest("a, button, label, nav, footer"))) {
      add(
        el,
        "hyphen-split",
        "warning",
        `breaks at a hyphen in short text: ${around(flow, hyphen.offset)}`,
      );
    }
    if (lines >= 4 && rect.width < width * 0.6 && besideControl(el, rect)) {
      add(
        el,
        "squeezed-beside-control",
        "warning",
        `${lines} lines in ${Math.round(rect.width)}px beside a control`,
      );
    }
    const lastBreak = breaks[breaks.length - 1];
    const lonely =
      words >= 3 &&
      lastBreak &&
      !flow.slice(lastBreak.offset).includes(" ") &&
      lastLineWidth(el) < rect.width * 0.35;

    if (amountOrDate.test(content)) {
      add(
        el,
        "amount-or-date-wraps",
        "error",
        `"${content}" breaks across ${lines} lines`,
      );
    } else if (el.matches(controls) || el.closest(controls)) {
      if (words <= 5)
        add(el, "label-wraps", "error", `${words} words on ${lines} lines`);
    } else if (lines >= 3 && words / lines <= 1.6) {
      add(
        el,
        "squeezed-text",
        "error",
        `${words} words on ${lines} lines, about one word per line`,
      );
    } else if (
      lonely ||
      (el.matches("h1, h2, h3, h4, dt, strong") &&
        lastLineWidth(el) < rect.width * 0.2)
    ) {
      add(
        el,
        "lonely-last-word",
        "warning",
        lonely
          ? `the last of ${lines} lines is one word: ${around(flow, lastBreak.offset)}`
          : `the last of ${lines} lines is nearly empty`,
      );
    }
  }
  return findings;
}

export function clearLayoutMarks() {
  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-layout-issue]",
  )) {
    el.style.removeProperty("outline");
    el.style.removeProperty("outline-offset");
    delete el.dataset.layoutIssue;
  }
}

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
      if (!node.textContent!.trim() || node.parentElement?.closest("svg, .sr-only")) continue;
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

    if (!ownText(el)) continue;
    const content = text(el);
    const words = content.split(" ").length;
    const lines = lineCount(el);
    if (lines < 2) continue;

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
      el.matches("h1, h2, h3, h4, dt, strong") &&
      lastLineWidth(el) < rect.width * 0.2
    ) {
      add(
        el,
        "lonely-last-word",
        "warning",
        `the last of ${lines} lines is nearly empty`,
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

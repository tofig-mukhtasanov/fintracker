import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  clearLayoutMarks,
  detectLayoutIssues,
  type Finding,
} from "./detect.ts";

// Audits every page at phone widths: screenshots with each finding outlined,
// plus report.json and summary.md in layout-report/. It reports and does not
// fail on findings, so it can be run while fixing them.
const WIDTHS = (process.env.LAYOUT_WIDTHS ?? "320,375,390,430")
  .split(",")
  .map(Number);
const ONLY = process.env.LAYOUT_PAGES?.split(",");
const OUT = "layout-report";
const MAX_SHOT_HEIGHT = 3000;

const STATEMENT = Buffer.from(
  [
    "Bank statement",
    "Date,Description,Amount",
    "11/02/2026,Shop with a rather long merchant name in Budapest,-4.20",
    "12/02/2026,Salary,2500.00",
    "13/45/2026,Typo,-1.00",
  ]
    .map((line) => `${line}\n`)
    .join(""),
);

type Result = {
  page: string;
  width: number;
  screenshot: string;
  findings: Finding[];
};
const results: Result[] = [];

async function settle(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Too many requests" }),
  ).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

async function audit(page: Page, name: string) {
  if (ONLY && !ONLY.some((only) => name.includes(only))) return;
  await settle(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(250);
    await page.evaluate(clearLayoutMarks);
    const findings = await page.evaluate(detectLayoutIssues);
    const file = `${name.replace(/[^a-z0-9]+/gi, "-")}-${width}.png`;
    const height = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    await page.screenshot({
      path: `${OUT}/${file}`,
      fullPage: true,
      clip: { x: 0, y: 0, width, height: Math.min(height, MAX_SHOT_HEIGHT) },
    });
    results.push({ page: name, width, screenshot: file, findings });
  }
  await page.evaluate(clearLayoutMarks);
  await page.setViewportSize({ width: 390, height: 844 });
}

function writeReport() {
  writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 2));
  const lines = ["# Layout audit", "", `Widths: ${WIDTHS.join(", ")} px.`, ""];
  const counts = { error: 0, warning: 0, info: 0 };
  for (const r of results) for (const f of r.findings) counts[f.severity]++;
  lines.push(
    `Errors ${counts.error}, warnings ${counts.warning}, info ${counts.info}.`,
    "",
  );
  const pages = [...new Set(results.map((r) => r.page))];
  for (const name of pages) {
    const seen = new Map<
      string,
      { finding: Finding; widths: number[]; shot: string }
    >();
    for (const r of results.filter((r) => r.page === name)) {
      for (const f of r.findings) {
        const key = `${f.kind}|${f.where}|${f.text}`;
        const entry = seen.get(key) ?? {
          finding: f,
          widths: [],
          shot: r.screenshot,
        };
        entry.widths.push(r.width);
        seen.set(key, entry);
      }
    }
    if (seen.size === 0) continue;
    lines.push(`## ${name}`, "");
    for (const { finding: f, widths, shot } of seen.values()) {
      lines.push(
        `- **${f.severity} ${f.kind}** at ${widths.join(", ")} px (${shot}): ${f.detail}`,
        `  - where: \`${f.where}\``,
        `  - text: "${f.text}"`,
      );
    }
    lines.push("");
  }
  writeFileSync(`${OUT}/summary.md`, lines.join("\n"));
  console.log(
    `Layout audit: ${counts.error} errors, ${counts.warning} warnings, ${counts.info} info`,
  );
  console.log(`Read ${OUT}/summary.md; screenshots are in ${OUT}/`);
}

test("layout at phone widths", async ({ page }) => {
  test.setTimeout(15 * 60_000);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  await page.addInitScript(() => localStorage.setItem("theme", "light"));

  try {
    await page.goto("/");
    await audit(page, "landing");
    if ((await page.goto("/privacy"))?.ok()) await audit(page, "privacy");

    await page.goto("/");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/auth\/realms\/fintracker\//);
    await audit(page, "keycloak sign-in");
    const register = page.getByRole("link", { name: "Create account" });
    if (await register.count()) {
      await register.click();
      await page.locator("#kc-register-form").waitFor();
      await audit(page, "keycloak register");
    }

    await page.goto("/");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await page.waitForURL(/\/a\/\d+$/, { timeout: 30_000 });
    const A = page.url();
    const accountId = A.split("/").pop();

    for (const [name, path] of [
      ["home", ""],
      ["transactions", "/transactions"],
      ["transactions all months", "/transactions?month=all"],
      ["transactions select", "/transactions?select=1"],
      ["transaction add page", "/transactions/add"],
      ["recurring", "/recurring"],
      ["recurring add page", "/recurring/add"],
      ["budgets", "/budgets"],
      ["import", "/import"],
      ["settings", "/settings"],
      ["settings reorder", "/settings?reorder=1"],
      ["category new", "/settings/categories/new"],
    ]) {
      await page.goto(A + path);
      await audit(page, name);
    }

    await page.goto(A + "/transactions");
    await page
      .getByRole("link", { name: "Add transaction", exact: true })
      .first()
      .click();
    await page.getByRole("dialog").waitFor();
    await audit(page, "transaction add dialog");
    await page.keyboard.press("Escape");

    await page.goto(A + "/transactions");
    const first = page.locator('a[href*="/transactions/modify/"]').first();
    if (await first.count()) {
      await first.click();
      await page.getByRole("dialog").waitFor();
      await audit(page, "transaction edit dialog");
      await page.keyboard.press("Escape");
    }

    await page.goto(A + "/settings");
    const editCategory = page
      .locator('a[href*="/settings/categories/"]:not([href$="/new"])')
      .first();
    if (await editCategory.count()) {
      await editCategory.click();
      await page.waitForURL(/\/settings\/categories\/\d+/);
      await audit(page, "category edit");
    }

    await page.goto(A + "/import");
    await page
      .locator('form[action="?/preview"] input[name="file"]')
      .setInputFiles({
        name: "statement.csv",
        mimeType: "text/csv",
        buffer: STATEMENT,
      });
    await page.getByRole("button", { name: "Next: columns" }).click();
    await page.getByRole("heading", { name: "Match the columns" }).waitFor();
    await audit(page, "import columns");
    await page.getByRole("button", { name: "Next: check the rows" }).click();
    await page.getByRole("heading", { name: "Check the rows" }).waitFor();
    await audit(page, "import check");

    await page.goto(`/accounts/${accountId}`);
    await audit(page, "account edit");
    await page.goto("/accounts/new");
    await audit(page, "account new");

    await page.goto(A + "/transactions/modify/999999");
    await audit(page, "not found");
  } finally {
    writeReport();
  }
});

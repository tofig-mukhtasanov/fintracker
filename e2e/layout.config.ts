import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// Audits the layout at phone widths and writes layout-report/. Not part of
// the suite: it reports findings instead of failing on them.
export default defineConfig({
  ...base,
  testDir: "layout",
  reporter: "line",
  projects: [
    { name: "layout", use: { timezoneId: "UTC", deviceScaleFactor: 2 } },
  ],
});

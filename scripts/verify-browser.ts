import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.VERIFY_BASE_URL ?? "http://localhost:3100";
const output = process.env.VERIFY_OUTPUT ?? ".next/qa";
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => {
  errors.push(page.url() + ": " + e.message);
  console.log("PAGE ERROR", page.url(), e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") {
    errors.push(page.url() + ": " + m.text());
    console.log("CONSOLE ERROR", page.url(), m.text());
  }
});
const checks: string[] = [];
try {
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Can an agent change your CRM safely?" })
    .waitFor();
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: output + "/crm.png", fullPage: true });
  await page.locator("summary").getByText("Outreach", { exact: true }).click();
  assert.equal(await page.locator("details[open] article").count(), 4);
  await page.getByLabel("Demo configuration").selectOption("gamma-xhigh");
  await page.locator("td.flag").waitFor();
  await page
    .getByText("Cross-runtime duplicate follow-up", { exact: false })
    .first()
    .click();
  await page.getByRole("heading", { name: "Scoring objectives" }).waitFor();
  checks.push("CRM drilldown and critical failure display work");
  await page.goto(base + "/leaderboard");
  await page
    .getByRole("heading", { name: "Engineering leaderboard" })
    .waitFor();
  assert.equal(await page.locator("tbody tr").count(), 6);
  await page.getByPlaceholder("Model or harness…").fill("gamma");
  assert.equal(await page.locator("tbody tr").count(), 2);
  await page.getByRole("button", { name: "Reset filters" }).click();
  assert.equal(await page.locator("tbody tr").count(), 6);
  checks.push("Leaderboard search and reset work");
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: output + "/open-world-benchmark-desktop.png",
    fullPage: true,
  });
  for (const path of [
    "/compare",
    "/benchmarks/open-world-0-1",
    "/browser",
    "/orchestration",
    "/copy",
    "/methodology",
    "/registry",
    "/registry/tasks",
    "/registry/configurations",
    "/registry/runs",
    "/registry/environments",
    "/configurations/alpha-medium",
    "/tasks/OWB-SE-001",
    "/runs/alpha-medium--OWB-SE-001--1",
  ]) {
    const response = await page.goto(base + path);
    assert.equal(response?.status(), 200, path);
    assert.ok((await page.locator("main").innerText()).length > 100, path);
    checks.push(`${path} renders`);
  }
  await page.goto(base + "/copy/evaluate");
  await page.getByRole("button", { name: "Tie", exact: true }).click();
  await page
    .getByText("Demo preference received. Excluded from real calibration.")
    .waitFor();
  checks.push("Blinded preference acknowledged");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Can an agent change your CRM safely?" })
    .waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: output + "/open-world-benchmark-mobile.png",
    fullPage: true,
  });
  checks.push("390px mobile layout has no page overflow");
  assert.deepEqual(errors, []);
  checks.push("No page errors or console errors");
  await writeFile(
    output + "/browser-verification.json",
    JSON.stringify(
      { base, checks, errors, verifiedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ status: "passed", checks }, null, 2));
} finally {
  await browser.close();
}

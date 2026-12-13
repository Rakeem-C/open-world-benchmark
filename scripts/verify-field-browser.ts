import { chromium, firefox, webkit, expect, type Page } from "@playwright/test";
import { strict as assert } from "node:assert";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
const base = new URL(process.env.VERIFY_BASE_URL ?? "http://127.0.0.1:31685");
const output = process.env.VERIFY_OUTPUT ?? ".next/workflow-checks";
const dir = process.env.VERIFY_SCORECARDS;
const engine = process.argv[2] ?? "chrome";
const local = ["localhost", "127.0.0.1"].includes(base.hostname);
if (!local && base.origin !== "https://open-world-benchmark.vercel.app")
  throw Error("Unexpected target");
if (!["chrome", "msedge", "webkit", "firefox"].includes(engine))
  throw Error("Unknown engine");
const browser =
  engine === "firefox"
    ? await firefox.launch()
    : engine === "webkit"
      ? await webkit.launch()
      : await chromium.launch({ channel: engine });
const errors: string[] = [],
  checks: string[] = [];
const control = async (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const first = async (p: Page, path: string) => {
  const res = await p.goto(new URL(path, base).href, {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  assert.equal(res?.status(), 200);
  await p.evaluate(() => document.fonts.ready);
};
const fit = async (p: Page) => {
  const pixels = await p.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  assert.ok(pixels <= 1, "Horizontal overflow of " + pixels + "px");
};
const check = (label: string) => {
  checks.push(label);
  console.log("Pass", label);
};
const signature = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");
// Until a track link is activated, none of these tests request the other track
// or a router refresh. Prefetches here used to fail on mobile navigation.
let switchingTracks = false;
let backgroundRoutes = 0;
const observe = (p: Page) => {
  p.setDefaultTimeout(25000);
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    const target = new URL(r.url());
    if (
      !switchingTracks &&
      target.origin === base.origin &&
      (target.pathname === "/" || target.pathname === "/engineering") &&
      target.searchParams.has("_rsc") &&
      r.resourceType() === "fetch"
    )
      backgroundRoutes++;
    if (
      !["GET", "HEAD", "OPTIONS"].includes(r.method()) &&
      new URL(r.url()).hostname === base.hostname
    )
      errors.push("write request");
  });
};
try {
  await mkdir(output, { recursive: true });
  const p = await browser.newPage({
    viewport: { width: 1440, height: 1030 },
    acceptDownloads: true,
  });
  observe(p);
  // Hold client chunks on a cold load. Test real HTML and the first click
  // after it becomes interactive, without a clock-based delay.
  let resume!: () => void;
  const unblock = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let held = 0;
  const scripts = (target: URL) =>
    target.origin === base.origin &&
    target.pathname.startsWith("/_next/static/") &&
    target.pathname.endsWith(".js");
  await p.route(scripts, async (route) => {
    held++;
    await unblock;
    await route.continue();
  });
  const primaryControls = p.locator(
    ".fw-overview button, #completion-window :is(select,button,input), #call-diagnostics select, #compare-operators input[type=file]",
  );
  try {
    const res = await p.goto(new URL("/", base).href, {
      waitUntil: "commit",
      timeout: 90000,
    });
    assert.equal(res?.status(), 200);
    await expect(primaryControls).toHaveCount(13, { timeout: 30000 });
    await expect.poll(() => held, { timeout: 10000 }).toBeGreaterThan(0);
    assert.equal(
      await primaryControls.evaluateAll(
        (elements) => elements.filter((e) => e.matches(":enabled")).length,
      ),
      0,
    );
    await expect(p.locator(".fw-total .fw-measure strong")).toHaveText([
      "48 / 48",
      "47 / 48",
    ]);
    await expect(p.locator(".fw-actions .fw-button")).toHaveAttribute(
      "href",
      "/workflows",
    );
  } finally {
    resume();
  }
  const land = p.locator(".fw-overview");
  await land.getByRole("button", { name: "Changed contacts" }).click();
  await expect(land.locator(".fw-total .fw-measure strong")).toHaveText([
    "101 / 101",
    "95 / 101",
  ]);
  await control(p, "Full workflows");
  await p.waitForLoadState("domcontentloaded");
  await p.unroute(scripts);
  await p.evaluate(() => document.fonts.ready);
  await expect(p.locator("#completion-window input[type=range]")).toBeEnabled();
  await expect(
    p.locator("#compare-operators input[type=file]").first(),
  ).toBeEnabled();
  await expect(p.locator("#call-diagnostics select")).toBeEnabled();
  check(
    "Cold HTML keeps results and links available and the first enabled filter click works",
  );
  await expect(p.locator(".fw-total .fw-measure strong")).toHaveText([
    "48 / 48",
    "47 / 48",
  ]);
  await fit(p);
  await p.screenshot({ path: join(output, "overview.png") });
  await land.getByRole("button", { name: "Changed contacts" }).click();
  await expect(land.locator(".fw-total .fw-measure strong")).toHaveText([
    "101 / 101",
    "95 / 101",
  ]);
  await control(p, "Both versions");
  await expect(land.locator(".fw-total .fw-measure strong")).toHaveText([
    "24 / 24",
    "23 / 24",
  ]);
  await control(p, "Full workflows");
  await control(p, "12 sites");
  await expect(land.locator(".fw-return small").first()).toContainText(
    "$133,235 of $133,235",
  );
  assert.equal(
    await p.locator(".fw-route-link").getAttribute("href"),
    "/workflows#DSK-01",
  );
  await control(p, "20 sites");
  await expect(land.locator(".fw-return small").first()).toContainText(
    "$168,780 of $168,780",
  );
  assert.equal(
    await p.locator(".fw-route-link").getAttribute("href"),
    "/workflows#REG-01",
  );
  check(
    "Field totals, affected contacts, paired passes and both margin denominators",
  );
  const follow = p.locator("#dispatch-repeats");
  await follow.locator("summary").click();
  assert.equal(await follow.locator("details tbody tr").count(), 24);
  await follow.locator("summary").click();
  const window = p.locator("#completion-window");
  await window.scrollIntoViewIfNeeded();
  await window.screenshot({
    path: join(output, "efficiency.png"),
    style: "header{position:static!important}",
  });
  const numbers = window.locator("td strong");
  await expect(numbers).toHaveText(["48", "47"]);
  const slider = window.getByRole("slider");
  await slider.press("Home");
  await expect(numbers).toHaveText(["0", "0"]);
  await window.getByRole("button", { name: "Reset" }).click();
  await window.getByRole("button", { name: "Tool calls", exact: true }).click();
  await expect(slider).toHaveAttribute("aria-label", /tool calls/);
  await window.getByRole("combobox").selectOption("2");
  await expect(numbers).toHaveText(["12", "12"]);
  await slider.press("Home");
  await expect(window.locator("tbody tr").nth(1).locator("td")).toHaveText([
    "$0",
    "$0",
  ]);
  await slider.press("End");
  await expect(window.locator("tbody tr").nth(1).locator("td")).toHaveText([
    "$168,780",
    "$168,780",
  ]);
  await window.getByRole("button", { name: "Local time", exact: true }).click();
  await expect(window.locator("tbody tr").nth(2).locator("td")).toHaveText([
    "54s",
    "69.5s",
  ]);
  check("Repeat rounds and the keyboard-accessible time and call window");
  const probe = p.locator("#call-diagnostics");
  await p.locator(".fw-caption a").click();
  await expect(probe.locator("tbody td")).toHaveText([
    "4/24",
    "0/24",
    "24/24",
    "0/24",
  ]);
  await probe.locator("summary").click();
  await probe.locator("select").selectOption("23");
  await expect(probe.locator('[aria-live="polite"]')).toContainText(
    "Its contents matched",
  );
  await expect(probe.locator('[aria-live="polite"]')).toContainText(
    "No rejected calls with the clarification",
  );
  await probe.screenshot({
    path: join(output, "diagnosis.png"),
    style: "header{position:static!important}",
  });
  await probe.locator("summary").click();
  check("Original and clarified shift diagnostics switch correctly");
  if (local && dir) {
    const cards = p.locator("#compare-operators .oc-slots");
    for (const [tag, label, num, limit] of [
      ["field", "Field operations", 48, 420],
      ["desk", "Route recovery", 16, 420],
      ["region", "Regional dispatch", 12, 600],
    ] as const) {
      for (const [i, m] of ["astra", "sol"].entries()) {
        await cards
          .locator("input[type=file]")
          .nth(i)
          .setInputFiles(join(dir, tag + "-" + m + ".json"));
        const passed = tag === "field" && m === "sol" ? 47 : num;
        await expect(cards.locator(".oc-outcome > b").nth(i)).toContainText(
          passed + " / " + num + " passed",
        );
      }
      await expect(cards).toContainText(label + " · " + num + " cases");
      await expect(cards).toContainText(limit + "s per case");
      assert.equal(await cards.getByRole("alert").count(), 0);
    }
    check(
      "Six real first-attempt scorecards load and show the right budgets and totals without a network write",
    );
  }
  await first(p, "/workflows#FLD-08");
  const getCase = () => p.getByRole("combobox", { name: "Case", exact: true });
  await expect(getCase()).toHaveValue("FLD-08");
  await expect(p.locator(".tx-run").nth(1)).toContainText("$4,375");
  await expect(p.locator(".tx-run").nth(1)).toContainText("$775");
  await p.screenshot({ path: join(output, "dispatch.png") });
  await control(p, "Version A");
  await expect(getCase()).toHaveValue("FLD-07");
  await expect(p.locator(".tx-pill")).toHaveText(["Passed", "Passed"]);
  await p.goBack();
  await expect(getCase()).toHaveValue("FLD-08");
  const filter = p.getByRole("combobox", { name: "Result", exact: true });
  await filter.selectOption("Models differ");
  await expect(getCase().locator("option")).toHaveCount(1);
  await control(p, "Version A");
  await expect(filter).toHaveValue("All results");
  await control(p, "Next case");
  await expect(getCase()).toHaveValue("FLD-08");
  await control(p, "Handoffs");
  const lines = p.locator(".tx-details .tx-table tbody tr");
  const count = await lines.count();
  assert.ok(count > 0);
  await p.locator(".tx-details input[type=checkbox]").uncheck();
  assert.ok((await lines.count()) > count);
  await expect(lines.filter({ hasText: "net" }).locator("td")).toHaveText([
    "5150",
    "5150",
    "4375",
  ]);
  check(
    "Case deep links, back navigation, versions, outcome filtering and handoff deltas",
  );
  const endpoint = "**/workflows/replay/FLD-08";
  if (local)
    await p.route(
      endpoint,
      (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: "{}",
        }),
      { times: 1 },
    );
  await control(p, "Tool calls");
  if (local) {
    await expect(p.locator(".tx-explorer").getByRole("alert")).toContainText(
      "trace could not load",
    );
    await control(p, "Retry");
  }
  const trace = p.locator(".tx-trace");
  await expect(trace.locator("details")).toHaveCount(45, { timeout: 30000 });
  await control(p, "Astra");
  await expect(trace.locator("details")).toHaveCount(40);
  await control(p, "Reference");
  await p
    .getByRole("combobox", { name: "Filter calls" })
    .selectOption("Changes");
  await expect(trace.locator("details")).toHaveCount(19);
  await trace.locator("summary").first().click();
  await expect(trace.locator("pre").first()).toContainText("action");
  for (const n of [2, 3]) {
    await control(p, "Run " + n);
    await expect(
      p.getByRole("link", { name: "Download this replay" }),
    ).toHaveAttribute("href", "/workflows/replay/FLD-08-r" + n, {
      timeout: 30000,
    });
    assert.ok((await trace.locator("details").count()) > 0);
  }
  await control(p, "First run");
  await expect(trace.locator("details")).toHaveCount(45, { timeout: 30000 });
  check(
    "First and repeated traces, delivery evidence, reference edits and actor switching",
  );
  await control(p, "Assignments");
  await p
    .getByRole("combobox", { name: "Workflow", exact: true })
    .selectOption("Regional dispatch");
  await expect(getCase().locator("option")).toHaveCount(12);
  await getCase().selectOption("REG-07");
  await expect(p.locator(".tx-plan")).toHaveCount(3);
  assert.equal(await p.locator(".tx-plan .tx-fixed").count(), 6);
  await expect(p.locator(".tx-money").first()).toContainText("$14,215");
  await p.locator(".tx-details").screenshot({
    path: join(output, "schedule.png"),
    style: "header{position:static!important}",
  });
  await p.locator(".tx-method>summary").click();
  await expect(p.locator('table[aria-label="Regional metrics"]')).toContainText(
    "$141,320",
  );
  await p.locator(".tx-method>summary").click();
  await fit(p);
  check("Three crews, protected visits and net gain in the explorer");
  await p.locator(".tx-method>summary").click();
  await p.getByRole("link", { name: "Compare tool use", exact: false }).click();
  await expect(
    p.getByRole("heading", { name: "Where did the extra calls go?" }),
  ).toBeVisible();
  await expect(p.locator(".ops-modes a").first()).toHaveAttribute(
    "aria-current",
    "page",
  );
  const scope = p.getByRole("combobox", { name: "Workflow and round" });
  await expect(scope).toBeEnabled();
  const allowance = p.getByRole("slider", {
    name: "Calls above each reference plan",
  });
  const counts = p.locator(".cu-numbers strong");
  const totals = p.locator(".cu-match tbody tr").first().locator("td");
  await expect(counts).toHaveText(["28", "30"]);
  await expect(totals).toHaveText(["4,693", "4,824"]);
  await expect(p.locator(".cu-match tbody tr").nth(2).locator("td")).toHaveText(
    ["596", "737"],
  );
  await fit(p);
  await p.screenshot({ path: join(output, "tool-use.png"), fullPage: true });
  await allowance.press("ArrowRight");
  await allowance.press("ArrowRight");
  await expect(counts).toHaveText(["67", "36"]);
  await expect(totals).toHaveText(["4,693", "4,824"]);
  await control(p, "Show all");
  await expect(counts).toHaveText(["76", "75"]);
  await control(p, "Reset");
  await expect(counts).toHaveText(["28", "30"]);
  await p.locator(".cu-list summary").click();
  const scopeRows = p.locator(".cu-list tbody tr");
  await expect(scopeRows).toHaveCount(76);
  await expect(scopeRows.filter({ hasText: "FLD-08" })).toContainText("Miss");
  await scope.selectOption("Renewal desk");
  await expect(totals).toHaveText(["607", "595"]);
  await expect(scopeRows).toHaveCount(12);
  await scope.selectOption("repeat");
  await expect(counts).toHaveText(["15", "7"]);
  await expect(totals).toHaveText(["1,054", "1,146"]);
  await expect(scopeRows).toHaveCount(24);
  await expect(
    p.getByRole("link", { name: "JSON for FLD-08, run 3" }),
  ).toHaveAttribute("href", "/workflows/replay/FLD-08-r3");
  await scope.selectOption("repeat3");
  await expect(scopeRows).toHaveCount(12);
  await scopeRows
    .first()
    .getByRole("link", { name: "FLD-01", exact: true })
    .click();
  await expect(p.locator(".tx-code")).toContainText("FLD-01");
  check(
    "Case-adjusted call curve, matched successes, renewal calls and distinct repeat traces",
  );
  for (const name of [
    "crm-tool-use.csv",
    "crm-workflow-trials.csv",
    "crm-dispatch-rounds.csv",
    "crm-shift-diagnostics.json",
    "crm-field-trials.json",
    "crm-desk-trials.json",
    "crm-region-trials.json",
    "crm-run-times.json",
    "crm-dispatch-2.json",
    "crm-dispatch-3.json",
    "open-world-operator.zip",
  ]) {
    const r = await p.request.get(new URL("/" + name, base).href);
    assert.equal(r.status(), 200, name);
    assert.equal(
      signature(await r.body()),
      signature(await readFile(join("public", name))),
      name,
    );
  }
  const missing = await p.request.get(
    new URL("/workflows/replay/REG-13", base).href,
  );
  assert.equal(missing.status(), 404);
  const valid = await p.request.get(
    new URL("/workflows/replay/REG-07", base).href,
  );
  const item = await valid.json();
  assert.equal(item.id, "REG-07");
  assert.equal(item.reference.steps, 114);
  assert.ok(
    item.models.every(
      (m: { outcome: { passed: boolean } }) => m.outcome.passed,
    ),
  );
  check(
    "Three CSVs, downloadable evidence, kit, known replay and 404 response",
  );
  const narrow = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  observe(narrow);
  await first(narrow, "/");
  await expect(narrow.locator(".fw-primary")).toBeVisible();
  await narrow.screenshot({ path: join(output, "mobile-home.png") });
  await narrow.locator("#dispatch-repeats summary").click();
  await narrow.locator("#call-diagnostics summary").click();
  for (const width of [320, 360, 390, 768, 1024, 1280]) {
    await narrow.setViewportSize({ width, height: 844 });
    await fit(narrow);
  }
  await narrow.setViewportSize({ width: 390, height: 844 });
  await narrow.locator(".fw-actions .fw-button").click();
  await expect(
    narrow.getByRole("heading", { name: "Trial explorer" }),
  ).toBeVisible();
  await narrow.screenshot({ path: join(output, "mobile-explorer.png") });
  await narrow
    .getByRole("combobox", { name: "Case", exact: true })
    .selectOption("REG-07");
  await expect(narrow.locator(".tx-code")).toContainText("REG-07");
  await expect(narrow.locator(".tx-plan")).toHaveCount(3);
  for (const width of [320, 360, 390, 768, 1024]) {
    await narrow.setViewportSize({ width, height: 844 });
    await fit(narrow);
  }
  await narrow.setViewportSize({ width: 320, height: 720 });
  await control(narrow, "Tool calls");
  await expect(narrow.locator(".tx-trace")).toBeVisible({ timeout: 30000 });
  await narrow.locator(".tx-trace summary").first().click();
  await fit(narrow);
  await control(narrow, "Handoffs");
  await fit(narrow);
  check(
    "Mobile navigation, reports, expanded receipts and widths from 320 to 1440 pixels",
  );
  await first(narrow, "/#completion-window");
  await narrow
    .locator("#completion-window")
    .getByRole("link", { name: "Compare calls by workflow" })
    .click();
  await expect(narrow.locator(".cu-filter select")).toBeEnabled();
  await narrow.locator(".cu-list summary").click();
  await narrow.locator(".cu-filter select").selectOption("repeat2");
  await expect(narrow.locator(".cu-numbers strong")).toHaveText(["6", "3"]);
  for (const width of [320, 360, 390, 768, 1024]) {
    await narrow.setViewportSize({ width, height: 844 });
    await fit(narrow);
  }
  await narrow.setViewportSize({ width: 390, height: 844 });
  await narrow.locator(".cu-filter select").selectOption("all");
  await narrow.locator(".cu-list summary").click();
  await narrow.evaluate(() =>
    globalThis.scrollTo({ top: 0, behavior: "instant" }),
  );
  await expect(narrow.locator(".cu-filter select")).toBeInViewport();
  await narrow.screenshot({
    path: join(output, "mobile-calls.png"),
    fullPage: true,
  });
  check("Call comparison link and expanded round table fit small screens");
  assert.equal(
    backgroundRoutes,
    0,
    "Speculative route requests during CRM workflows",
  );
  switchingTracks = true;
  await narrow
    .locator(".ops-modes")
    .getByRole("link", { name: "Engineering", exact: true })
    .click();
  await expect(
    narrow.getByRole("heading", {
      name: "Can an agent change your CRM safely?",
    }),
  ).toBeVisible({ timeout: 30000 });
  await narrow
    .locator(".ops-modes")
    .getByRole("link", { name: "CRM operations", exact: true })
    .click();
  await expect(narrow.locator(".fw-total .fw-measure strong")).toHaveText(
    ["48 / 48", "47 / 48"],
    { timeout: 30000 },
  );
  await fit(narrow);
  check(
    "No speculative track requests and explicit mobile navigation works in both directions",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "workflow-browser.json"),
    JSON.stringify({ engine, host: base.origin, checks }, null, 2) + "\n",
  );
} finally {
  await browser.close();
}

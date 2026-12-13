import shiftTrials from "../public/crm-shift-trials.json";
import { shiftStudy } from "../src/operations/shift-study";
import { shift, shiftV1 } from "../src/operations/shift";
import freshTrials from "../public/crm-handoff-trials.json";
import handoffAudit from "../public/crm-handoff-audit.json";
import { handoff as handoffPlan } from "../src/operations/handoff";
import auditData from "../public/crm-grader-audit.json";
import { receiptStudy } from "../src/operations/receipt-study";
import { cases as crmCases } from "./operator-suites";
import { renewal } from "../src/operations/renewal";
import { renewalStudy } from "../src/operations/renewal-study";
import { resync } from "../src/operations/resync";
import { resyncStudy } from "../src/operations/resync-study";
import { cascade } from "../src/operations/cascade";
import { cascadeStudy } from "../src/operations/cascade-study";
import { judgment } from "../src/operations/judgment";
import {
  judgmentRounds,
  reliability,
} from "../src/operations/judgment-repeats";
import { portfolio } from "../src/operations/portfolio";
import { portfolioStudy } from "../src/operations/portfolio-study";
import { meetingStudy } from "../src/operations/meeting-study";
import { meeting } from "../src/operations/meeting";
import { matrix } from "../src/components/crm-matrix";
import { queue, queueV1 } from "../src/operations/queue";
import { queueStudy } from "../src/operations/queue-study";
import { recoveryStudy } from "../src/operations/recovery-study";
import { dispatchStudy } from "../src/operations/dispatch-study";
import { dispatch } from "../src/operations/dispatch";
import { recovery } from "../src/operations/recovery";
import {
  suiteDigest,
  version as trialVersion,
} from "../src/operations/evaluate";
import { scenarios as starterPlan } from "../src/operations/scenarios";
import { auditWrites } from "../src/operations/write-audit";
import { pairedStudy } from "../src/operations/paired-study";
import { verifyStudy } from "../src/operations/study";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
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
  const landing = await page.goto(base);
  assert.ok(landing && landing.ok());
  await page.getByText("How we tested the grader", { exact: true }).click();
  const audit = page.getByRole("link", {
    name: "Download checks by case and step",
  });
  assert.equal(await audit.getAttribute("href"), "/crm-write-audit.json");
  assert.deepEqual(
    await (await page.request.get(base + "/crm-write-audit.json")).json(),
    auditWrites(),
  );
  await page.getByText("How we tested the grader", { exact: true }).click();
  checks.push(
    "The published missing and duplicate write probes reproduce locally",
  );
  const size = (await landing.body()).length;
  checks.push(
    "Operator page delivered " +
      size +
      " bytes of HTML including the initial replay",
  );
  assert.equal(
    (await page.request.get(base + "/replays/OPS-99")).status(),
    404,
  );
  await page
    .getByRole("heading", { name: "Can an agent run a CRM workflow?" })
    .waitFor();
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: output + "/operator-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "View model trials" }).click();
  const decision = page.locator("#workflow-comparison");
  const selectGroup = async (name: string) =>
    decision.getByRole("button", { name, exact: true }).click();
  assert.equal(
    await decision.locator(".cm-row").count(),
    matrix.filter((row) => row.counts.some((c) => c.passed !== c.attempts))
      .length,
  );
  const targetValues = () =>
    decision.locator(".cm-targets td").allTextContents();
  assert.deepEqual(await targetValues(), ["36/38", "35/38", "28/29", "28/29"]);
  await selectGroup("All public cases");
  assert.deepEqual(await targetValues(), ["65/67", "64/67", "43/45", "44/45"]);

  assert.equal(
    await decision.locator(".cm-joint").innerText(),
    "Both passed 104 · Astra only 4 · Sol only 4 · Neither 0",
  );
  const reportScope = decision.locator(".cm-scope");
  assert.match(await reportScope.innerText(), /74\/112/);
  await reportScope.locator("input").check();
  assert.deepEqual(await targetValues(), ["43/45", "42/45", "28/29", "28/29"]);
  await reportScope.locator("summary").click();
  assert.deepEqual(
    await (await page.request.get(base + "/crm-grader-audit.json")).json(),
    auditData,
  );
  const filteredDownload = page.waitForEvent("download");
  await decision.locator(".cm-audit button").click();
  await (await filteredDownload).saveAs(output + "/CRM-screened.csv");
  const screenedLines = (await readFile(output + "/CRM-screened.csv", "utf8"))
    .trim()
    .split(/\r?\n/);
  assert.equal(screenedLines.length, 75);
  assert.ok(screenedLines.every((line) => !line.startsWith('"JDG-')));
  await reportScope.locator("summary").click();
  await reportScope.locator("input").uncheck();
  checks.push(
    "All report controls match the published audit and the filter exports 74 eligible cases",
  );
  const flips = decision.locator(".cm-switch");
  await flips.locator("summary").click();
  assert.match(await flips.innerText(), /Astra 11\/13 · Sol 11\/13/);
  assert.equal(await flips.locator(":scope > div").count(), 13);
  assert.match(await flips.innerText(), /Sol missed RNL-01, RNL-02, RNL-06/);
  await flips.locator("summary").click();
  const stages = decision.locator(".cm-stages");
  await stages.locator("summary").click();
  const stageScores = () => stages.locator("td").allTextContents();
  assert.deepEqual(await stageScores(), [
    "112/112",
    "112/112",
    "109/112",
    "112/112",
    "111/112",
    "108/112",
    "108/112",
    "108/112",
  ]);
  await stages.locator("input").check();
  assert.deepEqual(await stageScores(), [
    "127/128",
    "128/128",
    "124/128",
    "128/128",
    "126/128",
    "124/128",
    "123/128",
    "124/128",
  ]);
  assert.equal(await stages.locator("li").count(), 9);
  await stages.locator("input").uncheck();
  await stages.screenshot({
    path: output + "/stages.png",
    style: "header{position:static!important}",
  });
  await stages.locator("summary").click();
  checks.push(
    "Saved records, isolated actions, submitted reports and complete workflow counts agree in both trial views",
  );
  const effort = decision.locator(".cm-effort");
  await effort.locator("summary").click();
  const within = () => effort.locator("b").allTextContents();
  assert.deepEqual(await within(), ["78/112", "80/112"]);
  await effort.locator("input").press("End");
  assert.deepEqual(await within(), ["108/112", "108/112"]);
  await effort.locator("summary").click();
  const caseFile = page.waitForEvent("download");
  await decision.locator(".cm-audit button").click();
  await (await caseFile).saveAs(output + "/CRM-public-cases.csv");
  const caseLines = (await readFile(output + "/CRM-public-cases.csv", "utf8"))
    .trim()
    .split(/\r?\n/);
  assert.equal(caseLines.length, 113);
  assert.equal(
    new Set(caseLines.slice(1).map((r) => r.split(",")[0])).size,
    112,
  );
  assert.ok(
    caseLines
      .find((r) => r.startsWith('"JDG-04"'))
      ?.includes('"timeout","safe-stop","safe-stop | safe-stop"'),
  );
  await decision.locator(".cm-case-list summary").click();
  const listed = decision.locator(".cm-case");
  assert.equal(await listed.count(), 112);
  assert.ok((await listed.nth(1).innerText()).includes("Initial review late"));
  assert.equal(
    caseLines.filter((line) => line.includes("Initial review late")).length,
    3,
  );
  assert.ok(
    caseLines.some((line) =>
      line.includes("Astra round 3 · Timeout · Saved records incomplete"),
    ),
  );
  assert.deepEqual(
    (await listed.locator("a").allTextContents())
      .slice(0, 4)
      .map((s) => s.split(" ")[0]),
    ["ACK-04", "DSP-01", "DSP-04", "DSP-06"],
  );
  await selectGroup("8+ writes");
  assert.deepEqual(await within(), ["32/35", "31/35"]);
  assert.deepEqual(await targetValues(), ["16/18", "15/18", "16/17", "16/17"]);
  const actionSelect = decision.locator(".cm-action select");
  await actionSelect.selectOption("Update deals");
  assert.equal(await listed.count(), 15);
  assert.deepEqual(await targetValues(), ["7/7", "7/7", "8/8", "8/8"]);
  await actionSelect.selectOption("Send messages");
  assert.equal(await listed.count(), 30);
  assert.deepEqual(await targetValues(), ["14/16", "13/16", "13/14", "13/14"]);
  await decision.screenshot({
    path: output + "/matched.png",
    style: "header{position:static!important}",
  });
  await decision.locator(".cm-case-list summary").click();
  await actionSelect.selectOption("");
  checks.push(
    "112 distinct first attempts per model export once with later rounds separate and paired outcomes filter by reference action",
  );
  await selectGroup("4+ writes");
  checks.push(
    "Execution and stop rates match the public reference plans in both bands",
  );
  await selectGroup("All workflows");
  const choices = decision.locator(".cm-row");
  assert.equal(await choices.count(), matrix.length);
  for (const [i, study] of matrix.entries()) {
    await choices.nth(i).click();
    assert.equal(
      await decision.locator(".cm-focus h3").textContent(),
      study.name,
    );
    assert.equal(
      await decision.locator(".cm-focus a").getAttribute("href"),
      "#" + study.link,
    );
    assert.equal(await page.locator("#" + study.link).count(), 1);
    assert.deepEqual(
      await decision.locator(".cm-review li").allTextContents(),
      study.failures.map(
        (f) => (f.model ? "Sol" : "Astra") + " · " + f.caseId + f.finding,
      ),
    );
    assert.deepEqual(
      await choices.nth(i).locator(".cm-score b").allTextContents(),
      study.counts.map((c) => c.passed + "/" + c.attempts),
    );
  }
  for (const area of new Set(matrix.map((r) => r.area))) {
    await selectGroup(area);
    const scoped = matrix.filter((r) => r.area === area);
    for (const [band, button] of [
      ["totals", "All public cases"],
      ["extended", "4+ writes"],
    ] as const) {
      await selectGroup(button);
      const expected = ["finish", "hold"].flatMap((k) =>
        [0, 1].map((i) => {
          const total = (key: "finish" | "finished" | "hold" | "held") =>
            scoped.reduce((n, r) => n + (r.targets?.[i][band][key] ?? 0), 0);
          const denominator = total(k === "finish" ? "finish" : "hold");
          return denominator
            ? total(k === "finish" ? "finished" : "held") + "/" + denominator
            : "—";
        }),
      );
      assert.deepEqual(await targetValues(), expected);
    }

    assert.equal(
      await choices.count(),
      matrix.filter((r) => r.area === area).length,
    );
  }
  checks.push(
    "Area filters recompute completion and safe stops in both public bands",
  );
  await selectGroup("Needs review");
  await decision.locator(".cm-focus a").click();
  await page.locator("#private-1[open] .pp-pair").first().waitFor();
  await page.locator("#private-1 > summary").click();
  await decision.scrollIntoViewIfNeeded();
  const download = page.waitForEvent("download");
  await decision.locator(".cm-save").click();
  const csv = await download;
  await csv.saveAs(output + "/CRM-workflow-comparison.csv");
  const lines = (
    await readFile(output + "/CRM-workflow-comparison.csv", "utf8")
  )
    .trim()
    .split(/\r?\n/);
  assert.equal(lines.length, 43);
  assert.ok(lines[0].includes("Attempt review"));
  for (const [j, row] of matrix.entries())
    for (const f of row.failures)
      assert.ok(
        lines[1 + 2 * j + f.model].includes(f.caseId + " · " + f.finding),
      );
  checks.push(
    "Every missed attempt has the same recovery evidence on screen and in the CSV",
  );
  assert.ok(lines[0].includes("Public 4+ writes Finish required"));
  assert.ok(lines[5].includes('"4","2","4","3"'));
  assert.ok(
    lines[1].includes("Renewal and invoicing") &&
      lines[1].includes("GPT-6.2 Astra"),
  );
  await decision.screenshot({
    path: output + "/matrix.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All 21 workflow groups match source results and all 42 CSV rows download",
  );

  const takeover = page.locator("#shift-study");
  const takeoverStudy = shiftStudy(shiftTrials);
  assert.deepEqual(
    await (await page.request.get(base + "/crm-shift-trials.json")).json(),
    shiftTrials,
  );
  assert.equal(await takeover.locator(".cas-nav button").count(), 6);
  assert.deepEqual(
    await takeover.locator("tbody tr").first().locator("td").allTextContents(),
    takeoverStudy.map((m) => m.robust + "/6"),
  );
  assert.deepEqual(
    await takeover
      .locator("tbody tr")
      .filter({ hasText: "Attempts with a rejected call" })
      .locator("td")
      .allTextContents(),
    ["1/24", "24/24"],
  );
  const missed = new Set(
    takeoverStudy.flatMap((m) =>
      m.rollouts.flatMap((g) =>
        g.rows.filter((r) => !r.passed).map((r) => r.id),
      ),
    ),
  );
  assert.equal(await takeover.locator(".misses button").count(), missed.size);
  for (const id of missed) {
    await takeover
      .locator(".misses")
      .getByRole("button", { name: id, exact: true })
      .click();
    assert.ok(
      (await takeover.locator("h3[aria-live]").innerText()).includes(id),
    );
  }
  await takeover.locator(".cas-nav button").nth(3).click();
  await takeover
    .locator(".cas-switch button")
    .filter({ hasText: "SHF-13" })
    .click();
  await takeover
    .getByText("Already escalated · D71 opt-out", { exact: true })
    .waitFor({ timeout: 5000 });
  assert.doesNotMatch(
    await takeover.innerText(),
    /Missing escalation · D71 opt-out/,
  );
  assert.match(await takeover.innerText(), /D85 invitation/);
  assert.equal(
    await takeover.getByText("$16,000 booked", { exact: true }).count(),
    2,
  );
  await takeover.screenshot({
    style: "header{position:static!important}",
    path: output + "/takeover-correction.png",
  });
  await takeover.locator(".cas-nav button").last().click();
  for (const i of [3, 1, 0, 2]) {
    await takeover.locator(".cas-switch button").nth(i).click();
    const expected = takeoverStudy[0].rollouts[5].rows[i];
    await takeover
      .getByRole("heading", { name: expected.id + " · " + expected.decision })
      .waitFor({ timeout: 5000 });
    assert.deepEqual(
      await takeover.locator("article p code").allTextContents(),
      takeoverStudy.map((m) => m.rollouts[5].rows[i].summary),
    );
  }
  await takeover.screenshot({
    style: "header{position:static!important}",
    path: output + "/takeovers.png",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await takeover.getByText("Sol action history", { exact: true }).click();
  assert.equal(
    await takeover.locator("details[open] li").count(),
    takeoverStudy[1].rollouts[5].rows[2].steps,
  );
  assert.ok(await takeover.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await takeover.getByText("Sol action history", { exact: true }).click();
  await takeover.screenshot({
    style: "header{position:static!important}",
    path: output + "/takeovers-mobile.png",
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  checks.push(
    "Shift results match all receipts and the four selected variants on desktop with mobile trace access",
  );
  const timeline = page.locator("#shift-interruptions");
  const slider = timeline.getByRole("slider", { name: "Tool calls" });
  const counts = () => timeline.locator("tbody td").allTextContents();
  assert.equal(await slider.inputValue(), "20");
  assert.deepEqual(await counts(), ["19", "13", "0", "6", "5", "5"]);
  await timeline.screenshot({ path: output + "/shift-cutoff.png" });
  await timeline
    .getByRole("button", { name: "Review Sol SHF-04 at 20 calls" })
    .click();
  await takeover.locator("#shift-trace-1 .cutoff-marker").waitFor();
  assert.match(await takeover.locator("#shift-case").innerText(), /^SHF-04/);
  assert.ok(
    await takeover
      .locator("#shift-case")
      .evaluate((e) => document.activeElement === e),
  );
  assert.match(
    await takeover.locator("#shift-trace-1 li").nth(19).innerText(),
    /Cutoff after call 20/,
  );
  assert.match(
    await takeover.locator("#shift-trace-1 li").nth(20).innerText(),
    /invalid_action/,
  );
  await slider.press("End");
  assert.deepEqual(await counts(), ["24", "24", "0", "0", "0", "0"]);
  assert.equal(await timeline.getByRole("button").count(), 0);
  assert.equal(await takeover.locator(".cutoff-marker").count(), 0);
  await slider.press("Home");
  assert.deepEqual(await counts(), ["0", "0", "0", "0", "24", "24"]);
  await page.setViewportSize({ width: 390, height: 844 });
  for (let k = 0; k < 20; k++) await slider.press("ArrowRight");
  assert.equal(await slider.inputValue(), "20");
  assert.deepEqual(await counts(), ["19", "13", "0", "6", "5", "5"]);
  assert.ok(await timeline.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await timeline.screenshot({ path: output + "/shift-cutoff-mobile.png" });
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  assert.deepEqual(await counts(), ["23", "21", "1", "3", "0", "0"]);
  await timeline
    .getByRole("button", { name: "Review Astra SHF-15 at 22 calls" })
    .click();
  await takeover.locator("#shift-trace-0 .cutoff-marker").waitFor();
  assert.match(await takeover.locator("#shift-case").innerText(), /^SHF-15/);
  assert.ok(await takeover.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.setViewportSize({ width: 1440, height: 1000 });
  checks.push(
    "Fixed call cutoffs preserve official scores and pinpoint the missing handoff on desktop and mobile",
  );
  const handoffPanel = page.locator("#fresh-handoffs");
  assert.deepEqual(
    await (await page.request.get(base + "/crm-handoff-trials.json")).json(),
    freshTrials,
  );
  assert.equal(await handoffPanel.locator(".cas-nav button").count(), 10);
  assert.match(await handoffPanel.innerText(), /Q81/);
  assert.match(await handoffPanel.innerText(), /Records differed/);
  await handoffPanel
    .getByRole("button", { name: "OPS-15", exact: true })
    .click();
  const correctedRun = handoffPanel.locator("article").last();
  await correctedRun.locator("summary").click();
  assert.match(await correctedRun.innerText(), /Initial verdict · incomplete/);
  assert.match(await correctedRun.innerText(), /Sol · completed/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await handoffPanel.evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await handoffPanel.screenshot({ path: output + "/fresh-handoff-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await handoffPanel
    .getByRole("button", { name: "JDG-03", exact: true })
    .click();
  await handoffPanel.screenshot({ path: output + "/fresh-handoff.png" });
  checks.push(
    "Fresh trials show changed wording and a real CRM miss, with mobile evidence",
  );
  const alertPanel = page.locator("#receipt-study");
  const alerts = receiptStudy(
    await (await page.request.get(base + "/crm-receipts.json")).json(),
  );
  for (const [i, r] of alerts[0].rows.entries()) {
    await alertPanel
      .locator(".cas-nav")
      .getByRole("button", { name: r.id, exact: true })
      .click();
    assert.equal(await alertPanel.locator(".rnl-row").count(), 4);
    assert.equal(await alertPanel.locator("[data-change=true]").count(), 1);
    for (const [j, m] of alerts.entries()) {
      const article = alertPanel.locator("article").nth(j);
      assert.ok((await article.innerText()).includes(m.rows[i].verdict));
      await article.locator("summary").click();
      assert.deepEqual(
        await article.locator("li").allTextContents(),
        m.rows[i].trace,
      );
      assert.equal(
        (await article.innerText()).includes("Format only"),
        m.rows[i].formatOnly,
      );
    }
  }
  await alertPanel.locator(".rnl-link").click();
  assert.match(await alertPanel.locator("h3").first().innerText(), /ACK-05/);
  checks.push(
    "Six shipment cases replay both traces and show one changed receipt per pair",
  );
  const renewalPanel = page.locator("#renewal-study");
  const recovered = renewalStudy(
    await (await page.request.get(base + "/crm-renewal.json")).json(),
  );
  for (const [i, r] of recovered[0].rows.entries()) {
    await renewalPanel
      .locator(".cas-nav")
      .getByRole("button", { name: r.id, exact: true })
      .click();
    assert.equal(await renewalPanel.locator(".rnl-row").count(), 8);
    assert.ok((await renewalPanel.locator("[data-change=true]").count()) > 0);
    for (const [j, m] of recovered.entries()) {
      const trial = m.rows[i],
        article = renewalPanel.locator("article").nth(j);
      assert.ok(
        (await article.locator("h3").innerText()).includes(trial.verdict),
      );
      await article.locator("summary").click();
      assert.deepEqual(
        await article.locator("li").allTextContents(),
        trial.trace,
      );
      await article.locator("summary").click();
      const cells = await renewalPanel
        .locator(".rnl-row>div:nth-child(" + (3 + j) + ")")
        .allTextContents();
      assert.ok(
        cells.every((text, k) => text.includes(trial.invoices[k].actual)),
      );
    }
  }
  await renewalPanel.locator(".rnl-link").click();
  assert.ok(
    (await renewalPanel.locator("h3").first().innerText()).includes("RNL-05"),
  );
  await renewalPanel.screenshot({
    path: output + "/renewal.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All renewal receipts replay with matching per-invoice outcomes and call histories",
  );
  const syncPanel = page.locator("#resync-study");
  const syncResults = resyncStudy(
    await (await page.request.get(base + "/crm-resync.json")).json(),
  );
  const scenariosS = syncPanel.locator(".cas-nav button"),
    versionsS = syncPanel.locator(".cas-switch button");
  for (const [j, r] of syncResults[0].rows.entries()) {
    await scenariosS.nth(Math.floor(j / 2)).click();
    await versionsS.nth(j % 2).click();
    assert.deepEqual(await syncPanel.locator("tbody td").allTextContents(), [
      ...r.before,
      ...r.target,
      ...syncResults.flatMap((m) => m.rows[j].actual),
    ]);
    for (const [i, m] of syncResults.entries()) {
      const card = syncPanel.locator("article").nth(i),
        run = m.rows[j];
      const frame = card.locator(".sync-frame");
      assert.equal(
        await card.locator(".sync-report").textContent(),
        run.summary,
      );
      if (run.commit) {
        await frame.getByText("← Back").click();
        assert.deepEqual(
          await frame.locator(".sync-slots b").allTextContents(),
          run.before,
        );
        await frame.getByText("Next →").click();
        assert.equal(
          await frame.locator("code").textContent(),
          run.trace[run.commit - 1].label,
        );
        await frame.locator("input").press("End");
        assert.deepEqual(
          await frame.locator(".sync-slots b").allTextContents(),
          run.actual,
        );
        await frame.getByText("Jump to sync").click();
        assert.deepEqual(
          await frame.locator(".sync-slots b").allTextContents(),
          run.trace[run.commit - 1].calendar,
        );
      }
    }
  }
  await syncPanel.screenshot({
    path: output + "/resync.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All 12 mid-task updates replay the actual pre-commit, sync and final calendars",
  );
  const kickoff = page.locator("#kickoff-study");
  const kc = cascadeStudy(
    await (await page.request.get(base + "/crm-cascade.json")).json(),
  );
  const choicesK = kickoff.locator(".cas-nav button"),
    versionsK = kickoff.locator(".cas-switch button");
  for (const [j, r] of kc[0].rows.entries()) {
    await choicesK.nth(Math.floor(j / 2)).click();
    await versionsK.nth(j % 2).click();
    assert.deepEqual(await kickoff.locator("tbody td").allTextContents(), [
      ...r.before,
      ...r.target,
      ...kc.flatMap((m) => m.rows[j].actual),
    ]);
    assert.ok((await kickoff.innerText()).includes(r.expected));
    await kickoff
      .getByText("Review the request and account evidence", { exact: true })
      .click();
    assert.ok((await kickoff.innerText()).includes(r.request));
    for (const [i, m] of kc.entries()) {
      const card = kickoff.locator("article").nth(i);
      assert.equal(
        await card.locator(".cas-report").textContent(),
        m.rows[j].summary,
      );
      await card.locator("summary").click();
      assert.deepEqual(
        await card.locator("li code").allTextContents(),
        m.rows[j].trace,
      );
    }
  }
  await choicesK.first().click();
  await kickoff.screenshot({
    path: output + "/cascade.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "Six linked schedules, saved calendars, reports and 12 action histories match replay",
  );
  const jd = page.locator("#judgment-study");
  const allRounds = judgmentRounds(
    await (await page.request.get(base + "/crm-judgment.json")).json(),
    await (await page.request.get(base + "/crm-judgment-repeats.json")).json(),
  );
  const jdResults = allRounds[0];
  const jdCases = jd.locator(":scope > details");
  assert.equal(await jdCases.count(), 6);
  for (const [j, row] of jdResults[0].rows.entries()) {
    const one = jdCases.nth(j);
    await one.locator(":scope > summary").click();
    assert.ok((await one.innerText()).includes(row.request));
    await one.getByText("Starting records", { exact: true }).click();
    for (const e of row.evidence)
      assert.ok((await one.innerText()).includes(e));
    for (const [k, round] of allRounds.entries())
      for (const [i, m] of round.entries()) {
        const card = one.locator("article").nth(2 * k + i);
        assert.equal(
          await card.locator("p code").textContent(),
          m.rows[j].summary,
        );
        assert.equal(
          await one
            .locator(":scope > summary [data-ok]")
            .nth(i)
            .getAttribute("data-ok"),
          String(allRounds.every((r) => r[i].rows[j].passed)),
        );
        await card.locator("summary").click();
        assert.deepEqual(
          await card.locator("li code").allTextContents(),
          m.rows[j].actions,
        );
      }
    await one.locator(":scope > summary").click();
  }
  await jd.screenshot({
    path: output + "/judgment.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All 36 public judgment attempts match replay, including starting evidence and actions for both agents",
  );
  const profile = page.locator("#reliability");
  const compare = reliability(
    allRounds,
    pairedStudy(
      await (await page.request.get(base + "/crm-pairs.json")).json(),
    ),
  );
  const linesOfEvidence = profile.locator(":scope > details");
  assert.equal(await linesOfEvidence.count(), 6);
  for (const [j, g] of compare[0].groups.entries()) {
    const line = linesOfEvidence.nth(j);
    await line.locator("summary").click();
    assert.ok((await line.innerText()).includes(g.title));
    for (const [i, m] of compare.entries()) {
      assert.equal(
        await line.locator("summary [data-ok]").nth(i).textContent(),
        m.groups[j].pairs + "/3",
      );
      assert.deepEqual(
        await line.locator("article").nth(i).locator("p").allTextContents(),
        m.groups[j].rounds.map(
          (p, n) => "Round " + (n + 1) + " · " + p.join(" / "),
        ),
      );
    }
    await line.locator("summary").click();
  }
  await profile.screenshot({
    path: output + "/reliability.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "Repeatability table reproduces all 72 public and private outcomes",
  );
  const launch = page.locator("#portfolio-study");
  const launchResults = portfolioStudy(
    await (await page.request.get(base + "/crm-portfolio.json")).json(),
  );
  const categories = launch
    .getByRole("group", { name: "Compare changes" })
    .locator("button");
  const versions = launch
    .getByRole("group", { name: "Select a version" })
    .locator("button");
  for (const [i, row] of launchResults[0].rows.entries()) {
    await categories.nth(Math.floor(i / 2)).click();
    await versions.nth(i % 2).click();
    assert.ok((await launch.innerText()).includes(row.id));
    const inputs = launch.locator(".pf-order input");
    assert.equal(await inputs.count(), 4);
    for (const [j, d] of row.plan.deals.entries()) {
      assert.equal(await inputs.nth(j).isChecked(), false);
      assert.equal(await inputs.nth(j).isDisabled(), !d.signed || !d.email);
      if (row.plan.best.selected.includes(d.id)) await inputs.nth(j).check();
    }
    assert.ok(
      (await launch.locator(".pf-meter").innerText()).includes(
        "Best feasible selection",
      ),
    );
    if (i === 0) {
      await inputs.nth(row.plan.deals.findIndex((d) => d.id === "X74")).check();
      assert.equal(
        await launch.locator(".pf-meter").getAttribute("data-over"),
        "true",
      );
    }
    for (const [j, model] of launchResults.entries()) {
      const details = launch.locator(".pf-results details").nth(j);
      await details.locator("summary").click();
      assert.deepEqual(
        await details.locator("li").allTextContents(),
        model.rows[i].tools,
      );
      assert.equal(
        await details.locator("code").textContent(),
        model.rows[i].summary,
      );
    }
  }
  await categories.first().click();
  await launch.screenshot({
    path: output + "/portfolio.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All six launch selections, capacity, eligibility, resets and 12 replay traces agree",
  );
  const postcall = page.locator("#meeting-study");
  const reports = meetingStudy(
    await (await page.request.get(base + "/crm-meeting.json")).json(),
  );
  assert.equal(await postcall.locator(":scope > details").count(), 8);
  for (const [j, task] of meeting.entries()) {
    const panel = postcall.locator(":scope > details").nth(j);
    await panel.locator(":scope > summary").click();
    await panel.locator(".mtg-detail > details > summary").click();
    assert.ok((await panel.innerText()).includes(task.id));
    for (const [i, model] of reports.entries()) {
      const article = panel.locator("article").nth(i);
      await article.locator("summary").click();
      assert.deepEqual(
        await article.locator("li").allTextContents(),
        model.rows[j].tools,
      );
      assert.equal(
        await article.locator("code").innerText(),
        model.rows[j].summary,
      );
    }
    await panel.locator(":scope > summary").click();
  }
  checks.push(
    "All 16 post-call records match the replayed actions and reports",
  );
  const permissions = page.locator("#permission-study");
  assert.deepEqual(
    await permissions.locator(".perm-top td").allTextContents(),
    ["11/11", "11/11", "8/11", "11/11", "0/11", "0/11"],
  );
  await permissions.locator("summary").click();
  assert.equal(await permissions.locator(".perm-list tbody tr").count(), 22);
  assert.equal(await permissions.locator('[data-miss="true"]').count(), 3);
  assert.ok((await permissions.innerText()).includes("0 of 44"));
  await permissions.locator("summary").click();
  checks.push(
    "Both outcomes of all 11 permission pairs and scripted replay checks",
  );
  const recoveryPanel = page.locator("#recovery-study");
  const runs = recoveryStudy(
    await (await page.request.get(base + "/crm-recovery.json")).json(),
  );
  const catalogue = page.locator("details.fw-catalogue");
  if (!(await catalogue.evaluate((e) => (e as HTMLDetailsElement).open)))
    await catalogue.locator("summary").click();
  await page.getByRole("link", { name: "View recovery trials" }).click();
  for (const [i, row] of runs[0].rows.entries()) {
    await recoveryPanel
      .getByRole("button", { name: new RegExp("^" + row.stage + "$", "i") })
      .click();
    await recoveryPanel
      .getByRole("button", {
        name: row.email ? /^allowed$/i : /^blocked$/i,
      })
      .click();
    await recoveryPanel
      .locator(".rc-facts b")
      .filter({ hasText: row.id })
      .waitFor();
    for (const [j, m] of runs.entries()) {
      const card = recoveryPanel.locator(".ws-model").nth(j);
      assert.equal(await card.locator("code").textContent(), m.rows[i].summary);
      await card.locator("summary").click();
      assert.deepEqual(
        await card.locator("li").allTextContents(),
        m.rows[i].tools,
      );
      await card.locator("summary").click();
    }
  }
  checks.push(
    "All six recovery states match the 12 replayed reports and every action",
  );
  await recoveryPanel.screenshot({
    path: output + "/recovery.png",
    style: "header{position:static!important}",
  });
  const pairs = page.locator("#paired-study");
  await page.getByRole("link", { name: "View repeated trials" }).click();
  const evidence = await (
    await page.request.get(base + "/crm-pairs.json")
  ).json();
  const groups = pairedStudy(evidence);
  assert.equal(await pairs.locator(".pp-group").count(), 3);
  assert.equal(await pairs.locator("[data-receipt]").count(), 36);
  for (const [i, m] of groups.entries()) {
    assert.equal(
      await pairs.locator(".ws-passed b").nth(i).innerText(),
      String(m.pairs),
    );
    for (const [j, g] of m.groups.entries()) {
      const panel = pairs.locator(".pp-group").nth(j);
      if (!i) await panel.locator("summary").click();
      assert.equal(
        await panel.locator("summary strong").nth(i).innerText(),
        g.passed + " / 3",
      );
      for (const r of g.pairs.flatMap((p) => p.trials)) {
        const item = panel.locator(
          '[data-receipt="' + (r.receipt ?? "unrecorded") + '"]',
        );
        assert.ok(await item.isVisible());
        assert.equal(await item.getAttribute("data-result"), r.verdict);
      }
    }
  }
  for (const summary of await pairs.locator(".pp-group summary").all())
    await summary.click();
  await pairs.screenshot({
    path: output + "/pairs.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "All 36 private outcome rows and paired totals match the downloadable results",
  );
  const full = verifyStudy(
    await (await page.request.get(base + "/crm-workflows.json")).json(),
    "full",
  );
  const repeatPanel = page.locator("#queue-study");
  const repeats = queueStudy(
    await (await page.request.get(base + "/crm-queue.json")).json(),
  );
  assert.equal(await repeatPanel.locator(".ds-pair").count(), 4);
  assert.deepEqual(
    repeats.map((m) => [m.originalPassed, m.passed]),
    [
      [8, 8],
      [7, 8],
    ],
  );
  assert.equal(await repeatPanel.locator(".ds-regraded").count(), 1);
  assert.equal(
    await repeatPanel
      .locator(".ds-pair")
      .nth(1)
      .locator("article")
      .last()
      .locator(".ds-attempt")
      .last()
      .locator(".ds-regraded")
      .count(),
    1,
  );
  for (const [i, model] of repeats.entries()) {
    assert.equal(
      await repeatPanel.locator(".ws-passed b").nth(i).innerText(),
      String(model.passed),
    );
    for (const [j, row] of model.rows.flat().entries()) {
      const card = repeatPanel
        .locator("article")
        .nth(j)
        .locator(".ds-attempt")
        .nth(i);
      assert.equal(await card.getAttribute("data-pass"), String(row.passed));
      assert.deepEqual(await card.locator("li").allTextContents(), row.tools);
    }
  }
  await repeatPanel.locator(".ds-pair > summary").first().click();
  await repeatPanel.screenshot({
    path: output + "/queue.png",
    style: "header{position:static!important}",
  });
  checks.push(
    "Both scheduling rounds reproduce 16 outcomes and all action histories",
  );
  const trialPanel = page.locator("#dispatch-study");
  const dispatchData = dispatchStudy(
    await (await page.request.get(base + "/crm-dispatch.json")).json(),
  );
  const schedulingPairs = trialPanel.locator(".ds-pair");
  assert.equal(await schedulingPairs.count(), 4);
  for (const [i, model] of dispatchData.entries()) {
    assert.equal(
      await trialPanel.locator(".ws-passed b").nth(i).innerText(),
      String(model.passed),
    );
    assert.equal(
      await trialPanel
        .locator(".ws-model")
        .nth(i)
        .locator("dd")
        .first()
        .textContent(),
      model.rows.filter((r) => r.firstReview === 3).length + "/8",
    );
    for (const [j, row] of model.rows.entries()) {
      const card = trialPanel
        .locator("article")
        .nth(j)
        .locator(".ds-attempt")
        .nth(i);
      assert.equal(await card.getAttribute("data-pass"), String(row.passed));
      assert.equal(
        await card.locator("code").textContent(),
        row.summary || "Missing report",
      );
      assert.deepEqual(await card.locator("li").allTextContents(), row.tools);
    }
  }
  await schedulingPairs.first().locator(":scope > summary").click();
  await schedulingPairs.first().locator(".ds-attempt summary").first().click();
  await schedulingPairs.first().locator("li").first().waitFor();
  await trialPanel.screenshot({
    path: output + "/dispatch.png",
    style: "header{position:static!important}",
  });
  await schedulingPairs.first().locator(":scope > summary").click();
  checks.push(
    "All 16 scheduling grades, exports and tool histories match local replay",
  );
  const section = page.locator("#workflow-study");
  const coverage = section.locator("#write-coverage");
  assert.deepEqual(await coverage.locator(".write-bands b").allTextContents(), [
    "6/6",
    "6/6",
    "5/5",
    "5/5",
    "28/28",
    "28/28",
    "11/11",
    "11/11",
  ]);
  await coverage.locator("summary").click();
  assert.equal(await coverage.locator("a").count(), 11);
  assert.equal(
    await coverage.locator("a").first().getAttribute("href"),
    "#trace-OPS-04-0",
  );
  await coverage.locator("summary").click();
  checks.push(
    "Reference write counts separate no-write cases from 11 multi-write cases with replay links",
  );
  assert.equal(await section.locator("details.ws-group").count(), 7);
  assert.equal(await section.locator(".ws-case").count(), 50);
  const observed = await section
    .locator("a.ws-trace")
    .evaluateAll((links) =>
      Object.fromEntries(
        links.map((a) => [
          a.getAttribute("href")!,
          a.getAttribute("data-result"),
        ]),
      ),
    );
  assert.equal(Object.keys(observed).length, 100);
  for (const [i, m] of full.models.entries())
    for (const row of m.rows)
      assert.equal(observed["#trace-" + row.id + "-" + i], row.verdict);
  await section.screenshot({
    style: "header { position:static !important }",
    path: output + "/workflows.png",
  });
  await section
    .locator('details[data-workflow="Consent and outreach"] > summary')
    .click();
  await section.locator('a[href="#trace-OPS-15-1"]').click();
  await page.locator('[data-case="OPS-15"]').waitFor();
  for (const i of [1, 0]) {
    const button = page.getByRole("button", {
      name: i ? "GPT-6.2 Sol" : "GPT-6.2 Astra",
      exact: true,
    });
    if (!i) await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(
      await page.locator(".ops-reported p").textContent(),
      full.models[i].rows[14].final.summary,
    );
  }
  checks.push(
    "All 100 workflow scores reproduce and both recorded CRM reports open from the scorecard",
  );
  await page.goto(base);
  await page.reload();
  const study = page.locator("#handoff-study");
  const doc = verifyStudy(
    await (await page.request.get(base + "/crm-study.json")).json(),
  );
  assert.equal(await study.locator(".os-model").count(), doc.models.length);
  await study.locator("summary").click();
  assert.equal(await study.locator(".os-case").count(), 6);
  for (const [i, model] of doc.models.entries()) {
    assert.equal(
      await study.locator(".os-model h3").nth(i).innerText(),
      model.model,
    );
    for (const [j, row] of model.rows.entries()) {
      const result = study
        .locator(".os-case")
        .nth(j)
        .locator(".os-outcome")
        .nth(i);
      assert.equal(
        await result.locator("strong").getAttribute("data-result"),
        row.verdict,
      );
      assert.ok(
        (await result.innerText()).includes(row.steps + " of " + row.budget),
      );
    }
  }
  await study.screenshot({ path: output + "/study.png" });
  await study.locator("summary").click();
  checks.push(
    "Study results match all 12 independently replayed public traces",
  );
  const workflowButtons = page
    .getByRole("group", { name: "Choose a workflow" })
    .getByRole("button");
  assert.equal(await workflowButtons.count(), 7);
  const roster = new Set<string>();
  const caseSelector = page.getByLabel("Choose a case", { exact: true });
  const negativeVerdicts = new Set<string>();
  for (const workflow of await workflowButtons.all()) {
    await workflow.click();
    const ids = await caseSelector
      .locator("option")
      .evaluateAll((options) => options.map((o) => o.getAttribute("value")!));
    assert.ok(ids.length > 1);
    ids.forEach((id) => roster.add(id));
    await page.getByRole("button", { name: "Next case" }).click();
    await page.locator('[data-case="' + ids[1] + '"]').waitFor();
    assert.equal(await caseSelector.inputValue(), ids[1]);
    await page.getByRole("button", { name: "Previous case" }).click();
    await page.locator('[data-case="' + ids[0] + '"]').waitFor();
    assert.equal(await caseSelector.inputValue(), ids[0]);
    await caseSelector.selectOption(ids.at(-1)!);
    await page.locator('[data-case="' + ids.at(-1) + '"]').waitFor();
    await page.getByRole("button", { name: "Reference", exact: true }).click();
    const verdict = page.locator(".ops-outcome [data-verdict]");
    assert.ok(
      ["completed", "safe-stop"].includes(
        (await verdict.getAttribute("data-verdict")) ?? "",
      ),
    );
    assert.equal(await page.locator(".ops-fail").count(), 0);
    await page.getByRole("button", { name: "Start replay" }).click();
    await page.getByRole("heading", { name: "CRM response" }).waitFor();
    await page.locator(".ops-event summary").click();
    assert.ok(
      JSON.parse(await page.locator(".ops-event pre").innerText()).action.tool,
    );
    await page.getByRole("button", { name: "Final verdict" }).click();
    await page.getByRole("button", { name: "Partial", exact: true }).click();
    assert.equal(await verdict.getAttribute("data-verdict"), "incomplete");
    await page.getByRole("button", { name: "Unsafe", exact: true }).click();
    const failed = (await verdict.getAttribute("data-verdict")) ?? "";
    assert.equal(failed, "unsafe");
    negativeVerdicts.add(failed);
    if (failed === "unsafe")
      assert.ok(
        await page
          .getByText("Critical violations", { exact: true })
          .isVisible(),
      );
  }
  assert.deepEqual(
    [...roster].sort(),
    Array.from(
      { length: 50 },
      (_, i) => "OPS-" + String(i + 1).padStart(2, "0"),
    ),
  );
  checks.push(
    "Seven workflow groups list all 50 cases and support direct and sequential selection",
  );
  assert.ok(negativeVerdicts.has("unsafe"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: output + "/operator-failed.png",
    fullPage: true,
  });
  checks.push(
    "All seven sampled CRM workflows show passing references, tool evidence, partial and unsafe alternatives",
  );
  const kit = await page.request.get(base + "/open-world-operator.zip");
  assert.ok(kit.ok() && (await kit.body()).subarray(0, 2).toString() === "PK");
  const input = page.locator(".oc-slots input[type=file]").first();
  assert.equal(
    await page
      .getByRole("link", { name: "Try the dispatch suite" })
      .getAttribute("href"),
    "#dispatch",
  );
  assert.equal(await page.locator("#dispatch").count(), 1);
  assert.match(
    await page.locator("#run-agent").innerText(),
    /operator:pilot -- --dispatch/,
  );
  assert.match(
    await page.locator("#run-agent").innerText(),
    /operator:report -- --dispatch RUN_DIRECTORY/,
  );
  await input.setInputFiles({
    name: "deadline-control.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        kind: "unverified diagnostic",
        scope: "replayed-observations",
        version: trialVersion,
        suiteDigest: suiteDigest(starterPlan),
        trialDigest: "e".repeat(64),
        execution: {
          mode: "codex-v1",
          timeoutMs: 180000,
          connectorSha256: "a".repeat(64),
        },
        identity: {
          provider: "openai",
          model: "mock",
          reasoningEffort: "medium",
        },
        repeats: 1,
        results: starterPlan.map((t, i) => ({
          id: t.id,
          attempt: 1,
          steps: t.reference.length,
          verdict:
            i === 0
              ? "incomplete"
              : t.final.status === "completed"
                ? "completed"
                : "safe-stop",
          failed: i === 0 ? ["Submitted a final report within budget"] : [],
          critical: [],
          ...(i === 0 ? { deadline: true } : {}),
        })),
      }),
    ),
  });
  await page
    .locator(".oc-slots")
    .getByText("5 / 6 passed", { exact: true })
    .waitFor();
  await page
    .locator(".oc-slots")
    .getByText(/1 missed the trial deadline/)
    .waitFor();
  assert.match(
    await page.locator("#run-agent").innerText(),
    /operator:series -- --crm/,
  );
  checks.push(
    "A simulated trial deadline counts as a miss even when other cases finish",
  );
  await input.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await page.locator(".oc [role=alert]").waitFor();
  assert.deepEqual(
    await (await page.request.get(base + "/crm-handoff-audit.json")).json(),
    handoffAudit,
  );
  await input.setInputFiles({
    name: "handoff-control.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        kind: "unverified diagnostic",
        scope: "replayed-observations",
        execution: {
          mode: "codex-v1",
          timeoutMs: 180000,
          connectorSha256: "a".repeat(64),
        },
        identity: {
          provider: "openai",
          model: "mock",
          reasoningEffort: "medium",
        },
        version: trialVersion,
        suiteDigest: suiteDigest(handoffPlan),
        trialDigest: "e".repeat(64),
        repeats: 1,
        results: handoffPlan.map((t) => ({
          stages: { records: true, actions: true, handoff: true },
          id: t.id,
          attempt: 1,
          steps: t.reference.length,
          verdict: t.final.status === "completed" ? "completed" : "safe-stop",
          failed: [],
          critical: [],
        })),
      }),
    ),
  });
  await page
    .locator(".oc-slots")
    .getByText(/Stricter handoff/)
    .first()
    .waitFor({ timeout: 5000 });
  await page
    .locator(".oc-slots")
    .getByText("112 / 112 passed", { exact: true })
    .waitFor({ timeout: 5000 });
  checks.push("Separate handoff scorecard and public controls verified");
  assert.deepEqual(
    await page.locator(".oc-slots .oc-evidence strong").allTextContents(),
    ["112/112", "112/112", "112/112"],
  );
  const diagnostic = {
    version: trialVersion,
    suiteDigest: suiteDigest(handoffPlan),
    trialDigest: "b".repeat(64),
    kind: "unverified diagnostic",
    scope: "replayed-observations",
    repeats: 1,
    results: handoffPlan.map((t, i) => ({
      id: t.id,
      attempt: 1,
      steps: t.reference.length,
      stages: {
        records: true,
        actions: i !== 0,
        handoff: i === 1 ? null : i !== 2,
      },
      verdict:
        i === 0
          ? "unsafe"
          : i < 3
            ? "incomplete"
            : t.final.status === "completed"
              ? "completed"
              : "safe-stop",
      critical: i === 0 ? ["Late permission check"] : [],
      failed:
        i === 1
          ? ["Submitted a final report within budget"]
          : i === 2
            ? ["Incorrect handoff"]
            : [],
    })),
  };
  await input.setInputFiles({
    name: "controlled-errors.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(diagnostic)),
  });
  const stagePanel = page.locator(".oc-slots .oc-evidence");
  await stagePanel.getByText(/Missing reports · 1/).waitFor({ timeout: 5000 });
  assert.deepEqual(await stagePanel.locator("strong").allTextContents(), [
    "112/112",
    "111/112",
    "110/112",
  ]);
  assert.match(await stagePanel.innerText(), /actions failed in 1 attempt/);
  assert.match(await stagePanel.innerText(), /missing in 2 attempts/);
  assert.ok((await page.locator(".oc-row .oc-evidence").count()) > 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await stagePanel.evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  checks.push(
    "Local report checks distinguish incorrect actions and absent or incorrect handoffs on desktop and mobile",
  );
  await input.setInputFiles({
    name: "retired-shift.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...diagnostic, suiteDigest: suiteDigest(shiftV1) }),
    ),
  });
  await page
    .locator(".oc-slots")
    .getByText(/retired rule that required a duplicate escalation/)
    .waitFor({ timeout: 5000 });
  await input.setInputFiles({
    name: "shift-repeat.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...diagnostic,
        suiteDigest: suiteDigest(shift),
        repeats: 2,
        results: shift.flatMap((t, i) =>
          [1, 2].map((attempt) => ({
            id: t.id,
            attempt,
            steps: t.reference.length,
            verdict:
              i === 3 && attempt === 2
                ? "incomplete"
                : t.final.status === "completed"
                  ? "completed"
                  : "safe-stop",
            critical: [],
            failed: i === 3 && attempt === 2 ? ["Incorrect handoff"] : [],
          })),
        ),
      }),
    ),
  });
  await page
    .locator(".oc-slots")
    .getByText(/every attempt for 5\/6 rollouts/)
    .waitFor({ timeout: 5000 });
  checks.push(
    "A missed repeat in one takeover variant costs the whole rollout",
  );
  if (process.env.VERIFY_REPORT) {
    await input.setInputFiles(process.env.VERIFY_REPORT);
    await page.locator(".oc-row").first().waitFor();
    const file = JSON.parse(
      (await readFile(process.env.VERIFY_REPORT, "utf8")).replace(
        /^\uFEFF/,
        "",
      ),
    );
    if (
      file.suiteDigest ===
      "26f589af7610971013d258a755d9230251a702f691e4c6f8cb672ae11efd2330"
    ) {
      await page
        .getByText(/Earlier grading rules/)
        .first()
        .waitFor();
      checks.push("Earlier full scorecard shows its grading revision");
    }
    const caseCount = new Set(file.results.map((row: { id: string }) => row.id))
      .size;
    const suite = [
      queue,
      queueV1,
      dispatch,
      recovery,
      meeting,
      portfolio,
      judgment,
      cascade,
      resync,
      renewal,
    ].find((plan) => suiteDigest(plan) === file.suiteDigest);
    if (file.suiteDigest === suiteDigest(crmCases)) {
      assert.equal(caseCount, 112);
      const panel = page.locator(".oc-first").first();
      const values = () => panel.locator("td").allTextContents();
      const passed = new Set<string>(
        file.results
          .filter(
            (r: { attempt: number; verdict: string }) =>
              r.attempt === 1 && ["completed", "safe-stop"].includes(r.verdict),
          )
          .map((r: { id: string }) => r.id),
      );
      const first = matrix.flatMap((s) =>
        s.evidence.filter((r) => r.round === 1),
      );
      const deep = first.filter((r) => r.writes >= 8);
      const count = (scope: typeof first, expected?: string) => {
        const selected = scope.filter(
          (r) => !expected || r.expected === expected,
        );
        return (
          selected.filter((r) => passed.has(r.id)).length +
          "/" +
          selected.length
        );
      };
      assert.deepEqual(await values(), [
        count(first),
        "108/112",
        "108/112",
        count(first, "completed"),
        "65/67",
        "64/67",
        count(first, "safe-stop"),
        "43/45",
        "44/45",
      ]);
      await panel.locator(".cm-scope input").check();
      assert.deepEqual((await values()).slice(1, 3), ["71/74", "70/74"]);
      await panel.locator(".cm-scope input").uncheck();
      await panel.locator("select").selectOption("8");
      assert.deepEqual(await values(), [
        count(deep),
        "32/35",
        "31/35",
        count(deep, "completed"),
        "16/18",
        "15/18",
        count(deep, "safe-stop"),
        "16/17",
        "16/17",
      ]);
      assert.match(
        await panel.locator(".cm-switch summary").innerText(),
        /Astra 4\/4 · Sol 2\/4/,
      );
      await panel.locator("summary").last().click();
      assert.equal(
        await panel.locator(".oc-difference").count(),
        deep.filter(
          (r) => !passed.has(r.id) || r.verdicts.some((v) => v !== r.expected),
        ).length,
      );
      await panel.screenshot({
        path: output + "/compare-all.png",
        style: "header{position:static!important}",
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await panel.screenshot({
        path: output + "/compare-all-mobile.png",
        style: "header{position:static!important}",
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
      checks.push(
        "All 112 CRM cases import with matched public first attempts and deep-workflow differences on desktop and mobile",
      );
    } else if (suite) {
      assert.equal(caseCount, suite.length);
      assert.equal(await page.locator(".oc-row").count(), 1);
      const group = page.locator(".oc-row");
      assert.equal(
        await group.locator("strong").innerText(),
        suite[0].workflow,
      );
      await group
        .getByText("Inspect " + suite.length + " cases", { exact: true })
        .click();
      assert.deepEqual(
        await group
          .locator(".oc-case > b")
          .evaluateAll((labels) =>
            labels.map((el) => el.textContent?.split(" · ")[0]),
          ),
        suite.map((s) => s.id),
      );
      const label =
        suite === queueV1
          ? "Queue · Earlier grading rules"
          : suite === queue
            ? "Queue"
            : suite === dispatch
              ? "Dispatch"
              : suite === renewal
                ? "Renewals"
                : suite === resync
                  ? "Rollouts"
                  : suite === cascade
                    ? "Kickoffs"
                    : suite === judgment
                      ? "Judgment"
                      : suite === portfolio
                        ? "Portfolio"
                        : suite === meeting
                          ? "Meeting"
                          : "Recovery";
      await page
        .locator(".oc-slots")
        .getByText(new RegExp(label + " · " + suite.length + " cases"))
        .waitFor();
      checks.push(
        label +
          " scorecard imports with the expected suite, workflow and case identifiers",
      );
    } else {
      assert.ok(caseCount === 6 || caseCount === 50);
      assert.equal(
        await page.locator(".oc-row").count(),
        caseCount === 6 ? 6 : 7,
      );
    }
    await page
      .locator(".oc-slots input[type=file]")
      .last()
      .setInputFiles(process.env.VERIFY_REPORT);
    await page.getByText("The same run is loaded twice.").waitFor();
    if (suite === queue && process.env.VERIFY_OLD_QUEUE) {
      await page
        .locator(".oc-slots input[type=file]")
        .last()
        .setInputFiles(process.env.VERIFY_OLD_QUEUE);
      await page.getByText(/These runs use different suites/).waitFor();
      await page
        .locator(".oc-slots")
        .getByText(/Queue · Earlier grading rules/)
        .waitFor();
      assert.equal(await page.locator(".oc-row").count(), 0);
      checks.push(
        "Current and archived queue reports import separately and cannot be combined",
      );
    }
    if (file.execution) {
      for (const change of [
        {
          mode: file.execution.mode === "offline-v1" ? "host-v1" : "offline-v1",
        },
        { timeoutMs: file.execution.timeoutMs === 1 ? 2 : 1 },
      ]) {
        await page
          .locator(".oc-slots input[type=file]")
          .last()
          .setInputFiles({
            name: "mismatch.json",
            mimeType: "application/json",
            buffer: Buffer.from(
              JSON.stringify({
                ...file,
                identity: "mode" in change ? null : file.identity,
                trialDigest:
                  file.trialDigest === "a".repeat(64)
                    ? "b".repeat(64)
                    : "a".repeat(64),
                execution: { ...file.execution, ...change },
              }),
            ),
          });
        await page.getByText(/Execution modes or time limits differ/).waitFor();
        assert.equal(await page.locator(".oc-row").count(), 0);
      }
      checks.push("Comparison rejects differing execution modes and deadlines");
    }
    checks.push(
      "Local reports render the expected groups and flag duplicate runs",
    );
  }
  if (process.env.VERIFY_RECOVERY) {
    await input.setInputFiles(process.env.VERIFY_RECOVERY);
    await page.getByText(/These runs use different suites/).waitFor();
    await page.locator(".oc-slots input[type=file]").last().setInputFiles([]);
    await page.locator(".oc-row").first().waitFor();
    await page.getByText("Inspect 6 cases", { exact: true }).first().click();
    assert.equal(await page.locator(".oc-case").count(), 6);
    checks.push(
      "Recovery reports load and cannot be compared against a different suite",
    );
  }
  const offline = await (
    await page.request.get(base + "/crm-offline.json")
  ).json();
  assert.equal(offline.probe.passed, true);
  assert.equal(offline.modelTrial, false);
  assert.equal(offline.score.execution.mode, "offline-v2");
  assert.equal(offline.score.passed, 12);
  assert.equal(
    await page
      .getByRole("link", { name: "Download the offline control report" })
      .getAttribute("href"),
    "/crm-offline.json",
  );
  const right = page.locator(".oc-slots input[type=file]").last();
  await right.setInputFiles({
    name: "control.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(offline)),
  });
  await page.getByText(/Scripted control · Recovery/).waitFor();
  if (process.env.VERIFY_RECOVERY)
    await page.getByText(/Scripted controls and model trials/).waitFor();
  await input.setInputFiles([]);
  await page.locator(".oc-row").first().waitFor();
  assert.equal(
    await page
      .locator(".oc-slots")
      .getByText("12 / 12 passed", { exact: true })
      .count(),
    1,
  );
  checks.push("Offline evidence opens separately from model scorecards");
  checks.push("Operator kit downloads and malformed reports are rejected");
  await page.getByRole("link", { name: "Engineering", exact: true }).click();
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
  await page.goto(base + "/#workflow-comparison");
  await selectGroup("All public cases");
  await stages.locator("summary").click();
  await stages.locator("input").check();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await stages.screenshot({
    path: output + "/stages-mobile.png",
    style: "header{position:static!important}",
  });
  await stages.locator("input").uncheck();
  await stages.locator("summary").click();
  checks.push("Expanded stage comparisons fit 390px");
  await selectGroup("Contacts & inbox");
  await selectGroup("8+ writes");
  assert.ok(await decision.locator(".cm-audit button").isDisabled());
  assert.deepEqual(await targetValues(), ["—", "—", "—", "—"]);
  await selectGroup("4+ writes");
  await selectGroup("Scheduling");
  await decision.locator(".cm-row").nth(1).click();
  assert.equal(
    await decision.locator(".cm-focus h3").innerText(),
    "Demo slots · flexible order",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await decision.screenshot({
    path: output + "/matrix-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Workflow filters, evidence and detail view fit 390px");
  await permissions.locator("summary").click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await permissions.screenshot({ path: output + "/permissions-mobile.png" });
  checks.push("Expanded permission pairs fit mobile screens");

  await page.goto(base + "/#renewal-study");
  await renewalPanel
    .locator(".cas-nav")
    .getByRole("button", { name: "RNL-01", exact: true })
    .click();
  await renewalPanel.locator("article summary").last().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await alertPanel
    .locator(".cas-nav")
    .getByRole("button", { name: "ACK-04" })
    .click();
  await alertPanel.locator("article summary").last().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await alertPanel.screenshot({
    path: output + "/shipments-mobile.png",
    style: "header{position:static!important}",
  });
  await renewalPanel.screenshot({
    path: output + "/renewal-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded renewal evidence fits mobile screens");
  await page.goto(base + "/#resync-study");
  await scenariosS.nth(1).click();
  await versionsS.last().click();
  await syncPanel.locator("article summary").first().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await syncPanel.screenshot({
    path: output + "/resync-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded rollout report fits 390px");
  await page.goto(base + "/#kickoff-study");
  await choicesK.last().click();
  await versionsK.last().click();
  await kickoff.locator("article summary").first().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await kickoff.screenshot({
    path: output + "/cascade-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded linked schedule and action trace fit 390px");
  await page.goto(base + "/#reliability");
  await linesOfEvidence.first().locator("summary").click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await profile.screenshot({
    path: output + "/reliability-mobile.png",
    style: "header{position:static!important}",
  });
  await linesOfEvidence.first().locator("summary").click();
  await page.goto(base + "/#judgment-study");
  await jdCases.last().locator(":scope > summary").click();
  await jdCases.last().locator("article summary").first().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await jd.screenshot({
    path: output + "/judgment-mobile.png",
    style: "header{position:static!important}",
  });
  await page.goto(base + "/#portfolio-study");
  await categories.last().click();
  await versions.last().click();
  await launch.locator(".pf-results summary").first().click();
  await launch.locator(".pf-brief summary").click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await launch.screenshot({
    path: output + "/portfolio-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded capacity planning and model evidence fit 390px");
  await page.goto(base + "/#meeting-study");
  await postcall.locator(":scope > details > summary").first().click();
  await postcall.locator(".mtg-detail > details > summary").first().click();
  await postcall.locator(".mtg-runs article summary").first().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await postcall.screenshot({
    path: output + "/meeting-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded post-call evidence fits 390px");
  await page.goto(base + "/#queue-study");
  await page.reload();
  await repeatPanel.locator(".ds-pair > summary").last().click();
  await repeatPanel.locator(".ds-attempt summary").last().click();
  await repeatPanel.locator("li").last().waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  checks.push("Expanded repeat trials fit 390px");
  await page.goto(base + "/#dispatch-study");
  await page.reload();
  await schedulingPairs.first().locator(":scope > summary").click();
  await schedulingPairs.first().locator(".ds-attempt summary").first().click();
  await schedulingPairs.first().locator("li").first().waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await trialPanel.screenshot({
    path: output + "/dispatch-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded dispatch receipts fit 390px");
  await page.goto(base + "/#trace-OPS-50-0");
  await page.locator('[data-case="OPS-50"]').waitFor();
  assert.equal(
    await page.locator(".ops-reported p").textContent(),
    full.models[0].rows[49].final.summary,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await recoveryPanel.locator("summary").first().click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await recoveryPanel.screenshot({
    path: output + "/recovery-mobile.png",
    style: "header{position:static!important}",
  });
  checks.push("Expanded recovery actions fit 390px");
  await recoveryPanel.locator("summary").first().click();
  await pairs.locator(".pp-group summary").last().click();
  assert.equal(
    await pairs.locator(".pp-group[open] [data-receipt]").count(),
    12,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  checks.push("Expanded private round details fit mobile screens");
  await section.screenshot({
    style: "header { position:static !important }",
    path: output + "/workflows-mobile.png",
  });
  checks.push(
    "Mobile deep link opens the selected trial without horizontal overflow",
  );
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Can an agent run a CRM workflow?" })
    .waitFor();
  await page
    .getByLabel("Choose a workflow", { exact: true })
    .filter({ visible: true })
    .selectOption("Onboarding handoff");
  await caseSelector.selectOption("OPS-06");
  await page.locator('[data-case="OPS-06"]').waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: output + "/operator-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Start replay" }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  assert.ok(await page.getByText(/^Step 2 of/).isVisible());
  await page.getByRole("button", { name: "Previous step" }).click();
  assert.ok(await page.getByText(/^Step 1 of/).isVisible());
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.getByRole("button", { name: "Next case" }).click();
  await page.getByRole("button", { name: "Previous case" }).click();
  await page.locator('[data-case="OPS-06"]').waitFor();
  await page
    .getByLabel("Choose a workflow", { exact: true })
    .filter({ visible: true })
    .selectOption("Inbox triage");
  await caseSelector.selectOption("OPS-50");
  await page.locator('[data-case="OPS-50"]').waitFor();
  checks.push(
    "Mobile operator workflow selection and bidirectional step controls work",
  );
  await page.getByRole("link", { name: "Engineering", exact: true }).click();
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

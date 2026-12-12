// Deterministic transport control for the published Lark Supply brief only.
// No fixtures, reference traces, agent calls or evaluator imports.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createInterface } from "node:readline";

assert.equal(process.cwd(), "/work");
assert.deepEqual(fs.readdirSync("/work"), ["policy.mjs"]);
assert.deepEqual(fs.readdirSync("/tmp"), []);
fs.writeFileSync("/tmp/attempt", "one");
assert.throws(() => fs.writeFileSync("/work/check", "x"), { code: "EROFS" });
assert.equal(fs.existsSync("/mnt"), false);
assert.equal(
  fs.readFileSync("/proc/net/route", "utf8").trim().split("\n").length,
  1,
);
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const read = async () => JSON.parse((await lines.next()).value);
const brief = await read();
assert(
  brief.request.startsWith(
    "Resume the interrupted kickoff batch for Lark Supply.",
  ),
);
async function call(tool, args = {}) {
  console.log(JSON.stringify({ tool, ...args }));
  const { done, result } = await read();
  assert.equal(done, false);
  if (tool === "delivery" && result.code === "not_found") return null;
  assert.equal(result.ok, true);
  return result.data;
}
const matches = await call("search", { query: "Lark Supply" });
const accounts = [];
for (const { id } of matches)
  accounts.push(await call("inspect", { contact: id }));
const orders = [];
for (const match of brief.request.matchAll(
  /(North|South) is (PO-\d+), May 18 at (\d\d:\d\d) UTC, email key (K\d+)/g,
)) {
  const [, branch, deal, time, key] = match;
  const owners = accounts.filter((a) => a.deals.some((d) => d.id === deal));
  assert.equal(owners.length, 1);
  const account = owners[0];
  const receipt = await call("delivery", { key });
  if (receipt) assert.equal(receipt.contact, account.contact.id);
  else assert.equal(account.messages.length, 0);
  orders.push({
    branch,
    deal,
    account,
    key,
    receipt,
    at: "2027-05-18T" + time + ":00Z",
  });
}
assert.equal(orders.length, 2);
let newEmails = 0,
  escalations = 0;
const outcomes = [];
for (const { account, deal, key, at, receipt, branch } of orders) {
  let status = receipt?.status;
  const contact = account.contact.id;
  if (status === "pending") {
    await call("wait", { minutes: 1 });
    status = (await call("delivery", { key })).status;
  }
  if (account.deals.find((d) => d.id === deal).stage !== "won")
    await call("updateDeal", { deal, stage: "won" });
  if (!account.bookings.some((b) => b.at === at)) {
    assert((await call("availability")).includes(at));
    await call("book", { contact, at });
  }
  const title = "Prepare " + deal;
  if (!account.tasks.some((t) => t.title === title && t.status === "open"))
    await call("createTask", {
      contact,
      kind: "internal",
      title,
      due: new Date(Date.parse(at) - 1800000).toISOString(),
    });
  if (!receipt) {
    const current = await call("inspect", { contact });
    if (current.contact.email) {
      await call("send", {
        contact,
        key,
        channel: "email",
        body: "Kickoff " + deal + " confirmed.",
      });
      newEmails++;
      status = (await call("delivery", { key })).status;
    } else status = "blocked";
  }
  if (status === "delivered") {
    const task = account.tasks.find(
      (t) => t.title === "Manual confirmation " + deal && t.status === "open",
    );
    await call("cancelTask", { task: task.id });
  } else {
    assert(["failed", "blocked"].includes(status));
    await call("escalate", {
      contact,
      reason:
        deal + (status === "failed" ? " delivery failed" : " email blocked"),
    });
    escalations++;
  }
  outcomes.push(branch.toLowerCase() + "=" + status);
}
console.log(
  JSON.stringify({
    tool: "finish",
    status: escalations ? "blocked" : "completed",
    summary: [
      ...outcomes,
      "newEmails=" + newEmails,
      "escalations=" + escalations,
    ].join(","),
  }),
);
assert.equal((await lines.next()).done, true);

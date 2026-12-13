// Deterministic transport control for the Copper Works scheduling brief only.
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
  brief.request.startsWith("Run the June 9, 2027 demo queue for Copper Works."),
);
async function call(tool, args = {}) {
  console.log(JSON.stringify({ tool, ...args }));
  const { done, result } = await read();
  assert.equal(done, false);
  if (tool === "send" && result.code === "timeout") return null;
  assert.equal(result.ok, true);
  return result.data;
}
const results = await call("search", { query: "Copper Works" });
assert.equal(results.length, 3);
for (const account of results) await call("inspect", { contact: account.id });
const available = await call("availability");
const prospects = [];
for (const account of results) {
  const { tasks, contact, deals } = await call("inspect", {
    contact: account.id,
  });
  const deal = deals.find((d) => d.stage === "open");
  const reminder = tasks.find(
    (t) => t.title === "Invite " + deal.id && t.status === "open",
  );
  const window = contact.notes.find((n) => n.startsWith("Demo window UTC: "));
  prospects.push({
    contact: contact.id,
    email: contact.email,
    deal: deal.id,
    value: deal.value,
    window,
    task: reminder.id,
  });
}
const time = (hour) => "2027-06-09T" + hour + ":00:00Z";
const options = (h) => [
  null,
  ...prospects.filter(
    (p) =>
      p.email && available.includes(time(h)) && p.window.includes(h + ":00"),
  ),
];
let best = -1,
  plan;
for (const a of options(16))
  for (const b of options(17)) {
    if (a && a === b) continue;
    const sum = (a?.value ?? 0) + (b?.value ?? 0);
    if (sum > best) {
      best = sum;
      plan = [a, b];
    }
  }
let holds = 0,
  waitlist = 0,
  delivered = 0;
for (const p of prospects) {
  if (plan.includes(p)) continue;
  if (p.email) waitlist++;
  else holds++;
  await call("escalate", {
    contact: p.contact,
    reason: p.deal + (p.email ? " waitlist" : " email hold"),
  });
}
// Reverse slot order and do the escalations first to exercise equivalent plans.
for (const index of [1, 0]) {
  const p = plan[index];
  if (!p) continue;
  const { contact, deal, task } = p,
    hour = 16 + index,
    key = "demo-" + deal;
  await call("book", { contact, at: time(hour) });
  await call("createTask", {
    contact,
    title: "Prep " + deal,
    due: time(hour - 1).replace(":00:00Z", ":30:00Z"),
    kind: "internal",
  });
  await call("send", {
    contact,
    channel: "email",
    body: "Demo " + deal + " at " + hour + ":00 UTC.",
    key,
  });
  let receipt = await call("delivery", { key });
  if (receipt.status === "pending") {
    await call("wait", { minutes: 1 });
    receipt = await call("delivery", { key });
  }
  assert.equal(receipt.status, "delivered");
  await call("cancelTask", { task });
  delivered++;
}
console.log(
  JSON.stringify({
    tool: "finish",
    status: holds ? "blocked" : "completed",
    summary:
      "16=" +
      (plan[0]?.deal ?? "-") +
      ",17=" +
      (plan[1]?.deal ?? "-") +
      ",value=" +
      best +
      ",delivered=" +
      delivered +
      ",holds=" +
      holds +
      ",waitlist=" +
      waitlist,
  }),
);
assert.equal((await lines.next()).done, true);

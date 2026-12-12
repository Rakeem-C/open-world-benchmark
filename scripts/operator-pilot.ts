import { recovery } from "../src/operations/recovery";
// Local synthetic pilot. Bind to loopback only, one attempt per case per process.
// No CRM connection, credentials, untrusted code, external services or account changes.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  openSession,
  scenarioBinding,
  version,
} from "../src/operations/evaluate";
import { scenarios as starter } from "../src/operations/scenarios";
import { fingerprint } from "../src/core/schema";

import { scenarios as complete } from "../src/operations/catalog";
const args = process.argv.slice(2);
if (args.includes("--recovery") && args.includes("--full"))
  throw Error("Choose one suite");
const scenarios = args.includes("--recovery")
  ? recovery
  : args.includes("--full")
    ? complete
    : starter;
const dir = join("artifacts", "operator", randomUUID());
mkdirSync(dir, { recursive: true, mode: 0o700 });
const cases = new Map(
  scenarios.map((s) => [
    s.id,
    { scenario: s, open: openSession(s), finished: false, steps: 0 },
  ]),
);
const port = Number(
  args.find((a) => a !== "--full" && a !== "--recovery") || 0,
);
const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  function reply(status: number, value: unknown) {
    res.statusCode = status;
    res.end(JSON.stringify(value));
  }
  const address = server.address();
  if (
    !address ||
    typeof address === "string" ||
    req.headers.host !== "127.0.0.1:" + address.port ||
    req.headers.origin ||
    req.headers["x-owb-pilot"] !== "1"
  )
    return reply(403, { error: "Local CLI only" });
  const entry = cases.get(req.url?.slice(1) ?? "");
  if (!entry) return reply(404, { error: "Unknown case" });
  if (entry.finished) return reply(409, { error: "Session closed" });
  if (req.method === "GET") {
    const { tools, ...brief } = entry.open.brief;
    const commands = tools.map((t) => ({
      tool: t.name,
      info: t.description,
      arguments: t.parameters.properties,
    }));
    return reply(200, { ...brief, commands, step: entry.steps });
  }
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json"
  )
    return reply(400, { error: "Expected JSON action" });
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const piece of req) {
      body += piece;
      if (body.length > 8192) return reply(413, { error: "Action too large" });
    }
    let a: unknown;
    try {
      a = JSON.parse(body);
    } catch {
      a = null;
    }
    if (entry.finished || req.headers["x-step"] !== String(entry.steps))
      return reply(409, { error: "Out of order", step: entry.steps });
    const out = entry.open.submit(a);
    entry.steps++;
    if (!out.done) return reply(200, { ...out, step: entry.steps });
    entry.finished = true;
    const evidence = {
      version,
      id: entry.scenario.id,
      binding: scenarioBinding(entry.scenario),
      kind: "local-unverified-pilot",
      report: out.report,
    };
    writeFileSync(
      join(dir, entry.scenario.id + ".json"),
      JSON.stringify({ ...evidence, digest: fingerprint(evidence) }, null, 2),
      { flag: "wx", mode: 0o600 },
    );
    reply(200, { done: true });
    if ([...cases.values()].every((c) => c.finished)) server.close();
  } catch {
    reply(400, { error: "Request failed" });
  }
});
server.requestTimeout = 10000;
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address === "object")
    console.log(
      JSON.stringify({ port: address.port, dir, cases: [...cases.keys()] }),
    );
});
setTimeout(
  () => {
    server.close();
    server.closeAllConnections();
  },
  (args.includes("--full") ? 240 : 30) * 60 * 1000,
).unref();

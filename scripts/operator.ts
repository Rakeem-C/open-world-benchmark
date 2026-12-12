import { recovery } from "../src/operations/recovery";
import { createInterface } from "node:readline";
import { scenarios } from "../src/operations/catalog";
import { openSession } from "../src/operations/evaluate";

const scenario = [...scenarios, ...recovery].find(
  (s) => s.id === process.argv[2],
);
if (!scenario) {
  console.error(
    "Usage: npm run --silent operator -- <" +
      [...scenarios, ...recovery].map((s) => s.id).join("|") +
      ">",
  );
  process.exitCode = 2;
} else {
  const session = openSession(scenario);
  console.log(JSON.stringify(session.brief));
  const lines = createInterface({
    input: process.stdin,
    terminal: false,
    crlfDelay: Infinity,
  });
  let finished = false;
  for await (const line of lines) {
    let action: unknown;
    try {
      action = Buffer.byteLength(line) <= 8192 ? JSON.parse(line) : null;
    } catch {
      action = null;
    }
    const response = session.submit(action);
    console.log(JSON.stringify(response));
    if (response.done) {
      finished = true;
      lines.close();
      break;
    }
  }
  if (!finished) {
    console.log(JSON.stringify({ done: true, report: session.abort() }));
    process.exitCode = 1;
  }
}

import { availableCases as cases, selectSuite } from "./operator-suites";
import { createInterface } from "node:readline";
import { openSession } from "../src/operations/evaluate";

const args = process.argv.slice(2);
const plan =
  args[0] === "--region"
    ? selectSuite({ region: true })
    : args[0] === "--desk"
      ? selectSuite({ desk: true })
      : args[0] === "--field"
        ? selectSuite({ field: true })
        : args[0] === "--shift"
          ? selectSuite({ shift: true })
          : args[0] === "--handoff"
            ? selectSuite({ handoff: true })
            : cases;
const scenario =
  args.length === (plan === cases ? 1 : 2) &&
  plan.find((s) => s.id === args.at(-1));
if (!scenario) {
  console.error(
    "Usage: npm run --silent operator -- [--handoff | --shift | --field | --desk | --region] <" +
      plan.map((s) => s.id).join("|") +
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

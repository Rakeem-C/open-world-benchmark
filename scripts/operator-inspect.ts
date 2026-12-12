import { readFileSync, statSync } from "node:fs";
import { inspectCheckpoint } from "../src/operations/checkpoint";
try {
  const [file, ...rest] = process.argv.slice(2);
  if (
    rest.length ||
    !file?.endsWith(".partial") ||
    statSync(file).size > 8388608
  )
    throw Error();
  console.log(
    JSON.stringify(
      inspectCheckpoint(JSON.parse(readFileSync(file, "utf8"))),
      null,
      2,
    ),
  );
} catch {
  console.error(
    "Supply one intact .partial checkpoint from this kit. Could not verify the saved actions.",
  );
  process.exitCode = 1;
}

import { auditField } from "../src/operations/field-audit";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const result = auditField();
const args = process.argv.slice(2);
if (!args.length) console.log(JSON.stringify(result, null, 2));
else if (args.length === 1 && args[0] === "--verify") {
  const saved = JSON.parse(
    readFileSync(
      new URL("../public/crm-field-controls.json", import.meta.url),
      "utf8",
    ),
  );
  if (!isDeepStrictEqual(result, saved))
    throw Error("Saved field audit has drifted");
  console.log(
    result.rows.length +
      " paired controls passed, " +
      result.writes.positions +
      " required writes tested for omission and duplication.",
  );
} else throw Error("Use --verify to check the published controls");

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cache } from "react";
import { dispatchRepeats } from "../../operations/dispatch-repeats";
import { trialArtifacts } from "../../operations/workflow-evidence";

export const readField = cache(() =>
  JSON.parse(
    readFileSync(
      join(process.cwd(), "public", "crm-field-trials.json"),
      "utf8",
    ),
  ),
);
export const readDesk = cache(() =>
  JSON.parse(
    readFileSync(join(process.cwd(), "public", "crm-desk-trials.json"), "utf8"),
  ),
);
export const readRegion = cache(() =>
  JSON.parse(
    readFileSync(
      join(process.cwd(), "public", "crm-region-trials.json"),
      "utf8",
    ),
  ),
);
export const studyData = cache(() =>
  trialArtifacts(
    readField(),
    readDesk(),
    readRegion(),
    JSON.parse(
      readFileSync(join(process.cwd(), "public", "crm-run-times.json"), "utf8"),
    ),
  ),
);

export const readRepeat = cache((k: 2 | 3) =>
  JSON.parse(
    readFileSync(
      join(process.cwd(), "public", "crm-dispatch-" + k + ".json"),
      "utf8",
    ),
  ),
);
export const repeatData = cache(() =>
  dispatchRepeats(readField(), readRepeat(2), readRepeat(3)),
);

import { fieldDispatch } from "./field-dispatch";
import { fieldRenewal } from "./field-renewal";
import { fieldLeads } from "./field-leads";
import { fieldRollout } from "./field-rollout";

// A separate paired track. Never pool these correlated trials into the
// previous CRM calibration denominator. Consecutive entries form one pair.
export const field = [
  ...fieldDispatch,
  ...fieldRenewal,
  ...fieldLeads,
  ...fieldRollout,
];
if (
  field.length !== 48 ||
  field.some(
    (s, i) =>
      s.id !== "FLD-" + String(i + 1).padStart(2, "0") ||
      s.workflow !== field[i ^ 1].workflow ||
      s.budget !== 64,
  )
)
  throw Error("Unexpected field operations roster");

import { reviewed } from "./review";
import {
  collectedStarter as starter,
  scenarios as currentStarter,
} from "./scenarios";
import { buildCase } from "./case-judge";
import { identity } from "./cases/identity";
import { outreach } from "./cases/outreach";
import { calendar } from "./cases/calendar";
import { pipeline } from "./cases/pipeline";
import { delivery } from "./cases/delivery";
import { handoff } from "./cases/handoff";
import { inbox } from "./cases/inbox";

const groups = [
  identity,
  outreach,
  calendar,
  pipeline,
  delivery,
  handoff,
  inbox,
];
export const trialCatalog = [
  ...starter,
  ...groups.flatMap((group, i) =>
    group.map((spec) =>
      buildCase(starter[i]?.workflow ?? "Inbox triage", spec),
    ),
  ),
];
export const publishedCatalog = trialCatalog.map(reviewed);
export const scenarios = [
  ...currentStarter,
  ...publishedCatalog.slice(currentStarter.length),
];
if (
  scenarios.length !== 50 ||
  scenarios.some((s, i) => s.id !== "OPS-" + String(i + 1).padStart(2, "0"))
)
  throw Error("Expected the complete ordered 50-case CRM roster");

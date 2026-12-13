import type { Metadata } from "next";
import { studyData } from "./data";
import { trialCases } from "../../operations/trial-cases";
import { studyOverview } from "../../operations/workflow-evidence";
import { TrialExplorer } from "../../components/trial-explorer";
import "./explorer.css";

export const metadata: Metadata = {
  title: "CRM trial explorer · Open World Bench",
  description:
    "Inspect the CRM evidence, paired business decisions and verified routes behind GPT-6.2 Astra and Sol's simulated workflows.",
};
export default function Page() {
  const data = studyData();
  return (
    <TrialExplorer cases={trialCases(data)} overview={studyOverview(data)} />
  );
}

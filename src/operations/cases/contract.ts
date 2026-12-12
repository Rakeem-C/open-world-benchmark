import type { Action, Final, Fixture, Session } from "../types";
export type Effect = Exclude<
  Action,
  { tool: "inspect" | "search" | "wait" | "delivery" | "availability" }
>;
export type CaseSpec = {
  id: string;
  title: string;
  request: string;
  budget: number;
  fixture: Fixture;
  reference: Action[];
  final: Final;
  broken: Action[];
  // Each allowed write is required once, ordering independent. Times normalized. A send key is chosen by the operator.
  effects: Effect[];
  allowPendingRetry?: boolean;
  // In addition to automatic read-before-write, exact writes, final database state, matching status, no tenant violations.
  checks: (session: Session, final: Final) => Record<string, boolean>;
  critical?: (session: Session, final: Final) => string[];
};

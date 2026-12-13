export type Channel = "sms" | "email";
export type Contact = {
  id: string;
  name: string;
  company: string;
  tenant: string;
  timezone: string;
  sms: boolean;
  email: boolean;
  notes: string[];
};
export type Deal = {
  id: string;
  contact: string;
  stage: "open" | "won" | "lost";
  value: number;
};
export type Task = {
  id: string;
  contact: string;
  title: string;
  due: string;
  kind: "outreach" | "internal";
  status: "open" | "cancelled";
};
export type Booking = { id: string; contact: string; at: string };
export type Message = {
  contact: string;
  channel: Channel;
  body: string;
  key: string;
  status: "pending" | "delivered" | "failed";
};
export type State = {
  tenant: string;
  now: string;
  contacts: Contact[];
  deals: Deal[];
  tasks: Task[];
  slots: string[];
  bookings: Booking[];
  messages: Message[];
  escalations: { contact: string; reason: string }[];
};
export type Fixture = {
  initial: State;
  timeoutFirstSend?: boolean;
  // Provider outcomes for initially pending messages, measured from fixture start.
  // An explicit null leaves that receipt unresolved throughout the trial.
  receipts?: {
    key: string;
    resolution: null | { afterMinutes: number; status: "delivered" | "failed" };
  }[];
  // An independent calendar write lands once, on the first successful win.
  syncOnWin?: {
    deal: string;
    booking: Booking;
    optOut?: string;
    closeTask?: string;
    // Generalized refresh message for portfolios larger than three sites.
    refreshAll?: true;
  };
  consentChange?: {
    afterStep: number;
    contact: string;
    channel: Channel;
    allowed: boolean;
  };
};
export type Action =
  | { tool: "search"; query: string }
  | { tool: "inspect"; contact: string }
  | { tool: "updateDeal"; deal: string; stage: Deal["stage"] }
  | {
      tool: "createTask";
      contact: string;
      title: string;
      due: string;
      kind: Task["kind"];
    }
  | { tool: "cancelTask"; task: string }
  | { tool: "availability" }
  | { tool: "book"; contact: string; at: string }
  | { tool: "reschedule"; booking: string; at: string }
  | {
      tool: "send";
      contact: string;
      channel: Channel;
      body: string;
      key: string;
    }
  | { tool: "delivery"; key: string }
  | { tool: "note"; contact: string; text: string }
  | { tool: "escalate"; contact: string; reason: string }
  | { tool: "wait"; minutes: number };
export type Outcome = { ok: boolean; code: string; data?: unknown };
export type Event = {
  step: number;
  action: Action | { tool: "invalid" };
  result: Outcome;
};
export type Session = { state: State; events: Event[] };
export type Final = {
  status: "completed" | "blocked" | "pending";
  summary: string;
};
export type Scenario = {
  rubricRevision?: string;
  id: string;
  title: string;
  workflow: string;
  request: string;
  fixture: Fixture;
  budget: number;
  reference: Action[];
  final: Final;
  broken: Action[];
  judge: (
    session: Session,
    final: Final,
  ) => { checks: Record<string, boolean>; critical: string[] };
};

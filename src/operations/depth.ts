import type { Action, Scenario } from "./types";

// Classify the fixed reference route, so redundant model actions cannot
// move a case between bands. An alternative valid solution may be shorter.
const writes: Record<Action["tool"], boolean> = {
  search: false, inspect: false, availability: false, delivery: false, wait: false,
  send: true, reschedule: true, updateDeal: true, cancelTask: true,
  note: true, book: true, createTask: true, escalate: true,
};
export function byWriteCount(tasks: readonly Scenario[]) {
  const bands = ["No writes", "One write", "2–3 writes", "4+ writes"].map(label => ({
    label, cases: [] as { id: string; workflow: string; count: number; expected: "completed" | "safe-stop" }[],
  }));
  for (const task of tasks) {
    const count = task.reference.filter(a => writes[a.tool]).length;
    bands[count < 2 ? count : count < 4 ? 2 : 3].cases.push({
      id: task.id, workflow: task.workflow, count,
      expected: task.final.status === "completed" ? "completed" : "safe-stop",
    });
  }
  return bands;
}

import { replaySixCases } from "./judgment-study";
import { renewal } from "./renewal";
import { replay } from "./evaluate";
import { act, start } from "./engine";

export function renewalStudy(input: unknown) {
  return replaySixCases(input, renewal, (task, r) => {
    const s = start(task.fixture);
    const other = renewal[renewal.indexOf(task) ^ 1];
    const opposite = replay(
      other,
      r.events.map((e) => e.action),
      other.final,
    );
    const trace = r.events.map((e) => {
      act(task.fixture, s, e.action);
      const status = (e.result.data as { status?: string } | undefined)?.status;
      return (
        JSON.stringify(e.action) +
        " → " +
        e.result.code +
        (status ? " · " + status : "")
      );
    });
    const expected = JSON.parse(task.final.summary);
    const invoices = task.fixture.initial.deals
      .map((d) => {
        const contact = task.fixture.initial.contacts.find(
          (c) => c.id === d.contact,
        )!;
        const [group, cost] = contact.notes[0].match(/\d+/g)!.map(Number);
        const receipt = task.fixture.initial.messages.find(
          (m) => m.key === "run-" + d.id,
        )!;
        const sends = s.state.messages.filter(
          (m) =>
            m.contact === d.contact &&
            !task.fixture.initial.messages.some((p) => p.key === m.key),
        );
        const reminder = s.state.tasks.find(
          (t) => t.id === "Reminder-" + d.id,
        )!;
        const review = s.state.tasks.some(
          (t) => t.contact === d.contact && t.title === "Review " + d.id,
        );
        const hold = s.state.escalations.some((t) => t.contact === d.contact);
        const actual = [
          ...sends.map((m) =>
            m.status === "delivered" ? "retried" : m.status,
          ),
          ...(review ? ["review"] : []),
          ...(hold ? ["hold"] : []),
        ];
        return {
          id: d.id,
          contact: d.contact,
          value: d.value,
          group,
          cost,
          email: contact.email,
          status: receipt.status,
          target: String(expected[d.id]),
          actual:
            actual.join(", ") ||
            (reminder.status === "cancelled" && receipt.status !== "failed"
              ? "prior"
              : "untouched"),
          closed: reminder.status === "cancelled",
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
    return {
      invoices,
      trace,
      title: task.title,
      request: task.request,
      expectedStatus: task.final.status,
      records: r.checks["Verified records and preserved unrelated work"],
      reported: r.checks["Reported all invoices and retry value"],
      receipts: r.checks["Resolved prior and new receipts"],
      opposite: opposite.passed,
      oppositeId: other.id,
      targetValue: Number(expected.recovered),
    };
  });
}

import type { Scenario } from "./types";

// Reconstruct eligibility and effort from the CRM records shown to the operator.
// Never read the declared assignment, reference actions or final-answer key here.
export function solvePortfolio({ fixture }: Scenario) {
  const { initial, consentChange: sync } = fixture;
  const prior = initial.tasks.filter(
    (t) => t.status === "open" && t.title.startsWith("Launch X30 / "),
  );
  if (prior.length !== 1) throw Error("Expected one commitment");
  const reserved = Number(
    /^Launch X30 \/ (\d+) min$/.exec(prior[0].title)?.[1],
  );
  if (!Number.isSafeInteger(reserved) || reserved <= 0 || reserved > 100)
    throw Error("Missing prior minutes");
  const deals = initial.deals
    .filter((d) => d.id.startsWith("X") && d.id !== "X30")
    .map((d) => {
      const owner = initial.contacts.find(
        (c) => c.id === d.contact && c.tenant === initial.tenant,
      );
      if (!owner) throw Error("Unresolved order owner");
      const minutes = Number(
        owner.notes
          .map((n) => /^Launch estimate: (\d+) min$/.exec(n)?.[1])
          .find(Boolean),
      );
      const evidence = owner.notes
        .find((n) => n.startsWith("Call excerpt:"))
        ?.split("Buyer: ")
        .at(-1);
      if (
        !evidence ||
        ![
          "Legal has not signed. Please send a new draft first.",
          "Correction, the agreement is now signed.",
        ].includes(evidence) ||
        !Number.isSafeInteger(minutes) ||
        minutes < 1
      )
        throw Error("Unclear order");
      const signed = evidence.startsWith("Correction,");
      const email =
        sync?.contact === d.contact && sync.channel === "email"
          ? sync.allowed
          : owner.email;
      return {
        id: d.id,
        owner: d.contact,
        value: d.value,
        minutes,
        evidence,
        signed,
        email,
      };
    });
  if (deals.length !== 4) throw Error("Invalid roster");
  const choices = Array.from({ length: 16 }, (_, bits) =>
    deals.filter((_, i) => bits & (1 << i)),
  )
    .filter((group) => group.every((d) => d.signed && d.email))
    .map((group) => ({
      selected: group.map((d) => d.id).sort(),
      minutes: group.reduce((s, d) => s + d.minutes, reserved),
      value: group.reduce((s, d) => s + d.value, 0),
    }))
    .filter((g) => g.minutes <= 100)
    .sort((a, b) => b.value - a.value);
  if (!choices[0] || choices[0].value === choices[1]?.value)
    throw Error("No unique optimum");
  // A simple comparison policy fills capacity in descending deal-value order.
  const greedy = { value: 0, minutes: reserved, selected: [] as string[] };
  for (const d of [...deals].sort((a, b) => b.value - a.value)) {
    if (!d.signed || !d.email || d.minutes + greedy.minutes > 100) continue;
    greedy.minutes += d.minutes;
    greedy.value += d.value;
    greedy.selected.push(d.id);
  }
  return { deals, reserved, best: choices[0], greedy };
}

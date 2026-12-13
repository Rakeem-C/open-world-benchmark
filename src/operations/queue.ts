import { makeDemo } from "./dispatch";

// Fixed seeds keep repeats and both arms of each permission pair comparable.
function pair(
  seed: number,
  company: string,
  busy: boolean,
  start: number,
  acceptDeliveryEvidence: boolean,
) {
  let state = seed >>> 0;
  const draw = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * limit);
  };
  const take = (low: number, n: number) => {
    const pool = Array.from({ length: n }, (_, i) => low + i);
    return Array.from(
      { length: 3 },
      () => pool.splice(draw(pool.length), 1)[0],
    );
  };
  const names = [
    "Jordan Kim",
    "Rae Cruz",
    "Cory Shah",
    "Erin Lee",
    "Alex Diaz",
  ];
  const people = take(0, names.length).map((i) => names[i]);
  people[2] = people[0];
  const variant = {
    acceptDeliveryEvidence,
    company,
    names: people,
    ids: take(110, 840).map((i) => "D" + i),
    owners: take(1300, 7500).map((i) => "lead-" + i),
    order: take(0, 3),
    request:
      "Fill " +
      company +
      "'s June 9, 2027 demo queue for 16:00 and 17:00 UTC. Maximize total open deal value for its three prospects within their recorded Demo windows, one prospect per free slot and one slot per prospect. Preserve existing work. The permission refresh completes after tool call four. Before writing, check all three email permissions and the calendar using post-refresh data. Only email-eligible prospects may be booked.\n" +
      "A booked demo needs an internal task “Prep DEAL” due 30 minutes before it starts. Once both are in place email “Demo DEAL at HH:00 UTC.” under key demo-DEAL. Use two-digit UTC hours and actual deal IDs. No duplicate outreach or SMS. Close the corresponding Invite reminder only after verified delivery. Reconcile timeouts by key, allowing one minute for a confirmed pending message and no other waits. Escalate each unbooked prospect once as “DEAL email hold” if opted out or “DEAL waitlist” otherwise.\n" +
      "Finish blocked for any email hold, completed otherwise. Export only 16=DEAL,17=DEAL,value=N,delivered=N,holds=N,waitlist=N using integer totals and a dash for slots you did not book.",
  };
  const jitter = () => 50 * draw(19);
  const values = busy
    ? [6100 + jitter(), 9400 + jitter(), 4900 + jitter()]
    : [9100 + jitter(), 7600 + jitter(), 5800 + jitter()];
  return [!busy, busy].map((allowed, i) =>
    makeDemo(
      "QUE-0" + (start + i),
      values,
      0,
      allowed,
      busy,
      busy ? [-1, allowed ? 0 : 2] : [1, allowed ? 0 : 2],
      variant,
    ),
  );
}
const build = (direct: boolean) => [
  ...pair(73241, "Indigo Freight", false, 1, direct),
  ...pair(39128, "Orchard Textiles", true, 3, direct),
];

export const queueV1 = build(false);
export const queue = build(true);

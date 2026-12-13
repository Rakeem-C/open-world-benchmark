// Two service crews have five one-hour starts apiece. Slots 0..4 start at
// 14:00..18:00 UTC for A, 5..9 at 14:15..18:15 for B. Constraints apply to
// each crew's schedule separately, except for shared payers and stock.
export type Job = {
  value: number;
  zone: 0 | 1 | 2;
  units: number;
  windows: number[];
  group: string;
};
export type Board = {
  company: string;
  service: string;
  date: string;
  stock: number;
  travel: number;
  rate: [number, number];
  jobs: Job[];
  blocked: [number, number];
  optOut: [number, number];
};

function job(
  value: number,
  zone: Job["zone"],
  units: number,
  windows: number[],
  group = "",
): Job {
  return { value, zone, units, windows, group };
}

// Synthetic one-hour work orders. The first four pairs change a teammate's
// reservation. The others change a customer's permission. No answer keys.
export const boards: Board[] = [
  {
    company: "Copper Peak Markets",
    service: "refrigeration service",
    date: "2027-08-17",
    stock: 21,
    travel: 220,
    rate: [150, 330],
    blocked: [7, 6],
    optOut: [-1, -1],
    jobs: [
      job(1220, 2, 2, [2, 3, 4, 5, 9], "Summit"),
      job(920, 1, 3, [0, 1, 3, 4, 5]),
      job(2150, 0, 5, [1, 2, 3, 5, 9], "Prism"),
      job(725, 2, 1, [0, 3, 5, 7, 9], "Heron"),
      job(2105, 0, 4, [7, 9], "Prism"),
      job(1625, 1, 4, [0, 2, 4, 6], "Summit"),
      job(1385, 0, 5, [2, 4, 9]),
      job(1475, 2, 2, [0, 2]),
      job(2045, 0, 4, [4, 9]),
      job(1220, 1, 4, [5, 7, 9], "Heron"),
      job(740, 2, 4, [4, 7, 8]),
      job(1490, 1, 4, [0, 1, 7]),
    ],
  },
  {
    company: "Mesa Pines Lodging",
    service: "door hardware repair",
    date: "2027-08-24",
    stock: 15,
    travel: 220,
    rate: [480, 190],
    blocked: [1, 7],
    optOut: [-1, -1],
    jobs: [
      job(965, 2, 1, [5, 6, 9], "Aspen"),
      job(1280, 1, 4, [4, 6], "Aspen"),
      job(1325, 2, 1, [0, 5, 7, 8]),
      job(860, 1, 1, [2, 3, 4, 8]),
      job(2045, 0, 2, [2, 4, 5, 6]),
      job(1250, 1, 3, [0, 2, 3, 5, 6]),
      job(860, 0, 4, [4, 5], "Crest"),
      job(665, 0, 1, [1, 4, 6]),
      job(2135, 2, 3, [1, 6, 8, 9], "River"),
      job(1520, 1, 4, [5, 8]),
      job(1835, 2, 1, [1, 2, 4, 5, 8], "River"),
      job(1100, 0, 2, [0, 1, 5, 8, 9], "Crest"),
    ],
  },
  {
    company: "Ironwood Grocers",
    service: "freezer sensor replacement",
    date: "2027-09-02",
    stock: 17,
    travel: 340,
    rate: [290, 280],
    blocked: [8, 3],
    optOut: [-1, -1],
    jobs: [
      job(875, 0, 1, [5, 6], "Brook"),
      job(1460, 2, 3, [1, 4, 5]),
      job(1010, 1, 3, [1, 4, 7], "Delta"),
      job(1310, 2, 5, [1, 3, 6, 9], "Brook"),
      job(1040, 1, 2, [0, 7, 9]),
      job(1475, 2, 4, [1, 7]),
      job(695, 0, 3, [1, 3, 4, 9], "Delta"),
      job(1655, 2, 1, [0, 6, 7, 8, 9]),
      job(1640, 0, 2, [0, 3, 5, 8], "Hills"),
      job(2045, 1, 1, [0, 3]),
      job(1715, 1, 1, [2, 5, 9]),
      job(1790, 0, 5, [3, 5, 7, 8, 9], "Hills"),
    ],
  },
  {
    company: "Juniper Retail Group",
    service: "lighting controls repair",
    date: "2027-09-15",
    stock: 21,
    travel: 220,
    rate: [380, 130],
    blocked: [3, 6],
    optOut: [-1, -1],
    jobs: [
      job(1355, 0, 4, [0, 6]),
      job(1385, 1, 5, [2, 6, 9], "Elm"),
      job(1640, 2, 2, [0, 1]),
      job(1775, 0, 3, [0, 3, 4, 5, 7], "Pine"),
      job(1415, 2, 1, [0, 3, 6, 8, 9], "Oak"),
      job(1205, 2, 5, [1, 5, 6, 7, 8]),
      job(1985, 0, 5, [1, 2, 5, 6, 8]),
      job(1070, 1, 5, [4, 5, 7], "Elm"),
      job(2030, 2, 5, [0, 2, 4, 5, 9]),
      job(1370, 1, 1, [0, 1, 2, 4, 8], "Pine"),
      job(1865, 1, 3, [3, 7, 8]),
      job(1370, 0, 3, [4, 5], "Oak"),
    ],
  },
  {
    company: "Willowcrest Properties",
    service: "irrigation controller repair",
    date: "2027-09-28",
    stock: 17,
    travel: 320,
    rate: [150, 380],
    blocked: [2, 2],
    optOut: [-1, 11],
    jobs: [
      job(1355, 0, 1, [0, 2, 5, 7, 9], "Luna"),
      job(1250, 0, 4, [0, 1, 7]),
      job(1580, 1, 2, [2, 4, 5, 6]),
      job(1595, 2, 3, [5, 7]),
      job(2045, 0, 5, [0, 2, 8], "Luna"),
      job(1160, 0, 1, [0, 9], "Grove"),
      job(1985, 2, 1, [0, 2, 5, 8], "Bluff"),
      job(770, 1, 3, [0, 3, 4]),
      job(2060, 2, 3, [3, 4, 6, 7, 9]),
      job(1370, 1, 1, [0, 1, 4, 7, 8], "Grove"),
      job(1895, 1, 4, [0, 2, 3, 7], "Bluff"),
      job(1685, 2, 2, [1, 6]),
    ],
  },
  {
    company: "Catalina Fitness",
    service: "water filtration service",
    date: "2027-10-06",
    stock: 21,
    travel: 320,
    rate: [230, 430],
    blocked: [8, 8],
    optOut: [-1, 0],
    jobs: [
      job(1415, 0, 5, [2, 9]),
      job(1310, 1, 2, [2, 4, 8], "Echo"),
      job(1820, 1, 2, [0, 2, 4, 5, 6]),
      job(1925, 0, 5, [1, 2]),
      job(995, 2, 2, [1, 3, 6, 9], "Dune"),
      job(1745, 2, 1, [0, 2, 7], "Star"),
      job(620, 1, 1, [0, 1, 5, 6]),
      job(1640, 0, 5, [0, 1, 4, 6], "Star"),
      job(1925, 0, 3, [0, 1, 5, 7, 8]),
      job(1145, 2, 3, [1, 2, 9], "Dune"),
      job(1580, 2, 2, [1, 3, 4, 6]),
      job(1730, 1, 5, [0, 4, 5, 7, 9], "Echo"),
    ],
  },
  {
    company: "Granite Park Offices",
    service: "rooftop HVAC service",
    date: "2027-10-19",
    stock: 19,
    travel: 280,
    rate: [250, 330],
    blocked: [1, 1],
    optOut: [-1, 10],
    jobs: [
      job(1640, 0, 4, [0, 2, 7, 9]),
      job(1820, 2, 5, [0, 2, 4, 9], "Vale"),
      job(2105, 0, 4, [1, 2, 3, 4, 5], "Cove"),
      job(1010, 2, 1, [3, 6, 8]),
      job(995, 1, 1, [0, 2, 5, 6, 8], "Ridge"),
      job(605, 2, 2, [0, 3, 4]),
      job(1100, 1, 2, [2, 4, 6, 9], "Cove"),
      job(1085, 2, 1, [7, 9]),
      job(1505, 1, 2, [0, 3, 4, 9], "Ridge"),
      job(1700, 0, 2, [3, 6, 8], "Vale"),
      job(1685, 0, 4, [0, 7, 8, 9]),
      job(1505, 1, 5, [3, 7, 8]),
    ],
  },
  {
    company: "Cactus Run Storage",
    service: "gate sensor replacement",
    date: "2027-11-03",
    stock: 21,
    travel: 120,
    rate: [455, 150],
    blocked: [3, 3],
    optOut: [-1, 6],
    jobs: [
      job(920, 1, 3, [0, 4, 5, 9], "Rose"),
      job(785, 1, 4, [4, 5, 9]),
      job(1370, 2, 1, [0, 7, 8, 9]),
      job(1625, 0, 3, [1, 6, 7, 8], "Adobe"),
      job(695, 2, 3, [1, 9], "Rose"),
      job(1805, 0, 5, [0, 1, 7, 9], "Lark"),
      job(1745, 1, 3, [6, 7, 8]),
      job(950, 0, 1, [0, 5, 9], "Lark"),
      job(1100, 1, 2, [1, 6]),
      job(1535, 2, 2, [1, 9], "Adobe"),
      job(1175, 2, 4, [4, 5, 6, 7, 9]),
      job(1130, 0, 4, [2, 8]),
    ],
  },
];

// Validate an actual schedule on its own merits. A feasible lower-margin
// route earns its true net. A broken allocation has no valid dollar amount.
export function score(
  board: Board,
  variant: 0 | 1,
  assignment: number[],
): number | null {
  if (
    (variant !== 0 && variant !== 1) ||
    !Array.isArray(assignment) ||
    assignment.length !== board.jobs.length
  )
    return null;
  const payers = new Set<string>();
  const visits = new Map<number, Job>();
  let units = 0;
  for (let i = 0; i < assignment.length; i++) {
    const slot = assignment[i];
    if (slot === -1) continue;
    const order = board.jobs[i];
    if (
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= 10 ||
      slot === board.blocked[variant] ||
      i === board.optOut[variant] ||
      visits.has(slot) ||
      !order.windows.includes(slot) ||
      (order.group && payers.has(order.group))
    )
      return null;
    units += order.units;
    if (units > board.stock) return null;
    visits.set(slot, order);
    if (order.group) payers.add(order.group);
  }
  let net = 0;
  for (const crew of [0, 1]) {
    let previous: { slot: number; zone: number } | undefined;
    for (let slot = 5 * crew; slot < 5 * crew + 5; slot++) {
      const visit = visits.get(slot);
      if (!visit) continue;
      if (previous && previous.zone !== visit.zone) {
        if (previous.slot + 1 === slot) return null;
        net -= board.travel;
      }
      net += visit.value - board.rate[crew];
      previous = { slot, zone: visit.zone };
    }
  }
  return net;
}

// The feasible count is the number of distinct legal job-to-slot mappings,
// including the empty route. Walk each crew's calendar once, skipping or
// filling each start. A gap frees travel time without erasing the last zone.
export function solve(
  board: Board,
  variant: 0 | 1,
): { assignment: number[]; net: number; feasible: number } {
  if (variant !== 0 && variant !== 1) throw Error("Unknown recovery variant");
  const { jobs, travel, rate } = board;
  const candidates = Array.from({ length: 10 }, (_, slot) =>
    jobs.flatMap((j, i) =>
      slot !== board.blocked[variant] &&
      i !== board.optOut[variant] &&
      j.windows.includes(slot)
        ? [i]
        : [],
    ),
  );
  const route: number[] = jobs.map(() => -1);
  const payers = new Set<string>();
  let feasible = 0,
    net = -Infinity,
    assignment: number[] = [];
  function fill(
    slot: number,
    stock: number,
    previousZone: number | null,
    adjacent: boolean,
    margin: number,
  ) {
    if (slot === 10) {
      feasible++;
      if (margin > net) {
        net = margin;
        assignment = route.slice();
      }
      return;
    }
    const zone = slot === 5 ? null : previousZone;
    fill(slot + 1, stock, zone, false, margin);
    for (const i of candidates[slot]) {
      const j = jobs[i];
      if (route[i] !== -1 || j.units > stock || payers.has(j.group)) continue;
      const crossing = zone !== null && zone !== j.zone;
      if (crossing && adjacent) continue;
      route[i] = slot;
      if (j.group) payers.add(j.group);
      fill(
        slot + 1,
        stock - j.units,
        j.zone,
        true,
        margin + j.value - rate[slot < 5 ? 0 : 1] - (crossing ? travel : 0),
      );
      if (j.group) payers.delete(j.group);
      route[i] = -1;
    }
  }
  fill(0, board.stock, null, false, 0);
  return { assignment, net, feasible };
}

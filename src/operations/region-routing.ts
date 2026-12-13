import type { Board, Job } from "./desk-routing";

export type Region = Omit<Board, "rate"> & {
  rate: [number, number, number];
  // Committed customer visits [site index, slot index]. They consume capacity,
  // earn value and establish the crew's zone exactly like any new visit.
  fixed: [number, number][];
};

// The 15 slot indices are in crew order. A works 0..4, B 5..9 and C 10..14.
// They start at 14:00, 14:15 and 14:30 UTC, respectively, then hourly.
// An assignment has one entry per site, using -1 for an unserved site.
export function regionScore(
  board: Region,
  variant: 0 | 1,
  assignment: number[],
): number | null {
  if (
    (variant !== 0 && variant !== 1) ||
    !Array.isArray(assignment) ||
    assignment.length !== board.jobs.length ||
    board.fixed.some(([site, slot]) => assignment[site] !== slot)
  )
    return null;
  const calendar = new Map<number, Job>(),
    payers = new Set<string>();
  let parts = 0;
  for (let i = 0; i < board.jobs.length; i++) {
    const slot = assignment[i];
    if (slot === -1) continue;
    const j = board.jobs[i];
    if (
      i === board.optOut[variant] ||
      slot === board.blocked[variant] ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= 15 ||
      !j.windows.includes(slot) ||
      calendar.has(slot) ||
      payers.has(j.group)
    )
      return null;
    parts += j.units;
    if (parts > board.stock) return null;
    if (j.group) payers.add(j.group);
    calendar.set(slot, j);
  }

  let net = 0;
  for (const crew of [0, 1, 2]) {
    let previous: { slot: number; zone: Job["zone"] } | undefined;
    for (let slot = 5 * crew; slot < 5 * crew + 5; slot++) {
      const site = calendar.get(slot);
      // A gap, including the teammate reservation, permits travel. It does
      // not reset the last zone or confer a free transfer.
      if (!site) continue;
      if (previous && previous.zone !== site.zone) {
        if (slot === previous.slot + 1) return null;
        net -= board.travel;
      }
      net += site.value - board.rate[crew];
      previous = { slot, zone: site.zone };
    }
  }
  return net;
}

function job(
  value: number,
  zone: Job["zone"],
  units: number,
  windows: number[],
  group = "",
): Job {
  return { value, zone, units, windows, group };
}

// A single commitment update distinguishes the two versions of each book.
// The first three pairs move one reservation. The last three revoke one
// customer's permission. All prices and costs are whole dollars.

export const regions: Region[] = [
  {
    company: "Canyon Road Markets",
    service: "walk-in cooler repair",
    date: "2028-01-11",
    stock: 35,
    travel: 340,
    rate: [370, 275, 195],
    blocked: [7, 5],
    optOut: [-1, -1],
    fixed: [
      [4, 8],
      [6, 4],
    ],
    jobs: [
      job(1165, 1, 5, [0, 2, 3, 7, 12]),
      job(1320, 0, 2, [6, 8, 13]),
      job(1045, 1, 4, [1, 5, 10, 12, 14], "Echo"),
      job(610, 2, 1, [0, 2, 3, 9, 10, 14], "Quill"),
      job(1130, 0, 2, [6, 8, 14], "Heron"),
      job(1370, 2, 1, [3, 4, 9, 10]),
      job(1000, 1, 4, [3, 4, 5]),
      job(895, 2, 4, [0, 2, 10, 11, 12, 14], "Echo"),
      job(1770, 2, 2, [2, 9, 10, 14], "Quill"),
      job(1995, 1, 2, [0, 6, 8, 11], "Crest"),
      job(1575, 0, 5, [0, 10, 14]),
      job(1160, 0, 5, [2, 7, 9, 11, 12, 14]),
      job(1425, 0, 2, [0, 3, 9], "Bay"),
      job(1425, 2, 4, [3, 7, 9, 12, 14], "Bay"),
      job(1985, 0, 2, [7, 9, 13]),
      job(1700, 1, 1, [4, 5, 6, 10, 11, 12], "Crest"),
      job(1560, 1, 1, [2, 7, 9], "Heron"),
      job(1055, 2, 4, [0, 9, 13, 14]),
      job(1125, 0, 1, [1, 3, 4, 13]),
      job(1460, 1, 4, [0, 3, 6, 9]),
    ],
  },
  {
    company: "Sagefield Apartments",
    service: "smart lock replacement",
    date: "2028-02-08",
    stock: 28,
    travel: 200,
    rate: [195, 260, 395],
    blocked: [13, 6],
    optOut: [-1, -1],
    fixed: [
      [10, 7],
      [14, 14],
    ],
    jobs: [
      job(1315, 0, 1, [2, 3, 4, 7, 12, 13], "Shore"),
      job(1925, 1, 5, [0, 2, 4]),
      job(1740, 0, 2, [2, 4, 5, 7, 8, 11]),
      job(1875, 2, 3, [0, 10, 12, 13, 14]),
      job(1960, 0, 2, [1, 2, 7], "Aspen"),
      job(1260, 1, 5, [0, 1, 8, 9, 10], "Lake"),
      job(705, 0, 1, [3, 11, 12, 14], "Shore"),
      job(1100, 2, 4, [3, 4, 9, 11], "Bridge"),
      job(815, 1, 2, [1, 5, 6, 12], "Bridge"),
      job(1075, 2, 2, [0, 5, 6, 9, 10, 11]),
      job(1440, 1, 1, [2, 5, 7, 10, 14], "Delta"),
      job(1555, 0, 3, [0, 5, 6, 7, 10]),
      job(1670, 1, 4, [3, 4, 10], "Lake"),
      job(1670, 0, 1, [2, 4, 5, 6, 11, 12], "Aspen"),
      job(1320, 0, 4, [0, 4, 13, 14]),
      job(1780, 1, 4, [5, 6, 8, 11, 12, 13]),
      job(1205, 2, 1, [4, 5, 6, 8, 10, 13]),
      job(1955, 2, 2, [5, 6, 10, 11], "Delta"),
      job(2000, 1, 5, [0, 1, 5, 7, 10, 14]),
      job(1420, 2, 1, [0, 1, 2, 6, 7, 8]),
    ],
  },
  {
    company: "Mirage Business Parks",
    service: "irrigation valve service",
    date: "2028-03-07",
    stock: 34,
    travel: 290,
    rate: [295, 400, 115],
    blocked: [6, 2],
    optOut: [-1, -1],
    fixed: [
      [6, 10],
      [7, 0],
    ],
    jobs: [
      job(1770, 0, 3, [0, 1, 2, 11, 14], "Spruce"),
      job(1725, 2, 4, [2, 9, 11]),
      job(1930, 1, 3, [6, 10, 14]),
      job(1040, 2, 1, [1, 4, 5, 8, 10, 13], "Slate"),
      job(1740, 0, 4, [0, 1, 2, 5, 12, 13], "Slate"),
      job(1785, 0, 4, [1, 2, 6, 9, 12, 14], "Lone"),
      job(1725, 0, 3, [4, 9, 10, 13], "Alto"),
      job(1525, 0, 4, [0, 1, 5, 7, 8]),
      job(1105, 2, 2, [1, 2, 4, 8, 11], "Spruce"),
      job(1145, 2, 3, [6, 7, 9, 13, 14]),
      job(1075, 1, 1, [1, 2, 6, 10, 12], "Coast"),
      job(1395, 1, 1, [0, 2, 3, 6, 8, 12]),
      job(1555, 2, 4, [0, 6, 7, 12, 13]),
      job(1005, 1, 3, [0, 2, 4, 5, 8, 13]),
      job(725, 0, 2, [5, 10, 11]),
      job(1830, 2, 3, [1, 2, 3, 10, 12, 13]),
      job(1290, 1, 3, [1, 3, 9, 10, 11, 13], "Alto"),
      job(1660, 1, 4, [1, 4, 14]),
      job(1660, 1, 1, [0, 3, 9, 11, 14], "Coast"),
      job(1505, 0, 1, [3, 6, 8, 9, 10], "Lone"),
    ],
  },
  {
    company: "Westwind Hotels",
    service: "heat pump maintenance",
    date: "2028-04-04",
    stock: 32,
    travel: 220,
    rate: [210, 400, 120],
    blocked: [8, 8],
    optOut: [-1, 4],
    fixed: [
      [2, 14],
      [14, 3],
    ],
    jobs: [
      job(1880, 1, 5, [1, 6, 7, 8, 11, 14]),
      job(1540, 0, 1, [9, 11, 13], "Reef"),
      job(1195, 0, 2, [2, 3, 8, 9, 14], "June"),
      job(1340, 1, 5, [1, 2, 5, 8, 10]),
      job(1180, 0, 2, [0, 2, 7, 9]),
      job(1225, 0, 4, [1, 5, 6, 9, 12]),
      job(2105, 2, 5, [2, 4, 6, 9, 11], "Garden"),
      job(1345, 2, 3, [6, 11, 12]),
      job(1740, 1, 1, [5, 6, 9, 13, 14]),
      job(1365, 2, 2, [4, 6, 7, 12, 13], "Garden"),
      job(1455, 2, 3, [2, 5, 6, 9, 10, 14]),
      job(1220, 0, 3, [0, 1, 3, 9, 10, 12], "Tide"),
      job(1245, 2, 5, [0, 3, 4, 7, 10, 11], "June"),
      job(1305, 1, 2, [8, 10, 11], "River"),
      job(1845, 2, 5, [1, 2, 3, 4, 9]),
      job(1415, 0, 5, [2, 7, 11, 12], "Tide"),
      job(755, 1, 1, [7, 9, 12]),
      job(910, 1, 2, [0, 2, 4, 9], "River"),
      job(1835, 1, 1, [1, 4, 6, 11, 12], "Reef"),
      job(1165, 0, 1, [0, 2, 3, 5, 11]),
    ],
  },
  {
    company: "Highland Service Centers",
    service: "charging station repair",
    date: "2028-05-09",
    stock: 26,
    travel: 140,
    rate: [195, 425, 280],
    blocked: [13, 13],
    optOut: [-1, 0],
    fixed: [
      [18, 9],
      [17, 12],
    ],
    jobs: [
      job(1590, 0, 1, [9, 10, 11]),
      job(1490, 1, 1, [0, 1, 2, 4, 9, 11]),
      job(1645, 2, 4, [1, 4, 9], "Cedar"),
      job(875, 1, 3, [7, 10, 11, 13]),
      job(2090, 0, 5, [2, 11, 12, 14], "Fern"),
      job(1360, 2, 3, [2, 3, 8, 9, 12]),
      job(1765, 1, 1, [4, 7, 10, 13], "Alder"),
      job(1725, 0, 5, [1, 2, 3, 10, 11], "Springs"),
      job(800, 2, 2, [0, 7, 8], "Pine"),
      job(1750, 0, 4, [0, 3, 6, 10], "Pine"),
      job(1090, 1, 1, [5, 7, 14]),
      job(1130, 2, 1, [0, 1, 4, 5, 7, 13]),
      job(825, 0, 4, [2, 4, 7, 8, 11], "Fern"),
      job(1620, 1, 2, [3, 9, 12, 14], "Springs"),
      job(1990, 0, 4, [1, 2, 4, 5, 10], "Alder"),
      job(710, 1, 1, [1, 3, 4, 5, 6, 9]),
      job(1235, 0, 3, [3, 4, 13]),
      job(1060, 1, 1, [6, 9, 11, 12]),
      job(1215, 2, 5, [6, 9, 10], "Cedar"),
      job(1750, 2, 1, [7, 8, 12]),
    ],
  },
  {
    company: "Palo Verde Retail",
    service: "storefront glass service",
    date: "2028-06-06",
    stock: 30,
    travel: 200,
    rate: [405, 290, 195],
    blocked: [8, 8],
    optOut: [-1, 7],
    fixed: [
      [18, 14],
      [19, 7],
    ],
    jobs: [
      job(1415, 0, 3, [0, 4, 5, 7, 9, 11]),
      job(2055, 1, 3, [0, 1, 5, 7, 9, 12], "Grove"),
      job(1695, 0, 5, [4, 7, 14], "Dune"),
      job(1695, 1, 3, [3, 4, 5, 9, 11, 13], "Cove"),
      job(925, 0, 3, [1, 9, 13]),
      job(1670, 2, 2, [2, 8, 9, 11], "Hill"),
      job(1480, 1, 4, [0, 2, 4, 9, 11, 13]),
      job(1365, 0, 5, [2, 5, 6, 10, 12]),
      job(1920, 2, 3, [1, 5, 7]),
      job(1750, 0, 3, [4, 8, 12], "Hill"),
      job(2050, 1, 2, [4, 7, 9, 11, 12, 13]),
      job(770, 2, 2, [0, 1, 4, 5]),
      job(1070, 2, 5, [0, 1, 5, 6, 8]),
      job(955, 1, 5, [1, 3, 12], "Dune"),
      job(990, 0, 2, [0, 8, 12, 13], "Brook"),
      job(1875, 2, 2, [4, 5, 8, 10, 11]),
      job(1965, 1, 3, [2, 4, 9, 10, 14], "Cove"),
      job(880, 1, 2, [4, 6, 9, 11, 12, 14], "Grove"),
      job(1870, 0, 1, [0, 7, 10, 14], "Brook"),
      job(1635, 2, 1, [0, 3, 6, 7, 9, 11]),
    ],
  },
];

// Frozen independent targets. Count every distinct legal site-to-slot mapping,
// including the plan with only the two standing commitments. The tests use
// a separate exact search to verify each count, dollar amount and optimum.
// Order is board 0 version 0, board 0 version 1, board 1 version 0, etc.
function target(assignment: number[], net: number, feasible: number) {
  return { assignment, net, feasible };
}

export const regionTargets: {
  assignment: number[];
  net: number;
  feasible: number;
}[] = [
  // Canyon Road Markets
  target(
    [-1, -1, 5, -1, 8, 10, 4, -1, 14, 6, 0, -1, -1, 12, 9, -1, -1, 13, 1, 3],
    12895,
    768062,
  ),
  target(
    [-1, 6, 1, -1, 8, -1, 4, -1, 10, 0, 14, 12, 9, -1, 7, -1, -1, -1, 13, 3],
    13290,
    815591,
  ),
  // Sagefield Apartments
  target(
    [3, -1, 4, 12, 2, -1, -1, -1, 6, 11, 7, -1, -1, -1, 14, 8, 10, -1, 5, 0],
    14145,
    1770380,
  ),
  target(
    [13, 4, 11, 0, -1, -1, -1, -1, -1, 9, 7, 10, 3, 12, 14, -1, 5, -1, -1, 1],
    14075,
    1573115,
  ),
  // Mirage Business Parks
  target(
    [14, 9, -1, -1, 13, 12, 10, 0, -1, -1, -1, 2, 7, -1, 11, -1, -1, 4, 3, -1],
    14420,
    713912,
  ),
  target(
    [11, -1, 6, 4, -1, 1, 10, 0, -1, 14, -1, 8, 13, 5, -1, 3, -1, -1, 9, -1],
    14545,
    689373,
  ),
  // Westwind Hotels
  target(
    [6, 13, 14, -1, 0, 12, -1, -1, 5, 4, 2, 10, -1, -1, 3, -1, 7, 9, -1, 11],
    14215,
    1254314,
  ),
  target(
    [11, -1, 14, -1, -1, 1, 4, 6, 9, -1, 5, -1, -1, 10, 3, -1, -1, -1, 12, 0],
    13915,
    747586,
  ),
  // Highland Service Centers
  target(
    [10, 2, -1, -1, 14, 8, 4, -1, -1, 0, -1, 5, -1, 3, -1, -1, -1, 12, 9, 7],
    13080,
    887258,
  ),
  target(
    [-1, 11, -1, -1, 2, -1, 10, -1, -1, 3, 5, 0, -1, 14, -1, 6, 4, 12, 9, 8],
    13025,
    759839,
  ),
  // Palo Verde Retail
  target(
    [11, 1, -1, -1, -1, -1, 0, 10, 5, 12, 9, -1, -1, -1, -1, 4, 2, -1, 14, 7],
    15710,
    2063917,
  ),
  target(
    [9, 12, 4, -1, -1, 2, -1, -1, 1, -1, 11, -1, 6, -1, -1, 5, 10, -1, 14, 7],
    15465,
    1201397,
  ),
];

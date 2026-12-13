import { receipts } from "./receipts";
import { renewal } from "./renewal";
import { resync } from "./resync";
import { cascade } from "./cascade";
import { judgment } from "./judgment";
import { portfolio } from "./portfolio";
import { meeting } from "./meeting";
import { queue } from "./queue";
import { scenarios as full } from "./catalog";
import { recovery } from "./recovery";
import { dispatch } from "./dispatch";

export const originalCrm = [
  ...full,
  ...recovery,
  ...dispatch,
  ...queue,
  ...meeting,
  ...portfolio,
  ...judgment,
  ...cascade,
  ...renewal,
  ...resync,
];

export const cases = [...originalCrm, ...receipts];

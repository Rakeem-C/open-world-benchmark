import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
const schema = z
  .object({
    pairId: z.literal("demo-hero-1"),
    leftId: z.enum(["demo-output-1", "demo-output-2"]),
    rightId: z.enum(["demo-output-1", "demo-output-2"]),
    choice: z.enum([
      "A much better",
      "A slightly better",
      "Tie",
      "B slightly better",
      "B much better",
    ]),
    dataKind: z.literal("demo"),
  })
  .strict()
  .refine((x) => x.leftId !== x.rightId);
export async function POST(request: NextRequest) {
  // Next can normalize the loopback URL to localhost even when the browser
  // reached 127.0.0.1. Compare against the original HTTP authority.
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host || !origin || origin !== request.nextUrl.protocol + "//" + host)
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  let parsed;
  try {
    parsed = schema.safeParse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid preference" }, { status: 400 });
  return NextResponse.json({ id: crypto.randomUUID(), dataKind: "demo" });
}

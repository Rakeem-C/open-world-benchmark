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
  if (request.headers.get("origin") !== request.nextUrl.origin)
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

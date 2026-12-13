import { field } from "../../../../operations/field";
import { desk, region } from "../../../../operations/desk";
import { caseReplay } from "../../../../operations/workflow-evidence";
import { repeatCases } from "../../../../operations/dispatch-repeats";
import { readField, readDesk, readRegion, readRepeat } from "../../data";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return [
    ...[...field, ...desk, ...region].map(({ id }) => ({ id })),
    ...repeatCases.flatMap((t) => [2, 3].map((k) => ({ id: t.id + "-r" + k }))),
  ];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const match = /^(FLD-\d\d)-r([23])$/.exec(id);
  if (match && repeatCases.some((t) => t.id === match[1])) {
    const round = match[2] === "2" ? 2 : 3;
    return Response.json(caseReplay(match[1], readRepeat(round), round));
  }
  const result = caseReplay(
    id,
    id.startsWith("FLD-")
      ? readField()
      : id.startsWith("REG-")
        ? readRegion()
        : readDesk(),
  );
  return result
    ? Response.json(result)
    : Response.json({ error: "Unknown case" }, { status: 404 });
}

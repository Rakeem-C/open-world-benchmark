import { scenarios } from "../../../operations/catalog";
import { publicExamples } from "../../../operations/evaluate";
import { withPartial } from "../../../components/operations-public";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return scenarios.map(({ id }) => ({ id }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const scenario = scenarios.find((s) => s.id === id);
  if (!scenario)
    return Response.json({ error: "Unknown public case" }, { status: 404 });
  return Response.json(withPartial(scenario, publicExamples([scenario])[0]));
}

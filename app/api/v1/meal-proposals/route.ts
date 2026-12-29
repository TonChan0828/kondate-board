import { proposeMealPlan } from "@/core/proposals";
import { authenticateApiKey } from "@/lib/auth/api-actor";
import { errorResponse } from "@/lib/http/errors";
import { readJson } from "@/lib/http/read-json";

export async function POST(request: Request): Promise<Response> {
  try {
    const actor = await authenticateApiKey(request);
    const { proposal, created } = await proposeMealPlan(actor, await readJson(request));
    return Response.json({ proposal }, { status: created ? 201 : 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

import { proposeMealPlan } from "@/core/proposals";
import { apiRoute } from "@/lib/http/api-route";
import { readJson } from "@/lib/http/read-json";

export const POST = apiRoute("POST /api/v1/meal-proposals", async (actor, request) => {
  const { proposal, created } = await proposeMealPlan(actor, await readJson(request));
  return Response.json({ proposal }, { status: created ? 201 : 200 });
});

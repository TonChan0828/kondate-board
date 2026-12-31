import { getMealPlan } from "@/core/meal-plan";
import { apiRoute, queryOf } from "@/lib/http/api-route";

export const GET = apiRoute("GET /api/v1/meal-plan", async (actor, request) =>
  Response.json(await getMealPlan(actor, queryOf(request))),
);

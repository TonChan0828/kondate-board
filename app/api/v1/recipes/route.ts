import { searchRecipes } from "@/core/recipes";
import { apiRoute, queryOf } from "@/lib/http/api-route";

export const GET = apiRoute("GET /api/v1/recipes", async (actor, request) =>
  Response.json(await searchRecipes(actor, queryOf(request))),
);

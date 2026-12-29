import { searchRecipes } from "@/core/recipes";
import { authenticateApiKey } from "@/lib/auth/api-actor";
import { errorResponse } from "@/lib/http/errors";

export async function GET(request: Request): Promise<Response> {
  try {
    const actor = await authenticateApiKey(request);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return Response.json(await searchRecipes(actor, query));
  } catch (error) {
    return errorResponse(error);
  }
}

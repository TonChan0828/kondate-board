import type { AuthInfo, CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { ExternalActor } from "@/core/actor";
import { AppError } from "@/core/errors";
import { getMealPlan, mealPlan, mealPlanQuery } from "@/core/meal-plan";
import { proposalInput, proposalResult, proposeMealPlan } from "@/core/proposals";
import { recipeList, recipeQuery, searchRecipes } from "@/core/recipes";
import { resolveAiActor } from "@/lib/auth/ai-actor";
import { toPublicError } from "@/lib/http/errors";
import { toolOutput } from "@/lib/http/output-schema";

type ToolContext = { http?: { authInfo?: AuthInfo } };

export function registerTools(server: McpServer): void {
  server.registerTool(
    "get_meal_plan",
    {
      title: "献立を見る",
      description:
        "登録済みの献立を、指定した期間の分だけ返す。献立を提案する前に使い、直前の料理との重複を避ける。",
      inputSchema: mealPlanQuery,
      outputSchema: toolOutput(mealPlan),
      annotations: { readOnlyHint: true },
    },
    (input, context) => respond("get_meal_plan", context, (actor) => getMealPlan(actor, input)),
  );

  server.registerTool(
    "search_recipes",
    {
      title: "レシピを探す",
      description:
        "登録済みのレシピを、料理名・材料・種類・時間・タグで探す。献立を提案するときは、ここで見つけたレシピを優先して使う。",
      inputSchema: recipeQuery,
      outputSchema: toolOutput(recipeList),
      annotations: { readOnlyHint: true },
    },
    (input, context) => respond("search_recipes", context, (actor) => searchRecipes(actor, input)),
  );

  server.registerTool(
    "propose_meal_plan",
    {
      title: "献立を提案する",
      description:
        "1〜7日分の献立を提案として保存する。献立への登録はしない。登録は、本人が献立ボードの画面で確認して行う。",
      inputSchema: proposalInput,
      outputSchema: toolOutput(proposalResult),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (input, context) =>
      respond("propose_meal_plan", context, async (actor) => {
        const { proposal } = await proposeMealPlan(actor, input);
        return { proposal };
      }),
  );
}

async function respond(
  tool: string,
  context: ToolContext,
  run: (actor: ExternalActor) => Promise<Record<string, unknown>>,
): Promise<CallToolResult> {
  try {
    const result = await run(await actorOf(context));
    return { structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    const { status, ...body } = toPublicError(error, `mcp: ${tool}`);
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify({ error: body }) }],
    };
  }
}

function actorOf({ http }: ToolContext): Promise<ExternalActor> {
  const userId = http?.authInfo?.extra?.userId;
  const clientId = http?.authInfo?.clientId;
  if (typeof userId !== "string" || !clientId) {
    throw new AppError("unauthenticated", "ログインが必要です。");
  }
  return resolveAiActor(userId, clientId);
}

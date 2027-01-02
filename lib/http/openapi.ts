import { z } from "zod";
import { mealPlan, mealPlanQuery } from "@/core/meal-plan";
import { proposalInput, proposalResult } from "@/core/proposals";
import { recipeList, recipeQuery } from "@/core/recipes";
import { outputJsonSchema } from "./output-schema";

const errorBody = z.object({
  error: z.object({
    code: z.enum(["unauthenticated", "forbidden", "invalid", "unavailable", "internal"]),
    message: z.string(),
    issues: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional()
      .describe("直す項目と、その直し方"),
  }),
});

const ERRORS = {
  401: "キーがないか、使えない",
  403: "このキーでは許可されていない",
  422: "内容に誤りがある。issues のとおりに直して送り直す",
  500: "処理に失敗した",
  503: "一時的に利用できない。少し待ってやり直す",
} as const;

type JsonSchema = Record<string, unknown>;

function schemaOf(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const { $schema, ...json } =
    io === "output" ? outputJsonSchema(schema) : z.toJSONSchema(schema, { io });
  return json;
}

const json = (description: string, schema: JsonSchema) => ({
  description,
  content: { "application/json": { schema } },
});

const failures = (...statuses: (keyof typeof ERRORS)[]) =>
  Object.fromEntries(
    statuses.map((status) => [
      status,
      json(ERRORS[status], { $ref: "#/components/schemas/Error" }),
    ]),
  );

function queryParameters(query: z.ZodObject) {
  const { properties = {}, required = [] } = z.toJSONSchema(query, { io: "input" });
  return Object.entries(properties).map(([name, property]) => {
    const { description, ...schema } = property as JsonSchema;
    return { name, in: "query", required: required.includes(name), description, schema };
  });
}

/** 検査に使う定義から作る。手で書くと、実際の検査と食い違っても気づけない。 */
export function openApiDocument(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "献立ボード",
      version: "1.0.0",
      description:
        "家族の献立とレシピを読み、献立を提案する。提案は、本人が画面で確認するまで献立に登録されない。日付は日本時間。",
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ apiKey: [] as string[] }],
    paths: {
      "/meal-plan": {
        get: {
          operationId: "getMealPlan",
          summary: "登録済みの献立を見る",
          parameters: queryParameters(mealPlanQuery),
          responses: {
            200: json("指定した期間の献立", schemaOf(mealPlan, "output")),
            ...failures(401, 422, 500, 503),
          },
        },
      },
      "/recipes": {
        get: {
          operationId: "searchRecipes",
          summary: "登録済みのレシピを、料理名・材料・種類・時間・タグで探す",
          parameters: queryParameters(recipeQuery),
          responses: {
            200: json("見つかったレシピ", schemaOf(recipeList, "output")),
            ...failures(401, 422, 500, 503),
          },
        },
      },
      "/meal-proposals": {
        post: {
          operationId: "proposeMealPlan",
          summary: "1〜7日分の献立を提案する",
          requestBody: {
            required: true,
            content: { "application/json": { schema: schemaOf(proposalInput, "input") } },
          },
          responses: {
            200: json(
              "同じ request_id の提案がすでにある。前の結果を返す",
              schemaOf(proposalResult, "output"),
            ),
            201: json("提案を「確認待ち」で保存した", schemaOf(proposalResult, "output")),
            ...failures(401, 403, 422, 500, 503),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        apiKey: { type: "http", scheme: "bearer", description: "献立ボードで発行した APIキー" },
      },
      schemas: { Error: schemaOf(errorBody, "output") },
    },
  };
}

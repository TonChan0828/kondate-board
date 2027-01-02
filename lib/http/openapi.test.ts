import { describe, expect, it } from "vitest";
import { expectToAllowOnlyAdditions, samples } from "@/tests/support/answer";
import { openApiDocument } from "./openapi";

const document = openApiDocument("https://kondate.example.test");

describe("AI に渡す API の仕様書", () => {
  it("できる操作は3つで、献立の登録や削除は載っていない", () => {
    const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, { operationId }]) => [method, path, operationId]),
    );
    expect(operations).toEqual([
      ["get", "/meal-plan", "getMealPlan"],
      ["get", "/recipes", "searchRecipes"],
      ["post", "/meal-proposals", "proposeMealPlan"],
    ]);
  });

  it("呼び出す場所と、キーの渡し方がわかる", () => {
    expect(document.servers).toEqual([{ url: "https://kondate.example.test/api/v1" }]);
    expect(document.security).toEqual([{ apiKey: [] }]);
    expect(document.components.securitySchemes.apiKey).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
  });

  it("読み取りの条件は、必須かどうかと説明つきで載っている", () => {
    expect(document.paths["/meal-plan"].get.parameters).toEqual([
      expect.objectContaining({ name: "from", in: "query", required: true }),
      expect.objectContaining({ name: "to", in: "query", required: true }),
    ]);
    expect(document.paths["/recipes"].get.parameters).toEqual([
      expect.objectContaining({
        name: "q",
        in: "query",
        required: false,
        description: expect.stringMatching(/料理名.*材料/),
      }),
      ...["dish_role", "max_minutes", "tag", "offset"].map((name) =>
        expect.objectContaining({
          name,
          in: "query",
          required: false,
          description: expect.any(String),
        }),
      ),
    ]);
  });

  it("検索の数の条件は、整数であることと範囲も載っている", () => {
    const schemaOf = (name: string) =>
      document.paths["/recipes"].get.parameters.find((parameter) => parameter.name === name)!
        .schema;
    expect(schemaOf("max_minutes")).toMatchObject({ type: "integer", maximum: 32_767 });
    expect(schemaOf("offset")).toMatchObject({ type: "integer", minimum: 0, default: 0 });
  });

  it("提案の形は、実際の検査と同じ上限で載っている", () => {
    const { schema } =
      document.paths["/meal-proposals"].post.requestBody.content["application/json"];
    expect(schema).toMatchObject({
      required: ["schema_version", "request_id", "servings", "days"],
      properties: { days: { minItems: 1, maxItems: 7 } },
    });
  });

  it("1品には、3つの書き方のうち1つだけを使うことが載っている", () => {
    const { schema } =
      document.paths["/meal-proposals"].post.requestBody.content["application/json"];
    expect(schema).toHaveProperty(
      "properties.days.items.properties.dishes.items.oneOf",
      ["recipe_id", "recipe_ref", "name"].map((field) => ({ required: [field] })),
    );
  });

  it("成功したときの形と、起こりうる失敗が、すべての操作に載っている", () => {
    const responses = Object.values(document.paths).flatMap((methods) =>
      Object.values(methods).map((operation) => Object.keys(operation.responses)),
    );
    expect(responses).toEqual([
      ["200", "401", "422", "500", "503"],
      ["200", "401", "422", "500", "503"],
      ["200", "201", "401", "403", "422", "500", "503"],
    ]);
  });

  it.each([
    ["献立", document.paths["/meal-plan"].get.responses[200], samples.mealPlan],
    ["レシピ", document.paths["/recipes"].get.responses[200], samples.recipes],
    ["新しい提案", document.paths["/meal-proposals"].post.responses[201], samples.proposal],
    ["前と同じ提案", document.paths["/meal-proposals"].post.responses[200], samples.proposal],
  ])("%s の返事に項目が増えても読めて、欠ければ誤りとわかる", async (_, response, sample) => {
    await expectToAllowOnlyAdditions(response.content["application/json"].schema, sample);
  });

  it("失敗の知らせに項目が増えても読めて、欠ければ誤りとわかる", async () => {
    await expectToAllowOnlyAdditions(document.components.schemas.Error, samples.error);
  });
});

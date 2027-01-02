import { Client, fromJsonSchema, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { registerTools } from "./tools";

/** AI がつないだときに受け取り、つないでいるあいだ覚えている、返事の検査。 */
async function checksKnownToAi() {
  const server = new McpServer({ name: "kondate-board", version: "1.0.0" });
  registerTools(server);
  const ai = new Client({ name: "test-ai", version: "1.0.0" });
  const [aiSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), ai.connect(aiSide)]);
  const { tools } = await ai.listTools();
  await ai.close();
  return new Map(
    tools.map(({ name, outputSchema }) => [name, fromJsonSchema(outputSchema!)["~standard"]]),
  );
}

function withAddedFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withAddedFields);
  if (typeof value !== "object" || value === null) return value;
  const fields = Object.entries(value).map(([key, item]) => [key, withAddedFields(item)]);
  return { ...Object.fromEntries(fields), added_later: "あとから増えた項目" };
}

const dish = { dish_role: "main", name: "肉じゃが", recipe_id: null, servings: 2 };
const recipe = {
  id: "recipe-1",
  title: "キーマカレー",
  dish_role: "main",
  servings: 2,
  minutes: null,
  tags: ["肉"],
  source_url: null,
};
const proposal = {
  id: "proposal-1",
  request_id: "request-1",
  status: "pending",
  created_at: "2026-12-28T00:00:00.000Z",
};

describe("つないだままの AI が覚えている、返事の形", () => {
  it.each([
    ["get_meal_plan", { days: [{ date: "2026-12-28", meal_type: "dinner", dishes: [dish] }] }],
    ["search_recipes", { recipes: [recipe], has_more: false }],
    ["propose_meal_plan", { proposal }],
  ])("%s の返事に項目が増えても、読める", async (tool, answer) => {
    const check = (await checksKnownToAi()).get(tool)!;
    expect(await check.validate(answer)).not.toHaveProperty("issues");
    expect(await check.validate(withAddedFields(answer))).not.toHaveProperty("issues");
  });

  it("あるはずの項目が欠けた返事は、今までどおり誤りとわかる", async () => {
    const check = (await checksKnownToAi()).get("search_recipes")!;
    const { title, ...untitled } = recipe;
    expect(await check.validate({ recipes: [untitled], has_more: false })).toHaveProperty("issues");
  });
});

import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { expectToAllowOnlyAdditions, samples } from "@/tests/support/answer";
import { registerTools } from "./tools";

/** AI がつないだときに受け取り、つないでいるあいだ覚えている定義。 */
async function toolsKnownToAi() {
  const server = new McpServer({ name: "kondate-board", version: "1.0.0" });
  registerTools(server);
  const ai = new Client({ name: "test-ai", version: "1.0.0" });
  const [aiSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), ai.connect(aiSide)]);
  const { tools } = await ai.listTools();
  await ai.close();
  return tools;
}

describe("つないだままの AI が覚えている、返事の形", () => {
  it.each([
    ["get_meal_plan", samples.mealPlan],
    ["search_recipes", samples.recipes],
    ["propose_meal_plan", samples.proposal],
  ])("%s の返事に項目が増えても読めて、欠ければ誤りとわかる", async (name, sample) => {
    const tool = (await toolsKnownToAi()).find((known) => known.name === name);
    await expectToAllowOnlyAdditions(tool!.outputSchema!, sample);
  });

  it("どの操作も、返す項目をあとから増やせる", async () => {
    for (const { name, outputSchema } of await toolsKnownToAi()) {
      expect(outputSchema, name).toBeDefined();
      expect(JSON.stringify(outputSchema), name).not.toContain('"additionalProperties":false');
    }
  });
});

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "@/lib/db/connect";
import { adminDb } from "@/tests/support/admin-db";
import { approveAs, TestAi } from "@/tests/support/ai";
import { proposalsOf, TestFamilies, type Role } from "@/tests/support/family";
import type { LoginUser } from "@/tests/support/login";
import { proposalInput } from "@/tests/support/proposal";
import { GET as metadata } from "../../.well-known/oauth-protected-resource/[[...path]]/route";
import { GET, POST } from "./route";

const MCP_URL = "http://127.0.0.1:3210/api/mcp";
const WELL_KNOWN = "/.well-known/oauth-protected-resource";

const families = new TestFamilies();
let user: LoginUser;
let ai: TestAi;

const callRoute: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== new URL(MCP_URL).origin) return fetch(request);
  if (url.pathname.startsWith(WELL_KNOWN)) {
    const path = url.pathname.slice(WELL_KNOWN.length).split("/").filter(Boolean);
    return metadata(request, {
      params: Promise.resolve({ path: path.length > 0 ? path : undefined }),
    });
  }
  return request.method === "GET" ? GET(request) : POST(request);
};

async function joinFamily(role: Role): Promise<string> {
  const householdId = await families.createHousehold();
  await families.join(householdId, user.userId, role);
  return householdId;
}

async function call(tool: string, args: Record<string, unknown>) {
  const result = await ai.callTool(tool, args);
  const [content] = result.content as { type: string; text: string }[];
  return { isError: result.isError ?? false, text: content!.text, data: result.structuredContent };
}

beforeEach(async () => {
  user = await families.createLoginUser();
  ai = new TestAi();
  await ai.connect(MCP_URL, approveAs(user.session), callRoute);
});
afterEach(() => ai.close());
afterAll(() => families.removeAll());

describe("AI に見せる操作", () => {
  it("献立の登録や削除はなく、読み取りには印が付いている", async () => {
    const { tools } = await ai.listTools();
    expect(
      Object.fromEntries(tools.map(({ name, annotations }) => [name, annotations?.readOnlyHint])),
    ).toEqual({ get_meal_plan: true, search_recipes: true, propose_meal_plan: false });
  });
});

describe("献立を読む", () => {
  it("本人の家族の献立を返す", async () => {
    const householdId = await joinFamily("viewer");
    await families.addMeal(householdId, { date: "2026-12-28", name: "肉じゃが" });
    const { isError, data } = await call("get_meal_plan", { from: "2026-12-28", to: "2026-12-28" });
    expect(isError).toBe(false);
    expect(data).toMatchObject({ days: [{ date: "2026-12-28", dishes: [{ name: "肉じゃが" }] }] });
  });

  it("家族を2つ持つ人なら、先に入った家族の献立を返す", async () => {
    const [first, second] = [await joinFamily("owner"), await joinFamily("owner")];
    await adminDb`update public.household_members set created_at = now() + interval '1 day'
      where household_id = ${first}`;
    await families.addMeal(first, { date: "2026-12-28", name: "あとの家族の料理" });
    await families.addMeal(second, { date: "2026-12-28", name: "先の家族の料理" });
    const { text } = await call("get_meal_plan", { from: "2026-12-28", to: "2026-12-28" });
    expect(text).toContain("先の家族の料理");
    expect(text).not.toContain("あとの家族の料理");
  });

  it("まだ家族に入っていない人なら、その理由を知らせる", async () => {
    const { isError, text } = await call("get_meal_plan", { from: "2026-12-28", to: "2026-12-28" });
    expect(isError).toBe(true);
    expect(text).toContain("まだ家族に入っていません");
  });
});

describe("レシピを探す", () => {
  it("本人の家族のレシピだけを返す", async () => {
    const [householdId, neighbor] = [await joinFamily("viewer"), await families.createFamily()];
    const id = await families.addRecipe(householdId, "キーマカレー");
    await families.addRecipe(neighbor.householdId, "隣のカレー");
    const { isError, data } = await call("search_recipes", { q: "カレー" });
    expect(isError).toBe(false);
    expect(data).toMatchObject({ recipes: [{ id, title: "キーマカレー" }], has_more: false });
  });
});

describe("献立を提案する", () => {
  it("「見るだけ」の人がつないだ AI は提案できない", async () => {
    const householdId = await joinFamily("viewer");
    const { isError, text } = await call("propose_meal_plan", proposalInput());
    expect(isError).toBe(true);
    expect(text).toContain("forbidden");
    expect(await proposalsOf(householdId)).toEqual([]);
  });

  it("誤りがあれば、直す場所を知らせて保存しない", async () => {
    const householdId = await joinFamily("owner");
    const { isError, text } = await call("propose_meal_plan", proposalInput({ days: [] }));
    expect(isError).toBe(true);
    expect(text).toContain("days");
    expect(text).toContain("1日分以上にしてください");
    expect(await proposalsOf(householdId)).toEqual([]);
  });

  it("同じ番号で送り直すと、前の結果を返す", async () => {
    const householdId = await joinFamily("editor");
    const first = await call("propose_meal_plan", proposalInput());
    const second = await call("propose_meal_plan", proposalInput());
    expect(first).toMatchObject({ isError: false, data: { proposal: { status: "pending" } } });
    expect(second).toEqual(first);
    expect(await proposalsOf(householdId)).toHaveLength(1);
  });
});

describe("つながらない相手や、続かない接続", () => {
  it("DB につながらなければ、少し待つように知らせる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("kondateDb", connect("postgres://app:himitsu@127.0.0.1:1/postgres"));
    const { isError, text } = await call("search_recipes", {});
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    expect(isError).toBe(true);
    expect(text).toContain("少し待ってから");
    expect(text).not.toContain("himitsu");
  });

  it("変更の通知を待つ接続は、開いたままにせず断る", async () => {
    const version = "2026-07-28";
    const response = await POST(
      new Request(MCP_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ai.accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "Mcp-Method": "subscriptions/listen",
          "Mcp-Protocol-Version": version,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "subscriptions/listen",
          params: {
            notifications: { toolsListChanged: true },
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientInfo": { name: "test-ai", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      }),
    );
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.text()).toContain("Subscription limit reached");
  });
});

describe("本人になりすます", () => {
  it.each([
    ["パスワード", { password: "changed-by-ai-0123" }],
    ["メールアドレス", { email: "changed-by-ai@example.test" }],
  ])("AI のトークンでは、本人の%sを変えられない", async (_, change) => {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        Authorization: `Bearer ${ai.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(change),
    });
    expect(response.status).toBe(403);
  });
});

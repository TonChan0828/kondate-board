import { afterAll, describe, expect, it } from "vitest";
import { TestFamilies } from "@/tests/support/family";
import { GET as metadata } from "../../.well-known/oauth-protected-resource/[[...path]]/route";
import { POST } from "./route";

const families = new TestFamilies();
afterAll(() => families.removeAll());

function call(authorization?: string) {
  return POST(
    new Request("http://127.0.0.1:3210/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(authorization && { Authorization: authorization }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }),
  );
}

async function expectChallenge(response: Response) {
  expect(response.status).toBe(401);
  const challenge = response.headers.get("WWW-Authenticate");
  const url = challenge?.match(/resource_metadata="([^"]+)"/)?.[1];
  expect(url).toBe("http://127.0.0.1:3210/.well-known/oauth-protected-resource/api/mcp");
}

describe("使えない認証情報では、ログイン先を知らせて断る", () => {
  it("ログインしていない", async () => expectChallenge(await call()));

  it("形の違うトークン", async () => expectChallenge(await call("Bearer abc")));

  it("APIキー", async () => {
    const key = await families.issueKey(await families.createFamily());
    await expectChallenge(await call(`Bearer ${key}`));
  });

  it("本人が画面のログインで受け取ったトークン", async () => {
    const { session } = await families.createLoginUser();
    const { data } = await session.auth.getSession();
    await expectChallenge(await call(`Bearer ${data.session!.access_token}`));
  });
});

describe("AI がログイン先を見つけるための情報", () => {
  const read = (path?: string[]) =>
    metadata(new Request("http://127.0.0.1:3210/.well-known/oauth-protected-resource"), {
      params: Promise.resolve({ path }),
    });

  it.each([[undefined], [["api", "mcp"]]])(
    "%j でも、登録するURLとログイン先を返す",
    async (path) => {
      const response = await read(path);
      expect(await response.json()).toEqual({
        resource: "http://127.0.0.1:3210/api/mcp",
        authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
      });
    },
  );

  it("ほかのパスには返さない", async () => {
    expect((await read(["api", "v1"])).status).toBe(404);
  });
});

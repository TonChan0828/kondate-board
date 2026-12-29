import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateApiKey } from "@/lib/auth/api-key";
import { proposalInput } from "@/tests/support/proposal";

// 誰も待ち受けていないポート。実際に接続を試みて失敗させる
const UNREACHABLE = "postgres://kondate_app:himitsu@127.0.0.1:1/postgres";

describe("DB につながらないとき", () => {
  let log: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", UNREACHABLE);
    vi.stubGlobal("kondateDb", undefined);
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    log.mockRestore();
  });

  it("どの入口も 503 を返し、接続先やキーを相手にもログにも出さない", async () => {
    const { GET } = await import("./meal-plan/route");
    const { GET: searchRecipes } = await import("./recipes/route");
    const { POST } = await import("./meal-proposals/route");
    const key = generateApiKey();
    const headers = { Authorization: `Bearer ${key}` };
    const responses = await Promise.all([
      GET(new Request("http://localhost/?from=2026-12-28&to=2026-12-28", { headers })),
      searchRecipes(new Request("http://localhost/?q=a", { headers })),
      POST(
        new Request("http://localhost/", {
          method: "POST",
          headers,
          body: JSON.stringify(proposalInput()),
        }),
      ),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(503);
      const body = await response.text();
      for (const secret of ["himitsu", key, "127.0.0.1"]) {
        expect(body).not.toContain(secret);
        expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
      }
    }
  });
});

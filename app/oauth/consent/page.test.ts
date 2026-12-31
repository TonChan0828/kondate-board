import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadConsent, type Consent } from "./load";
import ConsentPage from "./page";

vi.mock("./load", async (original) => ({
  ...(await original<typeof import("./load")>()),
  loadConsent: vi.fn(),
}));
vi.mock("./actions", () => ({ answerConsent: vi.fn() }));

async function show(state: Consent["state"], notice?: string): Promise<string> {
  vi.mocked(loadConsent).mockResolvedValue({ state } as Consent);
  const searchParams = Promise.resolve({ authorization_id: "abc123", notice });
  return renderToStaticMarkup(await ConsentPage({ searchParams }));
}

describe("答えを送れずに、たずねられない画面へ戻ったとき", () => {
  const STATES = [
    ["unusable", "この接続の依頼は使えません"],
    ["unavailable", "いま確かめられません"],
    ["no-household", "まだ家族に入っていません"],
    ["untrusted-return", "このAIの戻り先には対応していません"],
  ] as const;

  it.each(STATES)("%s の画面でも、届かなかったおそれを知らせる", async (state, title) => {
    const html = await show(state, "failed");
    expect(html).toContain(title);
    expect(html).toMatch(/role="alert"[^>]*>[^<]*届かなかった/);
  });

  it.each(STATES)("%s の画面を開いただけなら、知らせない", async (state, title) => {
    const html = await show(state);
    expect(html).toContain(title);
    expect(html).not.toContain('role="alert"');
  });

  it.each([
    ["failed", "/oauth/consent?authorization_id=abc123&notice=failed"],
    [undefined, "/oauth/consent?authorization_id=abc123"],
  ])("ログインが切れていたら、ログインのあとの画面に引き継ぐ: %s", async (notice, next) => {
    const login = `/login?${new URLSearchParams({ next })}`;
    await expect(show("logged-out", notice)).rejects.toMatchObject({
      digest: expect.stringContaining(`;${login};`),
    });
  });
});

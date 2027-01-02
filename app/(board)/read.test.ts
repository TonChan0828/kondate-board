import { DynamicServerError } from "next/dist/client/components/hooks-server-context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { read } from "./read";

let logs: unknown[][];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void logs.push(args));
});
afterEach(() => void vi.restoreAllMocks());

describe("画面に出すものを読む", () => {
  it("読めたら、そのまま返す", async () => {
    expect(await read("/recipes", async () => "豚汁")).toBe("豚汁");
    expect(logs).toEqual([]);
  });

  it("読めなければ、手順書どおりに探せる記録を残し、接続先などの詳細は捨てる", async () => {
    const broken = Object.assign(new Error("connect himitsu"), { code: "ECONNREFUSED" });
    const failure = await read("/recipes", () => Promise.reject(broken)).catch((error) => error);
    expect(logs).toEqual([["failed: /recipes", expect.objectContaining({ code: "ECONNREFUSED" })]]);
    // 投げ直したものは Next.js が文言ごと記録する
    expect(String(failure) + JSON.stringify(logs) + String(failure.cause)).not.toContain("himitsu");
  });

  it("Next.js の合図は、失敗として扱わない", async () => {
    const signal = new DynamicServerError("cookies");
    await expect(read("/recipes", () => Promise.reject(signal))).rejects.toBe(signal);
    expect(logs).toEqual([]);
  });
});

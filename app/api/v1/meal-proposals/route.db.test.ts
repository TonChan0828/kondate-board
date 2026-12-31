import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { proposalsOf, TestFamilies } from "@/tests/support/family";
import { proposalInput } from "@/tests/support/proposal";
import { POST } from "./route";

const families = new TestFamilies();
let family: { householdId: string; userId: string };
let key: string;

function send(body: unknown, apiKey: string = key) {
  return POST(
    new Request("http://localhost/api/v1/meal-proposals", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(async () => {
  family = await families.createFamily();
  key = await families.issueKey(family);
});

afterAll(() => families.removeAll());

describe("提案できない相手からは受け付けない", () => {
  it("「読み取りだけ」のキー", async () => {
    const readOnly = await families.issueKey(family, { access: "read" });
    expect((await send(proposalInput(), readOnly)).status).toBe(403);
    expect(await proposalsOf(family.householdId)).toEqual([]);
  });

  it("「見るだけ」の人のキー", async () => {
    const userId = await families.createUser();
    await families.join(family.householdId, userId, "viewer");
    const viewerKey = await families.issueKey({ householdId: family.householdId, userId });
    expect((await send(proposalInput(), viewerKey)).status).toBe(403);
    expect(await proposalsOf(family.householdId)).toEqual([]);
  });

  it("使えないキー", async () => {
    const revoked = await families.issueKey(family, { revoked: true });
    expect((await send(proposalInput(), revoked)).status).toBe(401);
    expect(await proposalsOf(family.householdId)).toEqual([]);
  });
});

describe("誤りのある提案は保存しない", () => {
  it.each([
    ["日数が0", proposalInput({ days: [] }), "days"],
    ["JSONでない本文", "{", ""],
    ["空の本文", "", ""],
  ])("%s なら、直す項目を返す", async (_, body, path) => {
    const response = await send(body);
    expect(response.status).toBe(422);
    const { error } = await response.json();
    expect(error.code).toBe("invalid");
    expect(error.issues.map((issue: { path: string }) => issue.path)).toEqual([path]);
    expect(await proposalsOf(family.householdId)).toEqual([]);
  });

  it("状態や家族を指定しても、無視して「確認待ち」で保存する", async () => {
    const other = await families.createFamily();
    const response = await send({
      ...proposalInput(),
      status: "accepted",
      household_id: other.householdId,
    });
    expect(response.status).toBe(201);
    expect(await proposalsOf(other.householdId)).toEqual([]);
    expect(await proposalsOf(family.householdId)).toEqual([
      expect.objectContaining({ status: "pending", payload: proposalInput() }),
    ]);
  });
});

describe("同じ番号の提案が届いたとき", () => {
  it("同じ内容なら、前の結果を返す", async () => {
    const first = await send(proposalInput());
    const second = await send(proposalInput());
    expect([first.status, second.status]).toEqual([201, 200]);
    expect(await second.json()).toEqual(await first.json());
    expect(await proposalsOf(family.householdId)).toHaveLength(1);
  });

  it("項目の順だけが違うなら、同じ内容とみなす", async () => {
    await send(proposalInput());
    const reordered = Object.fromEntries(Object.entries(proposalInput()).reverse());
    expect((await send(reordered)).status).toBe(200);
  });

  it("同時に届いても、提案は1つだけできる", async () => {
    const responses = await Promise.all([1, 2, 3].map(() => send(proposalInput())));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    const ids = await Promise.all(responses.map(async (r) => (await r.json()).proposal.id));
    expect(new Set(ids).size).toBe(1);
    expect(await proposalsOf(family.householdId)).toHaveLength(1);
  });

  it("違う内容なら、番号を変えるように知らせ、前の提案を残す", async () => {
    await send(proposalInput());
    const response = await send(proposalInput({ servings: 3 }));
    expect(response.status).toBe(422);
    const { error } = await response.json();
    expect(error.issues).toEqual([
      { path: "request_id", message: expect.stringContaining("別の番号") },
    ]);
    expect(await proposalsOf(family.householdId)).toEqual([
      expect.objectContaining({ payload: proposalInput() }),
    ]);
  });

  it("別のキーからなら、別の提案として保存する", async () => {
    const anotherKey = await families.issueKey(family);
    await send(proposalInput());
    expect((await send(proposalInput(), anotherKey)).status).toBe(201);
    expect(await proposalsOf(family.householdId)).toHaveLength(2);
  });
});

import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/core/errors";
import { deleteRecipe, DuplicateLinkError, registerRecipe, updateRecipe } from "@/core/recipes";
import { identifyVisitor, type Visitor } from "@/lib/auth/visitor";
import { removeRecipe, saveRecipe } from "./actions";
import { EMPTY_DRAFT } from "./draft";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/visitor", () => ({ identifyVisitor: vi.fn() }));
vi.mock("@/core/recipes", async (original) => ({
  ...(await original<typeof import("@/core/recipes")>()),
  registerRecipe: vi.fn(),
  updateRecipe: vi.fn(),
  deleteRecipe: vi.fn(),
}));

const actor = { kind: "human" as const, userId: "u1", householdId: "h1" };
const draft = { ...EMPTY_DRAFT, title: "カレー", servings: "2", ingredients: [], steps: [] };

beforeEach(() => {
  for (const level of ["error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  vi.mocked(identifyVisitor).mockResolvedValue({
    state: "ready",
    actor,
    household: { id: "h1", name: "わが家", canEdit: true },
  });
  vi.mocked(registerRecipe).mockResolvedValue({ id: "r1" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const failureOf = async (work: Promise<unknown>) =>
  (await work) as { failure: { message: string } };

describe("レシピを送る", () => {
  it("番号がなければ登録し、あれば変更する。どちらも一覧を新しくする", async () => {
    expect(await saveRecipe("h1", null, draft)).toEqual({ id: "r1" });
    expect(registerRecipe).toHaveBeenCalledWith(actor, expect.objectContaining({ servings: 2 }));
    expect(await saveRecipe("h1", "r2", draft)).toEqual({ id: "r2" });
    expect(updateRecipe).toHaveBeenCalledWith(
      actor,
      "r2",
      expect.objectContaining({ servings: 2 }),
    );
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });

  it.each<[string, Visitor["state"], object]>([
    ["ログインが切れていた", "logged-out", { needsLogin: true }],
    ["家族から外れていた", "no-household", {}],
    ["確かめられなかった", "unavailable", {}],
  ])("%sら、何も書かずに知らせる", async (_, state, expected) => {
    vi.mocked(identifyVisitor).mockResolvedValue({ state } as Visitor);
    for (const attempt of [() => saveRecipe("h1", null, draft), () => removeRecipe("h1", "r1")]) {
      expect(await attempt()).toMatchObject({ failure: expected });
    }
    expect(registerRecipe).not.toHaveBeenCalled();
    expect(deleteRecipe).not.toHaveBeenCalled();
  });

  it.each([
    ["別の家族", "h2"],
    ["家族を送ってこない", undefined as never],
  ])("画面を開いたときと家族が違えば、何も書かない: %s", async (_, opened) => {
    for (const attempt of [
      () => saveRecipe(opened, null, draft),
      () => saveRecipe(opened, "r1", draft),
      () => removeRecipe(opened, "r1"),
    ]) {
      const { failure } = await failureOf(attempt());
      expect(failure).toMatchObject({ needsLogin: true });
      expect(failure.message).toContain("別の家族でログインしています");
    }
    for (const write of [registerRecipe, updateRecipe, deleteRecipe]) {
      expect(write).not.toHaveBeenCalled();
    }
  });

  it("消せなかったときは、保存の失敗ではなく、消せなかったと伝える", async () => {
    vi.mocked(deleteRecipe).mockRejectedValue(new Error("himitsu"));
    expect((await failureOf(removeRecipe("h1", "r1"))).failure.message).toContain(
      "消せませんでした",
    );
    for (const state of ["logged-out", "no-household", "unavailable"] as const) {
      vi.mocked(identifyVisitor).mockResolvedValue({ state });
      const { message } = (await failureOf(removeRecipe("h1", "r1"))).failure;
      expect(message).not.toMatch(/保存|入力/);
    }
  });

  it.each([null, "カレー", {}, { ...draft, ingredients: [1] }, { ...draft, servings: 2 }])(
    "画面を通さずに、違う形で送られても断る: %j",
    async (broken) => {
      expect((await failureOf(saveRecipe("h1", null, broken))).failure.message).toContain("誤り");
      expect(registerRecipe).not.toHaveBeenCalled();
    },
  );
});

describe("送れなかった理由", () => {
  it.each<[string, Error, object]>([
    [
      "同じリンクがある",
      new DuplicateLinkError("r9"),
      { message: "このリンクのレシピは登録済みです。", existingId: "r9" },
    ],
    [
      "入力の誤り",
      new AppError("invalid", "誤り", [{ path: "title", message: "空にはできません" }]),
      { issues: [{ path: "title", message: "空にはできません" }] },
    ],
    [
      "DB が権限で断った",
      Object.assign(new Error("himitsu"), { code: "42501" }),
      { message: "この家族のレシピを変える権限がありません。" },
    ],
    [
      "DB につながらない",
      Object.assign(new Error("himitsu"), { code: "ECONNREFUSED" }),
      { message: "保存できませんでした。少し待ってからやり直してください。" },
    ],
    [
      "想定外の失敗",
      new Error("himitsu"),
      { message: "保存できませんでした。少し待ってからやり直してください。" },
    ],
  ])("%sとき、内部の詳細を出さずに伝える", async (_, error, expected) => {
    vi.mocked(registerRecipe).mockRejectedValue(error);
    const result = await saveRecipe("h1", null, draft);
    expect(result).toMatchObject({ failure: expected });
    expect(JSON.stringify(result)).not.toContain("himitsu");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

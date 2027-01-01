"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type RefObject } from "react";
import { parseAmount } from "@/core/ingredient-amount";
import { RECIPE_TAGS } from "@/core/recipe-tags";
import { Icon } from "../icons";
import { saveRecipe } from "./actions";
import type { RecipeDraft } from "./draft";
import { FailureNotice } from "./failure-notice";
import { DISH_ROLE_LABELS } from "./labels";
import { useFocusOnFailure, useSend } from "./use-send";

// 16px より小さいと、iPhone では欄に触れたときに画面が拡大される
const INPUT =
  "min-h-12 w-full scroll-mb-48 text-base min-w-0 rounded-xl border border-slate-500 bg-white px-3.5 aria-[invalid=true]:border-red-700";
const CHOICE =
  "has-checked:border-brand has-checked:bg-brand/5 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-500 px-3 text-sm font-bold";
const ADD_ROW =
  "border-brand text-brand flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 text-sm font-bold";

// 返事が届かなかっただけで、保存されていることもある。新しい登録は、送り直すと2つできる
const NOT_CONFIRMED = "保存できたかどうかを確かめられませんでした。";
const NOT_SENT = {
  register: `${NOT_CONFIRMED}別のタブで一覧を開き、まだなければ、もう一度お試しください。`,
  update: `${NOT_CONFIRMED}通信を確かめて、もう一度お試しください。`,
};

type Props = { id: string | null; householdId: string; initial: RecipeDraft };

export function RecipeForm({ id, householdId, initial }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const { failure, setFailure, failedTimes, isSending, send } = useSend(
    id === null ? NOT_SENT.register : NOT_SENT.update,
    (saved) => router.push(`/recipes/${saved}`),
  );
  const form = useFocusOnFailure<HTMLFormElement>(failedTimes);

  function change<Field extends keyof RecipeDraft>(field: Field, value: RecipeDraft[Field]) {
    setDraft((current) => ({ ...current, [field]: value }));
    // 直した欄の誤りは、送り直す前に消す。行を足し引きすると場所がずれるので、材料と手順はまとめて消す
    setFailure((current) =>
      current?.issues
        ? { ...current, issues: current.issues.filter(({ path }) => !isIn(path, field)) }
        : current,
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (isSending) return;
    const filled = withoutBlankRows(draft);
    setDraft(filled);
    send(() => saveRecipe(householdId, id, filled));
  }

  const problemIn = (path: string) =>
    failure?.issues?.find((issue) => isIn(issue.path, path))?.message;
  const problemOf = (list: string) => failure?.issues?.find(({ path }) => path === list)?.message;
  const textField = (field: "title" | "servings" | "minutes" | "source_url") => ({
    value: draft[field],
    problem: problemIn(field),
    onChange: (value: string) => change(field, value),
  });

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <fieldset disabled={isSending} className="min-w-0 space-y-5 rounded-2xl bg-white p-4">
        <Field label="料理名" {...textField("title")} />

        <fieldset>
          <legend className="mb-1.5 text-sm font-bold">種類</legend>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(DISH_ROLE_LABELS).map(([role, label]) => (
              <label key={role} className={CHOICE}>
                <input
                  type="radio"
                  name="dish_role"
                  checked={draft.dish_role === role}
                  onChange={() => change("dish_role", role)}
                  className="accent-brand size-4"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <Field
          label="元のページのリンク（任意）"
          inputMode="url"
          placeholder="https://"
          {...textField("source_url")}
        />

        <div className="grid grid-cols-2 items-start gap-3">
          <Field label="調理時間（分）" inputMode="numeric" {...textField("minutes")} />
          <Field label="何人分" inputMode="numeric" {...textField("servings")} />
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-bold">タグ（任意）</legend>
          <div className="flex flex-wrap gap-2">
            {RECIPE_TAGS.map((tag) => (
              <label key={tag} className={CHOICE}>
                <input
                  type="checkbox"
                  checked={draft.tags.includes(tag)}
                  onChange={({ target }) =>
                    change(
                      "tags",
                      target.checked ? [...draft.tags, tag] : draft.tags.filter((t) => t !== tag),
                    )
                  }
                  className="accent-brand size-4"
                />
                {tag}
              </label>
            ))}
          </div>
        </fieldset>

        <Ingredients
          rows={draft.ingredients}
          problem={problemOf("ingredients")}
          problemIn={problemIn}
          onChange={(rows) => change("ingredients", rows)}
        />
        <Steps
          rows={draft.steps}
          problem={problemOf("steps")}
          problemIn={problemIn}
          onChange={(rows) => change("steps", rows)}
        />
      </fieldset>

      <div className="bg-page sticky bottom-15 -mx-5 space-y-3 px-5 py-3 md:bottom-0">
        {failure && <FailureNotice failure={failure} />}
        <button
          type="submit"
          disabled={isSending}
          className="bg-brand min-h-12 w-full rounded-xl px-4 font-bold text-white disabled:opacity-60"
        >
          {id === null ? "レシピを登録する" : "変更を保存する"}
        </button>
      </div>
    </form>
  );
}

const isIn = (path: string, field: string) => path === field || path.startsWith(`${field}.`);

const isBlank = (text: string) => text.trim() === "";

/** 何も書いていない行は、ないものとして扱う。分量だけの行は残し、名前がないことを知らせる。 */
function withoutBlankRows(draft: RecipeDraft): RecipeDraft {
  return {
    ...draft,
    ingredients: draft.ingredients.filter(({ name, amount }) => !isBlank(name) || !isBlank(amount)),
    steps: draft.steps.filter((step) => !isBlank(step)),
  };
}

type FieldProps = {
  label: string;
  value: string;
  problem?: string;
  onChange: (value: string) => void;
  inputMode?: "numeric" | "url";
  placeholder?: string;
};

function Field({ label, value, problem, onChange, ...input }: FieldProps) {
  const problemId = `${label}-problem`;
  return (
    <div>
      <label className="text-sm font-bold">
        {label}
        <input
          {...input}
          value={value}
          onChange={({ target }) => onChange(target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem && problemId}
          className={`mt-1.5 font-normal ${INPUT}`}
        />
      </label>
      <Problem id={problemId}>{problem}</Problem>
    </div>
  );
}

function Problem({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-800">
      {children}
    </p>
  );
}

type RowsProps<Row> = {
  rows: Row[];
  /** 行ではなく、数の多さなど全体の誤り。 */
  problem?: string;
  problemIn: (path: string) => string | undefined;
  onChange: (rows: Row[]) => void;
};

function Ingredients({
  rows,
  problem,
  problemIn,
  onChange,
}: RowsProps<RecipeDraft["ingredients"][number]>) {
  const replace = (index: number, part: Partial<(typeof rows)[number]>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...part } : row)));
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-bold">材料</legend>
      <ul className="space-y-2.5">
        {rows.map(({ name, amount }, index) => {
          const label = `材料${index + 1}`;
          const nameProblem = problemIn(`ingredients.${index}.name`);
          const rowProblem = nameProblem ?? problemIn(`ingredients.${index}`);
          const isUncountable = !isBlank(amount) && parseAmount(amount).quantity === undefined;
          return (
            <li key={index}>
              <div className="flex gap-2">
                <input
                  value={name}
                  onChange={({ target }) => replace(index, { name: target.value })}
                  aria-label={`${label}の名前`}
                  aria-invalid={nameProblem ? true : undefined}
                  aria-describedby={rowProblem && `${label}-problem`}
                  placeholder="玉ねぎ"
                  className={`flex-3 ${INPUT}`}
                />
                <input
                  value={amount}
                  onChange={({ target }) => replace(index, { amount: target.value })}
                  aria-label={`${label}の分量`}
                  aria-invalid={rowProblem && !nameProblem ? true : undefined}
                  aria-describedby={rowProblem ? `${label}-problem` : `${label}-hint`}
                  placeholder="1/2個"
                  className={`flex-2 ${INPUT}`}
                />
                <RemoveRow
                  label={`${label}を外す`}
                  addButton={index === rows.length - 1 ? addButton : undefined}
                  onRemove={() => onChange(rows.filter((_, i) => i !== index))}
                />
              </div>
              <Problem id={`${label}-problem`}>{rowProblem}</Problem>
              {isUncountable && (
                <p id={`${label}-hint`} className="mt-1 text-xs">
                  量を計算できない材料として保存します
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Problem id="ingredients-problem">{problem}</Problem>
      <button
        ref={addButton}
        type="button"
        onClick={() => onChange([...rows, { name: "", amount: "" }])}
        className={`mt-2.5 ${ADD_ROW}`}
      >
        <Icon name="plus" className="size-4" />
        材料を足す
      </button>
    </fieldset>
  );
}

function Steps({ rows, problem, problemIn, onChange }: RowsProps<string>) {
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-bold">作り方</legend>
      <ol className="space-y-2.5">
        {rows.map((step, index) => {
          const label = `手順${index + 1}`;
          const rowProblem = problemIn(`steps.${index}`);
          return (
            <li key={index}>
              <div className="flex gap-2">
                <textarea
                  value={step}
                  onChange={({ target }) =>
                    onChange(rows.map((row, i) => (i === index ? target.value : row)))
                  }
                  rows={2}
                  aria-label={label}
                  aria-invalid={rowProblem ? true : undefined}
                  aria-describedby={rowProblem && `${label}-problem`}
                  className={`py-2.5 ${INPUT}`}
                />
                <RemoveRow
                  label={`${label}を外す`}
                  addButton={index === rows.length - 1 ? addButton : undefined}
                  onRemove={() => onChange(rows.filter((_, i) => i !== index))}
                />
              </div>
              <Problem id={`${label}-problem`}>{rowProblem}</Problem>
            </li>
          );
        })}
      </ol>
      <Problem id="steps-problem">{problem}</Problem>
      <button
        ref={addButton}
        type="button"
        onClick={() => onChange([...rows, ""])}
        className={`mt-2.5 ${ADD_ROW}`}
      >
        <Icon name="plus" className="size-4" />
        手順を足す
      </button>
    </fieldset>
  );
}

type RemoveRowProps = {
  label: string;
  /** 最後の行は、外すとこのボタンごと消える。操作の続きから始められるように、移る先を渡す。 */
  addButton?: RefObject<HTMLButtonElement | null>;
  onRemove: () => void;
};

function RemoveRow({ label, addButton, onRemove }: RemoveRowProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        addButton?.current?.focus();
        onRemove();
      }}
      className="text-brand grid size-12 shrink-0 place-items-center rounded-xl"
    >
      <Icon name="close" />
    </button>
  );
}

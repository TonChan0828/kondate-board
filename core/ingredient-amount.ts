export type Amount = { quantity?: number; unit?: string; raw_text?: string };

/** 数の前に書く単位。これ以外の言葉が前にあれば、「約」のようなあいまいな量とみなす。 */
const LEADING_UNITS = ["大さじ", "小さじ", "カップ"];

const AMOUNT = new RegExp(
  [
    `^(?<leading>${LEADING_UNITS.join("|")})?\\s*`,
    String.raw`(?:(?:(?<whole>\d+)(?:と|\s+))?(?<top>\d+)/(?<bottom>\d+)|(?<number>\d+(?:\.\d+)?))`,
    String.raw`\s*(?<trailing>[^\d\s()~〜\-/.,、と]{1,20})?`,
    String.raw`\s*(?:\(.*\))?$`,
  ].join(""),
);
const VAGUE = /(?:くらい|ぐらい|ほど|程度|前後|弱|強|半)$/;
const THOUSANDS = /^\d{1,3}(?:,\d{3})+(?!\d)/;

/** 保存できる元の書き方の長さ。これを超えるものは、読み取ろうとせずに検査で断らせる。 */
const MAX_LENGTH = 200;
/** 「1½」「10²」のように、ふつうの数字と、分数や小さい数字（\p{No}）が隣り合う境目。 */
const NUMBER_EDGE = /(?<=[\d０-９])(?=\p{No})|(?<=\p{No})(?=[\d０-９])/gu;

/** 「1/2個」のような書き方を、計算できる数と単位に分ける。読み取れなければ、元の書き方だけを残す。 */
export function parseAmount(text: string): Amount {
  const raw_text = text.trim();
  if (!raw_text) return {};
  if (raw_text.length > MAX_LENGTH) return { raw_text };

  // 全角の数字、½、㎖ などを、ふつうの書き方にそろえる。½ の斜線だけは別の文字になる
  const plain = raw_text
    // 先に分けておかないと、「1½」が「11/2」になる
    .replace(NUMBER_EDGE, " ")
    .normalize("NFKC")
    .replaceAll("\u2044", "/")
    .replace(THOUSANDS, (digits) => digits.replaceAll(",", ""));
  const { leading, whole, top, bottom, number, trailing } = plain.match(AMOUNT)?.groups ?? {};
  const quantity = number ? Number(number) : Number(whole ?? 0) + Number(top) / Number(bottom);
  const isCountable = Number.isFinite(quantity) && quantity > 0 && Number(top ?? 1) > 0;
  const unit = leading ?? trailing;
  const isMixed = leading !== undefined && trailing !== undefined && trailing !== "杯";
  if (!isCountable || isMixed || VAGUE.test(trailing ?? "")) return { raw_text };
  return { quantity, unit, raw_text };
}

/** 画面に出す分量。書いた人の書き方があれば、それを使う。 */
export function amountText({
  quantity,
  unit,
  raw_text,
}: {
  quantity: number | null;
  unit: string | null;
  raw_text: string | null;
}): string {
  if (raw_text) return raw_text;
  if (quantity === null) return "";
  return unit && LEADING_UNITS.includes(unit) ? `${unit}${quantity}` : `${quantity}${unit ?? ""}`;
}

# 献立アプリ「献立ボード」設計書

2026年12月27日 · @翔

## 概要と決定事項

Claude・ChatGPT・Museが最大7日分の献立を提案し、人が確認・入れ替えをして登録する、家族共有の献立アプリです。献立から買い物リストも作ります。画面は[画面モック](mock/)を正とし、この設計書はその裏側の仕様を定めます。

| 項目 | 決定 |
| --- | --- |
| 基盤 | Next.js（Vercel）とSupabase。スマホとPCの両方に対応 |
| 献立の期間 | 1〜7日の任意の日数 |
| 食事 | 夕食だけを表示。データには食事区分を持ち、朝・昼を後から追加できる |
| 1日の構成 | 主菜・副菜・汁物。副菜は何品でも登録できる |
| レシピのない料理 | 料理名だけで登録できる |
| AIの献立 | 「提案」として届き、人が登録を押すまで献立にならない |
| AIが使うレシピ | 登録済みを優先し、足りなければネットで探す。「登録済みだけ」も選べる |
| ネットのレシピ | 献立を登録したとき、採用した分だけレシピ一覧に入れる |
| 共有 | 献立と買い物リストを家族グループで共有する。共有の有無は別々に切り替える |
| 買い物の換算 | 「分けて表示」「合計する」「買う数にする」から選ぶ。食材ごとにも変えられ、設定は家族共通 |

- **レシピの共有：** 家族グループの全員が、すべてのレシピを使えます。
- **人数：** 最初に決めた人数を基本にします。「献立を組む」で、作り置きのように料理ごとに変えられます。
- **ChatGPTのプラン：** 貼り付け登録は、どのプランでも使えるようにします。直接つなぐ方法は、対応するプランだけの追加機能とします。
- **外からの操作：** APIを用意し、MCPは同じ処理を呼ぶ薄い入口にします。貼り付け登録も残します。どの入口からでも、献立は「提案」までです。
- **レシピの同時表示：** 複数のレシピを並べて見られます。スマホは上下に2品、PCは横に4品までです。

## 画面と操作の流れ

画面は8種類です。1つのURLをスマホとPCで共用し、画面幅で並べ方を変えます。

| 画面 | URL | 主な操作 | スマホ / PCの違い |
| --- | --- | --- | --- |
| 献立 | `/menu` | 日別表示、レシピを開く、並べて見る、入れ替えへ進む | 1日ずつ / 全日程の表 |
| 献立を組む | `/menu/edit` | 枠の入れ替え、料理ごとの人数変更、副菜の追加、日の追加・削除・前後の入れ替え | 日付が縦並び、選択は下から開く / 日付が横並び、選択は右側 |
| レシピを並べて見る | `/cook` | 表示する料理の切り替え、レシピの追加、手順のチェック | 上下に2品 / 横に4品 |
| 登録 | `/add` | 届いた提案の確認、依頼文の作成、貼り付け、レシピの手入力 | 1列 / 2列 |
| レシピ | `/recipes`、`/recipes/[id]` | 検索、絞り込み、人数変更、元ページを開く | 一覧から詳細へ移動 / 一覧と詳細を並べる |
| 買い物リスト | `/shopping` | 日の選択、換算方法の選択、チェック、手で追加 | 1列 / 3列 |
| 共有設定 | `/settings/share` | 招待、権限、共有のオン・オフ | 1列 / 2列 |
| AI連携 | `/settings/ai` | 接続、許可する操作、APIキーの発行と無効化、届いた記録 | 1列 / 2列 |

献立の登録は次の順で進みます。

1. AIの提案が届くか、AIの答えを貼り付けるか、白紙から始める。
2. 日付ごとの枠に、主菜・副菜・汁物が入った状態で「献立を組む」が開く。
3. 枠を選び、登録済みレシピと入れ替える。料理名だけの入力と、空にする操作、料理ごとの人数変更もできる。
4. すでに献立がある日には「登録済みの献立と置き換わります」と表示する。
5. 「○日分を登録する」を押すと献立になり、買い物リストに反映される。

入れ替えの候補は、枠と同じ種類のレシピを先に出します。「提案に戻す」は、その枠だけを届いたときの内容に戻します。

### レシピを並べて見る

主菜と副菜を同時に作るときに、画面を行き来せずに済むようにします。

- **開き方：** 献立の画面から、その日のレシピをまとめて開きます。レシピの画面からも開けて、好きなレシピを追加できます。
- **上限を超えたとき：** スマホの3品目、PCの5品目を選ぶと、先に表示したものと入れ替わります。最後の1品は閉じられません。
- **分量：** 献立から開いた料理は、献立で決めた人数の分量で表示します。この画面で人数を変えても、献立と買い物リストは変わりません。
- **手順のチェック：** 終わった手順に印を付けられます。表示する料理を切り替えても残りますが、その端末だけのもので、家族とは共有しません。
- **画面の消灯：** 表示中は画面が消えないようにします。端末やブラウザが対応していない場合は、案内を出しません。
- **レシピのない料理：** 並べる候補には出しません。

## システム構成

画面・API・MCPの3つの入口を1つのNext.jsプロジェクトに置き、同じ処理を呼び出します。データと権限はSupabaseに集めます。アプリ自身はAIを呼ばないので、AIのAPI料金はかかりません。

*Diagram: どの入口も、同じ処理と同じ権限を通る (システム構成)*

Vercel（Next.js）\
Supabase\
家族のブラウザ · スマホ・PC\
Muse・自作ツール · Claude Codeなども含む\
Claude・ChatGPT · 献立を考え、レシピを探す\
画面 · 確認、入れ替え、登録\
API · /api/v1\
MCP · /api/mcp\
共通の処理 · 提案の検査、レシピの検索・登録、買い物の計算\
Realtime · 変更の通知\
Postgres + RLS · データと権限の判定\
Storage · 料理の写真\
Auth · OAuth 2.1\
APIキー\
ログインで許可\
利用者本人の権限で\
ログインと許可\
変更を即時反映

| 部分 | 採用するもの | 理由 |
| --- | --- | --- |
| 画面 | Next.js App Router、TypeScript | 画面・API・MCPを同じプロジェクトで公開できる |
| MCP | `mcp-handler` 2系、`@modelcontextprotocol/server` 2系、`zod` 4系、Node.js 22以上 | [Vercelの手順](https://vercel.com/docs/mcp/build/nextjs)に沿う。Redisは不要 |
| ログイン | Supabase Auth | WebとAIで同じアカウントを使う |
| MCPの認証 | Supabase AuthのOAuth 2.1サーバー | [既存の利用者としてAIを認証](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication)できる。現在は[ベータ版](https://supabase.com/docs/guides/auth/oauth-server/getting-started) |
| 写真 | Supabase Storage（非公開） | 家族だけが見られる |

画面・API・MCPは、どれも専用のロール`kondate_app`でPostgresに直接つなぎます。入口で利用者を特定し、トランザクションごとに利用者のIDと`client_id`を設定して、権限を絞った`kondate_user`に切り替えます。3つの入口が同じ処理を通り、RLSも同じように効きます。RLSを通さない`service_role`キーは、アプリでは使いません（2026-12-28に変更。理由は[段階0の設計書](design/phase0.md)）。

## データ設計

献立は「1品＝1行」で持ちます。副菜の数にも食事の回数にも、テーブルの変更なしで対応するためです。献立・レシピ・買い物リストの持ち主は、個人ではなく家族グループ（`households`）です。

### 家族グループ

| テーブル | 主な列 | 補足 |
| --- | --- | --- |
| `profiles` | `id`、`display_name` | `id`はSupabase Authのユーザー |
| `households` | `id`、`name`、`default_servings`、`rounding_mode`、`share_menu`、`share_shopping` | 換算方法は家族共通 |
| `household_members` | `household_id`、`user_id`、`role` | `role`は`owner`・`editor`・`viewer`。1人が入れる家族は1つだけ |
| `household_invites` | `household_id`、`token_hash`、`role`、`expires_at`、`used_at` | 期限は7日、1回だけ有効。リンクの文字列はハッシュで保存 |
| `ai_permissions` | `household_id`、`action`、`enabled` | AIに許可する操作 |

### レシピと食材

| テーブル | 主な列 | 補足 |
| --- | --- | --- |
| `recipes` | `id`、`household_id`、`title`、`dish_role`、`servings`、`minutes`、`tags`、`source_url`、`registered_via`、`created_by` | `servings`は必須。同じ家族内で`source_url`の重複を禁止。写真の`image_path`は、写真を入れるときに足す |
| `recipe_ingredients` | `household_id`、`recipe_id`、`position`、`name`、`quantity`、`unit`、`raw_text` | 「適量」は`quantity`を空にする。元の表記を`raw_text`に残す。食材データに結び付ける`ingredient_id`は、段階3で足す |
| `recipe_steps` | `household_id`、`recipe_id`、`position`、`body` | 手順 |
| `ingredients` | `id`、`household_id`、`name`、`category`、`buy_unit`、`buy_unit_grams`、`buy_step` | `household_id`が空なら全員共通の食材 |
| `ingredient_aliases` | `ingredient_id`、`alias` | 「たまねぎ」「玉葱」を「玉ねぎ」にまとめる |
| `ingredient_overrides` | `household_id`、`ingredient_id`、`buy_unit_grams` | 家族が変えた目安の重さ |

### 献立と提案

| テーブル | 主な列 | 補足 |
| --- | --- | --- |
| `meal_entries` | `household_id`、`date`、`meal_type`、`dish_role`、`position`、`recipe_id`、`dish_name`、`servings` | 献立の1品。定義は下のSQL |
| `meal_notes` | `household_id`、`date`、`meal_type`、`body`、`source` | 「残ったキャベツは水曜に」などのメモ |
| `meal_proposals` | `id`、`household_id`、`source`、`status`、`payload`、`schema_version`、`request_id` | 提案の原本。`status`は`pending`・`accepted`・`dismissed` |

```sql
create table meal_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  date date not null,
  meal_type text not null default 'dinner'
    check (meal_type in ('breakfast','lunch','dinner')),
  dish_role text not null check (dish_role in ('main','side','soup')),
  position smallint not null default 0,
  recipe_id uuid references recipes(id) on delete set null,
  dish_name text not null,
  servings smallint not null check (servings > 0),
  created_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (household_id, date, meal_type, dish_role, position)
);
```

- `dish_name`は、レシピがあるときも必ず保存します。レシピを消しても、過去の献立に料理名が残ります。
- `servings`は必ず保存します。初期値は献立を作るときに決めた人数で、「献立を組む」で料理ごとに変えられます。買い物リストはこの人数で計算します。
- 日付は日本時間の`date`型です。時刻は持ちません。

### 買い物リスト

合計は保存せず、献立とレシピから毎回計算します。保存するのは、人が操作した結果だけです。献立を変えても、古い合計が残りません。

| テーブル | 主な列 | 補足 |
| --- | --- | --- |
| `shopping_lists` | `id`、`household_id`、`start_date`、`end_date`、`excluded_dates` | 対象の日。人数は献立の各品が持つ |
| `shopping_item_states` | `list_id`、`item_key`、`rounding_mode`、`checked_by`、`checked_at`、`checked_need` | 食材ごとのまとめ方とチェック。`checked_need`はチェック時の必要量 |
| `shopping_manual_items` | `list_id`、`name`、`amount_text`、`checked_by`、`checked_at` | 手で追加した品 |

`item_key`は`ingredient_id`です。食材として登録されていない品は、表記をそろえた名前を使います。

## 共有と権限

権限は画面ではなく、SupabaseのRLSで守ります。画面・API・MCPのどこからの操作も、同じルールを通ります。表の「AI」には、APIキーでの操作も含みます。

| 操作 | 管理者 | 編集できる | 見るだけ | AI |
| --- | --- | --- | --- | --- |
| 献立・レシピ・買い物リストを見る | ○ | ○ | ○ | 許可した場合 |
| 献立の登録・入れ替え | ○ | ○ | × | × |
| 献立の提案 | ○ | ○ | × | 許可した場合 |
| レシピの登録・変更 | ○ | ○ | × | 許可した場合 |
| 買い物のチェック | ○ | ○ | × | × |
| 買うものの追加 | ○ | ○ | × | 許可した場合 |
| 招待・権限・共有設定 | ○ | × | × | × |

- **AIの範囲：** AIは接続した本人の権限を超えられません。「見るだけ」の人がつないだAIは、読み取りだけです。
- **共有を切ったとき：** `share_menu`か`share_shopping`がオフなら、その中身は管理者だけが見られます。
- **AIの見分け方：** SupabaseのOAuthで発行したトークンには`client_id`が入り、APIでも同じ項目を設定します。これは[RLSの条件に使えます](https://supabase.com/blog/oauth2-provider)。`meal_entries`への書き込みは`client_id`がない場合だけ許可します。

```sql
create policy "人だけが献立を書ける" on meal_entries
for all to kondate_user
using (private.can_edit(household_id) and private.client_id() is null)
with check (private.can_edit(household_id) and private.client_id() is null);
```

`kondate_user`は、アプリが読み書きのときに切り替わるDBのロールです。SupabaseのData APIが使う`authenticated`には、テーブルの権限を与えません。

読み取りには、`private.can_view_menu(household_id)`を使う別のポリシーを置きます。これらの補助関数は`SECURITY DEFINER`とし、APIに公開しない`private`スキーマに置きます。

即時反映にはSupabase Realtimeを使います。対象は`meal_entries`、`shopping_item_states`、`shopping_manual_items`です。接続が切れて戻ったときは、一覧を取り直します。同じ枠を2人が同時に変えた場合は後の変更を残し、先に変えた人の画面にも結果を反映します。

## 買い物リストの計算

計算はAIに任せず、TypeScriptの1つの関数で行います。同じ入力なら、いつも同じ結果になります。

1. 対象の日の献立から、レシピがある品を集める。
2. 材料ごとに「レシピの分量 × 作る人数 ÷ レシピの人数」を計算する。
3. 別名を使って同じ食材にまとめ、同じ単位どうしを足す。大さじは15ml、小さじは5mlとして扱う。
4. 選ばれた「まとめ方」で表示する量を決める。
5. 保存済みのチェックと手で追加した品を重ね、売り場別に並べる。

にんじんを4品で使う例です。きんぴら100g（作り置きで4人分）、キーマカレー1/2本、コールスロー1/2本、お雑煮1/2本で、1本は150gとします。

| まとめ方 | `rounding_mode` | 表示 | 計算 |
| --- | --- | --- | --- |
| 分けて表示 | `raw` | 100g＋1と1/2本 | 同じ単位だけ足す |
| 合計する | `sum` | 約2と1/4本 | 100÷150＋1.5＝2.17本を1/4刻みに丸める |
| 買う数にする（初期設定） | `buy` | 3本 | 2.17本を、買える最小の刻みに切り上げる |

換算できない場合や、注意が必要な場合は次のように扱います。

| 場合 | 扱い |
| --- | --- |
| 目安の重さがなく、単位が混ざる | どのまとめ方でも、分けて表示する |
| 「少々」「適量」 | 足さずに「家にあるか確認」へ入れる |
| 調味料 | 使う量のまま「家にあるか確認」へ入れる |
| レシピのない料理 | 料理名を示し、材料の手入力を促す |
| チェック後に必要量が増えた | チェックを外し、「買い足し」と差分を表示する |
| チェック後に必要量が減った | チェックを残す |

目安の重さは初期値を用意し、家族が変えられます。食材ごとの変更は`rounding_mode`の個別設定として保存し、全体のまとめ方を切り替えると解除します。

## AI連携とAPI

ClaudeとChatGPTはMCP、MuseはAPIでつなぐ方針です。つながらないAIやプランでは、答えの貼り付けで登録します。どの方法でも、検査と保存は同じ処理を通ります。

*Diagram: 人が登録するまで、献立は変わらない (提案から登録までの流れ)*

連携したAI · 会話から提案を送る\
連携していないAI · 答えを貼り付ける\
提案を保存 · pending\
人が確認 · 料理を入れ替える\
登録する · accepted\
見送る · dismissed\
献立とレシピを保存 · 買い物リストに反映

### 外から使える操作

| MCPツール | API（`/api/v1`以下） | 種類 | 内容 |
| --- | --- | --- | --- |
| `get_context` | `GET /context` | 読み取り | 家族の人数、使える種類・単位、許可された操作を返す |
| `search_recipes` | `GET /recipes` | 読み取り | 料理名・材料・タグ・時間・種類で登録済みレシピを探す |
| `get_recipe` | `GET /recipes/{id}` | 読み取り | 材料と手順を返す |
| `get_meal_plan` | `GET /meal-plan?from=&to=` | 読み取り | 指定した期間の献立を返す。重複を避けるために使う |
| `propose_meal_plan` | `POST /meal-proposals` | 書き込み | 1〜7日分の献立を提案として保存する |
| `add_recipe` | `POST /recipes` | 書き込み | 「このレシピを登録して」と頼まれた1件を登録する |
| `get_shopping_list` | `GET /shopping-list?from=&to=` | 読み取り | 計算済みの買い物リストを返す |
| `add_shopping_item` | `POST /shopping-items` | 書き込み | 買うものを1件追加する |

削除と、献立の確定は、MCPにもAPIにも用意しません。AI連携の画面にも、削除の許可項目は置きません。

読み取りツールには`readOnlyHint`を付けます。ChatGPTは、この印がないツールを[書き込みとして扱い、確認を求めます](https://developers.openai.com/api/docs/guides/developer-mode.md)。

### APIの仕様

APIはMuse、Claude Code、自作のスクリプトから使います。仕様書は`/api/v1/openapi.json`で公開し、`zod`の定義から自動で作ります。

| 項目 | 仕様 |
| --- | --- |
| 認証 | `Authorization: Bearer <APIキー>`。URLにキーを入れる方法は受け付けない |
| キーの単位 | 利用者と家族グループごと。用途別に複数発行できる |
| 権限 | 「読み取りだけ」か「提案・登録もできる」。発行した本人の権限は超えない |
| 保存 | `api_keys`にハッシュ・名前・末尾4文字・権限・最終利用日時・無効化日時を持つ。キー本体は発行時に1回だけ表示する |
| 回数制限 | キーごとに1分60回。超えたら`429`を返す |
| エラー | 認証は`401`、権限は`403`、内容の誤りは`422`。直す項目をJSONで返す |

APIの`client_id`は、`api:`とキーのIDです。`client_id`が入るため、MCPと同じRLSで献立の確定を防げます。

### 提案のデータ形式

MCP・API・貼り付けで同じJSONを使い、同じ`zod`の定義で検査します。

```json
{
  "schema_version": 1,
  "request_id": "2026-12-27-a1",
  "servings": 2,
  "new_recipes": [
    {
      "ref": "r1",
      "title": "トマトの塩昆布和え",
      "dish_role": "side",
      "servings": 2,
      "minutes": 5,
      "source_url": "https://example.com/recipe",
      "ingredients": [
        { "name": "トマト", "quantity": 2, "unit": "個", "raw_text": "2個（中）" }
      ],
      "steps": ["トマトを切る。", "塩昆布とごま油で和える。"]
    }
  ],
  "days": [
    {
      "date": "2026-12-28",
      "meal_type": "dinner",
      "memo": "残ったキャベツは水曜に使い切ります。",
      "dishes": [
        { "dish_role": "main", "recipe_id": "（登録済みレシピのID）" },
        { "dish_role": "side", "recipe_ref": "r1" },
        { "dish_role": "soup", "name": "大根の味噌汁" }
      ]
    }
  ]
}
```

- **料理の指定：** 1品につき`recipe_id`・`recipe_ref`・`name`のどれか1つだけを使います。
- **日付：** 重複を禁止し、7日を超えたら受け付けません。`meal_type`を省くと夕食になります。
- **二重送信：** 同じ`request_id`が届いたら、新しく作らず前の結果を返します。
- **エラー：** どの項目をどう直すかを返し、AIが自分で直せるようにします。
- **貼り付け：** 依頼文に「このJSON形式で答える」という指示と形式の説明を付けます。外部接続を使わないので、AIのプランを問いません。
- **人数：** 先頭の`servings`が基本の人数です。料理ごとに変えるときだけ、`dishes`の中にも`servings`を書きます。

### 登録時の処理

「登録する」を押すと、1つのトランザクションで次を行います。途中で失敗したら、すべて元に戻します。

1. 採用された`new_recipes`だけを`recipes`に入れる。同じ`source_url`があれば、登録済みのレシピを使う。
2. 対象の日の夕食を、確認した内容に置き換える。
3. 提案を`accepted`にする。

### ネットのレシピの扱い

AIには、分量・時間・元のリンクを取り込み、手順は自分の言葉で短くまとめるよう指示します。元ページの写真と文章はコピーしません。リンク先を開けなかったレシピは提案に含めず、料理名だけにします。

### AIごとの接続

| AI | 接続方法 | 制約 |
| --- | --- | --- |
| Claude | カスタムコネクタにURLを登録し、OAuthでログイン | [無料プランは1個まで](https://support.claude.com/en/articles/11175166)。戻り先は[`https://claude.ai/api/mcp/auth_callback`](https://claude.com/docs/connectors/building/authentication.md) |
| ChatGPT | WebのPluginsからMCPサーバーを追加し、OAuthでログイン | Plusで提案まで成功した（[記録](connection-test.md)）。無料・Goは対象外の見込みで、試していない。貼り付け登録は全プランで使える |
| Muse | チャットでAPI仕様書のURLを伝え、[カスタムコネクタを作ってもらう](https://parallel.ai/articles/meta-muse-custom-integrations.md)。APIキーは専用の入力欄に入れる | [日本でも提供中](https://about.fb.com/ja/news/2026/10/muse-personal-ai-agent-launches-in-japan/)。無料プランのAPIで提案まで成功した |

MCPの認証では、未ログインの要求に`401`と`resource_metadata`を返します。`/.well-known/oauth-protected-resource`も公開し、`resource`を登録URLと完全に一致させます。AIの自動登録（DCR）を有効にするため、許可画面でAI名と戻り先を表示し、必ず本人の承認を求めます。AI連携画面から接続の解除もできるようにします。

## 実装の順番と受け入れ条件

AIの接続に不確かな点が多いので、本体を作る前に小さな接続テストを行います。

| 段階 | 作るもの | 完了の条件 |
| --- | --- | --- |
| 0. 接続テスト | 読み取り・書き込みを1つずつ持つ共通処理と、そのAPI・MCP | ClaudeとChatGPTはMCP、MuseはAPIで試し、書き込みまで成功したかを記録できる |
| 1. 土台 | ログイン、家族グループ、RLS、レシピの登録・検索 | 別の家族のデータが読めず、書けない |
| 2. 献立 | 表示、組み立て、貼り付け登録、AIから届いた提案の確認、レシピの同時表示 | 1〜7日を登録でき、AIから届いた提案も人が確認して登録できる。副菜3品、既存レシピへの入れ替え、料理ごとの人数変更ができる。その日のレシピを並べて見られる |
| 3. 買い物リスト | 換算、3つのまとめ方、チェック、手入力 | にんじんの例が3通りとも設計どおりに出る |
| 4. 共有 | 招待、権限、即時反映 | 別アカウントのチェックが、再読み込みなしで映る |
| 5. AI連携 | 全操作のAPIとMCP、APIキー、許可設定 | APIとMCPからは献立を直接書けない。無効にしたキーは使えない |

自動テストは、買い物の計算、RLS、提案JSONの検査の3つを優先します。RLSは、管理者・編集者・閲覧者・部外者・MCP・APIキーの6通りで確認します。

朝・昼を追加するときに変えるのは、組み立て画面と献立表示、AIへの依頼文です。テーブルと既存の献立は変えません。

## リスクと未確認事項

最大のリスクだった「ChatGPTやMuseから直接書き込めない」は、段階0で書き込めることを確かめました（[記録](connection-test.md)）。AI側の都合で使えなくなっても、貼り付け登録は使えるため、アプリの主な機能は止まりません。

| 項目 | 分かっていること | 対応 |
| --- | --- | --- |
| ChatGPTの個人プラン | [公式ヘルプはBusinessとEnterprise・Eduを挙げる一方、料金ページはPlusとProも対象](https://pozy.ai/blog/chatgpt-developer-mode)と報告されている。Plusでは、段階0で提案まで成功した | 貼り付けは全プランで使えるようにする |
| Museの外部接続 | [APIキー方式のAPIにはつなげられる](https://parallel.ai/articles/meta-muse-custom-integrations.md)と紹介されている。段階0で、APIから提案まで成功した | APIを使う。使えなくなったら貼り付けを使う |
| SupabaseのOAuthサーバー | ベータ版で、仕様が変わる可能性がある | 認証の処理を1か所にまとめ、差し替えられるようにする |
| トークンの宛先確認 | SupabaseのトークンはこのMCP専用に限定されない（`aud`は`authenticated`） | 発行元・期限・`client_id`を検査する |
| AIの読み取りミス | 分量や単位を間違えることがある | 元の表記を残し、登録前に確認できるようにする |
| Webページ内の悪意ある指示 | レシピページの文章がAIを誤作動させることがある | AIには削除と献立の確定を許可しない |

ログイン方法と、食材の初期データの範囲はまだ決めていません。ログイン方法は段階1、食材は段階3の前に決めます。段階0の接続テストの結果で、直接つなげるAIとプランを確定します。

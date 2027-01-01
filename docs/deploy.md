# 公開の手順

Supabase と Vercel に、はじめて公開するときの手順。上から順に進める。
秘密の値（パスワード、シークレット、APIキー、管理者の接続先）は、画面に貼るか、その場で入力する。ファイルやチャットには書かない。

## 1. Supabase のプロジェクトを作る

無料枠で動かせるのは1人2つまで。空きがなければ、先に別のプロジェクトを一時停止する。

1. `kondate-board` を作る。Region は **Specific regions** の中の **Northeast Asia (Tokyo) `ap-northeast-1`** を選ぶ。APAC のような広い地域を選ぶと、シドニーなど別の場所に作られることがある。あとから変えられないので、作る直前に確かめる
2. **Database Settings > SSL Configuration** で証明書（`prod-ca-2021.crt`）を受け取り、リポジトリの外に置く。秘密の値ではないが、コミットしない
3. **Authentication > JWT Signing Keys** で、今の鍵が ES256 であることを確かめる。HS256 のままだと、AI のトークンを確かめられない

## 2. テーブルを反映する

```bash
npx supabase link --project-ref <プロジェクトのID>
npx supabase db push --remote --dry-run   # 反映される移行ファイルを確かめる
npx supabase db push --remote
```

`--remote` を忘れると、手元の DB が相手になり、本番には何も反映されないまま「最新です」と表示される。
表示の `Target:` が、本番のプロジェクトになっていることを確かめる。

`IPv6 is not supported on your current network` と出たら、`--remote` に Session pooler の接続文字列を渡す。末尾に `?sslmode=verify-full&sslrootcert=<証明書の絶対パス>` を付け、相手が本物かを確かめる。パスワードの記号は URL 用に置き換える。

`supabase/seed.sql` はローカル専用で、本番には反映しない。

## 3. アプリ用ロールのパスワードを決める

管理者の接続先には、**Connect > Session pooler**（ポート 5432、ユーザー名は `postgres.<プロジェクトのID>`）の接続文字列を使う。
Direct connection は、追加の契約がないと IPv6 でしかつながらない。履歴に残らないように入力する。

```bash
read -rs "ADMIN_DATABASE_URL?管理者の接続先: " && export ADMIN_DATABASE_URL
export CA_FILE=<受け取った証明書の絶対パス>

docker run --rm -it -e ADMIN_DATABASE_URL -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/ca.crt \
  -v "$CA_FILE:/ca.crt:ro" postgres:17-alpine sh -c 'psql "$ADMIN_DATABASE_URL"'
```

開いた画面で次を入力する。`\password` は、入力したパスワードを履歴にも DB のログにも残さない。

```
\password kondate_app
alter role kondate_app login;
\q
```

パスワードは英数字だけで40文字以上にする。記号は、接続文字列の中で別の意味になることがある。

## 4. ログインを用意する

1. Google Cloud で OAuth クライアント（Web application）を作る。Authorized redirect URIs は `https://<プロジェクトのID>.supabase.co/auth/v1/callback`
2. Supabase の **Authentication** で次を設定する

| 場所 | 設定 |
| --- | --- |
| Providers > Google | 有効にし、クライアントIDとシークレットを貼る |
| Providers > Email | 無効にする |
| URL Configuration | Site URL に公開URL、Redirect URLs に `<公開URL>/auth/callback` |
| OAuth Server | 有効にする。Authorization Path は `/oauth/consent`。AI が自分で登録できる設定（Dynamic Registration）も有効にする |

3. **Integrations > Data API** を無効にする。アプリは使わない

## 5. Vercel に公開する

リージョン（東京 `hnd1`）と、`main` だけを公開する設定は `vercel.json` にある。環境変数は Production だけに入れる。

`vercel link` は `.env.local` に行を書き足すので、先に控えを取り、終わったら戻す。

| 名前 | 値 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase の Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_` で始まるキー |
| `APP_ORIGIN` | 公開URL。末尾の `/` は付けない |
| `DATABASE_URL` | **Connect > Transaction pooler**（ポート 6543）の接続文字列。ユーザー名を `kondate_app.<プロジェクトのID>` に、パスワードを手順3のものに替える |
| `DATABASE_CA_CERT` | 手順1の証明書の中身。`-----BEGIN` の行から `-----END` の行まで |

## 6. 最初の家族を作る

先に公開URLの `/login` で、一度 Google ログインをする。そのあと Supabase の SQL Editor で実行する。

```sql
with me as (
  select id from auth.users where email = '<ログインしたメールアドレス>'
), family as (
  insert into public.households (name) select '<家族の名前>' from me returning id
), member as (
  insert into public.household_members (household_id, user_id, role)
  select family.id, me.id, 'owner' from family, me
)
insert into public.recipes (household_id, title, dish_role, servings)
select id, 'きんぴらごぼう', 'side', 2 from family
returning household_id;
```

1行返れば成功。0行なら、メールアドレスが違う。その場合は何も作られていない。

## 7. APIキーを発行する

```bash
DATABASE_CA_CERT="$(cat "$CA_FILE")" npm run key:issue -- \
  --email <メールアドレス> --name Muse --access propose
```

`ADMIN_DATABASE_URL` は手順3で入力したものを使う。キーは一度しか表示されない。終わったら `unset ADMIN_DATABASE_URL` で消す。

**キーが漏れたとき**は、SQL Editor で無効にする。末尾4文字は別のキーと重なることがあるので、先に家族と用途を見て、対象の1件を選ぶ。

```sql
select k.id, h.name as 家族, k.name as 用途, k.access, k.created_at
from public.api_keys k join public.households h on h.id = k.household_id
where k.last4 = '<末尾4文字>' and k.revoked_at is null;
```

```sql
update public.api_keys set revoked_at = now()
where id = '<上で選んだ id>' and revoked_at is null
returning name;
```

1行返れば成功。次の呼び出しから `401` になる。

## 8. 動いているか確かめる

```bash
curl -i "<公開URL>/api/v1/recipes"   # 401
curl -i -X POST "<公開URL>/api/mcp"  # 401。WWW-Authenticate に resource_metadata がある
```

続けて [接続テスト](connection-test.md) に進む。

`500` や `503` が返るときは、Vercel のログで `failed:` を探す。入口、エラーの番号、足りない環境変数の名前が残っている。
`QUEUE_TIMEOUT` は、ふつうは同時の処理が多すぎるときに出る。DB がすぐに接続を切るときも、つなぎ直しを待つあいだに同じ番号になることがある。

## 9. 公開したあとの変更を反映する

テーブルの変更があるときは、**テーブルを先に反映し、そのあとで `main` に入れる**。`main` に入れるとすぐに公開されるので、順番が逆だと、新しい画面がまだない列を読んで `500` になる。

段階1の移行ファイルは、いまのデータに重なりがあると失敗する。先に SQL Editor で確かめる（読むだけで、何も変えない）。

```sql
select '家族に2つ以上入っている人' as 確かめること, count(*) as 件数
from (select user_id from public.household_members
      group by user_id having count(*) > 1) as d
union all
select '同じ家族の、同じリンクのレシピ', count(*)
from (select household_id, source_url from public.recipes
      where source_url is not null
      group by household_id, source_url having count(*) > 1) as d;
```

1. 件数が2行とも0であることを確かめる。0でなければ、重なりを直してから進む
2. 手順2の `db push --remote --dry-run` で、`20270101` で始まる3つだけが出ることを確かめ、`db push --remote` で反映する
3. 手順8の2つの `curl` が、これまでと同じ答えを返すことを確かめる
4. `main` に入れる。公開が終わったら、公開URLを開いてログインし、レシピを1つ登録して一覧に出ることを確かめる

画面に問題があれば、Vercel で1つ前の公開に戻す。反映したテーブルはそのままでよい。前のコードも、新しいテーブルで動く。

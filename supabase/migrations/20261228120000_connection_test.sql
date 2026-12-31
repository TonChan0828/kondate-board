-- 段階0: 外からの接続を確かめるための最小のテーブルと権限
-- 設計: docs/design/phase0.md

-- ---------------------------------------------------------------------------
-- ロール
-- ---------------------------------------------------------------------------
-- kondate_app  アプリが接続に使う。パスワードは環境ごとに別途設定し、ここには書かない。
-- kondate_user 利用者として読み書きするときに切り替える先。
--
-- 切り替え先に authenticated を使わないのは、Supabase の Data API が同じロールを使うため。
-- authenticated に権限を渡すと、AI が自分のトークンで Data API を直接呼び、
-- アプリの検査を通さずに書き込めてしまう。
create role kondate_app nologin noinherit;
create role kondate_user nologin noinherit;
grant kondate_user to kondate_app;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

create schema private;
grant usage on schema private to kondate_app, kondate_user;
grant usage on schema public to kondate_user;

-- ---------------------------------------------------------------------------
-- テーブル
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  default_servings smallint not null default 2 check (default_servings > 0),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_id_idx on public.household_members (user_id, created_at);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  dish_role text not null check (dish_role in ('main', 'side', 'soup')),
  servings smallint not null check (servings > 0),
  minutes smallint check (minutes > 0),
  source_url text,
  created_at timestamptz not null default now(),
  unique (household_id, id)
);

create table public.meal_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  date date not null,
  meal_type text not null default 'dinner' check (meal_type in ('breakfast', 'lunch', 'dinner')),
  dish_role text not null check (dish_role in ('main', 'side', 'soup')),
  position smallint not null default 0,
  recipe_id uuid,
  dish_name text not null,
  servings smallint not null check (servings > 0),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (household_id, date, meal_type, dish_role, position),
  -- recipe_id だけの外部キーでは、別の家族のレシピを指せてしまう
  foreign key (household_id, recipe_id) references public.recipes (household_id, id)
    on delete set null (recipe_id)
);

-- ---------------------------------------------------------------------------
-- 誰の操作か
-- ---------------------------------------------------------------------------
create function private.claims() returns jsonb
language sql stable set search_path = ''
as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;

create function private.user_id() returns uuid
language sql stable set search_path = ''
as $$ select (private.claims() ->> 'sub')::uuid $$;

-- 外部（AI や API キー）からの操作には必ず client_id が付く。なければ人の操作。
create function private.client_id() returns text
language sql stable set search_path = ''
as $$ select private.claims() ->> 'client_id' $$;

create function private.is_member(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = target and m.user_id = private.user_id()
  )
$$;

create function private.can_edit(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = target
      and m.user_id = private.user_id()
      and m.role in ('owner', 'editor')
  )
$$;

-- ---------------------------------------------------------------------------
-- API キー
-- ---------------------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null,
  name text not null check (char_length(name) between 1 and 100),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  last4 text not null check (char_length(last4) = 4),
  access text not null check (access in ('read', 'propose')),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  -- 家族から外された人のキーは、残さずに消す
  foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);

create function private.resolve_api_key(hash text)
returns table (key_id uuid, household_id uuid, user_id uuid, access text)
language sql volatile security definer set search_path = ''
as $$
  update public.api_keys k set last_used_at = now()
  where k.key_hash = hash and k.revoked_at is null
  returning k.id, k.household_id, k.user_id, k.access
$$;

-- ---------------------------------------------------------------------------
-- 権限
-- ---------------------------------------------------------------------------
revoke all on all functions in schema private from public;
grant execute on function
  private.claims(), private.user_id(), private.client_id(),
  private.is_member(uuid), private.can_edit(uuid)
  to kondate_user;
grant execute on function private.resolve_api_key(text) to kondate_app;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.households, public.household_members, public.recipes, public.meal_entries
  to kondate_user;
grant insert, update, delete on public.meal_entries to kondate_user;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.recipes enable row level security;
alter table public.meal_entries enable row level security;
-- ポリシーを置かない。照合は resolve_api_key だけが行う
alter table public.api_keys enable row level security;

create policy "家族なら見える" on public.households
  for select to kondate_user using (private.is_member(id));
create policy "家族なら見える" on public.household_members
  for select to kondate_user using (private.is_member(household_id));
create policy "家族なら見える" on public.recipes
  for select to kondate_user using (private.is_member(household_id));
create policy "家族なら見える" on public.meal_entries
  for select to kondate_user using (private.is_member(household_id));

create policy "人だけが追加できる" on public.meal_entries
  for insert to kondate_user
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが変更できる" on public.meal_entries
  for update to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null)
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが削除できる" on public.meal_entries
  for delete to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null);

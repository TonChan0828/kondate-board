-- レシピの中身と、人が画面から書く権限（docs/design/phase1.md）
alter table public.recipes
  add column tags text[] not null default '{}' check (cardinality(tags) <= 10),
  -- 利用者には書かせない。ほかの経路は、作る段階で足す
  add column registered_via text not null default 'screen' check (registered_via in ('screen')),
  add column created_by uuid references auth.users (id) on delete set null,
  add column updated_at timestamptz not null default now();

-- リンクそのものの索引では、長い日本語のリンクが索引の上限（2704バイト）を超えて保存できない
create unique index recipes_source_url_key
  on public.recipes (household_id, md5(source_url)) where source_url is not null;

create table public.recipe_ingredients (
  household_id uuid not null,
  recipe_id uuid not null,
  position smallint not null check (position >= 0),
  name text not null check (char_length(name) between 1 and 200),
  quantity numeric check (quantity > 0),
  unit text check (char_length(unit) between 1 and 20),
  raw_text text check (char_length(raw_text) between 1 and 200),
  primary key (recipe_id, position),
  -- recipe_id だけの外部キーでは、別の家族のレシピに材料を付けられてしまう
  foreign key (household_id, recipe_id) references public.recipes (household_id, id)
    on delete cascade
);

create table public.recipe_steps (
  household_id uuid not null,
  recipe_id uuid not null,
  position smallint not null check (position >= 0),
  body text not null check (char_length(body) between 1 and 1000),
  primary key (recipe_id, position),
  foreign key (household_id, recipe_id) references public.recipes (household_id, id)
    on delete cascade
);

revoke all on public.recipe_ingredients, public.recipe_steps from anon, authenticated;
grant insert (household_id, title, dish_role, servings, minutes, tags, source_url, created_by),
  update (title, dish_role, servings, minutes, tags, source_url, updated_at),
  delete
  on public.recipes to kondate_user;
-- 変更するときは入れ直すので、update は要らない
grant select, insert, delete on public.recipe_ingredients, public.recipe_steps to kondate_user;

alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;

create policy "家族なら見える" on public.recipe_ingredients
  for select to kondate_user using (private.is_member(household_id));
create policy "家族なら見える" on public.recipe_steps
  for select to kondate_user using (private.is_member(household_id));

-- AI による登録は、家族が許可を選べる段階5で開ける。それまでは人だけに限る
create policy "人だけが追加できる" on public.recipes
  for insert to kondate_user
  with check (
    private.can_edit(household_id)
    and private.client_id() is null
    and created_by = private.user_id()
  );
create policy "人だけが変更できる" on public.recipes
  for update to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null)
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが削除できる" on public.recipes
  for delete to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null);

create policy "人だけが追加できる" on public.recipe_ingredients
  for insert to kondate_user
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが削除できる" on public.recipe_ingredients
  for delete to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが追加できる" on public.recipe_steps
  for insert to kondate_user
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "人だけが削除できる" on public.recipe_steps
  for delete to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null);

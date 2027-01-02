-- 買い物リストの最小の表。家族の境界を段階1で確かめるために先に作る（docs/design/phase1.md）。
-- チェックと手で足した品の表は、段階3で作る。
create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  excluded_dates date[] not null default '{}',
  created_at timestamptz not null default now()
);
create index shopping_lists_household_id_idx on public.shopping_lists (household_id, start_date);

revoke all on public.shopping_lists from anon, authenticated;
grant select, delete on public.shopping_lists to kondate_user;
grant insert (household_id, start_date, end_date, excluded_dates),
  update (start_date, end_date, excluded_dates)
  on public.shopping_lists to kondate_user;

alter table public.shopping_lists enable row level security;

-- AI に読ませるかを家族が選べるのは段階5から。それまでは人だけに見せる
create policy "家族の人だけに見える" on public.shopping_lists
  for select to kondate_user
  using (private.is_member(household_id) and private.client_id() is null);
create policy "編集できる人だけが追加できる" on public.shopping_lists
  for insert to kondate_user
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "編集できる人だけが変更できる" on public.shopping_lists
  for update to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null)
  with check (private.can_edit(household_id) and private.client_id() is null);
create policy "編集できる人だけが削除できる" on public.shopping_lists
  for delete to kondate_user
  using (private.can_edit(household_id) and private.client_id() is null);

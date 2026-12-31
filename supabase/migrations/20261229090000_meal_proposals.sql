-- 外部（AI や API キー）に開ける、ただ1つの書き込み先。人が確認するまで献立にはならない。
create table public.meal_proposals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  source text not null check (source in ('api', 'mcp', 'paste')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_by uuid not null references auth.users (id) on delete cascade,
  client_id text,
  request_id text not null check (char_length(request_id) between 1 and 100),
  schema_version smallint not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  -- 貼り付けた提案は client_id がない。null どうしも同じ相手とみなす
  unique nulls not distinct (household_id, created_by, client_id, request_id)
);

-- キーやつないだ AI には、決めた家族だけを見せる。本人がほかの家族にも入っていることがある。
create function private.is_reachable(target uuid) returns boolean
language sql stable set search_path = ''
as $$
  select case
    when private.client_id() is null then true
    else coalesce((private.claims() ->> 'household_id')::uuid = target, false)
  end
$$;

create or replace function private.is_member(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_reachable(target) and exists (
    select 1 from public.household_members m
    where m.household_id = target and m.user_id = private.user_id()
  )
$$;

create or replace function private.can_edit(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_reachable(target) and exists (
    select 1 from public.household_members m
    where m.household_id = target
      and m.user_id = private.user_id()
      and m.role in ('owner', 'editor')
  )
$$;

create function private.may_propose() returns boolean
language sql stable set search_path = ''
as $$
  select private.client_id() is null
    or coalesce(private.claims() ->> 'access' = 'propose', false)
$$;

create function private.proposal_source() returns text
language sql stable set search_path = ''
as $$
  select case
    when private.client_id() is null then 'paste'
    when private.client_id() like 'api:%' then 'api'
    else 'mcp'
  end
$$;

revoke all on function
  private.is_reachable(uuid), private.may_propose(), private.proposal_source() from public;
grant execute on function
  private.is_reachable(uuid), private.may_propose(), private.proposal_source() to kondate_user;

revoke all on public.meal_proposals from anon, authenticated;
grant select on public.meal_proposals to kondate_user;
-- status は含めない。追加するときは、必ず初期値の「確認待ち」になる
grant insert (household_id, source, created_by, client_id, request_id, schema_version, payload)
  on public.meal_proposals to kondate_user;

alter table public.meal_proposals enable row level security;

create policy "家族なら見える" on public.meal_proposals
  for select to kondate_user using (private.is_member(household_id));
create policy "編集できる人と、その人が許した相手が提案できる" on public.meal_proposals
  for insert to kondate_user
  with check (
    private.can_edit(household_id)
    and private.may_propose()
    and created_by = private.user_id()
    and client_id is not distinct from private.client_id()
    and source = private.proposal_source()
  );

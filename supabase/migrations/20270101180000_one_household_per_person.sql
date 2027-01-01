-- 1人が入れる家族は1つだけ（docs/open-questions.md、2026-12-31）。別の家族に入るには、今の家族を抜ける。
alter table public.household_members
  add constraint household_members_user_id_key unique (user_id);
-- 上の制約の索引が、同じ役目を果たす
drop index public.household_members_user_id_idx;

create or replace function private.resolve_household(member uuid) returns uuid
language sql stable security definer set search_path = ''
as $$ select m.household_id from public.household_members m where m.user_id = member $$;

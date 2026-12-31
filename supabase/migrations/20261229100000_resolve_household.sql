-- OAuth でつないだ AI が使う家族。本人が最初に入った家族に決める（docs/design/phase0.md）
create function private.resolve_household(member uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.household_id from public.household_members m
  where m.user_id = member
  order by m.created_at, m.household_id
  limit 1
$$;

revoke all on function private.resolve_household(uuid) from public;
grant execute on function private.resolve_household(uuid) to kondate_app;

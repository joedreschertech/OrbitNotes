-- Every user's complete workspace, including editable handwriting, stays private.
create table public.joenotes_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 vault jsonb not null,
 revision bigint not null default 1 check (revision > 0),
 updated_at timestamptz not null default now(),
 constraint joenotes_workspace_shape check (
  coalesce(jsonb_typeof(vault) = 'object'
  and vault->>'version' = '1'
  and jsonb_typeof(vault->'notes') = 'array'
  and jsonb_typeof(vault->'folders') = 'array'
  and jsonb_array_length(vault->'notes') <= 5000
  and jsonb_array_length(vault->'folders') <= 2000
  and octet_length(vault::text) <= 134217728,false)
 )
);
alter table public.joenotes_workspaces enable row level security;
create policy "Owners read their workspace" on public.joenotes_workspaces
 for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create their workspace" on public.joenotes_workspaces
 for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update their workspace" on public.joenotes_workspaces
 for update to authenticated using ((select auth.uid()) = user_id)
 with check ((select auth.uid()) = user_id);
revoke all on public.joenotes_workspaces from anon;
grant select,insert,update on public.joenotes_workspaces to authenticated;

-- Expected revision protects offline/stale windows from replacing newer work.
create function public.save_joenotes_workspace(p_vault jsonb,p_expected_revision bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
 owner_id uuid := auth.uid();
 next_revision bigint;
begin
 if owner_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision < 0 then
  raise exception 'Invalid workspace revision' using errcode='22023';
 end if;
 if p_expected_revision = 0 then
  insert into public.joenotes_workspaces(user_id,vault,revision)
   values(owner_id,p_vault,1) on conflict(user_id) do nothing
   returning revision into next_revision;
 else
  update public.joenotes_workspaces set vault=p_vault,revision=revision+1,updated_at=now()
   where user_id=owner_id and revision=p_expected_revision returning revision into next_revision;
 end if;
 if next_revision is null then
  raise exception 'workspace_revision_conflict' using errcode='40001';
 end if;
 return next_revision;
end;
$$;
revoke all on function public.save_joenotes_workspace(jsonb,bigint) from public,anon;
grant execute on function public.save_joenotes_workspace(jsonb,bigint) to authenticated;

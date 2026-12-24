-- Full workspace reads were still running with the ordinary eight-second role
-- budget. Keep the limit scoped to authenticated workspace operations, retaining
-- RLS and the captured account check on every request.
create or replace function public.load_joenotes_workspace(
 p_expected_user_id uuid,
 p_min_revision bigint default -1
)
returns jsonb language plpgsql stable security invoker
set search_path='' set statement_timeout='45s' as $$
declare
 owner_id uuid := auth.uid();
 result jsonb;
begin
 if owner_id is null or p_expected_user_id is distinct from owner_id then
  raise exception 'Workspace account changed. Sign in again before syncing.' using errcode='42501';
 end if;
 if p_min_revision is null or p_min_revision < -1 then
  raise exception 'Invalid workspace revision' using errcode='22023';
 end if;
 select jsonb_build_object('vault',w.vault,'revision',w.revision) into result
 from public.joenotes_workspaces w
 where w.user_id=owner_id and w.revision>p_min_revision;
 return result;
end;
$$;
revoke all on function public.load_joenotes_workspace(uuid,bigint) from public,anon;
grant execute on function public.load_joenotes_workspace(uuid,bigint) to authenticated;

-- A committed save whose network acknowledgment was lost is safe to retry.
-- Only the exact next revision AND identical content count as that same save;
-- a different device's edit still raises the optimistic concurrency conflict.
create or replace function public.save_joenotes_workspace(
 p_vault jsonb,p_expected_revision bigint,p_expected_user_id uuid
)
returns bigint language plpgsql security invoker
set search_path='' set statement_timeout='45s' as $$
declare
 owner_id uuid := auth.uid();
 next_revision bigint;
begin
 if owner_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_expected_user_id is distinct from owner_id then
  raise exception 'Workspace account changed. Sign in again before saving.' using errcode='42501';
 end if;
 if p_expected_revision is null or p_expected_revision < 0 then
  raise exception 'Invalid workspace revision' using errcode='22023';
 end if;
 if p_expected_revision=0 then
  insert into public.joenotes_workspaces(user_id,vault,revision)
   values(owner_id,p_vault,1) on conflict(user_id) do nothing
   returning revision into next_revision;
 else
  update public.joenotes_workspaces set vault=p_vault,revision=revision+1,updated_at=now()
   where user_id=owner_id and revision=p_expected_revision returning revision into next_revision;
 end if;
 if next_revision is null then
  select revision into next_revision from public.joenotes_workspaces
   where user_id=owner_id and revision=p_expected_revision+1 and vault=p_vault;
 end if;
 if next_revision is null then raise exception 'workspace_revision_conflict' using errcode='40001'; end if;
 return next_revision;
end;
$$;
revoke all on function public.save_joenotes_workspace(jsonb,bigint,uuid) from public,anon;
grant execute on function public.save_joenotes_workspace(jsonb,bigint,uuid) to authenticated;
notify pgrst,'reload schema';

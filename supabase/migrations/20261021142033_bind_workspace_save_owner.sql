-- Bind a queued save to its original account even if the SDK switches tokens.
-- Remove the old overload so clients cannot bypass the expected-owner check.
drop function if exists public.save_joenotes_workspace(jsonb,bigint);

create function public.save_joenotes_workspace(
 p_vault jsonb,
 p_expected_revision bigint,
 p_expected_user_id uuid
)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
 owner_id uuid := auth.uid();
 next_revision bigint;
begin
 if owner_id is null then
  raise exception 'Authentication required' using errcode='42501';
 end if;
 if p_expected_user_id is distinct from owner_id then
  raise exception 'Workspace account changed. Sign in again before saving.' using errcode='42501';
 end if;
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
revoke all on function public.save_joenotes_workspace(jsonb,bigint,uuid) from public,anon;
grant execute on function public.save_joenotes_workspace(jsonb,bigint,uuid) to authenticated;

-- Dense ink and embedded media must not spend the API budget on pglz compression.
-- This changes future writes only; it does not rewrite or remove any saved vault.
alter table public.joenotes_workspaces alter column vault set compression lz4;
alter table public.joenotes_workspace_history alter column vault set compression lz4;

-- The revision RPC already establishes that this is a new saved version. Avoid
-- detoasting/comparing every point from both JSON documents before preserving it.
-- Direct older clients that do not increment revision retain the equality guard.
create or replace function public.preserve_joenotes_workspace()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 oldest_kept_revision bigint;
begin
 if old.revision is distinct from new.revision or old.vault is distinct from new.vault then
  insert into public.joenotes_workspace_history(user_id,revision,vault)
   values(old.user_id,old.revision,old.vault) on conflict do nothing;
  select revision into oldest_kept_revision
   from public.joenotes_workspace_history
   where user_id=old.user_id order by revision desc offset 9 limit 1;
  if oldest_kept_revision is not null then
   delete from public.joenotes_workspace_history
    where user_id=old.user_id and revision<oldest_kept_revision;
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.preserve_joenotes_workspace() from public,anon,authenticated;
-- Owner-binding, optimistic revisions, RLS, size constraints and ten-version
-- recovery retention intentionally remain in force. No role timeout is changed; only this save RPC has the bounded budget below.

-- The PostgREST transaction parses a complete ink workspace before entering the
-- function. Keep ordinary role limits unchanged, but allow this authenticated,
-- owner-bound and size-limited save RPC enough time for dense notebooks.
alter function public.save_joenotes_workspace(jsonb,bigint,uuid) set statement_timeout='45s';
notify pgrst,'reload schema';

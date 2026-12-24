-- Keep the ten preceding versions privately, including saves from older apps.
create table public.joenotes_workspace_history (
 user_id uuid not null references auth.users(id) on delete cascade,
 revision bigint not null,
 vault jsonb not null,
 saved_at timestamptz not null default now(),
 primary key(user_id,revision)
);
alter table public.joenotes_workspace_history enable row level security;
revoke all on public.joenotes_workspace_history from public,anon,authenticated;
grant select on public.joenotes_workspace_history to authenticated;
create policy owner_reads_history on public.joenotes_workspace_history for select to authenticated using(user_id=(select auth.uid()));
create function public.preserve_joenotes_workspace() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.vault is distinct from new.vault then
  insert into public.joenotes_workspace_history(user_id,revision,vault) values(old.user_id,old.revision,old.vault) on conflict do nothing;
  delete from public.joenotes_workspace_history where user_id=old.user_id and revision not in
   (select revision from public.joenotes_workspace_history where user_id=old.user_id order by revision desc limit 10);
 end if;
 return new;
end; $$;
revoke all on function public.preserve_joenotes_workspace() from public,anon,authenticated;
create trigger preserve_workspace_before_save before update on public.joenotes_workspaces for each row execute function public.preserve_joenotes_workspace();

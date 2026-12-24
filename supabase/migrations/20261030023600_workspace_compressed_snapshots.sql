-- Store gzip bytes as text instead of expanding millions of ink coordinates into
-- PostgreSQL JSONB on every save. Existing vaults/history remain untouched.
create table public.joenotes_workspace_snapshots (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check(revision>0),
 payload text not null check(length(payload) between 4 and 180000000 and length(payload)%4=0 and payload like 'H4sI%'),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),
 raw_bytes bigint not null check(raw_bytes between 1 and 134217728),
 updated_at timestamptz not null default now()
);
alter table public.joenotes_workspace_snapshots alter column payload set storage external;
alter table public.joenotes_workspace_snapshots enable row level security;
create policy "Owners read snapshots" on public.joenotes_workspace_snapshots for select to authenticated using ((select auth.uid())=user_id);
-- Snapshot writes go through the revision-checked RPC, not direct table updates.
revoke all on public.joenotes_workspace_snapshots from anon,authenticated;
grant select on public.joenotes_workspace_snapshots to authenticated;

create table public.joenotes_workspace_snapshot_history (
 user_id uuid not null references auth.users(id) on delete cascade,
 revision bigint not null,
 payload text not null,
 content_hash text not null,
 raw_bytes bigint not null,
 saved_at timestamptz not null default now(),
 primary key(user_id,revision)
);
alter table public.joenotes_workspace_snapshot_history alter column payload set storage external;
alter table public.joenotes_workspace_snapshot_history enable row level security;
create policy "Owners read snapshot history" on public.joenotes_workspace_snapshot_history for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.joenotes_workspace_snapshot_history from anon,authenticated;
grant select on public.joenotes_workspace_snapshot_history to authenticated;

-- Privileged writes are deliberately internal and explicitly owner-bound. A
-- caller cannot bypass optimistic revision checks through a direct table write.
create function public.save_joenotes_workspace_compressed(p_payload text,p_content_hash text,p_raw_bytes bigint,p_expected_revision bigint,p_expected_user_id uuid)
returns bigint language plpgsql security definer set search_path='' set statement_timeout='45s' as $$
declare owner_id uuid:=auth.uid(); current_revision bigint; current_hash text; current_size bigint; cutoff bigint;
begin
 if owner_id is null or owner_id is distinct from p_expected_user_id then raise exception 'Workspace account changed. Sign in again before saving.' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision<0 or p_expected_revision>=9223372036854775807 then raise exception 'Invalid workspace revision' using errcode='22023'; end if;
 if p_payload is null or length(p_payload) not between 4 and 180000000 or length(p_payload)%4<>0 or p_payload not like 'H4sI%' or p_payload ~ '[^A-Za-z0-9+/=]' or p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$' or p_raw_bytes is null or p_raw_bytes not between 1 and 134217728 then raise exception 'Invalid compressed workspace' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,7324));
 select revision,content_hash,raw_bytes into current_revision,current_hash,current_size from public.joenotes_workspace_snapshots where user_id=owner_id;
 if current_revision is not null and current_revision=p_expected_revision+1 and current_hash=p_content_hash and current_size=p_raw_bytes then return current_revision; end if;
 if current_revision is null then select revision into current_revision from public.joenotes_workspaces where user_id=owner_id; end if;
 if coalesce(current_revision,0)<>p_expected_revision then raise exception 'workspace_revision_conflict' using errcode='40001'; end if;
 insert into public.joenotes_workspace_snapshot_history(user_id,revision,payload,content_hash,raw_bytes)
 select user_id,revision,payload,content_hash,raw_bytes from public.joenotes_workspace_snapshots where user_id=owner_id on conflict do nothing;
 insert into public.joenotes_workspace_snapshots(user_id,revision,payload,content_hash,raw_bytes) values(owner_id,p_expected_revision+1,p_payload,p_content_hash,p_raw_bytes)
 on conflict(user_id) do update set revision=excluded.revision,payload=excluded.payload,content_hash=excluded.content_hash,raw_bytes=excluded.raw_bytes,updated_at=now();
 select revision into cutoff from public.joenotes_workspace_snapshot_history where user_id=owner_id order by revision desc offset 9 limit 1;
 if cutoff is not null then delete from public.joenotes_workspace_snapshot_history where user_id=owner_id and revision<cutoff; end if;
 return p_expected_revision+1;
end $$;
revoke all on function public.save_joenotes_workspace_compressed(text,text,bigint,bigint,uuid) from public,anon;
grant execute on function public.save_joenotes_workspace_compressed(text,text,bigint,bigint,uuid) to authenticated;

create function public.joenotes_workspace_metadata(p_expected_user_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare owner_id uuid:=auth.uid(); rev bigint;
begin
 if owner_id is null or owner_id is distinct from p_expected_user_id then raise exception 'Workspace account changed. Sign in again before syncing.' using errcode='42501'; end if;
 select revision into rev from public.joenotes_workspace_snapshots where user_id=owner_id;
 if rev is null then select revision into rev from public.joenotes_workspaces where user_id=owner_id; end if;
 if rev is null then return null; end if;
 return jsonb_build_object('revision',rev);
end $$;
revoke all on function public.joenotes_workspace_metadata(uuid) from public,anon;
grant execute on function public.joenotes_workspace_metadata(uuid) to authenticated;

create or replace function public.load_joenotes_workspace(p_expected_user_id uuid,p_min_revision bigint default -1)
returns jsonb language plpgsql stable security invoker set search_path='' set statement_timeout='45s' as $$
declare owner_id uuid:=auth.uid(); result jsonb; rev bigint;
begin
 if owner_id is null or owner_id is distinct from p_expected_user_id then raise exception 'Workspace account changed. Sign in again before syncing.' using errcode='42501'; end if;
 if p_min_revision is null or p_min_revision < -1 then raise exception 'Invalid workspace revision' using errcode='22023'; end if;
 select revision into rev from public.joenotes_workspace_snapshots where user_id=owner_id;
 if rev is not null then
  if rev<=p_min_revision then return null; end if;
  select jsonb_build_object('encoding','gzip-base64','payload',payload,'content_hash',content_hash,'raw_bytes',raw_bytes,'revision',revision) into result from public.joenotes_workspace_snapshots where user_id=owner_id;
 else
  select jsonb_build_object('vault',vault,'revision',revision) into result from public.joenotes_workspaces where user_id=owner_id and revision>p_min_revision;
 end if;
 return result;
end $$;
revoke all on function public.load_joenotes_workspace(uuid,bigint) from public,anon;
grant execute on function public.load_joenotes_workspace(uuid,bigint) to authenticated;

-- Older app versions must never overwrite the retained legacy copy after upgrade.
create or replace function public.save_joenotes_workspace(p_vault jsonb,p_expected_revision bigint,p_expected_user_id uuid)
returns bigint language plpgsql security invoker set search_path='' set statement_timeout='45s' as $$
declare owner_id uuid:=auth.uid(); next_revision bigint;
begin
 if owner_id is null or owner_id is distinct from p_expected_user_id then raise exception 'Workspace account changed. Sign in again before saving.' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision<0 then raise exception 'Invalid workspace revision' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,7324));
 if exists(select from public.joenotes_workspace_snapshots where user_id=owner_id) then raise exception 'Update JoeNotes or reopen the website to sync this workspace.' using errcode='42501'; end if;
 if p_expected_revision=0 then insert into public.joenotes_workspaces(user_id,vault,revision) values(owner_id,p_vault,1) on conflict(user_id) do nothing returning revision into next_revision;
 else update public.joenotes_workspaces set vault=p_vault,revision=revision+1,updated_at=now() where user_id=owner_id and revision=p_expected_revision returning revision into next_revision; end if;
 if next_revision is null then select revision into next_revision from public.joenotes_workspaces where user_id=owner_id and revision=p_expected_revision+1 and vault=p_vault; end if;
 if next_revision is null then raise exception 'workspace_revision_conflict' using errcode='40001'; end if;
 return next_revision;
end $$;
revoke all on function public.save_joenotes_workspace(jsonb,bigint,uuid) from public,anon;
grant execute on function public.save_joenotes_workspace(jsonb,bigint,uuid) to authenticated;
notify pgrst,'reload schema';

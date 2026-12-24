-- Temporary users and workspaces exist only inside this rolled-back verification.
begin;
insert into auth.users(id,aud,role,email,created_at,updated_at)
values ('102e4567-e89b-42d3-a456-426614174001','authenticated','authenticated','joenotes-verification-a@example.invalid',now(),now()),
       ('102e4567-e89b-42d3-a456-426614174002','authenticated','authenticated','joenotes-verification-b@example.invalid',now(),now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174001","role":"authenticated"}',true);
do $$
declare v jsonb; r bigint;
begin
 v := '{"version":1,"folders":[],"activeNoteId":"notebook-verification","notes":[{"id":"notebook-verification","title":"Test notebook","folderId":null,"kind":"notebook","content":{"type":"doc","content":[{"type":"paragraph"}]},"createdAt":1,"updatedAt":1,"notebook":{"version":1,"id":"book-verification","title":"Test notebook","updatedAt":"2026-10-21T00:00:00.000Z","pages":[{"id":"page-verification","paper":"legal","bookmarked":false,"texts":[],"strokes":[{"id":"stroke-verification","tool":"pen","color":"#243249","width":2.4,"opacity":1,"penStyle":"fountain","points":[{"x":100,"y":200,"pressure":0.5,"time":1},{"x":200,"y":220,"pressure":0.8,"time":2}]}]}]}}]}'::jsonb;
 r:=public.save_joenotes_workspace(v,0,auth.uid());
 if r<>1 then raise exception 'Initial revision failed'; end if;
 if (select vault from public.joenotes_workspaces where user_id=auth.uid()) is distinct from v then raise exception 'Notebook did not round trip'; end if;
 r:=public.save_joenotes_workspace(v,1,auth.uid());
 if r<>2 then raise exception 'Update revision failed'; end if;
 begin
  perform public.save_joenotes_workspace(v,1,auth.uid());
  raise exception 'Stale write was accepted';
 exception when serialization_failure then null;
 end;
end $$;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174002","role":"authenticated"}',true);
do $$
begin
 if to_regprocedure('public.save_joenotes_workspace(jsonb,bigint)') is not null then raise exception 'Unbound save overload still exists'; end if;
 -- A queued request from A must not write A's content under B's fresh token.
 begin
  perform public.save_joenotes_workspace('{"version":1,"folders":[],"notes":[]}',0,'102e4567-e89b-42d3-a456-426614174001');
  raise exception 'Switched-account save was accepted';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.save_joenotes_workspace('{"version":1,"folders":[],"notes":[]}',0,null);
  raise exception 'Unbound save was accepted';
 exception when insufficient_privilege then null;
 end;
 if exists(select 1 from public.joenotes_workspaces) then raise exception 'Other user could read handwriting'; end if;
 update public.joenotes_workspaces set revision=99 where user_id='102e4567-e89b-42d3-a456-426614174001';
 if found then raise exception 'Other user could overwrite handwriting'; end if;
 begin
  insert into public.joenotes_workspaces(user_id,vault) values('102e4567-e89b-42d3-a456-426614174001','{"version":1,"folders":[],"notes":[]}');
  raise exception 'Other user insert was accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claims','{}',true);
do $$
begin
 begin
  perform public.save_joenotes_workspace('{"version":1,"folders":[],"notes":[]}',0,'102e4567-e89b-42d3-a456-426614174001');
  raise exception 'Unauthenticated save was accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
select 'passed: notebook round trip, revision update, stale write rejection, switched-account and null-owner save rejection, old overload removed, cross-user read/update/insert isolation, unauthenticated rejection; all test data rolled back' as verification;

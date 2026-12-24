begin;
insert into auth.users(id,aud,role,email,created_at,updated_at) values
 ('102e4567-e89b-42d3-a456-426614174021','authenticated','authenticated','recovery-test@example.invalid',now(),now());
insert into public.joenotes_workspaces(user_id,vault,revision) values
 ('102e4567-e89b-42d3-a456-426614174021','{"version":1,"folders":[],"notes":[],"activeNoteId":null}',1);
do $$ begin
 for i in 2..13 loop
  update public.joenotes_workspaces set revision=i,vault=jsonb_set(vault,'{recoveryTest}',to_jsonb(i)) where user_id='102e4567-e89b-42d3-a456-426614174021';
 end loop;
 if (select count(*) from public.joenotes_workspace_history where user_id='102e4567-e89b-42d3-a456-426614174021')<>10 then raise exception 'History retention failed'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174021","role":"authenticated"}',true);
do $$ begin
 if (select count(*) from public.joenotes_workspace_history)<>10 then raise exception 'Owner history unavailable'; end if;
 begin delete from public.joenotes_workspace_history; raise exception 'Client could delete history'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174022","role":"authenticated"}',true);
do $$ begin if exists(select from public.joenotes_workspace_history) then raise exception 'Cross-account history leaked'; end if; end $$;
reset role;
select 'PASS: previous versions preserved, ten-version retention, owner isolation, client deletion denied' as result;
rollback;

-- Synthetic fixtures only. Always rolls back, including fake users/history.
begin;
insert into auth.users(id,aud,role,email,created_at,updated_at) values
 ('102e4567-e89b-42d3-a456-426614174024','authenticated','authenticated','sync-read-retry@example.invalid',now(),now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174024","role":"authenticated"}',true);
do $$
declare owner_id uuid:='102e4567-e89b-42d3-a456-426614174024';
 v jsonb:='{"version":1,"folders":[],"notes":[],"activeNoteId":null}';
 changed jsonb;
begin
 if public.load_joenotes_workspace(owner_id,-1) is not null then raise exception 'Empty account read failed'; end if;
 if public.save_joenotes_workspace(v,0,owner_id)<>1 then raise exception 'Initial save failed'; end if;
 if public.save_joenotes_workspace(v,0,owner_id)<>1 then raise exception 'Lost initial acknowledgment not reconciled'; end if;
 if public.load_joenotes_workspace(owner_id,-1)->'vault' is distinct from v then raise exception 'Read round trip failed'; end if;
 if public.load_joenotes_workspace(owner_id,1) is not null then raise exception 'Unchanged revision transferred vault'; end if;
 changed:=jsonb_set(v,'{activeNoteId}','"another"');
 if public.save_joenotes_workspace(changed,1,owner_id)<>2 then raise exception 'Second save failed'; end if;
 if public.save_joenotes_workspace(changed,1,owner_id)<>2 then raise exception 'Lost second acknowledgment not reconciled'; end if;
 begin perform public.save_joenotes_workspace(v,1,owner_id); raise exception 'Different-content conflict was accepted'; exception when serialization_failure then null; end;
 begin perform public.load_joenotes_workspace('102e4567-e89b-42d3-a456-426614174025',-1); raise exception 'Wrong owner read accepted'; exception when insufficient_privilege then null; end;
 begin perform public.load_joenotes_workspace(owner_id,-2); raise exception 'Invalid revision accepted'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174025","role":"authenticated"}',true);
do $$ begin
 if public.load_joenotes_workspace('102e4567-e89b-42d3-a456-426614174025',-1) is not null then raise exception 'Cross-account read leaked'; end if;
end $$;
reset role;
select 'PASS: owner isolation, revision filtering, exact-save retry, conflicting-edit protection' as result;
rollback;

begin;
insert into auth.users(id,aud,role,email,created_at,updated_at) values ('102e4567-e89b-42d3-a456-426614174026','authenticated','authenticated','compressed-test@example.invalid',now(),now());
insert into public.joenotes_workspaces(user_id,vault,revision) values('102e4567-e89b-42d3-a456-426614174026','{"version":1,"notes":[],"folders":[],"activeNoteId":null}',7);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174026","role":"authenticated"}',true);
do $$
declare u uuid:='102e4567-e89b-42d3-a456-426614174026'; p text:='H4sIAAAAAAAC/6tWKkstKs7Mz1OyMtRRSsvPSQFylayiY3WU8vJLUqHMxOSSzLJUP6CAZ4qSVV5pTk4tADOA5Q85AAAA'; h text:='d08c8027d7228cbe3aacb4a2209b7018ece51412d2254619178fbbcdc50c2765'; n bigint:=57;
begin
 if (public.joenotes_workspace_metadata(u)->>'revision')::bigint<>7 then raise exception 'Legacy metadata lost'; end if;
 if public.save_joenotes_workspace_compressed(p,h,n,7,u)<>8 then raise exception 'Migration revision lost'; end if;
 if public.save_joenotes_workspace_compressed(p,h,n,7,u)<>8 then raise exception 'Idempotent retry failed'; end if;
 if public.load_joenotes_workspace(u,-1)->>'encoding'<>'gzip-base64' then raise exception 'Compressed read missing'; end if;
 if public.load_joenotes_workspace(u,8) is not null then raise exception 'Unchanged snapshot transferred'; end if;
 if (select revision from public.joenotes_workspaces where user_id=u)<>7 then raise exception 'Legacy recovery copy changed'; end if;
 begin perform public.save_joenotes_workspace_compressed(p,repeat('a',64),n,7,u); raise exception 'Conflict accepted'; exception when serialization_failure then null; end;
 begin perform public.save_joenotes_workspace_compressed(p,h,n,8,'102e4567-e89b-42d3-a456-426614174027'); raise exception 'Wrong owner accepted'; exception when insufficient_privilege then null; end;
 begin perform public.save_joenotes_workspace_compressed('invalid',h,n,8,u); raise exception 'Bad payload accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.save_joenotes_workspace('{"version":1,"notes":[],"folders":[]}',7,u); raise exception 'Legacy client wrote'; exception when insufficient_privilege then null; end;
 begin update public.joenotes_workspace_snapshots set revision=99 where user_id=u; raise exception 'Direct write allowed'; exception when insufficient_privilege then null; end;
 for i in 8..20 loop perform public.save_joenotes_workspace_compressed(p,h,n,i,u); end loop;
 if (select count(*) from public.joenotes_workspace_snapshot_history where user_id=u)<>10 then raise exception 'History retention failed'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174027","role":"authenticated"}',true);
do $$ begin
 if public.joenotes_workspace_metadata('102e4567-e89b-42d3-a456-426614174027') is not null then raise exception 'Metadata leaked'; end if;
 if exists(select from public.joenotes_workspace_snapshots) or exists(select from public.joenotes_workspace_snapshot_history) then raise exception 'Cross owner snapshot leaked'; end if;
end $$;
reset role;
select 'PASS: lossless format, legacy upgrade, exact retry, conflicts, owner isolation, direct writes denied, ten recoveries' as result;
rollback;

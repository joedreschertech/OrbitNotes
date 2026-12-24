-- All temporary users and quota counters are rolled back after verification.
begin;
insert into auth.users(id,aud,role,email,created_at,updated_at)
values ('102e4567-e89b-42d3-a456-426614174011','authenticated','authenticated','joenotes-ai-test-a@example.invalid',now(),now()),
       ('102e4567-e89b-42d3-a456-426614174012','authenticated','authenticated','joenotes-ai-test-b@example.invalid',now(),now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174011","role":"authenticated"}',true);
do $$
begin
  for i in 1..10 loop
    if not public.consume_joenotes_ai_request() then raise exception 'Valid request rejected'; end if;
  end loop;
  if public.consume_joenotes_ai_request() then raise exception 'Minute quota bypassed'; end if;
  begin
    update public.joenotes_ai_request_limits set minute_count=1;
    raise exception 'Caller could reset quota';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.joenotes_ai_request_limits;
    raise exception 'Caller could read quota table';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174012","role":"authenticated"}',true);
do $$ begin
  if not public.consume_joenotes_ai_request() then raise exception 'Accounts share a quota'; end if;
end $$;
reset role;
update public.joenotes_ai_request_limits set minute_start=now()-interval '2 minutes',day_count=100
where user_id='102e4567-e89b-42d3-a456-426614174011';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174011","role":"authenticated"}',true);
do $$ begin
  if public.consume_joenotes_ai_request() then raise exception 'Daily quota bypassed'; end if;
end $$;
select set_config('request.jwt.claims','{}',true);
do $$ begin
  begin
    perform public.consume_joenotes_ai_request();
    raise exception 'Missing identity accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
set local role anon;
do $$ begin
  begin
    perform public.consume_joenotes_ai_request();
    raise exception 'Anonymous invocation accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select 'PASS: minute/day limits, account isolation, protected counters, anonymous rejection' as result;
rollback;

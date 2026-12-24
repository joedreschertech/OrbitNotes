-- A shared, atomic budget across Vercel instances. No note or chat content is
-- stored here. Clients can invoke the bounded function but cannot reset counts.
create table public.joenotes_ai_request_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minute_start timestamptz not null,
  minute_count integer not null check (minute_count between 1 and 10),
  day_start date not null,
  day_count integer not null check (day_count between 1 and 100)
);
alter table public.joenotes_ai_request_limits enable row level security;
revoke all on public.joenotes_ai_request_limits from public, anon, authenticated;

create function public.consume_joenotes_ai_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_minute timestamptz := pg_catalog.date_trunc('minute',pg_catalog.now());
  current_day date := (pg_catalog.now() at time zone 'UTC')::date;
begin
  if owner_id is null then
    raise exception 'Sign in to use AI' using errcode = '42501';
  end if;
  insert into public.joenotes_ai_request_limits as limits
    (user_id,minute_start,minute_count,day_start,day_count)
  values (owner_id,current_minute,1,current_day,1)
  on conflict (user_id) do update set
    minute_start = current_minute,
    minute_count = case when limits.minute_start = current_minute then limits.minute_count + 1 else 1 end,
    day_start = current_day,
    day_count = case when limits.day_start = current_day then limits.day_count + 1 else 1 end
  where (limits.minute_start <> current_minute or limits.minute_count < 10)
    and (limits.day_start <> current_day or limits.day_count < 100);
  return found;
end;
$$;
revoke all on function public.consume_joenotes_ai_request() from public, anon;
grant execute on function public.consume_joenotes_ai_request() to authenticated;

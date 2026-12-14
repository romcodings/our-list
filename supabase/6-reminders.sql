-- Our Lists: private reminders ("renew the passport", in 3 weeks, and a week before).
-- Each reminder belongs to the phone that wrote it: nobody else can see it, and only that
-- phone gets the notification. A timer in the database checks once a minute and, when
-- something is due, asks the notify function to send it.
--
-- The GitHub build runs this file by itself (with the SUPABASE_ACCESS_TOKEN secret). To run it
-- by hand instead: Supabase > SQL Editor > New query, paste, Run (after 3-notifications.sql).
-- If you copied this app to your own Supabase project, change the web address near the end.
-- Safe to run more than once.

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  note text check (note is null or length(note) <= 500),
  due_at timestamptz not null,
  -- Also remind this many minutes before (0 = no). E.g. 10080 = a week before.
  early_minutes integer not null default 0 check (early_minutes between 0 and 129600),
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  -- The phone's time zone, so "every day at 9:00" stays at 9:00 when the clocks change.
  tz text not null default 'UTC' check (length(tz) <= 64),
  done boolean not null default false,
  sent_at timestamptz,        -- when the "it's time" notification went out
  early_sent_at timestamptz,  -- when the "coming up" notification went out
  created_at timestamptz not null default now()
);
create index if not exists reminders_user_idx on public.reminders (user_id);
create index if not exists reminders_waiting_idx on public.reminders (due_at) where not done and sent_at is null;

-- Only the person (phone) who wrote a reminder can see or change it.
alter table public.reminders enable row level security;
drop policy if exists "own reminders" on public.reminders;
create policy "own reminders" on public.reminders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.reminders from anon;
grant select, insert, update, delete on public.reminders to authenticated;

-- A time zone the database doesn't know becomes UTC (instead of breaking the timer).
-- A new time or "remind me before" means it should notify again.
create or replace function public.reminders_before_save() returns trigger
language plpgsql set search_path = public as $$
begin
  begin
    perform now() at time zone new.tz;
  exception when others then
    new.tz := 'UTC';
  end;
  if tg_op = 'UPDATE' and (new.due_at is distinct from old.due_at
      or new.early_minutes is distinct from old.early_minutes) then
    new.sent_at := null;
    new.early_sent_at := null;
  end if;
  return new;
end $$;
drop trigger if exists reminders_before_save on public.reminders;
create trigger reminders_before_save before insert or update on public.reminders
  for each row execute function public.reminders_before_save();

-- The next time a repeating reminder comes up, after now, at the same local time.
create or replace function public.next_due(p_at timestamptz, p_repeat text, p_tz text)
returns timestamptz language plpgsql stable set search_path = public as $$
declare
  step interval := case p_repeat
    when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
    when 'monthly' then interval '1 month' when 'yearly' then interval '1 year' end;
  base timestamp := p_at at time zone p_tz;
  n integer := 0;
  next_local timestamp;
begin
  if step is null then return p_at; end if;
  loop
    n := n + 1;
    -- Counted from the original date, so the 31st stays the 31st where the month has one.
    next_local := base + step * n;
    exit when (next_local at time zone p_tz) > now() or n >= 10000;
  end loop;
  return next_local at time zone p_tz;
end $$;

-- Which notification a reminder needs right now: 'due', 'early' or none.
create or replace function public.reminder_alert(r public.reminders)
returns text language sql stable set search_path = public as $$
  select case
    when r.done then null
    when r.sent_at is null and r.due_at <= now() then 'due'
    when r.early_minutes > 0 and r.early_sent_at is null and r.sent_at is null
      and r.due_at > now() and r.due_at - make_interval(mins => r.early_minutes) <= now() then 'early'
  end
$$;

-- Used by the notify function: takes the reminders that need a notification and marks them,
-- so each one is sent once even if two timers run at the same moment. Repeating reminders
-- move on to their next time; others stay on the list until ticked.
create or replace function public.claim_due_reminders()
returns table (
  id uuid, user_id uuid, title text, note text, due_at timestamptz, tz text, repeat text,
  kind text, next_at timestamptz
) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with due as (
    select r.id as rid, public.reminder_alert(r) as k, r.due_at as was
    from public.reminders r
    where public.reminder_alert(r) is not null
    order by r.due_at
    limit 200
    for update skip locked
  )
  update public.reminders r set
    sent_at = case when d.k = 'due' and r.repeat = 'none' then now() else r.sent_at end,
    early_sent_at = case when d.k = 'early' then now() else r.early_sent_at end,
    due_at = case when d.k = 'due' and r.repeat <> 'none'
      then public.next_due(r.due_at, r.repeat, r.tz) else r.due_at end
  from due d
  where r.id = d.rid
  returning r.id, r.user_id, r.title, r.note, d.was, r.tz, r.repeat, d.k, r.due_at;
end $$;

revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;
revoke execute on function public.reminder_alert(public.reminders) from public, anon, authenticated;
revoke execute on function public.next_due(timestamptz, text, text) from public, anon, authenticated;

-- The timer: once a minute, and only when something is due, call the notify function.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
select cron.schedule(
  'our-lists-reminders',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://mtuxtoyqpcgvwdlcpplm.supabase.co/functions/v1/notify',
      body := '{"action":"due"}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 30000
    )
    where exists (select 1 from public.reminders r where public.reminder_alert(r) is not null)
  $job$
);

-- Make the API see the new table right away.
notify pgrst, 'reload schema';

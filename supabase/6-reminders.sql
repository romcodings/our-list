-- Our Lists: private reminders ("renew the passport", in 3 weeks, and a week before).
-- Each reminder belongs to a person (him or her), as set in the app under ⚙️ › This phone
-- belongs to. Only that person's phones can see it and get its notification, and a reinstalled
-- app gets it back. A timer in the database checks once a minute and, when something is due,
-- asks the notify function to send it.
--
-- The GitHub build runs this file by itself (with the SUPABASE_ACCESS_TOKEN secret). To run it
-- by hand instead: Supabase > SQL Editor > New query, paste, Run (after 3-notifications.sql).
-- If you copied this app to your own Supabase project, change the web address near the end.
-- Safe to run more than once, also over the earlier version of this file.

-- Who each phone belongs to ('him' or 'her'). The app sets it with set_my_who below.
alter table public.members add column if not exists who text;
do $$ begin
  alter table public.members add constraint members_who check (who is null or who in ('him', 'her'));
exception when duplicate_object then null;
end $$;

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  -- Whose it is: the person, in the household. (Filled in by the database from the phone that
  -- writes it; see reminders_before_save.)
  household_id uuid references public.households(id) on delete cascade,
  who text check (who is null or who in ('him', 'her')),
  -- The phone sign-in that wrote it. Before a phone says whose it is, its reminders are only
  -- that phone's.
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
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
-- (From the earlier version of this file, where a reminder belonged to one phone.)
alter table public.reminders add column if not exists household_id uuid references public.households(id) on delete cascade;
alter table public.reminders add column if not exists who text check (who is null or who in ('him', 'her'));
alter table public.reminders alter column user_id drop not null;
alter table public.reminders drop constraint if exists reminders_user_id_fkey;
alter table public.reminders add constraint reminders_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;
do $$ begin
  alter table public.reminders add constraint reminders_owner check ((household_id is null) = (who is null));
exception when duplicate_object then null;
end $$;

create index if not exists reminders_user_idx on public.reminders (user_id);
create index if not exists reminders_person_idx on public.reminders (household_id, who);
create index if not exists reminders_waiting_idx on public.reminders (due_at) where not done and sent_at is null;

-- Only the person a reminder belongs to can see or change it: any phone set to that person.
-- (A reminder written before its phone said whose it is: only that phone.)
alter table public.reminders enable row level security;
drop policy if exists "own reminders" on public.reminders;
drop policy if exists "my reminders" on public.reminders;
create policy "my reminders" on public.reminders for all to authenticated
  using (case when who is null then user_id = auth.uid() else exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.household_id = reminders.household_id and m.who = reminders.who
  ) end)
  with check (case when who is null then user_id = auth.uid() else exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.household_id = reminders.household_id and m.who = reminders.who
  ) end);
revoke all on public.reminders from anon;
grant select, insert, update, delete on public.reminders to authenticated;

-- A new reminder belongs to the person this phone is set to.
-- A time zone the database doesn't know becomes UTC (instead of breaking the timer).
-- A new time or "remind me before" means it should notify again.
create or replace function public.reminders_before_save() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  if tg_op = 'INSERT' and new.who is null then
    select m.household_id, m.who into new.household_id, new.who
      from public.members m
      where m.user_id = auth.uid() and m.who is not null
      order by m.created_at
      limit 1;
  end if;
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

-- The app calls this with who the phone belongs to (on start, and when it's changed in ⚙️).
-- This phone's reminders from before then become that person's.
create or replace function public.set_my_who(p_who text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_who is null or p_who not in ('him', 'her') then raise exception 'Not him or her'; end if;
  update public.members set who = p_who where user_id = auth.uid() and who is distinct from p_who;
  update public.reminders r set household_id = m.household_id, who = p_who
    from (select household_id from public.members where user_id = auth.uid()
          order by created_at limit 1) m
    where r.user_id = auth.uid() and r.who is null;
end $$;
revoke execute on function public.set_my_who(text) from public, anon;
grant execute on function public.set_my_who(text) to authenticated;

-- Phones that turned on notifications already said whose they are: start from that.
do $$ begin
  if to_regclass('public.push_devices') is not null then
    update public.members m set who = d.who
      from (select distinct on (user_id, household_id) user_id, household_id, who
            from public.push_devices where who is not null
            order by user_id, household_id, updated_at desc) d
      where m.who is null and m.user_id = d.user_id and m.household_id = d.household_id;
  end if;
end $$;
update public.reminders r set household_id = m.household_id, who = m.who
  from public.members m
  where r.who is null and m.user_id = r.user_id and m.who is not null;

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
drop function if exists public.claim_due_reminders(); -- (its answer has more columns now)
create function public.claim_due_reminders()
returns table (
  id uuid, household_id uuid, who text, user_id uuid, title text, note text, due_at timestamptz,
  tz text, repeat text, kind text, next_at timestamptz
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
  returning r.id, r.household_id, r.who, r.user_id, r.title, r.note, d.was, r.tz, r.repeat, d.k, r.due_at;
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

-- Our Lists: notifications ("she added milk to groceries").
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Run 1-schema.sql first. Safe to run more than once.

-- Phones that asked for notifications.
--   kind 'fcm': the Android app (token = its Firebase address)
--   kind 'web': the iPhone home-screen app (token = its Web Push address, plus two keys)
create table if not exists public.push_devices (
  token text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  who text check (who in ('him', 'her')),
  kind text not null check (kind in ('fcm', 'web')),
  p256dh text,
  auth text,
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_household_idx on public.push_devices (household_id);

-- The key pair this project signs iPhone notifications with.
-- The notify function creates it the first time it runs.
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  vapid_public text not null,
  vapid_private jsonb not null,
  created_at timestamptz not null default now()
);

-- The app never reads these tables. Phones sign up through the two functions below,
-- and only the notify function (running on Supabase's servers) reads them.
alter table public.push_devices enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_devices from anon, authenticated;
revoke all on public.push_config from anon, authenticated;

-- What the notify function needs. (Newer projects don't grant this automatically.)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.push_devices to service_role;
grant select, insert, update, delete on public.push_config to service_role;
grant select on public.members, public.items to service_role;

-- Turn notifications on for this phone (or update who it belongs to).
create or replace function public.register_push(
  p_household uuid, p_who text, p_kind text, p_token text,
  p_p256dh text default null, p_auth text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.is_member(p_household) then raise exception 'Not part of this list'; end if;
  if p_kind not in ('fcm', 'web') or p_token is null or length(p_token) not between 20 and 1000 then
    raise exception 'Not a valid notification address';
  end if;
  -- Web Push addresses must belong to a real push service (Apple, Google, Mozilla, Microsoft).
  if p_kind = 'web' and (
       p_token !~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'
       or coalesce(length(p_p256dh), 0) not between 80 and 100
       or coalesce(length(p_auth), 0) not between 16 and 32) then
    raise exception 'Not a valid notification address';
  end if;
  insert into public.push_devices as d (token, household_id, user_id, who, kind, p256dh, auth)
  values (p_token, p_household, auth.uid(), nullif(p_who, ''), p_kind, p_p256dh, p_auth)
  on conflict (token) do update set
    household_id = excluded.household_id, user_id = excluded.user_id, who = excluded.who,
    kind = excluded.kind, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
end $$;

-- Turn notifications off for this phone.
create or replace function public.unregister_push(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_devices where token = p_token and user_id = auth.uid();
$$;

revoke execute on function public.register_push(uuid, text, text, text, text, text) from public, anon;
revoke execute on function public.unregister_push(text) from public, anon;
grant execute on function public.register_push(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.unregister_push(text) to authenticated;

-- Make the new functions visible to the app straight away.
notify pgrst, 'reload schema';

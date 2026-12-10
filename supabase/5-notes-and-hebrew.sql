-- Our Lists: notes/amounts on items, who added each item, and each phone's language
-- (so notifications arrive in Hebrew or English).
-- Paste into Supabase > SQL Editor > New query, then press Run (after the other files).
-- Safe to run more than once.

-- "×2", "the 3% one", ...
alter table public.items add column if not exists note text;
-- 'him' or 'her': who put it on the list.
alter table public.items add column if not exists added_by text;

do $$ begin
  alter table public.items add constraint items_note_length check (note is null or length(note) <= 300);
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.items add constraint items_added_by_who check (added_by is null or added_by in ('him', 'her'));
exception when duplicate_object then null;
end $$;

-- The language this phone's notifications are written in.
-- (Skipped if notifications aren't set up; run this file again after 3-notifications.sql.)
do $$ begin
  if to_regclass('public.push_devices') is not null then
    alter table public.push_devices add column if not exists lang text not null default 'en';
    begin
      alter table public.push_devices add constraint push_devices_lang check (lang in ('en', 'he'));
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- Set by the app after turning notifications on, and when the language is changed.
create or replace function public.set_push_lang(p_token text, p_lang text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_lang not in ('en', 'he') then raise exception 'Unknown language'; end if;
  update public.push_devices set lang = p_lang where token = p_token and user_id = auth.uid();
end $$;

revoke execute on function public.set_push_lang(text, text) from public, anon;
grant execute on function public.set_push_lang(text, text) to authenticated;

-- Make the API see the changes right away.
notify pgrst, 'reload schema';

-- Our Lists: no more codes. Every phone that opens the app joins your lists by itself.
-- Paste into Supabase > SQL Editor > New query, then press Run (after the other files).
-- Safe to run more than once.
--
-- Note: this means anyone who opens the app's web address joins your lists too.
-- To go back to codes, run:  drop function if exists public.join_our_list(); notify pgrst, 'reload schema';

create or replace function public.join_our_list()
returns public.households language plpgsql security definer set search_path = public as $$
declare
  h public.households;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;

  -- Already in: nothing to do.
  select hh.* into h from public.households hh
    join public.members m on m.household_id = hh.id
    where m.user_id = auth.uid()
    order by m.created_at
    limit 1;
  if h.id is not null then return h; end if;

  -- One phone at a time, so two new phones can't each start their own lists.
  perform pg_advisory_xact_lock(hashtext('public.join_our_list'));

  -- Your lists: the ones used most recently (if there were ever more than one).
  select hh.* into h from public.households hh
    order by greatest(
      hh.created_at,
      coalesce((select max(i.created_at) from public.items i where i.household_id = hh.id), hh.created_at)
    ) desc
    limit 1;
  if h.id is null then
    return public.create_household(); -- the very first phone starts them
  end if;

  insert into public.members (household_id, user_id)
    values (h.id, auth.uid()) on conflict do nothing;
  return h;
end $$;

revoke execute on function public.join_our_list() from public, anon;
grant execute on function public.join_our_list() to authenticated;

-- Make the API see the changes right away.
notify pgrst, 'reload schema';

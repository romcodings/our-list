-- Our Lists: database setup.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run more than once.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  list text not null check (list in ('groceries', 'her', 'his')),
  title text not null check (length(title) between 1 and 500),
  done boolean not null default false,
  url text,
  price text,
  currency text,
  image text,
  created_at timestamptz not null default now()
);
create index if not exists items_household_idx on public.items (household_id);

-- Each person's profile picture (a small JPEG stored as a data: URL).
create table if not exists public.avatars (
  household_id uuid not null references public.households(id) on delete cascade,
  who text not null check (who in ('him', 'her')),
  image text not null check (image like 'data:image/%' and length(image) < 300000),
  updated_at timestamptz not null default now(),
  primary key (household_id, who)
);

-- Newer Supabase projects don't expose new tables automatically, so grant the
-- signed-in app role exactly what it needs. Row-level security below still limits
-- every row to the people who joined that household.
grant usage on schema public to authenticated;
grant select on public.households to authenticated;
grant select on public.members to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, update, delete on public.avatars to authenticated;

-- Only people who joined a household can see or change its items.
alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.items enable row level security;
alter table public.avatars enable row level security;

create or replace function public.is_member(h uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.members where household_id = h and user_id = auth.uid()
  );
$$;

drop policy if exists "see own memberships" on public.members;
create policy "see own memberships" on public.members
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "see own household" on public.households;
create policy "see own household" on public.households
  for select to authenticated using (public.is_member(id));

drop policy if exists "household avatars" on public.avatars;
create policy "household avatars" on public.avatars
  for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

drop policy if exists "household items" on public.items;
create policy "household items" on public.items
  for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

-- Start a new shared space; returns it with an 8-character join code.
create or replace function public.create_household()
returns public.households language plpgsql security definer set search_path = public as $$
declare
  h public.households;
  c text;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.households where code = c);
  end loop;
  insert into public.households (code) values (c) returning * into h;
  insert into public.members (household_id, user_id) values (h.id, auth.uid());
  return h;
end $$;

-- Join an existing shared space with its code.
create or replace function public.join_household(p_code text)
returns public.households language plpgsql security definer set search_path = public as $$
declare
  h public.households;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into h from public.households
    where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if h.id is null then raise exception 'No list found with that code'; end if;
  if not public.is_member(h.id)
     and (select count(*) from public.members where household_id = h.id) >= 10 then
    raise exception 'Too many devices have joined this list';
  end if;
  insert into public.members (household_id, user_id)
    values (h.id, auth.uid()) on conflict do nothing;
  return h;
end $$;

grant execute on function public.is_member(uuid) to authenticated;
revoke execute on function public.create_household() from public, anon;
revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.create_household() to authenticated;
grant execute on function public.join_household(text) to authenticated;

-- Live updates: a change on one phone shows up on the other right away.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.avatars;
exception when duplicate_object then null;
end $$;

-- Make the API see the changes right away.
notify pgrst, 'reload schema';

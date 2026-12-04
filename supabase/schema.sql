-- maps+ database. Lives in the Lifestyle+ Supabase project next to lifestyle+, shoot+, fit+ and pup+.
-- Everything is prefixed maps_ so it never touches the other apps' tables.
-- Same email login as the other apps. Each row belongs to the person who made it.
-- Safe to run more than once.

-- A saved trip: an ordered list of stops and when you plan to leave.
create table if not exists public.maps_trips (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null default 'Trip',
  stops       jsonb not null default '[]'::jsonb,  -- [{ name, address, lat, lon }]
  depart_at   timestamptz,                         -- null = leave now
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists maps_trips_user on public.maps_trips (user_id, updated_at desc);

-- Saved places: Home, Work and favorites.
create table if not exists public.maps_places (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  kind        text not null default 'fav' check (kind in ('home', 'work', 'fav')),
  label       text not null default '',
  name        text not null,
  address     text not null default '',
  lat         double precision not null,
  lon         double precision not null,
  created_at  timestamptz not null default now()
);
create index if not exists maps_places_user on public.maps_places (user_id);

alter table public.maps_trips enable row level security;
alter table public.maps_places enable row level security;

drop policy if exists "own trips" on public.maps_trips;
create policy "own trips" on public.maps_trips for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own places" on public.maps_places;
create policy "own places" on public.maps_places for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

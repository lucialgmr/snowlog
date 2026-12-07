-- =============================================================
-- Snowlog database schema for Supabase
-- Run it once in Supabase → SQL Editor → New query → Run.
-- Privacy is enforced HERE with Row Level Security (RLS):
-- the public anon key in the website cannot bypass these rules.
-- =============================================================

create extension if not exists citext;

-- ---------- profiles (one per user, created automatically) ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      citext unique not null check (username ~ '^[A-Za-z0-9_]{3,24}$'),
  display_name  text check (char_length(display_name) <= 60),
  country       text check (country is null or country = '' or country ~ '^[A-Z]{2}$'),
  sport         text not null default 'ski' check (sport in ('ski', 'snowboard', 'both')),
  level         text check (level in ('beginner', 'intermediate', 'advanced', 'expert')),
  bio           text check (char_length(bio) <= 280),
  is_public     boolean not null default false,   -- private by default
  show_stats    boolean not null default true,
  show_days     boolean not null default false,
  show_resorts  boolean not null default true,
  created_at    timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || substr(replace(new.id::text, '-', ''), 1, 10));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- ski days ----------
create table if not exists public.ski_days (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day         date not null,
  resort_id   text not null,                     -- id from data/resorts.json
  sport       text not null default 'ski' check (sport in ('ski', 'snowboard', 'touring', 'nordic')),
  snow        smallint check (snow between 1 and 5),
  notes       text check (char_length(notes) <= 500),
  created_at  timestamptz not null default now(),
  unique (user_id, day, resort_id)
);
create index if not exists ski_days_user_day on public.ski_days (user_id, day);

-- ---------- resorts a user marked as visited ----------
create table if not exists public.visited (
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  resort_id   text not null,
  extra_days  smallint not null default 0 check (extra_days between 0 and 999), -- days skied before using the diary
  created_at  timestamptz not null default now(),
  primary key (user_id, resort_id)
);
alter table public.visited add column if not exists extra_days smallint not null default 0
  check (extra_days between 0 and 999);   -- for databases created before the snow map

-- ---------- resorts a user wants to go to (snow map wishlist) ----------
create table if not exists public.wishlist (
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  resort_id   text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, resort_id)
);

-- ---------- reviews (one per user and resort, 1–5 per category) ----------
create table if not exists public.reviews (
  id          bigint generated always as identity primary key,
  resort_id   text not null,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  overall     smallint not null check (overall between 1 and 5),
  ski         smallint check (ski between 1 and 5),
  snowboard   smallint check (snowboard between 1 and 5),
  beginners   smallint check (beginners between 1 and 5),
  experts     smallint check (experts between 1 and 5),
  freeride    smallint check (freeride between 1 and 5),
  park        smallint check (park between 1 and 5),
  race        smallint check (race between 1 and 5),
  families    smallint check (families between 1 and 5),
  friends     smallint check (friends between 1 and 5),
  solo        smallint check (solo between 1 and 5),
  body        text check (char_length(body) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, resort_id)
);
create index if not exists reviews_resort on public.reviews (resort_id);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists reviews_touch on public.reviews;
create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

-- ---------- reports on reviews (read them in the Supabase dashboard) ----------
create table if not exists public.review_reports (
  id          bigint generated always as identity primary key,
  review_id   bigint not null references public.reviews(id) on delete cascade,
  reporter    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason      text check (char_length(reason) <= 300),
  created_at  timestamptz not null default now(),
  unique (review_id, reporter)
);

-- ---------- who can see what ----------
create or replace function public.can_see(owner uuid, part text)
returns boolean language sql stable security definer set search_path = public as $$
  select owner = auth.uid() or exists (
    select 1 from public.profiles p
    where p.id = owner and p.is_public and case part
      when 'days'    then p.show_days
      when 'resorts' then p.show_resorts
      when 'stats'   then p.show_stats
      else false end
  );
$$;

alter table public.profiles       enable row level security;
alter table public.ski_days       enable row level security;
alter table public.visited        enable row level security;
alter table public.reviews        enable row level security;
alter table public.review_reports enable row level security;
alter table public.wishlist       enable row level security;

drop policy if exists "profiles: public or own" on public.profiles;
create policy "profiles: public or own" on public.profiles
  for select using (is_public or id = auth.uid());
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "days: visible" on public.ski_days;
create policy "days: visible" on public.ski_days for select using (public.can_see(user_id, 'days'));
drop policy if exists "days: insert own" on public.ski_days;
create policy "days: insert own" on public.ski_days for insert with check (user_id = auth.uid());
drop policy if exists "days: update own" on public.ski_days;
create policy "days: update own" on public.ski_days for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "days: delete own" on public.ski_days;
create policy "days: delete own" on public.ski_days for delete using (user_id = auth.uid());

drop policy if exists "visited: visible" on public.visited;
create policy "visited: visible" on public.visited for select using (public.can_see(user_id, 'resorts'));
drop policy if exists "visited: insert own" on public.visited;
create policy "visited: insert own" on public.visited for insert with check (user_id = auth.uid());
drop policy if exists "visited: delete own" on public.visited;
create policy "visited: delete own" on public.visited for delete using (user_id = auth.uid());
drop policy if exists "visited: update own" on public.visited;
create policy "visited: update own" on public.visited for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The wishlist is part of the snow map: same visibility as visited resorts
drop policy if exists "wishlist: visible" on public.wishlist;
create policy "wishlist: visible" on public.wishlist for select using (public.can_see(user_id, 'resorts'));
drop policy if exists "wishlist: insert own" on public.wishlist;
create policy "wishlist: insert own" on public.wishlist for insert with check (user_id = auth.uid());
drop policy if exists "wishlist: delete own" on public.wishlist;
create policy "wishlist: delete own" on public.wishlist for delete using (user_id = auth.uid());

drop policy if exists "reviews: readable by all" on public.reviews;
create policy "reviews: readable by all" on public.reviews for select using (true);
drop policy if exists "reviews: insert own" on public.reviews;
create policy "reviews: insert own" on public.reviews for insert with check (user_id = auth.uid());
drop policy if exists "reviews: update own" on public.reviews;
create policy "reviews: update own" on public.reviews for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "reviews: delete own" on public.reviews;
create policy "reviews: delete own" on public.reviews for delete using (user_id = auth.uid());

drop policy if exists "reports: insert own" on public.review_reports;
create policy "reports: insert own" on public.review_reports for insert with check (reporter = auth.uid());

-- ---------- public views ----------
-- Reviews with the author's username only when their profile is public.
-- (Views run with the owner's rights, so they can read the username column
--  without exposing anything else of private profiles.)
create or replace view public.reviews_public as
  select r.id, r.resort_id, r.user_id, r.overall, r.ski, r.snowboard, r.beginners, r.experts,
         r.freeride, r.park, r.race, r.families, r.friends, r.solo, r.body, r.created_at, r.updated_at,
         case when p.is_public then p.username::text end as author
  from public.reviews r join public.profiles p on p.id = r.user_id;

create or replace view public.resort_rating_summary as
  select resort_id, count(*) as n,
    round(avg(overall), 2)   as avg_overall,   count(overall)   as n_overall,
    round(avg(ski), 2)       as avg_ski,       count(ski)       as n_ski,
    round(avg(snowboard), 2) as avg_snowboard, count(snowboard) as n_snowboard,
    round(avg(beginners), 2) as avg_beginners, count(beginners) as n_beginners,
    round(avg(experts), 2)   as avg_experts,   count(experts)   as n_experts,
    round(avg(freeride), 2)  as avg_freeride,  count(freeride)  as n_freeride,
    round(avg(park), 2)      as avg_park,      count(park)      as n_park,
    round(avg(race), 2)      as avg_race,      count(race)      as n_race,
    round(avg(families), 2)  as avg_families,  count(families)  as n_families,
    round(avg(friends), 2)   as avg_friends,   count(friends)   as n_friends,
    round(avg(solo), 2)      as avg_solo,      count(solo)      as n_solo
  from public.reviews group by resort_id;

grant select on public.reviews_public, public.resort_rating_summary to anon, authenticated;

-- ---------- aggregated stats for public profiles ----------
-- Returns counts even when the calendar (show_days) is hidden, never the dates.
create or replace function public.profile_stats(p_user uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare result json;
begin
  if not public.can_see(p_user, 'stats') then return null; end if;
  select json_build_object(
    'days_total', (select count(distinct day) from ski_days where user_id = p_user),
    'by_season', (select coalesce(json_object_agg(season, n), '{}'::json) from (
        select case when extract(month from day) >= 7 then extract(year from day)::int
                    else extract(year from day)::int - 1 end as season,
               count(distinct day) as n
        from ski_days where user_id = p_user group by 1) s),
    'resort_count', (select count(*) from (
        select resort_id from ski_days where user_id = p_user
        union select resort_id from visited where user_id = p_user) r),
    'resort_ids', case when public.can_see(p_user, 'resorts') then (select json_agg(resort_id) from (
        select resort_id from ski_days where user_id = p_user
        union select resort_id from visited where user_id = p_user) r) end
  ) into result;
  return result;
end $$;

grant execute on function public.profile_stats(uuid) to anon, authenticated;

-- ---------- snow map: days per resort ----------
-- One row per resort the user skied (diary) or marked by hand. Gives counts per
-- resort, never dates, and only when the owner shows their resorts.
create or replace function public.resort_visits(p_user uuid)
returns table (resort_id text, days int, extra int, marked boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(d.resort_id, v.resort_id), coalesce(d.n, 0)::int, coalesce(v.extra_days, 0)::int, v.resort_id is not null
  from (select s.resort_id, count(distinct s.day) as n from public.ski_days s where s.user_id = p_user group by s.resort_id) d
  full join (select x.resort_id, x.extra_days from public.visited x where x.user_id = p_user) v on v.resort_id = d.resort_id
  where public.can_see(p_user, 'resorts');
$$;

grant execute on function public.resort_visits(uuid) to anon, authenticated;

-- ---------- my closet: clothes and gear (private to the owner) ----------
-- Categories: closed list, same as js/gear.js
create table if not exists public.gear_items (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  category    text not null check (category in ('coat', 'shell', 'sweater', 'pants', 'ski_suit', 'race_suit',
                'boots', 'skis', 'poles', 'goggles', 'helmet', 'neck', 'gloves', 'backpack', 'other')),
  brand       text check (char_length(brand) <= 60),
  model       text check (char_length(model) <= 80),
  color       text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  size        text check (char_length(size) <= 20),
  notes       text check (char_length(notes) <= 300),
  image_url   text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 1000)),
  photo_path  text check (photo_path is null or char_length(photo_path) <= 200),  -- file in the "gear" bucket
  created_at  timestamptz not null default now()
);
create index if not exists gear_items_user on public.gear_items (user_id);
alter table public.gear_items enable row level security;

drop policy if exists "gear: select own" on public.gear_items;
create policy "gear: select own" on public.gear_items for select using (user_id = auth.uid());
drop policy if exists "gear: insert own" on public.gear_items;
create policy "gear: insert own" on public.gear_items for insert with check (user_id = auth.uid());
drop policy if exists "gear: update own" on public.gear_items;
create policy "gear: update own" on public.gear_items for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "gear: delete own" on public.gear_items;
create policy "gear: delete own" on public.gear_items for delete using (user_id = auth.uid());

-- Photos: private bucket, each user only touches files in the folder named after their id.
-- Max 2 MB per file, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gear', 'gear', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "gear photos: select own" on storage.objects;
create policy "gear photos: select own" on storage.objects for select
  using (bucket_id = 'gear' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "gear photos: insert own" on storage.objects;
create policy "gear photos: insert own" on storage.objects for insert
  with check (bucket_id = 'gear' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "gear photos: delete own" on storage.objects;
create policy "gear photos: delete own" on storage.objects for delete
  using (bucket_id = 'gear' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- closet image search: daily limit per user ----------
-- Used by the Edge Function supabase/functions/gear-image-search. Each search
-- costs money at the provider, so every user gets a small daily allowance.
-- Change the limits here (30 searches, 100 photo downloads per day).
create table if not exists public.gear_search_usage (
  user_id   uuid not null references public.profiles(id) on delete cascade,
  day       date not null default current_date,
  searches  int not null default 0,
  fetches   int not null default 0,
  primary key (user_id, day)
);
alter table public.gear_search_usage enable row level security;  -- no policies: only the function below writes it

create or replace function public.use_gear_search(p_kind text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or p_kind not in ('search', 'fetch') then return false; end if;
  insert into public.gear_search_usage (user_id, day) values (auth.uid(), current_date) on conflict do nothing;
  if p_kind = 'search' then
    update public.gear_search_usage set searches = searches + 1
      where user_id = auth.uid() and day = current_date and searches < 30 returning searches into n;
  else
    update public.gear_search_usage set fetches = fetches + 1
      where user_id = auth.uid() and day = current_date and fetches < 100 returning fetches into n;
  end if;
  return n is not null;
end $$;

revoke all on function public.use_gear_search(text) from public, anon;
grant execute on function public.use_gear_search(text) to authenticated;

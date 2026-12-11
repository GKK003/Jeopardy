-- Run this migration in the Supabase SQL Editor for the project.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower_unique on public.profiles (lower(username));

create table if not exists public.played_questions (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  played_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table if not exists public.game_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  players jsonb not null default '[]'::jsonb,
  played_question_ids text[] not null default '{}',
  completed_at timestamptz not null default now()
);

create table if not exists public.active_game_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.played_questions enable row level security;
alter table public.game_history enable row level security;
alter table public.active_game_states enable row level security;

drop policy if exists "profile owner can read" on public.profiles;
create policy "profile owner can read" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profile owner can update" on public.profiles;
create policy "profile owner can update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "owner manages played questions" on public.played_questions;
create policy "owner manages played questions" on public.played_questions for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "owner manages game history" on public.game_history;
create policy "owner manages game history" on public.game_history for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "owner manages active game" on public.active_game_states;
create policy "owner manages active game" on public.active_game_states for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, update on public.profiles to authenticated;
grant select, insert, delete on public.played_questions to authenticated;
grant select, insert, delete on public.game_history to authenticated;
grant select, insert, update, delete on public.active_game_states to authenticated;

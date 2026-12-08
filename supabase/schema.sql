-- Create in Supabase SQL Editor. Each account can only access its own recipe records.
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  style text not null default '',
  volume_l numeric not null default 20,
  abv numeric not null default 5,
  recipe jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipes_user_created_idx on public.recipes (user_id, created_at desc);
alter table public.recipes enable row level security;

drop policy if exists "Users can read their own recipes" on public.recipes;
create policy "Users can read their own recipes" on public.recipes for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can add their own recipes" on public.recipes;
create policy "Users can add their own recipes" on public.recipes for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update their own recipes" on public.recipes;
create policy "Users can update their own recipes" on public.recipes for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own recipes" on public.recipes;
create policy "Users can delete their own recipes" on public.recipes for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.recipes to authenticated;

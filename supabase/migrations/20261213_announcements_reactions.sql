-- Phase 2: admin announcements on Today, hearts on Freedom Wall notes,
-- and live attendance updates for the Next up card.
-- Safe to run more than once.

-- Announcements ---------------------------------------------------------

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  author_id uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create index if not exists announcements_created_at_idx on public.announcements (created_at desc);

alter table public.announcements enable row level security;

grant select, insert, update, delete on public.announcements to authenticated;
grant all on public.announcements to service_role;

drop policy if exists "Everyone signed in can read announcements" on public.announcements;
create policy "Everyone signed in can read announcements"
  on public.announcements
  for select
  to authenticated
  using (true);

drop policy if exists "Admins can post announcements" on public.announcements;
create policy "Admins can post announcements"
  on public.announcements
  for insert
  to authenticated
  with check (public.is_admin() and author_id = auth.uid());

drop policy if exists "Admins can edit announcements" on public.announcements;
create policy "Admins can edit announcements"
  on public.announcements
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete announcements" on public.announcements;
create policy "Admins can delete announcements"
  on public.announcements
  for delete
  to authenticated
  using (public.is_admin());

-- Hearts on wall notes ----------------------------------------------------

create table if not exists public.freedom_wall_reactions (
  post_id uuid not null references public.freedom_wall (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists freedom_wall_reactions_post_idx on public.freedom_wall_reactions (post_id);

alter table public.freedom_wall_reactions enable row level security;

grant select, insert, delete on public.freedom_wall_reactions to authenticated;
grant all on public.freedom_wall_reactions to service_role;

drop policy if exists "Everyone signed in can read hearts" on public.freedom_wall_reactions;
create policy "Everyone signed in can read hearts"
  on public.freedom_wall_reactions
  for select
  to authenticated
  using (true);

drop policy if exists "People can heart as themselves" on public.freedom_wall_reactions;
create policy "People can heart as themselves"
  on public.freedom_wall_reactions
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "People can remove their own heart" on public.freedom_wall_reactions;
create policy "People can remove their own heart"
  on public.freedom_wall_reactions
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Realtime ------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['announcements', 'freedom_wall_reactions', 'attendance'] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

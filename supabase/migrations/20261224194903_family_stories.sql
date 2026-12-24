-- Family stories: one signed-in family member owns a family, and sees only that family.
-- Fields follow src/types.ts, so the app can save what it already collects.

create table public.families (
  id uuid primary key default gen_random_uuid(),
  -- One family per account for now. Two devices signing in at once must not create two.
  owner_user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  setup jsonb not null default '{}'::jsonb,
  consent_at timestamptz,
  consent_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consent_is_complete check ((consent_at is null) = (consent_version is null))
);

create table public.sessions (
  -- The app creates the id before it is online, so saving twice never makes a duplicate.
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,80}$'),
  family_id uuid not null references public.families (id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  topics jsonb not null default '[]'::jsonb,
  gaps jsonb not null default '[]'::jsonb,
  errors jsonb not null default '[]'::jsonb,
  summary text not null default '',
  summary_status text not null default 'pending'
    check (summary_status in ('pending', 'loading', 'ready', 'error')),
  audio_path text,
  audio_mime_type text,
  updated_at timestamptz not null default now()
);
create index sessions_family_started_idx on public.sessions (family_id, started_at desc);

create table public.transcript_turns (
  session_id text not null references public.sessions (id) on delete cascade,
  seq integer not null check (seq >= 0),
  speaker_role text not null check (speaker_role in ('interviewer', 'grandparent')),
  text text not null,
  spoken_at text not null,
  is_private boolean not null default false,
  private_reason text,
  primary key (session_id, seq)
);

-- Nothing is reachable without signing in; signed-in users pass the policies below.
revoke all on public.families, public.sessions, public.transcript_turns from anon, authenticated;
grant select, insert, update, delete
  on public.families, public.sessions, public.transcript_turns to authenticated;

alter table public.families enable row level security;
alter table public.sessions enable row level security;
alter table public.transcript_turns enable row level security;

create policy "Owner manages the family" on public.families
  for all to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

create policy "Owner manages the family's sessions" on public.sessions
  for all to authenticated
  using (family_id in (select id from public.families where owner_user_id = (select auth.uid())))
  with check (family_id in (select id from public.families where owner_user_id = (select auth.uid())));

create policy "Owner manages the family's transcripts" on public.transcript_turns
  for all to authenticated
  using (session_id in (
    select s.id from public.sessions s
    join public.families f on f.id = s.family_id
    where f.owner_user_id = (select auth.uid())))
  with check (session_id in (
    select s.id from public.sessions s
    join public.families f on f.id = s.family_id
    where f.owner_user_id = (select auth.uid())));

-- Recordings are private files at <user id>/<session id>.<webm or m4a>. Saving over an earlier
-- snapshot of the same recording needs insert, select and update.
insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false);

create policy "Owner reads own recordings" on storage.objects
  for select to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owner adds own recordings" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owner replaces own recordings" on storage.objects
  for update to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owner deletes own recordings" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = (select auth.uid())::text);

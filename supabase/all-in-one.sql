-- ReelWright: the whole database in one file.
-- GENERATED from supabase/migrations by `npm run db:combine`. Do not edit by hand.
--
-- For a FRESH Supabase project only: paste all of this into the SQL Editor
-- and run it once. It runs as one transaction, so if anything fails,
-- nothing is changed.

begin;

-- ====================================================================
-- 0001_enums_and_helpers.sql
-- ====================================================================

-- 0001: enums (fixed lists) and the shared updated_at trigger function.

-- People
create type public.user_role as enum ('author', 'creator', 'fanvue');
create type public.id_check_status as enum ('not_started', 'pending', 'passed', 'failed');

-- Creative work
create type public.book_status as enum ('draft', 'ready', 'archived');
create type public.persona_kind as enum ('verified_self', 'ai_character');
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.project_kind as enum (
  'trailer', 'short_video', 'image_post', 'carousel', 'thumbnail',
  'feed_post', 'paid_set', 'clip', 'teaser'
);
create type public.project_status as enum ('draft', 'in_progress', 'completed', 'archived');
create type public.aspect_ratio as enum ('16:9', '9:16', '1:1', '4:5');
create type public.scene_status as enum ('draft', 'generating', 'ready', 'failed');
create type public.file_kind as enum (
  'manuscript', 'cover', 'reference_image', 'keyframe', 'video_clip',
  'final_video', 'image', 'audio', 'other'
);
create type public.safety_status as enum ('not_checked', 'passed', 'held', 'blocked');

-- Generation
create type public.workflow_kind as enum ('image', 'video_shot');
create type public.job_kind as enum ('image', 'video_shot', 'assemble');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'failed', 'cancelled');
create type public.gpu_source as enum ('site', 'own_runpod', 'own_pc');
create type public.gpu_provider as enum ('runpod', 'own_pc');
-- Shared by gpu_connections and connected_accounts.
create type public.connection_status as enum ('pending', 'active', 'expired', 'error', 'revoked');

-- Money
create type public.credit_transaction_kind as enum (
  'purchase', 'hold', 'charge', 'release', 'refund', 'grant'
);

-- Publishing
create type public.social_platform as enum (
  'instagram', 'tiktok', 'youtube', 'facebook', 'x', 'fanvue'
);
create type public.post_status as enum ('draft', 'scheduled', 'posting', 'posted', 'failed');

-- Keeps updated_at current. Attached to every table as a trigger.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ====================================================================
-- 0002_profiles.sql
-- ====================================================================

-- 0002: profiles (one row per user) and the admin check used by every policy.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  -- Empty (null) until the user picks a role.
  role public.user_role,
  is_admin boolean not null default false,
  time_zone text not null default 'UTC',
  -- Plain text for now; the plans table arrives in step 7.
  plan text not null default 'free',
  -- Fanvue users only. Only the status is stored, never ID documents.
  age_confirmed boolean not null default false,
  id_check_status public.id_check_status not null default 'not_started',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- True when the signed-in user is an admin. SECURITY DEFINER so that it
-- reads profiles directly and the policies below do not loop back on
-- the profiles table.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

alter table public.profiles enable row level security;

create policy "profiles: read own or admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Users may change only these columns. is_admin, plan and id_check_status
-- are not in the list, so they can change only through server code that
-- uses the service role key. Profiles are created by the sign-up trigger
-- (migration 0005) and removed when the auth user is deleted.
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to authenticated;
grant update (display_name, role, time_zone, age_confirmed)
  on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

-- ====================================================================
-- 0003_creative_work.sql
-- ====================================================================

-- 0003: files, books, characters, personas, projects, scenes.

-- ---------------------------------------------------------------------
-- files: every uploaded or generated file. The file itself will live in
-- Cloudflare R2; only its key is stored here. No Supabase storage buckets.
-- ---------------------------------------------------------------------
create table public.files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.file_kind not null,
  storage_key text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  width integer check (width > 0),
  height integer check (height > 0),
  duration_seconds numeric(10, 3) check (duration_seconds >= 0),
  safety_status public.safety_status not null default 'not_checked',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index files_user_id_idx on public.files (user_id);
create index files_user_id_kind_idx on public.files (user_id, kind);
create index files_safety_status_idx on public.files (safety_status);

create trigger files_set_updated_at
  before update on public.files
  for each row execute function public.set_updated_at();

alter table public.files enable row level security;

create policy "files: read own or admin"
  on public.files for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Read-only for users. Rows are created and removed by server code, which
-- is what issues the storage key and sets safety_status. This stops a user
-- pointing a row at someone else's stored file.
revoke all on table public.files from public, anon, authenticated, service_role;
grant select on table public.files to authenticated;
grant all on table public.files to service_role;

-- True when the id is empty or is one of the signed-in user's own files.
-- Used by policies so a row can only link to files its owner owns.
create function public.owns_file(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.files f
    where f.id = target_id and f.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_file(uuid) from public, anon;
grant execute on function public.owns_file(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- books: an author's book.
-- ---------------------------------------------------------------------
create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  author_name text,
  genre text,
  mood text,
  summary text,
  manuscript_file_id uuid references public.files (id) on delete set null,
  cover_file_id uuid references public.files (id) on delete set null,
  status public.book_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index books_user_id_idx on public.books (user_id);
create index books_user_id_status_idx on public.books (user_id, status);
create index books_manuscript_file_id_idx on public.books (manuscript_file_id);
create index books_cover_file_id_idx on public.books (cover_file_id);

create trigger books_set_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

create function public.owns_book(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.books b
    where b.id = target_id and b.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_book(uuid) from public, anon;
grant execute on function public.owns_book(uuid) to authenticated, service_role;

alter table public.books enable row level security;

create policy "books: read own or admin"
  on public.books for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "books: insert own"
  on public.books for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_file(manuscript_file_id)
    and public.owns_file(cover_file_id)
  );

create policy "books: update own"
  on public.books for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_file(manuscript_file_id)
    and public.owns_file(cover_file_id)
  );

create policy "books: delete own"
  on public.books for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.books from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.books to authenticated;
grant all on table public.books to service_role;

-- ---------------------------------------------------------------------
-- characters: saved characters for the library.
-- ---------------------------------------------------------------------
create table public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid references public.books (id) on delete set null,
  name text not null,
  description text,
  reference_file_id uuid references public.files (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index characters_user_id_idx on public.characters (user_id);
create index characters_book_id_idx on public.characters (book_id);
create index characters_reference_file_id_idx on public.characters (reference_file_id);

create trigger characters_set_updated_at
  before update on public.characters
  for each row execute function public.set_updated_at();

alter table public.characters enable row level security;

create policy "characters: read own or admin"
  on public.characters for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "characters: insert own"
  on public.characters for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_file(reference_file_id)
  );

create policy "characters: update own"
  on public.characters for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_file(reference_file_id)
  );

create policy "characters: delete own"
  on public.characters for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.characters from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.characters to authenticated;
grant all on table public.characters to service_role;

-- ---------------------------------------------------------------------
-- personas: Fanvue personas. approval_status is set by server code only.
-- ---------------------------------------------------------------------
create table public.personas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind public.persona_kind not null,
  look_description text,
  reference_file_id uuid references public.files (id) on delete set null,
  approval_status public.approval_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index personas_user_id_idx on public.personas (user_id);
create index personas_approval_status_idx on public.personas (approval_status);
create index personas_reference_file_id_idx on public.personas (reference_file_id);

create trigger personas_set_updated_at
  before update on public.personas
  for each row execute function public.set_updated_at();

-- If the persona itself is edited, it must be approved again. (An update
-- that sets approval_status in the same statement, i.e. the server
-- approving or rejecting, is left alone.)
create function public.personas_reset_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.approval_status = old.approval_status and (
    new.name is distinct from old.name
    or new.kind is distinct from old.kind
    or new.look_description is distinct from old.look_description
    or new.reference_file_id is distinct from old.reference_file_id
  ) then
    new.approval_status := 'pending';
  end if;
  return new;
end;
$$;

revoke execute on function public.personas_reset_approval() from public, anon, authenticated;

create trigger personas_reset_approval
  before update on public.personas
  for each row execute function public.personas_reset_approval();

create function public.owns_persona(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.personas p
    where p.id = target_id and p.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_persona(uuid) from public, anon;
grant execute on function public.owns_persona(uuid) to authenticated, service_role;

alter table public.personas enable row level security;

create policy "personas: read own or admin"
  on public.personas for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "personas: insert own"
  on public.personas for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_file(reference_file_id)
  );

create policy "personas: update own"
  on public.personas for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_file(reference_file_id)
  );

create policy "personas: delete own"
  on public.personas for delete to authenticated
  using (user_id = (select auth.uid()));

-- Users can write every column except approval_status.
revoke all on table public.personas from public, anon, authenticated, service_role;
grant select, delete on table public.personas to authenticated;
grant insert (id, user_id, name, kind, look_description, reference_file_id)
  on table public.personas to authenticated;
grant update (name, kind, look_description, reference_file_id)
  on table public.personas to authenticated;
grant all on table public.personas to service_role;

-- ---------------------------------------------------------------------
-- projects: one piece of work.
-- ---------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.project_kind not null,
  title text not null,
  status public.project_status not null default 'draft',
  target_length_seconds integer check (target_length_seconds > 0),
  aspect_ratio public.aspect_ratio,
  -- Which step of the creation flow the user is on. Free text for now;
  -- the steps are defined when the flows are built.
  current_step text,
  book_id uuid references public.books (id) on delete set null,
  persona_id uuid references public.personas (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_user_id_idx on public.projects (user_id);
create index projects_user_id_status_idx on public.projects (user_id, status);
create index projects_book_id_idx on public.projects (book_id);
create index projects_persona_id_idx on public.projects (persona_id);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create function public.owns_project(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.projects p
    where p.id = target_id and p.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_project(uuid) from public, anon;
grant execute on function public.owns_project(uuid) to authenticated, service_role;

alter table public.projects enable row level security;

create policy "projects: read own or admin"
  on public.projects for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "projects: insert own"
  on public.projects for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_persona(persona_id)
  );

create policy "projects: update own"
  on public.projects for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_persona(persona_id)
  );

create policy "projects: delete own"
  on public.projects for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.projects from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.projects to authenticated;
grant all on table public.projects to service_role;

-- ---------------------------------------------------------------------
-- scenes: the storyboard rows of a project.
-- ---------------------------------------------------------------------
create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  position integer not null check (position >= 0),
  prompt text,
  voiceover_line text,
  length_seconds numeric(6, 2) check (length_seconds > 0),
  keyframe_file_id uuid references public.files (id) on delete set null,
  video_file_id uuid references public.files (id) on delete set null,
  status public.scene_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index scenes_user_id_idx on public.scenes (user_id);
create index scenes_project_id_position_idx on public.scenes (project_id, position);
create index scenes_status_idx on public.scenes (status);
create index scenes_keyframe_file_id_idx on public.scenes (keyframe_file_id);
create index scenes_video_file_id_idx on public.scenes (video_file_id);

create trigger scenes_set_updated_at
  before update on public.scenes
  for each row execute function public.set_updated_at();

alter table public.scenes enable row level security;

create policy "scenes: read own or admin"
  on public.scenes for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "scenes: insert own"
  on public.scenes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_project(project_id)
    and public.owns_file(keyframe_file_id)
    and public.owns_file(video_file_id)
  );

create policy "scenes: update own"
  on public.scenes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_project(project_id)
    and public.owns_file(keyframe_file_id)
    and public.owns_file(video_file_id)
  );

create policy "scenes: delete own"
  on public.scenes for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.scenes from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.scenes to authenticated;
grant all on table public.scenes to service_role;

-- ====================================================================
-- 0004_generation.sql
-- ====================================================================

-- 0004: workflow_templates, jobs, gpu_connections.

-- ---------------------------------------------------------------------
-- workflow_templates: the ComfyUI workflows the admin uploads.
-- Admins can do everything; nobody else can read them.
-- ---------------------------------------------------------------------
create table public.workflow_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind public.workflow_kind not null,
  version integer not null default 1 check (version > 0),
  workflow jsonb not null,
  input_map jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, version)
);

create index workflow_templates_kind_active_idx
  on public.workflow_templates (kind, is_active);

create trigger workflow_templates_set_updated_at
  before update on public.workflow_templates
  for each row execute function public.set_updated_at();

alter table public.workflow_templates enable row level security;

create policy "workflow_templates: admin everything"
  on public.workflow_templates for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.workflow_templates from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.workflow_templates to authenticated;
grant all on table public.workflow_templates to service_role;

-- ---------------------------------------------------------------------
-- jobs: one generation job. Users can read their own jobs. Everything
-- else (creating, status, cost, GPU seconds, credits) is server code only.
-- ---------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Jobs are kept as a cost record even if the project or scene is deleted.
  project_id uuid references public.projects (id) on delete set null,
  scene_id uuid references public.scenes (id) on delete set null,
  workflow_template_id uuid references public.workflow_templates (id) on delete set null,
  kind public.job_kind not null,
  status public.job_status not null default 'queued',
  gpu_source public.gpu_source not null default 'site',
  priority integer not null default 0,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  -- The values sent into the workflow (prompt, seed, sizes and so on).
  input jsonb not null default '{}'::jsonb,
  -- The file the job produced, once it succeeds.
  output_file_id uuid references public.files (id) on delete set null,
  -- The job's id on the GPU provider (for example the RunPod job id).
  external_id text,
  gpu_seconds numeric(12, 3) not null default 0 check (gpu_seconds >= 0),
  cost_usd numeric(12, 4) not null default 0 check (cost_usd >= 0),
  credits_held bigint not null default 0 check (credits_held >= 0),
  credits_charged bigint not null default 0 check (credits_charged >= 0),
  error_message text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index jobs_user_id_idx on public.jobs (user_id);
create index jobs_user_id_status_idx on public.jobs (user_id, status);
-- For the worker that picks the next queued job.
create index jobs_queue_idx on public.jobs (status, priority desc, created_at);
create index jobs_project_id_idx on public.jobs (project_id);
create index jobs_scene_id_idx on public.jobs (scene_id);
create index jobs_workflow_template_id_idx on public.jobs (workflow_template_id);
create index jobs_output_file_id_idx on public.jobs (output_file_id);

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

alter table public.jobs enable row level security;

create policy "jobs: read own or admin"
  on public.jobs for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.jobs from public, anon, authenticated, service_role;
grant select on table public.jobs to authenticated;
grant all on table public.jobs to service_role;

-- ---------------------------------------------------------------------
-- gpu_connections: a user's own GPU setup. No secrets in this table;
-- the API key lives in gpu_connection_secrets (migration 0007).
-- ---------------------------------------------------------------------
create table public.gpu_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider public.gpu_provider not null,
  status public.connection_status not null default 'pending',
  endpoint_id text,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index gpu_connections_user_id_idx on public.gpu_connections (user_id);
create index gpu_connections_status_idx on public.gpu_connections (status);

create trigger gpu_connections_set_updated_at
  before update on public.gpu_connections
  for each row execute function public.set_updated_at();

alter table public.gpu_connections enable row level security;

create policy "gpu_connections: read own or admin"
  on public.gpu_connections for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "gpu_connections: delete own"
  on public.gpu_connections for delete to authenticated
  using (user_id = (select auth.uid()));

-- Users can see and remove (disconnect) their own connections. Creating
-- and updating is server code only, because it has to store the secret
-- key and check the connection at the same time.
revoke all on table public.gpu_connections from public, anon, authenticated, service_role;
grant select, delete on table public.gpu_connections to authenticated;
grant all on table public.gpu_connections to service_role;

-- ====================================================================
-- 0005_money.sql
-- ====================================================================

-- 0005: credit_wallets, credit_transactions, and the sign-up trigger.
-- Users can read their own wallet and ledger and nothing more. Every
-- change is made by server code using the service role key.

-- ---------------------------------------------------------------------
-- credit_wallets: one per user.
-- balance = all credits the user owns, including held ones.
-- held    = the part of the balance reserved for jobs that are running.
-- Credits available to spend = balance - held.
-- ---------------------------------------------------------------------
create table public.credit_wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  held bigint not null default 0 check (held >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint credit_wallets_held_within_balance check (held <= balance)
);

create trigger credit_wallets_set_updated_at
  before update on public.credit_wallets
  for each row execute function public.set_updated_at();

alter table public.credit_wallets enable row level security;

create policy "credit_wallets: read own or admin"
  on public.credit_wallets for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.credit_wallets from public, anon, authenticated, service_role;
grant select on table public.credit_wallets to authenticated;
grant all on table public.credit_wallets to service_role;

-- ---------------------------------------------------------------------
-- credit_transactions: the ledger. Rows are never edited or deleted:
-- even the service role may only read and add rows.
-- amount is always a positive number of credits; kind says what happened:
--   purchase, grant, refund -> added to balance
--   hold                    -> moved into held
--   release                 -> moved back out of held
--   charge                  -> taken from held and from balance
-- ---------------------------------------------------------------------
create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount > 0),
  kind public.credit_transaction_kind not null,
  job_id uuid references public.jobs (id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index credit_transactions_user_id_created_at_idx
  on public.credit_transactions (user_id, created_at desc);
create index credit_transactions_job_id_idx on public.credit_transactions (job_id);
create index credit_transactions_kind_idx on public.credit_transactions (kind);

create trigger credit_transactions_set_updated_at
  before update on public.credit_transactions
  for each row execute function public.set_updated_at();

alter table public.credit_transactions enable row level security;

create policy "credit_transactions: read own or admin"
  on public.credit_transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.credit_transactions from public, anon, authenticated, service_role;
grant select on table public.credit_transactions to authenticated;
grant select, insert on table public.credit_transactions to service_role;

-- ---------------------------------------------------------------------
-- When a new user signs up, create their profile and credit wallet.
-- ---------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(trim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      ''
    )), 100), '')
  )
  on conflict (id) do nothing;

  insert into public.credit_wallets (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Cover any users who signed up before this migration was run.
insert into public.profiles (id)
select u.id from auth.users u
on conflict (id) do nothing;

insert into public.credit_wallets (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

-- ====================================================================
-- 0006_publishing.sql
-- ====================================================================

-- 0006: connected_accounts and scheduled_posts.

-- ---------------------------------------------------------------------
-- connected_accounts: a user's linked social account. No secrets in this
-- table; login tokens live in connected_account_secrets (migration 0007).
-- ---------------------------------------------------------------------
create table public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform public.social_platform not null,
  handle text not null,
  status public.connection_status not null default 'pending',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform, handle)
);

create index connected_accounts_user_id_idx on public.connected_accounts (user_id);
create index connected_accounts_status_idx on public.connected_accounts (status);

create trigger connected_accounts_set_updated_at
  before update on public.connected_accounts
  for each row execute function public.set_updated_at();

alter table public.connected_accounts enable row level security;

create policy "connected_accounts: read own or admin"
  on public.connected_accounts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "connected_accounts: delete own"
  on public.connected_accounts for delete to authenticated
  using (user_id = (select auth.uid()));

-- Users can see and remove (disconnect) their own accounts. Linking and
-- updating is server code only, because it handles the login tokens.
revoke all on table public.connected_accounts from public, anon, authenticated, service_role;
grant select, delete on table public.connected_accounts to authenticated;
grant all on table public.connected_accounts to service_role;

-- ---------------------------------------------------------------------
-- scheduled_posts: a post to publish.
-- Users write the content and choose draft or scheduled. The server sets
-- posting / posted / failed, safety_status, post_url and error_message.
-- ---------------------------------------------------------------------
create table public.scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid references public.files (id) on delete set null,
  caption text not null default '',
  hashtags text[] not null default '{}',
  platforms public.social_platform[] not null default '{}',
  -- The moment to post, plus the time zone name the user picked it in
  -- (for example Europe/London) so it can be shown back correctly.
  scheduled_at timestamptz,
  time_zone text not null default 'UTC',
  status public.post_status not null default 'draft',
  safety_status public.safety_status not null default 'not_checked',
  post_url text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_posts_needs_time
    check (status = 'draft' or scheduled_at is not null)
);

create index scheduled_posts_user_id_idx on public.scheduled_posts (user_id);
create index scheduled_posts_user_id_status_idx on public.scheduled_posts (user_id, status);
-- For the worker that finds posts that are due.
create index scheduled_posts_due_idx on public.scheduled_posts (status, scheduled_at);
create index scheduled_posts_file_id_idx on public.scheduled_posts (file_id);

create trigger scheduled_posts_set_updated_at
  before update on public.scheduled_posts
  for each row execute function public.set_updated_at();

-- If what will be posted changes, it must be safety-checked again. (An
-- update that sets safety_status in the same statement, i.e. the server
-- recording a check result, is left alone.)
create function public.scheduled_posts_reset_safety()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.safety_status = old.safety_status and (
    new.file_id is distinct from old.file_id
    or new.caption is distinct from old.caption
    or new.hashtags is distinct from old.hashtags
  ) then
    new.safety_status := 'not_checked';
  end if;
  return new;
end;
$$;

revoke execute on function public.scheduled_posts_reset_safety() from public, anon, authenticated;

create trigger scheduled_posts_reset_safety
  before update on public.scheduled_posts
  for each row execute function public.scheduled_posts_reset_safety();

alter table public.scheduled_posts enable row level security;

create policy "scheduled_posts: read own or admin"
  on public.scheduled_posts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "scheduled_posts: insert own"
  on public.scheduled_posts for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled')
    and public.owns_file(file_id)
  );

-- A post can be edited until the server starts posting it, and again if
-- it failed. The user can only leave it as draft or scheduled.
create policy "scheduled_posts: update own"
  on public.scheduled_posts for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled', 'failed')
  )
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled')
    and public.owns_file(file_id)
  );

create policy "scheduled_posts: delete own"
  on public.scheduled_posts for delete to authenticated
  using (user_id = (select auth.uid()) and status <> 'posting');

-- Users can write only the content columns.
revoke all on table public.scheduled_posts from public, anon, authenticated, service_role;
grant select, delete on table public.scheduled_posts to authenticated;
grant insert (id, user_id, file_id, caption, hashtags, platforms, scheduled_at, time_zone, status)
  on table public.scheduled_posts to authenticated;
grant update (file_id, caption, hashtags, platforms, scheduled_at, time_zone, status)
  on table public.scheduled_posts to authenticated;
grant all on table public.scheduled_posts to service_role;

-- ====================================================================
-- 0007_secrets.sql
-- ====================================================================

-- 0007: secrets tables.
-- Row level security is ON and there are NO policies, on purpose, and the
-- browser roles have no access at all. Only server code using the service
-- role key can touch these tables.
-- The values are stored as given for now; encrypting them is step 8.

create table public.gpu_connection_secrets (
  id uuid primary key default gen_random_uuid(),
  gpu_connection_id uuid not null unique
    references public.gpu_connections (id) on delete cascade,
  api_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger gpu_connection_secrets_set_updated_at
  before update on public.gpu_connection_secrets
  for each row execute function public.set_updated_at();

alter table public.gpu_connection_secrets enable row level security;

revoke all on table public.gpu_connection_secrets from public, anon, authenticated, service_role;
grant all on table public.gpu_connection_secrets to service_role;

create table public.connected_account_secrets (
  id uuid primary key default gen_random_uuid(),
  connected_account_id uuid not null unique
    references public.connected_accounts (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger connected_account_secrets_set_updated_at
  before update on public.connected_account_secrets
  for each row execute function public.set_updated_at();

alter table public.connected_account_secrets enable row level security;

revoke all on table public.connected_account_secrets from public, anon, authenticated, service_role;
grant all on table public.connected_account_secrets to service_role;

-- ====================================================================
-- 0008_server_only_role_and_platforms.sql
-- ====================================================================

-- 0008: role and age_confirmed become server-only; age_confirmed_at is
-- added; linkedin and reddit join the social platform list.

-- Users can no longer set or change role or age_confirmed themselves.
-- From the browser they may now update only display_name and time_zone.
-- The role is set once, during onboarding, by server code.
revoke update (role, age_confirmed) on table public.profiles from authenticated;

-- When the user confirmed they are 18 or older (a self-declaration only).
alter table public.profiles add column age_confirmed_at timestamptz;

update public.profiles
set age_confirmed_at = updated_at
where age_confirmed and age_confirmed_at is null;

alter table public.profiles
  add constraint profiles_age_confirmed_has_time
  check (not age_confirmed or age_confirmed_at is not null);

alter type public.social_platform add value if not exists 'linkedin';
alter type public.social_platform add value if not exists 'reddit';

-- ====================================================================
-- 0009_expanded_plan_foundation.sql
-- ====================================================================

-- 0009: database foundation for the expanded ReelWright plan.
--
-- One engine serves authors, content creators and Fanvue creators. Users
-- bring their own RunPod or PC power, locked ComfyUI recipes make the
-- videos, linked story plans carry per-post tracked links and results,
-- and the admin control room, AI helper, direct Help, ideas, safety
-- review, monthly plans and an admin audit record all get tables.
--
-- Compatibility notes:
--   * profiles.role remains the role onboarding and access use today.
--     user_roles is added beside it so a second role can be offered later.
--   * scheduled_posts.platforms/status/post_url remain for compatibility.
--     post_targets is the per-platform source of truth from now on; server
--     code maintains the scheduled_posts summary fields.
--   * Credit tables are intentionally kept in this migration. Monthly
--     subscription tables are added beside them; removing credits is a
--     later, separate decision.
--   * Secret-encryption columns are added, but app code does not encrypt
--     or decrypt yet. Do not store real RunPod keys or social tokens until
--     that server code exists and has been tested.

-- ---------------------------------------------------------------------
-- New fixed lists.
-- ---------------------------------------------------------------------
create type public.story_goal as enum ('book_sales', 'followers', 'paid_fans');
create type public.story_plan_status as enum (
  'draft', 'active', 'paused', 'completed', 'archived'
);
create type public.story_day_status as enum (
  'draft', 'generating', 'ready', 'approved', 'scheduled', 'posted',
  'failed', 'skipped'
);
create type public.tracked_link_status as enum ('active', 'disabled');
create type public.link_event_kind as enum ('click', 'conversion');
create type public.post_target_status as enum (
  'draft', 'scheduled', 'posting', 'posted', 'failed', 'cancelled'
);
create type public.pc_helper_status as enum (
  'pending', 'ready', 'offline', 'error', 'revoked'
);
create type public.help_ticket_kind as enum ('help', 'money', 'other');
create type public.help_ticket_status as enum (
  'open', 'waiting_user', 'waiting_admin', 'resolved', 'closed'
);
create type public.help_priority as enum ('low', 'normal', 'high');
create type public.help_message_author as enum ('user', 'admin', 'system');
create type public.idea_status as enum (
  'open', 'planned', 'building', 'done', 'declined'
);
create type public.ai_helper_purpose as enum (
  'prompt', 'story', 'caption', 'problem', 'other'
);
create type public.ai_helper_message_role as enum ('user', 'assistant', 'system');
create type public.safety_report_status as enum (
  'open', 'reviewing', 'allowed', 'blocked', 'warned', 'closed'
);
create type public.safety_decision as enum (
  'allow', 'block', 'warn', 'close_account', 'no_action'
);
create type public.recipe_status as enum (
  'draft', 'testing', 'live', 'paused', 'retired'
);
create type public.recipe_test_status as enum (
  'running', 'passed', 'failed', 'cancelled'
);
create type public.billing_interval as enum ('month', 'year');
create type public.subscription_status as enum (
  'trialing', 'active', 'past_due', 'cancelled', 'expired', 'incomplete'
);
create type public.payment_status as enum (
  'pending', 'succeeded', 'failed', 'refunded', 'partially_refunded',
  'cancelled'
);
create type public.refund_status as enum (
  'pending', 'succeeded', 'failed', 'cancelled'
);

-- Ownership helpers for tables that did not need one before. As with the
-- existing owns_* functions, null means "no link" and is allowed; the
-- column itself decides whether null is acceptable.
create function public.owns_character(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.characters c
    where c.id = target_id and c.user_id = (select auth.uid())
  );
$$;

create function public.owns_scene(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.scenes s
    where s.id = target_id and s.user_id = (select auth.uid())
  );
$$;

create function public.owns_job(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.jobs j
    where j.id = target_id and j.user_id = (select auth.uid())
  );
$$;

create function public.owns_scheduled_post(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.scheduled_posts p
    where p.id = target_id and p.user_id = (select auth.uid())
  );
$$;

create function public.owns_connected_account(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.connected_accounts a
    where a.id = target_id and a.user_id = (select auth.uid())
  );
$$;

create function public.owns_gpu_connection(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.gpu_connections g
    where g.id = target_id and g.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_character(uuid) from public, anon;
revoke execute on function public.owns_scene(uuid) from public, anon;
revoke execute on function public.owns_job(uuid) from public, anon;
revoke execute on function public.owns_scheduled_post(uuid) from public, anon;
revoke execute on function public.owns_connected_account(uuid) from public, anon;
revoke execute on function public.owns_gpu_connection(uuid) from public, anon;
grant execute on function public.owns_character(uuid) to authenticated, service_role;
grant execute on function public.owns_scene(uuid) to authenticated, service_role;
grant execute on function public.owns_job(uuid) to authenticated, service_role;
grant execute on function public.owns_scheduled_post(uuid) to authenticated, service_role;
grant execute on function public.owns_connected_account(uuid) to authenticated, service_role;
grant execute on function public.owns_gpu_connection(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- user_roles: every role a user holds. profiles.role stays the primary
-- role onboarding/access read today. A trigger mirrors profiles.role into
-- the primary user_roles row, so current onboarding keeps working with no
-- app change. Later, server code can add a second row here, then access
-- code can be taught to read this table before profiles.role is retired.
-- Users never write this table directly: adding a Fanvue role must stay a
-- server decision (age confirmation, approval).
-- ---------------------------------------------------------------------
create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.user_role not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, role)
);

create unique index user_roles_one_primary_idx
  on public.user_roles (user_id) where is_primary;
create index user_roles_role_idx on public.user_roles (role);

create trigger user_roles_set_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

insert into public.user_roles (user_id, role, is_primary)
select p.id, p.role, true
from public.profiles p
where p.role is not null
on conflict (user_id, role) do update set is_primary = true;

create function public.sync_profile_primary_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is null then
    delete from public.user_roles
    where user_id = new.id and is_primary;
  else
    update public.user_roles
    set is_primary = false
    where user_id = new.id and role <> new.role and is_primary;

    insert into public.user_roles (user_id, role, is_primary)
    values (new.id, new.role, true)
    on conflict (user_id, role) do update set is_primary = true;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_profile_primary_role()
  from public, anon, authenticated;

create trigger profiles_sync_primary_role
  after insert or update of role on public.profiles
  for each row execute function public.sync_profile_primary_role();

alter table public.user_roles enable row level security;

create policy "user_roles: read own or admin"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.user_roles from public, anon, authenticated, service_role;
grant select on table public.user_roles to authenticated;
grant all on table public.user_roles to service_role;

-- ---------------------------------------------------------------------
-- Recipes: workflow_templates gain a stable key, a life-cycle status and
-- approval metadata. is_active is kept for compatibility; a live recipe
-- must be active. recipe_test_results records the proof that a locked
-- recipe works before users are given it.
-- ---------------------------------------------------------------------
alter table public.workflow_templates
  add column recipe_key text,
  add column status public.recipe_status not null default 'draft',
  add column model_manifest jsonb not null default '{}'::jsonb,
  add column min_helper_version text,
  add column locked_at timestamptz,
  add column approved_at timestamptz,
  add column approved_by uuid references auth.users (id) on delete set null;

update public.workflow_templates
set recipe_key = name,
    status = case when is_active then 'live'::public.recipe_status
                  else 'draft'::public.recipe_status end
where recipe_key is null;

alter table public.workflow_templates
  add constraint workflow_templates_live_is_active
    check (status <> 'live' or is_active),
  add constraint workflow_templates_recipe_key_not_blank
    check (recipe_key is null or char_length(trim(recipe_key)) > 0);

create unique index workflow_templates_recipe_key_version_idx
  on public.workflow_templates (recipe_key, version)
  where recipe_key is not null;
create index workflow_templates_status_idx
  on public.workflow_templates (status);
create index workflow_templates_approved_by_idx
  on public.workflow_templates (approved_by);

create table public.recipe_test_results (
  id uuid primary key default gen_random_uuid(),
  workflow_template_id uuid not null
    references public.workflow_templates (id) on delete cascade,
  tested_by uuid references auth.users (id) on delete set null,
  status public.recipe_test_status not null default 'running',
  total_videos integer not null default 0 check (total_videos >= 0),
  good_videos integer not null default 0 check (good_videos >= 0),
  failed_videos integer not null default 0 check (failed_videos >= 0),
  average_seconds numeric(12, 3) check (average_seconds >= 0),
  total_cost_usd numeric(12, 4) not null default 0 check (total_cost_usd >= 0),
  notes text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recipe_test_results_counts_fit_total
    check (good_videos + failed_videos <= total_videos),
  constraint recipe_test_results_finished_after_started
    check (finished_at is null or started_at is null or finished_at >= started_at)
);

create index recipe_test_results_template_idx
  on public.recipe_test_results (workflow_template_id, created_at desc);
create index recipe_test_results_tested_by_idx
  on public.recipe_test_results (tested_by);
create index recipe_test_results_status_idx
  on public.recipe_test_results (status);

create trigger recipe_test_results_set_updated_at
  before update on public.recipe_test_results
  for each row execute function public.set_updated_at();

alter table public.recipe_test_results enable row level security;

create policy "recipe_test_results: admin everything"
  on public.recipe_test_results for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.recipe_test_results
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.recipe_test_results
  to authenticated;
grant all on table public.recipe_test_results to service_role;

-- ---------------------------------------------------------------------
-- story_plans and story_days: one linked story (14 days by default) for
-- one audience and goal. The recipe reference/version is set by server
-- code so a story keeps the recipe it started with. Users edit the plan
-- content; status changes are server code, which checks power, safety
-- and plan limits before a story goes active.
-- ---------------------------------------------------------------------
create table public.story_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  audience public.user_role not null,
  goal public.story_goal not null,
  title text not null check (char_length(trim(title)) > 0),
  book_id uuid references public.books (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  persona_id uuid references public.personas (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  workflow_template_id uuid
    references public.workflow_templates (id) on delete set null,
  recipe_version integer check (recipe_version > 0),
  destination_url text check (
    destination_url is null or destination_url ~ '^https?://[^[:space:]]+$'
  ),
  status public.story_plan_status not null default 'draft',
  starts_on date,
  ends_on date,
  planned_days integer not null default 14
    check (planned_days between 1 and 90),
  time_zone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint story_plans_audience_goal_match check (
    (audience = 'author' and goal = 'book_sales')
    or (audience = 'creator' and goal = 'followers')
    or (audience = 'fanvue' and goal = 'paid_fans')
  ),
  constraint story_plans_book_is_author_only
    check (book_id is null or audience = 'author'),
  constraint story_plans_persona_is_fanvue_only
    check (persona_id is null or audience = 'fanvue'),
  constraint story_plans_dates_in_order
    check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create index story_plans_user_id_idx on public.story_plans (user_id);
create index story_plans_user_id_status_idx
  on public.story_plans (user_id, status);
create index story_plans_book_id_idx on public.story_plans (book_id);
create index story_plans_character_id_idx on public.story_plans (character_id);
create index story_plans_persona_id_idx on public.story_plans (persona_id);
create index story_plans_project_id_idx on public.story_plans (project_id);
create index story_plans_workflow_template_id_idx
  on public.story_plans (workflow_template_id);

create trigger story_plans_set_updated_at
  before update on public.story_plans
  for each row execute function public.set_updated_at();

create function public.owns_story_plan(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.story_plans p
    where p.id = target_id and p.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_story_plan(uuid) from public, anon;
grant execute on function public.owns_story_plan(uuid)
  to authenticated, service_role;

alter table public.story_plans enable row level security;

create policy "story_plans: read own or admin"
  on public.story_plans for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "story_plans: insert own"
  on public.story_plans for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_character(character_id)
    and public.owns_persona(persona_id)
    and public.owns_project(project_id)
  );

create policy "story_plans: update own"
  on public.story_plans for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_book(book_id)
    and public.owns_character(character_id)
    and public.owns_persona(persona_id)
    and public.owns_project(project_id)
  );

create policy "story_plans: delete own"
  on public.story_plans for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.story_plans from public, anon, authenticated, service_role;
grant select, delete on table public.story_plans to authenticated;
grant insert (
  id, user_id, audience, goal, title, book_id, character_id, persona_id,
  project_id, destination_url, starts_on, ends_on, planned_days, time_zone
) on table public.story_plans to authenticated;
grant update (
  title, book_id, character_id, persona_id, project_id, destination_url,
  starts_on, ends_on, planned_days, time_zone
) on table public.story_plans to authenticated;
grant all on table public.story_plans to service_role;

create table public.story_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  story_plan_id uuid not null
    references public.story_plans (id) on delete cascade,
  day_number integer not null check (day_number between 1 and 90),
  scheduled_for date,
  title text,
  scene_prompt text,
  voiceover_line text,
  hook text,
  caption text not null default '',
  hashtags text[] not null default '{}',
  status public.story_day_status not null default 'draft',
  project_id uuid references public.projects (id) on delete set null,
  scene_id uuid references public.scenes (id) on delete set null,
  file_id uuid references public.files (id) on delete set null,
  scheduled_post_id uuid
    references public.scheduled_posts (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (story_plan_id, day_number)
);

create index story_days_user_id_idx on public.story_days (user_id);
create index story_days_plan_day_idx
  on public.story_days (story_plan_id, day_number);
create index story_days_user_id_status_idx
  on public.story_days (user_id, status);
create index story_days_project_id_idx on public.story_days (project_id);
create index story_days_scene_id_idx on public.story_days (scene_id);
create index story_days_file_id_idx on public.story_days (file_id);
create index story_days_scheduled_post_id_idx
  on public.story_days (scheduled_post_id);

create trigger story_days_set_updated_at
  before update on public.story_days
  for each row execute function public.set_updated_at();

create function public.owns_story_day(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.story_days d
    where d.id = target_id and d.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_story_day(uuid) from public, anon;
grant execute on function public.owns_story_day(uuid)
  to authenticated, service_role;

alter table public.story_days enable row level security;

create policy "story_days: read own or admin"
  on public.story_days for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "story_days: insert own"
  on public.story_days for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_story_plan(story_plan_id)
    and public.owns_project(project_id)
    and public.owns_scene(scene_id)
  );

create policy "story_days: update own"
  on public.story_days for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_story_plan(story_plan_id)
    and public.owns_project(project_id)
    and public.owns_scene(scene_id)
  );

create policy "story_days: delete own"
  on public.story_days for delete to authenticated
  using (user_id = (select auth.uid()));

-- Users write the day's words. Status, approval, the produced file and
-- the linked post are set by server code as generation/posting happens.
revoke all on table public.story_days from public, anon, authenticated, service_role;
grant select, delete on table public.story_days to authenticated;
grant insert (
  id, user_id, story_plan_id, day_number, scheduled_for, title,
  scene_prompt, voiceover_line, hook, caption, hashtags, project_id,
  scene_id
) on table public.story_days to authenticated;
grant update (
  story_plan_id, day_number, scheduled_for, title, scene_prompt,
  voiceover_line, hook, caption, hashtags, project_id, scene_id
) on table public.story_days to authenticated;
grant all on table public.story_days to service_role;

-- ---------------------------------------------------------------------
-- pc_helpers: one row per linked PC running the ReelWright Helper app.
-- Status/readiness only; no pairing tokens or other secrets live here.
-- Pairing and heartbeat updates are server code. Users can rename or
-- remove (disconnect) their own helper.
-- ---------------------------------------------------------------------
create table public.pc_helpers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  gpu_connection_id uuid references public.gpu_connections (id)
    on delete set null,
  name text not null check (char_length(trim(name)) > 0),
  app_version text,
  operating_system text,
  comfyui_version text,
  recipe_version integer check (recipe_version > 0),
  status public.pc_helper_status not null default 'pending',
  is_ready boolean not null default false,
  gpu_name text,
  gpu_vram_mb integer check (gpu_vram_mb > 0),
  last_seen_at timestamptz,
  paired_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pc_helpers_ready_means_ready_status
    check (not is_ready or status = 'ready'),
  constraint pc_helpers_revoked_has_time
    check (status <> 'revoked' or revoked_at is not null)
);

create index pc_helpers_user_id_idx on public.pc_helpers (user_id);
create index pc_helpers_user_id_status_idx
  on public.pc_helpers (user_id, status);
create unique index pc_helpers_gpu_connection_idx
  on public.pc_helpers (gpu_connection_id)
  where gpu_connection_id is not null;
create index pc_helpers_last_seen_at_idx on public.pc_helpers (last_seen_at);

create trigger pc_helpers_set_updated_at
  before update on public.pc_helpers
  for each row execute function public.set_updated_at();

create function public.owns_pc_helper(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.pc_helpers h
    where h.id = target_id and h.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_pc_helper(uuid) from public, anon;
grant execute on function public.owns_pc_helper(uuid)
  to authenticated, service_role;

alter table public.pc_helpers enable row level security;

create policy "pc_helpers: read own or admin"
  on public.pc_helpers for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "pc_helpers: update own"
  on public.pc_helpers for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "pc_helpers: delete own"
  on public.pc_helpers for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.pc_helpers from public, anon, authenticated, service_role;
grant select, delete on table public.pc_helpers to authenticated;
grant update (name) on table public.pc_helpers to authenticated;
grant all on table public.pc_helpers to service_role;

-- A friendly label for a RunPod/PC connection in the admin room and the
-- "Connect your power" page. Secrets stay in gpu_connection_secrets.
alter table public.gpu_connections add column display_name text;

-- Social accounts record which permissions were granted, so the admin
-- room can explain why posting is or is not allowed. Tokens stay in
-- connected_account_secrets.
alter table public.connected_accounts
  add column scopes text[] not null default '{}';

-- ---------------------------------------------------------------------
-- Job safety: a worker claims a job by taking a lease (owner + expiry).
-- If the worker dies, the lease expires and another worker may retry.
-- The idempotency key stops the same request creating two jobs. The
-- recipe version and workflow snapshot freeze what the job was asked to
-- run, even if the template is edited later. attempt_count, started_at,
-- finished_at and error_message already exist; error_code is the plain,
-- stable reason shown to users and grouped in the admin room.
-- ---------------------------------------------------------------------
alter table public.jobs
  add column story_day_id uuid references public.story_days (id)
    on delete set null,
  add column pc_helper_id uuid references public.pc_helpers (id)
    on delete set null,
  add column gpu_connection_id uuid references public.gpu_connections (id)
    on delete set null,
  add column max_attempts integer not null default 3
    check (max_attempts between 1 and 20),
  add column lease_owner text,
  add column lease_expires_at timestamptz,
  add column idempotency_key text check (
    idempotency_key is null
    or char_length(idempotency_key) between 8 and 200
  ),
  add column error_code text check (
    error_code is null or error_code ~ '^[a-z][a-z0-9_]{1,63}$'
  ),
  add column recipe_version integer check (recipe_version > 0),
  add column workflow_snapshot jsonb not null default '{}'::jsonb;

-- Keep any pre-existing job that already tried more than the new default.
update public.jobs
set max_attempts = greatest(max_attempts, attempt_count)
where attempt_count > max_attempts;

alter table public.jobs
  add constraint jobs_attempts_within_max
    check (attempt_count <= max_attempts),
  add constraint jobs_lease_owner_and_expiry_together check (
    (lease_owner is null and lease_expires_at is null)
    or (lease_owner is not null and lease_expires_at is not null)
  ),
  add constraint jobs_finished_after_started check (
    finished_at is null or started_at is null or finished_at >= started_at
  );

create unique index jobs_user_idempotency_idx
  on public.jobs (user_id, idempotency_key)
  where idempotency_key is not null;
create index jobs_lease_expiry_idx
  on public.jobs (status, lease_expires_at)
  where lease_expires_at is not null;
create index jobs_story_day_id_idx on public.jobs (story_day_id);
create index jobs_pc_helper_id_idx on public.jobs (pc_helper_id);
create index jobs_gpu_connection_id_idx on public.jobs (gpu_connection_id);
create index jobs_error_code_idx on public.jobs (error_code)
  where error_code is not null;

-- ---------------------------------------------------------------------
-- tracked_links and link_clicks: each post can carry its own short link
-- so clicks (and later conversions such as a sale or a new paid fan) can
-- be credited to that post. Click rows deliberately store no raw IP
-- address: only the referring host, a coarse browser family and an
-- optional two-letter country code. Counters on tracked_links are kept
-- by trigger so results pages do not have to count click rows.
-- Server code creates links and records events; users read their own
-- results and may disable a link.
-- ---------------------------------------------------------------------
create table public.tracked_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{6,64}$'),
  destination_url text not null check (
    destination_url ~ '^https?://[^[:space:]]+$'
  ),
  status public.tracked_link_status not null default 'active',
  story_plan_id uuid references public.story_plans (id) on delete set null,
  story_day_id uuid references public.story_days (id) on delete set null,
  scheduled_post_id uuid
    references public.scheduled_posts (id) on delete set null,
  click_count bigint not null default 0 check (click_count >= 0),
  conversion_count bigint not null default 0 check (conversion_count >= 0),
  last_clicked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tracked_links_user_id_idx on public.tracked_links (user_id);
create index tracked_links_user_id_status_idx
  on public.tracked_links (user_id, status);
create index tracked_links_story_plan_id_idx
  on public.tracked_links (story_plan_id);
create index tracked_links_story_day_id_idx
  on public.tracked_links (story_day_id);
create index tracked_links_scheduled_post_id_idx
  on public.tracked_links (scheduled_post_id);

create trigger tracked_links_set_updated_at
  before update on public.tracked_links
  for each row execute function public.set_updated_at();

alter table public.tracked_links enable row level security;

create policy "tracked_links: read own or admin"
  on public.tracked_links for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "tracked_links: update own"
  on public.tracked_links for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on table public.tracked_links
  from public, anon, authenticated, service_role;
grant select on table public.tracked_links to authenticated;
grant update (status) on table public.tracked_links to authenticated;
grant all on table public.tracked_links to service_role;

create table public.link_clicks (
  id uuid primary key default gen_random_uuid(),
  tracked_link_id uuid not null
    references public.tracked_links (id) on delete cascade,
  -- The link owner's id, copied here so results queries and row level
  -- security do not need a join. Server code sets it from the link.
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.link_event_kind not null default 'click',
  clicked_at timestamptz not null default now(),
  referrer_host text check (
    referrer_host is null or char_length(referrer_host) <= 255
  ),
  user_agent_family text check (
    user_agent_family is null or char_length(user_agent_family) <= 80
  ),
  country_code text check (
    country_code is null or country_code ~ '^[A-Z]{2}$'
  ),
  is_bot boolean not null default false,
  conversion_value numeric(12, 2) check (conversion_value >= 0),
  conversion_currency text check (
    conversion_currency is null or conversion_currency ~ '^[A-Z]{3}$'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint link_clicks_conversion_value_has_currency check (
    (conversion_value is null and conversion_currency is null)
    or (conversion_value is not null and conversion_currency is not null)
  ),
  constraint link_clicks_value_only_for_conversions
    check (kind = 'conversion' or conversion_value is null)
);

create index link_clicks_tracked_link_time_idx
  on public.link_clicks (tracked_link_id, clicked_at desc);
create index link_clicks_user_id_time_idx
  on public.link_clicks (user_id, clicked_at desc);
create index link_clicks_kind_time_idx
  on public.link_clicks (kind, clicked_at desc);

create trigger link_clicks_set_updated_at
  before update on public.link_clicks
  for each row execute function public.set_updated_at();

create function public.link_clicks_update_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tracked_links
  set click_count = click_count + case when new.kind = 'click' then 1 else 0 end,
      conversion_count = conversion_count
        + case when new.kind = 'conversion' then 1 else 0 end,
      last_clicked_at = greatest(
        coalesce(last_clicked_at, new.clicked_at), new.clicked_at
      )
  where id = new.tracked_link_id;
  return new;
end;
$$;

revoke execute on function public.link_clicks_update_counters()
  from public, anon, authenticated;

create trigger link_clicks_update_counters
  after insert on public.link_clicks
  for each row execute function public.link_clicks_update_counters();

alter table public.link_clicks enable row level security;

create policy "link_clicks: read own or admin"
  on public.link_clicks for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.link_clicks
  from public, anon, authenticated, service_role;
grant select on table public.link_clicks to authenticated;
-- Server code records events and may delete old rows for retention.
grant select, insert, delete on table public.link_clicks to service_role;

-- A post and a story day can point at the link they carry.
alter table public.scheduled_posts
  add column story_day_id uuid references public.story_days (id)
    on delete set null,
  add column tracked_link_id uuid references public.tracked_links (id)
    on delete set null;

create index scheduled_posts_story_day_id_idx
  on public.scheduled_posts (story_day_id);
create index scheduled_posts_tracked_link_id_idx
  on public.scheduled_posts (tracked_link_id);

alter table public.story_days
  add column tracked_link_id uuid references public.tracked_links (id)
    on delete set null;

create index story_days_tracked_link_id_idx
  on public.story_days (tracked_link_id);

-- ---------------------------------------------------------------------
-- post_targets: one row per place a post goes (TikTok, Instagram,
-- Fanvue, ...), each with its own status, time, live link, error,
-- attempts, lease and idempotency key. This is what stops a Fanvue post
-- going to a public app by mistake and lets one platform fail while
-- another succeeds. scheduled_posts stays as the content/summary row.
-- ---------------------------------------------------------------------
create table public.post_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scheduled_post_id uuid not null
    references public.scheduled_posts (id) on delete cascade,
  connected_account_id uuid
    references public.connected_accounts (id) on delete set null,
  platform public.social_platform not null,
  status public.post_target_status not null default 'draft',
  scheduled_at timestamptz,
  posted_at timestamptz,
  post_url text check (
    post_url is null or post_url ~ '^https?://[^[:space:]]+$'
  ),
  external_post_id text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3
    check (max_attempts between 1 and 20),
  lease_owner text,
  lease_expires_at timestamptz,
  idempotency_key text not null check (
    char_length(idempotency_key) between 8 and 200
  ),
  error_code text check (
    error_code is null or error_code ~ '^[a-z][a-z0-9_]{1,63}$'
  ),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint post_targets_attempts_within_max
    check (attempt_count <= max_attempts),
  constraint post_targets_lease_owner_and_expiry_together check (
    (lease_owner is null and lease_expires_at is null)
    or (lease_owner is not null and lease_expires_at is not null)
  ),
  constraint post_targets_scheduled_needs_time
    check (status <> 'scheduled' or scheduled_at is not null),
  constraint post_targets_posted_needs_time
    check (status <> 'posted' or posted_at is not null)
);

create index post_targets_user_id_idx on public.post_targets (user_id);
create index post_targets_user_id_status_idx
  on public.post_targets (user_id, status);
create index post_targets_scheduled_post_id_idx
  on public.post_targets (scheduled_post_id);
create index post_targets_connected_account_id_idx
  on public.post_targets (connected_account_id);
create index post_targets_due_idx
  on public.post_targets (status, scheduled_at);
create index post_targets_lease_expiry_idx
  on public.post_targets (status, lease_expires_at)
  where lease_expires_at is not null;
create unique index post_targets_user_idempotency_idx
  on public.post_targets (user_id, idempotency_key);
-- One target per linked account per post, and one manual target per
-- platform per post when no account is linked.
create unique index post_targets_post_account_idx
  on public.post_targets (scheduled_post_id, connected_account_id)
  where connected_account_id is not null;
create unique index post_targets_post_platform_manual_idx
  on public.post_targets (scheduled_post_id, platform)
  where connected_account_id is null;

create trigger post_targets_set_updated_at
  before update on public.post_targets
  for each row execute function public.set_updated_at();

-- True when the account is empty, or is the signed-in user's account on
-- the same platform as the target. Stops a TikTok target pointing at an
-- Instagram account.
create function public.owns_connected_account_for_platform(
  target_id uuid,
  target_platform public.social_platform
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.connected_accounts a
    where a.id = target_id
      and a.user_id = (select auth.uid())
      and a.platform = target_platform
  );
$$;

revoke execute on function public.owns_connected_account_for_platform(
  uuid, public.social_platform
) from public, anon;
grant execute on function public.owns_connected_account_for_platform(
  uuid, public.social_platform
) to authenticated, service_role;

alter table public.post_targets enable row level security;

create policy "post_targets: read own or admin"
  on public.post_targets for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "post_targets: insert own"
  on public.post_targets for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled')
    and public.owns_scheduled_post(scheduled_post_id)
    and public.owns_connected_account_for_platform(
      connected_account_id, platform
    )
  );

create policy "post_targets: update own"
  on public.post_targets for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled', 'failed')
  )
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'scheduled', 'cancelled')
    and public.owns_scheduled_post(scheduled_post_id)
    and public.owns_connected_account_for_platform(
      connected_account_id, platform
    )
  );

create policy "post_targets: delete own"
  on public.post_targets for delete to authenticated
  using (user_id = (select auth.uid()) and status <> 'posting');

revoke all on table public.post_targets
  from public, anon, authenticated, service_role;
grant select, delete on table public.post_targets to authenticated;
grant insert (
  id, user_id, scheduled_post_id, connected_account_id, platform, status,
  scheduled_at, idempotency_key
) on table public.post_targets to authenticated;
grant update (
  scheduled_post_id, connected_account_id, platform, status, scheduled_at
) on table public.post_targets to authenticated;
grant all on table public.post_targets to service_role;

-- Backfill one target per platform already listed on scheduled_posts.
-- The old single post_url/error only clearly belongs to a platform when
-- there was exactly one, so it is copied only in that case.
insert into public.post_targets (
  user_id, scheduled_post_id, platform, status, scheduled_at, posted_at,
  post_url, attempt_count, idempotency_key, error_message
)
select
  p.user_id,
  p.id,
  platform,
  case p.status
    when 'draft' then 'draft'::public.post_target_status
    when 'scheduled' then 'scheduled'::public.post_target_status
    when 'posting' then 'posting'::public.post_target_status
    when 'posted' then 'posted'::public.post_target_status
    when 'failed' then 'failed'::public.post_target_status
  end,
  p.scheduled_at,
  case when p.status = 'posted' then coalesce(p.scheduled_at, p.updated_at) end,
  case when cardinality(p.platforms) = 1 then p.post_url end,
  case when p.status in ('posted', 'failed', 'posting') then 1 else 0 end,
  'backfill:' || p.id::text || ':' || platform::text,
  case when cardinality(p.platforms) = 1 then p.error_message end
from public.scheduled_posts p
cross join lateral unnest(p.platforms) as platform
on conflict (user_id, idempotency_key) do nothing;

-- A tracked link can also point at the exact platform target it rode on.
alter table public.tracked_links
  add column post_target_id uuid references public.post_targets (id)
    on delete set null;

create index tracked_links_post_target_id_idx
  on public.tracked_links (post_target_id);

-- ---------------------------------------------------------------------
-- Direct Help: users contact the owner about problems and money issues.
-- The ticket can carry the page and the failed job/story/post it is
-- about, plus whether their RunPod/PC power was ready, so the owner does
-- not have to ask. Messages are immutable; internal notes are admin-only.
-- ---------------------------------------------------------------------
create table public.help_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.help_ticket_kind not null default 'help',
  subject text not null check (char_length(trim(subject)) between 1 and 200),
  status public.help_ticket_status not null default 'open',
  priority public.help_priority not null default 'normal',
  page_path text check (
    page_path is null or (page_path like '/%' and char_length(page_path) <= 500)
  ),
  job_id uuid references public.jobs (id) on delete set null,
  story_plan_id uuid references public.story_plans (id) on delete set null,
  scheduled_post_id uuid
    references public.scheduled_posts (id) on delete set null,
  power_source public.gpu_source,
  power_ready boolean,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint help_tickets_resolved_has_time
    check (status <> 'resolved' or resolved_at is not null)
);

create index help_tickets_user_id_idx on public.help_tickets (user_id);
create index help_tickets_status_priority_idx
  on public.help_tickets (status, priority, created_at);
create index help_tickets_job_id_idx on public.help_tickets (job_id);
create index help_tickets_story_plan_id_idx
  on public.help_tickets (story_plan_id);
create index help_tickets_scheduled_post_id_idx
  on public.help_tickets (scheduled_post_id);

create trigger help_tickets_set_updated_at
  before update on public.help_tickets
  for each row execute function public.set_updated_at();

create function public.owns_help_ticket(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.help_tickets t
    where t.id = target_id and t.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_help_ticket(uuid) from public, anon;
grant execute on function public.owns_help_ticket(uuid)
  to authenticated, service_role;

alter table public.help_tickets enable row level security;

create policy "help_tickets: read own or admin"
  on public.help_tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "help_tickets: insert own"
  on public.help_tickets for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_job(job_id)
    and public.owns_story_plan(story_plan_id)
    and public.owns_scheduled_post(scheduled_post_id)
  );

-- Users may reopen or close their own ticket; admins may set any status.
-- Priority is not in the browser column grant below, so only server code
-- can change it and a user cannot raise their own ticket's priority.
create policy "help_tickets: update own or admin"
  on public.help_tickets for update to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()))
  with check (
    (select public.is_admin())
    or (
      user_id = (select auth.uid())
      and status in ('open', 'resolved', 'closed')
    )
  );

revoke all on table public.help_tickets
  from public, anon, authenticated, service_role;
grant select on table public.help_tickets to authenticated;
grant insert (
  id, user_id, kind, subject, page_path, job_id, story_plan_id,
  scheduled_post_id, power_source, power_ready
) on table public.help_tickets to authenticated;
grant update (status, resolved_at)
  on table public.help_tickets to authenticated;
grant all on table public.help_tickets to service_role;

create table public.help_messages (
  id uuid primary key default gen_random_uuid(),
  help_ticket_id uuid not null
    references public.help_tickets (id) on delete cascade,
  author_user_id uuid references auth.users (id) on delete set null,
  author_kind public.help_message_author not null,
  body text not null check (char_length(trim(body)) between 1 and 10000),
  is_internal_note boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint help_messages_internal_notes_are_admin
    check (not is_internal_note or author_kind = 'admin')
);

create index help_messages_ticket_time_idx
  on public.help_messages (help_ticket_id, created_at);
create index help_messages_author_user_id_idx
  on public.help_messages (author_user_id);

create trigger help_messages_set_updated_at
  before update on public.help_messages
  for each row execute function public.set_updated_at();

alter table public.help_messages enable row level security;

create policy "help_messages: read ticket or admin"
  on public.help_messages for select to authenticated
  using (
    (select public.is_admin())
    or (public.owns_help_ticket(help_ticket_id) and not is_internal_note)
  );

create policy "help_messages: insert own or admin"
  on public.help_messages for insert to authenticated
  with check (
    (
      author_kind = 'user'
      and author_user_id = (select auth.uid())
      and not is_internal_note
      and public.owns_help_ticket(help_ticket_id)
    )
    or (
      author_kind = 'admin'
      and author_user_id = (select auth.uid())
      and (select public.is_admin())
    )
  );

revoke all on table public.help_messages
  from public, anon, authenticated, service_role;
grant select on table public.help_messages to authenticated;
grant insert (
  id, help_ticket_id, author_user_id, author_kind, body, is_internal_note
) on table public.help_messages to authenticated;
grant all on table public.help_messages to service_role;

-- ---------------------------------------------------------------------
-- Ideas and votes: users suggest improvements and vote, so the owner
-- builds what people ask for. Status and the cached vote count are
-- server/admin controlled; the count is kept by trigger.
-- ---------------------------------------------------------------------
create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  audience public.user_role,
  title text not null check (char_length(trim(title)) between 1 and 200),
  body text not null default '' check (char_length(body) <= 10000),
  status public.idea_status not null default 'open',
  vote_count integer not null default 0 check (vote_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ideas_user_id_idx on public.ideas (user_id);
create index ideas_status_votes_idx
  on public.ideas (status, vote_count desc, created_at desc);
create index ideas_audience_idx on public.ideas (audience);

create trigger ideas_set_updated_at
  before update on public.ideas
  for each row execute function public.set_updated_at();

alter table public.ideas enable row level security;

-- Signed-in users can browse ideas. Signed-out visitors cannot.
create policy "ideas: read signed in"
  on public.ideas for select to authenticated
  using (true);

create policy "ideas: insert own"
  on public.ideas for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "ideas: update own while open"
  on public.ideas for update to authenticated
  using (user_id = (select auth.uid()) and status = 'open')
  with check (user_id = (select auth.uid()));

create policy "ideas: delete own while open"
  on public.ideas for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'open');

revoke all on table public.ideas from public, anon, authenticated, service_role;
grant select, delete on table public.ideas to authenticated;
grant insert (id, user_id, audience, title, body)
  on table public.ideas to authenticated;
grant update (audience, title, body) on table public.ideas to authenticated;
grant all on table public.ideas to service_role;

create table public.idea_votes (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

create index idea_votes_user_id_idx on public.idea_votes (user_id);

create trigger idea_votes_set_updated_at
  before update on public.idea_votes
  for each row execute function public.set_updated_at();

create function public.idea_votes_update_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.ideas set vote_count = vote_count + 1 where id = new.idea_id;
    return new;
  else
    update public.ideas
    set vote_count = greatest(vote_count - 1, 0)
    where id = old.idea_id;
    return old;
  end if;
end;
$$;

revoke execute on function public.idea_votes_update_count()
  from public, anon, authenticated;

create trigger idea_votes_update_count
  after insert or delete on public.idea_votes
  for each row execute function public.idea_votes_update_count();

alter table public.idea_votes enable row level security;

create policy "idea_votes: read own or admin"
  on public.idea_votes for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "idea_votes: insert own"
  on public.idea_votes for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "idea_votes: delete own"
  on public.idea_votes for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.idea_votes
  from public, anon, authenticated, service_role;
grant select, delete on table public.idea_votes to authenticated;
grant insert (idea_id, user_id) on table public.idea_votes to authenticated;
grant all on table public.idea_votes to service_role;

-- ---------------------------------------------------------------------
-- AI helper: chats and messages, plus one usage row per user per day so
-- plan limits can be enforced and helper cost watched. Deleting a chat
-- deletes its messages, but usage rows stay: deleting chats must not
-- reset the daily limit. Assistant messages, model names, token counts
-- and cost are server-written.
-- ---------------------------------------------------------------------
create table public.ai_helper_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose public.ai_helper_purpose not null default 'other',
  title text check (title is null or char_length(title) <= 200),
  story_plan_id uuid references public.story_plans (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_helper_chats_user_id_idx on public.ai_helper_chats (user_id);
create index ai_helper_chats_user_id_updated_idx
  on public.ai_helper_chats (user_id, updated_at desc);
create index ai_helper_chats_story_plan_id_idx
  on public.ai_helper_chats (story_plan_id);
create index ai_helper_chats_job_id_idx on public.ai_helper_chats (job_id);

create trigger ai_helper_chats_set_updated_at
  before update on public.ai_helper_chats
  for each row execute function public.set_updated_at();

create function public.owns_ai_helper_chat(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.ai_helper_chats c
    where c.id = target_id and c.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_ai_helper_chat(uuid) from public, anon;
grant execute on function public.owns_ai_helper_chat(uuid)
  to authenticated, service_role;

alter table public.ai_helper_chats enable row level security;

create policy "ai_helper_chats: read own or admin"
  on public.ai_helper_chats for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "ai_helper_chats: insert own"
  on public.ai_helper_chats for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_story_plan(story_plan_id)
    and public.owns_job(job_id)
  );

create policy "ai_helper_chats: update own"
  on public.ai_helper_chats for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_story_plan(story_plan_id)
    and public.owns_job(job_id)
  );

create policy "ai_helper_chats: delete own"
  on public.ai_helper_chats for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.ai_helper_chats
  from public, anon, authenticated, service_role;
grant select, delete on table public.ai_helper_chats to authenticated;
grant insert (id, user_id, purpose, title, story_plan_id, job_id)
  on table public.ai_helper_chats to authenticated;
grant update (purpose, title, story_plan_id, job_id)
  on table public.ai_helper_chats to authenticated;
grant all on table public.ai_helper_chats to service_role;

create table public.ai_helper_messages (
  id uuid primary key default gen_random_uuid(),
  ai_helper_chat_id uuid not null
    references public.ai_helper_chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.ai_helper_message_role not null,
  body text not null check (char_length(trim(body)) between 1 and 20000),
  model text,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_helper_messages_chat_time_idx
  on public.ai_helper_messages (ai_helper_chat_id, created_at);
create index ai_helper_messages_user_id_time_idx
  on public.ai_helper_messages (user_id, created_at desc);

create trigger ai_helper_messages_set_updated_at
  before update on public.ai_helper_messages
  for each row execute function public.set_updated_at();

alter table public.ai_helper_messages enable row level security;

create policy "ai_helper_messages: read own or admin"
  on public.ai_helper_messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- From the browser a user may add only their own words to their own
-- chat. Assistant replies are written by server code.
create policy "ai_helper_messages: insert own words"
  on public.ai_helper_messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'user'
    and public.owns_ai_helper_chat(ai_helper_chat_id)
  );

create policy "ai_helper_messages: delete own"
  on public.ai_helper_messages for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.ai_helper_messages
  from public, anon, authenticated, service_role;
grant select, delete on table public.ai_helper_messages to authenticated;
grant insert (id, ai_helper_chat_id, user_id, role, body)
  on table public.ai_helper_messages to authenticated;
grant all on table public.ai_helper_messages to service_role;

create table public.ai_helper_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  chat_count integer not null default 0 check (chat_count >= 0),
  user_message_count integer not null default 0
    check (user_message_count >= 0),
  assistant_message_count integer not null default 0
    check (assistant_message_count >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

create index ai_helper_usage_daily_date_idx
  on public.ai_helper_usage_daily (usage_date);

create trigger ai_helper_usage_daily_set_updated_at
  before update on public.ai_helper_usage_daily
  for each row execute function public.set_updated_at();

-- Usage is counted in UTC days. If a plan limit should follow the user's
-- own time zone, server code must check that before accepting a message;
-- this table remains the cost record either way.
create function public.ai_helper_count_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_helper_usage_daily (user_id, usage_date, chat_count)
  values (new.user_id, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, usage_date) do update
    set chat_count = public.ai_helper_usage_daily.chat_count + 1;
  return new;
end;
$$;

revoke execute on function public.ai_helper_count_chat()
  from public, anon, authenticated;

create trigger ai_helper_count_chat
  after insert on public.ai_helper_chats
  for each row execute function public.ai_helper_count_chat();

create function public.ai_helper_count_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_helper_usage_daily (
    user_id, usage_date, user_message_count, assistant_message_count,
    input_tokens, output_tokens, cost_usd
  )
  values (
    new.user_id,
    (now() at time zone 'utc')::date,
    case when new.role = 'user' then 1 else 0 end,
    case when new.role = 'assistant' then 1 else 0 end,
    new.input_tokens,
    new.output_tokens,
    new.cost_usd
  )
  on conflict (user_id, usage_date) do update set
    user_message_count = public.ai_helper_usage_daily.user_message_count
      + excluded.user_message_count,
    assistant_message_count =
      public.ai_helper_usage_daily.assistant_message_count
      + excluded.assistant_message_count,
    input_tokens = public.ai_helper_usage_daily.input_tokens
      + excluded.input_tokens,
    output_tokens = public.ai_helper_usage_daily.output_tokens
      + excluded.output_tokens,
    cost_usd = public.ai_helper_usage_daily.cost_usd + excluded.cost_usd;

  update public.ai_helper_chats
  set last_message_at = new.created_at
  where id = new.ai_helper_chat_id;

  return new;
end;
$$;

revoke execute on function public.ai_helper_count_message()
  from public, anon, authenticated;

create trigger ai_helper_count_message
  after insert on public.ai_helper_messages
  for each row execute function public.ai_helper_count_message();

alter table public.ai_helper_usage_daily enable row level security;

create policy "ai_helper_usage_daily: read own or admin"
  on public.ai_helper_usage_daily for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.ai_helper_usage_daily
  from public, anon, authenticated, service_role;
grant select on table public.ai_helper_usage_daily to authenticated;
grant all on table public.ai_helper_usage_daily to service_role;

-- ---------------------------------------------------------------------
-- safety_reports: flagged or reported content and the moderation
-- decision. Reporters can read their own reports; the subject of a
-- report does not get to read it. Decisions are admin/server only.
-- ---------------------------------------------------------------------
create table public.safety_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references auth.users (id) on delete set null,
  subject_user_id uuid references auth.users (id) on delete set null,
  file_id uuid references public.files (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  persona_id uuid references public.personas (id) on delete set null,
  scheduled_post_id uuid
    references public.scheduled_posts (id) on delete set null,
  post_target_id uuid references public.post_targets (id) on delete set null,
  reason_code text not null check (reason_code ~ '^[a-z][a-z0-9_]{1,63}$'),
  details text check (details is null or char_length(details) <= 5000),
  status public.safety_report_status not null default 'open',
  decision public.safety_decision,
  decision_note text check (
    decision_note is null or char_length(decision_note) <= 5000
  ),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint safety_reports_has_a_subject check (
    subject_user_id is not null
    or file_id is not null
    or project_id is not null
    or persona_id is not null
    or scheduled_post_id is not null
    or post_target_id is not null
  ),
  constraint safety_reports_decision_has_reviewer check (
    decision is null or (reviewed_by is not null and reviewed_at is not null)
  )
);

create index safety_reports_status_time_idx
  on public.safety_reports (status, created_at);
create index safety_reports_reporter_idx
  on public.safety_reports (reporter_user_id);
create index safety_reports_subject_idx
  on public.safety_reports (subject_user_id);
create index safety_reports_file_id_idx on public.safety_reports (file_id);
create index safety_reports_project_id_idx
  on public.safety_reports (project_id);
create index safety_reports_persona_id_idx
  on public.safety_reports (persona_id);
create index safety_reports_scheduled_post_id_idx
  on public.safety_reports (scheduled_post_id);
create index safety_reports_post_target_id_idx
  on public.safety_reports (post_target_id);
create index safety_reports_reviewed_by_idx
  on public.safety_reports (reviewed_by);

create trigger safety_reports_set_updated_at
  before update on public.safety_reports
  for each row execute function public.set_updated_at();

alter table public.safety_reports enable row level security;

create policy "safety_reports: read own reports or admin"
  on public.safety_reports for select to authenticated
  using (
    reporter_user_id = (select auth.uid())
    or (select public.is_admin())
  );

create policy "safety_reports: insert own report"
  on public.safety_reports for insert to authenticated
  with check (reporter_user_id = (select auth.uid()));

revoke all on table public.safety_reports
  from public, anon, authenticated, service_role;
grant select on table public.safety_reports to authenticated;
grant insert (
  id, reporter_user_id, subject_user_id, file_id, project_id, persona_id,
  scheduled_post_id, post_target_id, reason_code, details
) on table public.safety_reports to authenticated;
grant all on table public.safety_reports to service_role;

-- ---------------------------------------------------------------------
-- admin_audit_log: who did what in the admin control room. Admins may
-- read it; only server code may add rows; nobody may edit or delete
-- rows through the API roles. Metadata must never contain secrets.
-- ---------------------------------------------------------------------
create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_label text check (
    actor_label is null or char_length(actor_label) <= 200
  ),
  action text not null check (action ~ '^[a-z][a-z0-9_.-]{1,99}$'),
  target_table text check (
    target_table is null or target_table ~ '^[a-z][a-z0-9_]{0,62}$'
  ),
  target_id uuid,
  target_label text check (
    target_label is null or char_length(target_label) <= 200
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_log_time_idx
  on public.admin_audit_log (created_at desc);
create index admin_audit_log_actor_idx
  on public.admin_audit_log (actor_user_id, created_at desc);
create index admin_audit_log_action_idx
  on public.admin_audit_log (action, created_at desc);
create index admin_audit_log_target_idx
  on public.admin_audit_log (target_table, target_id);

alter table public.admin_audit_log enable row level security;

create policy "admin_audit_log: admin read"
  on public.admin_audit_log for select to authenticated
  using ((select public.is_admin()));

revoke all on table public.admin_audit_log
  from public, anon, authenticated, service_role;
grant select on table public.admin_audit_log to authenticated;
grant select, insert on table public.admin_audit_log to service_role;

-- ---------------------------------------------------------------------
-- Monthly plans. Users pay for ReelWright (story plans, AI helper,
-- posting, results), not GPU credits, because they bring their own
-- RunPod/PC power. No card data is stored: only the payment provider's
-- ids, statuses, amounts and periods. Plan rows are product config the
-- owner creates in the admin room; this migration seeds none.
-- A null limit means "no fixed limit in the database"; server code still
-- applies fair-use and safety limits.
-- ---------------------------------------------------------------------
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_-]{1,63}$'),
  name text not null check (char_length(trim(name)) > 0),
  description text,
  billing_interval public.billing_interval not null default 'month',
  price_cents integer not null default 0 check (price_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  trial_days integer not null default 0 check (trial_days between 0 and 90),
  story_plan_limit integer check (story_plan_limit >= 0),
  ai_helper_daily_limit integer check (ai_helper_daily_limit >= 0),
  connected_account_limit integer check (connected_account_limit >= 0),
  provider text check (provider is null or char_length(provider) <= 80),
  provider_product_id text,
  provider_price_id text,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index subscription_plans_active_sort_idx
  on public.subscription_plans (is_active, sort_order);

create trigger subscription_plans_set_updated_at
  before update on public.subscription_plans
  for each row execute function public.set_updated_at();

alter table public.subscription_plans enable row level security;

create policy "subscription_plans: read active or admin"
  on public.subscription_plans for select to authenticated
  using (is_active or (select public.is_admin()));

create policy "subscription_plans: admin insert"
  on public.subscription_plans for insert to authenticated
  with check ((select public.is_admin()));

create policy "subscription_plans: admin update"
  on public.subscription_plans for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "subscription_plans: admin delete"
  on public.subscription_plans for delete to authenticated
  using ((select public.is_admin()));

revoke all on table public.subscription_plans
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.subscription_plans
  to authenticated;
grant all on table public.subscription_plans to service_role;

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription_plan_id uuid not null
    references public.subscription_plans (id) on delete restrict,
  status public.subscription_status not null default 'incomplete',
  provider text check (provider is null or char_length(provider) <= 80),
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_period_in_order check (
    current_period_end is null
    or current_period_start is null
    or current_period_end >= current_period_start
  )
);

create index subscriptions_user_id_idx on public.subscriptions (user_id);
create index subscriptions_user_id_status_idx
  on public.subscriptions (user_id, status);
create index subscriptions_plan_idx
  on public.subscriptions (subscription_plan_id);
create unique index subscriptions_provider_subscription_idx
  on public.subscriptions (provider, provider_subscription_id)
  where provider_subscription_id is not null;

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;

create policy "subscriptions: read own or admin"
  on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.subscriptions
  from public, anon, authenticated, service_role;
grant select on table public.subscriptions to authenticated;
grant all on table public.subscriptions to service_role;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id)
    on delete set null,
  provider text check (provider is null or char_length(provider) <= 80),
  provider_payment_id text,
  status public.payment_status not null default 'pending',
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  paid_at timestamptz,
  failure_code text,
  failure_message text,
  receipt_url text check (
    receipt_url is null or receipt_url ~ '^https?://[^[:space:]]+$'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index payments_user_id_time_idx
  on public.payments (user_id, created_at desc);
create index payments_subscription_id_idx on public.payments (subscription_id);
create index payments_status_idx on public.payments (status);
create unique index payments_provider_payment_idx
  on public.payments (provider, provider_payment_id)
  where provider_payment_id is not null;

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

alter table public.payments enable row level security;

create policy "payments: read own or admin"
  on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.payments
  from public, anon, authenticated, service_role;
grant select on table public.payments to authenticated;
-- Money records are corrected by status/refund rows, never deleted here.
grant select, insert, update on table public.payments to service_role;

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id)
    on delete restrict,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text check (provider is null or char_length(provider) <= 80),
  provider_refund_id text,
  status public.refund_status not null default 'pending',
  amount_cents integer not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reason text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index refunds_user_id_time_idx
  on public.refunds (user_id, created_at desc);
create index refunds_payment_id_idx on public.refunds (payment_id);
create index refunds_status_idx on public.refunds (status);
create unique index refunds_provider_refund_idx
  on public.refunds (provider, provider_refund_id)
  where provider_refund_id is not null;

create trigger refunds_set_updated_at
  before update on public.refunds
  for each row execute function public.set_updated_at();

alter table public.refunds enable row level security;

create policy "refunds: read own or admin"
  on public.refunds for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.refunds
  from public, anon, authenticated, service_role;
grant select on table public.refunds to authenticated;
grant select, insert, update on table public.refunds to service_role;

-- ---------------------------------------------------------------------
-- Secret encryption support. Each secret row holds EITHER the legacy
-- plaintext column OR an encrypted bundle (ciphertext + nonce + key
-- version + algorithm), never both. For connected accounts the
-- ciphertext is expected to hold the access/refresh token pair as one
-- encrypted JSON bundle, so refresh_token must be empty in that form.
-- App code does not encrypt/decrypt yet; until it does and is tested,
-- real keys/tokens must not be stored in either form.
-- ---------------------------------------------------------------------
alter table public.gpu_connection_secrets
  alter column api_key drop not null,
  add column ciphertext text,
  add column nonce text,
  add column key_version integer check (key_version > 0),
  add column algorithm text check (
    algorithm is null
    or algorithm in ('aes-256-gcm', 'xchacha20-poly1305')
  ),
  add column encrypted_at timestamptz;

alter table public.gpu_connection_secrets
  add constraint gpu_connection_secrets_one_form check (
    (
      api_key is not null
      and ciphertext is null and nonce is null
      and key_version is null and algorithm is null
      and encrypted_at is null
    )
    or (
      api_key is null
      and ciphertext is not null and nonce is not null
      and key_version is not null and algorithm is not null
      and encrypted_at is not null
    )
  );

alter table public.connected_account_secrets
  alter column access_token drop not null,
  add column ciphertext text,
  add column nonce text,
  add column key_version integer check (key_version > 0),
  add column algorithm text check (
    algorithm is null
    or algorithm in ('aes-256-gcm', 'xchacha20-poly1305')
  ),
  add column encrypted_at timestamptz;

alter table public.connected_account_secrets
  add constraint connected_account_secrets_one_form check (
    (
      access_token is not null
      and ciphertext is null and nonce is null
      and key_version is null and algorithm is null
      and encrypted_at is null
    )
    or (
      access_token is null and refresh_token is null
      and ciphertext is not null and nonce is not null
      and key_version is not null and algorithm is not null
      and encrypted_at is not null
    )
  );

-- ====================================================================
-- 0010_power_pairing_and_job_guard.sql
-- ====================================================================

-- 0010: PC Helper pairing, helper tokens, RunPod test state and a guard
-- against two active generation jobs for the same story day.
--
-- Pairing codes and helper tokens are stored only as SHA-256 hashes in
-- server-only tables (RLS on, no policies). The plain code is shown to the
-- signed-in owner once; the plain helper token is returned to the Helper
-- app once when pairing succeeds. Neither can be read back from here.

alter table public.gpu_connections
  add column last_error_code text check (
    last_error_code is null
    or last_error_code ~ '^[a-z][a-z0-9_]{1,63}$'
  );

-- One active (queued or running) job per story day. Finished/failed jobs
-- do not block a remake.
create unique index jobs_one_active_per_story_day_idx
  on public.jobs (story_day_id)
  where story_day_id is not null and status in ('queued', 'running');

create table public.pc_helper_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  pc_helper_id uuid not null references public.pc_helpers (id)
    on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  attempt_count integer not null default 0
    check (attempt_count between 0 and 20),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pc_helper_pairing_codes_expiry_after_create
    check (expires_at > created_at)
);

create index pc_helper_pairing_codes_helper_idx
  on public.pc_helper_pairing_codes (pc_helper_id, created_at desc);
create index pc_helper_pairing_codes_user_idx
  on public.pc_helper_pairing_codes (user_id);
create index pc_helper_pairing_codes_expiry_idx
  on public.pc_helper_pairing_codes (expires_at)
  where consumed_at is null;

create trigger pc_helper_pairing_codes_set_updated_at
  before update on public.pc_helper_pairing_codes
  for each row execute function public.set_updated_at();

alter table public.pc_helper_pairing_codes enable row level security;
-- No policies on purpose: only server code with the service role may
-- create, check or consume a pairing code.
revoke all on table public.pc_helper_pairing_codes
  from public, anon, authenticated, service_role;
grant all on table public.pc_helper_pairing_codes to service_role;

create table public.pc_helper_tokens (
  id uuid primary key default gen_random_uuid(),
  pc_helper_id uuid not null unique references public.pc_helpers (id)
    on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pc_helper_tokens_user_idx
  on public.pc_helper_tokens (user_id);
create index pc_helper_tokens_active_idx
  on public.pc_helper_tokens (pc_helper_id)
  where revoked_at is null;

create trigger pc_helper_tokens_set_updated_at
  before update on public.pc_helper_tokens
  for each row execute function public.set_updated_at();

alter table public.pc_helper_tokens enable row level security;
-- No policies on purpose: helper tokens are server-only credentials.
revoke all on table public.pc_helper_tokens
  from public, anon, authenticated, service_role;
grant all on table public.pc_helper_tokens to service_role;

-- ====================================================================
-- 0011_account_safety.sql
-- ====================================================================

-- 0011: account safety status (Step 10) and safety-report context links.
--
-- profiles gains an admin/server-only account status: active, warned,
-- blocked or closed, with a warning count and plain reason/time fields.
-- Users can read their own status (the existing profiles select grant and
-- "read own or admin" policy already cover the new columns) but can never
-- write it: the only columns authenticated may update stay display_name
-- and time_zone (migration 0008), and the revoke below says so explicitly
-- for the new columns too. Warn/block/close/reactivate, id_check_status
-- and persona approval are server code with the service role, after an
-- admin check, and every change is written to admin_audit_log.
--
-- delete_requested_at records that the user asked for their account to be
-- deleted. It is a request marker only: nothing is deleted automatically.
-- The request itself also creates a help ticket for the owner.
--
-- safety_reports gains optional story-plan and job context links, so a
-- report can point at the exact story or video job it is about. A general
-- report with no linked item is now allowed when it carries details (for
-- example an impersonation report from the settings page). Context links
-- must point at the reporter's own work; the insert policy checks that
-- with the owns_* helpers. Reports about somebody else name that person
-- in subject_user_id and describe the problem in details instead.

create type public.account_status as enum (
  'active',
  'warned',
  'blocked',
  'closed'
);

alter table public.profiles
  add column account_status public.account_status not null default 'active',
  add column warning_count integer not null default 0
    check (warning_count >= 0),
  add column blocked_reason text check (
    blocked_reason is null or char_length(blocked_reason) <= 1000
  ),
  add column blocked_at timestamptz,
  add column closed_at timestamptz,
  add column delete_requested_at timestamptz,
  add constraint profiles_blocked_has_time check (
    account_status <> 'blocked' or blocked_at is not null
  ),
  add constraint profiles_closed_has_time check (
    account_status <> 'closed' or closed_at is not null
  );

create index profiles_account_status_idx
  on public.profiles (account_status);

-- Read own status: covered by the existing select grant + policy.
-- Write status: never from the browser. Server/admin code only.
revoke update (
  account_status, warning_count, blocked_reason, blocked_at, closed_at,
  delete_requested_at
) on table public.profiles from authenticated;

-- ---------------------------------------------------------------------
-- safety_reports: story-plan and job context.
-- ---------------------------------------------------------------------
alter table public.safety_reports
  add column story_plan_id uuid
    references public.story_plans (id) on delete set null,
  add column job_id uuid
    references public.jobs (id) on delete set null;

create index safety_reports_story_plan_id_idx
  on public.safety_reports (story_plan_id);
create index safety_reports_job_id_idx
  on public.safety_reports (job_id);

-- A report needs a subject, a linked item, or written details. The old
-- constraint required a subject/link, which made a plain "please look at
-- this" report from the settings page impossible to store.
alter table public.safety_reports
  drop constraint safety_reports_has_a_subject;
alter table public.safety_reports
  add constraint safety_reports_has_a_subject check (
    subject_user_id is not null
    or file_id is not null
    or project_id is not null
    or persona_id is not null
    or scheduled_post_id is not null
    or post_target_id is not null
    or story_plan_id is not null
    or job_id is not null
    or (details is not null and char_length(trim(details)) > 0)
  );

-- Ownership helper for post targets, matching the owns_* pattern.
create function public.owns_post_target(target_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_id is null or exists (
    select 1 from public.post_targets t
    where t.id = target_id and t.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_post_target(uuid) from public, anon;
grant execute on function public.owns_post_target(uuid)
  to authenticated, service_role;

-- Reporters may only link their own work as context. Naming another
-- person as the subject stays allowed; that is what a report is for.
drop policy "safety_reports: insert own report" on public.safety_reports;
create policy "safety_reports: insert own report"
  on public.safety_reports for insert to authenticated
  with check (
    reporter_user_id = (select auth.uid())
    and public.owns_file(file_id)
    and public.owns_project(project_id)
    and public.owns_persona(persona_id)
    and public.owns_scheduled_post(scheduled_post_id)
    and public.owns_post_target(post_target_id)
    and public.owns_story_plan(story_plan_id)
    and public.owns_job(job_id)
  );

grant insert (story_plan_id, job_id)
  on table public.safety_reports to authenticated;

-- ====================================================================
-- 0012_seed_subscription_plans.sql
-- ====================================================================

-- ReelWright migration 0012: seed the owner's chosen subscription plans.
--
-- Prices chosen by Khaleed on 2026-12-29:
--   Free    $0/month   3 open story plans, 20 Ask Reel questions/day,
--                      3 linked accounts
--   Starter $19/month 10 open story plans, 100 Ask Reel questions/day,
--                      6 linked accounts
--   Pro     $39/month unlimited open story plans (null limit),
--                      300 Ask Reel questions/day, 12 linked accounts
--
-- Users always pay for their own RunPod or use their own PC, so these
-- prices never include GPU time. No payment provider is connected yet:
-- provider fields stay null and checkout remains setup-needed in code.
--
-- Idempotent: safe to run more than once. Existing rows with the same
-- code are updated to the chosen name, description, price and limits.
-- Provider ids already stored on a row are deliberately left untouched,
-- so re-running this file after a provider is connected cannot wipe
-- the provider product/price links.
--
-- Run order in reelwright-test: 0009, 0010, 0011, then this file,
-- then supabase/verify.sql. Never run in the live project without the
-- owner's clear say-so.

insert into public.subscription_plans (
  code,
  name,
  description,
  billing_interval,
  price_cents,
  currency,
  trial_days,
  story_plan_limit,
  ai_helper_daily_limit,
  connected_account_limit,
  provider,
  provider_product_id,
  provider_price_id,
  is_active,
  sort_order
)
values
  (
    'free',
    'Free',
    'Start your first linked story. You use your own RunPod or PC for videos.',
    'month',
    0,
    'USD',
    0,
    3,
    20,
    3,
    null,
    null,
    null,
    true,
    10
  ),
  (
    'starter',
    'Starter',
    'For a steady story every week. You use your own RunPod or PC for videos.',
    'month',
    1900,
    'USD',
    0,
    10,
    100,
    6,
    null,
    null,
    null,
    true,
    20
  ),
  (
    'pro',
    'Pro',
    'For daily stories across accounts. You use your own RunPod or PC for videos.',
    'month',
    3900,
    'USD',
    0,
    null,
    300,
    12,
    null,
    null,
    null,
    true,
    30
  )
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  billing_interval = excluded.billing_interval,
  price_cents = excluded.price_cents,
  currency = excluded.currency,
  trial_days = excluded.trial_days,
  story_plan_limit = excluded.story_plan_limit,
  ai_helper_daily_limit = excluded.ai_helper_daily_limit,
  connected_account_limit = excluded.connected_account_limit,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

-- ====================================================================
-- 0013_generation_studio_and_voices.sql
-- ====================================================================

-- 0013: generation studio requests, cast rows and user voices.
--
-- The generation studio lets every audience make images and videos
-- (text/image/video in, image or video out) with one or more saved
-- characters or personas in the scene, and optionally a voice: a preset
-- voice, a designed voice (described in words), or a cloned voice made
-- from a sample of the user's own voice or a voice they are licensed to
-- use. Cloning somebody else's voice without permission is not allowed,
-- so a cloned voice row cannot exist without the consent attestation.
--
-- Safety and honesty notes:
--   * No audio is stored in these tables. A voice sample is a row in
--     public.files (the file itself lives in object storage); this
--     migration only keeps the link and small metadata about it.
--   * destination 'fanvue_only' is only allowed for the fanvue audience,
--     so Fanvue-only work can never be filed under a public audience.
--     Keeping Fanvue work separate from public promo work is a safety
--     rule, not just bookkeeping.
--   * plan_code_snapshot and max_duration_seconds freeze the plan limit
--     that applied when the request was made, so a later plan change
--     does not quietly rewrite what an old request was allowed to do.
--   * Users can read their own rows (admins can read all), but nobody
--     writes these tables from the browser. Creating and changing rows
--     is server code with the service role, after checking the signed-in
--     user, their plan limits and that every linked character, persona,
--     file, voice and job belongs to them. That is what stops a user
--     pointing a request at somebody else's character or voice, claiming
--     a longer video than their plan allows, or marking a request as
--     succeeded when no job ran.
--
-- Run order in reelwright-test: after 0012, then supabase/verify.sql.
-- Never run in the live project without the owner's clear say-so.

-- ---------------------------------------------------------------------
-- New fixed lists.
-- ---------------------------------------------------------------------
create type public.generation_mode as enum (
  'text_to_image', 'image_to_image',
  'text_to_video', 'image_to_video', 'video_to_video'
);
create type public.generation_request_status as enum (
  'draft', 'waiting_setup', 'queued', 'running',
  'succeeded', 'failed', 'cancelled'
);
create type public.generation_destination as enum (
  'standard', 'public_promo', 'fanvue_only'
);
create type public.voice_kind as enum ('preset', 'designed', 'cloned');
create type public.voice_status as enum (
  'draft', 'pending_sample', 'pending_consent',
  'ready', 'disabled', 'deleted'
);
create type public.voice_ownership_basis as enum (
  'own_voice', 'licensed_voice', 'preset_voice'
);

-- ---------------------------------------------------------------------
-- voices: one voice a user can speak with in a generation.
--
-- kind says where the voice came from: 'preset' (picked from the ready
-- list), 'designed' (described in words) or 'cloned' (made from a sample
-- recording). ownership_basis says why the user may use it. A cloned
-- voice must be the user's own voice or a licensed voice, and must carry
-- the time they attested to that plus the version of the words they
-- agreed to, so the agreement can be shown later exactly as it was made.
-- ---------------------------------------------------------------------
create table public.voices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (
    char_length(name) between 1 and 80 and char_length(trim(name)) > 0
  ),
  kind public.voice_kind not null,
  status public.voice_status not null default 'pending_sample',
  ownership_basis public.voice_ownership_basis not null,
  language text check (
    language is null or char_length(language) between 1 and 35
  ),
  description text check (
    description is null or char_length(description) <= 1000
  ),
  consent_attested_at timestamptz,
  consent_statement_version text check (
    consent_statement_version is null
    or char_length(consent_statement_version) between 1 and 80
  ),
  -- The sample recording, as a files row. Never audio bytes in this table.
  sample_file_id uuid references public.files (id) on delete set null,
  -- Small facts about the sample (length, format and so on). An object,
  -- never the recording itself and never a secret.
  sample_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(sample_metadata) = 'object'),
  -- Which voice provider holds this voice, and its id there, once one is
  -- connected. Plain labels only; provider keys are never stored here.
  provider text check (
    provider is null or char_length(provider) between 1 and 80
  ),
  provider_voice_id text check (
    provider_voice_id is null
    or char_length(provider_voice_id) between 1 and 200
  ),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A cloned voice needs permission on record before it can exist.
  constraint voices_cloned_needs_consent check (
    kind <> 'cloned'
    or (
      ownership_basis in ('own_voice', 'licensed_voice')
      and consent_attested_at is not null
      and consent_statement_version is not null
    )
  ),
  -- A preset voice is a preset, and only a preset voice is one.
  constraint voices_preset_basis_matches check (
    (kind = 'preset') = (ownership_basis = 'preset_voice')
  ),
  -- Deleted means deleted, with the time it happened, and the other way
  -- round: a deleted_at time always means the status says deleted.
  constraint voices_deleted_status_matches_time check (
    (status = 'deleted') = (deleted_at is not null)
  )
);

create index voices_user_id_idx on public.voices (user_id);
create index voices_user_id_status_idx on public.voices (user_id, status);
create index voices_sample_file_id_idx on public.voices (sample_file_id);

create trigger voices_set_updated_at
  before update on public.voices
  for each row execute function public.set_updated_at();

alter table public.voices enable row level security;

create policy "voices: read own or admin"
  on public.voices for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Read-only for users. Consent, status and provider fields are server
-- decisions, so the browser cannot write them.
revoke all on table public.voices from public, anon, authenticated, service_role;
grant select on table public.voices to authenticated;
grant all on table public.voices to service_role;

-- ---------------------------------------------------------------------
-- generation_requests: one thing the user asked the studio to make.
--
-- mode says what goes in and what comes out. Images have no length;
-- videos are 1 to 180 seconds and never longer than the plan limit
-- frozen in max_duration_seconds. status starts at 'waiting_setup'
-- because a request can be saved before the user's own RunPod or PC and
-- a live recipe are ready; it only becomes 'queued' when server code
-- has checked the plan, the power and the recipe and made a job.
-- ---------------------------------------------------------------------
create table public.generation_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  audience text not null check (audience in ('author', 'creator', 'fanvue')),
  mode public.generation_mode not null,
  status public.generation_request_status not null default 'waiting_setup',
  destination public.generation_destination not null default 'standard',
  title text check (title is null or char_length(title) <= 120),
  positive_prompt text not null check (
    char_length(positive_prompt) between 1 and 4000
    and char_length(trim(positive_prompt)) > 0
  ),
  negative_prompt text check (
    negative_prompt is null or char_length(negative_prompt) <= 2000
  ),
  style text not null check (
    char_length(style) between 1 and 80 and char_length(trim(style)) > 0
  ),
  aspect text check (
    aspect is null
    or aspect in ('9:16', '1:1', '16:9', '4:5', '3:4', '21:9')
  ),
  duration_seconds integer,
  -- The plan and video-length limit that applied when this request was
  -- made. Server-set; the browser never writes them.
  plan_code_snapshot text check (
    plan_code_snapshot is null
    or char_length(plan_code_snapshot) between 1 and 40
  ),
  max_duration_seconds integer check (
    max_duration_seconds is null
    or max_duration_seconds between 1 and 180
  ),
  -- What to change, for image-to-image and video-to-video edits.
  edit_instruction text check (
    edit_instruction is null or char_length(edit_instruction) <= 2000
  ),
  -- The main reference identity, if any: a saved character or a Fanvue
  -- persona, never both at once. More people go in the cast rows below.
  reference_character_id uuid
    references public.characters (id) on delete set null,
  reference_persona_id uuid
    references public.personas (id) on delete set null,
  reference_file_id uuid references public.files (id) on delete set null,
  -- The starting picture or video for image/video modes, as a files row,
  -- with the user's own words about what it shows.
  source_file_id uuid references public.files (id) on delete set null,
  source_description text check (
    source_description is null or char_length(source_description) <= 1000
  ),
  -- The voice that speaks, if any. voice_mode mirrors the kind of voice
  -- chosen ('none' when the generation has no speech); a chosen voice
  -- always needs the words it should say.
  voice_id uuid references public.voices (id) on delete set null,
  voice_mode text not null default 'none' check (
    voice_mode in ('none', 'preset', 'designed', 'cloned')
  ),
  voice_text text check (
    voice_text is null or char_length(voice_text) <= 2000
  ),
  -- The locked recipe that will run this, frozen by key and version as
  -- well as by link, so editing a recipe later does not rewrite history.
  workflow_template_id uuid
    references public.workflow_templates (id) on delete set null,
  recipe_key text check (
    recipe_key is null or char_length(recipe_key) between 1 and 120
  ),
  recipe_version integer check (recipe_version is null or recipe_version > 0),
  -- The job server code made for this request, once it is queued.
  job_id uuid references public.jobs (id) on delete set null,
  -- Plain, stable reason shown to users when a request fails, in the
  -- same shape as jobs.error_code.
  error_code text check (
    error_code is null or error_code ~ '^[a-z][a-z0-9_]{1,63}$'
  ),
  -- Stops the same request being saved twice by a double tap or retry,
  -- in the same shape as jobs.idempotency_key.
  idempotency_key text check (
    idempotency_key is null
    or char_length(idempotency_key) between 8 and 200
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Images have no length. Videos always have one, 1 to 180 seconds.
  constraint generation_requests_duration_matches_mode check (
    (
      mode in ('text_to_image', 'image_to_image')
      and duration_seconds is null
    )
    or (
      mode in ('text_to_video', 'image_to_video', 'video_to_video')
      and duration_seconds is not null
      and duration_seconds between 1 and 180
    )
  ),
  -- Never longer than the plan limit frozen on the request.
  constraint generation_requests_duration_within_plan check (
    duration_seconds is null
    or max_duration_seconds is null
    or duration_seconds <= max_duration_seconds
  ),
  -- Fanvue-only work belongs to the Fanvue audience only.
  constraint generation_requests_fanvue_only_is_fanvue check (
    destination <> 'fanvue_only' or audience = 'fanvue'
  ),
  constraint generation_requests_one_reference_identity check (
    reference_character_id is null or reference_persona_id is null
  ),
  -- A chosen voice needs its words.
  constraint generation_requests_voice_needs_text check (
    voice_mode = 'none'
    or (
      voice_text is not null
      and char_length(trim(voice_text)) > 0
    )
  )
);

create index generation_requests_user_id_created_at_idx
  on public.generation_requests (user_id, created_at desc);
create index generation_requests_user_id_status_idx
  on public.generation_requests (user_id, status);
create index generation_requests_user_id_mode_idx
  on public.generation_requests (user_id, mode);
create index generation_requests_job_id_idx
  on public.generation_requests (job_id);
create index generation_requests_voice_id_idx
  on public.generation_requests (voice_id);
create index generation_requests_reference_character_id_idx
  on public.generation_requests (reference_character_id);
create index generation_requests_reference_persona_id_idx
  on public.generation_requests (reference_persona_id);
create index generation_requests_reference_file_id_idx
  on public.generation_requests (reference_file_id);
create index generation_requests_source_file_id_idx
  on public.generation_requests (source_file_id);
create index generation_requests_workflow_template_id_idx
  on public.generation_requests (workflow_template_id);
create unique index generation_requests_user_idempotency_idx
  on public.generation_requests (user_id, idempotency_key)
  where idempotency_key is not null;

create trigger generation_requests_set_updated_at
  before update on public.generation_requests
  for each row execute function public.set_updated_at();

alter table public.generation_requests enable row level security;

create policy "generation_requests: read own or admin"
  on public.generation_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Read-only for users. Plan limits, status, recipe and job links are
-- server decisions, so the browser cannot write them.
revoke all on table public.generation_requests
  from public, anon, authenticated, service_role;
grant select on table public.generation_requests to authenticated;
grant all on table public.generation_requests to service_role;

-- ---------------------------------------------------------------------
-- generation_request_cast: who is in the scene, in order.
--
-- One row per person, up to six (positions 0 to 5), so a generation is
-- not limited to a single character. Each row may link to a saved
-- character or a Fanvue persona (never both), or to neither when the
-- person is only described in words for this one scene. display_name is
-- copied onto the row so the request still reads correctly if the saved
-- character is later renamed or deleted.
-- ---------------------------------------------------------------------
create table public.generation_request_cast (
  id uuid primary key default gen_random_uuid(),
  generation_request_id uuid not null
    references public.generation_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  character_id uuid references public.characters (id) on delete set null,
  persona_id uuid references public.personas (id) on delete set null,
  display_name text not null check (
    char_length(display_name) between 1 and 80
    and char_length(trim(display_name)) > 0
  ),
  role_in_scene text check (
    role_in_scene is null or char_length(role_in_scene) <= 500
  ),
  position integer not null check (position between 0 and 5),
  reference_file_id uuid references public.files (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint generation_request_cast_one_identity check (
    character_id is null or persona_id is null
  ),
  constraint generation_request_cast_unique_position
    unique (generation_request_id, position)
);

create index generation_request_cast_user_id_idx
  on public.generation_request_cast (user_id);
create index generation_request_cast_character_id_idx
  on public.generation_request_cast (character_id);
create index generation_request_cast_persona_id_idx
  on public.generation_request_cast (persona_id);
create index generation_request_cast_reference_file_id_idx
  on public.generation_request_cast (reference_file_id);

create trigger generation_request_cast_set_updated_at
  before update on public.generation_request_cast
  for each row execute function public.set_updated_at();

alter table public.generation_request_cast enable row level security;

create policy "generation_request_cast: read own or admin"
  on public.generation_request_cast for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Read-only for users, like the request itself: server code writes the
-- cast together with its request, after checking every link is the
-- user's own.
revoke all on table public.generation_request_cast
  from public, anon, authenticated, service_role;
grant select on table public.generation_request_cast to authenticated;
grant all on table public.generation_request_cast to service_role;

-- ====================================================================
-- 0014_voice_plan.sql
-- ====================================================================

-- 0014: approved voice plan fields.
--
-- Owner voice plan (2026-12-29): ready/preset voices on every plan;
-- Starter adds designed voices and up to 2 cloned voices; Pro adds
-- designed voices and up to 10 cloned voices. Cloning is only for the
-- user's own voice or a voice with clear written permission. No
-- celebrity, famous, child or online-found voices. Fanvue cloning also
-- needs the Fanvue lock (18+ declaration, ID check passed, persona
-- approved), enforced in server code.
--
-- This migration adds structured designed-voice fields, preset codes,
-- admin voice blocking, a preset snapshot on generation requests, and a
-- voice link on safety reports. It stores no audio. Sample upload goes
-- to private object storage later; voices.sample_file_id already points
-- at a files row and sample_metadata holds small facts only.
--
-- Run order in reelwright-test: after 0013, then supabase/verify.sql.
-- Never run in the live project without the owner's clear say-so.

alter table public.voices
  add column if not exists preset_code text
    check (preset_code is null or preset_code ~ '^[a-z][a-z0-9-]{1,63}$'),
  add column if not exists designed_presentation text
    check (designed_presentation is null or designed_presentation in ('woman', 'man', 'neutral')),
  -- Adult only: ReelWright does not design or clone child voices.
  add column if not exists designed_age_feel text
    check (designed_age_feel is null or designed_age_feel in ('young_adult', 'adult', 'mature_adult')),
  add column if not exists designed_tone text
    check (designed_tone is null or designed_tone in ('calm', 'warm', 'happy', 'serious', 'cinematic', 'playful', 'scary', 'energetic')),
  add column if not exists designed_speed text
    check (designed_speed is null or designed_speed in ('slow', 'natural', 'fast')),
  add column if not exists designed_strength text
    check (designed_strength is null or designed_strength in ('soft', 'natural', 'strong')),
  add column if not exists designed_accent text
    check (designed_accent is null or char_length(designed_accent) <= 60),
  add column if not exists blocked_reason text
    check (blocked_reason is null or char_length(blocked_reason) between 1 and 500),
  add column if not exists blocked_at timestamptz,
  add column if not exists blocked_by uuid references auth.users (id) on delete set null;

-- Preset rows name a catalog preset; designed/cloned rows do not.
alter table public.voices
  add constraint voices_preset_code_matches_kind check (
    (kind = 'preset' and preset_code is not null)
    or (kind <> 'preset' and preset_code is null)
  );

-- A designed voice saved by the new form carries its structured fields.
-- Older rows (before this migration) may have only a description, so the
-- fields are all-or-none rather than required for every old row.
alter table public.voices
  add constraint voices_designed_fields_together check (
    kind <> 'designed'
    or (
      (designed_presentation is null and designed_age_feel is null
        and designed_tone is null and designed_speed is null
        and designed_strength is null)
      or
      (designed_presentation is not null and designed_age_feel is not null
        and designed_tone is not null and designed_speed is not null
        and designed_strength is not null)
    )
  );

-- Blocked is the existing 'disabled' status plus who/why/when. A blocked
-- voice cannot be chosen for new generation (server code checks status).
alter table public.voices
  add constraint voices_blocked_fields_together check (
    (blocked_reason is null and blocked_at is null and blocked_by is null)
    or (blocked_reason is not null and blocked_at is not null)
  );

create index if not exists voices_user_kind_status_idx
  on public.voices (user_id, kind, status);

-- Freeze which ready voice a request chose. Preset voices are catalog
-- codes, not user rows, so voice_id stays null for preset mode.
alter table public.generation_requests
  add column if not exists voice_preset_code text
    check (voice_preset_code is null or voice_preset_code ~ '^[a-z][a-z0-9-]{1,63}$');

alter table public.generation_requests
  add constraint generation_requests_voice_preset_matches_mode check (
    (voice_mode = 'preset' and voice_preset_code is not null and voice_id is null)
    or (voice_mode <> 'preset' and voice_preset_code is null)
  );

-- Safety reports can point at the voice being reported. The existing
-- safety_reports policies/grants from earlier migrations still apply;
-- this only adds the link and an index. Reporter ownership of linked
-- context is checked in server code, as with story/job/persona context.
alter table public.safety_reports
  add column if not exists voice_id uuid
    references public.voices (id) on delete set null;

create index if not exists safety_reports_voice_id_idx
  on public.safety_reports (voice_id);

-- No new tables, so no new RLS policies are needed. Voices and
-- generation_requests remain read-own-or-admin for users with all writes
-- in server code (migration 0013); safety_reports keeps its earlier
-- reporter/admin policies and grants.

commit;

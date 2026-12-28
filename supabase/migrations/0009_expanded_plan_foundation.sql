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

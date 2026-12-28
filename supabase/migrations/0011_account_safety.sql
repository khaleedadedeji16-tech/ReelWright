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

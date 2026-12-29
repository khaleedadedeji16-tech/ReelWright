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

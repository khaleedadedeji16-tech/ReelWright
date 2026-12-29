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

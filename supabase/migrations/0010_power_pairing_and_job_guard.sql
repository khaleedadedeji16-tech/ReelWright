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

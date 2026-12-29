# ReelWright

This file is the project memory. Read it before every step.

@AGENTS.md

## What the app is

ReelWright is a platform where three kinds of users — **authors**, **content
creators**, and **Fanvue creators** — generate AI images and videos through
locked ComfyUI recipes, then schedule them to post on social platforms.

- One engine, three faces: the same connect-power, character, story-plan,
  video-making, approval, posting and results steps serve all three
  audiences. The home-page goal differs: book sales, new followers, or new
  paid fans.
- Users bring their own power: their own RunPod account or their own PC
  running the ReelWright Helper app. The owner does not pay for user GPU
  time, so the money model is monthly plans, not GPU credits.
- A linked story plan (14 days by default) carries a tracked link per post
  so clicks and conversions can be credited to the post that caused them.
- Each role gets its own dashboard. There is an admin control room for the
  owner's daily work, which also includes demo versions of the three
  dashboards filled with mock data.
- An AI helper character assists with prompts, story, captions and plain
  problem explanations. It never posts, spends money, starts jobs by
  itself, or sees keys. The Help section lets users contact the owner
  directly about problems, money issues and ideas.

The app is built in 12 steps, one at a time. Done so far: step 1 (project
setup), step 2 (design system), step 3 (database), step 4 (login and
the role picker) and step 5 (real role dashboards, admin home and admin
demo dashboards). Safety/database-foundation work for the expanded plan
is also in progress locally; migrations 0009 and 0010 must be run by the
owner in the test Supabase project before their new tables exist there.
Connect-power pages, secret encryption, PC Helper pairing/API, story-day
job queueing and an admin recipes skeleton are built locally on top.
Step 7/8 foundations are also built locally: tracked links with a public
`/r/[code]` redirect, Results pages with manual conversions, Posts pages
with per-platform targets and copy/download caption packs (no direct
social posting yet), Help/Ideas pages, the hideable "Ask Reel" AI helper
(local templates by default, optional provider), and admin control-room
sections (users, jobs, power, safety, help, ideas, settings checks).
Migrations 0009/0010 still must be run by the owner in the test project
before these tables work there; pages show setup-needed cards until then.
Step 5/9/10 foundations are also built locally: Recipe 1 pack
(`recipes/recipe-1`, `lib/recipes`; template only, status testing/inactive
until models/nodes are validated and 20 test videos pass), RunPod worker
skeleton (`worker/`, Python stdlib, returns output filename reference
only), PC Helper CLI skeleton (`helper/`, plain Node, dry-run mode),
money/plans pages + admin Money + honest disabled checkout + webhook
skeleton (`lib/money`, no provider, no card data), safety/Fanvue locks
and account settings (`lib/safety`, `lib/account`, migration 0011).
Owner must run migrations 0009, 0010, 0011, then 0012 (chosen plan
prices: Free $0, Starter $19/month, Pro $39/month) in reelwright-test,
then `supabase/verify.sql`. Generation Studio scope (owner, 2026-12-29)
is also built locally: images included on every plan in any offered
style (text-to-image and image-to-image), video beyond trailers via
text-to-video/image-to-video/video-to-video (Free text/image-to-video
max 10s, Starter all modes max 60s, Pro max 180s), multi-character cast
(cap 6), and the approved voice plan: ready voices on every plan,
designed voices plus up to 2 cloned voices on Starter, up to 10 cloned
on Pro, own/licensed cloning only with the saved permission statement,
Fanvue clone lock, report/block, Chatterbox first to test, lip-sync
later (recipes/generation/VOICE-PLAN.md). Migrations 0013 then 0014
must be run after 0012, then verify.sql. No generation mode is
live until its ComfyUI workflow/models are supplied, tested and set
live; Studio requests wait honestly as waiting_setup until then.

## Tech stack

- Next.js 16 (App Router) with TypeScript in strict mode
- Tailwind CSS 4
- next-themes for light and dark mode
- Supabase for database and login, via `@supabase/supabase-js` and
  `@supabase/ssr`
- Hosted on Vercel, code on GitHub
  - Live site: https://reel-wright.vercel.app (redeploys on every push to
    `main`)
  - Repository: https://github.com/khaleedadedeji16-tech/ReelWright
- Package manager: npm

Next.js 16 differs from older versions (see the note imported from
AGENTS.md above). Check the docs in `node_modules/next/dist/docs/` before
using an API. `cacheComponents` is switched on in `next.config.ts`, so
request-time data (for example `cookies()`, which the Supabase server
client uses) must be read inside a `<Suspense>` boundary.

Things learned the hard way in this version (keep doing them):

- `lib/supabase/server.ts` calls `await connection()` first, so login data
  is always read at request time. Do not remove it.
- A server action must `redirect()` straight to the final page. Do not
  redirect to a page that `proxy.ts` will redirect again: the browser
  shows the right page under the wrong address.
- A form with controlled radio buttons or selects must submit through an
  `onSubmit` handler (see `app/onboarding/onboarding-form.tsx`), or the
  browser clears the choices when the server returns an error.

## Folder structure

```
proxy.ts              runs before every request: session refresh + access rules
app/
  icon.svg            the logo and browser tab icon (see "Design system")
  (marketing)/        public pages (the home page lives here)
  (auth)/             login, signup, forgot-password, reset-password,
                      check-email (+ _components/ for their forms)
  auth/callback/      where email links and Google sign-in come back to
  onboarding/         the role picker, shown once after first login
  (dashboard)/
    author/           author dashboard, books/, characters/, story-plans/, studio/, power/, posts/, results/, help/, ideas/
    creator/          creator dashboard, characters/, projects/, story-plans/, studio/, power/, posts/, results/, help/, ideas/
    fanvue/           Fanvue dashboard, personas/, story-plans/, studio/, power/, posts/, results/, help/, ideas/
  admin/              admin area
    users/ jobs/ power/ safety/ help/ ideas/ settings/ money/   control room
    recipes/          locked recipe list/edit + test results
    demo/             demo dashboards (mock data)
  r/[code]/           public tracked-link redirect (records click, no IP)
  api/helper/         PC Helper API: pair, heartbeat, jobs/claim|complete|fail
  api/billing/webhook payment webhook skeleton (verifies, applies nothing yet)
    styleguide/       the style guide page
components/
  ui/                 small reusable pieces (buttons, cards)
  dashboard/          dashboard display components
lib/
  auth/               access rules, session helpers, login actions
  dashboard/          dashboard view models (pure) and server loaders
  content/            content validation (pure), loaders and server actions
  power/              connect-power validation, loaders, actions, RunPod client
  secrets/            AES-256-GCM secret locking (core pure/tested, wrapper server-only)
  helper/             PC Helper pairing codes/tokens and API logic
  jobs/               story-day job queue action
  engagement/         tracked links, results, post planning (validation/loaders/actions)
  support/            Help tickets and ideas (validation/loaders/actions)
  recipes/            Recipe 1 pack definition + pure pack validation
  money/              plans, limits, checkout honesty, webhook verify
  generation/         Studio catalog/entitlements/validation, loaders, actions
  safety/             account status + Fanvue adult lock checks/actions
  account/            settings page loaders/actions
recipes/recipe-1/     Recipe 1 pack docs, JSON mirrors, 20-video checklist
recipes/generation/   per-mode workflow specs, friend handoff checklist, long-video plan
worker/               RunPod ComfyUI handler skeleton (Python stdlib)
helper/               PC Helper CLI skeleton (plain Node, zero deps)
  ai-helper/          "Ask Reel" templates, optional provider, actions/loaders
  admin/              admin recipe + control-room validation, loaders, actions, audit
  supabase/           Supabase client helpers (browser, server, admin)
  demo-data/          the ONLY place mock data may live
  database.types.ts   TypeScript types that match the database
supabase/
  migrations/         numbered SQL files, in the order they must run
  all-in-one.sql      every migration in one file (generated)
  verify.sql          lists each table's security status
scripts/
  combine-migrations.mjs   builds all-in-one.sql (npm run db:combine)
```

Folders in brackets, like `(marketing)`, are route groups: they organise
files and do not appear in the URL. Empty folders hold a `.gitkeep` file
so git tracks them; delete it when the folder gets real files.

### Supabase helpers

- `lib/supabase/client.ts` — `createClient()` for Client Components.
- `lib/supabase/server.ts` — `await createClient()` for Server Components,
  Server Functions and Route Handlers.
- `lib/supabase/admin.ts` — `createAdminClient()`, server code only. Uses
  the service role key and skips all row level security. See "Database".
- `lib/supabase/env.ts` — reads the environment variables;
  `hasSupabaseEnv()` reports whether they are set without exposing them.

The login session is refreshed on every request by `proxy.ts`.

### Environment variables

Listed in `.env.example`. Real values go in `.env.local` (ignored by git)
and in the Vercel project settings.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — secret, server only. Must never get the
  `NEXT_PUBLIC_` prefix.
- `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN` — `true` shows the "Continue with
  Google" button. Default `false`.
- `REELWRIGHT_SECRET_ENCRYPTION_KEY` — secret, server only. Base64 for
  exactly 32 random bytes; locks stored RunPod keys/social tokens with
  AES-256-GCM (`lib/secrets`). Different key per environment (Preview vs
  Production). Missing/invalid means new secrets are refused, never stored
  plain. Losing/changing it makes stored secrets unreadable until key
  rotation exists; keep a copy in a password manager.
- `REELWRIGHT_SECRET_KEY_VERSION` — positive whole number, start at `1`.
  Stored on each secret row; only change during planned key rotation.
- `NEXT_PUBLIC_SITE_URL` — the site's own address, used for links in
  auth emails and Google sign-in (see `lib/auth/site-url.ts`). Auth
  links are never built from request headers. Production uses the live
  address; a Vercel preview may leave it empty to use the preview's own
  address; local development may leave it empty for
  `http://localhost:3000`. Never point a test database at the live
  site. The matching `/auth/callback` address must also be allowed in
  the Supabase dashboard (Authentication > URL Configuration).

- `REELWRIGHT_BILLING_PROVIDER` / `REELWRIGHT_BILLING_API_KEY` /
  `REELWRIGHT_BILLING_WEBHOOK_SECRET` — money step. No provider is
  connected yet; checkout is disabled and the webhook refuses requests
  without the secret. API key and webhook secret are server-only.

When a later step needs a new variable, add it to `.env.example` with an
empty value and list it here.

## Rules (apply to every step)

1. **One dashboard, two data sources.** Each dashboard is built as display
   components that only show the data they are given. Real pages pass
   database data; admin demo pages pass mock data to the same components.
2. **Mock data lives only in `lib/demo-data`** and is only imported by
   pages under `app/admin/demo`. Real user pages never use mock data.
3. **All colours come from named design tokens** with a light and a dark
   value. No hard-coded colour values in components. See "Design system"
   below.
4. **Build only what the current step asks for.** If something seems
   missing, ask instead of adding it.
5. **Never commit secrets.** Keys live in `.env.local` only.
6. **Before saying a step is done, run the linter and a production build
   and fix any errors.**

## Design system

**New pages must be built from the components and tokens below. Never
invent a new colour, and never write a colour value (hex, rgb, a Tailwind
palette name) in a component.** Tailwind's built-in colour palette is
switched off in `app/globals.css`, so classes like `bg-red-500` do not
exist. If a design needs a colour or component that is not here, ask first.

**The one exception is the logo file, `app/icon.svg`.** The colours
written inside that one file are allowed. It is both the browser tab icon
and the picture shown by the `Logo` component. Nothing else may contain
colour values.

The style guide page at `/admin/styleguide` (admins only) shows everything
in both modes. When a component is added or changed, update that page too.

### Colour tokens

Defined once in `app/globals.css` (`:root` for light, `.dark` for dark) and
connected to Tailwind in the `@theme` block. The approved light values must
not be changed.

| Token | Tailwind name | Used for |
| --- | --- | --- |
| `background` | `bg-background` | page background |
| `surface` | `bg-surface` | cards, side menu |
| `text` | `text-foreground` | main text |
| `text-muted` | `text-muted` | secondary text |
| `border` | `border` (the default), `bg-border` | card and divider lines |
| `border-strong` | `border-border-strong` | outlined buttons |
| `input-border` | `border-input-border` | outline of Input, Textarea and Select (at least 3 to 1 against `surface`) |
| `accent` | `bg-accent` | primary buttons, progress bars, focus ring |
| `accent-contrast` | `text-accent-contrast` | text on accent |
| `accent-soft` | `bg-accent-soft` | active menu item, info badge |
| `accent-soft-text` | `text-accent-soft-text` | text on accent-soft |
| `success-soft` / `success-text` | `bg-success-soft` / `text-success-text` | success badge |
| `warning-soft` / `warning-text` | `bg-warning-soft` / `text-warning-text` | warning badge |
| `danger-soft` / `danger-text` | `bg-danger-soft` / `text-danger-text` | danger badge, form errors |
| `inverse` / `inverse-contrast` | `bg-inverse` / `text-inverse-contrast` | floating assistant button |
| `overlay` | `bg-overlay` | dimmed layer behind the phone menu |

Contrast rules (all listed pairs reach at least 4.5 to 1 in both modes):

- Use a text token only on the background it is paired with above.
  `text` and `text-muted` may go on `background`, `surface` and `border`.
- **Do not use `accent` as a text colour.** In dark mode it does not reach
  4.5 to 1 on dark backgrounds. For coloured text use `accent-soft-text`.

### Other tokens

- Corner radius: `rounded-control` (8px, buttons and inputs),
  `rounded-card` (12px), `rounded-pill` (fully round).
- Spacing: Tailwind's normal scale, one step is 4px (`p-4` is 16px).
- Shadow: `shadow-float`, the one soft shadow, for floating elements only.
- Fonts: `font-sans` is Inter (body, the default); `font-heading` is Space
  Grotesk (headings and big numbers). Base text is 14px, line height 1.45.

### Light and dark mode

next-themes, set up in `components/ui/theme-provider.tsx` and used in
`app/layout.tsx`. It follows the device on first visit, remembers the
choice, and puts a `dark` class on `<html>`. Components normally need no
`dark:` classes because the tokens change value by themselves.

### Components

In `components/ui`:

- `button.tsx` — `Button` (variants `primary`, `secondary`, `ghost`; sizes
  `md`, `sm`; `loading`, `disabled`). `buttonStyles()` gives the same look
  to a link.
- `card.tsx` — `Card` with optional `title` and `action`.
- `badge.tsx` — `Badge` (`neutral`, `info`, `success`, `warning`, `danger`).
- `input.tsx`, `textarea.tsx`, `select.tsx` — `Input`, `Textarea`,
  `Select`. Each takes a `label` and an optional `error` message.
- `field.tsx` — `Label`, `FieldError` and `Field`, the shared parts of the
  form controls.
- `table.tsx` — `Table` (scrolls sideways when too wide), `TableHead`,
  `TableBody`, `TableRow`, `TableHeaderCell`, `TableCell`.
- `progress-bar.tsx` — `ProgressBar`.
- `avatar.tsx` — `Avatar`, round, shows initials when there is no picture.
- `empty-state.tsx` — `EmptyState` (title, one line of help, one action).
- `skeleton.tsx` — `Skeleton` loading placeholder.
- `checkbox.tsx` — `Checkbox` with a `label` and optional `error`.
- `choice-card.tsx` — `ChoiceCard`, a large radio-button card for picking
  one option from a few.
- `logo.tsx` — `Logo`, the site mark. Always show the site name beside it.
- `centered-page.tsx` — `CenteredPage`, logo on top and a centred column
  (login pages, onboarding).
- `theme-toggle.tsx` — `ThemeToggle`.
- `theme-provider.tsx` — `ThemeProvider` (used once, in the root layout).
- `icons.tsx` — the small set of line icons. Add new icons here.

In `components/dashboard`:

- `app-shell.tsx` — `AppShell`, the frame for all three dashboards and the
  admin area: side menu (logo, site name, role badge, nav links, bottom
  info card slot, `sidebarAccount` slot, theme toggle), page heading
  (title, subtitle, actions),
  content, and an optional floating assistant button (pass
  `assistantLabel={null}` to hide it until the AI helper exists; dashboards
  hide it so there are no dead buttons). Everything
  it shows comes in as props; it must never contain role-specific content.
  Pass `activeHref` to highlight the current page's link.
- `logout-button.tsx` — `LogoutButton`, goes in the `sidebarAccount` slot.
- `protected-area.tsx` — `ProtectedArea`, wraps a protected layout and
  runs the server-side access check (see "Auth and access").
- `role-dashboard.tsx` — `RoleDashboard` and `AdminHomeDashboard` display
  components plus shared dashboard pieces (`DashboardStatCard`,
  `DashboardChecklist`, `DashboardList`, `PowerCard`). They only show the
  view model they are given: real pages pass loader data, admin demo pages
  pass mock data from `lib/demo-data` to the same components.
- Content pages use `ContentShell` + `roleNavLinks` for real role
  navigation (admin demos keep in-page anchors), shared list/detail views
  in `components/dashboard/content-pages.tsx`, and controlled client forms
  in `components/dashboard/content-forms.tsx` (onSubmit pattern, as in
  onboarding). Actions in `lib/content/actions.ts` re-check role access
  with `requireAccess`, validate input with `lib/content/validation.ts`,
  use the normal server client, filter every read/write by
  `user_id = viewer.id`, and verify linked book/character/persona
  ownership before saving. Persona `approval_status` and story
  status/recipe/approval/file/post fields are never sent by these actions.
  Story creation inserts the plan then its day cards and deletes the plan
  again if day creation fails. If migration 0009 is not in the database
  yet, story-plan pages show a plain setup-needed card instead of
  crashing; books/characters/personas/projects use pre-0009 tables. No
  file uploads or cover/reference URL fetching yet.
- Dashboard loaders live in `lib/dashboard/loaders.ts` (server only) and
  view-model types/helpers in `lib/dashboard/view-models.ts` (pure, tested).
  Role loaders use the normal Supabase server client, never the admin
  client, and every user-data query explicitly filters `user_id = viewer.id`
  (the Fanvue profile safety row filters `id = viewer.id`). Queries are
  bounded and run in parallel. If migration 0009 tables are not in the
  database yet, those sections show empty/zero states and log server-side;
  access/auth errors are still handled by `requireAccess` before loading.

- Connect power (`/author/power`, `/creator/power`, `/fanvue/power`) uses
  shared components/actions in `components/dashboard/power-*.tsx` and
  `lib/power`. RunPod save creates the connection as `pending` and stores
  the API key only as an AES-256-GCM bundle (AAD binds user + connection)
  via the admin client after `requireAccess`; the key is never returned or
  shown. Test calls only `https://api.runpod.ai/v2/{endpoint_id}/health`
  with a timeout and no redirects; endpoint IDs are validated as
  identifiers, never URLs (SSRF guard). Only a passed health test sets
  `active`/green — saved-but-untested stays red, and health is not a test
  video. Disconnect deletes secret then connection.
- PC Helper pairing: the signed-in owner makes a 12-character code
  (15 minutes, one use, hashed in server-only
  `pc_helper_pairing_codes`). `POST /api/helper/pair` consumes it and
  returns a bearer token once; only its SHA-256 hash is stored in
  server-only `pc_helper_tokens`. `heartbeat`, `jobs/claim`,
  `jobs/complete` and `jobs/fail` require that token. Claim leases one
  queued/expired job assigned to that helper (15-minute lease, attempt
  limit, conditional update) and returns only the frozen workflow
  snapshot + input blanks — never secrets, never code to execute. Fail
  requeues while attempts remain, else marks job and story day failed.
  The Helper app itself is not built yet; file upload/return is later.
- Story-day jobs: "Make this video" (`lib/jobs/actions.ts`) re-checks
  access, ownership, scene words, the Fanvue lock (18+ declaration + ID
  check passed + persona approved, else nothing queues), duplicate active
  job, a live recipe (plan-assigned, else the single live recipe), and
  ready power (ready PC first, then tested/active RunPod). It inserts a
  `queued` job with idempotency key, `max_attempts` 3, story-day/power
  links, recipe version and frozen snapshot. Migration 0010 adds the
  one-active-job-per-story-day unique index backstop. RunPod jobs wait
  safely until the RunPod runner/template step; PC jobs are claimable by
  the Helper API.
- Admin recipes (`/admin/recipes`) lists/edits `workflow_templates`
  metadata, recipe key, status and workflow/input-map/model-manifest JSON
  (validated objects, no file upload yet), records `recipe_test_results`,
  sets live recipes active with approval/lock metadata, and writes an
  `admin_audit_log` row. Actions re-check admin after `requireAccess`.
- Posts/Results (`/{role}/posts`, `/{role}/results`, `lib/engagement`):
  post planning creates one `scheduled_posts` summary plus one
  `post_targets` row per platform. ReelWright does **not** post directly
  yet: users copy/download the caption pack, post by hand, then mark each
  target posted with its live URL. Fanvue separation is enforced in
  validation and UI: public promo targets never include Fanvue, and
  Fanvue-only posts target Fanvue alone; author/creator cannot pick
  Fanvue. Tracked links are server-created with random codes; the public
  `/r/[code]` route records referrer host, coarse browser family, bot
  flag and optional country — never an IP address — then redirects only
  to the stored destination. Results show clicks/conversions/best post;
  manual conversions (sales/followers/paid fans) are entered by the owner
  of the link. Bot-flagged taps still count in the database counters.
- Help/Ideas (`/{role}/help`, `/{role}/ideas`, `lib/support`): "I need
  help" and "Money problem" create help tickets; "I have an idea" creates
  an idea (never a ticket). Tickets can carry sanitized page path and
  owned job/story/post context. Internal notes are admin-only. Ideas are
  readable by signed-in users, with votes kept by trigger.
- AI helper (`components/dashboard/ai-helper-panel.tsx`, `lib/ai-helper`):
  hideable "Ask Reel" corner panel on real role dashboards/content pages
  (not admin/demo). Local deterministic templates answer by default;
  the optional provider is env-gated, guardrail refusals never reach it,
  secret-like text is stripped, and any provider failure falls back to
  local help. Daily usage is counted in `ai_helper_usage_daily` and
  deleting a chat does not reset it. Reel never posts, spends money,
  starts jobs, or sees keys. If migration 0009 is missing it still
  answers locally and says the chat was not saved.
- Admin control room (`/admin/users|jobs|power|safety|help|ideas|settings`
  plus recipes/demos/styleguide, `lib/admin/control-*`,
  `components/dashboard/admin-shell.tsx` + `admin-nav.ts`): bounded lists,
  plain error labels, job retry/cancel, safety decisions, help replies
  with internal notes, idea status, and honest read-only Settings setup
  checks (env booleans only, migration probes, plan list; no fake
  controls). Secret tables are never queried and endpoint IDs are masked.
  Admin actions write `admin_audit_log` rows without bodies/notes/secrets;
  an audit failure is logged and does not block the action.
- Recipe 1 pack (`lib/recipes`, `recipes/recipe-1`): pure validation
  separates structurally valid from ready; placeholder models/checksums/
  node ids block readiness. Admin "Import Recipe 1 pack" seeds
  `workflow_templates` as testing/inactive and never touches a live
  recipe. It must not go live until real models/nodes are filled in and
  the 20-video checklist passes. `worker/` (RunPod) and `helper/` (PC)
  validate job payloads, call local ComfyUI only, never run shell code
  from payloads, and return an output filename reference; file
  upload/storage return and the server-side RunPod runner are later.
- Money (`/{role}/plans`, `/admin/money`, `lib/money`): monthly plans
  chosen by the owner on 2026-12-29 and seeded idempotently by
  migration 0012 (`PLAN_CATALOG` in `lib/money/validation.ts` is the
  code mirror; keep them in step): Free $0 (3 open story plans, 20 Ask
  Reel questions/day, 3 connected accounts), Starter $19/month (10,
  100, 6), Pro $39/month (unlimited story plans, 300, 12). Users pay
  for their own RunPod or use their own PC; prices never include GPU
  time. No provider price ids, no card data, checkout honestly
  disabled until a provider is chosen and an adapter built. Story-plan
  creation and Ask Reel enforce effective limits (env daily cap stays a
  hard ceiling); connected-account limit is displayed until connecting
  accounts exists. Webhook verifies a generic HMAC signature and
  applies nothing yet (202 accepted-not-applied). Admin plan edit,
  grant-free-month and cancel-record actions are audit-logged.
- Generation Studio (`/{role}/studio`, `lib/generation`,
  `components/dashboard/studio-*.tsx`, migrations 0013/0014): shared form for
  text-to-image/image-to-image (positive+negative prompt, style choice,
  reference/cast, background/outfit/character edit instruction) and
  text-to-video/image-to-video/video-to-video (films, faceless
  animation, book films, Fanvue). Plan entitlements are code by plan
  code: images every plan/any style; Free video text/image max 10s;
  Starter all modes max 60s; Pro max 180s. Cast cap 6 saved
  characters/personas plus named extras. Voice: ready/preset catalog
  on every plan (preset code frozen on the request); designed voices
  (structured adult-only fields) and cloned voices on Starter (max 2)
  and Pro (max 10), enforced server-side with the cloned count;
  cloned requires own/licensed basis + consent statement
  `voice-consent-v2`, Fanvue clones need the Fanvue lock, sample
  guidance 30-60s best/10s min WAV/MP3, browser recording is local
  preview/download only, sample metadata only until private
  upload/storage exists, no audio blobs in DB or browser storage.
  Saved voices stay pending_sample; users can delete (clears sample
  details) or report a voice, admin can block/unblock with a reason
  (Admin Safety, audit-logged); blocked voices cannot be chosen.
  Worker/helper refuse cloned without consent, unknown preset codes,
  and non-adult designed fields. A request queues a job only when a live
  workflow_template with the exact mode recipe_key
  (generation-text-to-image etc.) and ready power both exist; otherwise
  it is saved waiting_setup with plain words. Fanvue public promo and
  Fanvue-only are separate; Fanvue-only keeps the adult lock. Long
  video is planned as <=15s scene clips stitched, never one giant
  generation. Per-mode workflow specs and the exact friend handoff
  checklist live in `recipes/generation/`.
- Safety/account (`/{role}/settings`, `/admin/safety`, `lib/safety`,
  `lib/account`, migration 0011): profiles gain account_status
  (active/warned/blocked/closed) + warning/block/close/delete-request
  fields; users read own status, only admin/server writes it.
  Blocked/closed non-admins may open only Settings/Help (appeal);
  server actions also gate making/posting/editing. Fanvue adult lock =
  18+ declaration + id_check_status passed + persona approved; public
  promo planning stays open, Fanvue-only jobs/posts/links stay locked.
  Admin persona approval queue, ID status (status only, no documents),
  warn/block/close/reactivate with audit. Settings: display name/time
  zone, password reset link, log out everywhere, delete-account request
  (help ticket + marker, nothing deleted yet), safety report form.
  Onboarding shows the signed-in email with log-out/switch-account;
  an admin with no role can open /admin.
- Auth failures log safely server-side via `lib/auth/error-log.ts`
  (operation, code, status, redacted message) for Vercel runtime logs;
  user-facing anti-enumeration messages are unchanged. Never log email,
  password, codes or tokens.

- Marketing homepage (`app/(marketing)/page.tsx`) + `components/marketing`
  (CSS/SVG demo visual, scroll `Reveal`, pointer `Tilt`): sticky nav with
  Log in/Sign up, hero promise, three audiences, six steps, features,
  bring-your-own-power, safety, FAQ, CTA, footer. Demo numbers are always
  labelled sample; no external images, no fake customer claims, and
  not-yet-built features (direct posting, payments, adult generation)
  are worded as in-build/planned/locked.
- Auth pages use a split-screen `AuthShell` (demo visual + benefits beside
  the form; form first on phones), show/hide password, sign-up strength
  guidance, loading labels, and error messages that take focus. Auth
  actions and anti-enumeration wording are unchanged.
- Motion is CSS transforms/transitions only (no 3D library): `rw-*`
  utilities in `app/globals.css` (gradient text, glow orbs, lift, float,
  reveal, shimmer, phone tilt, timeline) using design tokens only.
  `prefers-reduced-motion` disables animation/tilt/reveal transforms.
  Empty real dashboards show a clearly labelled sample preview card;
  mock data still lives only in `lib/demo-data` (admin demos) and the
  homepage/auth demo visuals — never as fake database rows or real data.

Also: `lib/cn.ts` — `cn()` joins class names.

### Accessibility rules

- Use real `button`, `a`, `input` and `label` elements. No click handlers
  on `div`s.
- Keep the global keyboard focus ring (in `app/globals.css`); never remove
  outlines.
- Clickable targets are at least 44px tall. (Small buttons look 32px but
  have an invisible 44px hit area.)
- Icon-only buttons need an `aria-label`.

## Auth and access

Login is Supabase Auth: email and password with email confirmation
(password at least 8 characters), and optional Google sign-in behind
`NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN`.

### Who can open what

The rules live in ONE function, `resolveAccess()` in `lib/auth/access.ts`.
Change the rules there and nowhere else.

- `/author`, `/creator`, `/fanvue`, `/admin` and `/onboarding` need a
  logged-in user. Otherwise: the login page, with
  a `next` value so they return afterwards.
- Logged in with no role: always sent to `/onboarding`.
- Logged in with a role: `/onboarding` and the auth pages (`/login`,
  `/signup`, `/forgot-password`, `/check-email`) send them to their own
  dashboard. `/reset-password` is the exception: it stays open to any
  logged-in user, because the emailed reset link logs them in first.
- Opening another role's dashboard sends them to their own.
- `/admin` and everything under it needs `is_admin`. Everyone else gets
  the normal "not found" page (a real 404), so the admin area is not
  revealed.
- Admins may open all three dashboards. An admin's home is still the
  dashboard of the role they picked.

### Where the rules are applied (always both)

1. `proxy.ts`, before the request reaches the page.
2. On the server, inside every protected layout (`ProtectedArea`) AND at
   the top of every protected page: `const viewer = await
   requireAccess("/author")` from `lib/auth/session.ts`. Layouts alone are
   not enough, so every new protected page must call `requireAccess`
   itself. It also returns the logged-in user (`Viewer`).

`getViewer()` (same file) returns the logged-in user or null. It asks
Supabase to confirm the session rather than trusting the cookie.

### How the role gets set

- The database does not let users write `role`, `age_confirmed` or
  `age_confirmed_at` (migration 0008).
- `/onboarding` collects display name, time zone (pre-filled from the
  browser) and one of the three roles. Fanvue creator requires ticking
  "I confirm I am 18 or older."
- `completeOnboarding` in `app/onboarding/actions.ts` (server code) checks
  who is logged in, validates the form, then saves with the admin client
  using an update that only matches while `role` is still empty. So a role
  is set once and cannot be changed; changing it means contacting support.
- For Fanvue it also sets `age_confirmed` and `age_confirmed_at`. This is
  only a self-declaration. Real ID checks and adult content generation are
  step 11 and stay locked until then.

### Other auth rules

- Error messages must never reveal whether an email has an account. Login
  has one message for every failure; sign-up and forgot-password always
  lead to the same "check your email" page.
- Any "return to this page" value goes through `safeInternalPath()`
  (`lib/auth/safe-path.ts`), which only accepts paths inside this site.
- Messages chosen by the address (for example `/login?error=link`) come
  from a fixed list. Never show text taken from the address.
- All login actions are in `lib/auth/actions.ts`. `/auth/callback` handles
  email links and Google.
- Auth email and Google links are built from `getSiteOrigin()`
  (`lib/auth/site-url.ts`), never from request headers, so a crafted
  request cannot make Supabase email a link to another site.
- Changing a password ends every other signed-in session
  (`signOut({ scope: "others" })`); the current session stays signed
  in. Logging out is explicitly global (every device). If Supabase
  asks for reauthentication, the user is told to request a fresh reset
  link rather than shown a dead-end error.

## Database

Supabase (Postgres). The schema lives in `supabase/migrations` as numbered
SQL files. **Claude cannot reach the Supabase project and must never try
to apply SQL.** The owner runs the SQL by hand in the Supabase SQL Editor.

### Rules for database changes

- **Every new table must turn on row level security and get its policies
  and permissions (grants) in the same migration that creates it.**
- Never edit a migration that has already been delivered. Add a new file
  with the next number.
- After adding a migration: run `npm run db:combine`, update
  `lib/database.types.ts` to match, update the table list below, and tell
  the owner exactly which file(s) to run.
- Each table follows the same pattern: uuid `id`, `created_at`,
  `updated_at` (kept current by the `set_updated_at` trigger), a `user_id`
  owner column with an index, enums for fixed lists.
- Permissions are explicit. Each migration first revokes everything from
  `anon` and `authenticated`, then grants only what is needed. Signed-out
  visitors (`anon`) have no access to any table.
- No mock or sample rows in the database, ever (mock data lives in
  `lib/demo-data` only).

### Tables

People
- `profiles` — one row per user (same id as `auth.users`): display name,
  role, is_admin, time zone, plan, age_confirmed, age_confirmed_at,
  id_check_status. Only the ID check status is stored, never documents.
  `age_confirmed` is a self-declaration, not an ID check. Migration 0011
  adds account_status (active/warned/blocked/closed), warning_count,
  blocked_reason/at, closed_at, delete_requested_at — admin/server only.
- `user_roles` — every role a user holds, with one `is_primary` row.
  Migration 0009 mirrors `profiles.role` into the primary row by trigger,
  so onboarding/access keep reading `profiles.role` today. Migration path
  for a second role: server code adds a row here (Fanvue still needs age
  confirmation/approval), then access code is taught to read this table,
  and only then may `profiles.role` be retired. Users never write it.

Creative work
- `files` — every uploaded or generated file. Stores only the storage key
  (files will live in Cloudflare R2; no Supabase storage buckets), plus
  size, dimensions and safety_status.
- `books` — an author's book, with links to manuscript and cover files.
- `characters` — saved characters, optionally linked to a book.
- `personas` — Fanvue personas, with an approval_status.
- `projects` — one piece of work (trailer, clip, image post and so on),
  optionally linked to a book and a persona.
- `scenes` — the storyboard rows of a project, in `position` order.
- `story_plans` — one linked story for one audience/goal (author/book
  sales, creator/followers, Fanvue/paid fans), with book/character/persona
  links, the locked recipe reference/version, destination URL, dates and
  status. Recipe and status are server-set.
- `story_days` — one row per story day: scene words, hook, caption,
  hashtags, status, and links to project/scene/file/post/tracked link.
  Status, approval, file and post links are server-set.

Generation
- `workflow_templates` — locked ComfyUI recipes uploaded by the admin,
  with a stable `recipe_key`, version, life-cycle `status`
  (draft/testing/live/paused/retired), model manifest and approval
  metadata. `is_active` is kept for compatibility; live means active.
- `recipe_test_results` — proof a recipe works: total/good/failed videos,
  average time and cost. Admin only.
- `jobs` — one generation job: status, GPU source, cost, credits, story
  day, PC helper / GPU connection, attempt limits, worker lease
  (owner + expiry), idempotency key, plain `error_code`, recipe version
  and a frozen workflow snapshot.
- `generation_requests` / `generation_request_cast` (migrations
  0013/0014) — Studio image/video requests (mode, destination,
  prompts, style, aspect, duration, plan snapshot,
  reference/source/voice links incl. voice_preset_code snapshot,
  recipe/job links, waiting_setup until workflow+power ready) and up
  to 6 cast members per request. Users read own; server code writes.
- `voices` (migrations 0013/0014) — preset/designed/cloned voice
  records. Cloned requires own/licensed ownership + consent
  attestation/version; designed fields are structured and adult-only;
  preset_code names a catalog ready voice; blocked_reason/at/by record
  an admin block (status disabled). Sample is a files link + metadata
  only, never audio in the database. Delete is a status/deleted_at
  marker by server code and clears sample/provider details.
  `safety_reports.voice_id` (0014) links a voice report.
- `gpu_connections` — a user's own GPU setup (no secrets), with a display
  name for the connect-power page and admin room. Migration 0010 adds
  `last_error_code` for the plain RunPod test result. `pending`/`error`
  is saved-but-not-ready; only `active` (health test passed) is green.
- `pc_helpers` — one linked PC running the Helper app: name, app/ComfyUI
  versions, GPU summary, readiness/status and last-seen time. No pairing
  tokens or other secrets. Pairing/heartbeat are server code.
- `pc_helper_pairing_codes` / `pc_helper_tokens` (migration 0010) —
  SHA-256 hashes only, RLS on with no policies, service role only.
  Pairing codes expire in 15 minutes and work once; helper tokens are
  returned to the Helper app once and revoked on disconnect.

Results
- `tracked_links` — one short code per post/story day pointing at the
  destination URL, with click/conversion counters kept by trigger.
  Server-created; users read their own and may disable a link.
- `link_clicks` — click/conversion events. No raw IP addresses are stored:
  only referring host, coarse browser family and optional country code.
  Server-recorded; users read their own.

Money
- `subscription_plans` — monthly/yearly ReelWright plans and their limits
  (story plans, AI helper chats per day, connected accounts). Active
  plans are readable by signed-in users; only admins write them. No plan
  rows are seeded by migrations.
- `subscriptions`, `payments`, `refunds` — provider ids, statuses,
  amounts, currency and periods only. Never card data. Users read their
  own; all writes are server code from provider webhooks/actions.
  `profiles.plan` remains a plain-text summary until app code reads
  subscriptions.
- `credit_wallets` — one per user: `balance` (all credits owned, including
  held) and `held` (reserved for running jobs). Available = balance - held.
- `credit_transactions` — the ledger. `amount` is always positive and
  `kind` says what happened. Rows are never edited or deleted.
- Credit tables are kept for now even though monthly plans are preferred;
  removing them is a later, separate migration and product decision.

Publishing
- `connected_accounts` — a user's linked social account (no secrets),
  including the granted `scopes`.
- `scheduled_posts` — the post content/summary row: file, caption,
  hashtags, time, story day and tracked link. Its `platforms`, `status`,
  `post_url` and `error_message` columns are compatibility summaries.
- `post_targets` — one row per platform a post goes to, each with its own
  connected account, status, scheduled/posted times, live `post_url`,
  external id, attempts, worker lease, idempotency key and plain error.
  This is the per-platform source of truth; server code maintains the
  `scheduled_posts` summary. Keeping Fanvue targets separate from public
  promo targets is a safety rule, not just bookkeeping.

Help, AI helper, safety and admin
- `help_tickets` / `help_messages` — direct contact with the owner about
  problems and money issues, optionally carrying the page, failed job,
  story/post and power readiness. Messages are immutable; internal notes
  are admin-only.
- `ideas` / `idea_votes` — user improvement ideas with votes. Signed-in
  users can browse ideas; status and the cached vote count are
  server/admin controlled.
- `ai_helper_chats` / `ai_helper_messages` — helper conversations.
  Users may add only their own words from the browser and may delete
  chats/messages. Assistant replies, model, tokens and cost are
  server-written.
- `ai_helper_usage_daily` — one row per user per UTC day counting chats,
  messages, tokens and cost, kept by trigger for plan limits. Deleting a
  chat does not reset usage.
- `safety_reports` — flagged/reported content and the moderation
  decision. Reporters read their own reports; subjects do not. Decisions
  are admin/server only. Migration 0011 adds story_plan_id/job_id context
  links (must be the reporter's own work) and general reports.
- `admin_audit_log` — admin control-room actions. Admins read it; only
  server code inserts; nobody updates or deletes through the API roles.
  Metadata must never contain secrets.

Secrets
- `gpu_connection_secrets` — RunPod API keys.
- `connected_account_secrets` — social login tokens.
- Both have row level security on and **no policies at all**, so only
  server code with the service role key can touch them. Migration 0009
  adds encryption support fields (`ciphertext`, `nonce`, `key_version`,
  `algorithm`, `encrypted_at`) and a check that a row holds either the
  legacy plaintext form or the encrypted bundle, never both. For
  connected accounts the ciphertext is expected to hold the token pair as
  one encrypted JSON bundle. App code now encrypts/decrypts with
  AES-256-GCM (`lib/secrets`, AAD binds user/table/row) and refuses new
  secrets when `REELWRIGHT_SECRET_ENCRYPTION_KEY` is missing/invalid —
  there is no plaintext fallback for new secrets. Still do not store real
  keys in an environment until that env key is set there and this code is
  deployed and tested there.

A trigger on `auth.users` (`handle_new_user`) creates the profile and the
credit wallet when someone signs up.

### Security rules

- Row level security is on for every table.
- Users can read only their own rows. Admins can read every table except
  the two secrets tables (and internal help notes stay admin-only).
  Admin status is checked with `public.is_admin()`, a security definer function, so policies do not
  loop back on `profiles`.
- A row may only link to things its owner owns (the `owns_file`,
  `owns_book`, `owns_persona`, `owns_project` checks in the policies).
- What a signed-in user can change directly from the browser:

| Table | User can |
| --- | --- |
| `profiles` | read own; update only display_name and time_zone |
| `books`, `characters`, `projects`, `scenes` | read, add, change, delete own |
| `personas` | read, add, change, delete own; never approval_status. Editing a persona sets it back to pending |
| `scheduled_posts` | read, add, change, delete own content; status only draft or scheduled; not while posting. Never safety_status, post_url, error_message. Editing the file, caption or hashtags resets safety_status |
| `gpu_connections`, `connected_accounts` | read own, delete own (disconnect) |
| `files`, `jobs`, `credit_wallets`, `credit_transactions` | read own only |
| `user_roles` | read own only |
| `story_plans`, `story_days` | read, add, change, delete own content; never recipe, status, approval, produced file or post link |
| `tracked_links` | read own; disable own |
| `link_clicks`, `ai_helper_usage_daily` | read own only |
| `post_targets` | read, add, change, delete own draft/scheduled/failed targets; never posted state, live URL, attempts, lease or error |
| `pc_helpers` | read own, rename own, delete own (disconnect) |
| `pc_helper_pairing_codes`, `pc_helper_tokens` | nothing (server only, no policies) |
| `help_tickets` | read own, add own, reopen/resolve/close own |
| `help_messages` | read own ticket (not internal notes), add own words |
| `ideas` | read all signed-in ideas; add/change/delete own while open |
| `idea_votes` | read, add, delete own vote |
| `ai_helper_chats`, `ai_helper_messages` | read/add/delete own; browser adds only user-role messages |
| `safety_reports` | read own reports, add own report |
| `subscription_plans` | read active plans (admins: everything) |
| `subscriptions`, `payments`, `refunds` | read own only |
| `admin_audit_log` | nothing (admins: read only) |
| `generation_requests`, `generation_request_cast`, `voices` | read own only (server writes, incl. voice delete) |
| `workflow_templates`, `recipe_test_results` | nothing (admins: everything) |
| the two `_secrets` tables | nothing |

- Everything not in that table happens in **server code using
  `createAdminClient()`**: role (set once, in onboarding), age_confirmed,
  age_confirmed_at, is_admin, plan, id_check_status, all credit
  changes, creating and updating jobs (status, cost, GPU seconds,
  credits), creating and deleting files, approvals, safety results,
  connecting GPUs and social accounts, adding user roles, story recipe/
  status, story-day status/approval/file/post links, tracked-link
  creation and click recording, post-target posting state/attempts/lease/
  errors, PC helper pairing/heartbeat/readiness, help priority and admin
  replies, idea status, AI helper replies/usage, safety decisions, audit
  rows, subscription/payment/refund writes, generation requests/cast/voices,
  and anything touching secrets.
- `createAdminClient()` skips every rule above. Use it only in server
  code, only for those jobs, and always check who the signed-in user is
  first with the normal server client.
- Even the service role can only read and add ledger rows, not edit or
  delete them.

### TypeScript types

`lib/database.types.ts` matches the schema exactly, in the shape the
Supabase clients expect; all three client helpers are typed with it. Use
`Tables<"books">`, `TablesInsert<"books">`, `TablesUpdate<"books">` and
`Enums<"job_status">` in app code.

## Commands

- `npm run dev` — start the local dev server
- `npm run lint` — run the linter
- `npm test` — run the focused tests in `tests/` (Node's built-in test
  runner; no extra test dependency)
- `npm run build` — production build
- `npm run db:combine` — rebuild `supabase/all-in-one.sql`

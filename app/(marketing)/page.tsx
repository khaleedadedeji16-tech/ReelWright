import type { Metadata } from "next";
import Link from "next/link";
import { DemoVisual, FloatingSampleCards } from "@/components/marketing/demo-visual";
import { Reveal, Tilt } from "@/components/marketing/motion";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GENERATION_MODES, planGenerationLines } from "@/lib/generation/catalog";
import { formatPlanPrice, PLAN_CATALOG } from "@/lib/money/validation";

export const metadata: Metadata = {
  title: "ReelWright — Images, films and linked stories with your cast.",
  description:
    "ReelWright helps authors, creators and Fanvue creators make images and videos in any style, turn books and ideas into films and animation with multiple characters, plan linked stories, and measure results — using their own RunPod or PC.",
};

const navLinks = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#who", label: "Who it is for" },
  { href: "#studio", label: "Studio" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#safety", label: "Safety" },
  { href: "#faq", label: "FAQ" },
];

const audiences = [
  {
    badge: "Authors",
    title: "Sell more books",
    goal: "Best number: book sales",
    body: "Make book art, trailers and full film scenes with your whole cast. Turn your book into a linked story where every post carries its own tracked link to your book page, and see which day brought clicks and sales.",
    points: ["Books and multiple characters", "Images, trailers and book films", "Clicks and sales per post"],
  },
  {
    badge: "Creators",
    title: "Grow without guessing",
    goal: "Best number: new followers",
    body: "Make images and faceless animation without animating frame by frame. Plan a series once, create scenes with a cast, check each one, and learn which hooks bring people back.",
    points: ["Images and animation in any style", "Multiple characters and voices", "See your best post clearly"],
  },
  {
    badge: "Fanvue creators · 18+",
    title: "More paid fans, safely",
    goal: "Best number: new paid fans",
    body: "Public promo posts and Fanvue-only posts live in two separate boxes, and ReelWright says in big words where each post will go. Adult work stays locked until age check and persona approval pass.",
    points: ["Images and video for promo and Fanvue", "Promo and Fanvue-only kept apart", "Age check and persona approval first"],
  },
];

const steps = [
  {
    title: "Connect your power",
    body: "Use your own RunPod account, or your own PC with the ReelWright Helper. You pay for your own computer time, so you control the cost. A green light means tested and ready — saved is never shown as ready.",
  },
  {
    title: "Add your cast",
    body: "Add your book characters, creator cast, or Fanvue persona. ReelWright is not limited to one character: scenes can carry a cast of up to six, kept consistent across clips.",
  },
  {
    title: "Plan 7, 14 or 30 days",
    body: "Each day gets scene words, a hook, a caption and hashtags. Fourteen days is the sweet spot: long enough to build a story, short enough to finish.",
  },
  {
    title: "Make images and videos",
    body: "Text to image, image to image, text to video, image to video and video to video, in any offered style. Long videos are made as short scenes, checked, then joined. Nothing posts before you approve it.",
  },
  {
    title: "Plan your posts",
    body: "Choose where and when each approved video goes. Direct posting to each app is being built step by step; downloading and posting by hand always stays as a backup.",
  },
  {
    title: "See clicks, sales and fans",
    body: "Every post has its own tracked link. See views, clicks, book sales, new followers or new paid fans — then make more like your best post and stop what does not work.",
  },
];

const features = [
  {
    title: "Studio: images and films",
    body: "Images are included on every plan, any style, from words or from a reference image. Video goes beyond trailers into films and faceless animation, with multiple characters. Ready voices are on every plan; designed voices and up to 2 cloned voices start on Starter, up to 10 on Pro.",
  },
  {
    title: "AI helper",
    body: "A small helper character for better prompts, story choices, hooks and captions, plus plain explanations when something stops. It never posts or spends money for you. (In build.)",
  },
  {
    title: "Direct Help",
    body: "Message the owner from inside ReelWright about problems, money questions or ideas. Share what is broken, vote on improvements, get a reply in the app. (In build.)",
  },
  {
    title: "Tracked links",
    body: "One link per post, so a sale or a new fan can be credited to the exact day that caused it — not a guess at the end of the month.",
  },
  {
    title: "Approval before posting",
    body: "Every video waits for your yes. Bad or failed videos never post, and failures are explained in plain words with a clear next step.",
  },
  {
    title: "Admin safety room",
    body: "The owner watches failed jobs, flagged content and help messages from one private control room. Your keys are locked and never shown — not even to the owner.",
  },
];

const faqs = [
  {
    q: "Do I need my own RunPod or PC?",
    a: "Yes. ReelWright is bring-your-own-power: your videos are made on your RunPod account or your PC, so you control the cost and nobody else's queue slows you down. ReelWright charges for the story plan, recipes, posting tools and results — not GPU credits.",
  },
  {
    q: "Is my RunPod key safe?",
    a: "Make a new key in RunPod only for ReelWright. It is locked with strong encryption before saving, never shown again, and you can remove it in ReelWright or delete it in RunPod at any time. If secret locking is not set up on the server, ReelWright refuses to save the key at all.",
  },
  {
    q: "Does ReelWright post for me automatically?",
    a: "Posting tools are being built app by app, because each platform must approve access. Until an app is connected, you download the approved video and post it by hand. Either way, nothing ever posts before you approve the finished video.",
  },
  {
    q: "Can Fanvue creators make adult content here?",
    a: "Not yet. Fanvue work stays locked until real age/ID check and persona approval are working. Public promo posts and Fanvue-only posts are kept in separate boxes from day one, so they can never be mixed up.",
  },
  {
    q: "What does it cost?",
    a: "Free is $0, Starter is $19 per month, and Pro is $39 per month. Images are included on every plan. Free video is text-to-video and image-to-video up to 10 seconds; Starter adds video-to-video up to 1 minute; Pro goes up to 3 minutes. Your RunPod or PC cost stays yours. Payments are not switched on yet.",
  },
  {
    q: "Can I clone a voice?",
    a: "Ready voices are included on Free. Starter adds designed voices and up to 2 cloned voices; Pro allows up to 10 cloned voices. Cloning is only for your own voice, or a voice with clear written permission. No celebrity, famous, child or online-found voices. ReelWright saves the permission statement, lets you delete the voice, and can block accounts that clone without permission. Voice sample upload and cloning are still being connected and tested.",
  },
  {
    q: "I am not technical. Can I use this?",
    a: "That is the point. You answer simple questions — who is your character, what happens today, yes or no to this video — and ReelWright handles the recipe, the job queue and the tracking links behind the scenes.",
  },
];

function SectionHeading({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body?: string;
}) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <p className="font-heading text-sm font-semibold tracking-wide text-accent-soft-text uppercase">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-heading text-3xl font-semibold text-balance sm:text-4xl">{title}</h2>
      {body ? <p className="mt-3 text-base text-muted">{body}</p> : null}
    </Reveal>
  );
}

export default function HomePage() {
  return (
    <div className="rw-hero-bg flex flex-1 flex-col">
      <header className="sticky top-0 z-40 border-b bg-surface/85 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-control">
            <Logo size={32} />
            <span className="font-heading text-xl font-semibold">ReelWright</span>
          </Link>
          <nav aria-label="Homepage" className="order-3 flex w-full flex-wrap items-center gap-1 lg:order-none lg:w-auto lg:flex-1 lg:justify-center">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex min-h-11 items-center rounded-control px-3 font-medium text-muted transition-colors hover:bg-accent-soft hover:text-accent-soft-text"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <ThemeToggle />
            <Link href="/login" className={buttonStyles({ variant: "secondary" })}>
              Log in
            </Link>
            <Link href="/signup" className={buttonStyles()}>
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-2 lg:pt-20">
          <div className="rw-rise">
            <Badge variant="info">For authors, creators and Fanvue creators</Badge>
            <h1 className="mt-5 font-heading text-4xl font-semibold text-balance sm:text-5xl lg:text-6xl">
              Your cast. Images and films. <span className="rw-gradient-text">Real results.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              ReelWright makes images in any style and videos beyond trailers — book films, faceless
              animation and Fanvue media with multiple characters and voices — made on your own
              RunPod or PC, planned as linked stories, and measured by clicks, sales and new fans.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className={buttonStyles({ className: "px-6 text-base" })}>
                Sign up free
              </Link>
              <a href="#how-it-works" className={buttonStyles({ variant: "secondary", className: "px-6 text-base" })}>
                See how it works
              </a>
              <Link href="/login" className={buttonStyles({ variant: "ghost", className: "px-4 text-base" })}>
                Log in
              </Link>
            </div>
            <ul className="mt-8 flex flex-col gap-2 text-muted">
              {[
                "Your own RunPod or PC — you control the cost",
                "Images included on every plan, any style",
                "You approve every image and video before it can post",
                "Every post carries its own tracked link",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-pill bg-success-soft font-semibold text-success-text">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <FloatingSampleCards />
            <Tilt>
              <DemoVisual />
            </Tilt>
            <p className="mt-4 text-center text-sm text-muted">
              Demo preview drawn in code. Numbers are sample data, not customer results.
            </p>
          </div>
        </section>

        <section id="who" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
          <SectionHeading
            eyebrow="Who it is for"
            title="One engine, three faces"
            body="The steps are the same for everyone. Only the goal changes: book sales, new followers, or new paid fans."
          />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {audiences.map((audience, index) => (
              <Reveal key={audience.badge} delayMs={index * 120}>
                <article className="rw-lift flex h-full flex-col rounded-card border bg-surface p-6">
                  <Badge variant="info">{audience.badge}</Badge>
                  <h3 className="mt-4 font-heading text-2xl font-semibold">{audience.title}</h3>
                  <p className="mt-1 font-medium text-accent-soft-text">{audience.goal}</p>
                  <p className="mt-3 flex-1 text-muted">{audience.body}</p>
                  <ul className="mt-5 flex flex-col gap-2">
                    {audience.points.map((point) => (
                      <li key={point} className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-pill bg-accent" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 border-y bg-surface">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
            <SectionHeading
              eyebrow="How it works"
              title="From one character to measured posts"
              body="Six clear steps. You make the creative choices; ReelWright handles recipes, jobs and tracking."
            />
            <ol className="rw-timeline relative mx-auto mt-12 flex max-w-3xl flex-col gap-8">
              {steps.map((step, index) => (
                <Reveal as="li" key={step.title} delayMs={index * 80} className="relative flex gap-5 pl-2">
                  <span
                    aria-hidden="true"
                    className="z-10 flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent font-heading text-lg font-semibold text-accent-contrast shadow-float"
                  >
                    {index + 1}
                  </span>
                  <div className="rw-lift flex-1 rounded-card border bg-background p-5">
                    <h3 className="font-heading text-xl font-semibold">{step.title}</h3>
                    <p className="mt-1.5 text-muted">{step.body}</p>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section id="studio" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
          <SectionHeading
            eyebrow="Studio"
            title="Images free on every plan. Video beyond trailers."
            body="Positive prompt for what you want, negative prompt for what you do not want, any offered style, and a cast of up to six characters. Ready voices are on every plan; Starter adds designed voices and up to 2 cloned voices, Pro up to 10. Generation runs on your own RunPod or PC, and each workflow opens only after it is tested and set live."
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {GENERATION_MODES.map((entry, index) => (
              <Reveal key={entry.mode} delayMs={(index % 3) * 110}>
                <article className="rw-lift h-full rounded-card border bg-surface p-6">
                  <Badge variant={entry.kind === "image" ? "success" : "info"}>
                    {entry.kind === "image" ? "Included on every plan" : entry.shortLabel}
                  </Badge>
                  <h3 className="mt-4 font-heading text-lg font-semibold">{entry.label}</h3>
                  <p className="mt-2 text-muted">{entry.description}</p>
                </article>
              </Reveal>
            ))}
            <Reveal delayMs={220}>
              <article className="rw-lift h-full rounded-card border bg-surface p-6">
                <Badge variant="warning">Voice with permission</Badge>
                <h3 className="mt-4 font-heading text-lg font-semibold">Ready, designed or cloned voice</h3>
                <p className="mt-2 text-muted">
                  Free includes ready voices like calm narrator, book trailer and faceless
                  animation. Starter adds designed voices and up to 2 cloned voices; Pro up to
                  10. Clone only your own voice or one with clear written permission — never a
                  celebrity, famous, child or online-found voice. Delete a saved voice at any
                  time. Sample upload and cloning are still being connected and tested;
                  narration and captions come first, lip-sync later.
                </p>
              </article>
            </Reveal>
          </div>
        </section>

        <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
          <SectionHeading
            eyebrow="Features"
            title="Built for results, not random clips"
            body="Honest status: story plans, connect-power, job queueing and safety locks are built. Posting tools, payments, the AI helper and direct Help are in build."
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, index) => (
              <Reveal key={feature.title} delayMs={(index % 3) * 110}>
                <article className="rw-lift h-full rounded-card border bg-surface p-6">
                  <span aria-hidden="true" className="rw-orb block size-10 rounded-card opacity-80" />
                  <h3 className="mt-4 font-heading text-lg font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-muted">{feature.body}</p>
                </article>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-10">
            <div className="rw-glow grid items-center gap-6 rounded-card border bg-surface p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
              <div>
                <h3 className="font-heading text-2xl font-semibold">Bring your own power. Keep control of cost.</h3>
                <p className="mt-2 max-w-2xl text-muted">
                  Other tools hide GPU cost inside credits. ReelWright does the opposite: videos run
                  on your RunPod account or your PC, a green light only shows after a real test, and
                  remake limits stop you wasting your own money. You pay ReelWright for the plan,
                  recipes and results — a clear monthly price, planned, with payments not switched
                  on yet.
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <p className="flex items-center gap-2.5 rounded-control bg-success-soft px-4 py-3 font-medium text-success-text">
                  <span aria-hidden="true" className="rw-pulse-dot size-2.5 rounded-pill bg-success-text" />
                  Tested and ready = green
                </p>
                <p className="flex items-center gap-2.5 rounded-control bg-danger-soft px-4 py-3 font-medium text-danger-text">
                  <span aria-hidden="true" className="size-2.5 rounded-pill bg-danger-text" />
                  Saved but untested = not ready
                </p>
              </div>
            </div>
          </Reveal>
        </section>

        <section id="pricing" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
          <SectionHeading
            eyebrow="Pricing"
            title="Clear monthly prices. Your power stays yours."
            body="Images are included on every plan, in any style. Free video is text-to-video and image-to-video up to 10 seconds with ready voices; Starter adds video-to-video up to 1 minute, designed voices and up to 2 cloned voices; Pro goes up to 3 minutes with up to 10 cloned voices. Generation runs on your own RunPod or PC, so prices never include graphics-card time. Payments are not switched on yet."
          />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PLAN_CATALOG.map((plan, index) => (
              <Reveal key={plan.code} delayMs={index * 120}>
                <article className="rw-lift flex h-full flex-col rounded-card border bg-surface p-6">
                  <Badge variant={plan.code === "starter" ? "info" : "neutral"}>
                    {plan.name}
                  </Badge>
                  <p className="mt-4 font-heading text-3xl font-semibold">
                    {formatPlanPrice(plan)}
                  </p>
                  <p className="mt-2 flex-1 text-muted">{plan.description}</p>
                  <ul className="mt-5 flex flex-col gap-2">
                    {[
                      plan.limits.storyPlans === null
                        ? "Unlimited open story plans"
                        : `${plan.limits.storyPlans} open story plans`,
                      `${plan.limits.aiHelperDaily} Ask Reel questions per day`,
                      `${plan.limits.connectedAccounts} linked accounts`,
                      ...planGenerationLines(plan.code),
                      "Your own RunPod or PC",
                    ].map((item) => (
                      <li key={item} className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-pill bg-accent" />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/signup"
                    className={buttonStyles({
                      variant: plan.code === "starter" ? "primary" : "secondary",
                      className: "mt-6 w-full",
                    })}
                  >
                    {plan.priceCents === 0 ? "Sign up free" : "Sign up — payment not open yet"}
                  </Link>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        <section id="safety" className="scroll-mt-24 border-y bg-surface">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
            <Reveal>
              <p className="font-heading text-sm font-semibold tracking-wide text-accent-soft-text uppercase">Safety</p>
              <h2 className="mt-2 font-heading text-3xl font-semibold text-balance sm:text-4xl">
                You approve. ReelWright obeys.
              </h2>
              <p className="mt-4 text-base text-muted">
                Nothing posts before your yes. Fanvue promo and Fanvue-only posts never share a box,
                and the destination is shown in big words before posting. Adult work stays locked
                until age check and persona approval pass. Keys are encrypted, never displayed, and
                removable at any time.
              </p>
              <ul className="mt-6 flex flex-col gap-3">
                {[
                  "Approval before posting, every time",
                  "“This post will go to: Fanvue only” — said out loud",
                  "Age check + persona approval before adult work",
                  "Encrypted keys, removable in one click",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-pill bg-success-soft font-semibold text-success-text">
                      ✓
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delayMs={140}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rw-lift rounded-card border bg-background p-5">
                  <Badge variant="info">Public promo posts</Badge>
                  <p className="mt-3 font-heading text-lg font-semibold">TikTok · Instagram · X · Threads</p>
                  <p className="mt-1.5 text-muted">Safe for public apps. Follows each app&apos;s rules. No adult content, ever.</p>
                </div>
                <div className="rw-lift rounded-card border bg-background p-5">
                  <Badge variant="warning">Fanvue-only posts</Badge>
                  <p className="mt-3 font-heading text-lg font-semibold">This post will go to: Fanvue only</p>
                  <p className="mt-1.5 text-muted">Locked until age check and persona approval pass. Never mixed with promo.</p>
                </div>
                <div className="rw-lift rounded-card border bg-background p-5 sm:col-span-2">
                  <p className="font-heading text-lg font-semibold">Failed video? Plain words, clear next step.</p>
                  <p className="mt-1.5 text-muted">
                    “Your PC is off.” “Your RunPod key is wrong.” “This video took too long.” No error
                    codes to decode, and a failed video can never slip into your posts.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <section id="faq" className="mx-auto w-full max-w-4xl scroll-mt-24 px-4 py-16 sm:px-6">
          <SectionHeading eyebrow="FAQ" title="Questions, answered plainly" />
          <div className="mt-10 flex flex-col gap-3">
            {faqs.map((faq, index) => (
              <Reveal key={faq.q} delayMs={index * 60}>
                <details className="group rounded-card border bg-surface px-5 py-4">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-heading text-base font-semibold">
                    {faq.q}
                    <span aria-hidden="true" className="text-accent-soft-text transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-muted">{faq.a}</p>
                </details>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
          <Reveal>
            <div className="rw-glow relative overflow-hidden rounded-card border bg-surface px-6 py-12 text-center sm:px-10">
              <div aria-hidden="true" className="rw-orb rw-float-slow absolute -top-14 left-8 size-36 rounded-pill" />
              <div aria-hidden="true" className="rw-orb rw-float absolute -right-8 -bottom-16 size-40 rounded-pill" />
              <div className="relative">
                <h2 className="mx-auto max-w-2xl font-heading text-3xl font-semibold text-balance sm:text-4xl">
                  Start in Studio, then plan your story
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-base text-muted">
                  Create your account, pick who you are, connect your power, and plan day one.
                  Payments are not switched on yet — today is for building your story.
                </p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Link href="/signup" className={buttonStyles({ className: "px-6 text-base" })}>
                    Sign up free
                  </Link>
                  <Link href="/login" className={buttonStyles({ variant: "secondary", className: "px-6 text-base" })}>
                    Log in
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-8 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-control">
            <Logo size={28} />
            <span className="font-heading font-semibold">ReelWright</span>
          </Link>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-1">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="inline-flex min-h-11 items-center rounded-control px-3 text-muted hover:text-foreground">
                {link.label}
              </a>
            ))}
            <Link href="/login" className="inline-flex min-h-11 items-center rounded-control px-3 text-muted hover:text-foreground">
              Log in
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-control px-3 text-muted hover:text-foreground">
              Sign up
            </Link>
          </nav>
          <p className="w-full text-sm text-muted sm:w-auto sm:flex-1 sm:text-right">
            Your cast. Images and films. Measured results. Demo numbers on this page are sample data.
          </p>
        </div>
      </footer>
    </div>
  );
}

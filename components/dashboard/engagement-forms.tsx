"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCard } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addManualConversion,
  cancelPost,
  cancelTarget,
  createPost,
  createTrackedLink,
  deleteDraftPost,
  disableTrackedLink,
  markTargetPosted,
  type EngagementFormState,
} from "@/lib/engagement/actions";
import {
  PLATFORMS,
  PLATFORM_LABELS,
  PUBLIC_PLATFORMS,
  captionPackFilename,
  type DestinationKind,
  type EngagementRole,
  type Platform,
} from "@/lib/engagement/validation";

const initialState: EngagementFormState = {};

type Action = (
  previous: EngagementFormState,
  formData: FormData,
) => Promise<EngagementFormState>;

function useEngagementForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  // Send the form ourselves so controlled choices are not cleared when
  // the server sends back an error (same pattern as onboarding).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function FormMessages({ state }: { state: EngagementFormState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2.5 text-success-text">
          {state.saved}
        </p>
      ) : null}
    </>
  );
}

export type EngagementStoryPlanOption = {
  id: string;
  title: string;
  destinationUrl?: string | null;
};

export type EngagementStoryDayOption = {
  id: string;
  storyPlanId: string;
  label: string;
  caption?: string;
  hashtags?: string[];
  destinationUrl?: string | null;
};

// --------------------------------------------------------- tracked links

export function CreateTrackedLinkForm({
  role,
  storyPlans = [],
  storyDays = [],
  initialStoryPlanId = "",
  initialStoryDayId = "",
  initialDestinationUrl = "",
  scheduledPostId,
}: {
  role: EngagementRole;
  storyPlans?: EngagementStoryPlanOption[];
  storyDays?: EngagementStoryDayOption[];
  initialStoryPlanId?: string;
  initialStoryDayId?: string;
  initialDestinationUrl?: string;
  scheduledPostId?: string;
}) {
  const { state, formAction, pending, handleSubmit } =
    useEngagementForm(createTrackedLink);
  const [storyPlanId, setStoryPlanId] = useState(initialStoryPlanId);
  const [storyDayId, setStoryDayId] = useState(initialStoryDayId);
  const [destinationUrl, setDestinationUrl] = useState(initialDestinationUrl);
  const daysForPlan = storyPlanId
    ? storyDays.filter((day) => day.storyPlanId === storyPlanId)
    : storyDays;

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      {scheduledPostId ? (
        <input type="hidden" name="scheduledPostId" value={scheduledPostId} />
      ) : null}
      {storyPlans.length > 0 ? (
        <Select
          label="Story plan (optional)"
          name="storyPlanId"
          value={storyPlanId}
          onChange={(event) => {
            setStoryPlanId(event.target.value);
            setStoryDayId("");
          }}
        >
          <option value="">No story plan</option>
          {storyPlans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.title}
            </option>
          ))}
        </Select>
      ) : initialStoryPlanId ? (
        <input type="hidden" name="storyPlanId" value={initialStoryPlanId} />
      ) : null}
      {storyDays.length > 0 ? (
        <Select
          label="Story day (optional)"
          name="storyDayId"
          value={storyDayId}
          onChange={(event) => setStoryDayId(event.target.value)}
        >
          <option value="">No story day</option>
          {daysForPlan.map((day) => (
            <option key={day.id} value={day.id}>
              {day.label}
            </option>
          ))}
        </Select>
      ) : initialStoryDayId ? (
        <input type="hidden" name="storyDayId" value={initialStoryDayId} />
      ) : null}
      <Input
        label="Link people should visit"
        name="destinationUrl"
        type="url"
        value={destinationUrl}
        maxLength={500}
        placeholder="https://example.com/your-page"
        onChange={(event) => setDestinationUrl(event.target.value)}
        error={state.fieldErrors?.destinationUrl}
      />
      <p className="text-muted">
        Leave the link empty to use the story plan&apos;s link. ReelWright makes a short
        tracked link for this post; people who tap it are counted, then sent to your page.
        No visitor IP address is stored.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        Make tracked link
      </Button>
    </form>
  );
}

export function DisableTrackedLinkForm({
  role,
  trackedLinkId,
}: {
  role: EngagementRole;
  trackedLinkId: string;
}) {
  const { state, formAction, pending, handleSubmit } =
    useEngagementForm(disableTrackedLink);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("Turn this tracked link off? People who tap it will not be sent anywhere.")) {
          event.preventDefault();
          return;
        }
        handleSubmit(event);
      }}
      className="flex flex-col gap-2"
    >
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="trackedLinkId" value={trackedLinkId} />
      <Button type="submit" variant="ghost" size="sm" loading={pending} className="self-start">
        Turn link off
      </Button>
    </form>
  );
}

export function ManualConversionForm({
  role,
  trackedLinkId,
  conversionLabelText = "conversions",
}: {
  role: EngagementRole;
  trackedLinkId: string;
  conversionLabelText?: string;
}) {
  const { state, formAction, pending, handleSubmit } =
    useEngagementForm(addManualConversion);
  const [count, setCount] = useState("1");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState("");
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="trackedLinkId" value={trackedLinkId} />
      <p className="text-muted">
        Counted {conversionLabelText} yourself? Add them here so this post gets the credit.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input
          label={`How many ${conversionLabelText}?`}
          name="count"
          type="number"
          min={1}
          max={1000}
          step={1}
          value={count}
          required
          onChange={(event) => setCount(event.target.value)}
          error={state.fieldErrors?.count}
        />
        <Input
          label="Value of one (optional)"
          name="value"
          inputMode="decimal"
          value={value}
          placeholder="9.99"
          onChange={(event) => setValue(event.target.value)}
          error={state.fieldErrors?.value}
        />
        <Input
          label="Currency (optional)"
          name="currency"
          value={currency}
          maxLength={3}
          placeholder="GBP"
          onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          error={state.fieldErrors?.currency}
        />
      </div>
      <Button type="submit" variant="secondary" loading={pending} className="self-start">
        Add {conversionLabelText}
      </Button>
    </form>
  );
}

// ----------------------------------------------------------------- posts

export function CreatePostForm({
  role,
  storyDays = [],
  initialStoryDayId = "",
  timeZone = "UTC",
}: {
  role: EngagementRole;
  storyDays?: EngagementStoryDayOption[];
  initialStoryDayId?: string;
  timeZone?: string;
}) {
  const { state, formAction, pending, handleSubmit } = useEngagementForm(createPost);
  const initialDay = storyDays.find((day) => day.id === initialStoryDayId);
  const [storyDayId, setStoryDayId] = useState(initialDay?.id ?? "");
  const [caption, setCaption] = useState(initialDay?.caption ?? "");
  const [hashtags, setHashtags] = useState(
    (initialDay?.hashtags ?? []).map((tag) => `#${tag.replace(/^#+/, "")}`).join(" "),
  );
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [destinationKind, setDestinationKind] = useState<DestinationKind>("promo");
  const [scheduledAt, setScheduledAt] = useState("");
  const [zone, setZone] = useState(timeZone || "UTC");
  const [wantsTrackedLink, setWantsTrackedLink] = useState(true);
  const [destinationUrl, setDestinationUrl] = useState(initialDay?.destinationUrl ?? "");

  // Clear the form after a post is saved so it is not planned twice by
  // mistake. The saved message and the new post in the list stay visible.
  const lastPostId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (state.postId && state.postId !== lastPostId.current) {
      lastPostId.current = state.postId;
      setCaption("");
      setHashtags("");
      setPlatforms([]);
      setScheduledAt("");
    }
  }, [state.postId]);

  const availablePlatforms = role === "fanvue" ? PLATFORMS : PUBLIC_PLATFORMS;

  function chooseDestinationKind(kind: DestinationKind) {
    setDestinationKind(kind);
    // Keep the two boxes apart in the form as well as on the server.
    setPlatforms((current) =>
      kind === "fanvue_only"
        ? ["fanvue"]
        : current.filter((platform) => platform !== "fanvue"),
    );
  }

  function togglePlatform(platform: Platform, checked: boolean) {
    setPlatforms((current) =>
      checked
        ? [...current, platform]
        : current.filter((item) => item !== platform),
    );
  }

  function platformDisabled(platform: Platform): boolean {
    if (role !== "fanvue") return false;
    if (destinationKind === "promo") return platform === "fanvue";
    return platform !== "fanvue";
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <p className="rounded-control bg-accent-soft px-3 py-2.5 text-accent-soft-text">
        ReelWright does not post directly yet. Plan the post here, copy or download its
        caption pack, post by hand in each app, then mark each app posted with its live
        link. Nothing is posted for you.
      </p>

      {storyDays.length > 0 ? (
        <Select
          label="Story day (optional)"
          name="storyDayId"
          value={storyDayId}
          onChange={(event) => {
            const day = storyDays.find((item) => item.id === event.target.value);
            setStoryDayId(event.target.value);
            if (day) {
              if (!caption.trim() && day.caption) setCaption(day.caption);
              if (!hashtags.trim() && day.hashtags && day.hashtags.length > 0) {
                setHashtags(
                  day.hashtags.map((tag) => `#${tag.replace(/^#+/, "")}`).join(" "),
                );
              }
              if (!destinationUrl.trim() && day.destinationUrl) {
                setDestinationUrl(day.destinationUrl);
              }
            }
          }}
        >
          <option value="">No story day</option>
          {storyDays.map((day) => (
            <option key={day.id} value={day.id}>
              {day.label}
            </option>
          ))}
        </Select>
      ) : initialStoryDayId ? (
        <input type="hidden" name="storyDayId" value={initialStoryDayId} />
      ) : null}

      {role === "fanvue" ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-medium text-foreground">
            Which box is this post in?
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ChoiceCard
              name="destinationKind"
              value="promo"
              title="Public promo"
              description="Public apps only. This brings people to your Fanvue page. Fanvue itself is never included."
              checked={destinationKind === "promo"}
              onChange={() => chooseDestinationKind("promo")}
            />
            <ChoiceCard
              name="destinationKind"
              value="fanvue_only"
              title="Fanvue only"
              description="Fanvue only. No public apps are included, ever."
              checked={destinationKind === "fanvue_only"}
              onChange={() => chooseDestinationKind("fanvue_only")}
            />
          </div>
          {state.fieldErrors?.destinationKind ? (
            <p role="alert" className="text-danger-text">
              {state.fieldErrors.destinationKind}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-foreground">Apps for this post</legend>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-4">
          {availablePlatforms.map((platform) => (
            <Checkbox
              key={platform}
              name="platforms"
              value={platform}
              label={PLATFORM_LABELS[platform]}
              checked={platforms.includes(platform)}
              disabled={platformDisabled(platform)}
              onChange={(event) => togglePlatform(platform, event.target.checked)}
            />
          ))}
        </div>
        {state.fieldErrors?.platforms ? (
          <p role="alert" className="text-danger-text">
            {state.fieldErrors.platforms}
          </p>
        ) : null}
      </fieldset>

      <Textarea
        label="Caption"
        name="caption"
        value={caption}
        rows={4}
        maxLength={2000}
        required
        placeholder="Text under the post"
        onChange={(event) => setCaption(event.target.value)}
        error={state.fieldErrors?.caption}
      />
      <Input
        label="Hashtags"
        name="hashtags"
        value={hashtags}
        maxLength={500}
        placeholder="#booktok #fantasy"
        onChange={(event) => setHashtags(event.target.value)}
        error={state.fieldErrors?.hashtags}
      />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Input
          label="Planned time (optional)"
          name="scheduledAt"
          type="datetime-local"
          value={scheduledAt}
          onChange={(event) => setScheduledAt(event.target.value)}
          error={state.fieldErrors?.scheduledAt}
        />
        <Input
          label="Time zone"
          name="timeZone"
          value={zone}
          maxLength={100}
          placeholder="Europe/London"
          onChange={(event) => setZone(event.target.value)}
          error={state.fieldErrors?.timeZone}
        />
      </div>
      <p className="-mt-2 text-muted">
        Leave the planned time empty for a draft. The time is saved in the time zone named
        here, so it stays correct when clocks change.
      </p>

      <Checkbox
        name="createTrackedLink"
        label="Give this post its own tracked link"
        checked={wantsTrackedLink}
        onChange={(event) => setWantsTrackedLink(event.target.checked)}
      />
      {wantsTrackedLink ? (
        <Input
          label="Link people should visit"
          name="destinationUrl"
          type="url"
          value={destinationUrl}
          maxLength={500}
          placeholder="https://example.com/your-page"
          onChange={(event) => setDestinationUrl(event.target.value)}
          error={state.fieldErrors?.destinationUrl}
        />
      ) : null}
      {wantsTrackedLink ? (
        <p className="-mt-2 text-muted">
          Leave the link empty to use the story plan&apos;s link. Put the tracked link in
          the post so clicks and conversions are credited to this post.
        </p>
      ) : null}

      <Button type="submit" loading={pending} className="self-start">
        Plan this post
      </Button>
    </form>
  );
}

export function MarkPostedForm({
  role,
  targetId,
  platform,
}: {
  role: EngagementRole;
  targetId: string;
  platform: string;
}) {
  const { state, formAction, pending, handleSubmit } =
    useEngagementForm(markTargetPosted);
  const [postUrl, setPostUrl] = useState("");
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="targetId" value={targetId} />
      <Input
        label={`Live ${platform} link`}
        name="postUrl"
        type="url"
        value={postUrl}
        maxLength={500}
        required
        placeholder="https://example.com/your-post"
        onChange={(event) => setPostUrl(event.target.value)}
        error={state.fieldErrors?.postUrl}
      />
      <Button type="submit" variant="secondary" size="sm" loading={pending} className="self-start">
        Mark {platform} posted
      </Button>
    </form>
  );
}

function ConfirmActionForm({
  action,
  role,
  hidden,
  label,
  confirmText,
  children,
}: {
  action: Action;
  role: EngagementRole;
  hidden: Record<string, string>;
  label: string;
  confirmText: string;
  children?: ReactNode;
}) {
  const { state, formAction, pending, handleSubmit } = useEngagementForm(action);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(confirmText)) {
          event.preventDefault();
          return;
        }
        handleSubmit(event);
      }}
      className="flex flex-col gap-2"
    >
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <Button type="submit" variant="ghost" size="sm" loading={pending} className="self-start">
        {label}
      </Button>
    </form>
  );
}

export function CancelTargetForm({
  role,
  targetId,
  platform,
}: {
  role: EngagementRole;
  targetId: string;
  platform: string;
}) {
  return (
    <ConfirmActionForm
      action={cancelTarget}
      role={role}
      hidden={{ targetId }}
      label={`Cancel ${platform}`}
      confirmText={`Cancel ${platform} for this post? The other apps are not changed.`}
    />
  );
}

export function CancelPostForm({
  role,
  postId,
}: {
  role: EngagementRole;
  postId: string;
}) {
  return (
    <ConfirmActionForm
      action={cancelPost}
      role={role}
      hidden={{ postId }}
      label="Cancel this post"
      confirmText="Cancel every app that has not posted yet? Apps already posted stay posted."
    />
  );
}

export function DeleteDraftPostForm({
  role,
  postId,
}: {
  role: EngagementRole;
  postId: string;
}) {
  return (
    <ConfirmActionForm
      action={deleteDraftPost}
      role={role}
      hidden={{ postId }}
      label="Delete draft"
      confirmText="Delete this draft post for good? Its tracked link is kept for Results."
    />
  );
}

// ------------------------------------------------------ caption pack io

export function CopyCaptionPackButton({
  text,
  label = "Copy caption pack",
}: {
  text: string;
  label?: string;
}) {
  const [message, setMessage] = useState("");
  const [showFallback, setShowFallback] = useState(false);

  async function copy() {
    setMessage("");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("No clipboard");
      await navigator.clipboard.writeText(text);
      setMessage("Copied. Paste it into the app when you post.");
      setShowFallback(false);
      return;
    } catch {
      // Fall back to the older copy path, then to showing the text.
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(area);
      if (!copied) throw new Error("Copy failed");
      setMessage("Copied. Paste it into the app when you post.");
      setShowFallback(false);
    } catch {
      setShowFallback(true);
      setMessage("Copy did not work here. Select the text below and copy it by hand.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={copy} className="self-start">
        {label}
      </Button>
      {message ? (
        <p role="status" className="text-muted">
          {message}
        </p>
      ) : null}
      {showFallback ? (
        <Textarea
          label="Caption pack text"
          value={text}
          readOnly
          rows={8}
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : null}
    </div>
  );
}

export function DownloadCaptionPackButton({
  text,
  title,
  label = "Download caption pack (.txt)",
}: {
  text: string;
  title?: string | null;
  label?: string;
}) {
  const [message, setMessage] = useState("");

  function download() {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = captionPackFilename(title);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Download started. Keep the file as your backup for this post.");
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={download} className="self-start">
        {label}
      </Button>
      {message ? (
        <p role="status" className="text-muted">
          {message}
        </p>
      ) : null}
    </div>
  );
}

// Pure dashboard view models and helpers. Display components receive these
// shapes; real loaders and admin demo data both build them. Keeping this file
// free of server/database imports lets Node's test runner import it directly.

export type DashboardTone = "neutral" | "info" | "success" | "warning" | "danger";

export type DashboardStat = {
  label: string;
  value: string;
  detail?: string;
  tone?: DashboardTone;
};

export type DashboardListItem = {
  id: string;
  title: string;
  detail?: string;
  meta?: string;
  status?: string;
  tone?: DashboardTone;
  href?: string;
};

export type DashboardChecklistItem = {
  label: string;
  detail: string;
  done: boolean;
  href?: string;
};

export type PowerSummary = {
  state: "ready" | "connected" | "not-connected" | "unknown";
  headline: string;
  detail: string;
  items: DashboardListItem[];
};

export type RoleDashboardViewModel = {
  role: "author" | "creator" | "fanvue";
  roleLabel: string;
  homeHref: string;
  displayName: string;
  title: string;
  subtitle: string;
  mainActionLabel: string;
  mainActionDetail: string;
  mainActionHref?: string;
  demo?: boolean;
  banner?: { title: string; detail: string; tone: DashboardTone };
  stats: DashboardStat[];
  checklist: DashboardChecklistItem[];
  power: PowerSummary;
  primaryTitle: string;
  primaryEmptyTitle: string;
  primaryEmptyDetail: string;
  primaryItems: DashboardListItem[];
  secondaryTitle: string;
  secondaryEmptyTitle: string;
  secondaryEmptyDetail: string;
  secondaryItems: DashboardListItem[];
  workTitle: string;
  workEmptyTitle: string;
  workEmptyDetail: string;
  workItems: DashboardListItem[];
  postsTitle: string;
  postsEmptyTitle: string;
  postsEmptyDetail: string;
  postItems: DashboardListItem[];
  accountsTitle: string;
  accountsEmptyTitle: string;
  accountsEmptyDetail: string;
  accountItems: DashboardListItem[];
  resultsTitle: string;
  resultsDetail: string;
  bestPost?: DashboardListItem;
  // Fanvue only: public promo and Fanvue-only work are shown separately.
  promoItems?: DashboardListItem[];
  fanvueItems?: DashboardListItem[];
  promoCount?: number;
  fanvueCount?: number;
};

export type AdminHomeViewModel = {
  displayName: string;
  stats: DashboardStat[];
  attentionItems: DashboardListItem[];
};

export type TrackedLinkSummaryInput = {
  id: string;
  code: string;
  destinationUrl: string;
  clickCount: number;
  conversionCount: number;
  label?: string | null;
};

export function humanizeStatus(value: string | null | undefined): string {
  if (!value) return "Not set";
  return value
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function platformLabel(value: string): string {
  const labels: Record<string, string> = {
    instagram: "Instagram",
    tiktok: "TikTok",
    youtube: "YouTube",
    facebook: "Facebook",
    x: "X",
    fanvue: "Fanvue",
    linkedin: "LinkedIn",
    reddit: "Reddit",
    runpod: "RunPod",
    own_pc: "Own PC",
    own_runpod: "Own RunPod",
    site: "ReelWright power",
  };
  return labels[value] ?? humanizeStatus(value);
}

export function statusTone(status: string | null | undefined): DashboardTone {
  switch (status) {
    case "active":
    case "approved":
    case "completed":
    case "passed":
    case "posted":
    case "ready":
    case "succeeded":
      return "success";
    case "draft":
    case "not_started":
    case "pending":
    case "queued":
    case "scheduled":
      return "info";
    case "error":
    case "expired":
    case "failed":
    case "held":
    case "offline":
    case "past_due":
    case "paused":
    case "revoked":
      return "warning";
    case "blocked":
    case "cancelled":
    case "rejected":
      return "danger";
    default:
      return "neutral";
  }
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatDashboardDate(
  value: string | null | undefined,
  timeZone = "UTC",
): string {
  if (!value) return "No date set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date set";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(date);
  }
}

export function summarizeTrackedLinks(links: TrackedLinkSummaryInput[]): {
  clicks: number;
  conversions: number;
  best: TrackedLinkSummaryInput | null;
} {
  let clicks = 0;
  let conversions = 0;
  let best: TrackedLinkSummaryInput | null = null;
  for (const link of links) {
    clicks += Math.max(0, link.clickCount || 0);
    conversions += Math.max(0, link.conversionCount || 0);
    if (
      !best ||
      link.conversionCount > best.conversionCount ||
      (link.conversionCount === best.conversionCount &&
        link.clickCount > best.clickCount)
    ) {
      best = link;
    }
  }
  // A link with no clicks or conversions is not a meaningful "best post".
  if (best && best.clickCount === 0 && best.conversionCount === 0) best = null;
  return { clicks, conversions, best };
}

export function bestTrackedLinkItem(
  link: TrackedLinkSummaryInput | null,
  conversionLabel: string,
): DashboardListItem | undefined {
  if (!link) return undefined;
  let destination = link.destinationUrl;
  try {
    destination = new URL(link.destinationUrl).hostname;
  } catch {
    // Keep the stored value if it is not a parseable URL.
  }
  return {
    id: link.id,
    title: link.label?.trim() || `Tracked link ${link.code}`,
    detail: `${formatCount(link.clickCount)} clicks · ${formatCount(link.conversionCount)} ${conversionLabel}`,
    meta: destination,
    status: "Best post",
    tone: "success",
  };
}

export type PowerInput = {
  gpuConnections: Array<{
    id: string;
    provider: string;
    status: string;
    displayName?: string | null;
    lastCheckedAt?: string | null;
  }>;
  pcHelpers: Array<{
    id: string;
    name: string;
    status: string;
    isReady: boolean;
    lastSeenAt?: string | null;
    gpuName?: string | null;
  }>;
  timeZone?: string;
};

export function summarizePower(input: PowerInput): PowerSummary {
  const items: DashboardListItem[] = [
    ...input.pcHelpers.map((pc) => ({
      id: `pc-${pc.id}`,
      title: pc.name || "My PC",
      detail: pc.gpuName ? `PC helper · ${pc.gpuName}` : "PC helper",
      meta: pc.lastSeenAt
        ? `Last seen ${formatDashboardDate(pc.lastSeenAt, input.timeZone)}`
        : "Not seen yet",
      status: pc.isReady ? "Ready" : humanizeStatus(pc.status),
      tone: pc.isReady ? ("success" as const) : statusTone(pc.status),
    })),
    ...input.gpuConnections.map((gpu) => ({
      id: `gpu-${gpu.id}`,
      title: gpu.displayName || platformLabel(gpu.provider),
      detail: gpu.provider === "runpod" ? "Your RunPod" : "Your own PC connection",
      meta: gpu.lastCheckedAt
        ? `Last checked ${formatDashboardDate(gpu.lastCheckedAt, input.timeZone)}`
        : "Not checked yet",
      status: humanizeStatus(gpu.status),
      tone: statusTone(gpu.status),
    })),
  ];

  const ready =
    input.pcHelpers.some((pc) => pc.isReady && pc.status === "ready") ||
    input.gpuConnections.some((gpu) => gpu.status === "active");
  if (ready) {
    return {
      state: "ready",
      headline: "Your power is ready",
      detail: "Your tested RunPod or ready PC can pick up queued video jobs.",
      items,
    };
  }
  if (items.length > 0) {
    return {
      state: "connected",
      headline: "Power is saved, but not ready",
      detail: "Saved does not mean ready. Test your RunPod, or open the Helper app and keep your PC awake.",
      items,
    };
  }
  return {
    state: "not-connected",
    headline: "Connect your power",
    detail: "Use your own RunPod account, or your own PC if you do not have RunPod.",
    items,
  };
}

export function splitFanvueTargets<T extends { platform: string }>(targets: T[]): {
  promo: T[];
  fanvue: T[];
} {
  return {
    promo: targets.filter((target) => target.platform !== "fanvue"),
    fanvue: targets.filter((target) => target.platform === "fanvue"),
  };
}

export function checklistProgress(items: DashboardChecklistItem[]): {
  done: number;
  total: number;
  percent: number;
} {
  const done = items.filter((item) => item.done).length;
  const total = items.length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

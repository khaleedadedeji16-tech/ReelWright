// Pure validation for admin recipes. No workflow file upload yet: the
// owner pastes JSON, and it is stored as data for the locked recipe.

export const RECIPE_STATUSES = ["draft", "testing", "live", "paused", "retired"] as const;
export const RECIPE_KINDS = ["image", "video_shot"] as const;
export const RECIPE_TEST_STATUSES = ["running", "passed", "failed", "cancelled"] as const;

export type RecipeStatus = (typeof RECIPE_STATUSES)[number];
export type RecipeKind = (typeof RECIPE_KINDS)[number];
export type RecipeTestStatus = (typeof RECIPE_TEST_STATUSES)[number];

export function isRecipeStatus(value: string): value is RecipeStatus {
  return (RECIPE_STATUSES as readonly string[]).includes(value);
}
export function isRecipeKind(value: string): value is RecipeKind {
  return (RECIPE_KINDS as readonly string[]).includes(value);
}
export function isRecipeTestStatus(value: string): value is RecipeTestStatus {
  return (RECIPE_TEST_STATUSES as readonly string[]).includes(value);
}

export function validateRecipeKey(value: string): string | null {
  if (!value) return "Give the recipe a short key, like recipe-1.";
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(value)) {
    return "Use small letters, numbers, dashes or underscores only.";
  }
  return null;
}

export function parseJsonObject(
  value: string,
  label: string,
  maxLength = 200_000,
): { value: Record<string, unknown> } | { error: string } {
  const text = value.trim() || "{}";
  if (text.length > maxLength) return { error: `${label} is too large.` };
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: `${label} must be a JSON object, starting with { and ending with }.` };
    }
    return { value: parsed as Record<string, unknown> };
  } catch {
    return { error: `${label} is not valid JSON. Check commas and quotes.` };
  }
}

export function parsePositiveInt(value: string, label: string, max = 1_000_000): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null;
}

export function validateTestCounts(
  total: number,
  good: number,
  failed: number,
): string | null {
  if (total < 0 || good < 0 || failed < 0) return "Counts cannot be below zero.";
  if (good + failed > total) return "Good plus failed cannot be more than the total tested.";
  return null;
}

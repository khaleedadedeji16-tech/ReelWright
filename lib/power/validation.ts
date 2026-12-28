// Pure validation for the connect-power pages. Kept free of server and
// database imports so Node's test runner can import it directly.

export type PowerRole = "author" | "creator" | "fanvue";

export function isPowerRole(value: unknown): value is PowerRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export function powerText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function validateDisplayName(value: string): string | null {
  if (!value) return "Give this connection a name.";
  if (value.length > 80) return "Use 80 characters or fewer.";
  return null;
}

/**
 * A RunPod serverless endpoint ID is an identifier, never a URL. Rejecting
 * slashes, dots and schemes here is also the SSRF guard: server code only
 * ever calls the official RunPod API host with this ID in the path.
 */
export function validateRunPodEndpointId(value: string): string | null {
  if (!value) return "Paste your RunPod endpoint ID.";
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(value)) {
    return "That does not look like a RunPod endpoint ID. Paste only the ID, not a web address.";
  }
  return null;
}

export function validateRunPodApiKey(value: string): string | null {
  if (!value) return "Paste the RunPod API key you made for ReelWright.";
  if (value.length < 10 || value.length > 512 || /\s/.test(value)) {
    return "That key does not look right. Paste the whole key with no spaces.";
  }
  return null;
}

export function validateHelperName(value: string): string | null {
  if (!value) return "Give your PC a name.";
  if (value.length > 80) return "Use 80 characters or fewer.";
  return null;
}

/** Pairing codes are shown grouped, for example ABCD-EFGH-JKLM. */
export function normalizePairingCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatPairingCode(normalized: string): string {
  return normalized.replace(/(.{4})(?=.)/g, "$1-");
}

export function isValidPairingCode(value: string): boolean {
  return /^[A-Z2-9]{12}$/.test(normalizePairingCode(value));
}

export function plainPowerError(code: string | null | undefined): string {
  switch (code) {
    case "runpod_unauthorized":
      return "RunPod did not accept that key. Make a new key for ReelWright and save it again.";
    case "runpod_endpoint_not_found":
      return "RunPod could not find that endpoint ID in your account.";
    case "runpod_health_failed":
      return "Your RunPod endpoint answered, but it is not healthy yet. Check the endpoint in RunPod, then test again.";
    case "runpod_timeout":
      return "RunPod did not answer in time. Try the test again in a minute.";
    case "runpod_unreachable":
      return "ReelWright could not reach RunPod. Try the test again in a minute.";
    case "secret_key_missing":
    case "secret_key_invalid":
    case "secret_key_version_invalid":
      return "Secret locking is not set up on the server yet, so no key was saved. The owner needs to finish that setup first.";
    default:
      return "Not tested yet. Saved does not mean ready.";
  }
}

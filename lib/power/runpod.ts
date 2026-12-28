import "server-only";

import { validateRunPodEndpointId } from "./validation";

/**
 * Minimal RunPod serverless client. It only ever calls the official
 * RunPod API host; the endpoint ID is validated as an identifier (never a
 * URL), redirects are refused, and every call has a timeout. This is the
 * SSRF boundary for user-supplied RunPod details.
 */
const RUNPOD_API_HOST = "api.runpod.ai";
const TIMEOUT_MS = 8_000;

export type RunPodHealthResult =
  | { ok: true }
  | { ok: false; errorCode: string };

export interface RunPodClient {
  checkEndpointHealth(endpointId: string, apiKey: string): Promise<RunPodHealthResult>;
}

export const runPodClient: RunPodClient = {
  async checkEndpointHealth(endpointId, apiKey) {
    if (validateRunPodEndpointId(endpointId)) {
      return { ok: false, errorCode: "runpod_endpoint_not_found" };
    }
    const url = new URL(
      `https://${RUNPOD_API_HOST}/v2/${encodeURIComponent(endpointId)}/health`,
    );
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return {
        ok: false,
        errorCode:
          name === "TimeoutError" || name === "AbortError"
            ? "runpod_timeout"
            : "runpod_unreachable",
      };
    }
    if (response.ok) return { ok: true };
    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "runpod_unauthorized" };
    }
    if (response.status === 404) {
      return { ok: false, errorCode: "runpod_endpoint_not_found" };
    }
    return { ok: false, errorCode: "runpod_health_failed" };
  },
};

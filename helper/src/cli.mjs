#!/usr/bin/env node
// ReelWright PC Helper — plain Node CLI, no dependencies (Node 20+).
//
// Commands:
//   pair --code <code> --server <https://...> [--comfy-url <url>]
//   heartbeat
//   run-once [--timeout-seconds <n>]
//   dry-run --mock-job <file.json>     (no network at all)
//
// It talks to the existing ReelWright Helper API:
//   POST /api/helper/pair            { code, appVersion, operatingSystem, isReady, ... }
//   POST /api/helper/heartbeat       Bearer token, { isReady, appVersion, ... }
//   POST /api/helper/jobs/claim      Bearer token, {} -> { ok, job | null }
//   POST /api/helper/jobs/complete   Bearer token, { jobId, externalId, gpuSeconds }
//   POST /api/helper/jobs/fail       Bearer token, { jobId, errorCode, errorMessage }
//
// The pairing token is stored in the OS config folder with owner-only
// permissions where the OS supports it, and is never printed.
//
// Known gap: file upload/return is not built yet, so `complete` reports
// the ComfyUI output filename as externalId and the video file stays in
// this PC's ComfyUI output folder until upload exists.

import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir, platform, release } from "node:os";
import {
  DEFAULT_COMFYUI_URL,
  HELPER_VERSION,
  HelperError,
  configDir,
  configPath,
  extractOutputReference,
  parseArgs,
  plainErrorCode,
  validateClaimedJob,
  validateComfyuiUrl,
  validateServerUrl,
} from "./lib.mjs";

const HELP = `ReelWright PC Helper ${HELPER_VERSION}

  pair --code <code> --server <https://your-reelwright> [--comfy-url <url>] [--skip-comfy-check]
      Pair this PC using the code from ReelWright > Connect power.
  heartbeat
      Tell ReelWright this PC is here and whether ComfyUI is ready.
  run-once [--timeout-seconds <n>]
      Claim one waiting job, run it in local ComfyUI, report the result.
  dry-run --mock-job <file.json>
      Simulate a job from a file. No network, no ComfyUI, nothing claimed.
`;

function configOptions() {
  return { platform: platform(), env: process.env, homeDir: homedir() };
}

async function saveConfig(config) {
  const options = configOptions();
  const dir = configDir(options);
  const path = configPath(options);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  if (platform() !== "win32") {
    // writeFile mode only applies on creation; tighten existing files too.
    await chmod(dir, 0o700).catch(() => {});
    await chmod(path, 0o600).catch(() => {});
  }
  return path;
}

async function loadConfig() {
  const path = configPath(configOptions());
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new HelperError(
      "not_paired",
      "This PC is not paired yet. Run: pair --code <code> --server <https://your-reelwright>",
    );
  }
  const config = JSON.parse(raw);
  if (!config.server || !config.token) {
    throw new HelperError("not_paired", "The saved pairing is incomplete. Pair this PC again.");
  }
  return config;
}

async function apiPost(server, path, body, token) {
  let response;
  try {
    response = await fetch(`${server}${path}`, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new HelperError("server_unreachable", "Could not reach ReelWright. Check the address and your internet.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    const message = data?.error?.message || "ReelWright refused that request.";
    const code = data?.error?.code || "server_error";
    throw new HelperError(/^[a-z][a-z0-9_]{1,63}$/.test(code) ? code : "server_error", message);
  }
  return data;
}

async function comfyHealth(comfyUrl) {
  try {
    const response = await fetch(`${comfyUrl}/system_stats`, {
      redirect: "error",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return { ready: false, comfyuiVersion: null };
    const stats = await response.json().catch(() => null);
    const version = stats?.system?.comfyui_version;
    return { ready: true, comfyuiVersion: typeof version === "string" ? version.slice(0, 40) : null };
  } catch {
    return { ready: false, comfyuiVersion: null };
  }
}

function machineInfo() {
  return {
    appVersion: HELPER_VERSION,
    operatingSystem: `${platform()} ${release()}`.slice(0, 80),
  };
}

async function commandPair(options) {
  if (!options.code || !options.server) {
    throw new HelperError("bad_args", "pair needs --code and --server.");
  }
  const server = validateServerUrl(options.server);
  const comfyUrl = validateComfyuiUrl(options["comfy-url"] ?? DEFAULT_COMFYUI_URL);
  const health = options["skip-comfy-check"]
    ? { ready: false, comfyuiVersion: null }
    : await comfyHealth(comfyUrl);
  const data = await apiPost(server, "/api/helper/pair", {
    code: options.code,
    ...machineInfo(),
    ...(health.comfyuiVersion ? { comfyuiVersion: health.comfyuiVersion } : {}),
    isReady: health.ready,
  });
  if (!data.helperToken || !data.helperId) {
    throw new HelperError("pair_failed", "ReelWright did not return a pairing token. Make a new code and try again.");
  }
  const path = await saveConfig({
    server,
    comfyUrl,
    helperId: data.helperId,
    token: data.helperToken,
    pairedAt: new Date().toISOString(),
  });
  console.log(`Paired. Settings saved to ${path} (token hidden, owner-only where supported).`);
  console.log(
    health.ready
      ? "ComfyUI answered, so this PC is marked ready."
      : "ComfyUI did not answer yet, so this PC is paired but not ready. Start ComfyUI, then run: heartbeat",
  );
}

async function sendHeartbeat(config) {
  const health = await comfyHealth(config.comfyUrl ?? DEFAULT_COMFYUI_URL);
  const data = await apiPost(
    config.server,
    "/api/helper/heartbeat",
    {
      ...machineInfo(),
      ...(health.comfyuiVersion ? { comfyuiVersion: health.comfyuiVersion } : {}),
      isReady: health.ready,
    },
    config.token,
  );
  return { health, data };
}

async function commandHeartbeat() {
  const config = await loadConfig();
  const { health } = await sendHeartbeat(config);
  console.log(health.ready ? "Heartbeat sent. ComfyUI is ready." : "Heartbeat sent. ComfyUI is not answering yet.");
}

async function runComfyJob(comfyUrl, prompt, timeoutSeconds) {
  let queued;
  try {
    const response = await fetch(`${comfyUrl}/prompt`, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, client_id: `reelwright-helper-${Date.now()}` }),
      signal: AbortSignal.timeout(30_000),
    });
    queued = await response.json().catch(() => null);
    if (!response.ok || !queued?.prompt_id) {
      throw new HelperError("comfyui_rejected", "ComfyUI refused this workflow. Check the recipe nodes and models.");
    }
  } catch (error) {
    if (error instanceof HelperError) throw error;
    throw new HelperError("comfyui_unreachable", "Could not reach ComfyUI on this PC. Is it running?");
  }
  const promptId = queued.prompt_id;
  const deadline = Date.now() + timeoutSeconds * 1000;
  while (Date.now() < deadline) {
    const response = await fetch(`${comfyUrl}/history/${encodeURIComponent(promptId)}`, {
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    const history = response ? await response.json().catch(() => null) : null;
    const entry = history?.[promptId];
    if (entry?.status?.status_str === "error") {
      throw new HelperError("comfyui_failed", "ComfyUI could not finish this video.");
    }
    if (entry?.outputs && Object.keys(entry.outputs).length > 0) {
      return { promptId, output: extractOutputReference(history, promptId) };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new HelperError("job_timeout", "This video took too long and was stopped. Try again or use a bigger GPU.");
}

async function commandRunOnce(options) {
  const config = await loadConfig();
  const timeoutSeconds = Math.max(10, Math.min(Number(options["timeout-seconds"] ?? 600) || 600, 1800));
  await sendHeartbeat(config);
  const claim = await apiPost(config.server, "/api/helper/jobs/claim", {}, config.token);
  if (!claim.job) {
    console.log(claim.message || "No job is waiting for this PC.");
    return;
  }
  const started = Date.now();
  let jobId = claim.job.id;
  try {
    const job = validateClaimedJob(claim.job);
    jobId = job.id;
    console.log(`Making video for job ${job.id} in local ComfyUI...`);
    const { promptId, output } = await runComfyJob(
      config.comfyUrl ?? DEFAULT_COMFYUI_URL,
      job.prompt,
      timeoutSeconds,
    );
    await apiPost(
      config.server,
      "/api/helper/jobs/complete",
      {
        jobId: job.id,
        // Upload/return is not built yet: report the local filename only.
        externalId: `comfy:${output.filename}`.slice(0, 200),
        gpuSeconds: Math.round((Date.now() - started) / 1000),
      },
      config.token,
    );
    console.log(`Done. Output file: ${output.filename} (ComfyUI prompt ${promptId}).`);
    console.log("Note: file upload to ReelWright is not built yet, so the video stays in this PC's ComfyUI output folder.");
  } catch (error) {
    const code = plainErrorCode(error);
    const message = error instanceof Error ? error.message.slice(0, 500) : "The PC Helper could not finish this video.";
    await apiPost(
      config.server,
      "/api/helper/jobs/fail",
      { jobId, errorCode: code, errorMessage: message },
      config.token,
    ).catch(() => {
      console.error("Also could not report the failure to ReelWright; the job lease will expire and it can be retried.");
    });
    throw error instanceof HelperError ? error : new HelperError(code, message);
  }
}

async function commandDryRun(options) {
  if (!options["mock-job"]) {
    throw new HelperError("bad_args", "dry-run needs --mock-job <file.json>.");
  }
  const raw = await readFile(options["mock-job"], "utf8");
  if (raw.length > 512_000) throw new HelperError("bad_args", "That mock job file is too large.");
  const parsed = JSON.parse(raw);
  // Accept a full claim reply ({ ok, job }) or the job object itself.
  const job = validateClaimedJob(parsed.job ?? parsed);
  console.log(`Dry run OK. Job ${job.id} would send ${Object.keys(job.prompt).length} ComfyUI nodes.`);
  console.log(`Blanks: scene="${job.blanks.scene}" aspect=${job.blanks.aspect} length=${job.blanks.length}s seed=${job.blanks.seed}`);
  console.log("Mock output reference: { filename: 'dry-run.mp4', subfolder: 'reelwright', type: 'output' }");
  console.log("No network was used and nothing was claimed.");
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (command === "help" || options.help) {
    console.log(HELP);
  } else if (command === "pair") {
    await commandPair(options);
  } else if (command === "heartbeat") {
    await commandHeartbeat();
  } else if (command === "run-once") {
    if (options["dry-run"]) {
      await commandDryRun(options);
    } else {
      await commandRunOnce(options);
    }
  } else if (command === "dry-run") {
    await commandDryRun(options);
  } else {
    console.log(HELP);
    throw new HelperError("bad_args", `Unknown command: ${command}`);
  }
}

main().catch((error) => {
  console.error(`Error (${plainErrorCode(error)}): ${error instanceof Error ? error.message : "Something went wrong."}`);
  process.exitCode = 1;
});

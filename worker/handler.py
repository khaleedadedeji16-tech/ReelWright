"""ReelWright RunPod worker skeleton.

Runs ONE locked-recipe job on the user's own RunPod serverless endpoint:
validate the ReelWright job payload, send the frozen ComfyUI workflow to
the ComfyUI running beside this handler, wait for it, and return only an
output file reference (filename/subfolder/type).

Skeleton limits, on purpose:
- Python standard library only. No model downloads, no shell commands,
  nothing in the payload is ever executed as code.
- Not runnable as a real video maker until the owner picks models,
  builds/validates the ComfyUI graph, and bakes them into the image
  (see Dockerfile TODOs and README.md). Placeholder workflows are
  refused with ``recipe_not_ready``.
- Returning the file itself (upload to storage) is a later step; this
  returns a reference only.

Payload (RunPod wraps it as ``{"input": {...}}``; a bare job dict also
works for local testing)::

    {
      "job_id": "uuid",
      "recipe_key": "recipe-1",
      "recipe_version": 1,
      "workflow_snapshot": {"workflow": {...}, "inputMap": {...}, ...},
      "input": {"scenePrompt": "...", "hook": "...", ...},
      "dry_run": false
    }

``input`` may use the story-job field names ReelWright already freezes
(scenePrompt, voiceoverText, hook, ...) or the recipe blank names
(scene, voiceover, hook, aspect, length, seed, characterImage).
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid

MAX_PAYLOAD_BYTES = 512_000
MAX_TEXT_CHARS = 4_000
DEFAULT_COMFYUI_URL = "http://127.0.0.1:8188"
DEFAULT_TIMEOUT_SECONDS = 600
MAX_TIMEOUT_SECONDS = 1_800
POLL_INTERVAL_SECONDS = 2.0

ASPECTS = {"9:16", "1:1", "16:9"}
PLACEHOLDER_RE = re.compile(r"todo|placeholder|replace[_-]?me", re.IGNORECASE)
NODE_ID_RE = re.compile(r"^\d{1,6}$")
FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]*$")

# ReelWright story-job input names -> Recipe 1 blank names.
INPUT_ALIASES = {
    "scenePrompt": "scene",
    "voiceoverText": "voiceover",
    "character_image": "characterImage",
    "lengthSeconds": "length",
}


class JobError(Exception):
    """A plain, user-safe failure: stable code + short message."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _is_placeholder(value: object) -> bool:
    return not isinstance(value, str) or not value.strip() or bool(PLACEHOLDER_RE.search(value))


def normalize_blanks(raw_input: object) -> dict:
    """Validate job input blanks; return a clean dict keyed by blank name."""
    if not isinstance(raw_input, dict):
        raise JobError("bad_input", "Job input must be an object of simple blanks.")
    blanks: dict = {}
    for key, value in raw_input.items():
        blank_key = INPUT_ALIASES.get(key, key)
        if isinstance(value, str):
            if len(value) > MAX_TEXT_CHARS:
                raise JobError("bad_input", f"Input '{key}' is too long.")
            blanks[blank_key] = value.strip()
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            blanks[blank_key] = value
        elif value is None:
            continue
        # Objects/lists/booleans are dropped: blanks are simple values only,
        # never structures the worker would have to interpret.
    if not blanks.get("scene"):
        raise JobError("bad_input", "This job has no scene words.")
    aspect = blanks.get("aspect", "9:16")
    if aspect not in ASPECTS:
        raise JobError("bad_input", "Aspect must be 9:16, 1:1 or 16:9.")
    blanks["aspect"] = aspect
    length = blanks.get("length", 6)
    if not isinstance(length, (int, float)) or not (3 <= float(length) <= 15):
        raise JobError("bad_input", "Length must be between 3 and 15 seconds.")
    blanks["length"] = length
    seed = blanks.get("seed", 0)
    if not isinstance(seed, int) or isinstance(seed, bool) or not (0 <= seed <= 2_147_483_647):
        raise JobError("bad_input", "Seed must be a whole number from 0 to 2147483647.")
    blanks["seed"] = seed
    return blanks


def extract_prompt(workflow: object) -> dict:
    """Pull the ComfyUI API-format prompt out of a frozen workflow.

    Accepts the recipe-pack shape (``{"comfyui": {"prompt": {...}}}``) or a
    raw API prompt (node id -> {"class_type": ..., "inputs": {...}}).
    Placeholder templates are refused, never sent to ComfyUI.
    """
    if not isinstance(workflow, dict) or not workflow:
        raise JobError("recipe_not_ready", "This recipe has no workflow yet.")
    if workflow.get("templateStatus") == "placeholder_needs_validation":
        raise JobError(
            "recipe_not_ready",
            "This recipe is still a template. Real models and a checked ComfyUI graph are needed first.",
        )
    comfyui = workflow.get("comfyui")
    prompt = comfyui.get("prompt") if isinstance(comfyui, dict) else workflow.get("prompt", workflow)
    if not isinstance(prompt, dict) or not prompt:
        raise JobError("recipe_not_ready", "This recipe workflow is empty.")
    for node_id, node in prompt.items():
        if not NODE_ID_RE.match(str(node_id)):
            raise JobError(
                "recipe_not_ready",
                "This recipe still has placeholder ComfyUI node ids and is not ready to run.",
            )
        if not isinstance(node, dict) or _is_placeholder(node.get("class_type")):
            raise JobError("recipe_not_ready", "This recipe has placeholder ComfyUI nodes.")
        if not isinstance(node.get("inputs", {}), dict):
            raise JobError("bad_workflow", "A workflow node has invalid inputs.")
    return prompt


def apply_input_map(prompt: dict, input_map: object, blanks: dict) -> dict:
    """Write blank values into the mapped node inputs. Data only, no code."""
    result = json.loads(json.dumps(prompt))  # deep copy; never mutate the snapshot
    if input_map is None:
        return result
    if not isinstance(input_map, dict):
        raise JobError("bad_workflow", "The recipe input map is invalid.")
    for blank_key, mapping in input_map.items():
        if blank_key not in blanks:
            continue
        if isinstance(mapping, dict):
            node_id, input_name = str(mapping.get("nodeId", "")), mapping.get("input")
        elif isinstance(mapping, str) and "." in mapping:
            node_id, input_name = mapping.rsplit(".", 1)
        else:
            raise JobError("bad_workflow", "The recipe input map is invalid.")
        if not NODE_ID_RE.match(node_id) or not isinstance(input_name, str) or not input_name:
            raise JobError("recipe_not_ready", "The recipe input map still has placeholder nodes.")
        node = result.get(node_id)
        if not isinstance(node, dict):
            raise JobError("bad_workflow", "The recipe input map points at a missing node.")
        node.setdefault("inputs", {})[input_name] = blanks[blank_key]
    return result


def validate_job_payload(payload: object) -> dict:
    """Validate one ReelWright job payload; return the cleaned job."""
    if not isinstance(payload, dict):
        raise JobError("bad_request", "Send the job as a JSON object.")
    if len(json.dumps(payload)) > MAX_PAYLOAD_BYTES:
        raise JobError("bad_request", "This job payload is too large.")
    job = payload.get("input") if isinstance(payload.get("input"), dict) and "job_id" not in payload else payload
    if not isinstance(job, dict):
        raise JobError("bad_request", "Send the job as a JSON object.")

    job_id = job.get("job_id") or job.get("id")
    if not isinstance(job_id, str):
        raise JobError("bad_request", "This job has no job id.")
    try:
        job_id = str(uuid.UUID(job_id))
    except (ValueError, AttributeError):
        raise JobError("bad_request", "This job id is not valid.") from None

    recipe_key = job.get("recipe_key") or job.get("recipeKey")
    if not isinstance(recipe_key, str) or not re.match(r"^[a-z0-9][a-z0-9_-]{1,63}$", recipe_key):
        raise JobError("bad_request", "This job has no valid recipe key.")
    recipe_version = job.get("recipe_version") or job.get("recipeVersion")
    if not isinstance(recipe_version, int) or isinstance(recipe_version, bool) or recipe_version < 1:
        raise JobError("bad_request", "This job has no valid recipe version.")

    snapshot = job.get("workflow_snapshot") or job.get("workflowSnapshot") or {}
    if not isinstance(snapshot, dict):
        raise JobError("bad_workflow", "The frozen recipe snapshot is invalid.")
    workflow = snapshot.get("workflow", snapshot)
    input_map = snapshot.get("inputMap", snapshot.get("input_map"))
    blanks = normalize_blanks(job.get("input") or job.get("blanks") or {})
    prompt = apply_input_map(extract_prompt(workflow), input_map, blanks)

    return {
        "job_id": job_id,
        "recipe_key": recipe_key,
        "recipe_version": recipe_version,
        "blanks": blanks,
        "prompt": prompt,
        "dry_run": job.get("dry_run") is True or job.get("dryRun") is True,
    }


def extract_output_reference(history_entry: object, prompt_id: str) -> dict:
    """First output file reference from a ComfyUI /history entry."""
    entry = history_entry.get(prompt_id) if isinstance(history_entry, dict) else None
    outputs = entry.get("outputs") if isinstance(entry, dict) else None
    if not isinstance(outputs, dict):
        raise JobError("comfyui_no_output", "ComfyUI finished without an output file.")
    for node_output in outputs.values():
        if not isinstance(node_output, dict):
            continue
        for kind in ("videos", "gifs", "images"):
            files = node_output.get(kind)
            if not isinstance(files, list):
                continue
            for file_ref in files:
                if not isinstance(file_ref, dict):
                    continue
                filename = file_ref.get("filename")
                if (
                    isinstance(filename, str)
                    and FILENAME_RE.match(filename)
                    and ".." not in filename
                    and "/" not in filename
                    and "\\" not in filename
                ):
                    subfolder = file_ref.get("subfolder", "")
                    file_type = file_ref.get("type", "output")
                    return {
                        "filename": filename,
                        "subfolder": subfolder if isinstance(subfolder, str) else "",
                        "type": file_type if isinstance(file_type, str) else "output",
                    }
    raise JobError("comfyui_no_output", "ComfyUI finished without an output file.")


def comfyui_url() -> str:
    url = os.environ.get("COMFYUI_URL", DEFAULT_COMFYUI_URL).strip().rstrip("/")
    if not re.match(r"^https?://[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+$", url):
        raise JobError("worker_misconfigured", "COMFYUI_URL is not a valid address.")
    return url


def timeout_seconds() -> int:
    raw = os.environ.get("REELWRIGHT_JOB_TIMEOUT_SECONDS", "")
    try:
        value = int(raw)
    except ValueError:
        return DEFAULT_TIMEOUT_SECONDS
    return max(10, min(value, MAX_TIMEOUT_SECONDS))


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        return None


def _comfy_request(method: str, path: str, body: dict | None, timeout: float) -> dict:
    request = urllib.request.Request(
        f"{comfyui_url()}{path}",
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
        method=method,
    )
    opener = urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(request, timeout=timeout) as response:
            raw = response.read(MAX_PAYLOAD_BYTES)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise JobError(
            "comfyui_unreachable",
            "The worker could not reach ComfyUI. Check the template is running ComfyUI.",
        ) from None
    try:
        parsed = json.loads(raw or b"{}")
    except json.JSONDecodeError:
        raise JobError("comfyui_bad_reply", "ComfyUI sent a reply the worker could not read.") from None
    return parsed if isinstance(parsed, dict) else {}


def run_comfyui_job(prompt: dict, *, request_fn=None, sleep_fn=time.sleep, clock=time.monotonic) -> dict:
    """POST /prompt, poll /history, return the output reference."""
    request = request_fn or _comfy_request
    deadline = clock() + timeout_seconds()
    queued = request("POST", "/prompt", {"prompt": prompt, "client_id": f"reelwright-{uuid.uuid4()}"}, 30)
    prompt_id = queued.get("prompt_id")
    if not isinstance(prompt_id, str) or not prompt_id:
        raise JobError("comfyui_rejected", "ComfyUI refused this workflow. Check the recipe nodes and models.")
    while clock() < deadline:
        history = request("GET", f"/history/{prompt_id}", None, 30)
        entry = history.get(prompt_id) if isinstance(history, dict) else None
        status = entry.get("status") if isinstance(entry, dict) else None
        if isinstance(status, dict) and status.get("status_str") == "error":
            raise JobError("comfyui_failed", "ComfyUI could not finish this video.")
        if isinstance(entry, dict) and entry.get("outputs"):
            return {"prompt_id": prompt_id, "output": extract_output_reference(history, prompt_id)}
        sleep_fn(POLL_INTERVAL_SECONDS)
    raise JobError("job_timeout", "This video took too long and was stopped. Try again or use a bigger GPU.")


def handler(event: object, _context: object = None) -> dict:
    """RunPod serverless entrypoint. Always returns a plain result dict."""
    started = time.monotonic()
    try:
        job = validate_job_payload(event)
        if job["dry_run"]:
            return {
                "ok": True,
                "dry_run": True,
                "job_id": job["job_id"],
                "recipe_key": job["recipe_key"],
                "recipe_version": job["recipe_version"],
                "output": {"filename": "dry-run.mp4", "subfolder": "reelwright", "type": "output"},
            }
        result = run_comfyui_job(job["prompt"])
        return {
            "ok": True,
            "job_id": job["job_id"],
            "recipe_key": job["recipe_key"],
            "recipe_version": job["recipe_version"],
            "prompt_id": result["prompt_id"],
            "output": result["output"],
            "gpu_seconds": round(time.monotonic() - started, 3),
        }
    except JobError as error:
        return {"ok": False, "error": {"code": error.code, "message": error.message}}
    except Exception:  # Never leak a traceback (or anything secret) to the caller.
        return {
            "ok": False,
            "error": {"code": "worker_failed", "message": "The worker could not finish this video."},
        }


if __name__ == "__main__":
    # On RunPod, the runpod package (added with the real image) drives the
    # handler. Locally, read one job JSON from stdin and print the result,
    # e.g. a dry-run payload, to check validation without a GPU.
    try:
        import runpod  # type: ignore[import-not-found]

        runpod.serverless.start({"handler": handler})
    except ImportError:
        payload = json.load(sys.stdin)
        print(json.dumps(handler(payload)))

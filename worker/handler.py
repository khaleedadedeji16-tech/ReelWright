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
(scene, voiceover, hook, aspect, length, seed, characterImage). Story jobs
(no ``mode``) keep the old rules: length 3-15 seconds.

Generation jobs add ``mode`` (text_to_image, image_to_image,
text_to_video, image_to_video, video_to_video) plus positivePrompt,
negativePrompt, style, durationSeconds (up to 180, never above the
``maxDurationSeconds`` plan cap ReelWright sends: 10 Free / 60 Starter /
180 Pro, 0 = mode not allowed), a cast list (max 6), a voice object
(none/preset/designed/cloned; cloned needs consentConfirmed) and, for long
videos, a scenePlan (max 36 chunks of 15 seconds or less, adding up to
about the full duration). See recipes/generation/. Cast/voice/scenePlan
are validated, then handed to the workflow as JSON-text blanks (plus simple
voiceMode/voiceText/... blanks) so inputMap values stay simple. Nothing in
the payload is ever executed as code or a shell command.
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid

MAX_PAYLOAD_BYTES = 512_000
MAX_TEXT_CHARS = 4_000
MAX_NEGATIVE_CHARS = 2_000
MAX_STYLE_CHARS = 120
MAX_CAST = 6
MAX_SCENE_CHUNKS = 36
MAX_CHUNK_SECONDS = 15
MAX_DURATION_SECONDS = 180
LEGACY_MAX_LENGTH_SECONDS = 15
DEFAULT_COMFYUI_URL = "http://127.0.0.1:8188"
DEFAULT_TIMEOUT_SECONDS = 600
MAX_TIMEOUT_SECONDS = 1_800
POLL_INTERVAL_SECONDS = 2.0

ASPECTS = {"9:16", "1:1", "16:9", "4:5", "3:4", "21:9"}
MODES = {"text_to_image", "image_to_image", "text_to_video", "image_to_video", "video_to_video"}
IMAGE_MODES = {"text_to_image", "image_to_image"}
VOICE_MODES = {"none", "preset", "designed", "cloned"}
PLACEHOLDER_RE = re.compile(r"todo|placeholder|replace[_-]?me", re.IGNORECASE)
NODE_ID_RE = re.compile(r"^\d{1,6}$")
FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]*$")
# ReelWright ids only: never a URL, path or shell fragment.
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$")
LANGUAGE_RE = re.compile(r"^[a-z]{2,3}(-[A-Za-z]{2,4})?$")
CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

# ReelWright story-job / generation input names -> blank names.
INPUT_ALIASES = {
    "scenePrompt": "scene",
    "voiceoverText": "voiceover",
    "character_image": "characterImage",
    "lengthSeconds": "length",
    "generationMode": "mode",
    "positive_prompt": "positivePrompt",
    "negative_prompt": "negativePrompt",
    "duration_seconds": "durationSeconds",
    "duration": "durationSeconds",
    "max_duration_seconds": "maxDurationSeconds",
    "scene_plan": "scenePlan",
    "reference_file_id": "referenceFileId",
    "source_file_id": "sourceFileId",
}

# Structured blanks: validated as objects/lists, never passed through raw.
STRUCTURED_KEYS = {"cast", "voice", "scenePlan"}
# Id blanks that must be plain ReelWright ids, never URLs or paths.
ID_KEYS = {"referenceFileId", "sourceFileId", "inputFileId"}
CAST_FIELDS = {"name": 80, "role": 80, "description": 500}
CAST_ID_FIELDS = ("referenceFileId", "characterId", "personaId")
VOICE_FIELDS = {"description": 500, "voiceName": 80}
# Ready-voice catalog codes; keep in step with lib/generation/catalog.ts.
PRESET_VOICE_CODES = {
    "calm-narrator", "warm-storyteller", "young-woman", "deep-man",
    "book-trailer", "faceless-animation", "cartoon-character",
    "energetic-creator",
}
# Designed-voice choices; age feel is adult only.
VOICE_DESIGN_OPTIONS = {
    "presentation": {"woman", "man", "neutral"},
    "ageFeel": {"young_adult", "adult", "mature_adult"},
    "tone": {"calm", "warm", "happy", "serious", "cinematic", "playful", "scary", "energetic"},
    "speed": {"slow", "natural", "fast"},
    "strength": {"soft", "natural", "strong"},
}
SCENE_FIELDS = {"title": 120, "transition": 80, "voiceText": MAX_TEXT_CHARS}


class JobError(Exception):
    """A plain, user-safe failure: stable code + short message."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _is_placeholder(value: object) -> bool:
    return not isinstance(value, str) or not value.strip() or bool(PLACEHOLDER_RE.search(value))


def _bad(message: str) -> JobError:
    return JobError("bad_input", message)


def _clean_text(value: object, label: str, max_chars: int) -> str:
    if not isinstance(value, str):
        raise _bad(f"Input '{label}' must be text.")
    text = value.strip()
    if len(text) > max_chars:
        raise _bad(f"Input '{label}' is too long.")
    if CONTROL_RE.search(text):
        raise _bad(f"Input '{label}' has characters that are not allowed.")
    return text


def _clean_id(value: object, label: str) -> str:
    if not isinstance(value, str) or not ID_RE.match(value.strip()):
        raise _bad(f"Input '{label}' must be a plain ReelWright id, not a link or file path.")
    return value.strip()


def _clean_number(value: object, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise _bad(f"Input '{label}' must be a number.")
    return value


def _validate_cast(raw: object) -> list:
    if not isinstance(raw, list):
        raise _bad("Cast must be a list of characters.")
    if len(raw) > MAX_CAST:
        raise _bad(f"A job can have at most {MAX_CAST} characters in its cast.")
    cast = []
    for entry in raw:
        if not isinstance(entry, dict):
            raise _bad("Each cast character must be an object with a name or id.")
        unknown = set(entry) - set(CAST_FIELDS) - set(CAST_ID_FIELDS)
        if unknown:
            raise _bad("A cast character has fields ReelWright does not allow.")
        clean: dict = {}
        for field, cap in CAST_FIELDS.items():
            if entry.get(field) is not None:
                clean[field] = _clean_text(entry[field], f"cast {field}", cap)
        for field in CAST_ID_FIELDS:
            if entry.get(field) is not None:
                clean[field] = _clean_id(entry[field], f"cast {field}")
        if not clean.get("name") and not any(clean.get(field) for field in CAST_ID_FIELDS):
            raise _bad("Each cast character needs a name or a character/persona/reference id.")
        cast.append(clean)
    return cast


def _validate_voice(raw: object) -> dict:
    if not isinstance(raw, dict):
        raise _bad("Voice must be an object.")
    allowed = {
        "mode", "voiceId", "presetCode", "design", "text", "language",
        "consentConfirmed", "consent", "hasConsent",
    }
    unknown = set(raw) - allowed - set(VOICE_FIELDS)
    if unknown:
        raise _bad("Voice has fields ReelWright does not allow.")
    mode = raw.get("mode", "none")
    if mode not in VOICE_MODES:
        raise _bad("Voice mode must be none, preset, designed or cloned.")
    voice: dict = {"mode": mode}
    if raw.get("voiceId") is not None:
        voice["voiceId"] = _clean_id(raw["voiceId"], "voice voiceId")
    if raw.get("presetCode") is not None:
        preset = raw["presetCode"]
        if preset not in PRESET_VOICE_CODES:
            raise _bad("That ready voice is not in the ReelWright voice list.")
        voice["presetCode"] = preset
    if mode == "preset" and not voice.get("presetCode"):
        raise _bad("A ready voice needs a presetCode from the ReelWright voice list.")
    if mode != "preset" and voice.get("presetCode"):
        raise _bad("Only a ready voice can carry a presetCode.")
    if raw.get("design") is not None:
        design_raw = raw["design"]
        if not isinstance(design_raw, dict):
            raise _bad("Designed voice fields must be an object.")
        unknown_design = set(design_raw) - set(VOICE_DESIGN_OPTIONS) - {"accent"}
        if unknown_design:
            raise _bad("Designed voice has fields ReelWright does not allow.")
        design: dict = {}
        for field, options in VOICE_DESIGN_OPTIONS.items():
            value = design_raw.get(field)
            if value is not None:
                if value not in options:
                    raise _bad(f"Designed voice {field} is not an allowed choice.")
                design[field] = value
        if design_raw.get("accent") is not None:
            design["accent"] = _clean_text(design_raw["accent"], "voice accent", 60)
        if design:
            voice["design"] = design
    if raw.get("text") is not None:
        voice["text"] = _clean_text(raw["text"], "voice text", MAX_TEXT_CHARS)
    if raw.get("language") is not None:
        language = _clean_text(raw["language"], "voice language", 16)
        if language and not LANGUAGE_RE.match(language):
            raise _bad("Voice language must be a short code like en or en-GB.")
        voice["language"] = language
    for field, cap in VOICE_FIELDS.items():
        if raw.get(field) is not None:
            voice[field] = _clean_text(raw[field], f"voice {field}", cap)
    consent = any(raw.get(key) is True for key in ("consentConfirmed", "consent", "hasConsent"))
    if consent:
        voice["consentConfirmed"] = True
    if mode == "cloned" and not consent:
        # Consent foundation: a copied voice only ever runs with the voice
        # owner's recorded yes, which ReelWright sends as consentConfirmed.
        raise _bad("A cloned voice needs the voice owner's consent before it can be used.")
    return voice


def _validate_scene_plan(raw: object) -> list:
    if not isinstance(raw, list) or not raw:
        raise _bad("Scene plan must be a list of short scenes.")
    if len(raw) > MAX_SCENE_CHUNKS:
        raise _bad(f"A scene plan can have at most {MAX_SCENE_CHUNKS} scenes.")
    plan = []
    for entry in raw:
        if not isinstance(entry, dict):
            raise _bad("Each scene in the scene plan must be an object.")
        allowed = {"prompt", "scenePrompt", "positivePrompt", "durationSeconds", "duration", "length"}
        unknown = set(entry) - allowed - set(SCENE_FIELDS)
        if unknown:
            raise _bad("A scene in the scene plan has fields ReelWright does not allow.")
        prompt_raw = entry.get("prompt", entry.get("scenePrompt", entry.get("positivePrompt")))
        prompt = _clean_text(prompt_raw, "scene prompt", MAX_TEXT_CHARS) if prompt_raw is not None else ""
        if not prompt:
            raise _bad("Each scene in the scene plan needs prompt words.")
        duration_raw = entry.get("durationSeconds", entry.get("duration", entry.get("length")))
        if duration_raw is None:
            raise _bad("Each scene in the scene plan needs a durationSeconds length.")
        duration = _clean_number(duration_raw, "scene durationSeconds")
        if not (0 < float(duration) <= MAX_CHUNK_SECONDS):
            raise _bad(f"Each scene must be {MAX_CHUNK_SECONDS} seconds or less.")
        clean: dict = {"prompt": prompt, "durationSeconds": duration}
        for field, cap in SCENE_FIELDS.items():
            if entry.get(field) is not None:
                clean[field] = _clean_text(entry[field], f"scene {field}", cap)
        plan.append(clean)
    return plan


def normalize_blanks(raw_input: object) -> dict:
    """Validate job input blanks; return a clean dict keyed by blank name.

    Backward compatible: a story job (no ``mode``) keeps scene words and a
    3-15 second length. A generation job (with ``mode``) may run up to 180
    seconds, never above ``maxDurationSeconds`` when ReelWright sends it.
    """
    if not isinstance(raw_input, dict):
        raise _bad("Job input must be an object of simple blanks.")
    try:
        if len(json.dumps(raw_input)) > MAX_PAYLOAD_BYTES:
            raise _bad("This job input is too large.")
    except (TypeError, ValueError):
        raise _bad("Job input must be plain JSON data.") from None

    blanks: dict = {}
    structured: dict = {}
    for key, value in raw_input.items():
        if not isinstance(key, str):
            continue
        blank_key = INPUT_ALIASES.get(key, key)
        if blank_key in STRUCTURED_KEYS:
            if value is not None:
                structured[blank_key] = value
        elif isinstance(value, str):
            blanks[blank_key] = _clean_text(value, key, MAX_TEXT_CHARS)
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            blanks[blank_key] = _clean_number(value, key)
        # Other objects/lists/booleans/null are dropped: blanks are simple
        # values only, never structures the worker would have to interpret.

    mode = blanks.get("mode")
    if mode is not None and mode not in MODES:
        raise _bad(
            "Mode must be text_to_image, image_to_image, text_to_video, "
            "image_to_video or video_to_video."
        )

    # Prompt words: scene (story) and positivePrompt (generation) mirror.
    if not blanks.get("scene") and blanks.get("positivePrompt"):
        blanks["scene"] = blanks["positivePrompt"]
    if not blanks.get("positivePrompt") and blanks.get("scene"):
        blanks["positivePrompt"] = blanks["scene"]
    if not blanks.get("scene"):
        raise _bad("This job has no scene words.")
    if blanks.get("negativePrompt") and len(blanks["negativePrompt"]) > MAX_NEGATIVE_CHARS:
        raise _bad("Input 'negativePrompt' is too long.")
    if blanks.get("style") and len(blanks["style"]) > MAX_STYLE_CHARS:
        raise _bad("Input 'style' is too long.")
    for key in ID_KEYS:
        if blanks.get(key):
            blanks[key] = _clean_id(blanks[key], key)
    character_image = blanks.get("characterImage")
    if character_image and (".." in character_image or "/" in character_image or "\\" in character_image):
        raise _bad("Input 'characterImage' must be a plain file name or id, not a path.")

    aspect = blanks.get("aspect", "9:16")
    if aspect not in ASPECTS:
        raise _bad("Aspect must be 9:16, 1:1, 16:9, 4:5, 3:4 or 21:9.")
    blanks["aspect"] = aspect

    # Duration: length (story) and durationSeconds (generation) mirror.
    if "durationSeconds" not in blanks and "length" in blanks:
        blanks["durationSeconds"] = blanks["length"]
    if "length" not in blanks and "durationSeconds" in blanks:
        blanks["length"] = blanks["durationSeconds"]
    cap = blanks.get("maxDurationSeconds")
    if cap is not None:
        cap = _clean_number(cap, "maxDurationSeconds")
        if not (0 <= float(cap) <= MAX_DURATION_SECONDS):
            raise _bad(f"maxDurationSeconds must be between 0 and {MAX_DURATION_SECONDS}.")
        blanks["maxDurationSeconds"] = cap

    scene_plan = _validate_scene_plan(structured["scenePlan"]) if "scenePlan" in structured else None
    if scene_plan is not None and "durationSeconds" not in blanks:
        total = sum(float(chunk["durationSeconds"]) for chunk in scene_plan)
        blanks["durationSeconds"] = blanks["length"] = total

    is_image = mode in IMAGE_MODES
    if is_image and "durationSeconds" not in blanks:
        pass  # Pictures have no length; do not invent one.
    else:
        duration = blanks.get("durationSeconds", 6)
        duration = _clean_number(duration, "durationSeconds")
        if mode is None:
            # Story job: the old rule, unchanged, unless a plan cap says less.
            if not (3 <= float(duration) <= LEGACY_MAX_LENGTH_SECONDS):
                raise _bad("Length must be between 3 and 15 seconds.")
        elif not (1 <= float(duration) <= MAX_DURATION_SECONDS):
            raise _bad(f"Duration must be between 1 and {MAX_DURATION_SECONDS} seconds.")
        if cap is not None and float(duration) > float(cap):
            raise _bad("This video is longer than your plan allows.")
        blanks["durationSeconds"] = blanks["length"] = duration

    if scene_plan is not None:
        total = sum(float(chunk["durationSeconds"]) for chunk in scene_plan)
        duration = float(blanks.get("durationSeconds", total))
        if abs(total - duration) > max(2.0, duration * 0.05):
            raise _bad("The scene plan lengths do not add up to the video length.")
        blanks["scenePlan"] = json.dumps(scene_plan, separators=(",", ":"))
        blanks["sceneCount"] = len(scene_plan)

    if "cast" in structured:
        cast = _validate_cast(structured["cast"])
        blanks["cast"] = json.dumps(cast, separators=(",", ":"))
        blanks["castCount"] = len(cast)

    if "voice" in structured:
        voice = _validate_voice(structured["voice"])
        if not voice.get("text") and blanks.get("voiceover"):
            voice["text"] = blanks["voiceover"]
        blanks["voice"] = json.dumps(voice, separators=(",", ":"))
        blanks["voiceMode"] = voice["mode"]
        if voice.get("voiceId"):
            blanks["voiceId"] = voice["voiceId"]
        if voice.get("presetCode"):
            blanks["voicePresetCode"] = voice["presetCode"]
        if voice.get("design"):
            blanks["voiceDesign"] = json.dumps(voice["design"], separators=(",", ":"))
        if voice.get("text"):
            blanks["voiceText"] = voice["text"]
        if voice.get("language"):
            blanks["voiceLanguage"] = voice["language"]

    seed = blanks.get("seed", 0)
    if not isinstance(seed, int) or isinstance(seed, bool) or not (0 <= seed <= 2_147_483_647):
        raise _bad("Seed must be a whole number from 0 to 2147483647.")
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

"""Stdlib unittest for the worker skeleton: python3 -m unittest discover worker"""

import copy
import unittest
import uuid

import handler as worker


def valid_job():
    return {
        "job_id": str(uuid.uuid4()),
        "recipe_key": "recipe-1",
        "recipe_version": 1,
        "workflow_snapshot": {
            "workflow": {
                "comfyui": {
                    "prompt": {
                        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
                        "9": {"class_type": "SaveVideo", "inputs": {"filename_prefix": "reelwright"}},
                    }
                }
            },
            "inputMap": {"scene": {"nodeId": "6", "input": "text"}},
        },
        "input": {"scenePrompt": "A lighthouse at dawn", "hook": "Wait for it", "seed": 42},
    }


class ValidateJobPayloadTests(unittest.TestCase):
    def test_valid_job_maps_blanks_into_prompt(self):
        job = worker.validate_job_payload(valid_job())
        self.assertEqual(job["recipe_key"], "recipe-1")
        self.assertEqual(job["blanks"]["scene"], "A lighthouse at dawn")
        self.assertEqual(job["prompt"]["6"]["inputs"]["text"], "A lighthouse at dawn")
        self.assertEqual(job["blanks"]["aspect"], "9:16")

    def test_runpod_input_wrapper(self):
        job = worker.validate_job_payload({"input": valid_job()})
        self.assertEqual(job["recipe_version"], 1)

    def test_placeholder_template_is_refused(self):
        payload = valid_job()
        payload["workflow_snapshot"]["workflow"] = {
            "templateStatus": "placeholder_needs_validation",
            "comfyui": {"prompt": {"TODO_NODE": {"class_type": "TODO_X", "inputs": {}}}},
        }
        with self.assertRaises(worker.JobError) as caught:
            worker.validate_job_payload(payload)
        self.assertEqual(caught.exception.code, "recipe_not_ready")

    def test_bad_ids_and_blanks_are_refused(self):
        for mutate in (
            lambda p: p.update(job_id="not-a-uuid"),
            lambda p: p.update(recipe_key="Recipe 1!"),
            lambda p: p["input"].update(scenePrompt=""),
            lambda p: p["input"].update(aspect="4:3"),
            lambda p: p["input"].update(seed=-1),
            lambda p: p["input"].update(length=60),
        ):
            payload = valid_job()
            mutate(payload)
            with self.assertRaises(worker.JobError):
                worker.validate_job_payload(payload)

    def test_snapshot_is_not_mutated(self):
        payload = valid_job()
        original = copy.deepcopy(payload)
        worker.validate_job_payload(payload)
        self.assertEqual(payload, original)


def generation_input(**overrides):
    data = {
        "mode": "text_to_video",
        "positivePrompt": "Ada and Ben relight a lighthouse",
        "negativePrompt": "blurry, watermark",
        "style": "cinematic, warm light",
        "aspect": "21:9",
        "durationSeconds": 60,
        "maxDurationSeconds": 60,
        "seed": 7,
        "cast": [
            {"name": "Ada", "role": "hero", "characterId": "char-ada-1"},
            {"name": "Ben", "role": "friend", "referenceFileId": "file-ben-1"},
        ],
        "voice": {
            "mode": "preset",
            "presetCode": "warm-storyteller",
            "text": "Some doors only open once.",
            "language": "en-GB",
        },
        "scenePlan": [
            {"prompt": f"Scene {i}", "durationSeconds": 10, "voiceText": "Line."}
            for i in range(6)
        ],
    }
    data.update(overrides)
    return data


class GenerationBlanksTests(unittest.TestCase):
    def test_generation_job_blanks_are_simple_and_mirrored(self):
        blanks = worker.normalize_blanks(generation_input())
        self.assertEqual(blanks["mode"], "text_to_video")
        self.assertEqual(blanks["scene"], blanks["positivePrompt"])
        self.assertEqual(blanks["length"], 60)
        self.assertEqual(blanks["durationSeconds"], 60)
        self.assertEqual(blanks["aspect"], "21:9")
        self.assertEqual(blanks["castCount"], 2)
        self.assertIn('"name":"Ada"', blanks["cast"])
        self.assertEqual(blanks["voiceMode"], "preset")
        self.assertEqual(blanks["voicePresetCode"], "warm-storyteller")
        self.assertEqual(blanks["voiceText"], "Some doors only open once.")
        self.assertEqual(blanks["voiceLanguage"], "en-GB")
        self.assertEqual(blanks["sceneCount"], 6)
        self.assertTrue(all(isinstance(v, (str, int, float)) for v in blanks.values()))

    def test_plan_caps_and_absolute_cap_are_enforced(self):
        # Free cap 10, Starter cap 60, Pro cap 180; 0 = mode not allowed.
        for duration, cap in ((11, 10), (61, 60), (181, 180), (10, 0)):
            with self.assertRaises(worker.JobError):
                worker.normalize_blanks(
                    generation_input(durationSeconds=duration, maxDurationSeconds=cap, scenePlan=None)
                )
        blanks = worker.normalize_blanks(
            generation_input(mode="video_to_video", durationSeconds=180, maxDurationSeconds=180,
                             scenePlan=[{"prompt": "x", "durationSeconds": 15}] * 12)
        )
        self.assertEqual(blanks["durationSeconds"], 180)

    def test_image_modes_need_no_duration_and_new_aspects_work(self):
        for aspect in ("4:5", "3:4", "21:9"):
            blanks = worker.normalize_blanks(
                {"mode": "text_to_image", "positivePrompt": "A poster", "aspect": aspect}
            )
            self.assertEqual(blanks["aspect"], aspect)
            self.assertNotIn("durationSeconds", blanks)
        blanks = worker.normalize_blanks(
            {"mode": "image_to_image", "positivePrompt": "Beach background",
             "referenceFileId": "file-1"}
        )
        self.assertEqual(blanks["referenceFileId"], "file-1")

    def test_cast_voice_and_scene_plan_limits(self):
        bad_inputs = (
            generation_input(cast=[{"name": f"C{i}"} for i in range(7)]),
            generation_input(cast=[{"name": "Ada", "referenceFileId": "https://evil.example/x.png"}]),
            generation_input(cast=[{"name": "Ada", "run": "rm -rf"}]),
            generation_input(cast=[{"role": "hero"}]),
            generation_input(voice={"mode": "cloned", "voiceId": "v1", "text": "Hi"}),
            generation_input(voice={"mode": "preset", "text": "x" * 4001}),
            generation_input(voice={"mode": "preset", "language": "english!"}),
            generation_input(voice={"mode": "preset", "presetCode": "celebrity-voice", "text": "Hi"}),
            generation_input(voice={"mode": "preset", "text": "Hi"}),
            generation_input(voice={"mode": "designed", "text": "Hi",
                                    "design": {"ageFeel": "child"}}),
            generation_input(scenePlan=[{"prompt": "x", "durationSeconds": 16}] * 4),
            generation_input(scenePlan=[{"prompt": "x", "durationSeconds": 5}] * 37,
                             durationSeconds=180, maxDurationSeconds=180),
            generation_input(scenePlan=[{"prompt": "x", "durationSeconds": 10}]),
            generation_input(mode="text_to_film"),
            generation_input(style="x" * 121),
            generation_input(negativePrompt="x" * 2001),
            generation_input(sourceFileId="../secret.mp4"),
            generation_input(durationSeconds=float("nan")),
        )
        for data in bad_inputs:
            with self.assertRaises(worker.JobError):
                worker.normalize_blanks(data)

    def test_cloned_voice_with_consent_and_designed_voice_pass(self):
        blanks = worker.normalize_blanks(
            generation_input(
                voice={"mode": "cloned", "voiceId": "clone-1", "text": "Hello",
                       "language": "en", "consentConfirmed": True}
            )
        )
        self.assertEqual(blanks["voiceMode"], "cloned")
        self.assertIn('"consentConfirmed":true', blanks["voice"])
        blanks = worker.normalize_blanks(
            generation_input(voice={"mode": "designed", "description": "Warm storyteller",
                                    "text": "Hello",
                                    "design": {"presentation": "woman", "ageFeel": "adult",
                                               "tone": "warm", "speed": "slow",
                                               "strength": "soft", "accent": "British"}})
        )
        self.assertEqual(blanks["voiceMode"], "designed")
        self.assertIn('"ageFeel":"adult"', blanks["voiceDesign"])

    def test_story_job_rules_unchanged(self):
        blanks = worker.normalize_blanks({"scenePrompt": "Dawn", "lengthSeconds": 15})
        self.assertEqual(blanks["length"], 15)
        self.assertNotIn("mode", blanks)
        with self.assertRaises(worker.JobError):
            worker.normalize_blanks({"scenePrompt": "Dawn", "length": 16})


class HandlerTests(unittest.TestCase):
    def test_dry_run_returns_mock_reference_without_comfyui(self):
        payload = valid_job()
        payload["dry_run"] = True
        result = worker.handler(payload)
        self.assertTrue(result["ok"])
        self.assertEqual(result["output"]["filename"], "dry-run.mp4")

    def test_errors_are_plain_codes_not_tracebacks(self):
        result = worker.handler({"input": {"job_id": "nope"}})
        self.assertFalse(result["ok"])
        self.assertIn("code", result["error"])

    def test_extract_output_reference_rejects_traversal(self):
        history = {"p1": {"outputs": {"9": {"videos": [{"filename": "../secret.mp4"}]}}}}
        with self.assertRaises(worker.JobError):
            worker.extract_output_reference(history, "p1")
        history = {
            "p1": {
                "outputs": {
                    "9": {"videos": [{"filename": "clip_0001.mp4", "subfolder": "reelwright", "type": "output"}]}
                }
            }
        }
        ref = worker.extract_output_reference(history, "p1")
        self.assertEqual(ref["filename"], "clip_0001.mp4")

    def test_run_comfyui_job_polls_history(self):
        calls = []

        def fake_request(method, path, body, timeout):
            calls.append((method, path))
            if path == "/prompt":
                return {"prompt_id": "p1"}
            if len(calls) < 3:
                return {}
            return {
                "p1": {
                    "status": {"status_str": "success"},
                    "outputs": {"9": {"videos": [{"filename": "clip.mp4", "subfolder": "", "type": "output"}]}},
                }
            }

        result = worker.run_comfyui_job({"6": {}}, request_fn=fake_request, sleep_fn=lambda _: None)
        self.assertEqual(result["output"]["filename"], "clip.mp4")


if __name__ == "__main__":
    unittest.main()

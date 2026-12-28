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

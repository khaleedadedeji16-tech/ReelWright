# ReelWright RunPod worker image — SKELETON ONLY.
#
# This image does NOT make videos yet. Before it can, the owner must:
#   1. Replace the base image with a CUDA image that can run ComfyUI on
#      the GPU sizes users will rent (pin an exact tag/digest).
#   2. Install ComfyUI at a pinned version/commit and the pinned custom
#      node packs from the recipe pack manifest.
#   3. Bake in (or mount) the chosen model files and verify every file
#      against the manifest SHA-256 checksums at build time. Models are
#      never downloaded at job time, and never from a job payload.
#   4. Add the `runpod` Python package (pinned) so handler.py can serve
#      as a RunPod serverless handler, and start ComfyUI beside it
#      (COMFYUI_URL, default http://127.0.0.1:8188).
#   5. Run the recipe 20-video test on this exact image before any user
#      is told to use the template.
#
# TODO(owner): choose base image, ComfyUI version, models. Until then the
# plain Python base below only proves the handler packaging.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    COMFYUI_URL=http://127.0.0.1:8188 \
    REELWRIGHT_JOB_TIMEOUT_SECONDS=600

WORKDIR /app

# Stdlib-only handler: no requirements to install yet. When the real
# image is built, pin runpod (and ComfyUI's deps) here instead.
COPY handler.py ./handler.py

# Run as a non-root user.
RUN useradd --create-home --uid 10001 reelwright \
    && chown -R reelwright:reelwright /app
USER reelwright

# TODO(owner): real entrypoint starts ComfyUI first, waits for it to
# answer on COMFYUI_URL, then starts the RunPod handler. The skeleton
# entrypoint below only runs the handler (stdin JSON locally, or the
# RunPod serverless loop once the runpod package is installed).
CMD ["python", "handler.py"]

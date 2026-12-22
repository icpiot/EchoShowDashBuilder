"""Bounded, event-only exports. No FFmpeg arguments come from a dashboard."""
import asyncio
import re
import time
from pathlib import PurePosixPath
from uuid import uuid4


class ClipError(Exception):
    """A short safe message for Lovelace."""


def interval(event, now):
    camera = event.get("camera", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", camera) or not event.get("has_clip"):
        raise ClipError("This event has no recording.")
    start = max(0, int(event["start_time"]) - 2)
    end = min(start + 180, int(now) - 1, int(event.get("end_time") or start + 28) + 3)
    if end <= start:
        raise ClipError("The recording is still being saved.")
    return camera, start, end


SIZES = {"480p": "854:480", "720p": "1280:720", "show5": "960:480", "show8": "1280:800"}


def settings(camera, config, software=False, resolution="720p", acceleration="auto"):
    preset = str(config.get("record", {}).get("export", {}).get("hwaccel_args", ""))
    cuda = "nvidia" in preset and acceleration != "cpu"
    if acceleration == "gpu" and not cuda:
        raise ClipError("GPU mode requires an NVIDIA export preset. Choose Auto or CPU.")
    # Wide sources may exceed NVDEC limits. Retry decoding on CPU, keeping NVENC.
    gpu = cuda and not software
    size = SIZES[resolution]
    scale = f"scale_cuda={size}:format=nv12" if gpu else f"scale={size}"
    # Echo Show playback uses the selected device canvas exactly; do not
    # silently preserve the camera aspect ratio and return a different size.
    scale += ":force_divisible_by=2"
    if not gpu:
        scale += ":flags=fast_bilinear,format=yuv420p"
    codec = "h264_nvenc" if cuda else "libx264"
    speed = "p4" if cuda else "veryfast"
    return {
        "source": "recordings",
        "name": "Echo clip " + uuid4().hex,
        "ffmpeg_input_args": "-threads 3" if gpu else "-hwaccel none -threads 4",
        "ffmpeg_output_args": f"-vf {scale} -c:v {codec} -preset {speed} -c:a aac -b:a 96k",
        "cpu_fallback": False,
    }


async def prepare(api, event_id, download, cleanup, sleep=asyncio.sleep, *,
                  resolution="720p", acceleration="auto", duration=180):
    event = await api("get", f"api/events/{event_id}")
    camera, start, end = interval(event, time.time())
    end = min(end, start + duration)

    config = (await api("get", "api/config"))["cameras"][camera]
    path = f"api/export/custom/{camera}/start/{start}/end/{end}"
    for software in (False, True):
        body = settings(camera, config, software, resolution, acceleration)
        body["ffmpeg_output_args"] += f" -t {end-start}"
        result = await api("post", path, body)
        uid = result.get("export_id", "")
        if not result.get("success") or not re.fullmatch(r"[a-zA-Z0-9_-]+", uid):
            raise ClipError("Frigate did not accept the export.")
        try:
            for _ in range(100):
                await sleep(1)
                item = await api("get", "api/exports/" + uid, missing=True)
                if not item:
                    job = await api("get", "api/jobs/export/" + uid, missing=True)
                    if job and job.get("status") == "failed":
                        break
                    continue
                if item.get("in_progress"):
                    continue
                if item.get("id") != uid or item.get("name") != body["name"] or item.get("camera") != camera:
                    raise ClipError("Unexpected Frigate export.")
                file = PurePosixPath(item["video_path"])
                if file.parent != PurePosixPath("/media/frigate/exports") or not re.fullmatch(r"[\w.-]+\.mp4", file.name):
                    raise ClipError("Invalid Frigate video path.")
                video = await download("exports/" + file.name)
                return video, f"{camera} · {event.get('label') or 'Event'}"[:100]
            else:
                raise ClipError("Frigate took too long to prepare the clip.")
        finally:
            await cleanup(uid, body["name"], camera)
        if "scale_cuda" not in body["ffmpeg_output_args"]:
            break
    raise ClipError("Frigate could not convert this recording.")

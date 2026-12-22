import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"custom_components"/"echo_dash_builder"))
from native_export import prepare, interval, ClipError, settings

class TestExport(unittest.IsolatedAsyncioTestCase):
    def test_screen_limits(self):
        config = {"record": {"export": {"hwaccel_args": "preset-nvidia"}}}
        for mode, size in (("show5","960:480"), ("show8","1280:800"), ("480p","854:480"), ("720p","1280:720")):
            cpu = settings("camera", config, resolution=mode, acceleration="cpu")
            self.assertIn("scale="+size, cpu["ffmpeg_output_args"])
            self.assertIn("libx264", cpu["ffmpeg_output_args"])
            gpu = settings("camera", config, resolution=mode, acceleration="gpu")
            self.assertIn("scale_cuda="+size, gpu["ffmpeg_output_args"])
            self.assertIn("force_divisible_by=2", gpu["ffmpeg_output_args"])
        with self.assertRaises(ClipError):
            settings("camera", {}, acceleration="gpu")

    def test_window(self):
        with self.assertRaises(ClipError):
            interval({"camera":"../bad","has_clip":True},100)
        self.assertEqual(interval({"camera":"k","has_clip":True,"start_time":4,"end_time":900},1000),("k",2,182))

    async def test_retry_and_cleanup(self):
        bodies=[]
        async def api(method,path,body=None,**kwargs):
            if path.startswith("api/events/"):
                return {"camera":"street","has_clip":True,"start_time":200,"end_time":210}
            if path=="api/config":
                return {"cameras":{"street":{"record":{"export":{"hwaccel_args":"preset-nvidia"}}}}}
            if method=="post":
                bodies.append(body)
                return {"success":True,"export_id":"job"+str(len(bodies))}
            if path.startswith("api/jobs/"):return {"status":"failed"}
            if path.endswith("job1"):return None
            return {"camera":"street","id":"job2","name":bodies[1]["name"],"video_path":"/media/frigate/exports/test.mp4"}
        cleanup=AsyncMock()
        async def download(path):
            if path.startswith("api/events/"):
                raise RuntimeError("event clip unavailable")
            return b"video"
        clip,title=await prepare(api,"1-test",download,cleanup,sleep=AsyncMock(),duration=7)
        self.assertTrue(all(body["ffmpeg_output_args"].endswith(" -t 7") for body in bodies))
        self.assertEqual(clip,b"video")
        self.assertEqual(cleanup.await_count,2)
        self.assertIn("scale_cuda=1280:720",bodies[0]["ffmpeg_output_args"])
        self.assertIn("-hwaccel none",bodies[1]["ffmpeg_input_args"])
        self.assertIn("h264_nvenc",bodies[1]["ffmpeg_output_args"])

if __name__=="__main__":unittest.main()

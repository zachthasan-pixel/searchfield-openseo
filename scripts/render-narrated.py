"""Build the 26-second narrated walkthrough with the supplied studio voice take.

Place query-to-brief-emily.mp3 and render-tour.py beside this source, then run
python render-narrated.py. Requirements are Python 3, Pillow and FFmpeg.
"""
from bisect import bisect_right
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
spec = spec_from_file_location("searchfield_motion", ROOT / "render-tour.py")
motion = module_from_spec(spec)
spec.loader.exec_module(motion)

BASE = ROOT / "query-to-brief-narrated"
VOICE = ROOT / "query-to-brief-emily.mp3"
DURATION = 26
LEAD_MS = 300

# In-points come from phrase boundaries on the original narration, with the
# short opening hold included. Each line is also a break-safe caption unit.
CUES = [
    (.300, 3.120, ["Export the Queries table from Search Console."]),
    (3.120, 4.620, ["Import your CSV,"]),
    (4.620, 8.055, ["preview the rows, and choose Use this export."]),
    (8.055, 9.450, ["In Keyword Explorer,"]),
    (9.450, 15.932, ["this field guide query has 6,840 impressions", "and an average position of 8.4."]),
    (15.932, 16.950, ["Open the query,"]),
    (16.950, 18.621, ["then save it to your brief."]),
    (18.621, 19.840, ["In Saved Brief,"]),
    (19.840, 23.680, ["enter your editorial goal and download", "the editable Markdown file."]),
]
STARTS = [0, 8.055, 15.932, 18.621]
# Match the clicks, text entry and highlights to the words using an animation
# clock that can pause independently of the narrator.
CLOCKS = [
    [(0, 0), (3.1, .8), (4.6, 2.55), (5.3, 3.1), (6.85, 4.65), (8.055, 6.49)],
    [(0, 0), (1.35, 1.1), (6.7, 4.04), (7.75, 4.7)],
    [(0, 0), (.88, 2.10), (1.89, 3.55), (2.689, 6.49)],
    [(0, 0), (1.12, .1), (2.72, 2.08), (3.6, 3.65), (7.379, 6.49)],
]


def animation_time(index, elapsed):
    points = CLOCKS[index]
    for (begin, a), (end, b) in zip(points, points[1:]):
        if elapsed <= end:
            return a + (b - a) * (elapsed - begin) / (end - begin)
    return points[-1][1]


def paint_frame(t):
    index = bisect_right(STARTS, t) - 1
    elapsed = t - STARTS[index]
    page = motion.scene(index, animation_time(index, elapsed))
    if index and elapsed < .21:
        prior = motion.scene(index - 1, CLOCKS[index - 1][-1][1])
        page = Image.blend(prior, page, motion.smooth(elapsed / .21))
    d = ImageDraw.Draw(page)
    d.rectangle((0, 592, motion.W, motion.H), fill=motion.FOREST)
    lines = next((lines for a, b, lines in CUES if a <= t < b), [])
    for i, caption in enumerate(lines):
        y = 650 + (i - (len(lines) - 1) / 2) * 38
        motion.txt(d, 640, y, caption, 32, "#F5F4E9", "bold", "mm")
    d.rectangle((0, 713, motion.W, 719), fill="#365C50")
    d.rectangle((0, 713, round(motion.W * t / DURATION), 719), fill="#CC9670")
    return page


def render():
    if not VOICE.is_file():
        raise FileNotFoundError(VOICE)
    cues = ["WEBVTT", ""]
    for start, end, lines in CUES:
        cues += [f"{motion.timestamp(start)} --> {motion.timestamp(end)}", *lines, ""]
    BASE.with_suffix(".vtt").write_text("\n".join(cues), encoding="utf8")
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{motion.W}x{motion.H}",
        "-r", str(motion.FPS), "-i", "-", "-i", str(VOICE),
        "-map", "0:v:0", "-map", "1:a:0",
        "-af", f"volume=1.10dB,adelay={LEAD_MS},apad", "-t", str(DURATION),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
        "-threads", "3", "-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-ac", "1",
        "-metadata", "title=From query to brief | SearchfieldSEO",
        "-movflags", "+faststart", str(BASE.with_suffix(".mp4")),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        for frame in range(DURATION * motion.FPS):
            proc.stdin.write(paint_frame(frame / motion.FPS).tobytes())
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("FFmpeg encoding failed")


if __name__ == "__main__":
    render()

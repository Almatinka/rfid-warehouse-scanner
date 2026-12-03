"""Собирает картинки гайда, слайды и видео-гайд с озвучкой.

    python guide/make_guide.py figures   # SVG → guide/img/*.png
    python guide/make_guide.py slides    # слайды 1920×1080 → guide/build/slides
    python guide/make_guide.py video     # озвучка (macOS say, голос Milena) + ffmpeg → video/assembly_guide.mp4

Нужны: Google Chrome (рендер), macOS `say`, Python-пакеты pillow и imageio-ffmpeg.
Рендеры корпуса (guide/img/render_*.jpg) снимаются из enclosure/viewer.html.
"""
import html
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import figures as F
from slides import SLIDES

ROOT = Path(__file__).resolve().parent
IMG = ROOT / "img"
BUILD = ROOT / "build"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
VOICE = "Milena"


def chrome_png(html_path: Path, out: Path, w: int, h: int):
    with tempfile.TemporaryDirectory() as prof:
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={prof}",
                        "--force-device-scale-factor=1", f"--window-size={w},{h}", "--default-background-color=00000000",
                        f"--screenshot={out}", html_path.as_uri()], check=True, capture_output=True, timeout=120)


def figures(names=None):
    IMG.mkdir(exist_ok=True)
    tmp = BUILD / "fig"
    tmp.mkdir(parents=True, exist_ok=True)
    for name, fn in F.FIGURES.items():
        if names and name not in names:
            continue
        page = tmp / f"{name}.html"
        page.write_text(f"<!doctype html><meta charset='utf-8'><style>html,body{{margin:0}}</style>{fn()}")
        chrome_png(page, IMG / f"{name}.png", F.W, F.H)
        print("figure", name)


SLIDE_CSS = """
html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#f4f6f9;
  font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#1b2733}
.left{position:absolute;left:80px;top:80px;width:700px;bottom:110px;display:flex;flex-direction:column}
.step{font-size:28px;font-weight:700;color:#1f6feb;letter-spacing:.5px;text-transform:uppercase}
h1{font-size:62px;line-height:1.08;margin:18px 0 34px;font-weight:800}
ul{margin:0;padding:0;list-style:none}
li{font-size:31px;line-height:1.32;margin:0 0 20px;padding-left:40px;position:relative}
li:before{content:'';position:absolute;left:4px;top:15px;width:14px;height:14px;border-radius:4px;background:#1f6feb}
li.warn{color:#cf222e;font-weight:600}li.warn:before{background:#cf222e}
.right{position:absolute;right:70px;top:70px;width:1000px;height:800px;border-radius:22px;overflow:hidden;
  box-shadow:0 10px 40px #1b273322;background:#fff;display:flex;align-items:center;justify-content:center}
.right img{width:100%;height:100%;object-fit:contain}
.right.photo{background:#eef2f6}
.bar{position:absolute;left:80px;right:70px;bottom:52px;height:10px;border-radius:5px;background:#dde3ea}
.bar i{display:block;height:100%;border-radius:5px;background:#1f6feb}
.foot{position:absolute;left:80px;bottom:72px;font-size:22px;color:#5b6b7b}
.title .left{width:760px}.title h1{font-size:84px}
"""


def slide_html(i, s, n):
    items = "".join(f"<li class='{'warn' if b.startswith('!') else ''}'>{html.escape(b.lstrip('!'))}</li>" for b in s["bullets"])
    img = s["img"]
    src = (IMG / img).as_uri()
    cls = "title" if s.get("title_slide") else ""
    photo = " photo" if img.startswith("render_") else ""
    return f"""<!doctype html><meta charset='utf-8'><style>{SLIDE_CSS}</style><body class='{cls}'>
<div class='left'><div class='step'>{html.escape(s['step'])}</div><h1>{html.escape(s['title'])}</h1><ul>{items}</ul></div>
<div class='right{photo}'><img src='{src}'></div>
<div class='foot'>RFID-сканер · гайд сборки · {i + 1}/{n}</div><div class='bar'><i style='width:{(i + 1) / n * 100:.1f}%'></i></div>
</body>"""


def slides():
    out = BUILD / "slides"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for i, s in enumerate(SLIDES):
        page = out / f"{i:02d}.html"
        page.write_text(slide_html(i, s, len(SLIDES)))
        chrome_png(page, out / f"{i:02d}.png", 1920, 1080)
    print("slides", len(SLIDES))


# Для субтитров: как произносится → как пишется
SPOKEN = [
    ("е-эс-пэ тридцать два эйч-ви тест", "esp32_hw_test"), ("е-эс-пэ тридцать два сканер", "esp32_scanner"),
    ("ЕСП тридцать два", "ESP32"), ("ЕСП", "ESP32"), ("Эр-Си пятьсот двадцать два", "RC522"), ("эр-эф-ай-ди", "RFID"),
    ("вай-фаем", "Wi-Fi"), ("вай-фая", "Wi-Fi"), ("вай-фай", "Wi-Fi"), ("ю-эс-би", "USB"), ("тайп-си", "Type-C"),
    ("вэ-эс код", "VS Code"), ("платформ-ай-оу", "PlatformIO"), ("аплоуд", "Upload"), ("и-эр-кью", "IRQ"),
    ("бэ-плюс", "B+"), ("бэ-минус", "B−"), ("аут-плюс", "OUT+"), ("аут-минус", "OUT−"), ("выходам аут", "выходам OUT"),
    ("на пин вин", "на пин VIN"), ("питание на вин", "питание на VIN"), ("между вин", "между VIN"),
    ("три и три вольта", "3,3 В"), ("три-эм-эф", "3MF"), ("пет-джи", "PETG"), ("ай-пи", "IP"),
    ("эн-пэ-эм ран стэк", "npm run stack"), ("ассембли гайд", "ASSEMBLY_GUIDE.md"), ("вайринг", "wiring"),
    ("энклоужер", "enclosure"), ("дюпон", "Dupont"), ("ноль-икс девяносто один", "0x91"), ("эф-эф", "FF"),
    ("файле конфиг", "файле config.h"), ("восемнадцать шестьсот пятьдесят", "18650"),
]


def written(text):
    for a, b in SPOKEN:
        text = text.replace(a, b)
    return text


def ffmpeg():
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def duration(path):
    r = subprocess.run([ffmpeg(), "-i", str(path)], capture_output=True, text=True)
    for line in r.stderr.splitlines():
        if "Duration:" in line:
            hh, mm, ss = line.split("Duration:")[1].split(",")[0].strip().split(":")
            return int(hh) * 3600 + int(mm) * 60 + float(ss)
    raise RuntimeError(f"нет длительности: {path}")


def video():
    sl = BUILD / "slides"
    au = BUILD / "audio"
    seg = BUILD / "seg"
    for d in (au, seg):
        d.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg()
    parts = []
    total = 0.0
    for i, s in enumerate(SLIDES):
        aiff = au / f"{i:02d}.aiff"
        subprocess.run(["say", "-v", VOICE, "-r", "175", "-o", str(aiff), s["say"]], check=True)
        d = duration(aiff) + 1.2
        total += d
        mp4 = seg / f"{i:02d}.mp4"
        subprocess.run([ff, "-y", "-loglevel", "error", "-loop", "1", "-i", str(sl / f"{i:02d}.png"), "-i", str(aiff),
                        "-filter_complex", f"[1:a]adelay=500|500,apad[a];[0:v]fade=t=in:st=0:d=0.35,format=yuv420p[v]",
                        "-map", "[v]", "-map", "[a]", "-t", f"{d:.2f}", "-r", "30", "-c:v", "libx264", "-preset", "medium",
                        "-tune", "stillimage", "-crf", "20", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "1",
                        str(mp4)], check=True)
        parts.append(mp4)
        print(f"segment {i:02d} {d:5.1f} c")
    lst = BUILD / "concat.txt"
    lst.write_text("".join(f"file '{p}'\n" for p in parts))
    out = ROOT.parent / "video" / "assembly_guide.mp4"
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    "-movflags", "+faststart", str(out)], check=True)
    # субтитры: тот же текст, что звучит
    srt, t0 = [], 0.0
    for i, s in enumerate(SLIDES):
        d = duration(seg / f"{i:02d}.mp4")
        fmt = lambda x: f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{int(x % 60):02d},{int(x * 1000 % 1000):03d}"
        srt.append(f"{i + 1}\n{fmt(t0 + 0.5)} --> {fmt(t0 + d - 0.2)}\n{written(s['say'])}\n")
        t0 += d
    (out.with_suffix(".srt")).write_text("\n".join(srt))
    print(f"video {out}  {t0 / 60:.1f} мин")


def srt_only():
    seg = BUILD / "seg"
    out = ROOT.parent / "video" / "assembly_guide.srt"
    fmt = lambda x: f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{int(x % 60):02d},{int(x * 1000 % 1000):03d}"
    srt, t0 = [], 0.0
    for i, s in enumerate(SLIDES):
        d = duration(seg / f"{i:02d}.mp4")
        srt.append(f"{i + 1}\n{fmt(t0 + 0.5)} --> {fmt(t0 + d - 0.2)}\n{written(s['say'])}\n")
        t0 += d
    out.write_text("\n".join(srt))
    print("srt", out)


if __name__ == "__main__":
    what = sys.argv[1:] or ["figures", "slides", "video"]
    if "figures" in what:
        figures()
    if "slides" in what:
        slides()
    if "video" in what:
        video()
    if "srt" in what:
        srt_only()

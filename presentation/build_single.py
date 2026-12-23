"""Собирает один самодостаточный файл rfid-presentation.html (картинки внутри) и PDF-запас.

    python3 build_single.py          # только HTML
    python3 build_single.py pdf      # ещё и PDF (нужен Google Chrome и pillow)
"""
import base64, re, subprocess, sys, tempfile, threading, http.server, functools
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

def single():
    html = (HERE / "index.html").read_text()
    def inline(m):
        f = HERE / m.group(1)
        mime = {"webp": "image/webp", "png": "image/png", "jpg": "image/jpeg"}[f.suffix[1:]]
        return "data:%s;base64,%s" % (mime, base64.b64encode(f.read_bytes()).decode())
    html = re.sub(r"(assets/[\w.-]+\.(?:webp|png|jpg))", inline, html)
    out = HERE / "rfid-presentation.html"
    out.write_text(html)
    print("single file", out, round(out.stat().st_size / 1e6, 2), "MB")

def pdf():
    from PIL import Image
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(HERE))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8799), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    shots = []
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(1, 13):
            png = Path(tmp) / f"{i:02d}.png"
            subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={tmp}/prof",
                            "--force-device-scale-factor=1", "--window-size=1920,1080", "--virtual-time-budget=6000",
                            f"--screenshot={png}", f"http://127.0.0.1:8799/index.html?still#{i}"],
                           check=True, capture_output=True, timeout=120)
            shots.append(Image.open(png).convert("RGB"))
        shots[0].save(HERE / "rfid-presentation.pdf", save_all=True, append_images=shots[1:], resolution=96)
    srv.shutdown()
    print("pdf", HERE / "rfid-presentation.pdf")

if __name__ == "__main__":
    single()
    if "pdf" in sys.argv[1:]:
        pdf()

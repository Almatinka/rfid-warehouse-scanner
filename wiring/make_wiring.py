"""
Схема подключения сканера: ESP32 DevKit (30 пинов) + RC522 + курок + зуммер + 3 светодиода + питание 18650.
Пины совпадают с software/firmware/esp32_scanner/src/config.h.

    python3 make_wiring.py      # -> wiring.svg (PNG делается из него браузером)
"""
from pathlib import Path

W, H = 1800, 1260
BG, INK, MUTED = "#ffffff", "#14202e", "#5b6878"
RED, BLACK = "#d1242f", "#24292f"

# Пины 30-пиновой ESP32 DevKit, вид сверху, антенна вверху, USB внизу
LEFT = ["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"]
RIGHT = ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"]

EX0, EX1 = 740, 1060            # края платы ESP32
PIN_Y0, PIN_STEP = 330, 38
def pin_y(i): return PIN_Y0 + i * PIN_STEP
def lpin(name): return EX0, pin_y(LEFT.index(name))
def rpin(name): return EX1, pin_y(RIGHT.index(name))

out = []
def add(s): out.append(s)
def text(x, y, s, size=18, color=INK, anchor="start", weight=400):
    add(f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>')
def wire(points, color, width=4):
    d = " ".join(f"{x},{y}" for x, y in points)
    add(f'<polyline points="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>')
def dot(x, y, color): add(f'<circle cx="{x}" cy="{y}" r="6" fill="{color}"/>')
def rect(x, y, w, h, fill, stroke=INK, rx=10, sw=2):
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
    f'font-family="-apple-system, Segoe UI, Roboto, Arial, sans-serif">')
add(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
text(40, 56, "Схема подключения ручного RFID-сканера", 32, weight=700)
text(40, 90, "ESP32 DevKit 30 pin + RC522 + курок + зуммер + 3 светодиода + питание от 18650. "
     "Пины как в firmware/esp32_scanner/src/config.h", 18, MUTED)

# ---------- ESP32 ----------
rect(EX0, PIN_Y0 - 170, EX1 - EX0, PIN_STEP * 14 + 230, "#1b2a3a", "#0d1620", rx=14)
rect(EX0 + 70, PIN_Y0 - 150, EX1 - EX0 - 140, 110, "#c7cdd4", "#8b949e", rx=6)
text((EX0 + EX1) / 2, PIN_Y0 - 100, "ESP32-WROOM-32", 20, INK, "middle", 700)
text((EX0 + EX1) / 2, PIN_Y0 - 74, "антенна вверху", 15, MUTED, "middle")
text((EX0 + EX1) / 2, pin_y(14) + 45, "USB (Type-C / micro)", 15, "#c9d1d9", "middle")
used_left = {"D32", "D33", "D25", "D26", "D27", "GND", "VIN"}
used_right = {"D23", "D19", "D18", "D5", "D4", "GND", "3V3"}
for i, n in enumerate(LEFT):
    y = pin_y(i)
    on = n in used_left
    add(f'<circle cx="{EX0}" cy="{y}" r="7" fill="{"#f2cc60" if on else "#6e7781"}" stroke="#0d1620" stroke-width="2"/>')
    text(EX0 + 16, y + 6, n, 16, "#ffffff" if on else "#8b949e", weight=700 if on else 400)
for i, n in enumerate(RIGHT):
    y = pin_y(i)
    on = n in used_right
    add(f'<circle cx="{EX1}" cy="{y}" r="7" fill="{"#f2cc60" if on else "#6e7781"}" stroke="#0d1620" stroke-width="2"/>')
    text(EX1 - 16, y + 6, n, 16, "#ffffff" if on else "#8b949e", "end", 700 if on else 400)

# ---------- RC522 (справа) ----------
RX0, RY0, RW, RH = 1430, 300, 300, 470
rect(RX0, RY0, RW, RH, "#1f6feb", "#0b3d91", rx=12)
add(f'<rect x="{RX0 + 60}" y="{RY0 + 40}" width="{RW - 100}" height="{RH - 170}" rx="18" fill="none" stroke="#9cc3ff" stroke-width="5"/>')
text(RX0 + RW / 2 + 20, RY0 + 180, "RC522", 30, "#ffffff", "middle", 700)
text(RX0 + RW / 2 + 20, RY0 + 212, "13,56 МГц", 18, "#dbe9ff", "middle")
text(RX0 + RW / 2 + 20, RY0 + RH - 60, "антенна смотрит вперёд,", 15, "#dbe9ff", "middle")
text(RX0 + RW / 2 + 20, RY0 + RH - 38, "к передней стенке корпуса", 15, "#dbe9ff", "middle")
RC_PINS = ["SDA", "SCK", "MOSI", "MISO", "IRQ", "GND", "RST", "3.3V"]
def rc_y(i): return RY0 + 50 + i * 52
for i, n in enumerate(RC_PINS):
    y = rc_y(i)
    add(f'<circle cx="{RX0}" cy="{y}" r="7" fill="#f2cc60" stroke="#0b3d91" stroke-width="2"/>')
    text(RX0 + 16, y + 6, n, 16, "#ffffff", weight=700)

spi = [  # (пин ESP32, пин RC522, цвет, подпись)
    ("D5", "SDA", "#e36209", "GPIO5"),
    ("D18", "SCK", "#bf8700", "GPIO18"),
    ("D23", "MOSI", "#0969da", "GPIO23"),
    ("D19", "MISO", "#8250df", "GPIO19"),
    ("D4", "RST", "#57606a", "GPIO4"),
    ("3V3", "3.3V", RED, "3.3 В"),
    ("GND", "GND", BLACK, "GND"),
]
for k, (ep, rp, color, _) in enumerate(spi):
    x0, y0 = rpin(ep)
    y1 = rc_y(RC_PINS.index(rp))
    cx = 1120 + k * 40
    wire([(x0, y0), (cx, y0), (cx, y1), (RX0, y1)], color)
    dot(x0, y0, color); dot(RX0, y1, color)
text(RX0 - 12, rc_y(4) + 6, "не подключать", 14, MUTED, "end")

# ---------- Левая сторона: светодиоды, зуммер, курок ----------
GND_BUS_X = 90
COMP_Y0, COMP_STEP = 260, 120
def resistor(x, y):
    rect(x - 26, y - 11, 52, 22, "#f6f8fa", INK, rx=4)
    text(x, y + 6, "220 Ω", 13, INK, "middle")
def led(x, y, fill, label):
    add(f'<circle cx="{x}" cy="{y}" r="17" fill="{fill}" stroke="{INK}" stroke-width="2"/>')
    text(x, y - 26, label, 15, INK, "middle")
    text(x + 22, y + 22, "+", 15, INK); text(x - 34, y + 22, "−", 15, INK)

items = [  # (пин ESP32, тип, цвет, подпись)
    ("D32", "led", "#ff5f56", "LED красный · GPIO32"),
    ("D33", "led", "#2da44e", "LED зелёный · GPIO33"),
    ("D25", "led", "#f2cc60", "LED жёлтый · GPIO25"),
    ("D26", "buzzer", None, "Зуммер пассивный · GPIO26"),
    ("D27", "button", None, "Курок: кнопка 12×12 из набора · GPIO27"),
]
for k, (ep, kind, fill, label) in enumerate(items):
    x0, y0 = lpin(ep)
    cy = COMP_Y0 + k * COMP_STEP          # где стоит компонент
    ch = 690 - k * 26                     # свой вертикальный канал для каждого провода
    wire([(x0, y0), (ch, y0), (ch, cy), (560, cy)], "#57606a")
    dot(x0, y0, "#57606a")
    if kind == "led":
        resistor(534, cy)
        wire([(508, cy), (420, cy)], "#57606a")
        led(400, cy, fill, label)
        wire([(383, cy), (GND_BUS_X, cy)], BLACK, 3)
    elif kind == "buzzer":
        wire([(560, cy), (426, cy)], "#57606a")
        add(f'<circle cx="400" cy="{cy}" r="26" fill="#30363d" stroke="{INK}" stroke-width="2"/>')
        add(f'<circle cx="400" cy="{cy}" r="6" fill="#8b949e"/>')
        text(400, cy - 36, label, 15, INK, "middle")
        text(430, cy - 8, "+", 15, INK)
        wire([(374, cy), (GND_BUS_X, cy)], BLACK, 3)
    else:
        wire([(560, cy), (422, cy)], "#57606a")
        rect(378, cy - 22, 44, 44, "#30363d", INK, rx=4)
        add(f'<circle cx="400" cy="{cy}" r="9" fill="#8b949e" stroke="#0d1117" stroke-width="2"/>')
        text(400, cy - 34, label, 15, INK, "middle")
        wire([(378, cy), (GND_BUS_X, cy)], BLACK, 3)

# Общая земля слева
g_y = lpin("GND")[1]
wire([(GND_BUS_X, COMP_Y0 - 40), (GND_BUS_X, 1215)], BLACK, 5)
wire([(EX0, g_y), (GND_BUS_X, g_y)], BLACK, 4)
dot(EX0, g_y, BLACK)
text(GND_BUS_X - 10, COMP_Y0 - 54, "общий GND", 15, INK, "start", 700)

# ---------- Питание (снизу) ----------
PY = 960
# 18650
rect(150, PY, 230, 110, "#fff3cd", INK)
add(f'<rect x="175" y="{PY + 35}" width="170" height="44" rx="10" fill="#2da44e" stroke="{INK}" stroke-width="2"/>')
add(f'<rect x="345" y="{PY + 47}" width="10" height="20" fill="{INK}"/>')
text(265, PY + 26, "18650 в отсеке", 17, INK, "middle", 700)
text(260, PY + 64, "3,7 В · 2000 мА·ч", 15, "#ffffff", "middle", 700)
text(265, PY + 102, "в рукоятке", 14, MUTED, "middle")
# TP4056
TX = 520
rect(TX, PY, 250, 130, "#1b2a3a", "#0d1620")
text(TX + 125, PY + 30, "TP4056 Type-C", 18, "#ffffff", "middle", 700)
text(TX + 125, PY + 54, "зарядка + защита", 14, "#c9d1d9", "middle")
for lbl, yy in (("B+", PY + 82), ("B−", PY + 112)):
    text(TX + 14, yy + 5, lbl, 15, "#f2cc60", weight=700)
for lbl, yy in (("OUT+", PY + 82), ("OUT−", PY + 112)):
    text(TX + 236, yy + 5, lbl, 15, "#f2cc60", "end", 700)
rect(TX + 95, PY + 112, 60, 22, "#8b949e", "#0d1620", rx=6)
text(TX + 125, PY + 158, "Type-C для зарядки — наружу", 14, MUTED, "middle")
wire([(355, PY + 57), (440, PY + 57), (440, PY + 82), (TX, PY + 82)], RED)
wire([(175, PY + 57), (165, PY + 57), (165, PY + 140), (460, PY + 140), (460, PY + 112), (TX, PY + 112)], BLACK)
# MT3608
SX = 900
rect(SX, PY, 250, 130, "#0d1117", "#0d1620")
text(SX + 125, PY + 30, "MT3608 (повышающий)", 17, "#ffffff", "middle", 700)
text(SX + 125, PY + 54, "выставить 5,0 В!", 16, "#ffb3b3", "middle", 700)
for lbl, yy in (("IN+", PY + 82), ("IN−", PY + 112)):
    text(SX + 14, yy + 5, lbl, 15, "#f2cc60", weight=700)
for lbl, yy in (("OUT+", PY + 82), ("OUT−", PY + 112)):
    text(SX + 236, yy + 5, lbl, 15, "#f2cc60", "end", 700)
# Выключатель питания SS12D00 в разрыве плюса между TP4056 и MT3608
SWX = (TX + 250 + SX) / 2
wire([(TX + 250, PY + 82), (SWX - 26, PY + 82)], RED)
wire([(SWX + 26, PY + 82), (SX, PY + 82)], RED)
rect(SWX - 26, PY + 64, 52, 36, "#30363d", INK, rx=6)
rect(SWX - 18, PY + 74, 18, 16, "#e36209", "#0d1117", rx=3)
text(SWX, PY + 132, "выключатель", 13, INK, "middle", 700)
text(SWX, PY + 149, "SS12D00", 13, MUTED, "middle")
wire([(TX + 250, PY + 112), (SX, PY + 112)], BLACK)
text((TX + 250 + SX) / 2, PY + 56, "3,0–4,2 В", 13, MUTED, "middle")
# 5 В -> VIN
vin_x, vin_y = lpin("VIN")
wire([(SX + 250, PY + 82), (1200, PY + 82), (1200, 942), (690, 942), (690, vin_y), (vin_x, vin_y)], RED, 5)
dot(vin_x, vin_y, RED)
text(1210, 937, "+5 В → VIN", 16, RED, weight=700)
wire([(SX + 250, PY + 112), (1230, PY + 112), (1230, 1215), (GND_BUS_X, 1215), (GND_BUS_X, 1010)], BLACK, 5)

# ---------- Примечания ----------
NX = 1300
notes = [
    ("RC522 — только 3,3 В (пин 3V3).", "От 5 В модуль сгорит."),
    ("MT3608: сначала выставить 5,0 В", "мультиметром, потом подключать ESP32."),
    ("Все GND соединены вместе:", "ESP32, RC522, TP4056, MT3608, периферия."),
    ("Подписи пинов сверяйте с вашей платой:", "у клонов порядок бывает другим."),
    ("Выключатель — в разрыве OUT+ → IN+:", "аккумулятор заряжается и при выключенном."),
]
rect(NX - 20, 960, 500, 270, "#f6f8fa", "#d0d7de", rx=12)
text(NX, 992, "Важно", 20, INK, weight=700)
for i, (a, b) in enumerate(notes):
    y = 1024 + i * 42
    text(NX, y, f"{i + 1}. {a}", 15, INK, weight=600)
    text(NX + 20, y + 19, b, 14, MUTED)

add("</svg>")
Path(__file__).with_name("wiring.svg").write_text("\n".join(out), encoding="utf-8")
print("wiring.svg готов")

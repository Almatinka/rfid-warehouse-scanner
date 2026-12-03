"""Иллюстрации к гайду сборки (SVG). Каждая функция возвращает SVG-строку 1000×800.

Запуск — через make_guide.py: он превращает SVG в PNG и собирает слайды и видео.
"""
import math

W, H = 1000, 800
FONT = "-apple-system, 'Helvetica Neue', Arial, sans-serif"
INK, MUTED, LINE, BG, CARD = "#1b2733", "#5b6b7b", "#c9d3dd", "#f4f6f9", "#ffffff"
ACCENT, OK, BAD, WARN = "#1f6feb", "#1a7f37", "#cf222e", "#bf8700"
PCB, PCB_D, COPPER = "#2f8f4e", "#24703d", "#d4a35a"

# Цвета проводов — одинаковые во всех картинках и в тексте
WIRE = {
    "3V3": "#e5534b", "5V": "#e5534b", "GND": "#22272e", "SDA": "#e3b341", "SCK": "#2da44e",
    "MOSI": "#1f6feb", "MISO": "#8250df", "RST": "#8c959f", "LED_R": "#e5534b", "LED_G": "#2da44e",
    "LED_Y": "#e3b341", "BUZ": "#e8790c", "TRIG": "#54aeff", "BAT+": "#e5534b", "BAT-": "#22272e",
}


def svg(body, w=W, h=H, bg=BG):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'font-family="{FONT}"><rect width="{w}" height="{h}" fill="{bg}"/>{body}</svg>')


def t(x, y, s, size=22, fill=INK, w=400, anchor="start", italic=False):
    lines = str(s).split("\n")
    out = []
    for i, ln in enumerate(lines):
        ln = ln.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        out.append(f'<text x="{x}" y="{y + i * size * 1.25:.1f}" font-size="{size}" fill="{fill}" '
                   f'font-weight="{w}" text-anchor="{anchor}"{" font-style=\"italic\"" if italic else ""}>{ln}</text>')
    return "".join(out)


def r(x, y, w, h, fill=CARD, stroke=LINE, sw=2, rx=10, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'


def c(x, y, rr, fill=CARD, stroke=LINE, sw=2, extra=""):
    return f'<circle cx="{x}" cy="{y}" r="{rr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'


def ln(x1, y1, x2, y2, stroke=INK, sw=3, extra=""):
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" {extra}/>'


def path(d, stroke=INK, sw=3, fill="none", extra=""):
    return f'<path d="{d}" stroke="{stroke}" stroke-width="{sw}" fill="{fill}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'


def poly(pts, fill, stroke="none", sw=0):
    p = " ".join(f"{x},{y}" for x, y in pts)
    return f'<polygon points="{p}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'


def badge(x, y, n, fill=ACCENT, size=36):
    return c(x, y, size / 2, fill=fill, stroke="none") + t(x, y + size * 0.2, n, size * 0.55, "#fff", 700, "middle")


def arrow(x1, y1, x2, y2, stroke=MUTED, sw=3):
    a = math.atan2(y2 - y1, x2 - x1)
    hx, hy = x2 - 14 * math.cos(a), y2 - 14 * math.sin(a)
    p1 = (hx + 7 * math.sin(a), hy - 7 * math.cos(a))
    p2 = (hx - 7 * math.sin(a), hy + 7 * math.cos(a))
    return ln(x1, y1, hx, hy, stroke, sw) + poly([(x2, y2), p1, p2], stroke)


def wire(pts, color, sw=7, outline=True):
    d = "M" + " L".join(f"{x},{y}" for x, y in pts)
    o = path(d, "#00000033", sw + 3) if outline else ""
    return o + path(d, color, sw)


# ---------------- инструменты ----------------
def icon_iron(x, y):
    return (path(f"M{x-55},{y+25} L{x+20},{y-20}", "#555", 14) + path(f"M{x+20},{y-20} L{x+55},{y-43}", "#b0b7bf", 6)
            + path(f"M{x+55},{y-43} L{x+70},{y-52}", "#7d858d", 3) + path(f"M{x-55},{y+25} L{x-75},{y+38}", "#222", 6))


def icon_spool(x, y):
    return (c(x, y, 42, "#d0d7de", "#8c959f", 3) + c(x, y, 14, BG, "#8c959f", 3)
            + "".join(c(x, y, rr, "none", "#9aa4ae", 1.5) for rr in (22, 28, 34))
            + path(f"M{x+40},{y+10} q30,10 45,40", "#9aa4ae", 4))


def icon_flux(x, y):
    return (r(x - 30, y - 25, 60, 60, "#f2cc60", "#bf8700", 3, 6) + r(x - 34, y - 40, 68, 18, "#8c959f", "#57606a", 3, 4)
            + t(x, y + 12, "FLUX", 15, "#6b4f00", 700, "middle"))


def icon_meter(x, y):
    return (r(x - 38, y - 52, 76, 104, "#f2cc60", "#bf8700", 3, 10) + r(x - 28, y - 42, 56, 26, "#cfe8cf", "#57606a", 2, 3)
            + t(x, y - 22, "5.00", 18, INK, 700, "middle") + c(x, y + 14, 16, "#57606a", "#222", 2)
            + ln(x, y + 14, x + 10, y + 4, "#fff", 3) + c(x - 20, y + 42, 5, BAD, "none") + c(x + 20, y + 42, 5, "#222", "none"))


def icon_cutters(x, y):
    return (path(f"M{x-10},{y-10} L{x-45},{y+45}", "#e5534b", 12) + path(f"M{x+10},{y-10} L{x+45},{y+45}", "#e5534b", 12)
            + path(f"M{x-10},{y-10} L{x+6},{y-48} L{x+14},{y-6}", "#57606a", 6, "#8c959f") + c(x, y - 6, 6, "#57606a", "none"))


def icon_stripper(x, y):
    return (icon_cutters(x, y).replace("#e5534b", "#2f81f7")
            + c(x + 2, y - 30, 4, BG, "#57606a", 2))


def icon_tweezers(x, y):
    return path(f"M{x-6},{y+50} L{x-14},{y-50} M{x+6},{y+50} L{x+14},{y-50} M{x-6},{y+50} L{x+6},{y+50}", "#8c959f", 6)


def icon_shrink(x, y):
    out = ""
    for i, col in enumerate(("#22272e", "#e5534b", "#1f6feb", "#2da44e")):
        out += r(x - 50 + i * 26, y - 40 + i * 6, 18, 80, col, "none", 0, 5)
    return out


def icon_hands(x, y):
    return (r(x - 50, y + 35, 100, 16, "#57606a", "none", 0, 4) + ln(x, y + 35, x, y - 10, "#8c959f", 6)
            + path(f"M{x},{y-10} L{x-40},{y-35} M{x},{y-10} L{x+40},{y-35}", "#8c959f", 5)
            + c(x - 44, y - 38, 8, "#e5534b", "none") + c(x + 44, y - 38, 8, "#e5534b", "none") + c(x, y + 0, 22, "none", "#57606a", 3))


def icon_glue(x, y):
    return (path(f"M{x-45},{y-20} L{x+30},{y-20} L{x+30},{y+5} L{x-45},{y+5} Z", "#57606a", 3, "#2f81f7")
            + path(f"M{x-20},{y+5} L{x-30},{y+50} L{x-5},{y+50} L{x},{y+5}", "#57606a", 3, "#2f81f7")
            + ln(x + 30, y - 8, x + 52, y - 8, "#8c959f", 6) + ln(x - 45, y - 8, x - 70, y - 8, "#f6f8fa", 10))


def icon_tape(x, y):
    return c(x, y, 40, "#f6f8fa", "#8c959f", 3) + c(x, y, 22, BG, "#8c959f", 3) + r(x + 20, y + 22, 50, 14, "#f6f8fa", "#8c959f", 2, 2)


def icon_wires(x, y):
    out = ""
    for i, col in enumerate(("#e5534b", "#22272e", "#e3b341", "#1f6feb")):
        out += path(f"M{x-55},{y-30+i*18} C{x-10},{y-50+i*18} {x+10},{y-10+i*18} {x+55},{y-30+i*18}", col, 7)
    return out


def icon_glasses(x, y):
    return (path(f"M{x-55},{y} q0,30 25,30 q22,0 25,-24 q5,-6 10,0 q3,24 25,24 q25,0 25,-30 Z", "#57606a", 4, "#bde0fe88"))


TOOLS = [
    (icon_iron, "Паяльник", "с регулировкой 300–350 °C,\nжало «конус» 1–2 мм"),
    (icon_spool, "Припой 0,8 мм", "с флюсом внутри,\nSn63Pb37 или ПОС-61"),
    (icon_flux, "Флюс", "гель или жидкий,\nбез кислоты"),
    (icon_meter, "Мультиметр", "напряжение и\nпрозвонка (пищалка)"),
    (icon_cutters, "Бокорезы", "откусывать ножки\nи провода"),
    (icon_stripper, "Стриппер", "снимать изоляцию\n(можно ножом аккуратно)"),
    (icon_wires, "Провода 26 AWG", "мягкие, 4+ цвета;\nDupont «мама–мама»"),
    (icon_shrink, "Термоусадка 2–3 мм", "изолировать места\nпайки, + зажигалка"),
    (icon_hands, "«Третья рука»", "держит плату\nи провода"),
    (icon_glue, "Термоклей", "закрепить модули\nи провода"),
    (icon_tape, "Двусторонний скотч", "вспененный, держит\nTP4056 и MT3608"),
    (icon_glasses, "Очки", "откушенные ножки\nлетят в глаза"),
]


def fig_tools():
    body = ""
    cols, cw, ch = 4, 240, 255
    for i, (ic, name, sub) in enumerate(TOOLS):
        x0, y0 = 20 + (i % cols) * cw, 30 + (i // cols) * ch
        body += r(x0, y0, cw - 20, ch - 20)
        body += ic(x0 + (cw - 20) / 2, y0 + 82)
        body += t(x0 + (cw - 20) / 2, y0 + 168, name, 19, INK, 700, "middle")
        body += t(x0 + (cw - 20) / 2, y0 + 194, sub, 15, MUTED, 400, "middle")
    return svg(body)


# ---------------- безопасность ----------------
def fig_safety():
    items = [
        ("🔥", "Паяльник 350 °C", "Держите только за ручку. Кладите в подставку,\nдаже на секунду. Не оставляйте включённым."),
        ("💨", "Дым флюса", "Проветривайте комнату, не дышите над паяльником.\nПосле пайки вымойте руки (в припое бывает свинец)."),
        ("🔋", "Аккумулятор 18650", "Никогда не замыкайте + и −. Не паяйте к самому\nаккумулятору. Вставляйте его последним."),
        ("👓", "Очки и бокорезы", "Откусывайте ножки, придерживая их пальцем:\nиначе они разлетаются."),
        ("⚡", "Сначала проверка", "Перед первым включением прозвоните\nмультиметром: нет ли замыкания 3V3–GND и 5V–GND."),
    ]
    body = ""
    for i, (em, title, sub) in enumerate(items):
        y = 30 + i * 150
        body += r(30, y, 940, 132)
        body += t(95, y + 84, em, 54, INK, 400, "middle")
        body += t(160, y + 52, title, 26, INK, 700) + t(160, y + 86, sub, 19, MUTED)
    return svg(body)


# ---------------- дорожная карта ----------------
STAGES = [
    ("0", "Тренировка пайки", "20 мин на обрезке"),
    ("1", "Прошивка ESP32", "без пайки, по USB"),
    ("2", "RC522 + проверка", "7 проводов"),
    ("3", "Питание, 5,0 В", "без ESP32!"),
    ("4", "Монтаж на плату", "ESP32 и провода снизу"),
    ("5", "Крышка и рукоятка", "LED, зуммер, курок"),
    ("6", "Проверка и тест", "прозвонка → включение"),
    ("7", "Печать и сборка", "корпус без винтов"),
    ("8", "Сервер и демо", "веб на телефоне"),
]


def fig_roadmap(active=None):
    body = ""
    for i, (n, name, sub) in enumerate(STAGES):
        col, row = i % 3, i // 3
        x0, y0 = 30 + col * 320, 40 + row * 250
        on = active is None or str(active) == n
        body += r(x0, y0, 300, 210, CARD if on else "#e9edf2", ACCENT if str(active) == n else LINE, 3 if str(active) == n else 2)
        body += badge(x0 + 50, y0 + 55, n, ACCENT if on else "#9aa4ae", 56)
        body += t(x0 + 30, y0 + 130, name, 26, INK if on else MUTED, 700) + t(x0 + 30, y0 + 165, sub, 19, MUTED)
        if i < len(STAGES) - 1 and col < 2:
            body += arrow(x0 + 302, y0 + 105, x0 + 318, y0 + 105, LINE, 3)
    body += t(500, 785, "После каждого этапа — проверка. Не переходите дальше, пока не работает текущий.", 20, MUTED, 400, "middle")
    return svg(body)


# ---------------- пайка ----------------
def joint_scene(x, y, stage):
    """Плата в разрезе, ножка, паяльник и припой. stage 1..4."""
    o = r(x - 120, y + 40, 240, 22, PCB, PCB_D, 2, 3)
    o += r(x - 22, y + 36, 44, 30, COPPER, "#9a6b2a", 2, 2)            # площадка
    o += r(x - 4, y - 70, 8, 160, "#c0c6cc", "#7d858d", 1.5, 2)        # ножка
    if stage >= 2:
        o += path(f"M{x-24},{y+38} Q{x-6},{y-4} {x},{y-12} Q{x+6},{y-4} {x+24},{y+38} Z", "#9aa4ae", 1.5, "#d0d7de")
    if stage <= 3:   # паяльник касается ножки и площадки одновременно
        o += path(f"M{x-160},{y-90} L{x-14},{y+30}", "#57606a", 16) + path(f"M{x-24},{y+22} L{x-8},{y+36}", "#b0b7bf", 8)
        o += t(x - 160, y - 102, "паяльник", 18, MUTED)
    if stage in (2,):
        o += path(f"M{x+150},{y-80} L{x+16},{y+28}", "#c6ccd2", 6) + t(x + 105, y - 92, "припой", 18, MUTED)
    if stage == 3:
        o += path(f"M{x+150},{y-80} L{x+70},{y-14}", "#c6ccd2", 6) + arrow(x + 82, y - 26, x + 130, y - 66, OK)
    if stage == 4:
        o += arrow(x - 40, y - 10, x - 120, y - 80, OK) + t(x - 150, y - 92, "убрать паяльник", 18, OK, 700)
    return o


def fig_solder_steps():
    steps = [
        ("1", "Прогреть", "жало касается и площадки,\nи ножки — 1–2 секунды"),
        ("2", "Подать припой", "к площадке с другой стороны,\nне на жало: он сам растечётся"),
        ("3", "Убрать припой", "как только площадка\nзалита (≈ 1 секунда)"),
        ("4", "Убрать паяльник", "через секунду после припоя.\nНе шевелить 2–3 секунды"),
    ]
    body = ""
    for i, (n, title, sub) in enumerate(steps):
        x0, y0 = 20 + (i % 2) * 490, 20 + (i // 2) * 390
        body += r(x0, y0, 470, 370)
        body += badge(x0 + 40, y0 + 40, n, ACCENT, 46) + t(x0 + 75, y0 + 50, title, 28, INK, 700)
        body += joint_scene(x0 + 235, y0 + 175, i + 1)
        body += t(x0 + 235, y0 + 300, sub, 19, MUTED, 400, "middle")
    return svg(body)


def fig_solder_good_bad():
    def jt(x, y, kind):
        o = r(x - 80, y + 40, 160, 20, PCB, PCB_D, 2, 3) + r(x - 20, y + 36, 40, 28, COPPER, "#9a6b2a", 2, 2)
        o += r(x - 4, y - 60, 8, 140, "#c0c6cc", "#7d858d", 1.5, 2)
        if kind == "good":
            o += path(f"M{x-21},{y+38} Q{x-6},{y-2} {x},{y-14} Q{x+6},{y-2} {x+21},{y+38} Z", "#7d858d", 1.5, "#dfe4e8")
        elif kind == "ball":
            o += c(x, y + 10, 28, "#c6ccd2", "#7d858d", 1.5)
        elif kind == "cold":
            o += path(f"M{x-14},{y+38} Q{x-12},{y+16} {x-4},{y+8} L{x+4},{y+8} Q{x+12},{y+20} {x+16},{y+38} Z", "#8c959f", 1.5, "#a8b0b8")
            o += path(f"M{x-10},{y+22} l6,4 l5,-5 l6,5", "#57606a", 1.5)
        elif kind == "bridge":
            o += r(x + 60, y + 36, 40, 28, COPPER, "#9a6b2a", 2, 2) + r(x + 76, y - 60, 8, 140, "#c0c6cc", "#7d858d", 1.5, 2)
            o += path(f"M{x-21},{y+38} Q{x},{y-6} {x+40},{y+10} Q{x+80},{y-6} {x+101},{y+38} Z", "#7d858d", 1.5, "#d0d7de")
        elif kind == "little":
            o += path(f"M{x-8},{y+38} Q{x-4},{y+30} {x},{y+28} Q{x+4},{y+30} {x+8},{y+38} Z", "#7d858d", 1.5, "#dfe4e8")
        return o
    cases = [("good", "Хорошо", "блестящий «конус» (вулкан),\nплощадка залита целиком", OK),
             ("ball", "Шарик", "припой не растёкся: мало прогрели\nплощадку. Добавить флюс, прогреть", BAD),
             ("cold", "Холодная пайка", "серая, зернистая: сдвинули при\nостывании. Перепаять с флюсом", BAD),
             ("bridge", "Перемычка (сопля)", "замкнуло соседние ножки. Провести\nчистым жалом между ними", BAD),
             ("little", "Мало припоя", "площадка видна, контакт ненадёжный.\nДобавить припоя", WARN)]
    body = ""
    for i, (k, title, sub, col) in enumerate(cases):
        x0 = 20 + (i % 3) * 325
        y0 = 20 + (i // 3) * 390
        body += r(x0, y0, 305, 370, CARD, col, 3)
        body += t(x0 + 152, y0 + 45, title, 26, col, 700, "middle")
        body += jt(x0 + (130 if k == "bridge" else 152), y0 + 170, k)
        body += t(x0 + 152, y0 + 300, sub, 15, MUTED, 400, "middle")
    x0, y0 = 20 + 2 * 325, 410
    body += r(x0, y0, 305, 370, "#eef6ff", ACCENT, 2)
    body += t(x0 + 25, y0 + 50, "Правила", 26, ACCENT, 700)
    body += t(x0 + 25, y0 + 95, "• жало всегда чистое и\n  блестящее (губка)\n• перед пайкой — капля\n  флюса\n• 2–4 секунды на точку,\n  не дольше\n• не дуть на пайку", 19, INK)
    return svg(body)


def fig_wire_prep():
    body = ""
    steps = [
        ("1", "Снять изоляцию", "3–4 мм стриппером"),
        ("2", "Скрутить жилки", "пальцами, по часовой"),
        ("3", "Залудить", "флюс + капля припоя:\nжилки станут цельными"),
        ("4", "Термоусадка", "надеть ДО пайки, потом\nсдвинуть и прогреть"),
    ]
    for i, (n, title, sub) in enumerate(steps):
        x0, y0 = 20 + (i % 2) * 490, 20 + (i // 2) * 390
        body += r(x0, y0, 470, 370)
        body += badge(x0 + 40, y0 + 40, n, ACCENT, 46) + t(x0 + 75, y0 + 50, title, 28, INK, 700)
        cy = y0 + 180
        body += path(f"M{x0+40},{cy} L{x0+250},{cy}", "#1f6feb", 22)
        if i == 0:
            body += path(f"M{x0+250},{cy} L{x0+330},{cy}", "#d4a35a", 10)
            body += "".join(path(f"M{x0+250},{cy-4+k*4} L{x0+330},{cy-6+k*6}", "#b8863b", 2) for k in range(3))
            body += path(f"M{x0+365},{cy} L{x0+420},{cy}", "#1f6feb", 22, extra='opacity="0.55"')
            body += arrow(x0 + 365, cy - 40, x0 + 425, cy - 40, OK) + t(x0 + 290, cy + 60, "3–4 мм", 20, MUTED, 400, "middle")
        elif i == 1:
            for k in range(6):
                body += path(f"M{x0+250+k*13},{cy-6} l7,12", "#b8863b", 3)
            body += path(f"M{x0+250},{cy} L{x0+330},{cy}", "#d4a35a", 6, extra='opacity="0.6"')
        elif i == 2:
            body += path(f"M{x0+250},{cy} L{x0+330},{cy}", "#c6ccd2", 10) + path(f"M{x0+380},{cy-90} L{x0+320},{cy-10}", "#57606a", 12)
        else:
            body += path(f"M{x0+250},{cy} L{x0+330},{cy}", "#c6ccd2", 10)
            body += r(x0 + 160, cy - 18, 70, 36, "#22272e", "none", 0, 6) + arrow(x0 + 240, cy - 40, x0 + 300, cy - 40, OK)
            body += t(x0 + 235, cy + 55, "термоусадка", 18, MUTED, 400, "middle")
        body += t(x0 + 235, y0 + 300, sub, 20, MUTED, 400, "middle")
    return svg(body)


# ---------------- ESP32 ----------------
# 30-pin DevKit, вид сверху, USB внизу. Левый ряд сверху вниз, правый ряд сверху вниз.
ESP_LEFT = ["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"]
ESP_RIGHT = ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"]
USE = {  # пин → (что подключить, цвет)
    "D23": ("RC522 MOSI", WIRE["MOSI"]), "D19": ("RC522 MISO", WIRE["MISO"]), "D18": ("RC522 SCK", WIRE["SCK"]),
    "D5": ("RC522 SDA", WIRE["SDA"]), "D4": ("RC522 RST", WIRE["RST"]), "3V3": ("RC522 3.3V", WIRE["3V3"]),
    "GND_R": ("RC522 GND", WIRE["GND"]),
    "D32": ("красный LED", WIRE["LED_R"]), "D33": ("зелёный LED", WIRE["LED_G"]), "D25": ("жёлтый LED", WIRE["LED_Y"]),
    "D26": ("зуммер +", WIRE["BUZ"]), "D27": ("курок", WIRE["TRIG"]), "GND_L": ("шина GND", WIRE["GND"]),
    "VIN": ("MT3608 OUT+ (5 В)", WIRE["5V"]),
}


def use_of(side, name):
    key = name if name != "GND" else ("GND_L" if side == "L" else "GND_R")
    return USE.get(key)


def fig_esp_pinout():
    body = ""
    x0, y0, bw, bh = 330, 40, 340, 700
    body += r(x0, y0, bw, bh, "#1d2228", "#000", 2, 14)
    body += r(x0 + 80, y0 + 20, 180, 120, "#9aa4ae", "#57606a", 2, 6) + t(x0 + 170, y0 + 90, "ESP32-WROOM", 18, INK, 700, "middle")
    body += r(x0 + 135, y0 + bh - 40, 70, 50, "#c0c6cc", "#57606a", 2, 6) + t(x0 + 170, y0 + bh + 40, "USB (к задней стенке)", 18, MUTED, 400, "middle")
    body += t(x0 + 170, y0 + 420, "вид сверху", 20, "#8c959f", 400, "middle")
    pitch = 36
    for i in range(15):
        y = y0 + 150 + i * pitch
        for side, name, px, tx, anc in (("L", ESP_LEFT[i], x0 + 22, x0 + 44, "start"), ("R", ESP_RIGHT[i], x0 + bw - 22, x0 + bw - 44, "end")):
            u = use_of(side, name)
            body += c(px, y, 9, "#d4a35a" if u else "#6e7781", "#000", 1.5)
            body += t(tx, y + 7, name, 17, "#fff" if u else "#8c959f", 700 if u else 400, anc)
            if u:
                label, col = u
                if side == "L":
                    body += ln(px - 12, y, 210, y, col, 6) + t(200, y + 7, label, 18, INK, 600, "end")
                else:
                    body += ln(px + 12, y, 790, y, col, 6) + t(800, y + 7, label, 18, INK, 600)
    body += t(500, 30, "Подписи на вашей плате главнее этой картинки — сверьте!", 20, BAD, 700, "middle")
    return svg(body)


# ---------------- RC522 ----------------
RC522_PINS = [("SDA", "D5", "SDA"), ("SCK", "D18", "SCK"), ("MOSI", "D23", "MOSI"), ("MISO", "D19", "MISO"),
              ("IRQ", "—", None), ("GND", "GND", "GND"), ("RST", "D4", "RST"), ("3.3V", "3V3", "3V3")]


def fig_rc522():
    body = ""
    x0, y0 = 60, 120
    body += r(x0, y0, 380, 560, "#1f4fa8", "#0b2e6b", 3, 12)
    body += path(f"M{x0+60},{y0+60} h260 v300 h-260 Z M{x0+80},{y0+80} h220 v260 h-220 Z", "#d4a35a", 5)
    body += t(x0 + 190, y0 + 230, "антенна", 22, "#cfe0ff", 600, "middle")
    body += r(x0 + 120, y0 + 400, 140, 80, "#222", "#000", 2, 4) + t(x0 + 190, y0 + 448, "RC522", 18, "#9aa4ae", 600, "middle")
    py = y0 + 530
    for i, (pin, esp, key) in enumerate(RC522_PINS):
        px = x0 + 40 + i * 43
        body += c(px, py, 10, COPPER, "#9a6b2a", 2)
        body += f'<text x="{px}" y="{py - 22}" font-size="15" font-weight="700" fill="#fff" transform="rotate(-65 {px} {py - 22})">{pin}</text>'
        if key:
            col = WIRE[key]
            ex = 560
            ey = 150 + i * 70
            body += wire([(px, py + 10), (px, py + 70 + i * 8), (510 + i * 4, py + 70 + i * 8), (510 + i * 4, ey), (ex, ey)], col, 6)
            body += r(ex, ey - 24, 380, 48, CARD, col, 3, 8)
            body += t(ex + 18, ey + 8, f"{pin}  →  ESP32 {esp}", 22, INK, 700)
        else:
            body += t(px, py + 34, "IRQ не нужен", 14, MUTED, 400, "middle")
    body += t(60, 60, "Провода припаять прямо в отверстия RC522 (без штырей).", 22, INK, 700)
    body += t(60, 92, "Длина 10–12 см. Питание только 3.3V — от 5 В модуль сгорит.", 20, BAD, 600)
    return svg(body)


# ---------------- питание ----------------
def module(x, y, w, h, name, fill, pads, sub=""):
    o = r(x, y, w, h, fill, "#00000055", 2, 8) + t(x + w / 2, y + h / 2 + 2, name, 24, "#fff", 700, "middle")
    if sub:
        o += t(x + w / 2, y + h / 2 + 30, sub, 16, "#ffffffcc", 400, "middle")
    pts = {}
    for name_, (px, py) in pads.items():
        o += r(x + px - 22, y + py - 14, 44, 28, COPPER, "#9a6b2a", 2, 4) + t(x + px, y + py + 6, name_, 14, INK, 700, "middle")
        pts[name_] = (x + px, y + py)
    return o, pts


def fig_power():
    body = ""
    # отсек 18650
    body += r(30, 300, 250, 110, "#cf222e", "#8b1a1a", 2, 50) + t(155, 362, "18650 (3,7 В)", 22, "#fff", 700, "middle")
    body += t(155, 440, "отсек в рукоятке", 17, MUTED, 400, "middle")
    o, tp = module(330, 250, 200, 200, "TP4056", "#d29922", {"B+": (40, 40), "B−": (40, 160), "OUT+": (160, 40), "OUT−": (160, 160)}, "зарядка Type-C")
    body += o
    o, mt = module(700, 250, 230, 200, "MT3608", "#8250df", {"IN+": (40, 40), "IN−": (40, 160), "OUT+": (190, 40), "OUT−": (190, 160)}, "повышает до 5,0 В")
    body += o
    # выключатель
    sx, sy = 615, 150
    body += r(sx - 50, sy - 25, 100, 50, "#e8790c", "#8a4500", 2, 6) + t(sx, sy + 7, "SS12D00", 15, "#fff", 700, "middle")
    for k in (-30, 0, 30):
        body += r(sx + k - 5, sy + 25, 10, 22, "#c0c6cc", "#57606a", 1.5, 2)
    body += t(sx, sy - 40, "выключатель", 18, MUTED, 400, "middle")
    body += wire([(260, 330), (300, 330), (300, tp["B+"][1]), (tp["B+"][0] - 22, tp["B+"][1])], WIRE["BAT+"], 6)
    body += wire([(260, 380), (300, 380), (300, tp["B−"][1]), (tp["B−"][0] - 22, tp["B−"][1])], WIRE["BAT-"], 6)
    body += wire([(tp["OUT+"][0], tp["OUT+"][1] - 14), (tp["OUT+"][0], 210), (sx, 210), (sx, sy + 47)], WIRE["5V"], 6)
    body += wire([(sx + 30, sy + 47), (sx + 30, 200), (mt["IN+"][0], 200), (mt["IN+"][0], mt["IN+"][1] - 14)], WIRE["5V"], 6)
    body += wire([(tp["OUT−"][0] + 22, tp["OUT−"][1]), (mt["IN−"][0] - 22, mt["IN−"][1])], WIRE["GND"], 6)
    # ESP32
    body += r(640, 560, 330, 150, "#1d2228", "#000", 2, 10) + t(805, 650, "ESP32", 30, "#fff", 700, "middle")
    body += wire([(mt["OUT+"][0], mt["OUT+"][1] - 14), (mt["OUT+"][0], 225), (960, 225), (960, 600), (930, 600)], WIRE["5V"], 6)
    body += t(915, 606, "VIN", 16, "#fff", 700, "end")
    body += wire([(mt["OUT−"][0], mt["OUT−"][1] + 14), (mt["OUT−"][0], 520), (700, 520), (700, 560)], WIRE["GND"], 6)
    body += t(700, 590, "GND", 16, "#fff", 700, "middle")
    body += r(30, 520, 560, 250, "#fff4e5", WARN, 2)
    body += t(50, 560, "Важно", 24, WARN, 700)
    body += t(50, 600, "• Нагрузку — только к OUT+ / OUT− у TP4056.\n  B+ / B− — только аккумулятор.\n• До подключения ESP32 выставить на MT3608 5,0 В.\n• Красный провод в «+», чёрный в «−». Перепутать =\n  сжечь модуль. Проверяйте мультиметром.", 19, INK)
    body += t(500, 50, "Аккумулятор → зарядка → выключатель → 5 В → ESP32", 26, INK, 700, "middle")
    return svg(body)


def fig_mt3608():
    body = ""
    body += r(120, 160, 420, 200, "#8250df", "#4b2a8a", 3, 10) + t(330, 230, "MT3608", 30, "#fff", 700, "middle")
    body += r(230, 260, 70, 60, "#2f81f7", "#0b3d91", 2, 4) + c(265, 290, 12, "#e3b341", "#8a6a00", 2)
    body += path("M257,290 h16", "#6b4f00", 3)
    body += t(265, 400, "подстроечный винт\n(многооборотный: 10–20 оборотов)", 18, MUTED, 400, "middle")
    for name_, (px, py) in {"IN+": (160, 190), "IN−": (160, 330), "OUT+": (500, 190), "OUT−": (500, 330)}.items():
        body += r(px - 26, py - 15, 52, 30, COPPER, "#9a6b2a", 2, 4) + t(px, py + 6, name_, 15, INK, 700, "middle")
    body += r(680, 120, 200, 300, "#f2cc60", "#bf8700", 3, 14) + r(700, 140, 160, 70, "#cfe8cf", "#57606a", 2, 4)
    body += t(780, 192, "5.00", 46, INK, 700, "middle") + c(780, 280, 40, "#57606a", "#222", 3) + t(780, 288, "V⎓", 20, "#fff", 700, "middle")
    body += t(780, 360, "режим 20 V⎓", 18, INK, 600, "middle")
    body += wire([(500, 175), (500, 100), (740, 100), (740, 400), (760, 440)], "#e5534b", 5)
    body += wire([(500, 345), (500, 470), (820, 470), (820, 440)], "#22272e", 5)
    body += c(760, 440, 8, "#e5534b", "none") + c(820, 440, 8, "#22272e", "none")
    body += r(60, 520, 880, 250, CARD)
    body += t(90, 565, "Как настроить", 26, INK, 700)
    body += t(90, 605, "1. Подключите к IN+/IN− аккумулятор через TP4056 и выключатель. ESP32 НЕ подключать.\n2. Мультиметр в режим постоянного напряжения (V⎓, предел 20).\n3. Красный щуп — OUT+, чёрный — OUT−. Крутите винт отвёрткой.\n4. Выставьте 5,0 В (допустимо 4,9–5,1). С завода часто 12 В и больше!\n5. Капля термоклея на винт, чтобы не сбился.", 20, INK)
    return svg(body)


# ---------------- плата 5×7: раскладка и вид снизу ----------------
def board_geom():
    """Координаты из модели корпуса (мм). x — назад→вперёд, y — по ширине."""
    return {
        "perf": (69.0, 50.0), "hole_edge_y": (50.0 - 17 * 2.54) / 2, "hole_edge_x": (69.0 - 23 * 2.54) / 2,
        "esp": (50.0, 27.0), "tp": (26.0, 17.0), "mt": (36.0, 17.0),
    }


def fig_board(view="top"):
    """view='top' — вид сверху (антенна/перед вверху), 'bottom' — снизу (плата перевёрнута через длинную сторону)."""
    g = board_geom()
    PL, PW = g["perf"]
    S = 9.6                                # пикселей на мм
    ox, oy = 500 - PW * S / 2, 70          # левый верхний угол платы
    def X(ymm):                            # y модели → x экрана. Сверху −Y справа, снизу — слева
        return ox + (PW / 2 - ymm) * S if view == "top" else ox + (ymm + PW / 2) * S
    def Y(xmm):                            # x модели (0 = задний край платы) → y экрана (перед вверху)
        return oy + (PL - xmm) * S
    body = r(ox, oy, PW * S, PL * S, PCB if view == "top" else "#3a9a5b", PCB_D, 3, 6)
    hx0, hy0 = g["hole_edge_x"], g["hole_edge_y"]
    for i in range(24):
        for j in range(18):
            xm, ym = hx0 + i * 2.54, -PW / 2 + hy0 + j * 2.54
            body += c(X(ym), Y(xm), 3.2, COPPER, "none")
    row_y = lambda k: hx0 + (k - 1) * 2.54           # ряд k (1 — у заднего края)
    col_out, col_in = -PW / 2 + hy0, -PW / 2 + hy0 + 10 * 2.54
    esp_y0 = col_out - 0.8
    if view == "top":
        body += r(min(X(esp_y0), X(esp_y0 + 27)), Y(50 - 1.2), 27 * S, 50 * S, "#1d2228dd", "#000", 2, 8)
        body += r(min(X(esp_y0 + 5), X(esp_y0 + 22)), Y(50 - 1.2) + 10, 17 * S, 13 * S, "#9aa4ae", "none", 0, 4)
        body += t((X(esp_y0) + X(esp_y0 + 27)) / 2, Y(30), "ESP32", 30, "#fff", 700, "middle")
        body += t((X(esp_y0) + X(esp_y0 + 27)) / 2, Y(25), "USB назад", 18, "#cfd6dd", 400, "middle")
        ux = (X(esp_y0) + X(esp_y0 + 27)) / 2
        body += r(ux - 4.5 * S, Y(0) - 2, 9 * S, 1.6 * S + 4, "#c0c6cc", "#57606a", 2, 3)
        tp_y0 = esp_y0 + 28
        body += r(min(X(tp_y0), X(tp_y0 + 17)), Y(26 - 1.3), 17 * S, 26 * S, "#d29922ee", "#8a6a00", 2, 6)
        body += t((X(tp_y0) + X(tp_y0 + 17)) / 2, Y(13), "TP4056", 20, "#fff", 700, "middle")
        body += r(min(X(tp_y0), X(tp_y0 + 17)), Y(26 + 3 + 36 - 1.3), 17 * S, 36 * S, "#8250dfee", "#4b2a8a", 2, 6)
        body += t((X(tp_y0) + X(tp_y0 + 17)) / 2, Y(26 + 3 + 18), "MT3608", 20, "#fff", 700, "middle")
        body += t(ox - 20, Y(PL) + 10, "ПЕРЕД\n(антенна)", 18, ACCENT, 700, "end")
        body += t(ox - 20, Y(0) - 20, "ЗАД\n(стенка с USB)", 18, ACCENT, 700, "end")
        notes = [("ESP32: ножки в крайний\nряд отверстий; VIN и 3V3 —\nв первом ряду от заднего\nкрая", Y(18)),
                 ("TP4056 и MT3608 —\nна вспененный скотч,\nType-C вровень с краем", Y(30)),
                 ("Перед ESP32 свободно:\nтуда приходят провода\nот RC522", Y(62))]
        for s, yy in notes:
            body += t(ox + PW * S + 18, yy, s, 15, INK, 500)
    else:
        # вид снизу: ножки ESP32 и провода
        for k in range(1, 16):
            for col, names in ((col_out, ESP_RIGHT), (col_in, ESP_LEFT)):
                name = names[15 - k]
                side = "R" if col == col_out else "L"
                u = use_of(side, name)
                px, py = X(col), Y(row_y(k))
                body += c(px, py, 8, "#e6e9ec" if u else "#aab2ba", "#57606a", 2)
                if u:
                    label, colr = u
                    if col == col_out:
                        body += wire([(px, py), (ox - 30, py)], colr, 6)
                        body += t(ox - 40, py + 6, f"{name} ← {label}", 16, INK, 600, "end")
                    else:
                        if name == "GND":
                            continue
                        body += wire([(px, py), (ox + PW * S + 30, py)], colr, 6)
                        body += t(ox + PW * S + 40, py + 6, f"{name} ← {label}", 16, INK, 600)
                else:
                    body += t(px + (16 if col == col_out else -16), py + 5, name, 11, "#e6e9ec", 400, "start" if col == col_out else "end")
        # шина GND — оголённый провод вдоль ряда за внутренним рядом ножек
        gx = X(col_in + 2.54)
        body += path(f"M{gx},{Y(row_y(1))} L{gx},{Y(row_y(24))}", "#c6ccd2", 7)
        body += path(f"M{X(col_in)},{Y(row_y(2))} L{gx},{Y(row_y(2))}", "#c6ccd2", 7)
        body += t(gx + 14, Y(row_y(22)), "шина GND\n(голый провод)", 15, "#fff", 700)
        for k, lab in ((20, "LED −, зуммер −"), (17, "курок (2-й провод)"), (5, "MT3608 OUT−")):
            body += wire([(gx, Y(row_y(k))), (ox + PW * S + 30, Y(row_y(k)))], WIRE["GND"], 6)
            body += t(ox + PW * S + 40, Y(row_y(k)) + 6, f"GND ← {lab}", 16, INK, 600)
        body += t(500, 40, "Вид СНИЗУ (плату перевернули): ряды поменялись местами", 22, BAD, 700, "middle")
        body += t(500, 790, "Провода припаиваются к ножкам ESP32 с обратной стороны платы", 19, MUTED, 400, "middle")
    if view == "top":
        body += t(500, 40, "Вид сверху, перед сканера вверху", 22, INK, 700, "middle")
    return svg(body)


def fig_tack():
    body = r(80, 230, 840, 60, PCB, PCB_D, 3, 6) + t(500, 215, "плата снизу", 18, MUTED, 400, "middle")
    for i in range(5):
        x = 230 + i * 130
        body += r(x - 22, 290, 44, 14, COPPER, "#9a6b2a", 2, 3)
        body += r(x - 4, 300, 8, 70, "#c0c6cc", "#7d858d", 1.5, 2)
        body += path(f"M{x-22},{304} Q{x-8},{336} {x},{346} Q{x+8},{336} {x+22},{304} Z", "#7d858d", 1.5, "#dfe4e8")
    x = 230 + 2 * 130
    body += wire([(x + 4, 350), (x + 60, 440), (x + 260, 520), (x + 420, 540)], WIRE["SDA"], 9)
    body += path(f"M{x+4},{350} L{x+22},{378}", "#c6ccd2", 5)
    body += path(f"M{x-170},{520} L{x-12},{360}", "#57606a", 16) + t(x - 260, 545, "паяльник", 18, MUTED)
    body += t(80, 90, "Как припаять провод к ножке", 30, INK, 700)
    body += t(80, 130, "Провод не вставляется в отверстие — его кладут вдоль ножки снизу.", 20, MUTED)
    body += r(80, 600, 840, 170, CARD)
    body += t(110, 645, "1. Откусите лишнюю длину ножки ESP32 (оставьте 2–3 мм).\n2. Залудите кончик провода (см. подготовку провода).\n3. Приложите кончик к капле припоя на ножке, капля флюса.\n4. Прижмите паяльником на 2 секунды — припой обхватит оба. Подёргайте: держится.", 20, INK)
    return svg(body)


# ---------------- крышка: светодиоды и зуммер ----------------
def led(x, y, col, label):
    o = path(f"M{x-22},{y} v-40 a22,22 0 0 1 44,0 v40 Z", "#00000055", 2, col)
    o += r(x - 26, y - 4, 52, 10, col, "#00000055", 2, 3)
    o += ln(x - 10, y + 6, x - 10, y + 70, "#9aa4ae", 4) + ln(x + 10, y + 6, x + 10, y + 50, "#9aa4ae", 4)
    o += t(x - 10, y + 95, "+", 22, BAD, 700, "middle") + t(x + 12, y + 75, "−", 26, INK, 700, "middle")
    o += t(x, y - 75, label, 18, INK, 700, "middle")
    return o


def resistor(x, y, vertical=True):
    if vertical:
        return (r(x - 10, y, 20, 54, "#e8d5b0", "#8a6a3a", 2, 8) + "".join(r(x - 10, y + 10 + k * 11, 20, 5, col, "none", 0, 0)
                for k, col in enumerate(("#e5534b", "#e5534b", "#7a4b2a"))))
    return ""


def fig_lid():
    body = t(500, 45, "Крышка: 3 светодиода + зуммер, 5 проводов к плате", 26, INK, 700, "middle")
    leds = [(200, "#ff5f56", "красный", "D32", WIRE["LED_R"]), (360, "#2da44e", "зелёный", "D33", WIRE["LED_G"]),
            (520, "#f2cc60", "жёлтый", "D25", WIRE["LED_Y"])]
    for x, col, name, pin, wc in leds:
        body += led(x, 230, col, name)
        body += resistor(x - 10, 305)
        body += t(x - 32, 340, "220 Ом", 14, MUTED, 400, "end")
        body += wire([(x - 10, 360), (x - 10, 600 + leds.index((x, col, name, pin, wc)) * 0), (x - 10, 640)], wc, 6)
        body += t(x - 10, 668, f"→ {pin}", 18, INK, 700, "middle")
        body += wire([(x + 10, 280), (x + 10, 470)], WIRE["GND"], 6)
    # зуммер
    bx = 760
    body += c(bx, 200, 55, "#22272e", "#000", 2) + c(bx, 200, 8, "#57606a", "none") + t(bx, 120, "зуммер", 18, INK, 700, "middle")
    body += t(bx - 40, 205, "+", 26, "#fff", 700, "middle")
    body += ln(bx - 15, 255, bx - 15, 330, "#9aa4ae", 4) + ln(bx + 15, 255, bx + 15, 330, "#9aa4ae", 4)
    body += wire([(bx - 15, 330), (bx - 15, 640)], WIRE["BUZ"], 6) + t(bx - 15, 668, "→ D26", 18, INK, 700, "middle")
    body += wire([(bx + 15, 330), (bx + 15, 470), (80, 470), (80, 640)], WIRE["GND"], 6) + t(80, 668, "→ GND", 18, INK, 700, "middle")
    body += r(40, 700, 920, 85, "#eef6ff", ACCENT, 2)
    body += t(60, 735, "Длинная ножка светодиода = «+». Резистор 220 Ом — к длинной ножке, сверху термоусадка.", 18, INK)
    body += t(60, 765, "Все «−» соединить одним чёрным проводом. Длина проводов 15 см, чтобы крышка открывалась.", 18, INK)
    return svg(body)


# ---------------- рукоятка: курок и отсек ----------------
def fig_handle():
    body = t(500, 45, "Рукоятка: кнопка-курок и отсек 18650", 26, INK, 700, "middle")
    # кнопка 12×12
    bx, by = 260, 260
    body += r(bx - 80, by - 80, 160, 160, "#2b3137", "#000", 2, 8) + c(bx, by, 40, "#57606a", "#000", 2)
    legs = [(-60, -95), (60, -95), (-60, 95), (60, 95)]
    for k, (dx, dy) in enumerate(legs):
        body += r(bx + dx - 6, by + dy - (10 if dy < 0 else -10) - 12, 12, 24, "#c0c6cc", "#57606a", 1.5, 2)
    body += t(bx + 40, by - 150, "кнопка 12×12, вид снизу", 18, INK, 700, "middle")
    body += wire([(bx - 60, by - 110), (bx - 60, by - 130 + 0), (bx - 160, by - 130), (bx - 160, 560)], WIRE["TRIG"], 6)
    body += wire([(bx + 60, by + 110), (bx + 60, 560)], WIRE["GND"], 6)
    body += t(bx - 160, 590, "→ D27", 20, INK, 700, "middle") + t(bx + 60, 590, "→ шина GND", 20, INK, 700, "middle")
    body += path(f"M{bx-60},{by-95} L{bx+60},{by+95}", BAD, 3, extra='stroke-dasharray="8 6"')
    body += t(bx + 100, by + 10, "по диагонали —\nвсегда разные\nконтакты", 17, BAD, 600)
    # отсек
    hx, hy = 600, 140
    body += r(hx, hy, 120, 420, "#22272e", "#000", 2, 12) + r(hx + 15, hy + 30, 90, 360, "#cf222e", "#8b1a1a", 2, 40)
    body += t(hx + 60, hy + 220, "18650", 22, "#fff", 700, "middle")
    body += t(hx + 60, hy + 70, "+", 34, "#fff", 700, "middle") + t(hx + 60, hy + 380, "−", 34, "#fff", 700, "middle")
    body += wire([(hx + 120, hy + 20), (hx + 200, hy + 20), (hx + 200, 560)], WIRE["BAT+"], 6)
    body += wire([(hx + 120, hy + 400), (hx + 250, hy + 400), (hx + 250, 560)], WIRE["BAT-"], 6)
    body += t(hx + 200, 590, "→ TP4056 B+", 18, INK, 700, "middle") + t(hx + 270, 620, "→ TP4056 B−", 18, INK, 700, "middle")
    body += r(40, 660, 920, 125, "#eef6ff", ACCENT, 2)
    body += t(60, 700, "Провода проходят вверх по рукоятке и через окно в дне — под плату 5×7.", 19, INK)
    body += t(60, 732, "Удобно поставить разъёмы Dupont «папа–мама» на 4 провода: тогда рукоятку можно отсоединить.", 19, INK)
    body += t(60, 764, "Аккумулятор вставлять последним, после прозвонки.", 19, BAD, 700)
    return svg(body)


# ---------------- прозвонка ----------------
def fig_continuity():
    body = t(500, 45, "Перед первым включением: прозвонка мультиметром", 26, INK, 700, "middle")
    body += r(60, 110, 260, 380, "#f2cc60", "#bf8700", 3, 18) + r(85, 135, 210, 90, "#cfe8cf", "#57606a", 2, 4)
    body += t(190, 198, "OL", 52, INK, 700, "middle") + c(190, 310, 55, "#57606a", "#222", 3)
    body += t(190, 320, "🔊", 30, "#fff", 400, "middle") + t(190, 420, "режим «прозвонка»", 18, INK, 600, "middle")
    rows = [("3V3 ↔ GND", "НЕ должно пищать", BAD), ("VIN ↔ GND", "НЕ должно пищать", BAD),
            ("TP4056 OUT+ ↔ OUT−", "НЕ должно пищать", BAD), ("D5 ↔ SDA на RC522", "должно пищать", OK),
            ("GND ESP32 ↔ GND RC522", "должно пищать", OK), ("соседние ножки ESP32", "НЕ должно пищать", BAD)]
    for i, (a, b, col) in enumerate(rows):
        y = 120 + i * 62
        body += r(370, y, 580, 50, CARD, col, 2, 8) + t(390, y + 33, a, 21, INK, 700) + t(930, y + 33, b, 19, col, 700, "end")
    body += r(60, 530, 890, 240, "#fff4e5", WARN, 2)
    body += t(85, 575, "Как пользоваться", 24, WARN, 700)
    body += t(85, 615, "• Аккумулятор вынут, USB не подключён.\n• Щупы на две точки: пищит — точки соединены.\n• Пищит там, где не должно → ищите перемычку припоя\n  или провод, который касается соседней ножки.", 20, INK)
    return svg(body)


# ---------------- монитор порта ----------------
def fig_monitor(lines, title="Монитор порта (115200)"):
    body = r(60, 60, 880, 680, "#0d1117", "#30363d", 3, 14) + r(60, 60, 880, 50, "#161b22", "#30363d", 3, 14)
    for k, col in enumerate(("#ff5f56", "#ffbd2e", "#27c93f")):
        body += c(95 + k * 28, 85, 8, col, "none")
    body += t(500, 92, title, 18, "#8b949e", 600, "middle")
    for i, (s, col) in enumerate(lines):
        body += t(90, 160 + i * 38, s, 21, col, 500)
    return svg(body)


def fig_flash():
    body = t(500, 45, "Этап 1: прошивка — только ESP32 и кабель USB", 26, INK, 700, "middle")
    body += r(60, 120, 420, 270, "#d0d7de", "#8c959f", 3, 14) + r(80, 140, 380, 220, "#0d1117", "none", 0, 6)
    body += t(100, 180, "VS Code + PlatformIO", 18, "#58a6ff", 700) + t(100, 215, "→  Upload", 18, "#7ee787", 600)
    body += t(100, 250, "→  Monitor", 18, "#7ee787", 600) + t(100, 300, "RC522 version: 0x00", 16, "#f0883e")
    body += path("M30,400 h480 l-30,20 h-420 Z", "#8c959f", 2, "#d0d7de")
    body += wire([(480, 330), (620, 330), (620, 500), (700, 500)], "#57606a", 9)
    body += r(700, 380, 150, 280, "#1d2228", "#000", 2, 10) + t(775, 530, "ESP32", 22, "#fff", 700, "middle")
    body += r(745, 640, 60, 30, "#c0c6cc", "#57606a", 2, 4)
    body += r(40, 560, 600, 210, CARD)
    body += t(60, 600, "1. Установить VS Code и расширение PlatformIO.\n2. Открыть папку software/firmware/esp32_hw_test.\n3. Upload. Если порт не найден — драйвер CH340\n   и другой кабель (нужен кабель с данными).\n4. Monitor: видно «RC522 … НЕТ СВЯЗИ» — так и\n   должно быть, RC522 ещё не подключён.", 19, INK)
    return svg(body)


def fig_indicators():
    rows = [("мигает оранжевый (красный + зелёный)", "Нет Wi-Fi: проверьте имя и пароль в config.h"),
            ("горит красный", "Wi-Fi есть, сервера нет: неверный IP или файрвол"),
            ("не горит", "Всё подключено, режим в вебе не выбран"),
            ("жёлтый", "Режим «Инвентаризация»"),
            ("зелёный", "Режим «Подсчёт»"),
            ("короткий тик", "Метка прочитана и отправлена"),
            ("3 длинных красных + писк", "RC522 не отвечает: провода и 3.3V"),
            ("красная вспышка + низкий писк", "Нажат курок, режим не выбран")]
    body = t(500, 45, "Что показывает сканер (основная прошивка)", 26, INK, 700, "middle")
    for i, (a, b) in enumerate(rows):
        y = 80 + i * 86
        body += r(40, y, 920, 74, CARD) + t(65, y + 46, a, 21, INK, 700) + t(935, y + 46, b, 19, MUTED, 400, "end")
    return svg(body)


def fig_server():
    body = t(500, 45, "Демо: ноутбук + телефон + сканер в одной сети", 26, INK, 700, "middle")
    body += r(60, 200, 340, 220, "#d0d7de", "#8c959f", 3, 14) + r(80, 220, 300, 170, "#0d1117", "none", 0, 6)
    body += t(100, 260, "cd software", 18, "#7ee787", 600) + t(100, 295, "npm run stack", 18, "#7ee787", 600)
    body += t(100, 340, "MQTT :1883  веб :5173", 16, "#8b949e")
    body += path("M40,430 h380 l-30,20 h-320 Z", "#8c959f", 2, "#d0d7de") + t(230, 490, "ноутбук: сервер", 20, INK, 700, "middle")
    body += r(700, 150, 180, 340, "#1d2228", "#000", 3, 26) + r(715, 180, 150, 270, "#f6f8fa", "none", 0, 8)
    body += t(790, 230, "Инвентаризация", 15, INK, 700, "middle") + t(790, 300, "42", 56, ACCENT, 700, "middle")
    body += t(790, 340, "меток", 16, MUTED, 400, "middle") + t(790, 530, "телефон: веб", 20, INK, 700, "middle")
    body += r(420, 560, 160, 90, "#8fa6ba", "#57606a", 2, 12) + t(500, 615, "сканер", 20, "#fff", 700, "middle")
    for a, b in (((400, 310), (700, 310)), ((500, 560), (300, 450)), ((580, 600), (760, 490))):
        body += path(f"M{a[0]},{a[1]} L{b[0]},{b[1]}", ACCENT, 3, extra='stroke-dasharray="10 8"')
    body += t(550, 290, "Wi-Fi", 20, ACCENT, 700, "middle") + t(500, 120, "все в одной сети Wi-Fi (например, точка доступа телефона)", 19, ACCENT, 600, "middle")
    body += r(40, 680, 920, 100, CARD)
    body += t(60, 720, "В config.h: имя и пароль Wi-Fi, MQTT_HOST = IP ноутбука (ipconfig getifaddr en0).", 19, INK)
    body += t(60, 755, "На телефоне открыть http://<IP ноутбука>:5173 и выбрать устройство esp32-01.", 19, INK)
    return svg(body)


def fig_trouble():
    rows = [("Порт не появляется", "кабель только для зарядки → другой кабель; драйвер CH340"),
            ("RC522 version 0x00 / 0xFF", "питание 3.3V, GND, провода SDA/SCK/MOSI/MISO/RST, пайка"),
            ("Метки не читаются", "метки 13,56 МГц (NTAG/MIFARE), подносить плашмя к центру"),
            ("ESP32 перезагружается", "просадка питания: 5,0 В на MT3608, заряд аккумулятора"),
            ("Светодиод не горит", "перевёрнут (длинная ножка — «+»), нет резистора/GND"),
            ("Курок не реагирует", "кнопка подключена не по диагонали; зазор курка"),
            ("Греется модуль / запах", "СРАЗУ выключить: перепутан + и −, замыкание"),
            ("Красный горит постоянно", "сервер не запущен, неверный IP, файрвол macOS")]
    body = t(500, 45, "Если что-то не работает", 26, INK, 700, "middle")
    for i, (a, b) in enumerate(rows):
        y = 80 + i * 86
        body += r(40, y, 920, 74, CARD, BAD if "СРАЗУ" in b else LINE) + t(65, y + 32, a, 21, INK, 700) + t(65, y + 60, b, 18, MUTED)
    return svg(body)


FIGURES = {
    "tools": fig_tools, "safety": fig_safety, "roadmap": fig_roadmap, "solder_steps": fig_solder_steps,
    "solder_good_bad": fig_solder_good_bad, "wire_prep": fig_wire_prep, "esp_pinout": fig_esp_pinout,
    "rc522": fig_rc522, "power": fig_power, "mt3608": fig_mt3608, "board_top": lambda: fig_board("top"),
    "board_bottom": lambda: fig_board("bottom"), "tack": fig_tack, "lid": fig_lid, "handle": fig_handle,
    "continuity": fig_continuity, "flash": fig_flash, "indicators": fig_indicators, "server": fig_server,
    "trouble": fig_trouble,
    "monitor_rc522": lambda: fig_monitor([
        ("=== Проверка железа RFID-сканера ===", "#e6edf3"), ("1) Светодиоды и зуммер:", "#e6edf3"),
        ("  светодиод красный (GPIO 32)", "#8b949e"), ("  светодиод зелёный (GPIO 33)", "#8b949e"),
        ("  светодиод жёлтый (GPIO 25)", "#8b949e"), ("  зуммер (GPIO 26)", "#8b949e"), ("2) RC522:", "#e6edf3"),
        ("  версия 0x92 — OK, модуль отвечает", "#7ee787"), ("3) Нажмите курок. 4) Поднесите метку к антенне.", "#e6edf3"),
        ("Метка: 04A3B21C6E5D80", "#58a6ff"), ("Курок: нажат", "#d2a8ff"), ("Курок: отпущен", "#d2a8ff")]),
}

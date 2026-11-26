"""
Корпус ручного RFID-сканера (ESP32 + RC522 + 18650), без винтов.

    pip install manifold3d trimesh numpy
    python enclosure.py

Детали (STL в stl/, уже повёрнуты для печати, поддержки не нужны):
  body    — корпус: «голова» под RC522 спереди, сужение к хвосту, пазы RC522, держатели платы 5×7 с зацепами
  lid     — крышка на 4 защёлках, 3 светодиода и зуммер вставляются на трение
  handle  — рукоятка под 15°, отсек 18650, гибкий курок-язычок над кнопкой 6×6, 4 защёлки к корпусу
  cap     — заглушка рукоятки на 2 защёлках, с петлёй для темляка

Оси: X — вперёд (к меткам), Y — ширина (0 по центру), Z — вверх. Размеры в мм.
"""
import json
import math
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold, set_circular_segments

set_circular_segments(48)

# ---------- Платы и компоненты (измерьте свои!) ----------
RC522_W, RC522_H, RC522_T = 60.0, 40.0, 1.6
RC522_BACK = 6.0                                 # детали и штыри на обороте RC522
PERF_L, PERF_W, PERF_T = 70.0, 50.0, 1.6        # макетная плата 5×7
HOLDER_L, HOLDER_W, HOLDER_H = 78.0, 22.0, 21.0  # отсек 1×18650 с аккумулятором
SW = 6.0                                         # кнопка 6×6
SW_DEPTH = 5.0                                   # кнопка 6×6×5: корпус 3.5 + толкатель 1.5
LED_D = 5.0
BUZZER_D, BUZZER_H = 12.0, 9.5

# ---------- Корпус ----------
TOL = 0.3
WALL = 2.2
FLOOR = 2.4
FRONT = 1.6          # стенка перед антенной; в «окне сканирования» ещё на 0.6 тоньше
RC522_GAP = 1.0
PAD_H = 5.0          # высота площадок под платой 5×7
LID_T = 2.4
LIP_H = 7.0
# Профиль-клин: спереди высоко (RC522 стоит вертикально), к хвосту ниже.
# Верх наклонён к оператору — светодиоды на крышке видно, когда сканер направлен вперёд.
H_FRONT = 47.0
H_REAR = 30.0
BODY_H = H_FRONT                                 # для совместимости: максимальная высота

IN_W_REAR, IN_W_FRONT = 55.0, 66.0               # внутренняя ширина у хвоста и у «головы»
REAR_GAP = 1.5
IN_L = REAR_GAP + PERF_L + 2 * TOL + 8.0 + RC522_BACK + RC522_T + RC522_GAP + 2 * TOL
BODY_L = WALL + IN_L + FRONT
R_REAR, R_FRONT = 10.0, 4.0                      # скругления углов в плане
EDGE_R = 4.0                                     # скругление нижней кромки

# ---------- Рукоятка ----------
GRIP_ANGLE = 15.0
GRIP_LEN = 126.0
GRIP_TOP = (30.0, 34.0)       # сечение вверху (X глубина, Y ширина)
GRIP_BOT = (32.0, 36.0)
CAV = (HOLDER_H + 2.4, HOLDER_W + 3.0)          # полость под отсек
PLATE = (46.0, 40.0, 4.0)     # площадка, которой рукоятка прилегает к дну
HANDLE_X = 34.0               # центр площадки от задней стенки
SW_Z = -34.0                  # центр кнопки 6×6 по оси рукоятки (от верха)
TAB_Y = 14.6                  # защёлки рукоятки по Y (центр тела защёлки)
TAB_XS = (-10.0, 10.0)
TAB_T, TAB_L, HOOK = 1.8, 7.0, 1.0


# ===================== помощники =====================
def fillet_poly(pts, radii, seg=10):
    """Выпуклый многоугольник (CCW) со скруглёнными углами."""
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = np.array(pts[i - 1]), np.array(pts[i]), np.array(pts[(i + 1) % n])
        r = radii[i]
        u1 = (p0 - p1) / np.linalg.norm(p0 - p1)
        u2 = (p2 - p1) / np.linalg.norm(p2 - p1)
        th = math.acos(np.clip(np.dot(u1, u2), -1, 1))
        t = r / math.tan(th / 2)
        a, b = p1 + u1 * t, p1 + u2 * t
        bis = (u1 + u2) / np.linalg.norm(u1 + u2)
        c = p1 + bis * (r / math.sin(th / 2))
        a0 = math.atan2(*(a - c)[::-1])
        a1 = math.atan2(*(b - c)[::-1])
        while a1 < a0:
            a1 += 2 * math.pi
        if a1 - a0 > math.pi:
            a1 -= 2 * math.pi
        for k in range(seg + 1):
            ang = a0 + (a1 - a0) * k / seg
            out.append((c[0] + r * math.cos(ang), c[1] + r * math.sin(ang)))
    return out


def rrect(sx, sy, r):
    return CrossSection.square([sx - 2 * r, sy - 2 * r], center=True).offset(r, JoinType.Round)


def slab(cs, z, h=0.01):
    return cs.extrude(h).translate([0, 0, z])


def rounded_solid(cs, z0, h, r_bot=0.0, r_top=0.0, steps=6):
    """Выпуклое тело из контура cs высотой h со скруглёнными нижней/верхней кромками."""
    layers = []
    for k in range(steps + 1):
        if r_bot > 0:
            dz = r_bot * k / steps
            ins = r_bot - math.sqrt(max(r_bot ** 2 - (r_bot - dz) ** 2, 0))
            layers.append(slab(cs.offset(-ins), z0 + dz))
        if r_top > 0:
            dz = r_top * k / steps
            ins = r_top - math.sqrt(max(r_top ** 2 - (r_top - dz) ** 2, 0))
            layers.append(slab(cs.offset(-ins), z0 + h - dz - 0.01))
    layers += [slab(cs, z0 + r_bot), slab(cs, z0 + h - r_top - 0.01)]
    return Manifold.batch_hull(layers)


def box(x, y, z, at=(0, 0, 0)):
    return Manifold.cube([x, y, z]).translate(list(at))


def cbox(x, y, z, at=(0, 0, 0)):
    """Коробка с центром в at по X и Y, низ — at[2]."""
    return Manifold.cube([x, y, z]).translate([at[0] - x / 2, at[1] - y / 2, at[2]])


def cyl(d, h, at=(0, 0, 0)):
    return Manifold.cylinder(h, d / 2).translate(list(at))


def cyl_x(d, h, at=(0, 0, 0)):
    return Manifold.cylinder(h, d / 2).rotate([0, 90, 0]).translate(list(at))


def cyl_y(d, h, at=(0, 0, 0)):
    return Manifold.cylinder(h, d / 2).rotate([-90, 0, 0]).translate(list(at))


def wedge_hook(length, protrude, height, root_t):
    """Зацеп защёлки в локальных координатах: тело вдоль X, выступ в +Y, скос снизу (заход)."""
    a = box(length, root_t + 0.05, 0.01, (-length / 2, -root_t, 0))
    b = box(length, root_t + protrude, 0.01, (-length / 2, -root_t, height * 0.75))
    c = box(length, root_t + protrude, 0.01, (-length / 2, -root_t, height - 0.01))
    return Manifold.batch_hull([a, b, c])


# ===================== контуры корпуса =====================
WR_OUT, WF_OUT = IN_W_REAR / 2 + WALL, IN_W_FRONT / 2 + WALL
OUTLINE = CrossSection([fillet_poly(
    [(0, -WR_OUT), (BODY_L, -WF_OUT), (BODY_L, WF_OUT), (0, WR_OUT)],
    [R_REAR, R_FRONT, R_FRONT, R_REAR])])
INNER = OUTLINE.offset(-WALL)
SIDE_ANGLE = math.degrees(math.atan2(WF_OUT - WR_OUT, BODY_L))
SLOPE = (H_FRONT - H_REAR) / BODY_L
TILT = math.degrees(math.atan(SLOPE))
COS_T = math.cos(math.atan(SLOPE))
LID_OUTLINE = OUTLINE.scale([1 / COS_T, 1])     # в наклонной системе крышки контур длиннее
LID_INNER = INNER.scale([1 / COS_T, 1])


def top_z(x):
    return H_REAR + SLOPE * x


def lid_to_world(m):
    """Крышка строится плоской (верх Z=0..LID_T, бортик вниз), потом наклоняется по верху корпуса."""
    return m.rotate([0, -TILT, 0]).translate([0, 0, H_REAR])


def lx(x):
    """Мировой X -> X в системе крышки."""
    return x / COS_T


def trim_top(m):
    n = np.array([SLOPE, 0.0, -1.0])
    ln = np.linalg.norm(n)
    return m.trim_by_plane(list(n / ln), -H_REAR / ln)


def side_y(x, inner=False):
    """Y внешней (или внутренней) боковой стенки на расстоянии x от задней стенки (сторона +Y)."""
    y = WR_OUT + (WF_OUT - WR_OUT) * x / BODY_L
    return y - WALL if inner else y


def on_side(m, x, y_off, sign):
    """Поставить деталь m, построенную вдоль оси X, на боковую стенку (sign=+1 / -1)."""
    m = m.rotate([0, 0, SIDE_ANGLE])
    m = m.translate([x, side_y(x) + y_off, 0])
    return m if sign > 0 else m.mirror([0, 1, 0])


# Координаты внутри
X_FRONT_IN = BODY_L - FRONT
SLOT_X = X_FRONT_IN - RC522_GAP - RC522_T - TOL           # задняя грань платы RC522
PERF_X0 = WALL + REAR_GAP
PERF_Z = FLOOR + PAD_H
ESP_USB_Y = -PERF_W / 2 + 14.75                           # ESP32 у заднего левого края платы
TP_USB_Y = -PERF_W / 2 + 37.0                             # TP4056 у заднего правого края
ESP_NOTCH_BOTTOM = PERF_Z + PERF_T + 1.0
USB_OPEN = 21.0
TP_USB_Z = PERF_Z + PERF_T + 3.4
LID_HOOK_XS = (24.0, 64.0)


def make_body():
    shell = rounded_solid(OUTLINE, 0, H_FRONT + 6, r_bot=EDGE_R)
    shell -= INNER.extrude(H_FRONT + 10).translate([0, 0, FLOOR])
    INNER_H = H_FRONT

    # «Окно сканирования»: стенка перед антенной тоньше и визуально отмечена
    win = rrect(32, 46, 6).extrude(1.0).rotate([0, 90, 0])   # после поворота: Y=46, Z=32
    shell -= win.translate([BODY_L - 0.6, 0, FLOOR + 1 + RC522_H / 2])

    # Пазы RC522: направляющие у боковых стенок + порожек
    y_in = side_y(SLOT_X, inner=True)
    rail = y_in - (RC522_W / 2 + TOL) + 1.5
    for s in (1, -1):
        y0 = (y_in - rail) if s > 0 else -y_in
        shell += box(RC522_GAP, rail, INNER_H, (X_FRONT_IN - RC522_GAP, y0, FLOOR))
        shell += box(2.0, rail, INNER_H, (SLOT_X - 2.0, y0, FLOOR))
    shell += box(RC522_GAP + RC522_T + 2 * TOL + 2.0, 2 * y_in, 1.0, (SLOT_X - 2.0, -y_in, FLOOR))

    # Площадки и держатели платы 5×7 с зацепами (плата защёлкивается сверху)
    fx, fy = PERF_L + 2 * TOL, PERF_W + 2 * TOL
    for px in (PERF_X0, PERF_X0 + fx - 6):
        for py in (-fy / 2, fy / 2 - 6):
            shell += box(6, 6, PAD_H, (px, py, FLOOR))
    shell += box(1.6, 16, PAD_H + PERF_T + 1.5, (PERF_X0 - 1.6, -8, FLOOR))          # упор сзади
    shell += box(1.6, 16, PAD_H + PERF_T + 1.5, (PERF_X0 + fx, -8, FLOOR))           # упор спереди
    for s in (1, -1):
        post = box(10, 1.6, PAD_H + PERF_T + 1.6, (-5, 0, 0))
        post += wedge_hook(10, 1.0, 1.6, 0.01).mirror([0, 1, 0]).translate([0, 0.01, PAD_H + PERF_T + 0.1])
        post = post.translate([PERF_X0 + fx / 2, fy / 2, FLOOR])
        shell += post if s > 0 else post.mirror([0, 1, 0])

    # Вырезы сзади: USB ESP32 (паз сверху, закрывается язычком крышки) и Type-C TP4056
    shell -= box(WALL + 6, 13.0, H_FRONT, (-3, ESP_USB_Y - 6.5, ESP_NOTCH_BOTTOM))
    shell -= box(WALL + 6, 11.0, 6.5, (-3, TP_USB_Y - 5.5, TP_USB_Z - 3.25))

    # Окна под защёлки крышки (через них же защёлки отжимаются)
    for x in LID_HOOK_XS:
        for s in (1, -1):
            cut = on_side(box(10.6, 8, 2.2, (-5.3, -5, -LIP_H - 0.2)), x, 0, s)
            shell -= lid_to_world(cut.translate([lx(x) - x, 0, 0]))

    # Дно: пазы под защёлки рукоятки и проход проводов
    for tx in TAB_XS:
        for s in (1, -1):
            y0 = TAB_Y - TAB_T / 2 - 0.25
            shell -= box(TAB_L + 0.6, TAB_T + HOOK + 0.6, FLOOR + 2,
                         (HANDLE_X + tx - TAB_L / 2 - 0.3, y0 if s > 0 else -y0 - TAB_T - HOOK - 0.6, -1))
    shell -= rrect(18, 16, 4).extrude(FLOOR + 2).translate([HANDLE_X + 2, 0, -1])
    return trim_top(shell)


def make_lid():
    """Крышка в своей (наклонной) системе: X вдоль верха корпуса, Z — нормаль. В мир: lid_to_world()."""
    lid = rounded_solid(LID_OUTLINE, 0, LID_T, r_top=2.0)
    ring = LID_INNER.offset(-TOL) - LID_INNER.offset(-TOL - 1.6)
    lip = ring.extrude(LIP_H).translate([0, 0, -LIP_H])
    # бортик только по бокам: спереди зона RC522, сзади наклон мешает вставлять бортик
    lip -= box(40, 90, LIP_H + 1, (lx(SLOT_X) - RC522_BACK - 6, -45, -LIP_H - 0.5))
    lip -= box(12, 90, LIP_H + 1, (-2, -45, -LIP_H - 0.5))
    # Защёлки: язычки в бортике (прорези по бокам) + зацепы наружу
    for x in LID_HOOK_XS:
        for s in (1, -1):
            for dx in (-5.6, 5.6):
                cut = on_side(box(1.0, 6, LIP_H - 1.5, (dx - 0.5, -WALL - TOL - 3, -LIP_H - 0.5)), x, 0, s)
                lip -= cut.translate([lx(x) - x, 0, 0])
            hook = wedge_hook(9.0, 0.9, 1.6, 0.01).mirror([0, 0, 1]).translate([0, 0, 1.6])
            hook = hook.translate([0, -WALL - TOL + 0.01, -LIP_H])
            lip += on_side(hook, x, 0, s).translate([lx(x) - x, 0, 0])
    lid += lip
    # Прижим RC522 сверху (перпендикулярно крышке)
    rib_h = top_z(SLOT_X) - (FLOOR + 1 + RC522_H + TOL) - 0.2
    y_in = side_y(SLOT_X, True)
    lid += box(2.6, 2 * y_in - 6, rib_h, (lx(SLOT_X) - 0.5, -y_in + 3, -rib_h))

    # Светодиоды (на трение) — полоска индикации у оператора
    for dy in (-9, 0, 9):
        lid -= cyl(LED_D + 0.1, LID_T + 2, (lx(16), dy, -1))
        lid += cyl(LED_D + 3.2, 3.0, (lx(16), dy, -3.0)) - cyl(LED_D + 0.1, 5, (lx(16), dy, -4))
    # Зуммер: гнездо снизу и решётка-щели сверху
    bx = lx(36)
    lid += cyl(BUZZER_D + 3.2, 4.0, (bx, 0, -4.0)) - cyl(BUZZER_D + 0.4, 6, (bx, 0, -5))
    for dy in (-3.2, 0, 3.2):
        lid -= cbox(9.5 if dy == 0 else 8.0, 1.4, LID_T + 2, (bx, dy, -1))
    # Стрелка «к метке» над головой
    ax = lx(BODY_L) - 14
    arr = Manifold.batch_hull([cyl(0.01, 0.8, (ax + 7, 0, LID_T - 0.6)),
                               cyl(0.01, 0.8, (ax - 3, 6, LID_T - 0.6)),
                               cyl(0.01, 0.8, (ax - 3, -6, LID_T - 0.6))])
    lid -= arr
    return lid


# ===================== рукоятка =====================
def grip_local():
    """Внешняя форма рукоятки в своей системе: ось вдоль -Z от 0 до -GRIP_LEN."""
    top = slab(rrect(*GRIP_TOP, 11), -14)
    bots = []
    for k in range(5):
        dz = 4.0 * k / 4
        ins = 4.0 - math.sqrt(16 - (4.0 - dz) ** 2)
        bots.append(slab(rrect(GRIP_BOT[0] - 2 * ins, GRIP_BOT[1] - 2 * ins, 12 - ins), -GRIP_LEN + dz))
    return [top] + bots


def to_world(m):
    return m.rotate([0, -GRIP_ANGLE, 0]).translate([HANDLE_X, 0, -PLATE[2]])


def make_handle():
    plate = rounded_solid(rrect(PLATE[0], PLATE[1], 8), -PLATE[2], PLATE[2], r_bot=1.5).translate([HANDLE_X, 0, 0])
    outer = Manifold.batch_hull([plate] + [to_world(s) for s in grip_local()])

    # Выемки под пальцы на передней стороне (ниже курка)
    for k, z in enumerate((-58, -78, -98)):
        outer -= to_world(cyl_y(26, 50, (GRIP_TOP[0] / 2 + 11.3, -25, z)))

    cav_cs = rrect(CAV[0], CAV[1], 4)
    h = outer - to_world(cav_cs.extrude(GRIP_LEN + 20).translate([0, 0, -GRIP_LEN - 1]))

    # ---- курок: гибкий язычок в передней стенке + выступ, давящий на кнопку 6×6 ----
    t_top, t_bot = SW_Z + 15, SW_Z - 7
    x_in = CAV[0] / 2
    slots = box(12, 1.2, t_top - t_bot, (x_in - 1, 7.4, t_bot))
    slots += box(12, 1.2, t_top - t_bot, (x_in - 1, -8.6, t_bot))
    slots += box(12, 17.2, 1.2, (x_in - 1, -8.6, t_bot - 1.2))
    h -= to_world(slots)
    nub = cyl_x(3.4, 1.8, (x_in - 1.8, 0, SW_Z))
    pad = Manifold.batch_hull([cyl_x(9, 0.01, (GRIP_TOP[0] / 2 + 0.6, 0, SW_Z - 2)),
                               cyl_x(13, 0.01, (GRIP_TOP[0] / 2 - 0.4, 0, SW_Z - 2))])
    h += to_world(nub + pad)

    # ---- держатель кнопки 6×6: вставляется сверху, толкатель смотрит на выступ ----
    x_face = x_in - 1.8 - 0.3 - SW_DEPTH            # тыльная сторона кнопки
    holder = box(2.0, CAV[1] + 1, 18, (x_face - 2.0, -CAV[1] / 2 - 0.5, SW_Z - 9))
    holder -= box(3, 1.4, 12, (x_face - 2.5, 3.25 - 0.7, SW_Z - 4))      # пазы под ножки (открыты сверху)
    holder -= box(3, 1.4, 12, (x_face - 2.5, -3.25 - 0.7, SW_Z - 4))
    for s in (1, -1):                                                       # направляющие по бокам
        holder += box(3.4, 1.6, 12, (x_face, s * (SW / 2 + TOL) + (0 if s > 0 else -1.6), SW_Z - 6))
    holder += box(2.5, SW + 2 * TOL, 1.6, (x_face, -SW / 2 - TOL, SW_Z - SW / 2 - TOL - 1.6))  # упор снизу
    h += to_world(holder)

    # ---- защёлки к дну корпуса ----
    for tx in TAB_XS:
        for s in (1, -1):
            tab = box(TAB_L, TAB_T, FLOOR + 1.8, (-TAB_L / 2, -TAB_T / 2, 0))
            tab += wedge_hook(TAB_L, HOOK, 1.7, 0.01).translate([0, TAB_T / 2, FLOOR + 0.1])
            tab = tab.translate([HANDLE_X + tx, TAB_Y, 0])
            h += tab if s > 0 else tab.mirror([0, 1, 0])

    # ---- окна под защёлки заглушки внизу ----
    for s in (1, -1):
        h -= to_world(cbox(8.6, 12, 2.0, (0, s * (CAV[1] / 2 + 3), -GRIP_LEN + 3.2)))
    return h


def make_cap():
    """Заглушка в системе рукоятки: пластина ниже -GRIP_LEN и пробка внутрь полости."""
    bot = rrect(GRIP_BOT[0] - 2, GRIP_BOT[1] - 2, 11)
    cap = rounded_solid(bot, -GRIP_LEN - 2.4, 2.4, r_bot=1.2)
    ring = rrect(CAV[0] - 2 * TOL, CAV[1] - 2 * TOL, 4) - rrect(CAV[0] - 2 * TOL - 3.2, CAV[1] - 2 * TOL - 3.2, 2.5)
    plug = ring.extrude(7.0).translate([0, 0, -GRIP_LEN])
    for s in (1, -1):
        # прорези, чтобы стенка пробки с зацепом пружинила
        for dx in (-4.6, 4.6):
            plug -= cbox(1.0, 6, 6.0, (dx, s * (CAV[1] / 2 - 1), -GRIP_LEN + 1.5))
        hook = wedge_hook(8.0, 0.9, 1.6, 0.01).mirror([0, 0, 1]).translate([0, 0, 1.6])
        hook = hook.translate([0, CAV[1] / 2 - TOL - 0.01, -GRIP_LEN + 3.4])
        plug += hook if s > 0 else hook.mirror([0, 1, 0])
    cap += plug
    # петля для темляка сзади
    loop = cbox(10, 8, 5, (-GRIP_BOT[0] / 2 + 7, 0, -GRIP_LEN - 7.0)) - cyl_y(4.0, 12, (-GRIP_BOT[0] / 2 + 7, -6, -GRIP_LEN - 4.6))
    cap += loop
    return cap


# ===================== экспорт =====================
def to_trimesh(m: Manifold) -> trimesh.Trimesh:
    mesh = m.to_mesh()
    return trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3],
                           faces=np.asarray(mesh.tri_verts), process=False)


def component_models():
    """Макеты плат для просмотрщика (в мировых координатах)."""
    comps = []
    def add(name, m, color, group="body"):
        comps.append((name, m, color, group))
    add("rc522", box(RC522_T, RC522_W, RC522_H, (SLOT_X + TOL / 2, -RC522_W / 2, FLOOR + 1.0)), "#1f6feb")
    add("perf", box(PERF_L, PERF_W, PERF_T, (PERF_X0 + TOL, -PERF_W / 2, PERF_Z)), "#2da44e")
    add("esp32", box(52, 28.5, 5.0, (PERF_X0 - 1, -PERF_W / 2 + 0.5, PERF_Z + PERF_T + 2.5)), "#222222")
    add("tp4056", box(26, 17, 3.5, (PERF_X0 - 1, -PERF_W / 2 + 28.5, PERF_Z + PERF_T)), "#d29922")
    add("mt3608", box(36, 17, 6, (PERF_X0 + 30, -PERF_W / 2 + 28.5, PERF_Z + PERF_T)), "#8250df")
    for dy, c in ((-9, "#ff5f56"), (0, "#2da44e"), (9, "#f2cc60")):
        add(f"led{dy}", lid_to_world(cyl(LED_D, 8.6, (lx(16), dy, -6.2))), c, "lid")
    add("buzzer", lid_to_world(cyl(BUZZER_D, BUZZER_H, (lx(36), 0, -BUZZER_H))), "#30363d", "lid")
    x_face = CAV[0] / 2 - 1.8 - 0.3 - SW_DEPTH
    add("button", to_world(box(3.5, SW, SW, (x_face, -SW / 2, SW_Z - SW / 2))
                           + cyl_x(3.4, 1.5, (x_face + 3.5, 0, SW_Z))), "#57606a", "handle")
    add("holder18650", to_world(box(HOLDER_H, HOLDER_W, HOLDER_L,
                                    (-HOLDER_H / 2, -HOLDER_W / 2, -GRIP_LEN + 1.0))), "#cf222e", "handle")
    return comps


def main():
    out = Path(__file__).parent / "stl"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.stl"):
        old.unlink()
    body, lid, handle = make_body(), make_lid(), make_handle()
    cap_local = make_cap()
    cap = to_world(cap_local)

    # Печать: корпус как есть; крышка лицом на стол; рукоятка вертикально, заглушкой вниз; заглушка плашмя
    prints = {
        "body": body,
        "lid": lid.rotate([180, 0, 0]),
        "handle": handle.translate([-HANDLE_X, 0, PLATE[2]]).rotate([0, GRIP_ANGLE, 0]),
        "cap": cap_local.rotate([180, 0, 0]),
    }
    for name, m in prints.items():
        tm = to_trimesh(m)
        tm.apply_translation(-tm.bounds[0])
        tm.export(out / f"{name}.stl")
        e = tm.bounds[1] - tm.bounds[0]
        print(f"{name:7s} {e[0]:6.1f} × {e[1]:6.1f} × {e[2]:6.1f} мм  watertight={tm.is_watertight}  "
              f"объём={tm.volume / 1000:5.1f} см³  genus={m.genus()}")

    # Для просмотрщика: детали в сборке и макеты компонентов
    model = {"body": (body, "#a8bccd", "body"), "lid": (lid_to_world(lid), "#c9d6df", "lid"),
             "handle": (handle, "#8fa6ba", "handle"), "cap": (cap, "#6f8aa3", "cap")}
    parts = []
    for name, (m, color, group) in model.items():
        to_trimesh(m).export(out / f"{name}_model.stl")
        parts.append({"file": f"stl/{name}_model.stl", "color": color, "group": group, "shell": True})
    for name, m, color, group in component_models():
        to_trimesh(m).export(out / f"c_{name}.stl")
        parts.append({"file": f"stl/c_{name}.stl", "color": color, "group": group, "shell": False})
    (out / "params.json").write_text(json.dumps(
        {"BODY_L": BODY_L, "BODY_H": BODY_H, "parts": parts}, indent=1))
    print(f"Корпус {BODY_L:.1f} × {2 * WF_OUT:.1f} (хвост {2 * WR_OUT:.1f}), высота {H_FRONT:.0f} спереди / {H_REAR:.0f} сзади, наклон {TILT:.1f}°, "
          f"рукоятка {GRIP_LEN:.0f} мм под {GRIP_ANGLE:.0f}°")


if __name__ == "__main__":
    main()

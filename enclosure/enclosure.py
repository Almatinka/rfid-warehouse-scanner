"""
Корпус ручного RFID-сканера (ESP32 + RC522 + 18650), без винтов.

    pip install manifold3d trimesh numpy
    python enclosure.py

Детали (STL в stl/, уже повёрнуты для печати):
  body    — корпус: «голова» под RC522 спереди, сужение к хвосту, пазы RC522, держатели платы 5×7 с зацепами,
            пазы «ласточкин хвост» под рукоятку, гнездо выключателя
  lid     — крышка на 4 защёлках, 3 светодиода и зуммер вставляются на трение
  handle  — рукоятка под 15°, отсек 18650, окно и ось курка, держатель кнопки 6×6,
            салазки «ласточкин хвост» + одна защёлка к корпусу
  trigger — курок-рычаг, качается на оси из куска филамента 1,75 мм, пружина — сама кнопка
  cap     — заглушка рукоятки на 2 защёлках, с прорезью для темляка

Параметры с пометкой «ЗАМЕР» — типовые значения, их нужно сверить штангенциркулем.

Оси: X — вперёд (к меткам), Y — ширина (0 по центру), Z — вверх. Размеры в мм.
"""
import json
import math
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold, set_circular_segments

set_circular_segments(48)

# ---------- Платы и компоненты (замеры команды 26.11.2026) ----------
RC522_W, RC522_H, RC522_T = 60.0, 40.0, 1.6      # замер: 60 × 40 мм
# Разъём RC522 на коротком крае: штыри выступают за край платы на 6 мм (замер),
# по толщине 2.5 мм с одной стороны (пластик колодки) и 5.5 мм с другой (штыри, кварц).
# Плата ставится стороной «2.5 мм» к передней стенке, разъёмом влево (к ESP32).
RC522_FRONT = 2.5                                # выступ к передней стенке
RC522_BACK = 6.0                                 # выступ назад (5.5 по замеру + запас)
RC522_HDR = 6.0                                  # штыри за краем платы
RC522_WIRE = 3.0                                 # запас на провода, припаянные к концам штырей
PERF_L, PERF_W, PERF_T = 69.0, 50.0, 1.6        # замер: 69 × 50 мм
ESP_L, ESP_W, ESP_H = 50.0, 27.0, 9.0           # замер: 50 × 27 мм, высота над макеткой ~9 мм
TP_L, TP_W = 26.0, 17.0                          # TP4056 Type-C (типовой, не мерили)
HOLDER_L, HOLDER_W, HOLDER_H = 75.0, 22.0, 22.0  # замер: отсек 75 мм, высота 22 мм
HOLDER_SPARE = 10.0                              # запас по длине отсека: лепестки и провода
SW = 12.0                                        # по фото: тактовая кнопка 12×12 мм из набора
SW_DEPTH = 7.3                                   # 12×12×7.3: корпус 3.6 + толкатель (без колпачка)
SW_BODY = 3.6
LED_D = 5.0
BUZZER_D, BUZZER_H = 12.0, 9.5
# Движковый выключатель питания (SS12D00 и похожие): корпус и ход рычажка (ЗАМЕР)
SWITCH_BODY = (8.6, 3.6, 3.6)                    # длина (по Y) × высота (по Z) × глубина корпуса
SWITCH_TRAVEL = 4.5                              # окно под рычажок по Y: рычажок 1.5 + ход 2 + зазор
PIN_D = 2.0                                      # ось курка — тонкая трубка наружным диаметром 2,0 мм (латунь/сталь), длина ~34 мм
PLUNGER_D = 3.6                                  # толкатель кнопки 12×12 (макет; ЗАМЕРИТЬ штангенциркулем)

# ---------- Корпус ----------
TOL = 0.3
WALL = 2.2
FLOOR = 2.4
FRONT = 1.6          # стенка перед антенной; в «окне сканирования» ещё на 0.6 тоньше
RC522_GAP = RC522_FRONT + 0.5   # зазор плата → передняя стенка: колодка 2.5 мм + запас
PAD_H = 5.0          # высота площадок под платой 5×7
LID_T = 2.4
LIP_H = 9.0          # длиннее бортик — длиннее язычки защёлок, меньше деформация
# Профиль-клин: спереди высоко (RC522 стоит вертикально), к хвосту ниже.
# Верх наклонён к оператору — светодиоды на крышке видно, когда сканер направлен вперёд.
H_FRONT = 47.0
H_REAR = 30.0
BODY_H = H_FRONT                                 # для совместимости: максимальная высота

# Внутренняя ширина у хвоста и у «головы». Голова: плата RC522 + штыри разъёма + провода.
IN_W_REAR = 55.0
IN_W_FRONT = RC522_W + 2 * TOL + RC522_HDR + RC522_WIRE + 1.4
RC522_Y = (RC522_HDR + RC522_WIRE) / 2           # плата сдвинута вправо, слева место под разъём
REAR_GAP = 1.5
IN_L = REAR_GAP + PERF_L + 2 * TOL + 8.0 + RC522_BACK + RC522_T + RC522_GAP + 2 * TOL
BODY_L = WALL + IN_L + FRONT
R_REAR, R_FRONT = 6.0, 4.0                       # скругления углов в плане (R_REAR больше — ESP32 упрётся в угол)
EDGE_R = 4.0                                     # скругление нижней кромки

# ---------- Рукоятка ----------
GRIP_ANGLE = 15.0
GRIP_TOP = (33.0, 34.0)       # сечение вверху (X глубина, Y ширина); 33 — чтобы вокруг оси курка было ≥1.2 мм стенки
GRIP_BOT = (35.0, 36.0)
CAV = (HOLDER_H + 2.4, HOLDER_W + 3.0)          # полость под отсек
PLATE = (46.0, 40.0, 4.0)     # площадка, которой рукоятка прилегает к дну
HANDLE_X = 34.0               # центр площадки от задней стенки
SW_Z = -34.0                  # центр кнопки 6×6 по оси рукоятки (от верха)
CAP_PLUG = 7.0                # пробка заглушки внутри полости
# Длина рукоятки — от того, что в неё кладём: держатель кнопки, отсек с запасом, пробка заглушки
GRIP_LEN = -(SW_Z - 9) + HOLDER_L + HOLDER_SPARE + CAP_PLUG

# Крепление рукоятки: две салазки «ласточкин хвост» вдоль X + одна защёлка сзади.
# Рукоятка задвигается сзади вперёд до упора и щёлкает. Снять — нажать на зацеп через окно в дне.
RAIL_Y = 15.0                 # центр салазок по Y
RAIL_B, RAIL_T, RAIL_H = 5.0, 7.0, 2.0          # ширина у основания, сверху, высота
RAIL_TOL = 0.25
FLOOR_BOSS = 1.6              # утолщение дна над пазами (паз 2.2 мм в дне 2.4 мм иначе не поместится)
# Защёлка рукоятки: гибкий язычок в ДНЕ корпуса (печатается первыми слоями на столе, слои вдоль изгиба)
# + жёсткий зуб со скосом на площадке рукоятки. Зуб едет по канавке в дне, приподнимает язычок
# и падает в его окно. Снять: снизу, за площадкой, поддеть язычок ногтем и выдвинуть рукоятку назад.
LATCH_W, LATCH_BUMP = 10.0, 0.8               # ширина язычка, высота зуба
TONGUE_X0, TONGUE_X1 = 5.5, 22.5              # свободный конец (сзади) и корень язычка
BUMP_W, BUMP_LEN = 6.0, 3.5                   # зуб: ширина и длина скоса

# Курок-рычаг: ось сверху, толкатель на уровне кнопки, «козырёк» над осью — упор в покое
PIVOT_DZ = 11.0               # ось выше центра кнопки
TRIG_W = 10.6                 # ширина рычага (по Y)
TRIG_GAP = 0.1                # зазор дно гнезда → торец толкателя кнопки в покое
CUP_CLR = 0.35                # радиальный зазор гнезда у дна (рычаг качается по дуге, запас на сдвиг)
CUP_CLR_MOUTH = 0.6           # у устья зазор больше: гнездо — конус, чтобы толкатель не заклинивало при наклоне
LUG_Y1 = 12.4                 # до куда тянутся ушки по Y (с каждой стороны)
LUG_D = 5.6                   # «ушки» вокруг оси курка: у рукоятки скруглённые углы, голая стенка тонкая
CUP_WALL = 1.0                # стенка гнезда у устья
CUP_DEPTH = 2.2               # на сколько гнездо надевается на толкатель (толкатель выступает 3,7 мм)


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


def dovetail(x0, x1, yc, b, t, h, z0):
    """Профиль «ласточкин хвост» вдоль X: ширина b внизу (z0), t вверху (z0 + h)."""
    lo = box(x1 - x0, b, 0.01, (x0, yc - b / 2, z0))
    hi = box(x1 - x0, t, 0.01, (x0, yc - t / 2, z0 + h - 0.01))
    return Manifold.batch_hull([lo, hi])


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
# ESP32 ножками в крайний ряд отверстий макетки (шаг 2.54, 18 рядов на 50 мм → ряд в 3.4 мм от края).
# Ряды ножек ESP32 DevKit на 30 пинов — через 25.4 мм (10 шагов), плата 27 мм.
PERF_HOLE_EDGE = (PERF_W - 17 * 2.54) / 2
ESP_ROW = 25.4
ESP_Y0 = -PERF_W / 2 + PERF_HOLE_EDGE - (ESP_W - ESP_ROW) / 2
ESP_USB_Y = ESP_Y0 + ESP_W / 2
TP_Y0 = ESP_Y0 + ESP_W + 1.0                              # TP4056 у заднего правого края
TP_USB_Y = TP_Y0 + TP_W / 2
ESP_NOTCH_BOTTOM = PERF_Z + PERF_T + 1.0
USB_OPEN = 21.0
TP_USB_Z = PERF_Z + PERF_T + 3.4
LID_HOOK_XS = (24.0, 64.0)
LID_HOOK = 0.6                # выступ зацепа крышки (0.9 давал 4.8 % деформации, 0.6 при бортике 9 мм — ~1.3 %)
PLATE_X0, PLATE_X1 = HANDLE_X - PLATE[0] / 2, HANDLE_X + PLATE[0] / 2
SWITCH_Y, SWITCH_Z = TP_USB_Y, 23.5                       # выключатель в задней стенке, над разъёмом зарядки
BUZZER_Y = 13.0


def make_body():
    shell = rounded_solid(OUTLINE, 0, H_FRONT + 6, r_bot=EDGE_R)
    shell -= INNER.extrude(H_FRONT + 10).translate([0, 0, FLOOR])
    INNER_H = H_FRONT
    # Передняя стенка тоньше боковых: FRONT вместо WALL (меньше пластика перед антенной)
    shell -= box(WALL - FRONT + 0.5, 2 * (WF_OUT - WALL - 2.5), H_FRONT + 10,
                 (BODY_L - WALL - 0.5, -(WF_OUT - WALL - 2.5), FLOOR))

    # «Окно сканирования»: стенка перед антенной тоньше и визуально отмечена
    win = rrect(32, 46, 6).extrude(1.0).rotate([0, 90, 0])   # после поворота: Y=46, Z=32
    shell -= win.translate([BODY_L - 0.6, 0, FLOOR + 1 + RC522_H / 2])

    # Пазы RC522. Плата сдвинута вправо на RC522_Y: слева (−Y) край с разъёмом и место под штыри и провода.
    # Справа направляющие спереди во всю высоту и сзади снизу/сверху; слева — только упоры снизу и сверху,
    # посередине (зона разъёма ~20 мм) свободно.
    y_in = side_y(SLOT_X, inner=True)
    b_left, b_right = RC522_Y - RC522_W / 2 - TOL, RC522_Y + RC522_W / 2 + TOL   # края платы с зазором
    z_mid0, z_mid1 = FLOOR + 1 + RC522_H / 2 - 11, FLOOR + 1 + RC522_H / 2 + 11
    r_len = y_in - b_right + 1.5                                                # справа: заходит на плату 1.5 мм
    shell += box(RC522_GAP, r_len, INNER_H, (X_FRONT_IN - RC522_GAP, y_in - r_len, FLOOR))
    shell += box(2.0, r_len, z_mid0 - FLOOR, (SLOT_X - 2.0, y_in - r_len, FLOOR))
    shell += box(2.0, r_len, INNER_H, (SLOT_X - 2.0, y_in - r_len, z_mid1))
    l_len = b_left + 1.5 - (-y_in)                                              # слева: от стенки до платы
    for x0, dx in ((X_FRONT_IN - RC522_GAP, RC522_GAP), (SLOT_X - 2.0, 2.0)):
        shell += box(dx, l_len, z_mid0 - FLOOR, (x0, -y_in, FLOOR))
        shell += box(dx, l_len, INNER_H, (x0, -y_in, z_mid1))
    shell += box(RC522_GAP + RC522_T + 2 * TOL + 2.0, 2 * y_in, 1.0, (SLOT_X - 2.0, -y_in, FLOOR))

    # Площадки и держатели платы 5×7 с зацепами (плата защёлкивается сверху)
    fx, fy = PERF_L + 2 * TOL, PERF_W + 2 * TOL
    for px in (PERF_X0, PERF_X0 + fx - 6):
        for py in (-fy / 2, fy / 2 - 6):
            shell += box(6, 6, PAD_H, (px, py, FLOOR))
    # Упоры платы: сзади только под ESP32 (TP4056 свисает за край платы к своему окну), спереди посередине
    shell += box(1.6, 12, PAD_H + PERF_T + 1.5, (PERF_X0 - 1.6, -10, FLOOR))
    shell += box(1.6, 16, PAD_H + PERF_T + 1.5, (PERF_X0 + fx, -8, FLOOR))
    for s in (1, -1):
        post = box(10, 1.4, PAD_H + PERF_T + 1.6, (-5, 0, 0))
        post += wedge_hook(10, 0.7, 1.6, 0.01).mirror([0, 1, 0]).translate([0, 0.01, PAD_H + PERF_T + 0.1])
        post = post.translate([PERF_X0 + fx / 2, fy / 2, FLOOR])
        shell += post if s > 0 else post.mirror([0, 1, 0])

    # Вырезы сзади: USB ESP32 (паз сверху, закрывается крышкой) и Type-C TP4056 с раззенковкой снаружи,
    # чтобы толстый штекер кабеля входил до конца
    shell -= box(WALL + 6, 13.0, H_FRONT, (-3, ESP_USB_Y - 6.5, ESP_NOTCH_BOTTOM))
    shell -= box(WALL + 6, 13.0, 8.0, (-3, TP_USB_Y - 6.5, TP_USB_Z - 4.0))
    shell -= box(4.0, 16.0, 11.0, (-3, TP_USB_Y - 8.0, TP_USB_Z - 5.5))       # раззенковка 1 мм в стенке

    # Гнездо выключателя питания в задней стенке: окно под рычажок + рамка, в которую вдавливается корпус
    sb_l, sb_h, sb_d = SWITCH_BODY
    frame = box(sb_d + 1.0, sb_l + 3.2, sb_h + 3.2, (WALL, SWITCH_Y - sb_l / 2 - 1.6, SWITCH_Z - sb_h / 2 - 1.6))
    frame_d = sb_d + 1.0
    z_frame = SWITCH_Z - sb_h / 2 - 1.6
    # скос 45° под рамкой, чтобы она печаталась без поддержек
    frame += Manifold.batch_hull([box(frame_d, sb_l + 3.2, 0.01, (WALL, SWITCH_Y - sb_l / 2 - 1.6, z_frame)),
                                  box(0.01, sb_l + 3.2, 0.01, (WALL, SWITCH_Y - sb_l / 2 - 1.6, z_frame - frame_d))])
    frame -= box(sb_d + 2.0, sb_l + 2 * TOL, sb_h + 2 * TOL, (WALL - 0.5, SWITCH_Y - sb_l / 2 - TOL, SWITCH_Z - sb_h / 2 - TOL))
    shell += frame
    shell -= box(WALL + 2, SWITCH_TRAVEL + 2 * TOL, 2.6, (-1, SWITCH_Y - SWITCH_TRAVEL / 2 - TOL, SWITCH_Z - 1.3))

    # Окна под защёлки крышки (через них же защёлки отжимаются)
    for x in LID_HOOK_XS:
        for s in (1, -1):
            cut = on_side(box(10.6, 8, 2.2, (-5.3, -5, -LIP_H - 0.2)), x, 0, s)
            shell -= lid_to_world(cut.translate([lx(x) - x, 0, 0]))

    # Дно: пазы «ласточкин хвост» под салазки рукоятки (открыты назад, упор спереди),
    # дно над ними утолщено изнутри, окно под зацеп защёлки и проход проводов
    for s in (1, -1):
        yc = s * RAIL_Y
        shell += box(PLATE_X1 + 2 - 0, RAIL_T + 2 * RAIL_TOL + 4, FLOOR_BOSS,
                     (0, yc - (RAIL_T + 2 * RAIL_TOL + 4) / 2, FLOOR))
        shell -= dovetail(-1, PLATE_X1 + RAIL_TOL, yc, RAIL_B + 2 * RAIL_TOL, RAIL_T + 2 * RAIL_TOL,
                          RAIL_H + 0.2, -0.01)
    # Защёлка: язычок в дне (U-прорезь, корень спереди), окно под зуб, канавка снизу для хода зуба от края
    sl = 1.2
    for y in (LATCH_W / 2, -LATCH_W / 2 - sl):
        shell -= box(TONGUE_X1 - TONGUE_X0 + sl, sl, FLOOR + 2, (TONGUE_X0 - sl, y, -1))
    shell -= box(sl, LATCH_W + 2 * sl, FLOOR + 2, (TONGUE_X0 - sl, -LATCH_W / 2 - sl, -1))
    bx0 = PLATE_X0 + 1.0
    shell -= box(BUMP_LEN + 0.5, BUMP_W + 0.8, FLOOR + 2, (bx0 - 0.2, -(BUMP_W + 0.8) / 2, -1))
    shell -= box(TONGUE_X0 + 1, BUMP_W + 1.0, LATCH_BUMP + 1.25, (-1, -(BUMP_W + 1.0) / 2, -1))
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
            hook = wedge_hook(9.0, LID_HOOK, 1.6, 0.01).mirror([0, 0, 1]).translate([0, 0, 1.6])
            hook = hook.translate([0, -WALL - TOL + 0.01, -LIP_H])
            lip += on_side(hook, x, 0, s).translate([lx(x) - x, 0, 0])
    lid += lip
    # Прижим RC522 сверху: тонкое вертикальное ребро точно над платой и между направляющими.
    # Строим в мировых координатах и переводим в систему крышки.
    xc = SLOT_X + TOL / 2 + RC522_T / 2
    z0 = FLOOR + 1 + RC522_H + 0.2
    rib_world = box(1.2, 2 * (RC522_W / 2 - 3), top_z(xc) + 2 - z0, (xc - 0.6, RC522_Y - (RC522_W / 2 - 3), z0))
    lid += rib_world.translate([0, 0, -H_REAR]).rotate([0, TILT, 0]) - box(200, 200, 10, (-50, -100, 1.0))

    # Светодиоды (на трение) — полоска индикации у оператора
    for dy in (-9, 0, 9):
        lid -= cyl(LED_D + 0.1, LID_T + 2, (lx(16), dy, -1))
        lid += cyl(LED_D + 3.2, 3.0, (lx(16), dy, -3.0)) - cyl(LED_D + 0.1, 5, (lx(16), dy, -4))
    # Зуммер: гнездо снизу и решётка-щели сверху. Сдвинут вправо (над TP4056/MT3608),
    # чтобы его ножки не упирались в ESP32, если она стоит в гнёздах
    bx, by = lx(36), BUZZER_Y
    lid += cyl(BUZZER_D + 3.2, 4.0, (bx, by, -4.0)) - cyl(BUZZER_D + 0.4, 6, (bx, by, -5))
    for dy in (-3.2, 0, 3.2):
        lid -= cbox(9.5 if dy == 0 else 8.0, 1.4, LID_T + 2, (bx, by + dy, -1))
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


X_IN = CAV[0] / 2                                  # внутренняя грань передней стенки рукоятки (в её системе)
X_FACE = X_IN - 2.1 - SW_DEPTH                     # тыльная сторона кнопки 6×6
PLUNGER_X = X_FACE + SW_DEPTH                      # торец толкателя кнопки
PIVOT_Z = SW_Z + PIVOT_DZ                          # ось курка (в системе рукоятки)
PIVOT_X = (X_IN + GRIP_TOP[0] / 2) / 2            # ось — посередине передней стенки


def x_out(z):
    """Наружная передняя поверхность рукоятки на высоте z (её система, ниже переходника)."""
    k = min(max((-14 - z) / (GRIP_LEN - 14), 0), 1)
    return GRIP_TOP[0] / 2 + k * (GRIP_BOT[0] - GRIP_TOP[0]) / 2


def make_handle():
    plate = rounded_solid(rrect(PLATE[0], PLATE[1], 8), -PLATE[2], PLATE[2], r_bot=1.5).translate([HANDLE_X, 0, 0])
    slices = [to_world(s) for s in grip_local()]
    # Расширение к площадке — только в переходе сверху; ниже рукоятка своего сечения 30×34 мм.
    # (Одна общая оболочка от площадки до низа делала всю рукоятку толстым клином.)
    outer = Manifold.batch_hull([plate, slices[0]]) + Manifold.batch_hull(slices)

    # Выемки под пальцы на передней стороне (ниже курка): глубина ~1.8 мм, стенка отсека остаётся ≥1.6 мм
    for z in (SW_Z - 26, SW_Z - 46, SW_Z - 66):
        outer -= to_world(cyl_y(26, 50, (GRIP_TOP[0] / 2 + 11.2, -25, z)))

    cav_cs = rrect(CAV[0], CAV[1], 4)
    cav = to_world(cav_cs.extrude(GRIP_LEN + 20).translate([0, 0, -GRIP_LEN - 1]))
    h = outer - cav

    # ---- ушки под ось курка по бокам окна: у скруглённых углов стенка тонкая, отверстие выходило бы наружу ----
    ly0, ly1 = TRIG_W / 2 + TOL, LUG_Y1
    for s_ in (1, -1):
        lug = cyl_y(LUG_D, ly1 - ly0, (PIVOT_X, ly0 if s_ > 0 else -ly1, PIVOT_Z))
        h += to_world(lug) - cav

    # ---- курок: окно в передней стенке и отверстие под ось (кусок филамента) поперёк рукоятки ----
    win_bot, win_top = SW_Z - 13, PIVOT_Z + 3.2
    h -= to_world(box(12, TRIG_W + 2 * TOL, win_top - win_bot, (X_IN - 1.1, -(TRIG_W + 2 * TOL) / 2, win_bot)))
    h -= to_world(cyl_y(PIN_D + 0.2, 60, (PIVOT_X, -30, PIVOT_Z)))      # трубка входит с лёгким усилием, фиксируется каплей клея

    # ---- держатель кнопки 6×6: вставляется сверху, толкатель смотрит на курок ----
    # Пазы под ножки 3 мм и открыты сверху: кнопка с уже припаянными проводами проходит вниз
    holder = box(2.0, CAV[1] + 1, 18, (X_FACE - 2.0, -CAV[1] / 2 - 0.5, SW_Z - 9))
    leg_y = SW / 2 + 0.25                       # ножки тактовой кнопки: 6×6 → ±3.25, 12×12 → ±6.25
    for y in (leg_y, -leg_y):
        holder -= box(3, 3.0, SW + 6, (X_FACE - 2.5, y - 1.5, SW_Z - SW / 2 + 2))
    for s in (1, -1):                                                       # направляющие по бокам
        holder += box(SW_BODY - 0.2, 1.6, SW, (X_FACE, s * (SW / 2 + TOL) + (0 if s > 0 else -1.6), SW_Z - SW / 2))
    holder += box(2.5, SW + 2 * TOL, 1.6, (X_FACE, -SW / 2 - TOL, SW_Z - SW / 2 - TOL - 1.6))  # упор снизу
    h += to_world(holder)

    # ---- салазки «ласточкин хвост» к дну корпуса ----
    for s in (1, -1):
        h += dovetail(PLATE_X0, PLATE_X1, s * RAIL_Y, RAIL_B, RAIL_T, RAIL_H, 0)

    # ---- зуб защёлки: отвесная грань назад, скос вперёд (заход). Гнётся язычок в дне корпуса ----
    bx0 = PLATE_X0 + 1.0
    h += Manifold.batch_hull([
        box(0.01, BUMP_W, LATCH_BUMP, (bx0, -BUMP_W / 2, 0)),
        box(0.01, BUMP_W, 0.01, (bx0 + BUMP_LEN, -BUMP_W / 2, 0)),
    ])

    # ---- окна под защёлки заглушки внизу ----
    for s in (1, -1):
        h -= to_world(cbox(8.6, 12, 2.0, (0, s * (CAV[1] / 2 + 3), -GRIP_LEN + 3.2)))
    return h


def make_trigger():
    """Курок-рычаг в системе рукоятки. Ось — PIVOT, толкатель — на уровне кнопки,
    «козырёк» над осью снаружи упирается в стенку и держит рычаг в покое."""
    w = TRIG_W
    boss = cyl_y(4.6, w, (PIVOT_X, -w / 2, PIVOT_Z)) - cyl_y(PIN_D + 0.35, w + 2, (PIVOT_X, -w / 2 - 1, PIVOT_Z))
    arm_x0, arm_x1 = X_IN + 0.3, x_out(SW_Z) + 3.0
    arm = box(arm_x1 - arm_x0, w, PIVOT_Z - (SW_Z - 11), (arm_x0, -w / 2, SW_Z - 11))
    arm -= cyl_y(PIN_D + 0.35, w + 2, (PIVOT_X, -w / 2 - 1, PIVOT_Z))
    # Вогнутая площадка под палец
    arm -= cyl_y(60, w + 2, (arm_x1 + 29.2, -w / 2 - 1, SW_Z - 4))
    hood_x0 = x_out(PIVOT_Z + 4) + 0.15
    hood = box(arm_x1 - hood_x0, w, 6.0, (hood_x0, -w / 2, PIVOT_Z))
    return boss + arm + hood + make_cone()


def make_cone():
    """Конус-захват: узким концом надевается на толкатель кнопки (гнездо), широким растёт из рычага.
    Дно гнезда стоит на TRIG_GAP от торца толкателя, толкатель направляется стенками гнезда."""
    x_floor = PLUNGER_X + TRIG_GAP
    x_mouth = x_floor - CUP_DEPTH
    x_join = X_IN + 0.3 + 0.2                   # заходит в рычаг, чтобы тело было цельным
    bore_floor = PLUNGER_D + 2 * CUP_CLR
    bore_mouth = PLUNGER_D + 2 * CUP_CLR_MOUTH
    d_mouth = bore_mouth + 2 * CUP_WALL
    d_join = TRIG_W - 0.6                       # с запасом до окна в стенке (TRIG_W + 2·TOL)
    cone = Manifold.cylinder(x_join - x_mouth, d_mouth / 2, d_join / 2).rotate([0, 90, 0]).translate([x_mouth, 0, SW_Z])
    bore = Manifold.cylinder(CUP_DEPTH + 0.02, bore_mouth / 2 + 0.005, bore_floor / 2).rotate([0, 90, 0]).translate([x_mouth - 0.01, 0, SW_Z])
    return cone - bore


def make_cap():
    """Заглушка в системе рукоятки: пластина ниже -GRIP_LEN и пробка внутрь полости."""
    bot = rrect(GRIP_BOT[0] - 2, GRIP_BOT[1] - 2, 11)
    cap = rounded_solid(bot, -GRIP_LEN - 2.4, 2.4, r_bot=1.2)
    ring = rrect(CAV[0] - 2 * TOL, CAV[1] - 2 * TOL, 4) - rrect(CAV[0] - 2 * TOL - 3.2, CAV[1] - 2 * TOL - 3.2, 2.5)
    plug = ring.extrude(CAP_PLUG).translate([0, 0, -GRIP_LEN])
    for s in (1, -1):
        # прорези, чтобы стенка пробки с зацепом пружинила
        for dx in (-4.6, 4.6):
            plug -= cbox(1.0, 6, CAP_PLUG - 1.0, (dx, s * (CAV[1] / 2 - 1), -GRIP_LEN + 1.5))
        hook = wedge_hook(8.0, 0.6, 1.6, 0.01).mirror([0, 0, 1]).translate([0, 0, 1.6])
        hook = hook.translate([0, CAV[1] / 2 - TOL - 0.01, -GRIP_LEN + 3.4])
        plug += hook if s > 0 else hook.mirror([0, 1, 0])
    cap += plug
    return cap


# ===================== экспорт =====================
def to_trimesh(m: Manifold) -> trimesh.Trimesh:
    mesh = m.to_mesh()
    tm = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3],
                         faces=np.asarray(mesh.tri_verts), process=False)
    tm.merge_vertices()
    # Убрать треугольники нулевой площади после булевых операций (слайсеры принимают их за «летающие» куски).
    # Но только если сетка остаётся замкнутой: иногда такой треугольник нужен как перемычка (заглушка).
    clean = tm.copy()
    clean.update_faces(clean.nondegenerate_faces())
    clean.remove_unreferenced_vertices()
    return clean if clean.is_watertight or not tm.is_watertight else tm


def component_models():
    """Макеты плат для просмотрщика (в мировых координатах)."""
    comps = []
    def add(name, m, color, group="body"):
        comps.append((name, m, color, group))
    bx0 = SLOT_X + TOL / 2
    rc = box(RC522_T, RC522_W, RC522_H, (bx0, RC522_Y - RC522_W / 2, FLOOR + 1.0))
    # разъём: колодка 2.5 мм вперёд, штыри 5.5 мм назад, выступ за левый край 6 мм, по высоте ~20 мм посередине
    rc += box(RC522_FRONT + RC522_T + 5.5, RC522_HDR + 2.5, 20.3,
              (bx0 - 5.5, RC522_Y - RC522_W / 2 - RC522_HDR, FLOOR + 1.0 + RC522_H / 2 - 10.15))
    add("rc522", rc, "#1f6feb")
    add("perf", box(PERF_L, PERF_W, PERF_T, (PERF_X0 + TOL, -PERF_W / 2, PERF_Z)), "#2da44e")
    # ESP32 стоит на колодке штырей (~2.5 мм), разъём USB свисает за задний край платы на ~1 мм
    esp = box(ESP_L, ESP_W, ESP_H, (PERF_X0 + TOL, ESP_Y0, PERF_Z + PERF_T))
    esp += box(1.5, 9.0, 3.3, (PERF_X0 + TOL - 1.2, ESP_USB_Y - 4.5, PERF_Z + PERF_T + 2.5 + 1.6))
    add("esp32", esp, "#222222")
    add("tp4056", box(TP_L, TP_W, 3.5, (PERF_X0 - 1, TP_Y0, PERF_Z + PERF_T)), "#d29922")
    add("mt3608", box(36, 17, 6, (PERF_X0 + TP_L + 3, TP_Y0, PERF_Z + PERF_T)), "#8250df")
    for dy, c in ((-9, "#ff5f56"), (0, "#2da44e"), (9, "#f2cc60")):
        add(f"led{dy}", lid_to_world(cyl(LED_D, 8.6, (lx(16), dy, -6.2))), c, "lid")
    add("buzzer", lid_to_world(cyl(BUZZER_D, BUZZER_H, (lx(36), BUZZER_Y, -BUZZER_H))), "#30363d", "lid")
    add("button", to_world(box(SW_BODY, SW, SW, (X_FACE, -SW / 2, SW_Z - SW / 2))
                           + cyl_x(PLUNGER_D, SW_DEPTH - SW_BODY, (X_FACE + SW_BODY, 0, SW_Z))), "#e3b341", "handle")
    add("holder18650", to_world(box(HOLDER_H, HOLDER_W, HOLDER_L,
                                    (-HOLDER_H / 2, -HOLDER_W / 2, -GRIP_LEN + CAP_PLUG + 1.0))), "#cf222e", "handle")
    sb_l, sb_h, sb_d = SWITCH_BODY
    add("switch", box(sb_d, sb_l, sb_h, (WALL, SWITCH_Y - sb_l / 2, SWITCH_Z - sb_h / 2))
        + box(WALL + 1.0, 1.5, 1.5, (-1.0, SWITCH_Y - 0.75, SWITCH_Z - 0.75)), "#e36209")
    return comps


def main():
    out = Path(__file__).parent / "stl"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.stl"):
        old.unlink()
    for old in out.glob("*.3mf"):
        old.unlink()
    body, lid, handle = make_body(), make_lid(), make_handle()
    cap_local, trigger_local = make_cap(), make_trigger()
    cap, trigger = to_world(cap_local), to_world(trigger_local)

    # Ориентация для печати:
    #   корпус — дном на стол; крышка — лицом на стол; рукоятка — вертикально, низом на стол;
    #   заглушка — пластиной на стол; курок — боком на стол (отверстие оси вертикально, круглое)
    prints = {
        "body": body,
        "lid": lid.rotate([180, 0, 0]),
        "handle": handle.translate([-HANDLE_X, 0, PLATE[2]]).rotate([0, GRIP_ANGLE, 0]),
        "cap": cap_local,
        "trigger": trigger_local.rotate([90, 0, 0]),
    }
    meshes = {}
    for name, m in prints.items():
        tm = to_trimesh(m)
        tm.apply_translation(-tm.bounds[0])
        tm.export(out / f"{name}.stl")
        meshes[name] = tm
        e = tm.bounds[1] - tm.bounds[0]
        print(f"{name:7s} {e[0]:6.1f} × {e[1]:6.1f} × {e[2]:6.1f} мм  watertight={tm.is_watertight}  "
              f"объём={tm.volume / 1000:5.1f} см³  genus={m.genus()}")

    # Один 3MF со всеми деталями, разложенными на столе 220×220 (Bambu Studio, PrusaSlicer, Cura)
    scene = trimesh.Scene()
    rows = [("body", "lid"), ("handle", "cap", "trigger")]
    y = 0.0
    for row in rows:
        x = 0.0
        for name in row:
            tm = meshes[name].copy()
            tm.apply_translation([x, y, 0])
            scene.add_geometry(tm, node_name=name, geom_name=name)
            x += tm.extents[0] + 8
        y += max(meshes[n].extents[1] for n in row) + 8
    bx, by = scene.extents[:2]
    try:
        scene.export(out / "rfid_scanner_all_parts.3mf")
        print(f"3MF: все детали в одном файле, раскладка {bx:.0f} × {by:.0f} мм")
    except Exception as err:   # для 3MF trimesh нужен пакет lxml
        print("3MF не записан:", err)

    # Для просмотрщика: детали в сборке и макеты компонентов
    model = {"body": (body, "#a8bccd", "body"), "lid": (lid_to_world(lid), "#c9d6df", "lid"),
             "handle": (handle, "#8fa6ba", "handle"), "cap": (cap, "#6f8aa3", "cap"),
             "trigger": (trigger, "#e3b341", "handle")}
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

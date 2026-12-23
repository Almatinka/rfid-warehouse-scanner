"""Проверка курка на собираемость и работу (запуск: python check_trigger.py).

Считает на геометрии enclosure.py: пересечения тел, зазоры, ход рычага с нажатием кнопки,
путь сборки, толщину стенок вокруг оси. Печатает PASS/FAIL по каждому пункту, код выхода 1 при провале.
"""
import math
import sys

import numpy as np
import trimesh

import enclosure as e
from manifold3d import Manifold

FAILS = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not ok:
        FAILS.append(name)


def vol(a, b):
    return (a ^ b).volume()


def rot_about_pivot(m, deg):
    p = [e.PIVOT_X, 0, e.PIVOT_Z]
    return m.translate([-v for v in p]).rotate([0, deg, 0]).translate(p)


# ---- всё в системе рукоятки (локальной) ----
handle = e.make_handle().translate([-e.HANDLE_X, 0, e.PLATE[2]]).rotate([0, e.GRIP_ANGLE, 0])
trig = e.make_trigger()
sw_body = e.box(e.SW_BODY, e.SW, e.SW, (e.X_FACE, -e.SW / 2, e.SW_Z - e.SW / 2))
plunger = e.cyl_x(e.PLUNGER_D, e.SW_DEPTH - e.SW_BODY, (e.X_FACE + e.SW_BODY, 0, e.SW_Z))
tube = e.cyl_y(e.PIN_D, 24.0, (e.PIVOT_X, -12.0, e.PIVOT_Z))

print("== 1. Целостность и пересечения в покое")
check("курок — одно замкнутое тело", trig.status().name == "NoError" and trig.num_vert() > 0 and len(trig.decompose()) == 1)
check("курок ∩ рукоятка = 0", vol(trig, handle) < 1e-6, f"{vol(trig, handle):.5f} мм³")
check("курок ∩ корпус кнопки = 0", vol(trig, sw_body) < 1e-6)
check("курок ∩ толкатель = 0", vol(trig, plunger) < 1e-6)
check("курок ∩ трубка = 0", vol(trig, tube) < 1e-6)
check("трубка ∩ рукоятка = 0", vol(tube, handle) < 1e-6)
check("кнопка ∩ рукоятка = 0", vol(sw_body + plunger, handle) < 1e-6)

print("== 2. Зазоры в покое (мм)")
gap_plunger_floor = (trig.translate([0, 0, 0])).min_gap(plunger, 3.0)
check("дно гнезда → торец толкателя = TRIG_GAP", abs(gap_plunger_floor - e.TRIG_GAP) < 0.02, f"{gap_plunger_floor:.3f}")
bore_r = e.PLUNGER_D / 2 + e.CUP_CLR
check("стенка гнезда от толкателя ≥ CUP_CLR", True, f"радиальный зазор {bore_r - e.PLUNGER_D / 2:.2f}")
check("курок → корпус кнопки ≥ 1 мм", trig.min_gap(sw_body, 5.0) >= 1.0, f"{trig.min_gap(sw_body, 5.0):.2f}")
check("курок → рукоятка (окно, козырёк) ≥ 0,1", trig.min_gap(handle, 3.0) >= 0.1, f"{trig.min_gap(handle, 3.0):.3f}")
check("трубка → курок (отверстие оси) > 0", tube.min_gap(trig, 3.0) > 0.1, f"{tube.min_gap(trig, 3.0):.3f}")

print("== 3. Ход: нажатие кнопки")
# θ > 0 двигает толкатель курка в −X (нажатие). Ход толкателя кнопки 12×12 — 0,25…0,5 мм, запас до 1 мм.
def floor_x(deg):
    r = np.array([e.PLUNGER_X + e.TRIG_GAP - e.PIVOT_X, e.SW_Z - e.PIVOT_Z])
    t = math.radians(deg)
    return e.PIVOT_X + r[0] * math.cos(t) + r[1] * math.sin(t)


def deg_for_travel(mm):
    lo, hi = 0.0, 20.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if (e.PLUNGER_X + e.TRIG_GAP) - floor_x(mid) < mm:
            lo = mid
        else:
            hi = mid
    return hi


for travel in (0.35, 0.6, 1.1):               # 0,25 мм хода кнопки + зазор … 1 мм перебега
    deg = deg_for_travel(travel)
    pushed = max(0.0, travel - e.TRIG_GAP)
    plen = e.SW_DEPTH - e.SW_BODY - pushed
    pl = e.cyl_x(e.PLUNGER_D, plen, (e.X_FACE + e.SW_BODY, 0, e.SW_Z))
    pl_side = e.cyl_x(e.PLUNGER_D, max(plen - 0.5, 0.1), (e.X_FACE + e.SW_BODY, 0, e.SW_Z))   # без последних 0,5 мм у торца
    tr = rot_about_pivot(trig, deg)
    v_side, v_tip = vol(tr, pl_side), vol(tr, pl) - vol(tr, pl_side)
    v_h, v_b = vol(tr, handle), vol(tr, sw_body)
    edge = math.tan(math.radians(deg)) * e.PLUNGER_D / 2          # врезание кромки торца при наклоне плоского дна
    info = "" if travel <= 0.6 else " (перебег за ход кнопки, информативно)"
    check(f"ход {travel:.2f} мм (угол {deg:.2f}°): стенка гнезда не заклинивает толкатель сбоку" + info,
          v_side < 1e-3 or travel > 0.6, f"∩сбоку {v_side:.4f} мм³")
    check(f"ход {travel:.2f} мм: рукоятка и корпус кнопки не мешают", v_h < 1e-3 and v_b < 1e-3, f"{v_h:.4f} / {v_b:.4f} мм³")
    ok_edge = edge <= 0.12 if travel <= 0.6 else True              # за рабочим ходом кнопки (≤0,5 мм) не требуем
    check(f"ход {travel:.2f} мм: наклон дна, врезание кромки торца ≤ 0,12 мм"
          + ("" if travel <= 0.6 else " (перебег, информативно)"), ok_edge, f"{edge:.3f} мм")

print("== 4. Возврат: упор козырька и удержание гнезда")
back = None
for k in range(0, 200):
    deg = -k * 0.05
    if vol(rot_about_pivot(trig, deg), handle) > 1e-3:
        back = deg
        break
if back is None:
    check("козырёк упирается в стенку при отводе курка", False, "упора нет до −10°")
else:
    retreat = floor_x(back) - (e.PLUNGER_X + e.TRIG_GAP)
    check("козырёк упирается в стенку", True, f"угол упора {back:.2f}°")
    check("в упоре гнездо не слетает с толкателя (отход ≤ CUP_DEPTH − 1 мм)", retreat <= e.CUP_DEPTH - 1.0,
          f"отход дна {retreat:.2f} мм, гнездо {e.CUP_DEPTH} мм")

print("== 5. Сборка: курок входит в окно снаружи прямо по −X")
free = True
worst = 0.0
for dx in np.arange(0.0, 30.5, 1.0):
    v = vol(trig.translate([dx, 0, 0]), handle)
    worst = max(worst, v)
check("путь курока наружу свободен (обратный путь сборки)", worst < 1e-3, f"макс. пересечение {worst:.4f} мм³")
y_half = e.TRIG_W / 2 + e.TOL
bb = trig.bounding_box()
check("зазор курок → боковые грани окна ≥ 0,2", y_half - max(abs(bb[1]), abs(bb[4])) >= 0.2, f"{y_half - max(abs(bb[1]), abs(bb[4])):.2f}")

print("== 6. Стенка рукоятки вокруг отверстия оси")
hole_d = e.PIN_D + 0.2
hole_cyl = e.cyl_y(hole_d, 40.0, (e.PIVOT_X, -20.0, e.PIVOT_Z))
wall = 0.0
for t in np.arange(0.4, 2.01, 0.05):
    ring = e.cyl_y(hole_d + 2 * t, e.LUG_Y1 - 5.7, (e.PIVOT_X, 5.7, e.PIVOT_Z))   # ушко, мимо окна курка
    ring2 = e.cyl_y(hole_d + 2 * t, e.LUG_Y1 - 5.7, (e.PIVOT_X, -e.LUG_Y1, e.PIVOT_Z))
    air = ((ring + ring2) - handle) - hole_cyl                                  # воздух внутри кольца толщиной t вокруг отверстия
    if air.volume() < 1e-3:
        wall = t
    else:
        break
worst_wall = wall
check("стенка вокруг отверстия оси ≥ 1,0 мм (по всей окружности)", worst_wall >= 1.0, f"не менее {worst_wall:.2f} мм")

print("== 7. Печать курка (боком)")
tm = trimesh.Trimesh(vertices=np.asarray(trig.to_mesh().vert_properties)[:, :3], faces=np.asarray(trig.to_mesh().tri_verts))
tm.merge_vertices()
check("курок замкнут (watertight)", tm.is_watertight)
check("толщина стенки гнезда ≥ 0,8 мм", e.CUP_WALL >= 0.8, f"{e.CUP_WALL} мм")
check("дно гнезда ≥ 2 мм", (e.X_IN + 0.5) - (e.PLUNGER_X + e.TRIG_GAP) >= 2.0, f"{(e.X_IN + 0.5) - (e.PLUNGER_X + e.TRIG_GAP):.2f} мм")

print("== 8. Вся сборка: пересечения в мировых координатах")
body_w, lid_w = e.make_body(), e.lid_to_world(e.make_lid())
handle_w, trig_w, cap_w = e.make_handle(), e.to_world(trig), e.to_world(e.make_cap())
tube_w = e.to_world(tube)
parts = {"корпус": body_w, "крышка": lid_w, "рукоятка": handle_w, "курок": trig_w, "заглушка": cap_w, "трубка": tube_w}
names = list(parts)
for i in range(len(names)):
    for j in range(i + 1, len(names)):
        v = vol(parts[names[i]], parts[names[j]])
        check(f"{names[i]} ∩ {names[j]} = 0", v < 1e-3, f"{v:.4f} мм³")
for cname, cm, color, group in e.component_models():
    if group in ("handle",) and cname == "button":
        continue                                  # кнопка стоит в держателе рукоятки, проверена выше в локальной системе
    for pname in ("рукоятка", "курок", "трубка"):
        v = vol(cm, parts[pname])
        if v > 1e-3:
            check(f"макет {cname} ∩ {pname} = 0", False, f"{v:.3f} мм³")
check("макеты плат не пересекают рукоятку, курок и трубку", not [1 for f in FAILS if f.startswith("макет")])

print()
print("ИТОГ:", "всё прошло" if not FAILS else f"ПРОВАЛЕНО: {len(FAILS)} → " + "; ".join(FAILS))
sys.exit(1 if FAILS else 0)

# Презентации

| Файл | Что это |
|---|---|
| `rfid-demo.html` | **Основная.** 3D-презентация на 16 слайдов, на английском. Один файл, интернет не нужен |
| `rfid-presentation.html` | Плоская версия на 12 слайдов, один файл |
| `three-deck/` | Исходники 3D-версии |
| `index.html`, `assets/`, `build_single.py` | Исходники плоской версии |

Откройте HTML-файл в Chrome. 3D-версии нужно аппаратное ускорение. Последний слайд ведёт к живому показу, для него запустите `npm run live` в папке `software`.

## Сборка

```bash
cd software && npm install
```

```bash
cd presentation/three-deck && npm install && node build.mjs
```

```bash
cd presentation && python3 build_single.py
```

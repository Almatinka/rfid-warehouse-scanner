# Ручной RFID-сканер для инвентаризации склада

KBTU · ACEN3134 Internet of Things and Embedded Systems · финальный проект.

Ручной сканер на ESP32 + RC522 в 3D-печатном корпусе без винтов. Метки с коробок по Wi-Fi (MQTT) уходят на сервер, в веб-приложении на телефоне растёт счётчик. Инвентаризация сверяется с остатками ERP: найдено, не хватает, лишнее.

![Сканер](enclosure/img/hero.jpg)

## С чего начать

| Файл | Что внутри |
|---|---|
| [PROJECT_DESCRIPTION.md](PROJECT_DESCRIPTION.md) | Полное описание: компоненты, подключение, как работает, что решено и что нет |
| [BUILD_NOW.md](BUILD_NOW.md) | Сборка: покупки (Kaspi), схема, питание, сигналы, прошивка |
| [ASSEMBLY_GUIDE.md](ASSEMBLY_GUIDE.md) | **Гайд с нуля для новичков:** инструменты, как паять, монтаж по этапам с проверками |
| [video/assembly_guide.mp4](video/assembly_guide.mp4) | Видео-гайд сборки с озвучкой (по ASSEMBLY_GUIDE.md) |
| [video/rfid_scanner.mp4](video/rfid_scanner.mp4) | 40 секунд: как собрать и как работает |

## Структура

| Папка | Что внутри |
|---|---|
| `software/` | Сервер (Node.js, Express, Socket.IO, SQLite, MQTT-брокер aedes), веб (React, Vite, Tailwind), симулятор сканера, учебная ERP, прошивки. Подробно: [software/README.md](software/README.md) |
| `software/firmware/esp32_scanner/` | Основная прошивка ESP32 + RC522 (PlatformIO). Ридер переключается на UHF R200 в `config.h` |
| `software/firmware/esp32_demo/` | Автономное демо для показа: ESP32 раздаёт Wi-Fi и веб-страницу со считанными метками, ноутбук не нужен |
| `software/firmware/esp32_hw_test/` | Проверка железа без Wi-Fi и сервера: светодиоды, зуммер, курок, RC522 |
| `enclosure/` | Параметрическая 3D-модель корпуса (`enclosure.py`), STL для печати, 3D-просмотрщик. Подробно: [enclosure/README.md](enclosure/README.md) |
| `wiring/` | Схема подключения (PNG, SVG и скрипт, который её рисует) |
| `guide/` | Картинки, слайды и скрипт видео-гайда |
| `photos/web/` | Скриншоты веб-приложения на телефоне |
| `video/` | Видео сборки и работы |
| `HANDHELD_TEARDOWN.md` | Разбор промышленных сканеров Zebra и Chainway |
| `ORDER_PINDUODUO.md` | Список заказа UHF-части с Pinduoduo (следующий этап) |

## Запуск демо

Нужен Node.js 20 или новее.

```bash
cd software
npm install
npm run demo
```

- Веб: http://localhost:5173 (с телефона в той же сети: `http://<IP ноутбука>:5173`)
- Учебная ERP: http://localhost:4100
- API: http://localhost:3300/api, MQTT: порт 1883

Демо-данные создаются при первом запуске. Сбросить их: `npm run reset`.

## Онлайн-демо (Vercel)

На Vercel работает демо-сборка: сервер, учётная система (mock-ERP) и симулятор сканера запускаются прямо в браузере, на демо-данных. Это тот же код из `software/server`, `software/mock-erp` и `software/simulator`. Node-зависимости подменены заглушками из `software/web/src/demo/`, база SQLite работает через sql.js (WebAssembly) и хранится в браузере.

Настоящий сканер (ESP32) к онлайн-демо не подключается: для работы с железом сервер запускается на ноутбуке (`npm run demo`).

Собрать демо локально:

```bash
cd software
npm run build:demo --workspace=web
npm run preview --workspace=web
```

## Схема подключения

![Схема](wiring/wiring.png)

## Статус

- Софт проверен с симулятором на ноутбуке.
- Прошивка ESP32 компилируется, на реальной плате не проверена.
- Корпус смоделирован, не напечатан.

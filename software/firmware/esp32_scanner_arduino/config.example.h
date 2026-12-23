#pragma once
// Скопируйте в config.h (flash_mac.sh делает это сам): config.h с паролем Wi-Fi в git не попадает.
// Настройки под вашу сеть. Ноутбук с сервером и ESP32 должны быть в одной Wi-Fi сети.

#define WIFI_SSID     "your-wifi"
#define WIFI_PASSWORD "your-password"

// IP ноутбука, где запущен `npm run demo` (встроенный MQTT-брокер на 1883).
#define MQTT_HOST     "192.168.1.100"
#define MQTT_PORT     1883
#define DEVICE_ID     "scanner-01"

// Какой ридер стоит: RC522 (13.56 МГц, есть сейчас) или R200 (UHF, когда приедет).
#define READER_RC522
// #define READER_R200

// Пины RC522 (SPI: SCK 18, MISO 19, MOSI 23 — фиксированные пины VSPI)
#define PIN_RC522_SS  5
#define PIN_RC522_RST 4

// Пины R200
#define PIN_R200_RX   16   // RX ESP32 <- TX R200
#define PIN_R200_TX   17   // TX ESP32 -> RX R200
#define PIN_TRIGGER   27   // курок на GND, подтяжка внутренняя
#define PIN_BUZZER    26
#define PIN_LED_R     32   // красный светодиод из набора
#define PIN_LED_G     33   // зелёный
#define PIN_LED_B     25   // «синий» канал: в сборке это жёлтый светодиод из набора

// Как часто отправлять пачку меток, мс
#define PUBLISH_EVERY_MS 200

// Мощность R200, dBm (5..26). Для ручного сканера 20 dBm хватает на 2–4 м.
#define R200_POWER_DBM 20

// Звук. Громче всего пьезозуммер на своём резонансе; подобрать: команда { "cmd": "tone", "freq": 3000 }.
#define BUZZER_HZ 2700
#define TICK_MS 45           // тик при чтении метки: короткие звуки ухо слышит тише

// Автосон вместо выключателя, будит курок
#define SLEEP_AFTER_MS   600000UL   // 10 минут без курка и команд
#define OFFLINE_SLEEP_MS 300000UL   // 5 минут без Wi-Fi или сервера

// Заряд: раскомментировать после пайки делителя
// OUT+ модуля TP4056 -> 100 кОм -> GPIO34 -> 100 кОм -> GND
// #define PIN_BATTERY 34
#define BATTERY_DIVIDER 2

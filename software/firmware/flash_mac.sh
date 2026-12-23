#!/bin/zsh
# Спрашивает Wi-Fi, вписывает в config.h, заливает прошивку на ESP32 и показывает монитор порта.
set -e
cd "$(dirname "$0")/esp32_scanner_arduino"
[ -f config.h ] || cp config.example.h config.h
CLI="/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli"
PORT=$(ls /dev/cu.usbserial-*(N) /dev/cu.wchusbserial*(N) 2>/dev/null | head -1)
[ -z "$PORT" ] && { echo "ESP32 не найдена: подключите кабель с данными"; exit 1; }
IP=$(ipconfig getifaddr en0)
echo "Порт: $PORT   IP этого Mac: $IP"
echo -n "Имя Wi-Fi (2,4 ГГц): "; read SSID
echo -n "Пароль (не отображается): "; read -s PASS; echo
SSID="$SSID" PASS="$PASS" IP="$IP" python3 - <<'PY'
import os, re
s = open("config.h", encoding="utf-8").read()
q = lambda v: v.replace("\\", "\\\\").replace('"', '\\"')
s = re.sub(r'#define WIFI_SSID .*', f'#define WIFI_SSID     "{q(os.environ["SSID"])}"', s)
s = re.sub(r'#define WIFI_PASSWORD .*', f'#define WIFI_PASSWORD "{q(os.environ["PASS"])}"', s)
s = re.sub(r'#define MQTT_HOST .*', f'#define MQTT_HOST     "{os.environ["IP"]}"', s)
open("config.h", "w", encoding="utf-8").write(s)
PY
mkdir -p /tmp/esp32_scanner_arduino && cp *.h *.ino /tmp/esp32_scanner_arduino/
"$CLI" compile --fqbn esp32:esp32:esp32 --upload -p "$PORT" /tmp/esp32_scanner_arduino
echo "--- монитор порта (Ctrl+C для выхода), поднесите метку ---"
"$CLI" monitor -p "$PORT" -c baudrate=115200

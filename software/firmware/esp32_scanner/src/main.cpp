// Ручной RFID-сканер: ESP32 + RC522 (сейчас) или UHF R200 (потом), Wi-Fi + MQTT.
// Ридер выбирается в config.h: READER_RC522 или READER_R200.
// Экрана нет: состояние показывают RGB-светодиод и зуммер, всё остальное — в вебе.
//
// Топики (те же, что у симулятора, см. software/README.md):
//   rfid/<id>/tags    -> { "seq": 1, "tags": [{ "epc": "...", "rssi": -52 }] }
//   rfid/<id>/status  -> { "online": true, "fw": "...", "trigger": false, ... } (retained, + LWT)
//   rfid/<id>/cmd     <- { "cmd": "start", "mode": "inventory" } | { "cmd": "stop" } | { "cmd": "beep", "periodMs": 200 }
#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <map>
#include "config.h"

#if defined(READER_RC522)
#include "rc522_reader.h"
RC522Reader hw(PIN_RC522_SS, PIN_RC522_RST);
const char* READER_NAME = "RC522 13.56 МГц";
#elif defined(READER_R200)
#include "r200_reader.h"
R200Reader hw(Serial2, PIN_R200_RX, PIN_R200_TX, R200_POWER_DBM);
const char* READER_NAME = "R200 UHF";
#else
#error "В config.h выберите READER_RC522 или READER_R200"
#endif
Reader& reader = hw;

WiFiClient net;
PubSubClient mqtt(net);

String topicTags = String("rfid/") + DEVICE_ID + "/tags";
String topicStatus = String("rfid/") + DEVICE_ID + "/status";
String topicCmd = String("rfid/") + DEVICE_ID + "/cmd";

String mode = "idle";
bool trigger = false;
bool scanning = false;
uint32_t seq = 0;
unsigned long beepPeriod = 0, lastBeep = 0, lastPublish = 0, lastStatus = 0;

// Буфер текущей пачки: EPC -> лучший RSSI за окно PUBLISH_EVERY_MS.
std::map<String, int> batch;

// ---------- Индикация ----------

void led(uint8_t r, uint8_t g, uint8_t b) {
  analogWrite(PIN_LED_R, r);
  analogWrite(PIN_LED_G, g);
  analogWrite(PIN_LED_B, b);
}

void ledForMode() {
  if (mode == "inventory") led(0, 0, 255);       // синий
  else if (mode == "count") led(0, 255, 0);      // зелёный
  else if (mode == "find") led(160, 0, 255);     // фиолетовый
  else if (mode == "bind") led(255, 255, 255);   // белый
  else led(0, 0, 0);
}

void beep(uint16_t ms) { tone(PIN_BUZZER, 2700, ms); }

// ---------- MQTT ----------

void publishStatus() {
  JsonDocument doc;
  doc["online"] = true;
  doc["fw"] = "esp32-scanner 0.2";
  doc["reader"] = READER_NAME;
  doc["mode"] = mode;
  doc["trigger"] = trigger;
  doc["wifiRssi"] = WiFi.RSSI();
  // TODO: battery — измерить напряжение аккумулятора через делитель на ADC
  char buf[256];
  size_t n = serializeJson(doc, buf);
  mqtt.publish(topicStatus.c_str(), (const uint8_t*)buf, n, true);
}

void onCommand(char* topic, byte* payload, unsigned int len) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, len)) return;
  String cmd = doc["cmd"] | "";
  if (cmd == "start") {
    mode = doc["mode"] | "idle";
    beepPeriod = 0;
    beep(80);
    // TODO: в режиме find сохранить doc["targets"] и пищать самим, если сервер недоступен
  } else if (cmd == "stop") {
    mode = "idle";
    beepPeriod = 0;
    beep(40); delay(80); beep(40);
  } else if (cmd == "beep") {
    beepPeriod = doc["periodMs"] | 0;
  }
  ledForMode();
  publishStatus();
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    led(255, 80, 0);  // оранжевый мигает — нет Wi-Fi
    delay(250);
    led(0, 0, 0);
    delay(250);
  }
  Serial.print("Wi-Fi: ");
  Serial.println(WiFi.localIP());
}

void connectMqtt() {
  while (!mqtt.connected()) {
    led(255, 0, 0);  // красный — нет связи с сервером
    // Last Will: брокер сам опубликует online:false, если устройство пропадёт.
    if (mqtt.connect(DEVICE_ID, topicStatus.c_str(), 1, true, "{\"online\":false}")) {
      mqtt.subscribe(topicCmd.c_str());
      publishStatus();
      ledForMode();
    } else {
      delay(1000);
    }
  }
}

void publishBatch() {
  if (batch.empty()) return;
  JsonDocument doc;
  doc["seq"] = ++seq;
  doc["ts"] = millis();  // TODO: NTP, чтобы слать настоящее время
  JsonArray tags = doc["tags"].to<JsonArray>();
  for (auto& kv : batch) {
    JsonObject t = tags.add<JsonObject>();
    t["epc"] = kv.first;
    if (kv.second != NO_RSSI) t["rssi"] = kv.second;
    else t["rssi"] = nullptr;
  }
  static char buf[4096];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(topicTags.c_str(), (const uint8_t*)buf, n, false);
  batch.clear();
}

// ---------- Основной цикл ----------

void setup() {
  Serial.begin(115200);
  pinMode(PIN_TRIGGER, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  if (!reader.begin()) {
    // Ридер не отвечает: три длинных красных сигнала, дальше работаем — ошибка видна и в мониторе порта
    for (int i = 0; i < 3; i++) { led(255, 0, 0); tone(PIN_BUZZER, 600, 300); delay(500); led(0, 0, 0); delay(200); }
  }
  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(4096);  // команда find со списком EPC не влезает в стандартные 256 байт
  mqtt.setCallback(onCommand);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) connectWifi();
  if (!mqtt.connected()) connectMqtt();
  mqtt.loop();

  // Курок. Сканируем, только пока он зажат и есть активная сессия.
  bool t = digitalRead(PIN_TRIGGER) == LOW;
  if (t != trigger) {
    trigger = t;
    publishStatus();
    // Курок без активной сессии: красная вспышка и низкий писк — «сначала выберите режим в вебе»
    if (trigger && mode == "idle") {
      led(255, 0, 0);
      tone(PIN_BUZZER, 800, 150);
      delay(150);
      ledForMode();
    }
  }
  bool shouldScan = trigger && mode != "idle";
  if (shouldScan && !scanning) reader.startInventory();
  if (!shouldScan && scanning) { reader.stopInventory(); publishBatch(); }
  scanning = shouldScan;

  if (scanning) {
    std::vector<Tag> found;
    reader.poll(found);
    for (auto& tag : found) {
      auto it = batch.find(tag.epc);
      if (it == batch.end() || tag.rssi > it->second) batch[tag.epc] = tag.rssi;
    }
    if (millis() - lastPublish >= PUBLISH_EVERY_MS) {
      lastPublish = millis();
      // В обычных режимах короткий «тик», когда в пачке есть метки (как у магазинных сканеров).
      if (!batch.empty() && beepPeriod == 0 && mode != "find") beep(15);
      publishBatch();
    }
  }

  // Режим поиска: период писка приходит с сервера, чем выше RSSI — тем чаще.
  if (beepPeriod > 0 && millis() - lastBeep >= beepPeriod) {
    lastBeep = millis();
    beep(30);
  }

  if (millis() - lastStatus > 10000) {  // heartbeat
    lastStatus = millis();
    publishStatus();
  }
}

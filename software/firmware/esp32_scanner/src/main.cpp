// Ручной RFID-сканер: ESP32 + RC522 (сейчас) или UHF R200 (потом), Wi-Fi + MQTT.
// Ридер выбирается в config.h: READER_RC522 или READER_R200.
// Экрана нет: состояние показывают RGB-светодиод и зуммер, всё остальное — в вебе.
//
// Топики (те же, что у симулятора, см. software/README.md):
//   rfid/<id>/tags    -> { "seq": 1, "tags": [{ "epc": "...", "rssi": -52 }] }
//   rfid/<id>/status  -> { "online": true, "fw": "...", "trigger": false, ... } (retained, + LWT)
//   rfid/<id>/cmd     <- { "cmd": "start", "mode": "inventory" } | { "cmd": "stop" } | { "cmd": "beep", "periodMs": 200 }
//                        | { "cmd": "sleep" } | { "cmd": "tone", "freq": 2700, "ms": 300 } (подбор самой громкой частоты)
#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <map>
#include <driver/rtc_io.h>
#include <esp_sleep.h>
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
unsigned long lastActivity = 0;  // курок или команда; от неё считается автосон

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

// tone() ставит ноты в очередь и не блокирует цикл, поэтому мелодия не мешает чтению меток.
void beep(uint16_t ms) { tone(PIN_BUZZER, BUZZER_HZ, ms); }

struct Note { uint16_t hz, ms; };  // hz = 0 — пауза
// Все ноты в полосе 2–4 кГц: ниже пьезозуммер играет заметно тише.
const Note SND_READY[]     = {{2093, 90}, {2637, 90}, {3136, 160}};
const Note SND_INVENTORY[] = {{2093, 90}, {3136, 180}};
const Note SND_COUNT[]     = {{2637, 60}, {0, 40}, {2637, 60}, {0, 40}, {2637, 60}};
const Note SND_FIND[]      = {{2093, 70}, {2794, 70}, {2093, 70}, {2794, 140}};
const Note SND_BIND[]      = {{3136, 90}, {2637, 90}, {3136, 180}};
const Note SND_STOP[]      = {{3136, 90}, {2093, 180}};
const Note SND_LOST[]      = {{2637, 150}, {0, 60}, {2093, 300}};
const Note SND_SLEEP[]     = {{3136, 100}, {2637, 100}, {2093, 250}};
const Note SND_DENIED[]    = {{2093, 80}, {0, 50}, {2093, 80}};
const Note SND_ERROR[]     = {{2700, 300}, {0, 150}, {2700, 300}, {0, 150}, {2700, 300}};
const Note SND_LOW[]       = {{2700, 80}, {0, 80}, {2093, 80}};

template <size_t N>
void play(const Note (&notes)[N]) {
  for (auto& n : notes) tone(PIN_BUZZER, n.hz, n.ms);
}

void playForMode() {
  if (mode == "inventory") play(SND_INVENTORY);
  else if (mode == "count") play(SND_COUNT);
  else if (mode == "find") play(SND_FIND);
  else if (mode == "bind") play(SND_BIND);
}

// ---------- Аккумулятор ----------

#ifdef PIN_BATTERY
int batteryMv() {
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) sum += analogReadMilliVolts(PIN_BATTERY);
  return sum / 16 * BATTERY_DIVIDER;
}

// Приблизительный заряд по напряжению Li-ion под небольшой нагрузкой.
int batteryPercent(int mv) {
  static const int V[] = {3300, 3500, 3600, 3700, 3800, 3950, 4150};
  static const int P[] = {0, 10, 20, 45, 65, 85, 100};
  if (mv <= V[0]) return 0;
  for (int i = 1; i < 7; i++)
    if (mv <= V[i]) return P[i - 1] + (mv - V[i - 1]) * (P[i] - P[i - 1]) / (V[i] - V[i - 1]);
  return 100;
}
#endif

// ---------- MQTT ----------

void publishStatus() {
  JsonDocument doc;
  doc["online"] = true;
  doc["fw"] = "esp32-scanner 0.3";
  doc["reader"] = READER_NAME;
  doc["mode"] = mode;
  doc["trigger"] = trigger;
  doc["wifiRssi"] = WiFi.RSSI();
  doc["sleep"] = false;
#ifdef PIN_BATTERY
  int mv = batteryMv();
  if (mv > 2500) {  // меньше — аккумулятор не подключён
    int percent = batteryPercent(mv);
    doc["battery"] = percent;
    doc["batteryMv"] = mv;
    static unsigned long lastLow = 0;
    if (percent <= 20 && (lastLow == 0 || millis() - lastLow > 300000)) {
      lastLow = millis();
      play(SND_LOW);
    }
  }
#endif
  char buf[256];
  size_t n = serializeJson(doc, buf);
  mqtt.publish(topicStatus.c_str(), (const uint8_t*)buf, n, true);
}

// Выключателя в сборке может не быть, поэтому «выключение» — глубокий сон. Будит курок, после сна плата стартует заново.
void goToSleep() {
  if (scanning) reader.stopInventory();
  if (mqtt.connected()) {
    mqtt.publish(topicStatus.c_str(), "{\"online\":false,\"sleep\":true,\"trigger\":false}", true);
    mqtt.disconnect();
  }
  play(SND_SLEEP);
  delay(600);
  led(0, 0, 0);
  WiFi.disconnect(true);
  while (digitalRead(PIN_TRIGGER) == LOW) delay(20);  // иначе зажатый курок сразу разбудит
  delay(50);
#ifdef READER_RC522
  // Низкий уровень на RST выключает RC522, пока ESP32 спит.
  pinMode(PIN_RC522_RST, OUTPUT);
  digitalWrite(PIN_RC522_RST, LOW);
  rtc_gpio_hold_en((gpio_num_t)PIN_RC522_RST);
#endif
  rtc_gpio_pulldown_dis((gpio_num_t)PIN_TRIGGER);
  rtc_gpio_pullup_en((gpio_num_t)PIN_TRIGGER);
  esp_sleep_enable_ext0_wakeup((gpio_num_t)PIN_TRIGGER, 0);
  esp_deep_sleep_start();
}

void onCommand(char* topic, byte* payload, unsigned int len) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, len)) return;
  String cmd = doc["cmd"] | "";
  if (cmd == "start") {
    mode = doc["mode"] | "idle";
    beepPeriod = 0;
    lastActivity = millis();
    playForMode();
    // TODO: в режиме find сохранить doc["targets"] и пищать самим, если сервер недоступен
  } else if (cmd == "stop") {
    mode = "idle";
    beepPeriod = 0;
    lastActivity = millis();
    play(SND_STOP);
  } else if (cmd == "beep") {
    beepPeriod = doc["periodMs"] | 0;
  } else if (cmd == "tone") {
    tone(PIN_BUZZER, constrain(doc["freq"] | BUZZER_HZ, 100, 10000), constrain(doc["ms"] | 300, 10, 2000));
    return;
  } else if (cmd == "sleep") {
    goToSleep();
  }
  ledForMode();
  publishStatus();
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long since = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - since > OFFLINE_SLEEP_MS) goToSleep();
    led(255, 80, 0);  // оранжевый мигает — нет Wi-Fi
    delay(250);
    led(0, 0, 0);
    delay(250);
  }
  Serial.print("Wi-Fi: ");
  Serial.println(WiFi.localIP());
}

void connectMqtt() {
  unsigned long since = millis();
  while (!mqtt.connected()) {
    if (WiFi.status() != WL_CONNECTED) return;  // сеть пропала: loop() вернётся к connectWifi()
    if (millis() - since > OFFLINE_SLEEP_MS) goToSleep();
    led(255, 0, 0);  // красный — нет связи с сервером
    // Last Will: брокер сам опубликует online:false, если устройство пропадёт.
    if (mqtt.connect(DEVICE_ID, topicStatus.c_str(), 1, true, "{\"online\":false}")) {
      mqtt.subscribe(topicCmd.c_str());
      play(SND_READY);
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
#ifdef READER_RC522
  rtc_gpio_hold_dis((gpio_num_t)PIN_RC522_RST);
#endif
  rtc_gpio_deinit((gpio_num_t)PIN_TRIGGER);  // после сна вывод ещё под управлением RTC
  pinMode(PIN_TRIGGER, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  if (!reader.begin()) {
    // Ридер не отвечает: три длинных красных сигнала, дальше работаем — ошибка видна и в мониторе порта
    play(SND_ERROR);
    for (int i = 0; i < 3; i++) { led(255, 0, 0); delay(500); led(0, 0, 0); delay(200); }
  }
  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(4096);  // команда find со списком EPC не влезает в стандартные 256 байт
  mqtt.setCallback(onCommand);
  lastActivity = millis();
}

void loop() {
  static bool wasOnline = false;
  if (wasOnline && !mqtt.connected()) play(SND_LOST);
  if (WiFi.status() != WL_CONNECTED) connectWifi();
  if (!mqtt.connected()) connectMqtt();
  wasOnline = mqtt.connected();
  mqtt.loop();

  // Курок. Сканируем, только пока он зажат и есть активная сессия.
  bool t = digitalRead(PIN_TRIGGER) == LOW;
  if (t != trigger) {
    trigger = t;
    publishStatus();
    // Курок без активной сессии: красная вспышка и низкий писк — «сначала выберите режим в вебе»
    if (trigger && mode == "idle") {
      led(255, 0, 0);
      play(SND_DENIED);
      delay(150);
      ledForMode();
    }
  }
  if (trigger) lastActivity = millis();
  if (millis() - lastActivity > SLEEP_AFTER_MS) goToSleep();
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
      if (!batch.empty() && beepPeriod == 0 && mode != "find") beep(TICK_MS);
      publishBatch();
    }
  }

  // Режим поиска: период писка приходит с сервера, чем выше RSSI — тем чаще.
  if (beepPeriod > 0 && millis() - lastBeep >= beepPeriod) {
    lastBeep = millis();
    beep(min(40UL, beepPeriod / 2));
  }

  if (millis() - lastStatus > 10000) {  // heartbeat
    lastStatus = millis();
    publishStatus();
  }
}

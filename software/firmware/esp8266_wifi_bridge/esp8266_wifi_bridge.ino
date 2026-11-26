/*
  Wi-Fi-мост для Arduino Uno: ESP-01 или WeMos D1 mini (ESP8266).
  Делает то же, что software/bridge/index.js на ноутбуке, только по воздуху:
  строки от Uno -> MQTT, команды из MQTT -> строки в Uno.
  Скетч uno_rc522.ino менять не нужно, протокол тот же:
    Uno -> мост:  READY | UID:04A1B2C3 | BTN:1 | BTN:0
    мост -> Uno:  START:<mode> | STOP | BEEP:<periodMs>

  Подключение (общая земля обязательна):
    Uno TX (D1) -> делитель 1 кОм / 2 кОм -> RX моста   (5 В -> 3.3 В)
    Uno RX (D0) <- TX моста                              (3.3 В Uno понимает)
    ESP-01: питание 3.3 В от отдельного стабилизатора AMS1117, CH_PD (EN) -> 3.3 В.
            От пина 3.3V на Uno не питать: ESP-01 берёт до 300 мА, Uno столько не даёт.
    D1 mini: питание 5 В на пин 5V, стабилизатор на плате.
  Перед прошивкой Uno отключайте провод D0, иначе загрузка скетча не пройдёт.

  Библиотеки: плата "ESP8266 by ESP8266 Community" (Boards Manager),
  PubSubClient (Nick O'Leary) из Library Manager.
*/
#include <ESP8266WiFi.h>
#include <PubSubClient.h>

// ---- Настроить под себя ----
const char* WIFI_SSID = "iPhone";          // точка доступа с телефона надёжнее университетской Wi-Fi
const char* WIFI_PASS = "12345678";
const char* MQTT_HOST = "172.20.10.2";     // IP ноутбука с запущенным `npm run stack`
const uint16_t MQTT_PORT = 1883;
const char* DEVICE_ID = "uno-01";
// ----------------------------

WiFiClient net;
PubSubClient mqtt(net);

String topicTags, topicStatus, topicCmd;
String inbox;
String mode = "idle";
bool trigger = false;

void publishStatus() {
  String s = String("{\"online\":true,\"fw\":\"uno-rc522+esp8266\",\"reader\":\"RC522 13.56 МГц\",\"mode\":\"") +
             mode + "\",\"trigger\":" + (trigger ? "true" : "false") +
             ",\"wifiRssi\":" + WiFi.RSSI() + "}";
  mqtt.publish(topicStatus.c_str(), s.c_str(), true);
}

// Достаёт строковое поле из плоского JSON вида {"cmd":"start","mode":"inventory"}.
String jsonField(const String& json, const char* key) {
  String k = String("\"") + key + "\"";
  int i = json.indexOf(k);
  if (i < 0) return "";
  i = json.indexOf(':', i + k.length());
  if (i < 0) return "";
  i++;
  while (i < (int)json.length() && json[i] == ' ') i++;
  if (json[i] == '"') {
    int end = json.indexOf('"', i + 1);
    return json.substring(i + 1, end);
  }
  int end = i;
  while (end < (int)json.length() && json[end] != ',' && json[end] != '}') end++;
  return json.substring(i, end);
}

void onMessage(char* topic, byte* payload, unsigned int len) {
  String json;
  for (unsigned int i = 0; i < len; i++) json += (char)payload[i];
  String cmd = jsonField(json, "cmd");
  if (cmd == "start") {
    mode = jsonField(json, "mode");
    Serial.println("START:" + mode);
  } else if (cmd == "stop") {
    mode = "idle";
    Serial.println("STOP");
  } else if (cmd == "beep") {
    String period = jsonField(json, "periodMs");
    Serial.println("BEEP:" + (period.length() ? period : String("0")));
  }
  publishStatus();
}

void connectMqtt() {
  while (!mqtt.connected()) {
    // LWT: если мост пропадёт, брокер сам опубликует online:false
    if (mqtt.connect(DEVICE_ID, topicStatus.c_str(), 1, true, "{\"online\":false}")) {
      mqtt.subscribe(topicCmd.c_str());
      publishStatus();
      if (mode != "idle") Serial.println("START:" + mode);
    } else {
      delay(2000);
    }
  }
}

void onLine(const String& line) {
  if (line.startsWith("UID:")) {
    String uid = line.substring(4);
    uid.trim();
    uid.toUpperCase();
    if (!uid.length()) return;
    // У RC522 нет RSSI: отправляем null, сервер это понимает
    String msg = String("{\"ts\":") + millis() + ",\"tags\":[{\"epc\":\"" + uid + "\",\"rssi\":null}]}";
    mqtt.publish(topicTags.c_str(), msg.c_str());
  } else if (line.startsWith("BTN:")) {
    trigger = line == "BTN:1";
    publishStatus();
  } else if (line == "READY") {
    if (mode != "idle") Serial.println("START:" + mode);
  }
}

void setup() {
  Serial.begin(115200);
  topicTags = String("rfid/") + DEVICE_ID + "/tags";
  topicStatus = String("rfid/") + DEVICE_ID + "/status";
  topicCmd = String("rfid/") + DEVICE_ID + "/cmd";

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(300);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    delay(300);
    return;
  }
  connectMqtt();
  mqtt.loop();

  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      inbox.trim();
      onLine(inbox);
      inbox = "";
    } else if (inbox.length() < 64) {
      inbox += c;
    }
  }
}

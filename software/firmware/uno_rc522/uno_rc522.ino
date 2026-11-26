/*
  Прототип сканера на текущем железе: Arduino Uno + RC522 (13.56 МГц).
  Uno без Wi-Fi, поэтому связь — USB-serial с ноутбуком, где запущен software/bridge.

  Подключение RC522 (ПИТАНИЕ ТОЛЬКО 3.3 В! от 5 В модуль сгорит):
    SDA(SS) -> D10    SCK  -> D13    MOSI -> D11
    MISO    -> D12    RST  -> D9     3.3V -> 3.3V   GND -> GND
  (Логические уровни Uno 5 В; RC522 обычно это переживает, но для надёжности
   на SCK/MOSI/SS ставят делители или level shifter.)

  Остальное:
    Курок    -> D2 и GND (внутренняя подтяжка, нажата = LOW)
    Зуммер   -> D8 (пассивный, через tone(); для активного см. beepOn/beepOff)
    Зелёный  -> D6 через 220 Ом
    Красный  -> D7 через 220 Ом

  Протокол по serial 115200, строки с '\n':
    Uno -> мост:  READY | UID:04A1B2C3 | BTN:1 | BTN:0
    мост -> Uno:  START:<mode> | STOP | BEEP:<periodMs>

  Библиотека: MFRC522 (miguelbalboa), ставится через Library Manager.
*/
#include <SPI.h>
#include <MFRC522.h>

const uint8_t PIN_SS = 10;
const uint8_t PIN_RST = 9;
const uint8_t PIN_TRIGGER = 2;
const uint8_t PIN_BUZZER = 8;
const uint8_t PIN_LED_GREEN = 6;
const uint8_t PIN_LED_RED = 7;

const uint16_t BEEP_HZ = 2700;           // резонансная частота типичного пьезо
const unsigned long REPEAT_MS = 1000;    // одну и ту же карту шлём не чаще раза в секунду

MFRC522 rfid(PIN_SS, PIN_RST);

bool sessionActive = false;
bool lastTrigger = false;
unsigned long beepPeriod = 0;            // 0 = зуммер молчит (режим поиска выключен)
unsigned long lastBeep = 0;
String lastUid;
unsigned long lastUidAt = 0;
String inbox;

void beep(uint16_t ms) { tone(PIN_BUZZER, BEEP_HZ, ms); }

void blink(uint8_t pin, uint16_t ms) {
  digitalWrite(pin, HIGH);
  delay(ms);
  digitalWrite(pin, sessionActive && pin == PIN_LED_GREEN ? HIGH : LOW);
}

// Команда от моста.
void handleCommand(const String& cmd) {
  if (cmd.startsWith("START:")) {
    sessionActive = true;
    digitalWrite(PIN_LED_GREEN, HIGH);
    digitalWrite(PIN_LED_RED, LOW);
    beep(80);
  } else if (cmd == "STOP") {
    sessionActive = false;
    beepPeriod = 0;
    digitalWrite(PIN_LED_GREEN, LOW);
    beep(40); delay(80); beep(40);
  } else if (cmd.startsWith("BEEP:")) {
    beepPeriod = cmd.substring(5).toInt();
  }
}

void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      inbox.trim();
      if (inbox.length()) handleCommand(inbox);
      inbox = "";
    } else if (inbox.length() < 40) {
      inbox += c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  SPI.begin();
  rfid.PCD_Init();
  pinMode(PIN_TRIGGER, INPUT_PULLUP);
  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  Serial.println("READY");
}

void loop() {
  readSerial();

  // Курок: сообщаем мосту только об изменении состояния.
  bool trigger = digitalRead(PIN_TRIGGER) == LOW;
  if (trigger != lastTrigger) {
    lastTrigger = trigger;
    Serial.println(trigger ? "BTN:1" : "BTN:0");
    delay(20);  // простой антидребезг
  }

  // Режим поиска: пищим с периодом, который прислал сервер (чем ближе, тем чаще).
  if (beepPeriod > 0 && millis() - lastBeep >= beepPeriod) {
    lastBeep = millis();
    beep(30);
  }

  if (!trigger) return;

  // RC522 видит одну карту за раз и только вплотную (2–5 см).
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  String uid;
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += '0';
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  rfid.PICC_HaltA();

  if (uid == lastUid && millis() - lastUidAt < REPEAT_MS) return;
  lastUid = uid;
  lastUidAt = millis();

  if (!sessionActive) {
    blink(PIN_LED_RED, 150);  // нет сессии — красный, метку не шлём
    return;
  }
  Serial.print("UID:");
  Serial.println(uid);
  if (beepPeriod == 0) beep(50);
  blink(PIN_LED_GREEN, 60);
}

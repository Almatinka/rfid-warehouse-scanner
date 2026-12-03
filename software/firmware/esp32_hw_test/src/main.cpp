// Проверка железа сканера по шагам. Wi-Fi и сервер не нужны.
// Откройте монитор порта (115200) и смотрите, что пишет плата:
//   1) при старте по очереди мигают красный, зелёный, жёлтый светодиоды и пищит зуммер;
//   2) печатается версия RC522: 0x91 или 0x92 — модуль подключён правильно;
//   3) нажмите курок — «Курок: нажат», короткий писк, горит зелёный;
//   4) поднесите метку к антенне — печатается её UID, писк, вспышка жёлтого.
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include "config.h"

MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);
bool rc522ok = false;
bool lastTrigger = false;

void flash(int pin, const char* name) {
  Serial.printf("  светодиод %s (GPIO %d)\n", name, pin);
  digitalWrite(pin, HIGH);
  delay(400);
  digitalWrite(pin, LOW);
  delay(150);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Проверка железа RFID-сканера ===");
  pinMode(PIN_TRIGGER, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);

  Serial.println("1) Светодиоды и зуммер:");
  flash(PIN_LED_R, "красный");
  flash(PIN_LED_G, "зелёный");
  flash(PIN_LED_B, "жёлтый");
  Serial.printf("  зуммер (GPIO %d)\n", PIN_BUZZER);
  tone(PIN_BUZZER, 2700, 200);
  delay(300);

  Serial.println("2) RC522:");
  SPI.begin();
  rfid.PCD_Init();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  rc522ok = v != 0x00 && v != 0xFF;
  Serial.printf("  версия 0x%02X — %s\n", v,
                rc522ok ? "OK, модуль отвечает"
                        : "НЕТ СВЯЗИ: проверьте 3.3V, GND и провода SDA/SCK/MOSI/MISO/RST");
  Serial.println("3) Нажмите курок. 4) Поднесите метку к антенне.");
}

void loop() {
  bool t = digitalRead(PIN_TRIGGER) == LOW;
  if (t != lastTrigger) {
    lastTrigger = t;
    Serial.println(t ? "Курок: нажат" : "Курок: отпущен");
    digitalWrite(PIN_LED_G, t ? HIGH : LOW);
    if (t) tone(PIN_BUZZER, 2000, 40);
  }
  if (rc522ok && rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.print("Метка: ");
    for (byte i = 0; i < rfid.uid.size; i++) Serial.printf("%02X", rfid.uid.uidByte[i]);
    Serial.println();
    rfid.PICC_HaltA();
    digitalWrite(PIN_LED_B, HIGH);
    tone(PIN_BUZZER, 2700, 60);
    delay(120);
    digitalWrite(PIN_LED_B, LOW);
  }
  delay(10);
}

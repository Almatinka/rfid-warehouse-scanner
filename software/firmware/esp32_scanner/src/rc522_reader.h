#pragma once
// Драйвер RC522 (HF 13.56 МГц) для интерфейса Reader.
// Читает одну метку за раз и только вплотную (2–4 см), RSSI не умеет — отдаёт NO_RSSI.
// Подключение по SPI (VSPI): SCK 18, MISO 19, MOSI 23, SS и RST — из config.h. Питание 3.3 В.
#include <SPI.h>
#include <MFRC522.h>
#include "reader.h"

class RC522Reader : public Reader {
 public:
  RC522Reader(uint8_t ssPin, uint8_t rstPin) : rfid_(ssPin, rstPin) {}

  bool begin() override {
    SPI.begin();
    rfid_.PCD_Init();
    // 0x91 или 0x92 — живой модуль; 0x00/0xFF — нет связи по SPI (проверьте провода и питание 3.3 В)
    byte v = rfid_.PCD_ReadRegister(MFRC522::VersionReg);
    Serial.printf("RC522 version: 0x%02X\n", v);
    return v != 0x00 && v != 0xFF;
  }

  void startInventory() override { active_ = true; }
  void stopInventory() override { active_ = false; }

  void poll(std::vector<Tag>& out) override {
    if (!active_) return;
    if (!rfid_.PICC_IsNewCardPresent() || !rfid_.PICC_ReadCardSerial()) return;

    String uid;
    for (byte i = 0; i < rfid_.uid.size; i++) {
      if (rfid_.uid.uidByte[i] < 0x10) uid += '0';
      uid += String(rfid_.uid.uidByte[i], HEX);
    }
    uid.toUpperCase();
    // Halt: метка замолкает, пока её не уберут из поля, так одна карта не шлётся сотни раз
    rfid_.PICC_HaltA();
    out.push_back({uid, NO_RSSI});
  }

 private:
  MFRC522 rfid_;
  bool active_ = false;
};

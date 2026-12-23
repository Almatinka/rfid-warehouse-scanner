#pragma once
// Интерфейс драйвера ридера. main.cpp ничего не знает о конкретном модуле:
// R200 (UHF) и, например, RC522 (HF) взаимозаменяемы, если реализуют этот класс.
#include <Arduino.h>
#include <vector>

struct Tag {
  String epc;     // hex-строка, у RC522 — UID
  int rssi;       // dBm; если ридер не умеет RSSI — NO_RSSI
};

const int NO_RSSI = 127;

class Reader {
 public:
  virtual ~Reader() {}
  virtual bool begin() = 0;
  // Начать непрерывный опрос (курок нажат) / остановить (отпущен).
  virtual void startInventory() = 0;
  virtual void stopInventory() = 0;
  // Забрать метки, прочитанные с прошлого вызова. Вызывать часто из loop().
  virtual void poll(std::vector<Tag>& out) = 0;
};

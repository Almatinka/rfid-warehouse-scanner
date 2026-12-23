#pragma once
// Драйвер UHF-модуля R200 (чип Magic RF / протокол как у JRD-100), UART 115200.
//
// Формат кадра:  BB | Type | Cmd | PL_hi | PL_lo | Params... | Checksum | 7E
//   Type: 00 — команда, 01 — ответ, 02 — уведомление (прочитанная метка)
//   Checksum = младший байт суммы от Type до последнего байта Params
//
// Уведомление о метке (Cmd 0x22): Params = RSSI(1, signed dBm) | PC(2) | EPC(N) | CRC(2)
#include "reader.h"

class R200Reader : public Reader {
 public:
  R200Reader(HardwareSerial& port, int rx, int tx, int powerDbm) : port_(port), rx_(rx), tx_(tx), power_(powerDbm) {}

  bool begin() override {
    port_.begin(115200, SERIAL_8N1, rx_, tx_);
    delay(100);
    // Регион: 0x03 — Европа 865–868 МГц (разрешённый диапазон в Казахстане).
    uint8_t region[] = {0x03};
    send(0x07, region, 1);
    // Мощность: в сотых dBm, big-endian.
    uint16_t p = power_ * 100;
    uint8_t pw[] = {uint8_t(p >> 8), uint8_t(p & 0xFF)};
    send(0xB6, pw, 2);
    return true;  // TODO: читать ответ на 0x03 (информация о модуле) и проверять, что модуль жив
  }

  void startInventory() override {
    // Multi-poll: 0x22 — reserved, 0xFFFF — «опрашивать до команды стоп».
    uint8_t params[] = {0x22, 0xFF, 0xFF};
    send(0x27, params, 3);
  }

  void stopInventory() override { send(0x28, nullptr, 0); }

  void poll(std::vector<Tag>& out) override {
    while (port_.available()) {
      uint8_t b = port_.read();
      if (len_ == 0 && b != 0xBB) continue;  // ждём начала кадра
      buf_[len_++] = b;
      if (len_ >= sizeof(buf_)) { len_ = 0; continue; }  // мусор — сбрасываем
      if (len_ >= 5) {
        uint16_t pl = (buf_[3] << 8) | buf_[4];
        size_t total = 5 + pl + 2;
        if (total > sizeof(buf_)) { len_ = 0; continue; }
        if (len_ == total) {
          if (buf_[total - 1] == 0x7E && checksumOk(total)) handleFrame(out);
          len_ = 0;
        }
      }
    }
  }

 private:
  HardwareSerial& port_;
  int rx_, tx_, power_;
  uint8_t buf_[64];
  size_t len_ = 0;

  void send(uint8_t cmd, const uint8_t* params, uint16_t n) {
    uint8_t sum = 0x00 + cmd + (n >> 8) + (n & 0xFF);
    port_.write(0xBB);
    port_.write(0x00);
    port_.write(cmd);
    port_.write(uint8_t(n >> 8));
    port_.write(uint8_t(n & 0xFF));
    for (uint16_t i = 0; i < n; i++) { port_.write(params[i]); sum += params[i]; }
    port_.write(sum);
    port_.write(0x7E);
  }

  bool checksumOk(size_t total) {
    uint8_t sum = 0;
    for (size_t i = 1; i < total - 2; i++) sum += buf_[i];
    return sum == buf_[total - 2];
  }

  void handleFrame(std::vector<Tag>& out) {
    uint8_t type = buf_[1], cmd = buf_[2];
    uint16_t pl = (buf_[3] << 8) | buf_[4];
    if (type != 0x02 || cmd != 0x22 || pl < 5) return;  // нас интересуют только метки
    const uint8_t* p = buf_ + 5;
    int rssi = (int8_t)p[0];
    size_t epcLen = pl - 1 - 2 - 2;  // минус RSSI, PC, CRC
    String epc;
    for (size_t i = 0; i < epcLen; i++) {
      if (p[3 + i] < 0x10) epc += '0';
      epc += String(p[3 + i], HEX);
    }
    epc.toUpperCase();
    out.push_back({epc, rssi});
  }
};

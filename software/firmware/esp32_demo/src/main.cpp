// Автономное демо RFID-сканера: без ноутбука, сервера и настройки сети.
//
// ESP32 поднимает свою Wi-Fi сеть и веб-страницу:
//   1) подключите телефон к сети DEMO_SSID (пароль DEMO_PASSWORD);
//   2) откройте в браузере http://192.168.4.1;
//   3) выберите режим «Инвентаризация» или «Подсчёт»;
//   4) зажмите курок и подносите метки — список и счётчик обновляются сразу.
//
// Индикация как в основной прошивке: жёлтый — инвентаризация, зелёный — подсчёт,
// короткий тик — метка прочитана, красная вспышка — курок нажат без режима,
// три длинных красных при старте — RC522 не отвечает.
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <WebServer.h>
#include "config.h"

#define DEMO_SSID     "RFID-Scanner"
#define DEMO_PASSWORD "kbtu2026"      // минимум 8 символов
#define MAX_TAGS      200

MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);
WebServer server(80);

struct TagInfo {
  String uid;
  String name;
  uint32_t reads;
  uint32_t lastMs;
};
TagInfo tags[MAX_TAGS];
int tagCount = 0;
uint32_t totalReads = 0;
String mode = "idle";        // idle | inventory | count
bool noTrigger = false;      // сканировать без курка (если рукоятка ещё не собрана)
bool trigger = false;
bool rc522ok = false;

// ---------- индикация ----------
void led(bool r, bool g, bool y) {
  digitalWrite(PIN_LED_R, r);
  digitalWrite(PIN_LED_G, g);
  digitalWrite(PIN_LED_B, y);
}
void ledForMode() {
  if (mode == "inventory") led(0, 0, 1);
  else if (mode == "count") led(0, 1, 0);
  else led(0, 0, 0);
}

// ---------- метки ----------
int findTag(const String& uid) {
  for (int i = 0; i < tagCount; i++)
    if (tags[i].uid == uid) return i;
  return -1;
}

void onTag(const String& uid) {
  totalReads++;
  int i = findTag(uid);
  bool isNew = i < 0;
  if (isNew && tagCount < MAX_TAGS) {
    i = tagCount++;
    tags[i] = {uid, "", 0, 0};
  }
  if (i >= 0) {
    tags[i].reads++;
    tags[i].lastMs = millis();
  }
  Serial.printf("Метка %s%s\n", uid.c_str(), isNew ? " (новая)" : "");
  // новая метка — звонче и дольше, повторная — короткий тик
  tone(PIN_BUZZER, isNew ? 2700 : 2200, isNew ? 70 : 15);
  led(0, 0, 0);
  delay(40);
  ledForMode();
}

// ---------- веб ----------
String jsonEscape(const String& s) {
  String o;
  for (char c : s) {
    if (c == '"' || c == '\\') { o += '\\'; o += c; }
    else if ((uint8_t)c >= 0x20) o += c;
  }
  return o;
}

void handleState() {
  String j;
  j.reserve(256 + tagCount * 80);
  j += "{\"mode\":\"" + mode + "\",\"trigger\":" + String(trigger ? "true" : "false");
  j += ",\"noTrigger\":" + String(noTrigger ? "true" : "false");
  j += ",\"rc522\":" + String(rc522ok ? "true" : "false");
  j += ",\"reads\":" + String(totalReads) + ",\"now\":" + String(millis()) + ",\"tags\":[";
  for (int i = 0; i < tagCount; i++) {
    if (i) j += ',';
    j += "{\"uid\":\"" + tags[i].uid + "\",\"name\":\"" + jsonEscape(tags[i].name) + "\",\"reads\":" +
         String(tags[i].reads) + ",\"last\":" + String(tags[i].lastMs) + "}";
  }
  j += "]}";
  server.send(200, "application/json", j);
}

void handleMode() {
  String m = server.arg("m");
  if (m == "idle" || m == "inventory" || m == "count") mode = m;
  if (server.hasArg("noTrigger")) noTrigger = server.arg("noTrigger") == "1";
  ledForMode();
  handleState();
}

void handleClear() {
  tagCount = 0;
  totalReads = 0;
  handleState();
}

void handleName() {
  int i = findTag(server.arg("uid"));
  if (i >= 0) tags[i].name = server.arg("name").substring(0, 32);
  handleState();
}

const char PAGE[] PROGMEM = R"HTML(<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RFID-сканер</title><style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f4f6f9;color:#1b2733}
header{background:#1b2733;color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:center}
header b{font-size:18px}#st{font-size:13px;opacity:.85}
main{padding:16px;max-width:640px;margin:auto}
.modes{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
button{font:inherit;border:0;border-radius:12px;padding:14px 8px;background:#fff;box-shadow:0 1px 3px #0002;font-weight:600}
button.on{background:#1f6feb;color:#fff}
.big{margin:16px 0;background:#fff;border-radius:16px;padding:18px;text-align:center;box-shadow:0 1px 3px #0002}
.big .n{font-size:72px;font-weight:800;line-height:1;color:#1f6feb}.big .l{color:#5b6b7b;margin-top:6px}
.trig{display:inline-block;margin-top:10px;padding:4px 10px;border-radius:20px;background:#e9edf2;font-size:13px}
.trig.on{background:#1a7f37;color:#fff}
.row{display:flex;justify-content:space-between;align-items:center;background:#fff;border-radius:12px;padding:12px 14px;margin:8px 0;box-shadow:0 1px 3px #0001}
.row.fresh{outline:3px solid #2da44e}.uid{font-family:ui-monospace,Menlo,monospace;font-size:14px}.nm{font-weight:700}
.cnt{font-size:13px;color:#5b6b7b;text-align:right}
.bar{display:flex;gap:8px;align-items:center;justify-content:space-between;margin:12px 0;font-size:14px}
.err{background:#ffebe9;color:#cf222e;border-radius:12px;padding:12px;margin-bottom:12px;font-weight:600}
.hint{color:#5b6b7b;font-size:14px;text-align:center;padding:20px}
</style></head><body>
<header><b>RFID-сканер · демо</b><span id="st">…</span></header>
<main>
<div id="err" class="err" hidden>RC522 не отвечает: проверьте питание 3.3V и провода</div>
<div class="modes"><button data-m="idle">Стоп</button><button data-m="inventory">Инвентаризация</button><button data-m="count">Подсчёт</button></div>
<div class="big"><div class="n" id="n">0</div><div class="l" id="l">уникальных меток</div><div class="trig" id="tr">курок отпущен</div></div>
<div class="bar"><label><input type="checkbox" id="nt"> сканировать без курка</label><button id="clr">Очистить</button></div>
<div id="list"></div>
</main><script>
const $=s=>document.querySelector(s);let S=null;
async function call(u){try{const r=await fetch(u,{method:u.startsWith('/api/state')?'GET':'POST'});S=await r.json();draw();$('#st').textContent='на связи';}catch(e){$('#st').textContent='нет связи';}}
function draw(){
 document.querySelectorAll('.modes button').forEach(b=>b.classList.toggle('on',b.dataset.m===S.mode));
 $('#err').hidden=S.rc522;$('#nt').checked=S.noTrigger;
 $('#n').textContent=S.tags.length;
 $('#l').textContent=S.mode==='count'?'меток подсчитано · чтений '+S.reads:S.mode==='inventory'?'уникальных меток найдено':'выберите режим, чтобы сканировать';
 const t=$('#tr');t.classList.toggle('on',S.trigger||S.noTrigger);t.textContent=S.noTrigger?'сканирование без курка':S.trigger?'курок зажат — сканирую':'курок отпущен';
 const tags=[...S.tags].sort((a,b)=>b.last-a.last);
 $('#list').innerHTML=tags.length?tags.map(g=>`<div class="row ${S.now-g.last<1500?'fresh':''}" data-u="${g.uid}"><div>${g.name?`<div class="nm">${esc(g.name)}</div>`:''}<div class="uid">${g.uid}</div></div><div class="cnt">×${g.reads}<br>${ago(S.now-g.last)}</div></div>`).join(''):'<div class="hint">Меток пока нет. Выберите режим, зажмите курок и поднесите метку к антенне.</div>';
}
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ago=ms=>ms<60000?Math.round(ms/1000)+' с назад':Math.round(ms/60000)+' мин назад';
document.querySelectorAll('.modes button').forEach(b=>b.onclick=()=>call('/api/mode?m='+b.dataset.m));
$('#nt').onchange=e=>call('/api/mode?m='+(S?S.mode:'idle')+'&noTrigger='+(e.target.checked?1:0));
$('#clr').onclick=()=>{if(confirm('Очистить список меток?'))call('/api/clear')};
$('#list').onclick=e=>{const r=e.target.closest('.row');if(!r)return;const n=prompt('Название метки (например, «Коробка 1»):');if(n!==null)call('/api/name?uid='+r.dataset.u+'&name='+encodeURIComponent(n))};
setInterval(()=>call('/api/state'),400);call('/api/state');
</script></body></html>)HTML";

void setupWeb() {
  server.on("/", HTTP_GET, [] { server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/api/state", HTTP_GET, handleState);
  server.on("/api/mode", HTTP_POST, handleMode);
  server.on("/api/clear", HTTP_POST, handleClear);
  server.on("/api/name", HTTP_POST, handleName);
  server.onNotFound([] { server.sendHeader("Location", "/"); server.send(302); });
  server.begin();
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_TRIGGER, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);

  SPI.begin();
  rfid.PCD_Init();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  rc522ok = v != 0x00 && v != 0xFF;
  Serial.printf("RC522 version: 0x%02X %s\n", v, rc522ok ? "OK" : "— НЕТ СВЯЗИ");
  if (!rc522ok) {
    for (int i = 0; i < 3; i++) { led(1, 0, 0); tone(PIN_BUZZER, 600, 300); delay(500); led(0, 0, 0); delay(200); }
  }

  WiFi.mode(WIFI_AP);
  WiFi.softAP(DEMO_SSID, DEMO_PASSWORD);
  Serial.printf("Wi-Fi сеть: %s, пароль: %s\n", DEMO_SSID, DEMO_PASSWORD);
  Serial.print("Откройте в браузере: http://");
  Serial.println(WiFi.softAPIP());
  setupWeb();
  tone(PIN_BUZZER, 2700, 80);   // готов
}

void loop() {
  server.handleClient();

  bool t = digitalRead(PIN_TRIGGER) == LOW;
  if (t != trigger) {
    trigger = t;
    if (trigger && mode == "idle") {      // курок без режима: «сначала выберите режим»
      led(1, 0, 0);
      tone(PIN_BUZZER, 800, 150);
      delay(150);
      ledForMode();
    }
  }

  bool scanning = rc522ok && mode != "idle" && (trigger || noTrigger);
  if (scanning && rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    String uid;
    for (byte i = 0; i < rfid.uid.size; i++) {
      if (rfid.uid.uidByte[i] < 0x10) uid += '0';
      uid += String(rfid.uid.uidByte[i], HEX);
    }
    uid.toUpperCase();
    rfid.PICC_HaltA();   // метка молчит, пока её не уберут из поля
    onTag(uid);
  }
  delay(5);
}

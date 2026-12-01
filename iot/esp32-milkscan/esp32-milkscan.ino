/*
 * MilkScan AI — ESP32 reception station at TRK-101 (source "physical_iot").
 *
 * One press of BOOT = one tanker sample:
 *   1. read pH (DFRobot SEN0161), conductivity (DFRobot DFR0300) and temperature (DS18B20),
 *      each with its acquisition status: valid · sensor_unavailable · uncalibrated · acquisition_error;
 *   2. POST a "measurement" record;
 *   3. evaluate locally (demonstration rule) and ROUTE locally: accept_to_reception drives the
 *      unloading-valve relay, reject_tanker lights the reject lamp — the station does not wait for the cloud;
 *   4. POST the "evaluation" record. The platform records it and sends production_start to the
 *      3D simulation only after a validated, non-duplicate favorable evaluation of a valid sample.
 *
 * Contract v2: POST /api/v1/ingest, X-Device-Id + X-Device-Key (mandatory). Idempotency key is
 * (deviceId, seq): seq is persisted in flash, incremented once per record and reused on retries.
 * Answers: 201 delivered · 409 duplicate = delivered · 422 invalid (kept by the platform) · 5xx retry.
 *
 * Libraries: ArduinoJson (v7), OneWire, DallasTemperature. Board: ESP32 Dev Module.
 * The evaluation rule is a configurable demonstration rule, not a validated model;
 * physico-chemical readings do not establish the microbiological safety of milk.
 */
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <time.h>
#include "config.h"

// ───────── wiring ─────────
const int PIN_PH = 34, PIN_EC = 35, PIN_TEMP = 4, PIN_BUTTON = 0;
const int PIN_ACCEPT = 26;   // relay: unloading valve / green lamp
const int PIN_REJECT = 27;   // red lamp: tanker refused
const int PIN_LED = 2;
const char *ASSET_TAG = "TRK-101";
const int MAX_ATTEMPTS = 6;

// ───────── calibration and demonstration rule (same thresholds as the 3D twin) ─────────
float PH_SLOPE = -5.70f, PH_OFFSET = 21.34f, EC_K = 1.0f;
const float EC_ALPHA = 0.02f;
const float PH_MIN = 6.4f, PH_MAX = 7.0f, EC25_MIN = 3.5f, EC25_MAX = 6.5f;
const char *MODEL = "regle-demo-v1";

OneWire oneWire(PIN_TEMP);
DallasTemperature tempSensor(&oneWire);
Preferences prefs;

// ───────── helpers ─────────
/** Next record sequence number, persisted so it keeps increasing across reboots. */
uint64_t nextSeq() {
  uint64_t s = prefs.getULong64("seq", 0) + 1;
  prefs.putULong64("seq", s);
  return s;
}

String isoNow() {
  time_t now = time(nullptr);
  struct tm t; gmtime_r(&now, &t);
  char s[25]; strftime(s, sizeof s, "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(s);
}

/** Averages the ADC; returns NAN when the input is stuck at a rail (unplugged / short). */
float readVolts(int pin, int n = 20) {
  uint32_t sum = 0; int rail = 0;
  for (int i = 0; i < n; i++) { uint32_t mv = analogReadMilliVolts(pin); sum += mv; if (mv < 20 || mv > 3250) rail++; delay(5); }
  return rail > n / 2 ? NAN : (sum / (float)n) / 1000.0f;
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);
}

/** Sends one record; retries the SAME body (same seq) on network errors and 5xx only. */
int post(const String &body, String &response) {
  for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    connectWifi();
    HTTPClient http;
    WiFiClientSecure secure;
    String url = String(API_URL) + "/api/v1/ingest";
    if (url.startsWith("https://")) {
      if (strlen(API_ROOT_CA) == 0) { Serial.println("HTTPS sans API_ROOT_CA : refusé"); return -1; }
      secure.setCACert(API_ROOT_CA);
      http.begin(secure, url);
    } else {
      http.begin(url);
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Id", DEVICE_ID);
    http.addHeader("X-Device-Key", DEVICE_KEY);
    http.setTimeout(8000);
    int code = http.POST(body);
    response = code > 0 ? http.getString() : "";
    http.end();
    if (code > 0 && code < 500) return code;  // 201 · 409 (delivered) · 4xx (kept and flagged) · 401
    Serial.printf("  essai %d/%d : %d, nouvel envoi du même seq\n", attempt, MAX_ATTEMPTS, code);
    delay(1000UL * attempt * attempt);
  }
  return -1;
}

void report(const char *what, int code, const String &resp) {
  JsonDocument a;
  deserializeJson(a, resp);
  Serial.printf("%s → HTTP %d %s · %s\n", what, code, (const char *)(a["outcome"] | "?"), (const char *)(a["status"] | "?"));
  for (JsonVariant r : a["reasons"].as<JsonArray>()) Serial.printf("   · %s\n", r.as<const char *>());
  if (!a["production"].isNull()) Serial.printf("   production %s : %s\n", (const char *)a["production"]["startEventId"], (const char *)a["production"]["status"]);
}

JsonDocument envelope(const char *type, uint64_t seq) {
  JsonDocument d;
  d["schemaVersion"] = 2;
  d["source"] = "physical_iot";
  d["deviceId"] = DEVICE_ID;
  d["seq"] = seq;
  d["type"] = type;
  d["assetTag"] = ASSET_TAG;
  d["eventTime"] = isoNow();
  return d;
}

void addReading(JsonArray rd, const char *q, float v, const char *unit, const char *status) {
  JsonObject r = rd.add<JsonObject>();
  r["quantity"] = q;
  if (isnan(v)) r["value"] = nullptr; else r["value"] = v;
  r["unit"] = unit;
  r["status"] = status;
}

// ───────── one sample ─────────
void takeSample() {
  digitalWrite(PIN_LED, HIGH);
  digitalWrite(PIN_ACCEPT, LOW);
  digitalWrite(PIN_REJECT, LOW);

  tempSensor.requestTemperatures();
  float t = tempSensor.getTempCByIndex(0);
  const char *tStatus = (t == DEVICE_DISCONNECTED_C) ? "sensor_unavailable" : "valid";
  if (t == DEVICE_DISCONNECTED_C) t = NAN;

  float vPh = readVolts(PIN_PH), vEc = readVolts(PIN_EC);
  const char *cal = PROBES_CALIBRATED ? "valid" : "uncalibrated";
  float ph = isnan(vPh) ? NAN : PH_SLOPE * vPh + PH_OFFSET;
  float ec = isnan(vEc) ? NAN : EC_K * (133.42f * vEc * vEc * vEc - 255.86f * vEc * vEc + 857.39f * vEc) / 1000.0f;
  float ec25 = (isnan(ec) || isnan(t)) ? NAN : ec / (1.0f + EC_ALPHA * (t - 25.0f));
  const char *phStatus = isnan(vPh) ? "acquisition_error" : cal;
  const char *ecStatus = isnan(vEc) ? "acquisition_error" : isnan(t) ? "sensor_unavailable" : cal;

  char sampleId[48];
  snprintf(sampleId, sizeof sampleId, "%s-%lu", DEVICE_ID, (unsigned long)time(nullptr));

  // 1. measurement
  uint64_t mSeq = nextSeq();
  JsonDocument m = envelope("measurement", mSeq);
  JsonObject mp = m["payload"].to<JsonObject>();
  mp["sampleId"] = sampleId;
  mp["tankerId"] = TANKER_ID;
  JsonArray rd = mp["readings"].to<JsonArray>();
  addReading(rd, "ph", ph, "pH", phStatus);
  addReading(rd, "conductivity", ec25, "mS/cm", ecStatus);
  addReading(rd, "temperature", t, "°C", tStatus);
  String body, resp;
  serializeJson(m, body);
  Serial.printf("\n%s : pH %.2f (%s) · EC25 %.2f (%s) · %.1f °C (%s)\n", sampleId, ph, phStatus, ec25, ecStatus, t, tStatus);
  int code = post(body, resp);
  report("mesure", code, resp);

  // 2. local evaluation and routing (works even if the platform is unreachable)
  bool usable = strcmp(phStatus, "valid") == 0 && strcmp(ecStatus, "valid") == 0 && strcmp(tStatus, "valid") == 0;
  bool favorable = usable && ph >= PH_MIN && ph <= PH_MAX && ec25 >= EC25_MIN && ec25 <= EC25_MAX;
  digitalWrite(favorable ? PIN_ACCEPT : PIN_REJECT, HIGH);
  Serial.printf("Routage local : %s\n", favorable ? "accept_to_reception (dépotage)" : "reject_tanker (camion refusé)");

  // 3. evaluation record (only once the measurement is stored: 201 or 409)
  if (code != 201 && code != 409) { digitalWrite(PIN_LED, LOW); return; }
  JsonDocument e = envelope("evaluation", nextSeq());
  JsonObject ep = e["payload"].to<JsonObject>();
  ep["evaluationId"] = String("EV-") + sampleId;
  ep["sampleId"] = sampleId;
  ep["decision"] = favorable ? "favorable" : "unfavorable";
  ep["route"] = favorable ? "accept_to_reception" : "reject_tanker";
  ep["model"] = MODEL;
  ep["basedOnSeq"].to<JsonArray>().add(mSeq);
  body = "";
  serializeJson(e, body);
  code = post(body, resp);
  report(favorable ? "évaluation favorable" : "évaluation défavorable", code, resp);
  digitalWrite(PIN_LED, LOW);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_ACCEPT, OUTPUT);
  pinMode(PIN_REJECT, OUTPUT);
  prefs.begin("milkscan", false);
  analogSetAttenuation(ADC_11db);
  tempSensor.begin();
  connectWifi();
  configTime(0, 0, "pool.ntp.org", "time.google.com");  // eventTime must be a real UTC time
  while (time(nullptr) < 1700000000) delay(300);
  Serial.printf("%s prêt (%s, seq %llu). BOOT = mesurer un échantillon.\n", DEVICE_ID, isoNow().c_str(), prefs.getULong64("seq", 0));
}

void loop() {
  if (digitalRead(PIN_BUTTON) == LOW) {
    delay(40);
    while (digitalRead(PIN_BUTTON) == LOW) delay(10);
    takeSample();
  }
}

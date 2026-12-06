/*
 * ESP32: pH + Conductivity (DJS-1) + Temperature (DS18B20) + LCD I2C 16x2
 * SMART LIQUID RECOGNITION: every liquid is recognised using BOTH pH and EC together.
 *
 * WIRING
 *   pH sensor out  --[10k]--+-- GPIO34   (+ [15k] to GND and [0.1uF] to GND at GPIO34)
 *   EC sensor AOUT --[10k]--+-- GPIO35   (+ [15k] to GND and [0.1uF] to GND at GPIO35)
 *   DS18B20 DATA -- GPIO4 (4.7k resistor between DATA and 3.3V), VCC 3.3V, GND
 *   LCD I2C: SDA -> GPIO21, SCL -> GPIO22, VCC -> 5V, GND -> GND   (classic ESP32)
 *   pH and EC modules: 5V -> ESP32 5V/VIN ; all GND connected together
 *
 * Libraries: LiquidCrystal I2C (Frank de Brabander), OneWire, DallasTemperature
 *            + PubSubClient (Nick O'Leary)  [secure MQTT over TLS, port 8883]
 * Serial Monitor: 115200 baud
 *
 * Network and broker settings live in config.h (copy config.example.h; config.h is ignored by git).
 * The readings reach the MilkScan platform through the MQTT bridge: backend/api, npm run iot:mqtt-bridge.
 */

#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <math.h>
#include <string.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <time.h>
#include "config.h"   // WIFI_SSID, WIFI_PASS, MQTT_HOST, MQTT_PORT, MQTT_USER, MQTT_PASS, MQTT_CLIENT_ID, topics

// ===================== PINS =====================
const int PH_PIN       = 34;
const int EC_PIN       = 35;
const int ONE_WIRE_BUS = 4;

const float DIVIDER_RATIO = (10000.0 + 15000.0) / 15000.0;   // 1.6667

// ===================== pH CALIBRATION (your values) =====================
const float voltageWater   = 3.566;  const float phWater   = 7.6;
const float voltageMilk    = 3.700;  const float phMilk    = 6.6;
const float voltageVinegar = 4.200;  const float phVinegar = 3.0;

// ===================== EC CALIBRATION =====================
// EC(mS/cm) = Voltage x 6.098 for this module type (milk 0.66 V -> about 4 mS/cm).
const int   N_EC = 2;
const float ecV[N_EC]  = {0.20, 3.30};
const float ecUS[N_EC] = {1220.0, 20122.0};
const float EC_TEMP_COEFF = 0.0185;   // 1.85 % per degC

// ===================== LIQUID PROFILES (edit to tune) =====================
// Each liquid = typical EC and typical pH, with a tolerance for each.
// EC is compared on a LOG scale (log10 of mS/cm), tolerance in log units:
//   0.10 = about +/-25 %,  0.30 = about x2 / ÷2,  0.45 = about x2.8 / ÷2.8
// A reading is matched to the liquid whose profile fits BOTH values best.
struct Profile { const char* name; float logEC; float sdEC; float pH; float sdPH; };
const int N_PROFILES = 4;
const Profile PROFILES[N_PROFILES] = {
  //  name          log10(EC mS/cm)   tol    pH    tol
  {"Water",        -0.35,           0.45,  7.4,  0.8 },   // EC ~0.1-1.5 mS/cm, neutral pH (bottled / tap)
  {"Milk",          0.66,           0.12,  6.6,  0.5 },   // EC ~4.6 mS/cm (3.5-6), pH ~6.6
  {"Salt water",    1.05,           0.30,  7.4,  0.7 },   // EC ~11 mS/cm (5-25), neutral pH
  {"Vinegar",       0.30,           0.30,  2.8,  0.6 },   // EC ~2 mS/cm, pH ~2.8 (acid)
};
const float EC_FLOOR   = 0.05;    // mS/cm: sensor cannot see weaker liquids than this
const float UNKNOWN_D2 = 10.0;    // combined distance above this = "Unknown"
const float EC_MAX_OK  = 20.0;    // mS/cm: sensor range limit
const float EC_RELIABLE_V = 0.15; // sensor volts: below this the EC signal is not reliable
                                  // (EC probe in air or in a very weak liquid, about < 1 mS/cm)

// ===================== OBJECTS =====================
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature tempSensor(&oneWire);
LiquidCrystal_I2C* lcd = nullptr;

char        shownName[16] = "Reading...";
int         shownConf = 0;
char        candName[16]  = "";
int         candCount = 0;
int         confAll[N_PROFILES];

// ===================== FUNCTIONS =====================
float readPinVolts(int pin) {
  const int N = 31, TRIM = 8;
  int s[N];
  for (int i = 0; i < N; i++) { s[i] = analogReadMilliVolts(pin); delay(2); }
  for (int i = 1; i < N; i++) {
    int key = s[i], j = i - 1;
    while (j >= 0 && s[j] > key) { s[j + 1] = s[j]; j--; }
    s[j + 1] = key;
  }
  long sum = 0;
  for (int i = TRIM; i < N - TRIM; i++) sum += s[i];
  return (sum / (float)(N - 2 * TRIM)) / 1000.0f;
}

float calculatePH(float voltage) {
  float ph;
  if (voltage <= voltageMilk)
    ph = phWater + (voltage - voltageWater) * (phMilk - phWater) / (voltageMilk - voltageWater);
  else
    ph = phMilk + (voltage - voltageMilk) * (phVinegar - phMilk) / (voltageVinegar - voltageMilk);
  if (ph < 0) ph = 0;
  if (ph > 14) ph = 14;
  return ph;
}

float voltageToEC(float v) {
  int i;
  if (v <= ecV[0])             i = 1;
  else if (v >= ecV[N_EC - 1]) i = N_EC - 1;
  else { i = 1; while (v > ecV[i]) i++; }
  float ec = ecUS[i - 1] + (v - ecV[i - 1]) * (ecUS[i] - ecUS[i - 1]) / (ecV[i] - ecV[i - 1]);
  return ec < 0 ? 0 : ec;
}

// Combined recognition: uses EC and pH TOGETHER for every liquid.
// d2 = ((logEC - profile.logEC)/sdEC)^2 + ((pH - profile.pH)/sdPH)^2   (smaller = better fit)
// Confidence = share of the best fit among all profiles (+ an "unknown" option).
const char* classify(float ecmS, float pH, int* confOut, int* bestIdx) {
  float x = log10f(fmaxf(ecmS, EC_FLOOR));
  float w[N_PROFILES];
  float w0 = expf(-0.5f * UNKNOWN_D2);          // weight of "none of them fits"
  float sum = w0, bestD2 = 1e9f;
  int best = 0;
  for (int i = 0; i < N_PROFILES; i++) {
    float zE = (x  - PROFILES[i].logEC) / PROFILES[i].sdEC;
    float zP = (pH - PROFILES[i].pH)    / PROFILES[i].sdPH;
    float d2 = zE * zE + zP * zP;
    w[i] = expf(-0.5f * d2);
    sum += w[i];
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  for (int i = 0; i < N_PROFILES; i++) confAll[i] = (int)(100.0f * w[i] / sum + 0.5f);
  *bestIdx = best;
  if (bestD2 > UNKNOWN_D2) { *confOut = (int)(100.0f * w0 / sum + 0.5f); return "Unknown"; }
  *confOut = confAll[best];
  return PROFILES[best].name;
}

// the shown name changes only after 3 identical results in a row (no flicker)
void updateShown(const char* n, int conf) {
  if (strcmp(n, candName) == 0) { if (candCount < 100) candCount++; }
  else { strncpy(candName, n, sizeof(candName) - 1); candName[sizeof(candName) - 1] = 0; candCount = 1; }
  if (candCount >= 3) { strcpy(shownName, candName); shownConf = conf; }
}

uint8_t findLcdAddress() {
  const uint8_t addrs[2] = {0x27, 0x3F};
  for (int i = 0; i < 2; i++) {
    Wire.beginTransmission(addrs[i]);
    if (Wire.endTransmission() == 0) return addrs[i];
  }
  return 0x27;
}

void showLcd(const char* name, int conf, float pH, float ecmS) {
  char t1[24], l1[24], t2[24], l2[24];
  if (conf > 99) conf = 99;
  snprintf(t1, sizeof(t1), "%-10.10s %3d%%", name, conf);
  snprintf(l1, sizeof(l1), "%-16.16s", t1);        // pad to 16 characters
  snprintf(t2, sizeof(t2), "pH%.2f %.2fmS", pH, ecmS);
  snprintf(l2, sizeof(l2), "%-16.16s", t2);
  lcd->setCursor(0, 0); lcd->print(l1);
  lcd->setCursor(0, 1); lcd->print(l2);
}

// ===================== SECURE MQTT LAYER (TLS) =====================
// Added layer: publishes pH, temperature and conductivity over MQTT + TLS (port 8883).
//  - Encryption: all traffic is encrypted with TLS (nobody on the WiFi can read it)
//  - No certificate to install on the ESP32 (broker identity is NOT verified)
//  - Client authentication: username / password
//  - Last Will: status topic goes "offline" (retained) if the ESP32 disappears
// It never blocks for long and never touches the sensor / classification logic.
// Settings (Wi-Fi, broker, user, topics) come from config.h.

const unsigned long MQTT_PUBLISH_MS = 5000;   // send a reading every 5 s
const unsigned long MQTT_RETRY_MS   = 10000;  // wait between broker reconnect attempts
const unsigned long WIFI_RETRY_MS   = 15000;  // wait between WiFi reconnect attempts

WiFiClientSecure secureClient;
PubSubClient     mqtt(secureClient);
unsigned long    lastWifiTry = 0, lastMqttTry = 0, lastPublish = 0;
bool             mqttTriedOnce = false;

void mqttBegin() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);               // non-blocking
  lastWifiTry = millis();
#ifdef MQTT_CA_CERT
  secureClient.setCACert(MQTT_CA_CERT);           // verify the broker (its certificate must name MQTT_HOST)
#else
  secureClient.setInsecure();                     // encrypted, but no certificate check
#endif
  secureClient.setHandshakeTimeout(8);            // seconds, limits TLS handshake blocking
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setSocketTimeout(5);                       // seconds
  mqtt.setKeepAlive(30);
}

// Call once per loop(). Handles WiFi, clock, broker connection and publishing.
void mqttService(float tempC, bool tempOk, float pH, bool phOk, float ecmS, bool ecOk, const char* liquid, int conf) {
  unsigned long now = millis();

  if (WiFi.status() != WL_CONNECTED) {
    if (now - lastWifiTry >= WIFI_RETRY_MS) { lastWifiTry = now; WiFi.reconnect(); }
    return;
  }

  if (!mqtt.connected()) {
    if (!mqttTriedOnce || now - lastMqttTry >= MQTT_RETRY_MS) {
      mqttTriedOnce = true; lastMqttTry = now;
      if (mqtt.connect(MQTT_CLIENT_ID, MQTT_USER, MQTT_PASS, TOPIC_STATUS, 1, true, "offline")) {
        mqtt.publish(TOPIC_STATUS, "online", true);
        Serial.println("[MQTT] connected (TLS)");
      } else {
        char err[100];
        secureClient.lastError(err, sizeof(err));
        Serial.printf("[MQTT] connect failed, rc=%d, tls: %s\n", mqtt.state(), err);
      }
    }
    return;
  }

  mqtt.loop();

  if (now - lastPublish >= MQTT_PUBLISH_MS) {
    lastPublish = now;
    char payload[256];
    // ec_ok = EC signal strong enough to trust (probe in the liquid); liquid / confidence = on-board recognition.
    snprintf(payload, sizeof(payload),
             "{\"ph\":%.2f,\"temperature_c\":%.2f,\"conductivity_mS_cm\":%.3f,"
             "\"ph_ok\":%s,\"temp_ok\":%s,\"ec_ok\":%s,\"liquid\":\"%s\",\"confidence\":%d}",
             pH, tempC, ecmS, phOk ? "true" : "false", tempOk ? "true" : "false",
             ecOk ? "true" : "false", liquid, conf);
    if (!mqtt.publish(TOPIC_DATA, payload)) Serial.println("[MQTT] publish failed");
  }
}

// ===================== SETUP / LOOP =====================
void setup() {
  Serial.begin(115200);
  delay(1000);
  analogReadResolution(12);
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(EC_PIN, ADC_11db);

  Wire.begin();                          // SDA = 21, SCL = 22
  uint8_t addr = findLcdAddress();
  lcd = new LiquidCrystal_I2C(addr, 16, 2);
  lcd->init();
  lcd->backlight();
  lcd->setCursor(0, 0); lcd->print("pH + EC + Temp");
  lcd->setCursor(0, 1); lcd->print("Starting...");

  tempSensor.begin();
  Serial.println();
  Serial.println("=== ESP32 SMART LIQUID ANALYZER (pH + EC + TEMP + LCD) ===");
  Serial.printf("LCD I2C address: 0x%02X | DS18B20 sensors: %d\n", addr, tempSensor.getDeviceCount());

  mqttBegin();                           // secure MQTT layer (non-blocking start)
}

void loop() {
  // temperature (used to compensate EC to 25 C)
  tempSensor.requestTemperatures();
  float tempC = tempSensor.getTempCByIndex(0);
  bool tempOk = (tempC != DEVICE_DISCONNECTED_C);
  if (!tempOk) tempC = 25.0;

  // pH
  float phPin = readPinVolts(PH_PIN);
  float phSensorV = phPin * DIVIDER_RATIO;
  float pH = calculatePH(phSensorV);
  bool phOk = (phSensorV > 2.0f);               // probe/module connected?

  // EC
  float ecPin = readPinVolts(EC_PIN);
  float ecSensorV = ecPin * DIVIDER_RATIO;
  float ec25 = voltageToEC(ecSensorV) / (1.0f + EC_TEMP_COEFF * (tempC - 25.0f));
  float ecmS = ec25 / 1000.0f;

  // recognition using both values together
  int conf = 0, bestIdx = 0;
  char nameBuf[16];
  const char* name;
  bool ecWeak = (ecSensorV < EC_RELIABLE_V);
  if (!phOk)                 name = "Check pH";
  else if (ecmS > EC_MAX_OK) name = "Too salty";
  else {
    name = classify(ecmS, pH, &conf, &bestIdx);
    if (ecWeak) {                       // EC cannot be trusted: lower the confidence and add "?"
      if (conf > 50) conf = 50;
      if (strcmp(name, "Unknown") != 0 && strlen(name) <= 9) {
        snprintf(nameBuf, sizeof(nameBuf), "%s?", name);
        name = nameBuf;
      }
    }
  }
  updateShown(name, conf);

  showLcd(shownName, shownConf, pH, ecmS);

  // serial
  Serial.println("-----------------------------------------");
  Serial.printf("Liquid      : %s (%d%% sure)\n", shownName, shownConf);
  if (phOk && ecmS <= EC_MAX_OK) {
    Serial.print("Fit         : ");
    for (int i = 0; i < N_PROFILES; i++) Serial.printf("%s %d%%  ", PROFILES[i].name, confAll[i]);
    Serial.println();
  }
  if (tempOk) Serial.printf("Temperature : %.2f C\n", tempC);
  else        Serial.println("Temperature : DS18B20 NOT DETECTED (using 25 C)");
  Serial.printf("pH          : %.2f   (sensor %.3f V)\n", pH, phSensorV);
  Serial.printf("EC (25 C)   : %.3f mS/cm = %.0f uS/cm | TDS~%.0f ppm   (sensor %.3f V)\n",
                ecmS, ec25, ec25 * 0.5f, ecSensorV);
  if (ecWeak && phOk)
    Serial.println("  NOTE: EC signal is very low = weak water OR the EC probe is NOT in the liquid. Put BOTH probes in the liquid.");
  Serial.println("-----------------------------------------");

  mqttService(tempC, tempOk, pH, phOk, ecmS, !ecWeak, shownName, shownConf);   // secure MQTT layer

  delay(500);
}

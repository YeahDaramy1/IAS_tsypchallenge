// Copy this file to config.h (ignored by git) and fill in your values.
#pragma once

// Wi-Fi: the same network as the PC that runs the Mosquitto broker (not a guest network).
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

// Mosquitto broker (TLS). MQTT_HOST = the broker PC's IPv4 address (ipconfig), e.g. "192.168.1.60".
const char*    MQTT_HOST      = "192.168.1.60";
const uint16_t MQTT_PORT      = 8883;
const char*    MQTT_USER      = "esp32user";          // created with mosquitto_passwd
const char*    MQTT_PASS      = "YOUR_MQTT_PASSWORD";
const char*    MQTT_CLIENT_ID = "esp32-liquid-01";    // unique per device
const char*    TOPIC_DATA     = "lab/liquid01/data";
const char*    TOPIC_STATUS   = "lab/liquid01/status";

// Optional: verify the broker's certificate (otherwise traffic is encrypted but the broker is not checked).
// Paste the broker's ca.crt / server.crt here. Its certificate must name MQTT_HOST (an IP needs a SAN entry):
// a certificate made with -subj "/CN=mosquitto" and reached by IP will be refused, so keep this commented then.
// #define MQTT_CA_CERT R"EOF(
// -----BEGIN CERTIFICATE-----
// ...
// -----END CERTIFICATE-----
// )EOF"

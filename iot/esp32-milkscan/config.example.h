// Copy to config.h (ignored by git) and fill in. Never commit real keys.
#pragma once

#define WIFI_SSID      "mon-wifi"
#define WIFI_PASSWORD  "mot-de-passe"

// API base URL. https:// in production (set API_ROOT_CA below); http:// only on a local test network.
#define API_URL        "http://192.168.1.10:3001"

// Must match a PLATFORM_DEVICES entry of the API: "esp32-recv-01:physical_iot:<key>"
#define DEVICE_ID      "esp32-recv-01"
#define DEVICE_KEY     "dev-esp32-key"

// Root CA (PEM) of the API's HTTPS certificate. Leave empty for http:// test networks.
#define API_ROOT_CA    ""

// Tanker identifier printed on the reception sheet (optional, may be changed per delivery).
#define TANKER_ID      "CIT-12"

// Set to 1 once the pH and conductivity probes have been calibrated (buffers 4/7, 12.88 mS/cm).
// While 0, readings are sent with status "uncalibrated" and can never trigger a production start.
#define PROBES_CALIBRATED 0

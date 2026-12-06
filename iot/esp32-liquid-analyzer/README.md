# ESP32 — analyseur de liquides (pH, conductivité, température)

Prototype de réception : sonde pH, conductivimètre DJS-1, sonde DS18B20 et écran LCD 16×2. Il reconnaît le
liquide (eau, lait, eau salée, vinaigre) à partir du pH **et** de la conductivité, et publie une mesure toutes les
5 s sur un broker **Mosquitto en TLS** (port 8883). Le pont MQTT de l'API transmet ensuite ces mesures à la
plateforme MilkScan. Câblage et étalonnage : voir l'en-tête de `esp32-liquid-analyzer.ino`.

```
ESP32 ──Wi-Fi/MQTT TLS──▶ Mosquitto (PC du broker) ──▶ pont MQTT (npm run iot:mqtt-bridge) ──▶ API ──▶ tableau de bord / usine 3D
```

## Mise en route

1. Arduino IDE : carte **ESP32 Dev Module** ; bibliothèques **LiquidCrystal I2C** (Frank de Brabander),
   **OneWire**, **DallasTemperature**, **PubSubClient** (Nick O'Leary).
2. Copier `config.example.h` en `config.h` (ignoré par git) et renseigner le Wi-Fi, l'adresse IP du PC qui fait
   tourner Mosquitto (`ipconfig`), l'utilisateur et le mot de passe MQTT.
3. Téléverser, ouvrir le moniteur série à 115200 bauds : `[MQTT] connected (TLS)` doit s'afficher.

## Message publié (`lab/liquid01/data`)

```json
{"ph":6.62,"temperature_c":4.31,"conductivity_mS_cm":4.812,"ph_ok":true,"temp_ok":true,"ec_ok":true,"liquid":"Milk","confidence":87}
```

- `ph_ok` : sonde pH branchée ; `temp_ok` : DS18B20 détectée (sinon la température vaut 25 °C par défaut) ;
  `ec_ok` : signal de conductivité exploitable (sonde dans le liquide).
- `liquid` / `confidence` : reconnaissance faite par l'ESP32, affichée par le pont. Ce n'est **pas** une
  décision d'acceptation du lait : le pont ne transmet que les mesures, jamais d'évaluation.
- `lab/liquid01/status` : `online` / `offline` (message retenu, dernière volonté).

Le pont transforme une valeur indisponible ou non fiable en lecture `sensor_unavailable` / `acquisition_error`
sans valeur, jamais en fausse mesure. Voir [`docs/iot.md` § 14](../../docs/iot.md).

## Sécurité

Par défaut le trafic est chiffré mais le broker n'est pas vérifié (`setInsecure`). Pour le vérifier, définir
`MQTT_CA_CERT` dans `config.h` avec le certificat du broker ; ce certificat doit alors porter l'adresse
`MQTT_HOST` (une IP doit figurer dans un champ SAN). Un certificat créé avec `-subj "/CN=mosquitto"` et joint
par son adresse IP sera refusé par l'ESP32.

## Broker sur un Mac (sans PC Windows)

Le broker Mosquitto peut tourner sur le Mac qui héberge la plateforme :

```bash
brew install mosquitto
ESP_USER=esp32yassine ESP_PASS=… BRIDGE_USER=macbridge BRIDGE_PASS=… ./mac/setup-local-broker.sh
./mac/start-local-broker.sh
```

- `setup-local-broker.sh` crée dans `~/milq/broker` une autorité de certification locale, un certificat TLS
  valable pour les adresses IP du Mac et `localhost`, les deux comptes (l'ESP32 publie seulement sur
  `lab/liquid01/#`, le pont lit seulement) et `mosquitto.conf` (port 8883, TLS, connexion obligatoire).
- Dans le croquis : `MQTT_HOST` = adresse IP du Mac (`ipconfig getifaddr en0`), même utilisateur et mot de passe
  que `ESP_USER` / `ESP_PASS`.
- Dans `backend/api/.env` : `MQTT_URL=mqtts://127.0.0.1:8883`, `MQTT_USER` / `MQTT_PASS` du pont,
  `MQTT_CA=~/milq/broker/ca.crt` (chemin complet), `MQTT_SKIP_HOSTNAME=0`.
- Si l'adresse IP du Mac change : relancer `setup-local-broker.sh` (le certificat est refait), puis
  `start-local-broker.sh`, et téléverser le croquis avec la nouvelle adresse.
- Après un redémarrage du Mac : `./mac/start-local-broker.sh`, puis `npm run iot:mqtt-bridge` dans `backend/api`.

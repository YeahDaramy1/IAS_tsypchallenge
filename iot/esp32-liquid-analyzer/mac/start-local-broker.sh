#!/usr/bin/env bash
# Starts the local broker in the background (log: $BROKER_DIR/mosquitto.log). Run setup-local-broker.sh first.
set -euo pipefail
BROKER_DIR="${BROKER_DIR:-$HOME/milq/broker}"
CONF="$BROKER_DIR/mosquitto.conf"
pkill -f "mosquitto -c $CONF" 2>/dev/null || true
sleep 0.5
nohup "$(brew --prefix mosquitto)/sbin/mosquitto" -c "$CONF" >> "$BROKER_DIR/mosquitto.log" 2>&1 &
sleep 1
if lsof -nP -iTCP:8883 -sTCP:LISTEN >/dev/null; then echo "Broker démarré : port 8883 (journal : $BROKER_DIR/mosquitto.log)"; else echo "Échec du démarrage, voir $BROKER_DIR/mosquitto.log"; tail -5 "$BROKER_DIR/mosquitto.log"; exit 1; fi

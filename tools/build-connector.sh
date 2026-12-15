#!/bin/sh
# Copies the shared modules into connector/lib and packages connector/eios-connector.zip (also served by the app).
set -e
cd "$(dirname "$0")/../connector"
mkdir -p lib && cp ../src/eios-core.js ../src/hazard-terms.js ../src/ids.js lib/
rm -f eios-connector.zip && zip -qr eios-connector.zip eios-connector.mjs package.json env.example README.md eios-connector.service eios-connector.timer lib
echo "connector/eios-connector.zip built"

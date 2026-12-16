#!/bin/sh
# Copies the shared modules into connector/lib and packages the connector as public/connector/eios-connector.zip,
# which the app serves for download (Configuration > EIOS).
set -e
cd "$(dirname "$0")/../connector"
mkdir -p lib ../public/connector && cp ../src/eios-core.js ../src/hazard-terms.js ../src/ids.js lib/
rm -f ../public/connector/eios-connector.zip
zip -qr ../public/connector/eios-connector.zip eios-connector.mjs package.json env.example README.md eios-connector.service eios-connector.timer lib
echo "public/connector/eios-connector.zip built"

#!/bin/bash
# deploy.sh — Run on the DigitalOcean server (alpha)
# Usage: ssh alpha "cd /opt/hypeon-website && bash deploy.sh"
set -e

echo "=== Hype On Media — Deploy ==="

cd /opt/hypeon-website
git pull origin main
npm ci
npm run build

pm2 reload hypeon-website --update-env

# El puerto se LEE de PM2, no se escribe aquí. Hasta el 2026-12-19 esta comprobación miraba el
# 3100, que es de otro servicio (el "Generate Materials" de n8n): o daba OK por el proceso
# equivocado, o daba FAIL con el sitio perfectamente vivo. Una comprobación que no comprueba el
# sitio es peor que ninguna, porque se lee como si lo hubiera comprobado.
PORT=$(pm2 describe hypeon-website 2>/dev/null | grep -oE "start -p [0-9]+" | grep -oE "[0-9]+$")
PORT=${PORT:-3400}

echo "=== Testing local response (port $PORT) ==="
for i in 1 2 3 4 5 6 7 8 9 10; do
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$PORT")
  [ "$STATUS" = "200" ] && break
  sleep 2   # el reload de PM2 tarda unos segundos en volver a escuchar
done
if [ "$STATUS" = "200" ]; then
  echo "OK — localhost:$PORT returns 200"
else
  echo "FAIL — localhost:$PORT returns $STATUS"
  exit 1
fi

echo "=== Testing the public site ==="
PUB=$(curl -s -o /dev/null -w "%{http_code}" --max-time 20 https://hypeon.media)
if [ "$PUB" = "200" ]; then
  echo "OK — https://hypeon.media returns 200"
else
  echo "FAIL — https://hypeon.media returns $PUB"
  exit 1
fi

echo "=== Verifying Orbit is unaffected ==="
ORBIT_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000)
if [ "$ORBIT_STATUS" = "200" ] || [ "$ORBIT_STATUS" = "302" ]; then
  echo "OK — Orbit at localhost:3000 returns $ORBIT_STATUS"
else
  echo "WARNING — Orbit at localhost:3000 returns $ORBIT_STATUS"
fi

echo "=== Deploy complete ==="

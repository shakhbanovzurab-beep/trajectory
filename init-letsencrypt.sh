#!/bin/bash
# Initializes Let's Encrypt certificates for subspecieaeternitatis.ru
# Run this ONCE before starting docker-compose

set -e

DOMAIN="subspecieaeternitatis.ru"
EMAIL="info@shakhbanov.org"
STAGING=0  # Set to 1 for testing to avoid rate limits

echo "==> Creating required directories..."
mkdir -p ./certbot/www ./certbot/conf

echo "==> Downloading recommended TLS parameters..."
curl -s https://raw.githubusercontent.com/certbot/certbot/master/certbot-nginx/certbot_nginx/_internal/tls_configs/options-ssl-nginx.conf > ./certbot/conf/options-ssl-nginx.conf
curl -s https://raw.githubusercontent.com/certbot/certbot/master/certbot/certbot/ssl-dhparams.pem > ./certbot/conf/ssl-dhparams.pem

echo "==> Creating dummy certificate for $DOMAIN..."
CERT_DIR="./certbot/conf/live/$DOMAIN"
mkdir -p "$CERT_DIR"
openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
  -keyout "$CERT_DIR/privkey.pem" \
  -out "$CERT_DIR/fullchain.pem" \
  -subj "/CN=localhost" 2>/dev/null

echo "==> Starting nginx with dummy certificate..."
docker compose up -d frontend

echo "==> Waiting for nginx to start..."
sleep 5

echo "==> Removing dummy certificate..."
rm -rf "$CERT_DIR"

echo "==> Requesting real certificate from Let's Encrypt..."
STAGING_ARG=""
if [ $STAGING -eq 1 ]; then
  STAGING_ARG="--staging"
fi

docker compose run --rm certbot certonly \
  --webroot \
  -w /var/www/certbot \
  -d "$DOMAIN" \
  -d "www.$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos \
  --no-eff-email \
  --force-renewal \
  $STAGING_ARG

echo "==> Reloading nginx with real certificate..."
docker compose exec frontend nginx -s reload

echo "==> Done! SSL certificate installed for $DOMAIN"
echo "==> Now run: docker compose up -d"

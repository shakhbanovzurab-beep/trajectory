#!/bin/bash
# ============================================================================
# Траектория — скрипт деплоя
# Домен: subspecieaeternitatis.ru | SSL: Let's Encrypt с автообновлением
# Использование: chmod +x start.sh && sudo ./start.sh
# ============================================================================

set -e

DOMAIN="subspecieaeternitatis.ru"
EMAIL="info@shakhbanov.org"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
err()  { echo -e "${RED}[✗]${NC} $1"; exit 1; }

# ============================================================================
# 1. Проверка root
# ============================================================================
if [ "$EUID" -ne 0 ]; then
  err "Запустите скрипт с правами root: sudo ./start.sh"
fi

echo ""
echo "=========================================="
echo "  Trajectory Deploy — $DOMAIN"
echo "=========================================="
echo ""

# ============================================================================
# 2. Установка Docker
# ============================================================================
if command -v docker &>/dev/null; then
  log "Docker уже установлен: $(docker --version | head -1)"
else
  warn "Docker не найден. Устанавливаю..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable docker --now
  log "Docker установлен: $(docker --version | head -1)"
fi

# Проверка docker compose
if docker compose version &>/dev/null; then
  log "Docker Compose: $(docker compose version --short)"
else
  err "Docker Compose plugin не установлен. Установите: apt install docker-compose-plugin"
fi

# ============================================================================
# 3. Проверка что порты 80/443 свободны
# ============================================================================
for PORT in 80 443; do
  if ss -tlnp | grep -q ":${PORT} "; then
    PID=$(ss -tlnp | grep ":${PORT} " | grep -oP 'pid=\K[0-9]+' | head -1)
    PROC=$(ps -p "$PID" -o comm= 2>/dev/null || echo "unknown")
    if [ "$PROC" != "docker-proxy" ]; then
      warn "Порт $PORT занят процессом '$PROC' (PID $PID). Останавливаю..."
      if [ "$PROC" = "nginx" ]; then
        systemctl stop nginx 2>/dev/null && systemctl disable nginx 2>/dev/null
        log "Системный nginx остановлен (используем nginx в Docker)"
      elif [ "$PROC" = "apache2" ] || [ "$PROC" = "httpd" ]; then
        systemctl stop apache2 2>/dev/null || systemctl stop httpd 2>/dev/null
        log "Apache остановлен"
      else
        err "Порт $PORT занят процессом '$PROC'. Освободите порт и перезапустите скрипт."
      fi
    fi
  fi
done
log "Порты 80 и 443 свободны"

# ============================================================================
# 4. Проверка DNS
# ============================================================================
RESOLVED_IP=$(dig +short "$DOMAIN" A @8.8.8.8 2>/dev/null | tail -1)
SERVER_IP=$(curl -s --max-time 5 ifconfig.me 2>/dev/null || curl -s --max-time 5 icanhazip.com 2>/dev/null)

if [ -z "$RESOLVED_IP" ]; then
  warn "DNS для $DOMAIN не найден. SSL-сертификат не будет получен."
  warn "Добавьте A-запись: $DOMAIN -> $SERVER_IP"
  SSL_POSSIBLE=false
elif [ "$RESOLVED_IP" != "$SERVER_IP" ]; then
  warn "DNS $DOMAIN -> $RESOLVED_IP, но IP сервера: $SERVER_IP"
  warn "SSL может не сработать если домен указывает не на этот сервер"
  SSL_POSSIBLE=true
else
  log "DNS настроен верно: $DOMAIN -> $RESOLVED_IP"
  SSL_POSSIBLE=true
fi

# ============================================================================
# 5. Проверка необходимых файлов
# ============================================================================
cd "$PROJECT_DIR"

[ -f backend/.env ]          || err "Файл backend/.env не найден!"
[ -f backend/Dockerfile ]    || err "Файл backend/Dockerfile не найден!"
[ -f frontend/Dockerfile ]   || err "Файл frontend/Dockerfile не найден!"
[ -f nginx/nginx.conf ]      || err "Файл nginx/nginx.conf не найден!"
[ -f docker-compose.yml ]    || err "Файл docker-compose.yml не найден!"
log "Все конфигурационные файлы на месте"

# ============================================================================
# 6. SSL-сертификат (dummy -> real)
# ============================================================================
mkdir -p certbot/www certbot/conf

CERT_DIR="certbot/conf/live/$DOMAIN"

if [ -f "$CERT_DIR/fullchain.pem" ] && [ -f "$CERT_DIR/privkey.pem" ]; then
  if openssl x509 -checkend 86400 -noout -in "$CERT_DIR/fullchain.pem" 2>/dev/null; then
    EXPIRY=$(openssl x509 -enddate -noout -in "$CERT_DIR/fullchain.pem" | cut -d= -f2)
    log "SSL-сертификат валиден (до $EXPIRY)"
    NEED_CERT=false
  else
    warn "SSL-сертификат истёк или истекает. Обновляю..."
    NEED_CERT=true
  fi
else
  NEED_CERT=true
fi

if [ "$NEED_CERT" = true ]; then
  if [ "$SSL_POSSIBLE" = false ]; then
    warn "Пропускаю получение SSL — DNS не настроен"
    warn "Создаю самоподписанный сертификат для запуска..."
    mkdir -p "$CERT_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
      -keyout "$CERT_DIR/privkey.pem" \
      -out "$CERT_DIR/fullchain.pem" \
      -subj "/CN=$DOMAIN" 2>/dev/null
    log "Самоподписанный сертификат создан (замените на Let's Encrypt после настройки DNS)"
  else
    log "Получаю SSL-сертификат Let's Encrypt..."

    # Шаг 1: dummy-сертификат чтобы nginx мог стартовать
    mkdir -p "$CERT_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
      -keyout "$CERT_DIR/privkey.pem" \
      -out "$CERT_DIR/fullchain.pem" \
      -subj "/CN=localhost" 2>/dev/null

    # Шаг 2: собираем и запускаем nginx с dummy-сертом
    log "Собираю Docker-образы..."
    docker compose build --quiet 2>&1 | tail -5

    log "Запускаю nginx с временным сертификатом..."
    docker compose up -d frontend 2>&1 | tail -5

    # Ждём nginx
    echo -n "  Жду запуск nginx"
    for i in $(seq 1 30); do
      if curl -s -o /dev/null http://localhost/.well-known/acme-challenge/ 2>/dev/null; then
        break
      fi
      echo -n "."
      sleep 1
    done
    echo ""

    # Шаг 3: удаляем dummy и получаем настоящий сертификат
    rm -rf "$CERT_DIR"

    CERT_DOMAINS="-d $DOMAIN"
    WWW_IP=$(dig +short "www.$DOMAIN" A @8.8.8.8 2>/dev/null | tail -1)
    if [ -n "$WWW_IP" ]; then
      CERT_DOMAINS="$CERT_DOMAINS -d www.$DOMAIN"
      log "www.$DOMAIN найден в DNS, включаю в сертификат"
    fi

    NETWORK_NAME=$(docker compose ps --format json 2>/dev/null | head -1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(list(d.get('Networks','').keys())[0] if isinstance(d.get('Networks'),dict) else '')" 2>/dev/null || echo "")
    if [ -z "$NETWORK_NAME" ]; then
      NETWORK_NAME="$(basename "$PROJECT_DIR" | tr '[:upper:]' '[:lower:]')_default"
    fi

    docker run --rm \
      -v "$PROJECT_DIR/certbot/www:/var/www/certbot" \
      -v "$PROJECT_DIR/certbot/conf:/etc/letsencrypt" \
      --network "$NETWORK_NAME" \
      certbot/certbot certonly \
        --webroot -w /var/www/certbot \
        $CERT_DOMAINS \
        --email "$EMAIL" \
        --agree-tos \
        --no-eff-email \
        --force-renewal 2>&1

    if [ -f "$CERT_DIR/fullchain.pem" ]; then
      EXPIRY=$(openssl x509 -enddate -noout -in "$CERT_DIR/fullchain.pem" | cut -d= -f2)
      log "SSL-сертификат Let's Encrypt получен! (до $EXPIRY)"

      # Перезагружаем nginx с настоящим сертификатом
      docker compose exec frontend nginx -s reload 2>/dev/null
      log "Nginx перезагружен с боевым SSL"
    else
      err "Не удалось получить SSL-сертификат. Проверьте DNS и логи."
    fi
  fi
fi

# ============================================================================
# 7. Копируем SSL-сертификаты для coturn (если есть)
# ============================================================================
if [ -f "$CERT_DIR/fullchain.pem" ] && [ -d coturn ]; then
  mkdir -p coturn/certs
  cp "$CERT_DIR/fullchain.pem" coturn/certs/fullchain1.pem 2>/dev/null || true
  cp "$CERT_DIR/privkey.pem" coturn/certs/privkey1.pem 2>/dev/null || true
  log "SSL-сертификаты скопированы для coturn"
fi

# ============================================================================
# 8. Сборка и запуск всех сервисов
# ============================================================================
log "Собираю Docker-образы..."
docker compose build 2>&1 | tail -5

log "Запускаю все сервисы..."
docker compose up -d 2>&1 | tail -10

# Ждём пока всё поднимется
echo -n "  Жду запуск сервисов"
for i in $(seq 1 20); do
  if docker compose exec -T backend python -c "print('ok')" &>/dev/null; then
    break
  fi
  echo -n "."
  sleep 1
done
echo ""

# ============================================================================
# 9. Проверка здоровья
# ============================================================================
echo ""
echo "=========================================="
echo "  Проверка сервисов"
echo "=========================================="
echo ""

ALL_OK=true

# Redis
if docker compose exec -T redis redis-cli ping 2>/dev/null | grep -q PONG; then
  log "Redis — работает"
else
  warn "Redis — не отвечает"
  ALL_OK=false
fi

# Backend
BACKEND_LOGS=$(docker compose logs backend --tail 20 2>&1)
if echo "$BACKEND_LOGS" | grep -q "Application startup complete"; then
  log "Backend API — работает"
else
  warn "Backend API — ожидание запуска..."
  sleep 10
  BACKEND_LOGS=$(docker compose logs backend --tail 20 2>&1)
  if echo "$BACKEND_LOGS" | grep -q "Application startup complete"; then
    log "Backend API — работает"
  else
    warn "Backend API — проверьте логи: docker compose logs backend"
    ALL_OK=false
  fi
fi

# HTTPS
HTTPS_STATUS=$(curl -sk -o /dev/null -w "%{http_code}" "https://$DOMAIN" 2>/dev/null || echo "000")
if [ "$HTTPS_STATUS" = "200" ]; then
  log "HTTPS ($DOMAIN) — работает"
else
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://$DOMAIN" 2>/dev/null || echo "000")
  if [ "$HTTP_STATUS" = "301" ]; then
    log "HTTP->HTTPS редирект работает"
  else
    warn "Фронтенд — HTTP $HTTPS_STATUS. Проверьте: docker compose logs frontend"
    ALL_OK=false
  fi
fi

# Certbot
if docker compose ps certbot 2>/dev/null | grep -q "Up"; then
  log "Certbot (автообновление SSL) — работает"
else
  warn "Certbot не запущен"
  ALL_OK=false
fi

# Coturn
if docker compose ps coturn 2>/dev/null | grep -q "Up"; then
  log "Coturn (TURN/STUN) — работает"
else
  warn "Coturn не запущен"
  ALL_OK=false
fi

# ============================================================================
# 10. Итог
# ============================================================================
echo ""
echo "=========================================="

if [ "$ALL_OK" = true ]; then
  echo -e "  ${GREEN}Деплой завершён успешно!${NC}"
else
  echo -e "  ${YELLOW}Деплой завершён с предупреждениями${NC}"
fi

echo "=========================================="
echo ""
echo "  Сайт:     https://$DOMAIN"
echo "  API:      https://$DOMAIN/api/docs"
echo ""
echo "  Полезные команды:"
echo "    docker compose ps              — статус сервисов"
echo "    docker compose logs -f         — логи всех сервисов"
echo "    docker compose logs backend -f — логи бэкенда"
echo "    docker compose restart         — перезапуск"
echo "    docker compose down            — остановка"
echo "    docker compose up -d --build   — пересборка и запуск"
echo ""
echo "  SSL автообновляется каждые 12 часов через Certbot."
echo ""

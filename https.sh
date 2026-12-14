#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
umask 077
unset WEB_PORT SECURE_COOKIE COMPOSE_PROJECT_NAME POSTGRES_PASSWORD
edge() { docker compose -p little-days-https -f compose.https.yaml "$@"; }
app() { docker compose -p little-days -f compose.yaml "$@"; }
fail() { echo "$*" >&2; exit 1; }
command -v ss >/dev/null || fail "请先安装 iproute2"
command -v curl >/dev/null || fail "请先安装 curl"
docker info >/dev/null
if [[ -z $(edge ps -q gateway) ]]; then
  for port in 80 8088; do
    listeners=$(ss -H -ltn "sport = :$port")
    if [[ -n $listeners ]]; then
      if [[ $port == 8088 && -f .env ]] && [[ $(app port web 80 2>/dev/null || true) == 127.0.0.1:8088 ]]; then
        continue
      fi
      fail "端口 $port 已被使用。请保留现有服务，检查 ss -lntp 'sport = :$port'"
    fi
  done
fi
if [[ -n $(ss -H -ltn 'sport = :18088') ]] && [[ $(app port web 80 2>/dev/null || true) != 127.0.0.1:18088 ]]; then
  fail "应用内部端口 18088 已被其他服务占用"
fi
if ! docker image inspect caddy:2.11-alpine >/dev/null 2>&1; then
  docker pull caddy:2.11-alpine || {
    docker pull public.ecr.aws/docker/library/caddy:2.11-alpine
    docker tag public.ecr.aws/docker/library/caddy:2.11-alpine caddy:2.11-alpine
  }
fi
edge run --rm --no-deps gateway caddy validate --config /etc/caddy/Caddyfile
bash deploy.sh --init
tmp=$(mktemp .env.XXXXXX)
trap 'rm -f -- "$tmp"' EXIT
sed -E '/^[[:space:]]*(export[[:space:]]+)?(WEB_PORT|SECURE_COOKIE)[[:space:]]*=/d' .env > "$tmp"
printf '\nWEB_PORT=18088\nSECURE_COOKIE=true\n' >> "$tmp"
mv -- "$tmp" .env
trap - EXIT

# 已构建好的项目可以直接启用 HTTPS，避免再次联网构建。
if docker image inspect little-days-api little-days-web postgres:16-alpine >/dev/null 2>&1; then
  app up -d --no-build --pull never db api
  app up -d --no-build --pull never --no-deps --force-recreate web
  for i in {1..60}; do
    if [[ $(curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:18088/api/me) == 401 ]]; then
      break
    fi
    sleep 2
  done
  app exec -T api node server/admin.ts
else
  bash deploy.sh
fi
edge up -d --force-recreate
url=https://139.224.104.168:8088
for i in {1..60}; do
  if curl --noproxy '*' --connect-to 139.224.104.168:8088:127.0.0.1:8088 --max-time 4 -fsS "$url/" >/dev/null 2>&1; then
    echo "本机 HTTPS 验证通过，请在外网打开 $url/"
    exit 0
  fi
  sleep 2
done
edge logs --tail=35 gateway
fail "HTTPS 尚未就绪。检查公网 IP、80 端口验证和证书签发日志。"

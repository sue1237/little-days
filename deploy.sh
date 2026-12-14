#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
umask 077

fail() { echo "错误：$*" >&2; exit 1; }
compose() { docker compose -p little-days --env-file .env -f compose.yaml "$@"; }
mode=${1:-deploy}
case "$mode" in
  deploy|--init|--update) ;;
  *) fail '用法：bash deploy.sh [--init] 或 bash update.sh' ;;
esac
docker compose version >/dev/null || fail "请安装 Docker Compose v2"
docker info >/dev/null || fail "请检查 Docker 服务与当前用户权限"
unset POSTGRES_PASSWORD AMAP_KEY AMAP_SECURITY_CODE SECURE_COOKIE WEB_PORT

if [[ ! -f .env ]] || grep -Eq '^POSTGRES_PASSWORD=[[:space:]]*$' .env; then
  [[ $mode != --update ]] || fail "更新需要原服务器 .env，请恢复原文件"
  volumes=$(docker volume ls -q)
  if grep -qx 'little-days_pg' <<< "$volumes"; then
    fail "检测到已有数据库，请恢复原 .env 中的数据库密码"
  fi
  password=$(openssl rand -hex 24) || fail "生成数据库密码需要 openssl"
  template=.env
  [[ -f .env ]] || template=.env.example
  tmp=$(mktemp .env.XXXXXX)
  trap 'rm -f -- "$tmp"' EXIT
  sed "s/^POSTGRES_PASSWORD=[[:space:]]*$/POSTGRES_PASSWORD=$password/" "$template" > "$tmp"
  mv -- "$tmp" .env
  trap - EXIT
fi
chmod 600 .env
compose config -q
echo "配置文件：$PWD/.env"
echo "地图可选，填写 AMAP_KEY 和 AMAP_SECURITY_CODE。启用 HTTPS 时设置 SECURE_COOKIE=true。"
[[ $mode != --init ]] || exit 0
command -v curl >/dev/null || fail "请先安装 curl"
if [[ $mode == --update ]]; then
  [[ -n $(compose ps -q api) && -n $(compose ps -q db) ]] || fail "更新前请确认 api 和 db 正在运行，首次部署请使用 bash deploy.sh"
fi

# 先构建，构建失败时保留正在运行的服务。
compose build api web
if [[ $mode == --update ]]; then
  backup=$(mktemp -d "backups/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
  echo "备份到 $PWD/$backup"
  # 暂停写入，保证照片和数据库对应。备份失败时恢复旧服务。
  trap 'compose start api || echo "请检查 API 状态" >&2' EXIT
  compose stop api
  compose exec -T db pg_dump -U days -d days -Fc > "$backup/days.dump"
  compose exec -T db pg_restore -l < "$backup/days.dump" >/dev/null
  container=$(compose ps -aq api)
  [[ -n $container ]] || fail "找不到用于备份的 API 容器"
  docker cp "$container:/app/data/." - > "$backup/photos.tar"
  tar -tf "$backup/photos.tar" >/dev/null
  touch "$backup/complete"
  compose start api
  trap - EXIT
fi
compose up -d db api
# 重建前端以刷新 Nginx 缓存的 API 容器地址。
compose up -d --no-deps --force-recreate web
address=$(compose port web 80)
[[ $address =~ ^127\.0\.0\.1:[0-9]+$ ]] || fail "无法确认网页端口，请检查 docker compose ps"
base_url="http://$address"
for attempt in {1..60}; do
  if curl -fsS --max-time 3 "$base_url/" >/dev/null 2>&1 &&
     [[ $(curl -s --max-time 3 -o /dev/null -w '%{http_code}' "$base_url/api/me") == 401 ]]; then
    if [[ $mode == deploy ]]; then
      compose exec -T api node server/admin.ts
    fi
    echo "小日子已就绪。反向代理目标 $base_url"
    exit 0
  fi
  sleep 2
done
fail "服务未就绪，请运行 docker compose logs --tail=80 api web db 排查"

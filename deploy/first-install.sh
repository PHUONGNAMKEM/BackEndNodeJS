#!/usr/bin/env bash
# =====================================================================
# Cài LẦN ĐẦU backend Goal lên VPS Ubuntu đã có Docker + nginx + certbot.
# Không sửa gì của app khác trên VPS. Chạy lại an toàn: bước đã làm thì bỏ qua,
# không ghi đè file env, không đổi mật khẩu đã tạo.
#
#   git clone https://github.com/PHUONGNAMKEM/BackEndNodeJS.git /root/goal-src
#   bash /root/goal-src/deploy/first-install.sh
#
# Mật khẩu sinh ngẫu nhiên, ghi thẳng vào file, KHÔNG in ra màn hình.
# =====================================================================
set -Eeuo pipefail
trap 'echo "LỖI ở dòng $LINENO: $BASH_COMMAND" >&2' ERR
step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die()  { echo "LỖI: $*" >&2; exit 1; }

APP=goal
PORT="${PORT:-3001}"
DOMAIN="${DOMAIN:-goal-api.ifanit.io.vn}"
CORS_ORIGINS="${CORS_ORIGINS:-https://goal.frontend.ifanit.io.vn}"
REPO_DIR=/root/$APP-src
ENV_FILE=/etc/$APP/$APP.env
DATA_DIR=/var/lib/$APP
NGINX_CONF=/etc/nginx/sites-available/$DOMAIN

[ "$(id -u)" -eq 0 ] || die "Chạy bằng root."
[ "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" = "$REPO_DIR" ] || die "Repo phải nằm ở $REPO_DIR"
for c in docker nginx certbot rsync openssl curl; do command -v "$c" >/dev/null || die "Thiếu $c trên VPS."; done

step "Kiểm tra port"
if ! systemctl is-active --quiet "$APP" && ss -Htln "sport = :$PORT" | grep -q .; then
    die "Port $PORT đã có tiến trình khác dùng."
fi
if [ ! -f /opt/db/docker-compose.yml ] && ss -Htln "sport = :3306" | grep -q .; then
    die "Port 3306 đã có tiến trình khác dùng."
fi
echo "Port $PORT và 3306 dùng được."

step "Node.js 22"
if ! command -v node >/dev/null; then
    # NEEDRESTART_MODE=l: chỉ liệt kê, không tự restart service khác (vd HRM)
    export NEEDRESTART_MODE=l NEEDRESTART_SUSPEND=1 DEBIAN_FRONTEND=noninteractive
    curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource.sh
    bash /tmp/nodesource.sh
    apt-get install -y --no-upgrade nodejs
    rm -f /tmp/nodesource.sh
fi
node -v

step "MySQL (Docker, chỉ nghe 127.0.0.1)"
install -d -m 700 /opt/db /opt/db/backups
[ -f /opt/db/docker-compose.yml ] || cp "$REPO_DIR/deploy/docker-compose.yml" /opt/db/docker-compose.yml
if [ ! -f /opt/db/.env ]; then
    (umask 077; echo "MYSQL_ROOT_PASSWORD=$(openssl rand -hex 16)" > /opt/db/.env)
fi
(cd /opt/db && docker compose up -d mysql)
MYSQL_PWD=$(sed -n 's/^MYSQL_ROOT_PASSWORD=//p' /opt/db/.env); export MYSQL_PWD
db() { docker exec -i -e MYSQL_PWD mysql mysql -uroot -N "$@"; }

# Lần đầu, image MySQL chạy một server tạm (port 0) rồi mới restart thành server thật:
# chỉ tiếp tục khi đăng nhập được VÀ server đang nghe port 3306.
for i in $(seq 1 90); do
    [ "$(db -e 'SELECT @@port' 2>/dev/null || true)" = "3306" ] && break
    [ "$i" -lt 90 ] || die "MySQL không lên. Xem: docker logs mysql --tail 50"
    sleep 2
done
[ "$(db -e 'SELECT @@lower_case_table_names')" = "1" ] \
    || die "MySQL không có lower_case_table_names=1 (phải đặt khi tạo volume). Dừng lại để không hỏng migration."
echo "MySQL sẵn sàng."

step "User hệ thống, thư mục, file env"
id "$APP" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA_DIR" --create-home --shell /usr/sbin/nologin "$APP"
install -d -o "$APP" -g "$APP" -m 750 "$DATA_DIR" "$DATA_DIR/uploads"
install -d -o "$APP" -g "$APP" "/opt/$APP"
install -d -m 755 "/etc/$APP"
if [ ! -f "$ENV_FILE" ]; then
    DB_PASS=$(openssl rand -hex 16)      # hex: không cần encode trong URL
    # '%': app kết nối qua cổng Docker nên MySQL thấy IP gateway, không phải localhost
    db <<SQL
CREATE DATABASE IF NOT EXISTS \`$APP\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$APP'@'%' IDENTIFIED BY '$DB_PASS';
ALTER USER '$APP'@'%' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON \`$APP\`.* TO '$APP'@'%';
SQL
    (umask 077; cat > "$ENV_FILE" <<ENV
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
CORS_ORIGINS=$CORS_ORIGINS
DATABASE_URL=mysql://$APP:$DB_PASS@127.0.0.1:3306/$APP
JWT_SECRET=$(openssl rand -hex 48)
JWT_EXPIRES_IN=7d
UPLOAD_DIR=$DATA_DIR/uploads
ENV
    )
    echo "Đã tạo database '$APP' và $ENV_FILE"
else
    echo "Giữ nguyên $ENV_FILE"
fi
chown "root:$APP" "$ENV_FILE"; chmod 640 "$ENV_FILE"

step "systemd service $APP"
cat > "/etc/systemd/system/$APP.service" <<UNIT
[Unit]
Description=Project Goal API (Node.js)
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=simple
User=$APP
Group=$APP
WorkingDirectory=/opt/$APP
ExecStart=/usr/bin/node --max-old-space-size=384 dist/app.js
EnvironmentFile=$ENV_FILE
Environment=HOME=$DATA_DIR
Restart=always
RestartSec=5
TimeoutStopSec=20
MemoryMax=512M
NoNewPrivileges=true
PrivateTmp=true
SyslogIdentifier=$APP

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable "$APP"

step "Build + chạy (auto-deploy.sh)"
FORCE=1 bash "$REPO_DIR/deploy/auto-deploy.sh"

step "Backup hằng ngày lúc 02:45, giữ 14 ngày"
cat > "/opt/db/backup-$APP.sh" <<'BACKUP'
#!/usr/bin/env bash
set -euo pipefail
umask 077
APP=goal
MYSQL_PWD=$(sed -n 's/^MYSQL_ROOT_PASSWORD=//p' /opt/db/.env); export MYSQL_PWD
d=/opt/db/backups; s=$(date +%Y%m%d_%H%M)
docker exec -e MYSQL_PWD mysql mysqldump -uroot --single-transaction --no-tablespaces "$APP" | gzip > "$d/.$APP.tmp"
mv "$d/.$APP.tmp" "$d/${APP}_$s.sql.gz"
# Ảnh lưu trên ổ đĩa (khi không dùng Cloudinary)
if [ -n "$(ls -A "/var/lib/$APP/uploads")" ]; then
    tar -czf "$d/${APP}_uploads_$s.tar.gz" -C "/var/lib/$APP" uploads
fi
find "$d" -name "${APP}_*.gz" -mtime +14 -delete
echo "$(date '+%F %T') backup OK: ${APP}_$s"
BACKUP
chmod 700 "/opt/db/backup-$APP.sh"
echo "45 2 * * * root /opt/db/backup-$APP.sh >> /var/log/$APP-backup.log 2>&1" > "/etc/cron.d/$APP-backup"
"/opt/db/backup-$APP.sh"

step "Khoá deploy cho GitHub Actions (chỉ chạy được auto-deploy.sh)"
KEY=/root/.ssh/${APP}_deploy
install -d -m 700 /root/.ssh
[ -f "$KEY" ] || ssh-keygen -t ed25519 -N '' -C "github-actions-$APP" -f "$KEY" -q
if ! grep -q "github-actions-$APP\$" /root/.ssh/authorized_keys 2>/dev/null; then
    cp -p /root/.ssh/authorized_keys "/root/.ssh/authorized_keys.bak-$APP" 2>/dev/null || true
    # dòng trống phía trước: phòng khi dòng cuối của file chưa xuống dòng
    printf '\nrestrict,command="/bin/bash %s/deploy/auto-deploy.sh" %s\n' "$REPO_DIR" "$(cat "$KEY.pub")" >> /root/.ssh/authorized_keys
    chmod 600 /root/.ssh/authorized_keys
fi
ssh-keygen -lf "$KEY.pub"

step "nginx + HTTPS: $DOMAIN"
nginx -t || die "Cấu hình nginx đang có lỗi từ trước, chưa động vào."
if [ ! -f "$NGINX_CONF" ]; then
    sed -e "s/__DOMAIN__/$DOMAIN/g" -e "s/__PORT__/$PORT/g" "$REPO_DIR/deploy/nginx-goal-api.conf" > "$NGINX_CONF"
    ln -s "$NGINX_CONF" "/etc/nginx/sites-enabled/$DOMAIN"
    if ! nginx -t; then
        rm -f "/etc/nginx/sites-enabled/$DOMAIN" "$NGINX_CONF"    # trả nginx về như cũ cho app khác
        die "Cấu hình nginx của $DOMAIN lỗi, đã gỡ ra."
    fi
    systemctl reload nginx
    sleep 2
fi
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
    certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos --register-unsafely-without-email \
        || die "Chưa xin được HTTPS. Kiểm tra DNS: $DOMAIN phải là bản ghi A trỏ về VPS, mây xám. Rồi chạy lại script này."
    sleep 2
fi
curl -fsS "https://$DOMAIN/health" && echo

step "XONG. App: systemctl status $APP | Log: journalctl -u $APP -f | Env: $ENV_FILE"

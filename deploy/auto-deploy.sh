#!/usr/bin/env bash
# =====================================================================
# Tự cập nhật app Node.js khi có code mới trên GitHub (gọi từ GitHub Actions qua SSH,
# khoá deploy bị ép chỉ chạy được script này).
#
#   1. git pull nhánh (chỉ fast-forward)
#   2. build trong thư mục tạm: npm ci → npm run build → (prisma migrate deploy)
#   3. lưu bản đang chạy → chép bản mới vào APP_DIR (giữ uploads/.env) → restart
#   4. health check; lỗi → tự quay về bản cũ
# Không đụng env, nginx, docker. Migration DB KHÔNG được rollback tự động.
#
# Chạy tay:            bash /root/<app>-src/deploy/auto-deploy.sh
# Ép build lại:        FORCE=1 bash /root/<app>-src/deploy/auto-deploy.sh
# =====================================================================
set -Eeuo pipefail

# ---------------- CẤU HÌNH ----------------
APP=goal                                  # tên app = tên service systemd = user hệ thống
REPO_DIR=/root/$APP-src
BRANCH=master                             # hoặc main
APP_DIR=/opt/$APP
PREV_DIR=/opt/$APP.prev
APP_USER=$APP
ENV_FILE=/etc/$APP/$APP.env
HEALTH_PATH=/health                       # route trả 200 không cần đăng nhập
USE_PRISMA_MIGRATE=auto                   # auto: chạy nếu có prisma/migrations; 0: không chạy
# Thư mục/file trong APP_DIR không được xoá khi đồng bộ (upload, file cấu hình đặt tay)
PROTECT=(/uploads/ /.env)
# ------------------------------------------

LOG=/var/log/$APP-deploy.log
REV_FILE=/var/lib/$APP-deploy.rev
SELF="$REPO_DIR/deploy/auto-deploy.sh"
export HOME=/root PATH=/usr/local/bin:/usr/bin:/bin:$PATH

say() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { say "LỖI: $*"; exit 1; }

# ---- Lần 1: khoá + log + git pull, rồi chạy lại bản script MỚI vừa pull ----
if [ -z "${DEPLOY_STAGE:-}" ]; then
    [ "$(id -u)" -eq 0 ] || die "Cần chạy bằng root."
    exec 9>"/run/$APP-deploy.lock"
    flock -n 9 || die "Đang có một lần deploy khác chạy. Thử lại sau."
    exec > >(tee -a "$LOG") 2>&1
    say "===== Bắt đầu deploy $APP ====="
    cd "$REPO_DIR" || die "Không thấy $REPO_DIR"
    OLD_REV=$(git rev-parse HEAD)
    git fetch --quiet origin "$BRANCH"
    NEW_REV=$(git rev-parse "origin/$BRANCH")
    if [ "$NEW_REV" = "$(cat "$REV_FILE" 2>/dev/null || true)" ] && [ -z "${FORCE:-}" ]; then
        say "Commit ${NEW_REV:0:7} đã được deploy rồi. Bỏ qua (FORCE=1 để ép chạy lại)."
        exit 0
    fi
    git merge --ff-only --quiet "origin/$BRANCH" \
        || die "Không fast-forward được: $REPO_DIR có sửa tay hoặc lịch sử bị viết lại. Xem 'git status'."
    say "Code: ${OLD_REV:0:7} -> ${NEW_REV:0:7}  $(git log -1 --format='%s')"
    export DEPLOY_STAGE=build
    exec bash "$SELF"
fi

# ---- Lần 2 (script mới): build + thay app + kiểm tra ----
command -v node >/dev/null || die "Chưa cài Node.js."
# Ưu tiên thấp: build không được làm chậm app khác trên cùng VPS
renice -n 10 -p $$ >/dev/null 2>&1 || true
ionice -c3 -p $$ >/dev/null 2>&1 || true
BUILD_DIR=$(mktemp -d "/tmp/$APP-build.XXXXXX")
trap 'rm -rf "$BUILD_DIR"' EXIT

say "Chép mã nguồn sang thư mục build tạm"
rsync -a --exclude .git --exclude node_modules "$REPO_DIR/" "$BUILD_DIR/"
cd "$BUILD_DIR"

# Nạp env của app (DATABASE_URL... cho prisma generate/migrate và cho bước build nếu cần)
set -a; [ -f "$ENV_FILE" ] && . "$ENV_FILE"; set +a
export NODE_ENV=development   # để npm ci cài cả devDependencies (typescript, prisma CLI) cho bước build

say "npm ci"
npm ci --no-audit --no-fund || die "npm ci lỗi. App đang chạy giữ nguyên bản cũ."
if [ -f prisma/schema.prisma ]; then
    say "prisma generate"
    npx prisma generate || die "prisma generate lỗi."
fi
if grep -q '"build"' package.json; then
    say "npm run build"
    npm run build || die "Build lỗi. App đang chạy giữ nguyên bản cũ."
fi
export NODE_ENV=production

if [ "$USE_PRISMA_MIGRATE" != "0" ] && [ -d prisma/migrations ]; then
    say "prisma migrate deploy (áp dụng migration mới vào DB)"
    npx prisma migrate deploy || die "Migration lỗi. App đang chạy giữ nguyên bản cũ (DB có thể đã áp dụng một phần)."
fi

FILTERS=()
for p in "${PROTECT[@]}"; do FILTERS+=(--filter="P $p"); done

sync_app() {
    mkdir -p "$APP_DIR"
    rsync -a --delete --exclude .git "${FILTERS[@]}" "$1/" "$APP_DIR/"
    chown -R "$APP_USER:$APP_USER" "$APP_DIR"
}

health() {
    local port code
    port=$(sed -nE 's/^PORT=([0-9]+).*/\1/p' "$ENV_FILE" | head -n1)
    port=${port:-3000}
    for _ in $(seq 1 30); do
        code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$HEALTH_PATH" || true)
        case "$code" in 2??|301|302|401) say "App phản hồi $code"; return 0 ;; esac
        sleep 2
    done
    say "App không phản hồi đúng (mã cuối: ${code:-000})"
    return 1
}

say "Lưu bản đang chạy vào $PREV_DIR"
if [ -d "$APP_DIR" ]; then
    mkdir -p "$PREV_DIR"
    rsync -a --delete --exclude '/uploads/' "$APP_DIR/" "$PREV_DIR/"
fi

say "Thay app mới và restart $APP"
sync_app "$BUILD_DIR"
systemctl restart "$APP"

if health; then
    git -C "$REPO_DIR" rev-parse HEAD > "$REV_FILE"
    say "===== Deploy THÀNH CÔNG: $(git -C "$REPO_DIR" log -1 --format='%h %s') ====="
    exit 0
fi

say "Bản mới lỗi -> quay về bản trước"
journalctl -u "$APP" -n 40 --no-pager || true
if [ -d "$PREV_DIR" ]; then
    sync_app "$PREV_DIR"
    systemctl restart "$APP"
    health && die "Deploy THẤT BẠI, đã quay về bản cũ (app vẫn chạy). Sửa lỗi rồi push lại."
fi
die "Deploy THẤT BẠI và bản cũ cũng không chạy. SSH vào xem: journalctl -u $APP -n 100"

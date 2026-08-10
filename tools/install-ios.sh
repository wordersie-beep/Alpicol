#!/usr/bin/env bash
#
# Build VoltHelm and install it on a connected iPhone — one command, no clicking
# through Xcode.
#
#   ./tools/install-ios.sh
#
# Everything Apple lets a script do, this does: dependencies, web build, native
# sync, code signing, compilation, and pushing the app onto the phone. Three
# things it cannot do, because Apple does not allow it:
#
#   1. Install Xcode (App Store, one time).
#   2. Add your Apple ID to Xcode (Settings → Accounts, one time).
#   3. Trust the developer certificate on the phone itself (one time, per the
#      instructions this prints at the end).
#
# NOTE: written on Linux and not run on a Mac, so every step checks itself and
# stops with a plain explanation rather than failing halfway through.

set -euo pipefail

cd "$(dirname "$0")/.."

BOLD=$'\033[1m'; DIM=$'\033[2m'; RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; OFF=$'\033[0m'
step() { printf '\n%s▸ %s%s\n' "$BOLD" "$1" "$OFF"; }
ok()   { printf '%s  ✓ %s%s\n' "$GREEN" "$1" "$OFF"; }
warn() { printf '%s  ! %s%s\n' "$YELLOW" "$1" "$OFF"; }
die()  { printf '\n%s✕ %s%s\n\n%s\n' "$RED" "$1" "$OFF" "${2:-}" >&2; exit 1; }

# Override if the default bundle id is taken (it will be, on a free Apple ID
# that someone else already used it with): BUNDLE_ID=com.yourname.volthelm ...
BUNDLE_ID="${BUNDLE_ID:-com.worders.volthelm}"

# ---------------------------------------------------------------- prerequisites
step "Проверяю окружение"

[[ "$(uname -s)" == "Darwin" ]] || die \
  "Это не macOS." \
  "Собрать приложение для iPhone можно только на Mac — таково правило Apple.
Запустите этот скрипт на MacBook."

command -v xcodebuild >/dev/null || die \
  "Xcode не установлен." \
  "Поставьте Xcode из App Store (бесплатно, ~7 ГБ), откройте его один раз,
согласитесь с лицензией, затем запустите скрипт снова."

# A bare Command Line Tools install has xcodebuild but cannot build an app.
if ! xcode-select -p 2>/dev/null | grep -q "Xcode.app"; then
  die "Xcode установлен, но не выбран как активный." \
      "Выполните:  sudo xcode-select -s /Applications/Xcode.app"
fi
ok "Xcode: $(xcodebuild -version | head -1)"

command -v node >/dev/null || die \
  "Node.js не установлен." \
  "Поставьте его с nodejs.org (версия LTS) или через Homebrew:  brew install node"
ok "Node: $(node --version)"

# ------------------------------------------------------------------- signing
step "Ищу вашу учётную запись Apple"

# Team id can be passed in; otherwise take the first signing identity Xcode
# knows about. A free Apple ID produces exactly one.
if [[ -z "${DEVELOPMENT_TEAM:-}" ]]; then
  DEVELOPMENT_TEAM="$(
    security find-identity -v -p codesigning 2>/dev/null \
      | grep -oE '\(([A-Z0-9]{10})\)' | head -1 | tr -d '()'
  )" || true
fi

if [[ -z "${DEVELOPMENT_TEAM:-}" ]]; then
  die "Не нашёл ни одной учётной записи для подписи." \
      "Откройте Xcode → Settings → Accounts → «+» → Apple ID и войдите
своим Apple ID (бесплатного достаточно). Затем запустите скрипт снова.

Если учётная запись есть, но скрипт её не видит, передайте её вручную:
  DEVELOPMENT_TEAM=XXXXXXXXXX ./tools/install-ios.sh"
fi
ok "Team: $DEVELOPMENT_TEAM"

# --------------------------------------------------------------------- device
step "Ищу подключённый iPhone"

DEVICES_JSON="$(mktemp)"
trap 'rm -f "$DEVICES_JSON"' EXIT
xcrun devicectl list devices --json-output "$DEVICES_JSON" >/dev/null 2>&1 || true

DEVICE_ID="$(
  python3 - "$DEVICES_JSON" <<'PY' 2>/dev/null || true
import json, sys
try:
    d = json.load(open(sys.argv[1]))
except Exception:
    sys.exit(0)
for dev in d.get("result", {}).get("devices", []):
    props = dev.get("deviceProperties", {})
    conn = dev.get("connectionProperties", {})
    if conn.get("tunnelState") in ("connected", "available") or conn.get("pairingState") == "paired":
        print(dev.get("identifier", ""))
        print(props.get("name", "iPhone"), file=sys.stderr)
        break
PY
)"

if [[ -z "$DEVICE_ID" ]]; then
  die "Не вижу подключённого iPhone." \
      "Проверьте по порядку:
  1. Телефон подключён кабелем и разблокирован.
  2. На телефоне нажато «Доверять этому компьютеру».
  3. iOS 16 и новее: Настройки → Конфиденциальность и безопасность →
     Режим разработчика → включить (телефон перезагрузится).
Затем запустите скрипт снова."
fi
ok "Устройство: $DEVICE_ID"

# ----------------------------------------------------------------------- build
step "Собираю веб-часть"
npm install --silent
npm run build --silent
ok "Сборка готова"

step "Синхронизирую нативный проект"
# `sync` = copy the web build in + install CocoaPods dependencies.
npx cap sync ios
ok "Проект синхронизирован"

step "Компилирую и подписываю"
warn "Первый раз это занимает несколько минут"

ARCHIVE_DIR="$(mktemp -d)"
trap 'rm -f "$DEVICES_JSON"; rm -rf "$ARCHIVE_DIR"' EXIT

xcodebuild \
  -workspace ios/App/App.xcworkspace \
  -scheme App \
  -configuration Debug \
  -destination "id=$DEVICE_ID" \
  -derivedDataPath "$ARCHIVE_DIR" \
  -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" \
  PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE_ID" \
  CODE_SIGN_STYLE=Automatic \
  build \
  | grep -E '^(\*\*|error:|warning: .*(deprecat|signing)|Signing)' || true

APP_PATH="$(find "$ARCHIVE_DIR/Build/Products" -maxdepth 2 -name 'App.app' -type d | head -1)"
[[ -n "$APP_PATH" ]] || die \
  "Компиляция не дала готового приложения." \
  "Чаще всего причина одна: идентификатор «$BUNDLE_ID» уже занят чужой
учётной записью. Задайте свой и повторите:

  BUNDLE_ID=com.$(whoami).volthelm ./tools/install-ios.sh"
ok "Скомпилировано"

# --------------------------------------------------------------------- install
step "Устанавливаю на телефон"
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"

printf '\n%s✓ VoltHelm установлен%s\n\n' "$GREEN$BOLD" "$OFF"
cat <<'EOF'
Остался один шаг, который может сделать только владелец телефона — Apple
не разрешает подтверждать сертификат удалённо:

  Настройки → Основные → VPN и управление устройством
  → ваш Apple ID → «Доверять»

После этого приложение запускается с домашнего экрана.

Что проверить, по порядку от безопасного к рискованному:
  1. Приложение открывается, интерфейс на русском, вкладки работают.
  2. Вкладка «Поиск» — iOS спросит разрешение на Bluetooth.
  3. Появились ли ваши устройства и верно ли определён протокол.
  4. Добавьте одно, нажмите «Подключить».
  5. Прочитались ли настройки — здесь наиболее вероятен отказ:
     обмен по GATT ни разу не проверялся на живом железе.
  6. Запись — в последнюю очередь и на том устройстве, ошибку в котором
     вы можете себе позволить. Копия снимается сама, откат в один тап.

EOF
printf '%sПри бесплатном Apple ID приложение перестанет запускаться через 7 дней.\nЗапустите этот же скрипт снова — данные и добавленные устройства сохранятся.%s\n\n' "$DIM" "$OFF"

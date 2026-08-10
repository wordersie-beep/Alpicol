#!/usr/bin/env bash
#
# Build VoltHelm and install it on a connected Android phone.
#
#   ./tools/install-android.sh
#
# Android has none of iOS's restrictions: no Mac, no Apple ID, no signing
# ceremony, no seven-day expiry. If you have an Android phone to hand, this is
# by far the shortest path to seeing the app run against real hardware.

set -euo pipefail

cd "$(dirname "$0")/.."

BOLD=$'\033[1m'; RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; OFF=$'\033[0m'
step() { printf '\n%s▸ %s%s\n' "$BOLD" "$1" "$OFF"; }
ok()   { printf '%s  ✓ %s%s\n' "$GREEN" "$1" "$OFF"; }
warn() { printf '%s  ! %s%s\n' "$YELLOW" "$1" "$OFF"; }
die()  { printf '\n%s✕ %s%s\n\n%s\n' "$RED" "$1" "$OFF" "${2:-}" >&2; exit 1; }

step "Проверяю окружение"

command -v node >/dev/null || die "Node.js не установлен." \
  "Поставьте LTS-версию с nodejs.org или через пакетный менеджер."
ok "Node: $(node --version)"

# The Gradle wrapper needs a JDK; Android Studio ships one, so point at it when
# JAVA_HOME is not already set.
if [[ -z "${JAVA_HOME:-}" ]]; then
  for candidate in \
    "/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
    "/opt/android-studio/jbr" \
    "$HOME/.jdks"/*; do
    [[ -x "$candidate/bin/java" ]] && { export JAVA_HOME="$candidate"; break; }
  done
fi
command -v java >/dev/null || [[ -n "${JAVA_HOME:-}" ]] || die \
  "Не нашёл Java." \
  "Проще всего поставить Android Studio — он приносит JDK с собой:
https://developer.android.com/studio"
ok "Java: ${JAVA_HOME:-из PATH}"

ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
[[ -x "$ADB" ]] || ADB="$(command -v adb || true)"
[[ -n "$ADB" && -x "$ADB" ]] || die "Не нашёл adb." \
  "Он входит в Android SDK. Установите Android Studio и запустите его один раз."

step "Ищу подключённый телефон"
DEVICE_COUNT="$("$ADB" devices | grep -cw 'device' || true)"
if [[ "$DEVICE_COUNT" -eq 0 ]]; then
  die "Не вижу подключённого телефона." \
      "Проверьте по порядку:
  1. Телефон подключён кабелем и разблокирован.
  2. Настройки → О телефоне → семь раз нажать «Номер сборки»
     (включает режим разработчика).
  3. Настройки → Для разработчиков → Отладка по USB → включить.
  4. На телефоне подтвердить запрос «Разрешить отладку с этого компьютера».
Затем запустите скрипт снова."
fi
ok "Устройств подключено: $DEVICE_COUNT"

step "Собираю веб-часть"
npm install --silent
npm run build --silent
ok "Сборка готова"

step "Синхронизирую нативный проект"
npx cap sync android
ok "Проект синхронизирован"

step "Компилирую и устанавливаю"
warn "Первый раз Gradle скачивает зависимости — это несколько минут"
(cd android && ./gradlew installDebug)

printf '\n%s✓ VoltHelm установлен%s\n\n' "$GREEN$BOLD" "$OFF"
cat <<'EOF'
Приложение уже на телефоне, ничего подтверждать не нужно — просто откройте
его с домашнего экрана. Срока действия у сборки нет.

Что проверить, по порядку от безопасного к рискованному:
  1. Приложение открывается, интерфейс на русском, вкладки работают.
  2. Вкладка «Поиск» — Android спросит разрешение на Bluetooth.
  3. Появились ли ваши устройства и верно ли определён протокол.
  4. Добавьте одно, нажмите «Подключить».
  5. Прочитались ли настройки — здесь наиболее вероятен отказ:
     обмен по GATT ни разу не проверялся на живом железе.
  6. Запись — в последнюю очередь и на том устройстве, ошибку в котором
     вы можете себе позволить. Копия снимается сама, откат в один тап.

Если что-то пойдёт не так, снимите журнал и пришлите мне:
  adb logcat -d | grep -i -E 'volthelm|capacitor|bluetooth' > volthelm-log.txt

EOF

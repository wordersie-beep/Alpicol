#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Проверка C++-логики внутри ESPHome-конфигурации без сборки прошивки.

ЗАЧЕМ ЭТО НУЖНО
---------------
`esphome config` проверяет только схему YAML. Он НЕ смотрит внутрь лямбд:
опечатка в C++ всплывёт лишь на этапе полной компиляции, которая тянет
ESP-IDF и тулчейн (около гигабайта) и занимает минуты.

Этот скрипт достаёт тела лямбд из сгенерированного ESPHome `main.cpp`,
подставляет к ним автоматически построенные заглушки (сенсоры, глобальные
переменные, CAN-шина) и компилирует всё это обычным `g++ -fsyntax-only`.
Секунды вместо минут, и ловит именно те ошибки, которые схема пропускает.

ИСПОЛЬЗОВАНИЕ
-------------
    python3 tools/check_lambdas.py esphome/vw-crafter-can.yaml

Скрипт сам вызовет `esphome compile`, чтобы получить свежий `main.cpp`
(этап кодогенерации отрабатывает до скачивания тулчейна, поэтому даже
без интернета до компилятора дело доходит).

Требуется: esphome в PATH, g++ с поддержкой C++17.
Код возврата: 0 — всё чисто, 1 — есть ошибки компиляции, 2 — не нашёл блок.
"""

import glob
import io
import os
import re
import subprocess
import sys
import tempfile

# Блоки лямбд, которые проверяем. Каждый задаётся якорной строкой —
# фрагментом сгенерированного кода, по которому находим нужную лямбду.
# При добавлении новой крупной лямбды в YAML допишите сюда строку.
BLOCKS = [
    ("dispatcher",      "void %s(){\n%s\n}",                                                    "static const int NJOBS"),
    ("uds_response",    "void %s(std::vector<uint8_t> x, uint32_t can_id, bool rtr){\n%s\n}",   "if (!g_busy->value()) return;"),
    ("sniffer",         "void %s(std::vector<uint8_t> x, uint32_t can_id, bool rtr){\n%s\n}",   "g_frame_cnt->value()++;"),
    ("telemetry_alarm", "void %s(){\n%s\n}",                                                    "s_can_fps->publish_state"),
    ("park_capture",    "void %s(){\n%s\n}",                                                    "Зафиксировано место стоянки"),
    ("bus_map_dump",    "void %s(){\n%s\n}",                                                    "КАРТА ШИНЫ"),
    ("bus_map_clear",   "void %s(){\n%s\n}",                                                    "Карта шины очищена"),
    ("boot_restore",    "void %s(){\n%s\n}",                                                    "g_park_lat->value() != 0.0f"),
    ("arm_on",          "void %s(){\n%s\n}",                                                    "Охрана включена, точка отсчёта"),
    ("arm_off",         "void %s(){\n%s\n}",                                                    'ESP_LOGI("alarm", "Охрана снята")'),
    ("alarm_reset",     "void %s(){\n%s\n}",                                                    "Тревога сброшена вручную"),
    ("gear_text",       "std::string %s(){\n%s\nreturn std::string();\n}",                      "g[6] = {"),
    ("gps_fix",         "bool %s(){\n%s\nreturn false;\n}",                                     "s_sats->state"),
    ("led_blink",       "float %s(){\n%s\n}",                                                   "g_blink->value() ? 1.0f"),
]

# Заглушки типов ESPHome: ровно тот минимум, который трогают наши лямбды.
HEAD = r"""
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <math.h>
#include <string>
#include <vector>
#include <initializer_list>
using std::isnan;
static uint32_t millis() { return 0; }
#define ESP_LOGD(t, ...) do { (void) sizeof(t); } while (0)
#define ESP_LOGI(t, ...) do { (void) sizeof(t); } while (0)
#define ESP_LOGW(t, ...) do { (void) sizeof(t); } while (0)
#define ESP_LOGE(t, ...) do { (void) sizeof(t); } while (0)
namespace canbus { enum Error { ERROR_OK = 0, ERROR_FAIL = 1 }; }
template<class T> struct Global { T v{}; T &value() { return v; } };
struct Sensor { float state = NAN; void publish_state(float) {} };
struct BinarySensor { bool state = false; void publish_state(bool) {} };
struct TextSensor { void publish_state(const std::string &) {} };
struct Switch { bool state = false; };
struct Number { float state = 0; };
struct Button { void press() {} };
struct Canbus {
  canbus::Error send_data(uint32_t, bool, bool, const std::vector<uint8_t> &) {
    return canbus::ERROR_OK;
  }
};
"""

DECL_RE = re.compile(r"^static\s+([A-Za-z_][\w:<>, ]*?)\s*\*const\s+(\w+)\s*=")
LAMBDA_RE = re.compile(r"->\s*(void|bool|float|std::string|optional<[^>]*>)\s*\{")


def stub_for(name, cpp_type):
    """Подобрать заглушку под тип, объявленный ESPHome в main.cpp."""
    if "GlobalsComponent<" in cpp_type:
        inner = cpp_type[cpp_type.index("<") + 1:cpp_type.rindex(">")]
        return f"static Global<{inner}> *const {name} = new Global<{inner}>();"
    for marker, tpl in (
        ("Button",       "static Button *const {} = new Button();"),
        ("BinarySensor", "static BinarySensor *const {} = new BinarySensor();"),
        ("TextSensor",   "static TextSensor *const {} = new TextSensor();"),
        ("Sensor",       "static Sensor *const {} = new Sensor();"),
        ("Switch",       "static Switch *const {} = new Switch();"),
        ("Number",       "static Number *const {} = new Number();"),
    ):
        if marker in cpp_type:
            return tpl.format(name)
    if "ESP32Can" in cpp_type or "Canbus" in cpp_type:
        return f"static Canbus *const {name} = new Canbus();"
    return None


def extract(lines, anchor):
    """Вернуть тело лямбды, содержащей якорную строку."""
    hits = [i for i, l in enumerate(lines)
            if anchor in l and "//" not in l.split(anchor)[0]]
    if not hits:
        return None
    i = hits[0]
    j = i
    while j > 0 and not LAMBDA_RE.search(lines[j]):
        j -= 1
    depth = 0
    body = []
    for k in range(j, len(lines)):
        body.append(lines[k])
        depth += lines[k].count("{") - lines[k].count("}")
        if k > j and depth <= 0:
            break
    return re.sub(r"^\s*#line .*$", "", "\n".join(body[1:-1]), flags=re.M)


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    yaml_path = os.path.abspath(sys.argv[1])
    workdir = os.path.dirname(yaml_path)

    # secrets.yaml в git не хранится, а без него ESPHome не разберёт конфиг.
    # Если своего нет — кладём временную заглушку и убираем её за собой.
    # Чужой secrets.yaml не трогаем ни при каких условиях.
    secrets = os.path.join(workdir, "secrets.yaml")
    made_secrets = False
    if not os.path.exists(secrets):
        io.open(secrets, "w", encoding="utf-8").write(
            'wifi_ssid: "check"\n'
            'wifi_password: "checkcheck"\n'
            'ap_password: "checkcheck"\n'
            'api_key: "kBpTnB1KcNSxKQhbcRPfHUOh5t/e/bxpUM6EUlZ1XLg="\n'
            'ota_password: "checkcheck"\n')
        made_secrets = True
        print("Создан временный secrets.yaml (будет удалён).")

    print("Кодогенерация ESPHome…")
    try:
        # esphome compile упадёт на скачивании тулчейна, но main.cpp к тому
        # моменту уже сгенерирован — именно он нам и нужен.
        subprocess.run(["esphome", "compile", yaml_path],
                       cwd=workdir, capture_output=True)
    finally:
        if made_secrets:
            os.unlink(secrets)

    # Каталог сборки называется по ключу name: из YAML, а не по имени файла,
    # поэтому ищем перебором и берём самый свежий main.cpp.
    candidates = glob.glob(os.path.join(
        workdir, ".esphome", "build", "*", "src", "main.cpp"))
    if not candidates:
        print("ОШИБКА: main.cpp не найден — кодогенерация не отработала.")
        return 2
    main_cpp = max(candidates, key=os.path.getmtime)
    print(f"Найден {main_cpp}")

    src = io.open(main_cpp, encoding="utf-8").read()
    lines = src.split("\n")

    stubs = []
    seen = set()
    for line in lines:
        m = DECL_RE.match(line.strip())
        if not m or m.group(2) in seen:
            continue
        s = stub_for(m.group(2), m.group(1).strip())
        if s:
            stubs.append(s)
            seen.add(m.group(2))

    body = HEAD + "\n".join(sorted(stubs)) + "\n\n"
    found, missing = [], []
    for name, tpl, anchor in BLOCKS:
        code = extract(lines, anchor)
        if code is None:
            missing.append((name, anchor))
            continue
        body += (tpl % (name, code)) + "\n\n"
        found.append(name)
    body += "int main() { return 0; }\n"

    if missing:
        print("НЕ НАЙДЕНЫ блоки (изменился код или якорь):")
        for name, anchor in missing:
            print(f"   {name}: {anchor!r}")

    with tempfile.NamedTemporaryFile("w", suffix=".cpp", delete=False,
                                     encoding="utf-8") as fh:
        fh.write(body)
        tmp = fh.name

    print(f"Заглушек: {len(stubs)} | блоков на проверке: {len(found)} "
          f"({', '.join(found)})")
    res = subprocess.run(
        ["g++", "-std=gnu++17", "-Wall", "-Wextra",
         "-Wno-unused-parameter", "-Wno-unused-function",
         "-fsyntax-only", tmp],
        capture_output=True, text=True)
    os.unlink(tmp)

    if res.returncode == 0 and not res.stderr.strip():
        print("РЕЗУЛЬТАТ: ошибок и предупреждений нет.")
        return 1 if missing else 0

    print("РЕЗУЛЬТАТ: компилятор ругается.\n")
    print(res.stdout)
    print(res.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())

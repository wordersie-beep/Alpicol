#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Сверка entity_id между прошивкой ESPHome и файлами Home Assistant.

ЗАЧЕМ ЭТО НУЖНО
---------------
Имена сущностей в прошивке русские, а entity_id Home Assistant строит
транслитерацией в ASCII с последующим схлопыванием подчёркиваний. Достаточно
переименовать датчик в YAML — и автоматизация с панелью молча начнут ссылаться
в пустоту: Home Assistant не ругается на несуществующие сущности, просто
ничего не делает.

Скрипт считает entity_id ровно тем же способом, что ESPHome и Home Assistant
(esphome.helpers.sanitize + snake_case, затем схлопывание подчёркиваний),
и проверяет три вещи:
  1. нет ли конфликтов entity_id внутри самой прошивки;
  2. нет ли в пакете и на панели ссылок на несуществующие сущности;
  3. какие сущности прошивки нигде не используются.

ИСПОЛЬЗОВАНИЕ
-------------
    python3 tools/check_entities.py

Требуется: пакет esphome (для esphome.helpers), pyyaml.
Код возврата: 0 — всё сходится, 1 — есть конфликты или битые ссылки.
"""

import collections
import io
import os
import re
import sys

try:
    from esphome.helpers import sanitize, snake_case
except ImportError:
    print("Нужен пакет esphome: pip install esphome")
    sys.exit(2)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ESPHOME_YAML = os.path.join(ROOT, "esphome", "vw-crafter-can.yaml")
HA_FILES = [
    os.path.join(ROOT, "homeassistant", "vw_crafter.yaml"),
    os.path.join(ROOT, "homeassistant", "dashboard-crafter.yaml"),
]
DEVICE = "vw_crafter"

# Секция YAML -> домен Home Assistant. text_sensor и gps дают домен sensor.
SECTIONS = {
    "sensor:": "sensor",
    "binary_sensor:": "binary_sensor",
    "text_sensor:": "sensor",
    "switch:": "switch",
    "button:": "button",
    "number:": "number",
    "light:": "light",
    "gps:": "sensor",
}

# Сущности, которые создаёт не прошивка, а сам пакет Home Assistant,
# плюс уже существующие в системе.
EXTERNAL = {
    "sensor.furgon_mestopolozhenie",
    "sensor.furgon_zapas_khoda",
    "device_tracker.furgon_crafter",
    "alarm_control_panel.signalizatsiia_furgon",
    "device_tracker.c2_c3_f8_1e_df_1f",
}

# Имена действий, которые синтаксически неотличимы от entity_id.
SERVICES = {
    "button.press", "device_tracker.see", "switch.turn_off", "switch.turn_on",
    "light.turn_on", "light.turn_off", "alarm_control_panel.alarm_trigger",
    "alarm_control_panel.alarm_arm_away", "alarm_control_panel.alarm_disarm",
}

ENTITY_RE = re.compile(
    r"\b(?:sensor|binary_sensor|switch|button|number|light|device_tracker"
    r"|alarm_control_panel)\.[a-z0-9_]+")


def entity_id(domain, name):
    """Повторить путь ESPHome -> Home Assistant для одного имени."""
    object_id = sanitize(snake_case(name))
    slug = re.sub(r"_+", "_", f"{DEVICE}_{object_id}").strip("_")
    return f"{domain}.{slug}"


def collect_firmware_entities():
    text = io.open(ESPHOME_YAML, encoding="utf-8").read()
    domain = None
    result = []
    for line in text.split("\n"):
        stripped = line.strip()
        if line[:1] not in (" ", "#", "") and stripped in SECTIONS:
            domain = SECTIONS[stripped]
        m = re.match(r'^\s*name:\s*"(.+)"\s*$', line)
        if m and domain:
            result.append((entity_id(domain, m.group(1)), m.group(1)))
    return result


def main():
    entities = collect_firmware_entities()
    known = {e for e, _ in entities}
    problems = 0

    print(f"Сущностей в прошивке: {len(entities)}")

    counts = collections.Counter(e for e, _ in entities)
    clashes = {e: c for e, c in counts.items() if c > 1}
    if clashes:
        problems += 1
        print("\nКОНФЛИКТЫ entity_id внутри прошивки:")
        for eid in clashes:
            print(f"   {eid}")
            for e, n in entities:
                if e == eid:
                    print(f"      <- {n}")
    else:
        print("Конфликтов entity_id нет.")

    used = set()
    broken = []
    for path in HA_FILES:
        text = io.open(path, encoding="utf-8").read()
        for eid in sorted(set(ENTITY_RE.findall(text))):
            if eid in SERVICES:
                continue
            used.add(eid)
            if eid not in known and eid not in EXTERNAL:
                broken.append((os.path.basename(path), eid))

    if broken:
        problems += 1
        print("\nБИТЫЕ ССЫЛКИ (сущности не существует):")
        for f, eid in broken:
            print(f"   {f}: {eid}")
    else:
        print("Битых ссылок в пакете и на панели нет.")

    unused = sorted(known - used)
    print(f"\nВыведено в Home Assistant: {len(known & used)} из {len(known)}")
    if unused:
        print("Нигде не используются:")
        for eid in unused:
            print(f"   {eid}")

    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

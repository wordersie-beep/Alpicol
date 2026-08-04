#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Полная проверка проекта одной командой.

    python3 tools/check_all.py

Прогоняет три независимых проверки и печатает сводку:

  1. esphome config      — схема YAML прошивки;
  2. check_lambdas.py    — C++ внутри лямбд (esphome config туда не смотрит);
  3. check_entities.py   — entity_id: конфликты, битые ссылки, неиспользуемые;
  4. разбор YAML пакета и панели Home Assistant;
  5. актуальность сводного файла AUDIT-PACKAGE.md.

secrets.yaml в git не хранится, поэтому на время проверки создаётся временная
заглушка и удаляется после. Существующий secrets.yaml не трогается.

Требуется: esphome и g++ в PATH, pyyaml.
Код возврата: 0 — всё чисто, 1 — есть замечания.
"""

import hashlib
import io
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIRMWARE = os.path.join(ROOT, "esphome", "vw-crafter-can.yaml")
SECRETS = os.path.join(ROOT, "esphome", "secrets.yaml")
BUILD_DIR = os.path.join(ROOT, "esphome", ".esphome")
HA_FILES = [
    os.path.join(ROOT, "homeassistant", "vw_crafter.yaml"),
    os.path.join(ROOT, "homeassistant", "dashboard-crafter.yaml"),
]

STUB_SECRETS = (
    'wifi_ssid: "check"\n'
    'wifi_password: "checkcheck"\n'
    'ap_password: "checkcheck"\n'
    'api_key: "kBpTnB1KcNSxKQhbcRPfHUOh5t/e/bxpUM6EUlZ1XLg="\n'
    'ota_password: "checkcheck"\n'
)


def run(title, cmd, ok_marker):
    print(f"\n=== {title} ===")
    res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    out = (res.stdout or "") + (res.stderr or "")
    ok = ok_marker in out
    for line in out.strip().split("\n")[-6:]:
        print("   " + line)
    print("   -> " + ("OK" if ok else "ЗАМЕЧАНИЯ"))
    return ok


def check_audit_package():
    """Не разошёлся ли сводный файл с исходниками.

    Сверяются контрольные суммы из таблицы состава внутри AUDIT-PACKAGE.md
    с фактическими файлами. Пересобирать генератором здесь нельзя: генератор
    сам вызывает этот скрипт, получилась бы рекурсия.
    """
    print("\n=== 5/5 актуальность AUDIT-PACKAGE.md ===")
    pkg = os.path.join(ROOT, "AUDIT-PACKAGE.md")
    if not os.path.exists(pkg):
        print("   файла нет — соберите: python3 tools/make_audit_package.py")
        print("   -> ЗАМЕЧАНИЯ")
        return False
    text = io.open(pkg, encoding="utf-8").read()
    stale = []
    for m in re.finditer(r"^\| `([^`]+)` \| \d+ \| \d+ \| `([0-9a-f]{16})` \|$",
                         text, re.M):
        path, recorded = m.group(1), m.group(2)
        full = os.path.join(ROOT, path)
        if not os.path.exists(full):
            stale.append(f"{path}: файла больше нет")
            continue
        with open(full, "rb") as fh:
            actual = hashlib.sha256(fh.read()).hexdigest()[:16]
        if actual != recorded:
            stale.append(f"{path}: изменился после сборки")
    if stale:
        for line in stale:
            print("   " + line)
        print("   пересоберите: python3 tools/make_audit_package.py")
        print("   -> ЗАМЕЧАНИЯ")
        return False
    print("   сводный файл соответствует исходникам")
    print("   -> OK")
    return True


def check_ha_yaml():
    print("\n=== 4/5 YAML файлов Home Assistant ===")
    try:
        import yaml
    except ImportError:
        print("   pyyaml не установлен — проверка пропущена")
        return True
    ok = True
    for path in HA_FILES:
        try:
            yaml.safe_load(io.open(path, encoding="utf-8"))
            print(f"   ok: {os.path.basename(path)}")
        except Exception as exc:                      # noqa: BLE001
            ok = False
            print(f"   ОШИБКА в {os.path.basename(path)}: {exc}")
    print("   -> " + ("OK" if ok else "ЗАМЕЧАНИЯ"))
    return ok


def main():
    made_secrets = False
    if not os.path.exists(SECRETS):
        io.open(SECRETS, "w", encoding="utf-8").write(STUB_SECRETS)
        made_secrets = True

    try:
        results = [
            run("1/5 схема YAML прошивки",
                ["esphome", "config", FIRMWARE],
                "Configuration is valid"),
            run("2/5 C++ внутри лямбд",
                [sys.executable, os.path.join(ROOT, "tools", "check_lambdas.py"),
                 FIRMWARE],
                "ошибок и предупреждений нет"),
            run("3/5 сверка entity_id",
                [sys.executable, os.path.join(ROOT, "tools", "check_entities.py")],
                "Битых ссылок в пакете и на панели нет"),
            check_ha_yaml(),
            check_audit_package(),
        ]
    finally:
        if made_secrets and os.path.exists(SECRETS):
            os.unlink(SECRETS)
        # Каталог сборки — временный артефакт, в репозитории ему не место.
        shutil.rmtree(BUILD_DIR, ignore_errors=True)

    print("\n" + "=" * 46)
    if all(results):
        print("ИТОГ: все проверки пройдены, можно коммитить.")
        return 0
    print("ИТОГ: есть замечания — смотрите вывод выше.")
    return 1


if __name__ == "__main__":
    sys.exit(main())

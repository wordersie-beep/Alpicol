#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Сборка сводного файла AUDIT-PACKAGE.md для независимого аудита.

ЗАЧЕМ
-----
Один самодостаточный файл, который можно передать другой системе
искусственного интеллекта: в нём и техническое задание, и что сделано,
и обоснования решений, и результаты собственных проверок, и **весь
исходный код целиком**. Читателю не нужен доступ к репозиторию.

ИСПОЛЬЗОВАНИЕ
-------------
    python3 tools/make_audit_package.py

Пересобирать после любой правки исходников, иначе сводный файл разойдётся
с репозиторием. Проверка расхождения — `tools/check_all.py` этого не ловит,
поэтому просто запускайте генератор перед коммитом.
"""

import hashlib
import io
import os
import re
import subprocess
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "AUDIT-PACKAGE.md")

# Документы, включаемые как есть, в порядке чтения.
DOCS = [
    ("docs/brief.md",         "Часть 1. Техническое задание"),
    ("docs/decisions.md",     "Часть 2. Инженерные решения и ограничения"),
    ("docs/audit-2026-08.md", "Часть 3. Отчёт собственной ревизии"),
    ("docs/can-reference.md", "Часть 4. Справочник сигналов CAN/OBD-II"),
    ("esphome/README.md",     "Часть 5. Документация проекта"),
    ("CLAUDE.md",             "Часть 6. Правила работы в репозитории"),
]

# Исходный код, в порядке важности для аудита.
CODE = [
    ("esphome/vw-crafter-can.yaml",          "yaml", "Прошивка ESPHome: телеметрия, GPS, охрана"),
    ("homeassistant/vw_crafter.yaml",        "yaml", "Пакет Home Assistant: трекер, охрана, автоматизации"),
    ("homeassistant/dashboard-crafter.yaml", "yaml", "Панель Home Assistant"),
    ("tools/check_all.py",                   "python", "Запуск всех проверок"),
    ("tools/check_lambdas.py",               "python", "Проверка C++ внутри лямбд"),
    ("tools/check_entities.py",              "python", "Сверка entity_id"),
    ("tools/make_audit_package.py",          "python", "Генератор этого файла"),
    ("esphome/secrets.yaml.example",         "yaml", "Шаблон секретов"),
    (".gitignore",                           "text", "Исключения git"),
]

HEADER = """# Сводный файл проекта для независимого аудита

**Проект:** телеметрия и охрана фургона Volkswagen Crafter CR35 2013
(2.0 TDI CKTB, платформа 2E) в Home Assistant.
**Железо:** M5Stack ATOM Lite + ATOM CANBus Base (CA-IS3050G) + GPS AT6668.
**Собрано:** {today}. **Коммит:** `{commit}`. **Ветка:** `{branch}`.

Этот файл самодостаточен: в нём техническое задание, обоснования решений,
результаты собственных проверок и **весь исходный код целиком**. Доступ
к репозиторию для проверки не требуется.

---

## Как проводить аудит

Ниже — то, на что стоит смотреть в первую очередь. Список составлен
исполнителем и **не является исчерпывающим**: если найдёте то, чего здесь
нет, это тем более ценно.

### Что проверять по существу

1. **Формулы сигналов.** Часть 4 содержит таблицу с CAN ID, байтами,
   формулами, масштабами и источником каждого значения. Сверьте формулы
   с SAE J1979 и с кодом декодера в прошивке (обработчик `on_frame` для
   диапазона `0x700`). Ищите расхождения между таблицей и кодом.
2. **Реализация ISO-TP.** Одиночный кадр, первый кадр с отправкой Flow
   Control `30 00 00`, последовательные кадры, границы буфера, обработка
   отрицательных ответов и `NRC 0x78`. Проверьте на переполнение и на
   выход за границы вектора.
3. **Диспетчер опроса.** Гонки между обработчиком кадра и интервалом,
   привязка результата к правильной задаче, поведение при таймауте,
   корректность экспоненциального отката, невозможность вечной блокировки.
4. **Логика охраны.** Ложные срабатывания и, что важнее, **пропуски**:
   можно ли придумать сценарий угона, при котором тревога не сработает.
5. **Защита от bus-off.** Решение Р5 в части 2 — ключевое для
   круглосуточной работы. Проверьте, нет ли пути, на котором передача
   уходит в спящую шину.
6. **Пакет Home Assistant.** Шаблоны Jinja на исключения при
   `unknown`/`unavailable`, корректность условий, отсутствие ссылок на
   несуществующие сущности.
7. **Достоверность.** Часть 4 разделяет данные на стандартизированные,
   перенесённые с других платформ VAG и публично неизвестные. Проверьте,
   не выдано ли где-то предположение за факт.

### Что уже проверено исполнителем

Часть 3 — отчёт собственной ревизии: 18 найденных и исправленных дефектов,
включая 4 критических, а также список того, что проверялось и оказалось
корректным. **Повторная проверка этих мест приветствуется** — отчёт не
следует принимать на веру.

### Чего в файле нет и почему

Устройство не подключалось к реальному автомобилю. Всё, что нельзя
проверить без доступа к машине, перечислено в конце части 2 отдельной
таблицей с указанием последствий, если предположение окажется неверным.

---

## Результаты собственных проверок

Прогон на момент сборки этого файла:

```
{checks}
```

Воспроизвести: `python3 tools/check_all.py`

---

## Состав проекта

{filetable}

---
"""


def sha256(path):
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def fence_for(text):
    """Ограждение длиннее самой длинной последовательности обратных кавычек."""
    longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
    return "`" * max(3, longest + 1)


def git(*args):
    try:
        return subprocess.run(["git", *args], cwd=ROOT, capture_output=True,
                              text=True).stdout.strip()
    except Exception:                                    # noqa: BLE001
        return "?"


def run_checks():
    res = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check_all.py")],
                         cwd=ROOT, capture_output=True, text=True)
    out = (res.stdout or "") + (res.stderr or "")
    keep = []
    for line in out.split("\n"):
        s = line.strip()
        if (s.startswith("===") or s.startswith("-> ") or s.startswith("ИТОГ")
                or "Заглушек" in s or "Сущностей" in s or "Конфликтов" in s
                or "Битых" in s or "Configuration is valid" in s
                or "РЕЗУЛЬТАТ" in s or s.startswith("ok:")):
            keep.append(s)
    return "\n".join(keep) if keep else "проверки не запускались"


def main():
    files = [p for p, _ in DOCS] + [p for p, _, _ in CODE]
    missing = [p for p in files if not os.path.exists(os.path.join(ROOT, p))]
    if missing:
        print("ОШИБКА: не найдены файлы:", ", ".join(missing))
        return 1

    rows = ["| Файл | Строк | Байт | SHA-256 (первые 16) |", "|---|---:|---:|---|"]
    for path in files:
        full = os.path.join(ROOT, path)
        text = io.open(full, encoding="utf-8").read()
        rows.append(f"| `{path}` | {text.count(chr(10)) + 1} | "
                    f"{os.path.getsize(full)} | `{sha256(full)[:16]}` |")

    parts = [HEADER.format(
        today=date.today().isoformat(),
        commit=git("rev-parse", "--short", "HEAD") or "?",
        branch=git("rev-parse", "--abbrev-ref", "HEAD") or "?",
        checks=run_checks(),
        filetable="\n".join(rows),
    )]

    for path, title in DOCS:
        body = io.open(os.path.join(ROOT, path), encoding="utf-8").read()
        # Заголовки вложенного документа опускаем на уровень, чтобы не
        # конкурировали с оглавлением сводного файла.
        body = re.sub(r"^(#{1,5}) ", r"#\1 ", body, flags=re.M)
        parts.append(f"\n# {title}\n\nИсточник: `{path}`\n\n{body}\n\n---\n")

    parts.append("\n# Часть 7. Исходный код полностью\n\n"
                 "Ниже приведён весь код проекта без сокращений.\n")
    for path, lang, note in CODE:
        text = io.open(os.path.join(ROOT, path), encoding="utf-8").read()
        f = fence_for(text)
        parts.append(
            f"\n## `{path}`\n\n{note}. "
            f"Строк: {text.count(chr(10)) + 1}, байт: {len(text.encode('utf-8'))}, "
            f"SHA-256: `{sha256(os.path.join(ROOT, path))}`\n\n"
            f"{f}{lang}\n{text}\n{f}\n")

    parts.append("\n---\n\n*Конец сводного файла. Сгенерирован "
                 "`tools/make_audit_package.py`.*\n")

    out = "".join(parts)
    io.open(OUT, "w", encoding="utf-8").write(out)
    print(f"Записан {OUT}")
    print(f"  файлов включено: {len(files)}")
    print(f"  строк: {out.count(chr(10)) + 1}")
    print(f"  размер: {len(out.encode('utf-8')):,} байт".replace(",", " "))
    return 0


if __name__ == "__main__":
    sys.exit(main())

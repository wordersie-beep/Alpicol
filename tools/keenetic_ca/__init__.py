"""Агрегация 4G (Keenetic).

Публикует данные агрегации несущих (carrier aggregation), которые роутер
Keenetic уже отдаёт интеграции Keenetic Router Pro, но не показывает
отдельными сущностями. Своих запросов к роутеру не делает — берёт данные
из координатора основной интеграции.
"""

from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryNotReady

from .const import DATA_COORDINATOR, DOMAIN, KEENETIC_DOMAIN, PLATFORMS

_LOGGER = logging.getLogger(__name__)


def find_keenetic_coordinator(hass: HomeAssistant):
    """Вернуть (entry_id, coordinator) интеграции Keenetic Router Pro."""
    buckets = hass.data.get(KEENETIC_DOMAIN) or {}
    for entry_id, bucket in buckets.items():
        if isinstance(bucket, dict) and bucket.get(DATA_COORDINATOR) is not None:
            return entry_id, bucket[DATA_COORDINATOR]
        if hasattr(bucket, "data") and hasattr(bucket, "async_add_listener"):
            # На случай, если интеграция начнёт хранить координатор напрямую.
            return entry_id, bucket
    return None, None


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Настроить запись конфигурации."""
    keenetic_entry_id, coordinator = find_keenetic_coordinator(hass)
    if coordinator is None:
        raise ConfigEntryNotReady(
            "Интеграция Keenetic Router Pro ещё не загружена — повторю попытку"
        )

    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = {
        DATA_COORDINATOR: coordinator,
        "keenetic_entry_id": keenetic_entry_id,
    }
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Выгрузить запись конфигурации."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    return unloaded

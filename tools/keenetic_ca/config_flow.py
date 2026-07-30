"""Мастер настройки интеграции «Агрегация 4G (Keenetic)»."""

from __future__ import annotations

from homeassistant.config_entries import ConfigFlow

from .const import DOMAIN


class KeeneticCaConfigFlow(ConfigFlow, domain=DOMAIN):
    """Настройка в один клик — параметров нет."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        """Создать единственную запись конфигурации."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="Агрегация 4G", data={})

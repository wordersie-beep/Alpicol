"""Сенсоры агрегации несущих (carrier aggregation) для роутера Keenetic."""

from __future__ import annotations

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DATA_COORDINATOR, DOMAIN, KEENETIC_DOMAIN

NO_DATA = "нет данных"


def _to_number(value):
    """Привести значение роутера к числу, если это возможно."""
    try:
        return float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return None


def _lte_interface(coordinator):
    """Найти интерфейс мобильного модема и его сырые данные."""
    data = getattr(coordinator, "data", None) or {}
    for interface in data.get("wan_interfaces") or []:
        raw = (interface or {}).get("raw") or {}
        if raw.get("carrier") or str(raw.get("type") or "").startswith("UsbLte"):
            return interface, raw
    return None, None


def _carriers(raw):
    """Список активных несущих: основная первой."""
    carriers = []
    carrier_map = raw.get("carrier")
    if isinstance(carrier_map, dict):
        def sort_key(item):
            key = str(item[0])
            return int(key) if key.isdigit() else 99

        for key, value in sorted(carrier_map.items(), key=sort_key):
            if not isinstance(value, dict) or value.get("active") is False:
                continue
            carriers.append(
                {
                    "номер": str(key),
                    "диапазон": str(value.get("band") or "?"),
                    "полоса_мгц": _to_number(value.get("bandwidth")),
                    "earfcn": value.get("earfcn"),
                    "pci": value.get("phy-cell-id"),
                    "частота_dl_кгц": value.get("dl-freq"),
                    "сеть": value.get("mobile"),
                }
            )
    if not carriers and raw.get("band"):
        # Прошивка не отдала список несущих — показываем хотя бы основную.
        carriers.append(
            {
                "номер": "1",
                "диапазон": str(raw.get("band")),
                "полоса_мгц": _to_number(raw.get("bandwidth")),
                "earfcn": raw.get("earfcn"),
                "pci": raw.get("phy-cell-id"),
                "частота_dl_кгц": raw.get("dl-freq"),
                "сеть": raw.get("mobile"),
            }
        )
    return carriers


def _carrier_label(carrier):
    """«B1 · 20 МГц» — короткая подпись несущей."""
    parts = [f"B{carrier['диапазон']}"]
    width = carrier.get("полоса_мгц")
    if width:
        parts.append(f"{width:g} МГц")
    return " · ".join(parts)


def _bands(carriers, raw):
    if not carriers:
        return NO_DATA
    return " + ".join(f"B{carrier['диапазон']}" for carrier in carriers)


def _bands_attributes(carriers, raw):
    widths = [c["полоса_мгц"] for c in carriers if c.get("полоса_мгц")]
    return {
        "несущих": len(carriers),
        "агрегация": "да" if len(carriers) > 1 else "нет",
        "суммарная_полоса_мгц": round(sum(widths), 1) if widths else None,
        "сеть": raw.get("mobile"),
        "оператор": raw.get("operator"),
        "несущие": [_carrier_label(c) for c in carriers],
        "подробно": carriers,
    }


def _count(carriers, raw):
    return len(carriers) or None


def _total_width(carriers, raw):
    widths = [c["полоса_мгц"] for c in carriers if c.get("полоса_мгц")]
    return round(sum(widths), 1) if widths else None


def _nth_carrier(index):
    def value(carriers, raw):
        if len(carriers) <= index:
            return "—"
        return _carrier_label(carriers[index])

    return value


def _nth_carrier_attributes(index):
    def attributes(carriers, raw):
        if len(carriers) <= index:
            return {}
        return dict(carriers[index])

    return attributes


SENSORS = (
    {
        "key": "diapazony",
        "name": "Агрегация: диапазоны",
        "icon": "mdi:call-merge",
        "value": _bands,
        "attributes": _bands_attributes,
    },
    {
        "key": "nesushchikh",
        "name": "Агрегация: несущих",
        "icon": "mdi:numeric",
        "value": _count,
        "state_class": SensorStateClass.MEASUREMENT,
    },
    {
        "key": "polosa",
        "name": "Агрегация: полоса",
        "icon": "mdi:arrow-expand-horizontal",
        "value": _total_width,
        "unit": "МГц",
        "state_class": SensorStateClass.MEASUREMENT,
    },
    {
        "key": "nesushchaia_1",
        "name": "Несущая 1 (основная)",
        "icon": "mdi:radio-tower",
        "value": _nth_carrier(0),
        "attributes": _nth_carrier_attributes(0),
    },
    {
        "key": "nesushchaia_2",
        "name": "Несущая 2 (дополнительная)",
        "icon": "mdi:radio-tower",
        "value": _nth_carrier(1),
        "attributes": _nth_carrier_attributes(1),
    },
)


def _device_info(hass: HomeAssistant, coordinator, keenetic_entry_id):
    """Привязаться к устройству модема основной интеграции, если оно есть."""
    interface, _ = _lte_interface(coordinator)
    if not interface or not keenetic_entry_id:
        return None
    identifier = (
        KEENETIC_DOMAIN,
        f"{keenetic_entry_id}_wan_{interface.get('id')}",
    )
    if dr.async_get(hass).async_get_device(identifiers={identifier}):
        return DeviceInfo(identifiers={identifier})
    return None


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Создать сенсоры агрегации."""
    store = hass.data[DOMAIN][entry.entry_id]
    coordinator = store[DATA_COORDINATOR]
    device_info = _device_info(hass, coordinator, store.get("keenetic_entry_id"))
    async_add_entities(
        KeeneticCarrierAggregationSensor(coordinator, device_info, description)
        for description in SENSORS
    )


class KeeneticCarrierAggregationSensor(CoordinatorEntity, SensorEntity):
    """Сенсор, считающий значение из данных координатора Keenetic."""

    _attr_has_entity_name = False
    _attr_should_poll = False

    def __init__(self, coordinator, device_info, description):
        super().__init__(coordinator)
        self._description = description
        self._attr_unique_id = f"{DOMAIN}_{description['key']}"
        self._attr_name = description["name"]
        self._attr_icon = description["icon"]
        self._attr_native_unit_of_measurement = description.get("unit")
        self._attr_state_class = description.get("state_class")
        self._attr_device_info = device_info
        self.entity_id = f"sensor.agregatsiia_4g_{description['key']}"

    @callback
    def _current(self):
        _, raw = _lte_interface(self.coordinator)
        if raw is None:
            return None, None
        return _carriers(raw), raw

    @property
    def available(self) -> bool:
        return super().available and self._current()[1] is not None

    @property
    def native_value(self):
        carriers, raw = self._current()
        if raw is None:
            return None
        return self._description["value"](carriers, raw)

    @property
    def extra_state_attributes(self):
        builder = self._description.get("attributes")
        if builder is None:
            return None
        carriers, raw = self._current()
        if raw is None:
            return None
        return builder(carriers, raw)

# keenetic_ca — агрегация несущих 4G для Home Assistant

Кастомный компонент HA. Показывает агрегацию несущих (carrier aggregation) роутера
Keenetic: какие диапазоны объединены, суммарная полоса, детали по каждой несущей.

Роутер отдаёт эти данные в `show interface UsbLte0` (блок `carrier`), интеграция
[Keenetic Router Pro](https://github.com/cataseven/Keenetic-Router-Pro) их получает,
но отдельными сущностями не публикует — виден только основной диапазон.

Компонент **не опрашивает роутер сам**: он берёт уже загруженные данные из
координатора `keenetic_router_pro` (`hass.data["keenetic_router_pro"][entry_id]["coordinator"]`)
и вешает свои сущности на то же устройство модема.

## Сущности

| entity_id | Пример | Описание |
|---|---|---|
| `sensor.agregatsiia_4g_diapazony` | `B20 + B3` | объединённые диапазоны; в атрибутах — число несущих, суммарная полоса, EARFCN, PCI, частоты |
| `sensor.agregatsiia_4g_nesushchikh` | `2` | число активных несущих, `state_class: measurement` |
| `sensor.agregatsiia_4g_polosa` | `25` | суммарная полоса, МГц, `state_class: measurement` |
| `sensor.agregatsiia_4g_nesushchaia_1` | `B20 · 10 МГц` | основная несущая (PCC) |
| `sensor.agregatsiia_4g_nesushchaia_2` | `B3 · 15 МГц` | дополнительная (SCC), `—` если агрегации нет |

Дополнительно в HA заведён шаблонный хелпер `binary_sensor.agregatsiia_4g`
(`4G+` → вкл) — он работает и без этого компонента.

## Установка

Скопировать каталог в `/config/custom_components/keenetic_ca/`, перезапустить HA,
затем добавить интеграцию «Агрегация 4G (Keenetic)» (config flow без параметров).

Установлено на HA Green 30.07.2026. Порядок удалённой установки описан в
`docs/claude-ha-access.md`.

## Поведение в крайних случаях

Проверено на реальном payload роутера: две несущие, одна несущая,
`"active": false` у второй, прошивка без блока `carrier` (fallback на верхнеуровневые
`band`/`bandwidth`), отсутствие данных о диапазоне, модем не найден.

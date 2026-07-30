## Feature request: expose LTE carrier aggregation (the `carrier` block is already in the polled data)

**Integration version:** 1.3.8
**Router:** Keenetic Hero 4G+ (KN-2311), built-in Quectel EG060V modem

### What's missing

`show interface UsbLte0` already returns a full carrier-aggregation block, and it is present verbatim in the coordinator data (I pulled this from the integration's own diagnostics, redacted):

```json
{
  "id": "UsbLte0",
  "type": "UsbLte",
  "mobile": "4G",
  "band": "1",
  "bandwidth": "20",
  "earfcn": 500,
  "phy-cell-id": "380",
  "carrier": {
    "1": { "active": true, "mobile": "4G", "band": "1", "bandwidth": "20",
           "earfcn": 500,  "phy-cell-id": "380", "dl-freq": 2160000, "ul-freq": 1970000 },
    "2": { "active": true, "mobile": "4G", "band": "3", "bandwidth": "15",
           "earfcn": 1875, "phy-cell-id": "380", "dl-freq": 1872500, "ul-freq": 1777500 }
  }
}
```

Right now only the primary carrier is surfaced (`LTE Band` → `1`). So a connection that is really **B1 (20 MHz) + B3 (15 MHz) = 35 MHz on 2 carriers** is displayed as plain "B1", and the only hint that aggregation is active at all is `LTE Technology` flipping between `4G` and `4G+` (on my link it flips ~370 times a day, which is itself useful diagnostic data — you can see the secondary carrier being added and dropped).

This is exactly the information people buy a CA-capable router for: which bands are combined, how wide the aggregate is, and whether the SCC is stable.

### Proposed sensors

All derived from data you already have — no extra router requests:

| Sensor | Example state | Notes |
|---|---|---|
| `LTE Carrier Aggregation` | `B1 + B3` | `—`/single band when only one carrier is active; put the per-carrier detail in `extra_state_attributes` |
| `LTE Carriers` | `2` | `state_class: measurement`, so it graphs and gets long-term statistics |
| `LTE Aggregated Bandwidth` | `35` | MHz, `state_class: measurement` |
| `LTE Primary Carrier` / `LTE Secondary Carrier` | `B1 · 20 MHz` | optional, nice on a tile |

A `binary_sensor` "Carrier aggregation active" (`carriers > 1`) would also be handy for automations and history.

### Parsing notes / gotchas

Things I hit while implementing this locally, in case they help:

- `carrier` is a **dict keyed by carrier index as a string** (`"1"`, `"2"`, …), not a list — sort by `int(key)` so the PCC stays first.
- Entries can carry `"active": false`; those should be skipped.
- `band` and `bandwidth` come back as **strings**; `earfcn` and `dl-freq` as ints.
- Firmwares/modems that don't report `carrier` at all still have the top-level `band`/`bandwidth`, so falling back to a single synthetic carrier keeps the sensor useful everywhere.

Reference implementation of the parsing (MIT, use freely):

```python
def carriers(raw: dict) -> list[dict]:
    """Active carriers from a UsbLte interface payload, primary first."""
    result = []
    carrier_map = raw.get("carrier")
    if isinstance(carrier_map, dict):
        for key, value in sorted(
            carrier_map.items(),
            key=lambda item: int(item[0]) if str(item[0]).isdigit() else 99,
        ):
            if not isinstance(value, dict) or value.get("active") is False:
                continue
            result.append(
                {
                    "index": str(key),
                    "band": str(value.get("band") or "?"),
                    "bandwidth": _to_float(value.get("bandwidth")),
                    "earfcn": value.get("earfcn"),
                    "pci": value.get("phy-cell-id"),
                    "dl_freq": value.get("dl-freq"),
                }
            )
    if not result and raw.get("band"):  # firmware without a carrier block
        result.append(
            {
                "index": "1",
                "band": str(raw["band"]),
                "bandwidth": _to_float(raw.get("bandwidth")),
                "earfcn": raw.get("earfcn"),
                "pci": raw.get("phy-cell-id"),
                "dl_freq": raw.get("dl-freq"),
            }
        )
    return result


# states
bands = " + ".join(f"B{c['band']}" for c in carriers(raw)) or None
count = len(carriers(raw)) or None
total_bandwidth = sum(c["bandwidth"] for c in carriers(raw) if c["bandwidth"]) or None
```

I've been running this against a live 2CA link for a while and it tracks the router's own web UI exactly. Happy to open a PR against `sensor.py` in your style (`KeeneticSensorEntityDescription` entries + the helper above) if you'd like — just say the word and I'll match whatever naming/translation-key convention you prefer.

Thanks for the integration — the WAN/LTE coverage is genuinely the best of the Keenetic options out there.

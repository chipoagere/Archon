# Connecting sensors to Archon

Archon's environmental monitoring accepts readings from physical sensors as well as
manual entry. This document covers what to buy, how to wire it, how to register it, and
what the HTTP contract is if you would rather write your own client.

---

## 1. What to buy

The reference build is an ESP32 with a temperature/humidity sensor. Total cost is
roughly **US $12–20 per monitoring point**.

| Part | Purpose | Approx. cost | Notes |
|---|---|---|---|
| ESP32 DevKit v1 | Microcontroller with WiFi | $6–9 | Any ESP32 board works. Avoid ESP8266 — less RAM, weaker TLS. |
| DHT22 (AM2302) | Temperature + humidity | $3–5 | −40 °C to +80 °C, ±0.5 °C. Good for rooms and incubators. |
| DS18B20 waterproof probe | Temperature only | $3–6 | −55 °C to +125 °C. **Use this for freezers** — the probe goes inside, the board stays outside. |
| BME280 | Temperature, humidity, pressure | $5–8 | More accurate than DHT22, I²C. |
| 10 kΩ resistor | Pull-up for DHT22/DS18B20 data line | pennies | Some breakout boards have one fitted already. |
| Active buzzer | Local audible alarm | $1–2 | Optional but recommended — it sounds even when WiFi is down. |
| 5 V USB power supply | Power | $3 | Mains is fine for fixed installations. |

### Choosing a sensor for the job

- **−80 °C freezer** — DS18B20 on a long lead, or a Pt100/Pt1000 with a MAX31865
  amplifier if you need calibration-grade accuracy. A DHT22 will not read that low.
- **−20 °C freezer / 4 °C fridge** — DS18B20.
- **Incubator, cold room, ambient lab** — DHT22 or BME280.
- **CO₂ incubator** — add an MH-Z19 NDIR CO₂ sensor.

> **Accreditation note.** A sensor used to demonstrate storage conditions under
> ISO/IEC 17025 or GxP must itself be calibrated and traceable. A $4 DHT22 is fine for
> operational awareness and for catching a failing freezer; it is not a calibrated
> reference. Where the record must stand up at audit, use a calibrated probe and record
> its calibration in Archon's Calibration register.

---

## 2. Create the environment first

A device reports **into an environment**, and the environment's parameters define which
readings are accepted. Readings whose parameter name is not defined are rejected — this
is deliberate, so a firmware typo surfaces immediately instead of silently filling the
database with values no threshold governs.

1. Go to **Monitoring → Add Environment**.
2. Name it after the physical thing: *Freezer 2*, *Cell Culture Room*.
3. Add parameters. The **name** is what the firmware must send:

   | Name | Unit | Min | Max | Alerts |
   |---|---|---|---|---|
   | `temperature` | °C | −86 | −65 | on |
   | `humidity` | % | 20 | 70 | on |

Use lowercase, single-word names. Matching is case-insensitive but exact otherwise.

---

## 3. Register the device

**Monitoring → Add device.** You provide a name, the environment, and a reporting
interval. Archon returns a **device token** that looks like `ark_dev_…`.

The token is shown **once**. Archon stores only a SHA-256 hash of it, so there is no
code path anywhere that can display it again. If you lose it, rotate the token and
reflash.

The dialog also gives you a snippet ready to paste into the firmware:

```c
#define ARCHON_URL   "https://your-archon/api/v1/monitor/ingest"
#define ARCHON_TOKEN "ark_dev_..."
```

### What the token can do

Nothing except submit readings for that one environment, and read that one device's
configuration. It cannot read samples, notebooks or any other laboratory data. This
matters because a sensor is physically accessible — anyone who can reach the freezer can
pull the board and read its flash.

---

## 4. Flash the firmware

The sketch is at `firmware/archon-sensor/archon-sensor.ino`.

1. Install the [Arduino IDE](https://www.arduino.cc/en/software).
2. **File → Preferences → Additional Board Manager URLs**, add:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. **Tools → Board → Boards Manager**, install **esp32 by Espressif Systems**.
4. **Tools → Manage Libraries**, install **DHT sensor library** (Adafruit) and
   **Adafruit Unified Sensor**.
5. Open the sketch, replace the four values at the top: WiFi SSID, WiFi password,
   `ARCHON_URL`, `ARCHON_TOKEN`. Also set `ARCHON_CONFIG_URL` to the same host.
6. **Tools → Board → ESP32 Dev Module**, select the port, click Upload.
7. Open **Serial Monitor at 115200 baud**. You should see the WiFi connect, a config
   fetch, and `[ingest] HTTP 200`.

Within a few seconds the device appears in Archon with a green status.

### Wiring — DHT22

```
DHT22 VCC  ──── ESP32 3V3
DHT22 GND  ──── ESP32 GND
DHT22 DATA ──── ESP32 GPIO 4
             └─ 10 kΩ ──── 3V3        (pull-up)

Buzzer +   ──── ESP32 GPIO 5          (optional)
Buzzer −   ──── ESP32 GND
```

### Wiring — DS18B20 (recommended for freezers)

```
DS18B20 red    ──── ESP32 3V3
DS18B20 black  ──── ESP32 GND
DS18B20 yellow ──── ESP32 GPIO 4
                 └─ 4.7 kΩ ──── 3V3   (pull-up)
```

Swap the DHT library for **DallasTemperature** + **OneWire** and replace `dht.readTemperature()`
with the DS18B20 read. Run the probe lead through the freezer's port; do not put the
board itself inside — condensation will kill it.

---

## 5. Configuring the device afterwards

Everything below is changed **in Archon**, and the device picks it up on its next
check-in. No reflashing:

- **Reporting interval** — how often it samples.
- **Offline threshold** — how much silence before Archon raises an alert.
- **Pause / resume** — stops reporting without revoking the token, e.g. during
  maintenance so a defrost cycle does not page anybody.
- **Thresholds** — set on the *environment*. The firmware also fetches these so the
  local buzzer works during a network outage.

The firmware re-reads its configuration every 15 minutes, and on every boot.

---

## 6. What happens when things fail

| Failure | Behaviour |
|---|---|
| WiFi drops | Readings are buffered in RAM (96 samples ≈ 8 h at the 5-minute default) and flushed when the link returns. Oldest are dropped first if the buffer fills. |
| Server unreachable | Same — buffered, retried next cycle. |
| Device dies / unplugged | Archon raises an **offline alert** after the configured silence. This is the important one: a dead sensor looks exactly like a freezer holding steady. |
| Token revoked | Device gets 401 and logs it to serial. Readings stop. |
| Licence lapsed | Ingest returns 402 and readings are **not recorded**. The offline watchdog still runs, so Archon will show the environment as unmonitored rather than pretending it is fine. |
| Firmware hangs | Hardware watchdog reboots the board after 60 s. |
| Threshold breached | Alert raised in Archon (one per parameter until acknowledged, so a warm freezer does not produce 288 alerts a day), and the local buzzer sounds. |

### The offline watchdog

This is the control that actually protects you, and it needs a scheduler. Point one at:

```
POST https://your-archon/api/v1/monitor/watchdog
Authorization: Bearer $WATCHDOG_SECRET
```

every 5 minutes. Set `WATCHDOG_SECRET` in `.env` first.

In Dokploy, add a scheduled task. Or from any machine, a cron line:

```cron
*/5 * * * * curl -fsS -X POST -H "Authorization: Bearer $WATCHDOG_SECRET" \
  https://your-archon/api/v1/monitor/watchdog > /dev/null
```

The monitoring page also runs the check when it loads, so a deployment with no scheduler
is not completely blind — but that only fires when somebody is looking, which is when
they would notice anyway. **Set up the cron.**

---

## 7. HTTP contract

You do not have to use the supplied firmware. Any device that can make an HTTPS request
can report to Archon.

### Submit readings

```http
POST /api/v1/monitor/ingest
Authorization: Bearer ark_dev_...
Content-Type: application/json

{
  "readings": [
    { "parameter": "temperature", "value": -79.4 },
    { "parameter": "humidity", "value": 41.2, "recordedAt": "2026-08-07T09:15:00Z" }
  ],
  "firmwareVersion": "1.0.0",
  "signalStrength": -62,
  "batteryPercent": 88
}
```

Response:

```json
{
  "accepted": 2,
  "rejected": [],
  "alerts": 0,
  "nextIntervalSeconds": 300,
  "serverTime": "2026-08-07T09:15:01.123Z"
}
```

- Up to **200 readings per request**; batch when catching up after an outage.
- `recordedAt` is optional. A device clock more than 24 hours from server time is
  distrusted and replaced with server time — a sensor that has lost NTP would otherwise
  corrupt the very trend it exists to produce.
- `unit` is ignored if sent. The environment's parameter definition is authoritative,
  so a firmware change cannot silently rewrite what a stored number means.
- Rate limit: 120 requests per minute per device.

### Read configuration

```http
GET /api/v1/monitor/config
Authorization: Bearer ark_dev_...
```

```json
{
  "device": { "id": "...", "name": "Freezer 2 probe", "enabled": true },
  "environment": { "id": "...", "name": "Freezer 2" },
  "sampleIntervalSeconds": 300,
  "offlineAfterSeconds": 1200,
  "parameters": [
    { "name": "temperature", "unit": "°C", "minThreshold": -86, "maxThreshold": -65, "alertEnabled": true }
  ],
  "serverTime": "2026-08-07T09:15:01.123Z"
}
```

### Status codes

| Code | Meaning | What the device should do |
|---|---|---|
| 200 | Accepted | Clear the buffer |
| 400 | Malformed body | Fix the firmware; do not retry |
| 401 | Bad or revoked token | Stop; needs reflashing |
| 402 | Licence required | Keep buffering; alert the operator |
| 413 | Too many readings | Send smaller batches |
| 423 | Device paused in Archon | Back off, keep polling config |
| 429 | Rate limited | Honour `Retry-After` |
| 5xx | Server problem | Keep the buffer, retry next cycle |

---

## 8. Security

- **Use HTTPS.** The reference firmware calls `client.setInsecure()` so it works on a
  trusted LAN before you have a CA bundle on the board. Before exposing anything to the
  internet, pin your server's certificate with `client.setCACert(...)`. Without it, a
  device on a hostile network can be fed a forged endpoint.
- **One token per device.** Do not clone a flashed board — revoking one would revoke
  the fleet.
- **Rotate on removal.** If a board is discarded, decommissioned or leaves the building,
  revoke it. The token is in plain text in its flash.
- **Put sensors on a segregated VLAN** if your network allows it. Cheap IoT hardware is
  not something to trust on the same segment as laboratory workstations.

---

## 9. Commercial data loggers

If you already own Elitech, Testo, LabMonitor or similar loggers with a cloud API, do
not replace them — write a small poller that reads their API and forwards readings to
`/api/v1/monitor/ingest` using a device token. The contract above is all it needs. A
cron job of thirty lines is usually enough.

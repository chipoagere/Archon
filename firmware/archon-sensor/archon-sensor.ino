/*
 * Archon environmental sensor — ESP32 firmware
 * ---------------------------------------------------------------------------
 * Reads a temperature/humidity sensor and reports to an Archon deployment.
 *
 * Design notes, because a freezer alarm has to survive worse conditions than a
 * demo does:
 *
 *  - Readings are buffered in RAM when the network is down and flushed when it
 *    returns. A sensor that silently discards data during an outage is worse
 *    than useless: the outage is exactly when something went wrong.
 *  - The reporting interval and thresholds come from Archon, not from this
 *    file, so a technician never has to walk to the freezer with a laptop to
 *    change a number.
 *  - The buzzer sounds on a local threshold breach even with no network. The
 *    case where an alarm matters most is the case where WiFi has also failed.
 *  - The watchdog reboots the board if a cycle hangs. An ESP32 wedged on a
 *    blocking socket read looks exactly like a dead sensor.
 *
 * Board:   ESP32 DevKit v1 (or any ESP32 with WiFi)
 * Arduino: install "esp32 by Espressif Systems" via Boards Manager
 * Library: "DHT sensor library" by Adafruit (+ "Adafruit Unified Sensor")
 *
 * Wiring for a DHT22 (AM2302):
 *   DHT22 VCC  -> ESP32 3V3
 *   DHT22 GND  -> ESP32 GND
 *   DHT22 DATA -> ESP32 GPIO 4      (10k pull-up from DATA to 3V3)
 *   Buzzer +   -> ESP32 GPIO 5      (optional, active buzzer)
 *   Buzzer -   -> ESP32 GND
 *
 * For a DS18B20 waterproof probe (better for freezers) see docs/SENSORS.md.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <esp_task_wdt.h>
#include <DHT.h>

// ─── Configuration ─────────────────────────────────────────────────────────
// Replace these four values. The URL and token are shown by Archon when you
// register the device (Monitoring → Add device).

#define WIFI_SSID     "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

#define ARCHON_URL    "https://archon.yourlab.org/api/v1/monitor/ingest"
#define ARCHON_TOKEN  "ark_dev_REPLACE_ME"

// Derived automatically — the config endpoint sits beside the ingest one.
#define ARCHON_CONFIG_URL "https://archon.yourlab.org/api/v1/monitor/config"

#define FIRMWARE_VERSION "1.0.0"

// ─── Hardware ──────────────────────────────────────────────────────────────

#define DHT_PIN   4
#define DHT_TYPE  DHT22       // DHT22 (AM2302) or DHT11
#define BUZZER_PIN 5          // set to -1 if you have not fitted a buzzer
#define LED_PIN    2          // on-board LED on most DevKit boards

// Parameter names MUST match the parameters defined on the Archon environment
// exactly, or readings are rejected. Archon tells you which names it expects
// in the rejection message.
#define PARAM_TEMPERATURE "temperature"
#define PARAM_HUMIDITY    "humidity"

// ─── Buffering ─────────────────────────────────────────────────────────────
// 96 samples is 8 hours at the 5-minute default — long enough to ride out an
// overnight network outage without exhausting the ESP32's RAM.

#define MAX_BUFFERED 96

struct Sample {
  float temperature;
  float humidity;
  time_t takenAt;
  bool valid;
};

Sample buffer[MAX_BUFFERED];
int bufferCount = 0;

// ─── Runtime state, refreshed from Archon ──────────────────────────────────

unsigned long sampleIntervalMs = 300000UL;   // 5 minutes until told otherwise
bool deviceEnabled            = true;
float tempMin = NAN, tempMax = NAN;
float humMin  = NAN, humMax  = NAN;
bool thresholdsKnown = false;

unsigned long lastSampleAt = 0;
unsigned long lastConfigAt = 0;
const unsigned long CONFIG_REFRESH_MS = 900000UL;  // re-read config every 15 min

DHT dht(DHT_PIN, DHT_TYPE);

// ─── Helpers ───────────────────────────────────────────────────────────────

void blink(int times, int ms) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_PIN, HIGH);
    delay(ms);
    digitalWrite(LED_PIN, LOW);
    delay(ms);
  }
}

void alarm(bool on) {
  if (BUZZER_PIN < 0) return;
  digitalWrite(BUZZER_PIN, on ? HIGH : LOW);
}

bool connectWifi(unsigned long timeoutMs = 20000) {
  if (WiFi.status() == WL_CONNECTED) return true;

  Serial.printf("[wifi] connecting to %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < timeoutMs) {
    delay(250);
    esp_task_wdt_reset();
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[wifi] connected, ip=%s rssi=%d\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    return true;
  }

  Serial.println("[wifi] failed — will buffer readings and retry");
  return false;
}

/*
 * A JSON string escaper. Only quote and backslash can appear in the values we
 * emit, but escaping properly costs nothing and avoids a malformed body if a
 * parameter name is ever changed to something with a quote in it.
 */
String jsonEscape(const String &in) {
  String out;
  for (size_t i = 0; i < in.length(); i++) {
    char c = in[i];
    if (c == '"' || c == '\\') { out += '\\'; out += c; }
    else if (c == '\n') out += "\\n";
    else out += c;
  }
  return out;
}

/* Pull sampling interval and thresholds from Archon. */
void refreshConfig() {
  if (!connectWifi()) return;

  WiFiClientSecure client;
  // Certificate pinning is the correct thing here; for a first deployment on a
  // trusted LAN this is left permissive so the device works before you have a
  // CA bundle on the board. See docs/SENSORS.md before exposing to the internet.
  client.setInsecure();

  HTTPClient http;
  if (!http.begin(client, ARCHON_CONFIG_URL)) return;

  http.addHeader("Authorization", String("Bearer ") + ARCHON_TOKEN);
  http.setTimeout(10000);

  int code = http.GET();
  if (code == 200) {
    String body = http.getString();

    // Minimal field extraction — a full JSON parser is more library than this
    // needs, and the response shape is fixed by our own server.
    int p = body.indexOf("\"sampleIntervalSeconds\":");
    if (p >= 0) {
      long secs = body.substring(p + 24).toInt();
      if (secs >= 30 && secs <= 86400) {
        sampleIntervalMs = (unsigned long)secs * 1000UL;
        Serial.printf("[config] interval = %ld s\n", secs);
      }
    }

    p = body.indexOf("\"enabled\":");
    if (p >= 0) {
      deviceEnabled = body.substring(p + 10, p + 15).indexOf("true") >= 0;
      if (!deviceEnabled) Serial.println("[config] device disabled by server");
    }

    // Thresholds, so the buzzer still works with the network down.
    int tp = body.indexOf("\"name\":\"" PARAM_TEMPERATURE "\"");
    if (tp >= 0) {
      int minp = body.indexOf("\"minThreshold\":", tp);
      int maxp = body.indexOf("\"maxThreshold\":", tp);
      if (minp >= 0) tempMin = body.substring(minp + 15).toFloat();
      if (maxp >= 0) tempMax = body.substring(maxp + 15).toFloat();
      thresholdsKnown = true;
      Serial.printf("[config] temperature range %.1f..%.1f\n", tempMin, tempMax);
    }
    int hp = body.indexOf("\"name\":\"" PARAM_HUMIDITY "\"");
    if (hp >= 0) {
      int minp = body.indexOf("\"minThreshold\":", hp);
      int maxp = body.indexOf("\"maxThreshold\":", hp);
      if (minp >= 0) humMin = body.substring(minp + 15).toFloat();
      if (maxp >= 0) humMax = body.substring(maxp + 15).toFloat();
    }
  } else if (code == 401) {
    Serial.println("[config] token rejected — has it been rotated or revoked?");
  } else {
    Serial.printf("[config] HTTP %d\n", code);
  }

  http.end();
  lastConfigAt = millis();
}

/* Does this sample breach a locally-known threshold? */
bool breachesLocally(const Sample &s) {
  if (!thresholdsKnown) return false;
  if (!isnan(tempMax) && s.temperature > tempMax) return true;
  if (!isnan(tempMin) && s.temperature < tempMin) return true;
  if (!isnan(humMax)  && s.humidity    > humMax)  return true;
  if (!isnan(humMin)  && s.humidity    < humMin)  return true;
  return false;
}

/*
 * Send everything buffered. Returns true when the server accepted the batch,
 * in which case the buffer is cleared. On any failure the buffer is kept so
 * the readings go up with the next attempt.
 */
bool flushBuffer() {
  if (bufferCount == 0) return true;
  if (!connectWifi()) return false;

  String payload = "{\"firmwareVersion\":\"" FIRMWARE_VERSION "\",";
  payload += "\"signalStrength\":" + String(WiFi.RSSI()) + ",";
  payload += "\"readings\":[";

  bool first = true;
  for (int i = 0; i < bufferCount; i++) {
    if (!buffer[i].valid) continue;

    if (!first) payload += ",";
    first = false;

    payload += "{\"parameter\":\"" PARAM_TEMPERATURE "\",\"value\":";
    payload += String(buffer[i].temperature, 2);
    payload += "}";

    payload += ",{\"parameter\":\"" PARAM_HUMIDITY "\",\"value\":";
    payload += String(buffer[i].humidity, 2);
    payload += "}";
  }
  payload += "]}";

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  if (!http.begin(client, ARCHON_URL)) return false;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + ARCHON_TOKEN);
  http.setTimeout(15000);

  int code = http.POST(payload);
  String response = http.getString();
  http.end();

  Serial.printf("[ingest] HTTP %d (%d samples)\n", code, bufferCount);

  if (code == 200) {
    if (response.indexOf("\"rejected\":[]") < 0 && response.indexOf("\"rejected\"") >= 0) {
      // Surfaced loudly: a name mismatch means data is being thrown away.
      Serial.println("[ingest] SERVER REJECTED SOME READINGS:");
      Serial.println(response);
    }
    bufferCount = 0;
    blink(1, 60);
    return true;
  }

  if (code == 401 || code == 403) {
    Serial.println("[ingest] token rejected — device revoked or rotated");
  } else if (code == 402) {
    Serial.println("[ingest] licence required — readings are NOT being recorded");
  } else if (code == 423) {
    Serial.println("[ingest] device disabled in Archon");
    deviceEnabled = false;
  } else if (code == 429) {
    Serial.println("[ingest] rate limited — backing off");
    delay(30000);
  }

  return false;
}

void takeSample() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();

  if (isnan(h) || isnan(t)) {
    Serial.println("[sensor] read failed");
    blink(3, 80);
    return;
  }

  Serial.printf("[sensor] %.2f C, %.2f %%RH\n", t, h);

  if (bufferCount >= MAX_BUFFERED) {
    // Drop the oldest rather than the newest: during a long outage the recent
    // trend is what somebody will need when the link returns.
    for (int i = 1; i < MAX_BUFFERED; i++) buffer[i - 1] = buffer[i];
    bufferCount = MAX_BUFFERED - 1;
    Serial.println("[buffer] full — dropped oldest sample");
  }

  Sample s;
  s.temperature = t;
  s.humidity = h;
  s.takenAt = time(nullptr);
  s.valid = true;
  buffer[bufferCount++] = s;

  alarm(breachesLocally(s));
}

// ─── Arduino entry points ──────────────────────────────────────────────────

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n\nArchon sensor " FIRMWARE_VERSION);

  pinMode(LED_PIN, OUTPUT);
  if (BUZZER_PIN >= 0) pinMode(BUZZER_PIN, OUTPUT);
  alarm(false);

  dht.begin();

  // Reboot if a loop iteration takes longer than 60 s. A wedged network stack
  // is indistinguishable from a dead sensor from the outside.
  esp_task_wdt_config_t wdt = { .timeout_ms = 60000, .idle_core_mask = 0, .trigger_panic = true };
  esp_task_wdt_init(&wdt);
  esp_task_wdt_add(NULL);

  connectWifi();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  refreshConfig();

  // Report once immediately so the device shows up in Archon straight away,
  // rather than looking dead for the first interval.
  takeSample();
  flushBuffer();
  lastSampleAt = millis();
}

void loop() {
  esp_task_wdt_reset();

  unsigned long now = millis();

  if (now - lastConfigAt >= CONFIG_REFRESH_MS) {
    refreshConfig();
  }

  if (now - lastSampleAt >= sampleIntervalMs) {
    lastSampleAt = now;

    if (deviceEnabled) {
      takeSample();
      flushBuffer();
    } else {
      // Paused in Archon: stay quiet but keep polling config so the device
      // resumes on its own when it is re-enabled.
      Serial.println("[loop] paused");
    }
  }

  delay(1000);
}

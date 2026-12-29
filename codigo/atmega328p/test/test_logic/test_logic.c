/*
 * Testes unitarios no computador para include/telemetry_logic.h
 * Compilar e executar:
 *   gcc -std=c11 -Wall -Wextra -Iinclude test/test_logic/test_logic.c -o test_logic.exe
 *   ./test_logic.exe
 */
#include "telemetry_logic.h"

#define ESP_RX_MAX_CHARS 511        /* rx_buffer[512] no ESP8266 menos '\0' */
#define ESP_MQTT_MAX_PAYLOAD 481    /* PubSubClient 512 - 5 header - 2 - 24 topico */
#define TX_BYTES_PER_SECOND 11764UL /* 117647 bps, 10 bits por byte */

static int failures = 0;

#define CHECK(cond)                                    \
  do                                                   \
  {                                                    \
    if (!(cond))                                       \
    {                                                  \
      printf("FAIL line %d: %s\n", __LINE__, #cond);   \
      failures++;                                      \
    }                                                  \
  } while (0)

static void check_speed(const char *knots, const char *kmh)
{
  char speed[SPEED_BUF_SIZE];
  strncpy(speed, knots, SPEED_BUF_SIZE - 1);
  speed[SPEED_BUF_SIZE - 1] = '\0';
  format_speed_kmh(speed);
  if (strcmp(speed, kmh) != 0)
  {
    printf("FAIL speed \"%s\": got \"%s\", expected \"%s\"\n", knots, speed, kmh);
    failures++;
  }
}

static void test_speed(void)
{
  check_speed("12.345", "22.863");
  check_speed("1", "1.852");
  check_speed("5.", "9.260");
  check_speed("022.4", "41.485");
  check_speed("0.004", "0.000");    /* Zona morta parado */
  check_speed("0.647", "0.000");    /* 1,198 km/h */
  check_speed("0.648", "1.200");    /* 1,200 km/h */
  check_speed("10.005", "18.529");
  check_speed("12.3456", "22.863");
  check_speed("999.999", "1851.998");
  check_speed("1000.0", "");
  check_speed("99999999", "");
  check_speed("", "");
  check_speed(".", "");
  check_speed("-3.0", "");
  check_speed("1x.0", "");
}

static void check_lux(uint8_t known, uint16_t raw, const char *expected)
{
  char lux[LUX_BUF_SIZE];
  format_lux(lux, known, raw);
  if (strcmp(lux, expected) != 0)
  {
    printf("FAIL lux raw %u: got \"%s\", expected \"%s\"\n", (unsigned)raw, lux, expected);
    failures++;
  }
}

static void test_lux(void)
{
  check_lux(1, 0, ",\"lux\":0");
  check_lux(0, 0, "");
  check_lux(0, 1200, "");
  check_lux(1, 1, ",\"lux\":1");
  check_lux(1, 120, ",\"lux\":100");
  check_lux(1, 33680, ",\"lux\":28067");
  check_lux(1, 65535, ",\"lux\":54613");
}

static void test_checksum(void)
{
  CHECK(nmea_checksum_ok("$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A"));
  CHECK(nmea_checksum_ok("$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6a"));
  CHECK(!nmea_checksum_ok("$GPRMC,123519,A,4807.039,N,01131.000,E,022.4,084.4,230394,003.1,W*6A"));
  CHECK(!nmea_checksum_ok("$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W"));
  CHECK(!nmea_checksum_ok("$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6"));
  CHECK(!nmea_checksum_ok("$GPRMC,123519,A*"));
  CHECK(!nmea_checksum_ok("GPRMC*00"));
  CHECK(!nmea_checksum_ok(""));
}

static void test_report_due(void)
{
  CHECK(!report_due(199, 0, UINT32_MAX));
  CHECK(report_due(200, 0, UINT32_MAX));
  CHECK(!report_due(200, 0, 200));
  CHECK(!report_due(249, 0, 249));
  CHECK(report_due(250, 0, 250));
  CHECK(report_due(200, 0, GPS_ALIVE_MS));
  CHECK(report_due(200, 1, 0));
  CHECK(report_due(100, 1, 0));
  CHECK(!report_due(99, 1, 0));
  CHECK(!report_due(5, 1, 0));
}

static void run_timeline(const char *name, const uint32_t *rmc, int n_rmc, uint32_t end_ms,
                         uint32_t min_reports, uint32_t max_repeats)
{
  uint32_t last_report = 0, last_rmc = 0, reports = 0, repeats = 0;
  uint32_t max_gap = 0, min_gap = UINT32_MAX;
  uint8_t seen = 0, pending = 0;
  int next = 0, fix = 0, reported_fix = 0;

  for (uint32_t t = 1; t <= end_ms; t++)
  {
    if (next < n_rmc && rmc[next] == t)
    {
      next++;
      fix++;
      last_rmc = t;
      seen = 1;
      pending = 1;
    }
    if (report_due(t - last_report, pending, seen ? t - last_rmc : UINT32_MAX))
    {
      uint32_t gap = t - last_report;
      if (gap > max_gap)
        max_gap = gap;
      if (gap < min_gap)
        min_gap = gap;
      if (seen && fix == reported_fix && t - last_rmc < GPS_ALIVE_MS)
        repeats++;
      reported_fix = fix;
      last_report = t;
      pending = 0;
      reports++;
    }
  }
  printf("  %-28s reports=%lu gap=%lu..%lu ms repeats=%lu\n", name, (unsigned long)reports,
         (unsigned long)min_gap, (unsigned long)max_gap, (unsigned long)repeats);
  CHECK(max_gap <= REPORT_MAX_GAP_MS);
  CHECK(min_gap >= REPORT_MIN_GAP_MS);
  CHECK(reports >= min_reports);
  CHECK(repeats <= max_repeats);
}

static void test_timelines(void)
{
  uint32_t rmc[100] = {0};
  int i;

  run_timeline("no GPS", rmc, 0, 10000, 50, 0);

  for (i = 0; i < 50; i++)
    rmc[i] = 137 + 200UL * i;
  run_timeline("steady 5 Hz", rmc, 50, 9937, 50, 0);

  for (i = 0; i < 50; i++)
    rmc[i] = 137 + 200UL * i + (uint32_t)((i * 17) % 41) - 20;
  run_timeline("5 Hz with 20 ms jitter", rmc, 50, 9900, 49, 0);

  int n = 0;
  for (i = 0; i < 50; i++)
    if (i != 20)
      rmc[n++] = 137 + 200UL * i;
  run_timeline("one RMC lost", rmc, n, 9937, 49, 1);

  for (i = 0; i < 20; i++)
    rmc[i] = 137 + 200UL * i;
  run_timeline("GPS unplugged at 4 s", rmc, 20, 10000, 49, 1);
}

static void test_line_length(void)
{
  char line[1024];
  int len = snprintf(line, sizeof(line), REPORT_JSON_FMT,
                     65535U,
                     "2079-12-31 23:59:59.999",
                     "A",
                     "123456789012345", "N", "123456789012345", "W",
                     "123456789",
                     "1234567",
                     255U,
                     "-", 3276U, 8U,
                     100U, 1U, 255U,
                     -32768, -32768, -32768,
                     "-", 999L, 2U, "-", 999L, 2U, "-", 999L, 2U,
                     ",\"lux\":54613");
  int payload = len - 1;

  printf("  worst-case line: %d characters + '\\n' (TX_BUF_SIZE %d, MQTT payload limit %d)\n",
         payload, TX_BUF_SIZE, ESP_MQTT_MAX_PAYLOAD);
  printf("  worst-case TX time: %lu ms\n", (unsigned long)len * 1000UL / TX_BYTES_PER_SECOND);
  CHECK(line[len - 1] == '\n' && line[len - 2] == '}');
  CHECK(len < TX_BUF_SIZE);
  CHECK(payload <= ESP_RX_MAX_CHARS);
  CHECK(payload <= ESP_MQTT_MAX_PAYLOAD - 12);
  CHECK((unsigned long)len * 1000UL / TX_BYTES_PER_SECOND < REPORT_MIN_GAP_MS / 2);
}

int main(void)
{
  test_speed();
  test_lux();
  test_checksum();
  test_report_due();
  test_timelines();
  test_line_length();
  printf(failures ? "%d check(s) FAILED\n" : "All checks passed\n", failures);
  return failures != 0;
}

#ifndef TELEMETRY_LOGIC_H
#define TELEMETRY_LOGIC_H

/*
 * Logica pura (sem registos de hardware) partilhada entre o firmware do
 * ATmega328P e os testes em computador (test/test_logic/test_logic.c).
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#ifdef __AVR__
#include <avr/pgmspace.h>
#else
#define PSTR(s) (s)
#define strcpy_P strcpy
#define snprintf_P snprintf
#endif

/* =========================================================================
 * TEMPORIZACAO DO ENVIO (ms)
 * ========================================================================= */
#define REPORT_PERIOD_MS 200  /* Sem GPS: envia uma linha a cada 200 ms (5 Hz) */
#define REPORT_MAX_GAP_MS 250 /* Com GPS ativo mas RMC atrasado: espera ate 250 ms */
#define REPORT_MIN_GAP_MS 100 /* Espacamento minimo entre duas linhas consecutivas */
#define GPS_ALIVE_MS 300      /* Idade maxima de uma trama RMC para considerar GPS ativo */
#define GPS_LOST_MS 1000      /* Sem RMC durante 1 s: limpa posicao, velocidade e rumo */

/* =========================================================================
 * DIMENSAO E FORMATO DA MENSAGEM JSON
 * ========================================================================= */
/* Pior caso: 368 caracteres + '\n'. Limite MQTT no ESP8266: 481 bytes. */
#define TX_BUF_SIZE 480
#define SPEED_BUF_SIZE 10 /* "1851.998" + '\0' */
#define LUX_BUF_SIZE 13   /* ,"lux":54613 + '\0' */

#define REPORT_JSON_FMT                                                                             \
  "{\"counter\":%u, \"timestamp\":\"%s\", \"status\":\"%s\", "                                      \
  "\"lat\":\"%s\", \"ns\":\"%s\", \"lon\":\"%s\", \"ew\":\"%s\", \"speed\":\"%s\", "                \
  "\"course\":\"%s\", \"gps\":%u, "                                                                 \
  "\"temp\":%s%u.%u, \"battery_life\":%u, "                                                         \
  "\"trip\":%u, \"trip_seq\":%u, "                                                                  \
  "\"accelX\":%d, \"accelY\":%d, \"accelZ\":%d, "                                                   \
  "\"gyroX\":%s%ld.%02u, \"gyroY\":%s%ld.%02u, \"gyroZ\":%s%ld.%02u"                                \
  "%s}\n"

/* =========================================================================
 * CHECKSUM NMEA ($...*HH)
 * ========================================================================= */
/* Converte um digito hexadecimal ASCII no seu valor (0..15), ou 0xFF se invalido. */
static uint8_t hex_val(char c)
{
  if (c >= '0' && c <= '9')
    return (uint8_t)(c - '0');
  if (c >= 'A' && c <= 'F')
    return (uint8_t)(c - 'A' + 10);
  if (c >= 'a' && c <= 'f')
    return (uint8_t)(c - 'a' + 10);
  return 0xFF;
}

/* Valida o checksum XOR de todos os caracteres entre '$' e '*'. */
static uint8_t nmea_checksum_ok(const char *s)
{
  if (*s != '$')
    return 0;
  s++;

  uint8_t cs = 0;
  while (*s && *s != '*')
    cs ^= (uint8_t)*s++;

  if (*s != '*')
    return 0;
  s++;

  uint8_t hi = hex_val(s[0]);
  uint8_t lo = (hi == 0xFF) ? 0xFF : hex_val(s[1]);
  if (hi > 15 || lo > 15)
    return 0;

  return (uint8_t)((hi << 4) | lo) == cs;
}

/* =========================================================================
 * CONVERSAO DE VELOCIDADE (NOS -> KM/H)
 * ========================================================================= */
/* Converte velocidade NMEA em nos para km/h com 3 casas decimais (1 no = 1,852 km/h)
 * usando apenas aritmetica inteira. Abaixo de 1,2 km/h devolve "0.000". */
static void format_speed_kmh(char *speed)
{
  uint16_t knots = 0;
  uint16_t milli = 0;
  uint8_t decimals = 0;
  uint8_t digits = 0;
  uint8_t has_point = 0;

  for (const char *p = speed; *p; p++)
  {
    if (*p == '.' && !has_point)
    {
      has_point = 1;
    }
    else if (*p >= '0' && *p <= '9')
    {
      uint8_t d = (uint8_t)(*p - '0');
      digits = 1;
      if (!has_point)
      {
        if (knots < 1000)
          knots = (uint16_t)(knots * 10U + d);
      }
      else if (decimals < 3)
      {
        milli = (uint16_t)(milli * 10U + d);
        decimals++;
      }
    }
    else
    {
      digits = 0;
      break;
    }
  }

  if (!digits || knots > 999)
  {
    speed[0] = '\0';
    return;
  }

  while (decimals < 3)
  {
    milli *= 10U;
    decimals++;
  }

  uint32_t milliknots = (uint32_t)knots * 1000UL + milli;
  uint32_t kmh_milli = (milliknots * 1852UL + 500UL) / 1000UL;

  if (kmh_milli < 1200)
    strcpy_P(speed, PSTR("0.000"));
  else
    snprintf_P(speed, SPEED_BUF_SIZE, PSTR("%u.%03u"),
               (unsigned)(kmh_milli / 1000UL), (unsigned)(kmh_milli % 1000UL));
}

/* =========================================================================
 * FORMATACAO DA LUMINOSIDADE (BH1750)
 * ========================================================================= */
/* Escreve ,"lux":valor (lux = raw / 1,2 = raw * 5 / 6). Omite o campo se desconhecido. */
static void format_lux(char *out, uint8_t known, uint16_t raw)
{
  if (known)
    snprintf_P(out, LUX_BUF_SIZE, PSTR(",\"lux\":%u"), (uint16_t)(((uint32_t)raw * 5UL + 3UL) / 6UL));
  else
    out[0] = '\0';
}

/* =========================================================================
 * DECISAO DO MOMENTO DE ENVIO
 * ========================================================================= */
static uint8_t report_due(uint32_t since_report_ms, uint8_t fix_pending, uint32_t since_rmc_ms)
{
  if (fix_pending)
    return since_report_ms >= REPORT_MIN_GAP_MS;

  uint16_t limit = (since_rmc_ms < GPS_ALIVE_MS) ? REPORT_MAX_GAP_MS : REPORT_PERIOD_MS;
  return since_report_ms >= limit;
}

#endif /* TELEMETRY_LOGIC_H */

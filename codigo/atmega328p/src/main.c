/*
 * Sistema de Telemetria Automovel LABSIS - ATmega328P a 16 MHz (Arduino Nano V3)
 *
 * Versao simplificada para apresentacao no relatorio: mantem os mesmos registos,
 * perifericos, calculos e formato JSON do firmware utilizado nos ensaios,
 * removendo rotinas auxiliares de recuperacao em andamento e codigo assembly.
 *
 *   Pino        Ligacao
 *   ----------  --------------------------------------------------------------
 *   D0 (RX)     GPS NEO-6M (tramas NMEA)
 *   D1 (TX)     ESP8266 (linhas JSON) e GPS NEO-6M (comandos UBX no arranque)
 *   D8 (PB0)    Botao de viagem (toque breve = iniciar, 2 s = terminar)
 *   D9 (PB1)    LED de estado (1 Hz por interrupcao do Timer0)
 *   D10 (PB2)   Ventoinha 5 V via MOSFET (PWM do Timer1, OC1B)
 *   A0 (ADC0)   Sensor de temperatura LM35Z (referencia interna de 1,1 V)
 *   A1 (ADC1)   Tensao da bateria Li-ion (referencia de 5 V)
 *   A4 / A5     Barramento I2C (SDA / SCL): MPU6050 (0x68) e BH1750 (0x23)
 */
#ifndef F_CPU
#define F_CPU 16000000UL
#endif

#include <avr/io.h>
#include <util/delay.h>
#include <avr/interrupt.h>
#include <avr/pgmspace.h>
#include <avr/wdt.h>
#include <util/twi.h>
#include <string.h>
#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include "telemetry_logic.h"

/* =========================================================================
 * CONSTANTES DE HARDWARE E TEMPORIZACAO
 * ========================================================================= */
#define BAUD 115200
#define BRC_9600 ((F_CPU / 16 / 9600) - 1) /* UBRR = 103 (9615 bps, +0,2%) */
#define BRC ((F_CPU / 8 / BAUD) - 1)       /* UBRR = 16 com U2X0=1 (117647 bps, +2,1%) */
#define RX_BUF_SIZE 256                    /* Potencia de 2 para mascara rapida */

#define IMU_TICK_MS 5
#define LED_HEARTBEAT_HALF_MS 500          /* 500 ms ligado / 500 ms desligado = 1 Hz */
#define BTN_DEBOUNCE_TICKS 6               /* 6 x 5 ms = 30 ms */
#define BTN_LONG_PRESS_TICKS 400           /* 400 x 5 ms = 2 s */

#define ADC_TEMP_TICK_DIV 5                /* Le LM35 a cada 25 ms */
#define BAT_READ_EVERY_REPORTS 25          /* Le bateria a cada ~5 s */
#define ADC_BAT_SAMPLES 8
#define AREF_SETTLE_TICKS 32               /* 160 ms para estabilizar AREF em 1,1 V */
#define BAT_OFFSET_MV 190                  /* Compensacao da queda de tensao em carga */

#define TWI_TIMEOUT 2000

/* Enderecos e registos I2C */
#define BH1750_ADDR 0x23
#define BH1750_CONT_HIGH_RES 0x10
#define LUX_READ_TICKS 40                  /* 40 x 5 ms = 200 ms */

#define MPU6050_ADDR 0x68
#define MPU6050_PWR_MGMT_1 0x6B
#define MPU6050_CONFIG 0x1A
#define MPU6050_GYRO_CONFIG 0x1B
#define MPU6050_ACCEL_CONFIG 0x1C
#define MPU6050_ACCEL_XOUT 0x3B

/* Estados da alternancia entre o LM35 (1,1 V) e a bateria (5 V) */
typedef enum
{
  ADC_STATE_TEMP = 0,
  ADC_STATE_BAT = 1,
  ADC_STATE_SETTLE = 2
} ADC_State;

/* Estruturas de dados do MPU6050 */
typedef struct
{
  int16_t ax, ay, az;   /* mg */
  int32_t gx, gy, gz;   /* (graus/s) * 100 */
  int32_t temp_x10;     /* graus C * 10 */
  uint8_t n;
} MPU6050_SI_Data;

typedef struct
{
  int16_t ax, ay, az, temp, gx, gy, gz;
} MPU6050_Raw;

typedef struct
{
  int32_t ax, ay, az, temp, gx, gy, gz;
  uint8_t n;
} MPU6050_Accum;

/* Dados mais recentes do GPS (guardados como texto para ir direto ao JSON) */
typedef struct
{
  char timestamp[28];
  char status[2];
  char lat[16], ns[2];
  char lon[16], ew[2];
  char speed[SPEED_BUF_SIZE];
  char course[8];
} GpsData;

/* =========================================================================
 * VARIAVEIS GLOBAIS E BUFFERS
 * ========================================================================= */
volatile char rx_ring[RX_BUF_SIZE];
volatile uint8_t rx_head = 0;
volatile uint8_t rx_tail = 0;
volatile uint8_t flag_5ms = 0;
volatile uint32_t sys_ms = 0;

static char tx_buf[TX_BUF_SIZE];
static volatile uint16_t tx_pos = 0;
static volatile uint16_t tx_len = 0;

static GpsData gps = {"-", "V", "0.0", "", "0.0", "", "", ""};
static uint8_t gps_seq = 0;
static uint8_t gps_seen = 0;
static uint8_t gps_fresh = 0;
static uint8_t fix_pending = 0;
static uint32_t last_rmc_ms = 0;

static char nmea_line[100];
static uint8_t nmea_len = 0;

static uint8_t trip_flag = 0;
static uint8_t trip_seq = 0;
static uint8_t lux_known = 0;
static uint16_t lux_raw = 0;
static uint8_t battery_life = 100;

static uint8_t adc_state = ADC_STATE_TEMP;
static uint8_t adc_ticks = 0;
static uint32_t lm35_sum = 0;
static uint8_t lm35_count = 0;
static uint16_t bat_sum = 0;
static uint8_t bat_count = 0;

static uint8_t btn_stable = 0;
static uint8_t btn_db_cnt = 0;
static uint16_t btn_press_ticks = 0;
static uint8_t btn_long_fired = 0;

static MPU6050_Accum imu_sum;
static MPU6050_SI_Data imu;
static uint32_t last_report_ms = 0;

/* =========================================================================
 * COMANDOS UBX DE CONFIGURACAO DO NEO-6M (guardados em Flash / PROGMEM)
 * ========================================================================= */
static const uint8_t UBX_SYNC_FF[] PROGMEM = {0xFF, 0xFF};

/* SBAS desativado e modo de desempenho maximo (continuo) */
static const uint8_t UBX_SBAS_OFF[] PROGMEM = {
    0xB5, 0x62, 0x06, 0x16, 0x08, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x24, 0x8A};

static const uint8_t UBX_CONTINUOUS[] PROGMEM = {
    0xB5, 0x62, 0x06, 0x11, 0x02, 0x00,
    0x08, 0x00,
    0x21, 0x91};

/* Taxa de atualizacao: 200 ms (5 Hz) */
static const uint8_t UBX_5HZ[] PROGMEM = {
    0xB5, 0x62, 0x06, 0x08, 0x06, 0x00,
    0xC8, 0x00, 0x01, 0x00, 0x00, 0x00,
    0xDD, 0x68};

/* Modelo dinamico: 4 = automovel */
static const uint8_t UBX_AUTOMOTIVE[] PROGMEM = {
    0xB5, 0x62, 0x06, 0x24, 0x24, 0x00,
    0x01, 0x00, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x53, 0x70};

/* Desativa tramas nao usadas (deixa apenas RMC ativa) */
static const uint8_t UBX_GGA_OFF[] PROGMEM = {0xB5, 0x62, 0x06, 0x01, 0x08, 0x00, 0xF0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xFF, 0x23};
static const uint8_t UBX_GLL_OFF[] PROGMEM = {0xB5, 0x62, 0x06, 0x01, 0x08, 0x00, 0xF0, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x2A};
static const uint8_t UBX_GSA_OFF[] PROGMEM = {0xB5, 0x62, 0x06, 0x01, 0x08, 0x00, 0xF0, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x31};
static const uint8_t UBX_GSV_OFF[] PROGMEM = {0xB5, 0x62, 0x06, 0x01, 0x08, 0x00, 0xF0, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02, 0x38};
static const uint8_t UBX_VTG_OFF[] PROGMEM = {0xB5, 0x62, 0x06, 0x01, 0x08, 0x00, 0xF0, 0x05, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x46};

/* Passa a UART do GPS para 115200 bps */
static const uint8_t UBX_BAUD_115200[] PROGMEM = {
    0xB5, 0x62, 0x06, 0x00, 0x14, 0x00,
    0x01, 0x00, 0x00, 0x00, 0xD0, 0x08, 0x00, 0x00,
    0x00, 0xC2, 0x01, 0x00, 0x07, 0x00, 0x03, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0xC0, 0x7E};

/* =========================================================================
 * WATCHDOG E INTERRUPCOES
 * ========================================================================= */
/* Desliga o watchdog antes do main() para evitar reinicios em ciclo. */
void wdt_off_at_boot(void) __attribute__((naked, used, section(".init3")));
void wdt_off_at_boot(void)
{
  MCUSR = 0;
  wdt_disable();
}

/* Timer0 Compare Match A: executa a cada 1 ms. */
ISR(TIMER0_COMPA_vect)
{
  static uint16_t led_ms = 0;
  static uint8_t ms = 0;

  sys_ms++;

  if (++led_ms >= LED_HEARTBEAT_HALF_MS)
  {
    led_ms = 0;
    PINB = (1 << PB1); /* Inverte o LED em D9 (1 Hz) */
  }

  if (++ms >= IMU_TICK_MS)
  {
    ms = 0;
    flag_5ms = 1;      /* Sinaliza o ciclo de leitura dos sensores (200 Hz) */
  }
}

/* USART RX: guarda cada byte recebido do GPS num buffer circular. */
ISR(USART_RX_vect)
{
  char data = UDR0;
  uint8_t next = (rx_head + 1) & (RX_BUF_SIZE - 1);
  if (next != rx_tail)
  {
    rx_ring[rx_head] = data;
    rx_head = next;
  }
}

/* USART UDRE: envia a linha JSON byte a byte em segundo plano. */
ISR(USART_UDRE_vect)
{
  UDR0 = tx_buf[tx_pos++];
  UCSR0A = (UCSR0A & (1 << U2X0)) | (1 << TXC0);
  if (tx_pos >= tx_len)
    UCSR0B &= ~(1 << UDRIE0);
}

/* =========================================================================
 * GPIO, TEMPORIZADORES E PWM
 * ========================================================================= */
void gpio_init(void)
{
  DDRB |= (1 << PB1);   /* D9 (LED) como saida */
  PORTB &= ~(1 << PB1);
  DDRB &= ~(1 << PB0);  /* D8 (botao) como entrada com pull-up externo */
  PORTB &= ~(1 << PB0);
}

void timer0_init_1ms(void)
{
  TCCR0A = (1 << WGM01);              /* Modo CTC */
  TCCR0B = (1 << CS01) | (1 << CS00); /* Prescaler 64: 16 MHz / 64 = 250 kHz */
  OCR0A = 249;                        /* 250 x 4 us = 1 ms */
  TIMSK0 = (1 << OCIE0A);
}

void pwm_init(void)
{
  DDRB |= (1 << PB2);                                   /* D10 (OC1B) como saida */
  TCCR1A = (1 << COM1B1) | (1 << WGM11) | (1 << WGM10); /* Fast PWM 10 bits */
  TCCR1B = (1 << CS12) | (1 << WGM12);                  /* Prescaler 256 -> ~61 Hz */
  OCR1B = 0;
}

static uint32_t now_ms(void)
{
  cli();
  uint32_t t = sys_ms;
  sei();
  return t;
}

/* =========================================================================
 * UART (USART0)
 * ========================================================================= */
static void uart_config(uint16_t ubrr, uint8_t double_speed)
{
  cli();
  UBRR0H = (uint8_t)(ubrr >> 8);
  UBRR0L = (uint8_t)ubrr;
  UCSR0A = double_speed ? (1 << U2X0) : 0;
  UCSR0B = (1 << RXEN0) | (1 << TXEN0) | (1 << RXCIE0);
  UCSR0C = (1 << UCSZ01) | (1 << UCSZ00); /* 8N1 */
  sei();
}

void uart_init_9600(void)   { uart_config(BRC_9600, 0); }
void uart_init_115200(void) { uart_config(BRC, 1); }

static uint8_t uart_tx_busy(void)
{
  return (UCSR0B & (1 << UDRIE0)) != 0;
}

static void uart_tx_start(uint16_t len)
{
  tx_len = len;
  tx_pos = 0;
  UCSR0B |= (1 << UDRIE0);
}

void uart_transmit(char data)
{
  while (!(UCSR0A & (1 << UDRE0)))
    ;
  UDR0 = data;
}

uint8_t uart_available(void)
{
  return rx_head != rx_tail;
}

char uart_receive(void)
{
  char data = rx_ring[rx_tail];
  rx_tail = (rx_tail + 1) & (RX_BUF_SIZE - 1);
  return data;
}

static void uart_rx_flush(void)
{
  cli();
  rx_head = 0;
  rx_tail = 0;
  sei();
}

/* Envia um pacote UBX guardado em Flash pela UART de hardware. */
static void send_ubx_packet(const uint8_t *data, size_t len)
{
  for (size_t i = 0; i < len; i++)
    uart_transmit(pgm_read_byte(&data[i]));
}

/* =========================================================================
 * BARRAMENTO I2C (TWI A 400 KHZ)
 * ========================================================================= */
void TWI_Init(void)
{
  TWSR = 0x00;        /* Prescaler = 1 */
  TWBR = 12;          /* 16 MHz / (16 + 2 * 12) = 400 kHz */
  TWCR = (1 << TWEN);
}

static uint8_t TWI_Wait(uint8_t control)
{
  uint16_t timeout = TWI_TIMEOUT;
  TWCR = control | (1 << TWINT) | (1 << TWEN);
  while (!(TWCR & (1 << TWINT)))
  {
    if (--timeout == 0)
      return 0;
  }
  return 1;
}

uint8_t TWI_Start(void)
{
  if (!TWI_Wait(1 << TWSTA))
    return 0;
  return (TW_STATUS == TW_START || TW_STATUS == TW_REP_START);
}

void TWI_Stop(void)
{
  uint16_t timeout = TWI_TIMEOUT;
  TWCR = (1 << TWINT) | (1 << TWSTO) | (1 << TWEN);
  while (TWCR & (1 << TWSTO))
  {
    if (--timeout == 0)
    {
      TWCR = (1 << TWEN);
      return;
    }
  }
}

uint8_t TWI_Write(uint8_t data, uint8_t ack_status)
{
  TWDR = data;
  return TWI_Wait(0) && (TW_STATUS == ack_status);
}

uint8_t TWI_Read_ACK(uint8_t *out)
{
  if (!TWI_Wait(1 << TWEA) || TW_STATUS != TW_MR_DATA_ACK)
    return 0;
  *out = TWDR;
  return 1;
}

uint8_t TWI_Read_NACK(uint8_t *out)
{
  if (!TWI_Wait(0) || TW_STATUS != TW_MR_DATA_NACK)
    return 0;
  *out = TWDR;
  return 1;
}

static uint8_t TWI_Read_Bytes(uint8_t address, uint8_t *buf, uint8_t len)
{
  if (!TWI_Start() || !TWI_Write((uint8_t)(address << 1) | 1, TW_MR_SLA_ACK))
  {
    TWI_Stop();
    return 0;
  }
  for (uint8_t i = 0; i < len; i++)
  {
    uint8_t ok = (i == len - 1) ? TWI_Read_NACK(&buf[i]) : TWI_Read_ACK(&buf[i]);
    if (!ok)
    {
      TWI_Stop();
      return 0;
    }
  }
  TWI_Stop();
  return 1;
}

/* =========================================================================
 * MPU6050 (ACELEROMETRO E GIROSCOPIO)
 * ========================================================================= */
static uint8_t MPU6050_Write_Reg(uint8_t reg, uint8_t value)
{
  uint8_t ok = TWI_Start() &&
               TWI_Write((MPU6050_ADDR << 1) | 0, TW_MT_SLA_ACK) &&
               TWI_Write(reg, TW_MT_DATA_ACK) &&
               TWI_Write(value, TW_MT_DATA_ACK);
  TWI_Stop();
  return ok;
}

void MPU6050_Init(void)
{
  MPU6050_Write_Reg(MPU6050_PWR_MGMT_1, 0x00);   /* Sai do modo de repouso */
  _delay_ms(15);
  MPU6050_Write_Reg(MPU6050_CONFIG, 0x04);       /* Filtro passa-baixo ~20 Hz */
  _delay_ms(15);
  MPU6050_Write_Reg(MPU6050_ACCEL_CONFIG, 0x10); /* Escala +-8 g (4096 LSB/g) */
  _delay_ms(15);
  MPU6050_Write_Reg(MPU6050_GYRO_CONFIG, 0x10);  /* Escala +-1000 graus/s (32,8 LSB/(g/s)) */
  _delay_ms(100);
}

/* Le 14 bytes (aceleracao, temperatura e giroscopio) e remapeia para o veiculo. */
uint8_t MPU6050_Read_Raw(MPU6050_Raw *out)
{
  uint8_t buf[14];
  if (!TWI_Start() ||
      !TWI_Write((MPU6050_ADDR << 1) | 0, TW_MT_SLA_ACK) ||
      !TWI_Write(MPU6050_ACCEL_XOUT, TW_MT_DATA_ACK))
  {
    TWI_Stop();
    return 0;
  }
  if (!TWI_Read_Bytes(MPU6050_ADDR, buf, sizeof(buf)))
    return 0;

  int16_t raw_ax   = (int16_t)((buf[0]  << 8) | buf[1]);
  int16_t raw_ay   = (int16_t)((buf[2]  << 8) | buf[3]);
  int16_t raw_az   = (int16_t)((buf[4]  << 8) | buf[5]);
  int16_t raw_temp = (int16_t)((buf[6]  << 8) | buf[7]);
  int16_t raw_gx   = (int16_t)((buf[8]  << 8) | buf[9]);
  int16_t raw_gy   = (int16_t)((buf[10] << 8) | buf[11]);
  int16_t raw_gz   = (int16_t)((buf[12] << 8) | buf[13]);

  /* Rejeita leituras impossiveis (sensor em repouso ou falha de ligacao) */
  if ((raw_ax | raw_ay | raw_az) == 0)
    return 0;
  if ((raw_temp & raw_gx & raw_gy & raw_gz) == -1 || (raw_temp | raw_gx | raw_gy | raw_gz) == 0)
    return 0;

  /* Montagem vertical na placa: X=lateral, Y=longitudinal, Z=vertical */
  out->ax = raw_ay;
  out->ay = raw_az;
  out->az = raw_ax;
  out->gx = raw_gy;
  out->gy = raw_gz;
  out->gz = raw_gx;
  out->temp = raw_temp;
  return 1;
}

uint8_t MPU6050_Accumulate(MPU6050_Accum *acc)
{
  MPU6050_Raw r;
  if (!MPU6050_Read_Raw(&r) || acc->n == 255)
    return 0;

  acc->ax += r.ax;
  acc->ay += r.ay;
  acc->az += r.az;
  acc->gx += r.gx;
  acc->gy += r.gy;
  acc->gz += r.gz;
  acc->temp += r.temp;
  acc->n++;
  return 1;
}

static int32_t round_div(int32_t value, int32_t divisor)
{
  if (value >= 0)
    return (value + divisor / 2) / divisor;
  return -((-value + divisor / 2) / divisor);
}

static int32_t scale_avg(int32_t sum, uint8_t n, int32_t num, int32_t den)
{
  return round_div(sum * num, den * (int32_t)n);
}

/* Converte as somas acumuladas em unidades fisicas (mg, graus/s * 100 e C * 10). */
void MPU6050_Average_SI(const MPU6050_Accum *acc, MPU6050_SI_Data *out)
{
  uint8_t n = acc->n;
  out->n = n;
  if (n == 0)
    return;

  out->ax = (int16_t)scale_avg(acc->ax, n, 125, 512); /* 1000 / 4096 = 125 / 512 */
  out->ay = (int16_t)scale_avg(acc->ay, n, 125, 512);
  out->az = (int16_t)scale_avg(acc->az, n, 125, 512);
  out->gx = scale_avg(acc->gx, n, 125, 41);           /* 100 / 32,8 = 125 / 41 */
  out->gy = scale_avg(acc->gy, n, 125, 41);
  out->gz = scale_avg(acc->gz, n, 125, 41);
  out->temp_x10 = scale_avg(acc->temp, n, 1, 34) + 365;
}

/* =========================================================================
 * BH1750 (LUMINOSIDADE)
 * ========================================================================= */
static uint8_t BH1750_Start(void)
{
  uint8_t ok = TWI_Start() &&
               TWI_Write((BH1750_ADDR << 1) | 0, TW_MT_SLA_ACK) &&
               TWI_Write(BH1750_CONT_HIGH_RES, TW_MT_DATA_ACK);
  TWI_Stop();
  return ok;
}

static void BH1750_Service(void)
{
  static uint8_t ticks = 0;
  static uint8_t started = 0;

  if (++ticks < LUX_READ_TICKS)
    return;
  ticks = 0;

  uint8_t buf[2];
  lux_known = started && TWI_Read_Bytes(BH1750_ADDR, buf, 2);
  if (lux_known)
    lux_raw = ((uint16_t)buf[0] << 8) | buf[1];
  started = BH1750_Start();
}

/* =========================================================================
 * ADC, TEMPERATURA (LM35Z) E BATERIA
 * ========================================================================= */
void adc_init(void)
{
  ADMUX = (1 << REFS1) | (1 << REFS0);                              /* ADC0, referencia interna 1,1 V */
  ADCSRA = (1 << ADEN) | (1 << ADPS2) | (1 << ADPS1) | (1 << ADPS0); /* Prescaler 128 (125 kHz) */
  ADCSRA |= (1 << ADSC);                                            /* Descarta primeira conversao */
  while (ADCSRA & (1 << ADSC))
    ;
}

uint16_t adc_read(void)
{
  ADCSRA |= (1 << ADSC);
  while (ADCSRA & (1 << ADSC))
    ;
  return ADC;
}

uint8_t get_battery_level(uint16_t adc_avg_bat)
{
  uint16_t bat_mv = (uint16_t)(((uint32_t)adc_avg_bat * 5000UL + 512UL) / 1024UL) + BAT_OFFSET_MV;
  if (bat_mv < 3300) return 25;
  if (bat_mv < 3600) return 50;
  if (bat_mv < 3900) return 75;
  return 100;
}

static void battery_start(void)
{
  ADMUX = (1 << REFS0) | (1 << MUX0); /* ADC1, referencia de 5 V */
  (void)adc_read();                   /* Descarta leitura apos troca de referencia */
  bat_sum = 0;
  bat_count = 0;
  adc_state = ADC_STATE_BAT;
}

static void adc_service(void)
{
  switch (adc_state)
  {
  case ADC_STATE_TEMP:
    if (++adc_ticks >= ADC_TEMP_TICK_DIV)
    {
      adc_ticks = 0;
      lm35_sum += adc_read();
      lm35_count++;
    }
    break;

  case ADC_STATE_BAT:
    bat_sum += adc_read();
    if (++bat_count >= ADC_BAT_SAMPLES)
    {
      battery_life = get_battery_level(bat_sum / bat_count);
      ADMUX = (1 << REFS1) | (1 << REFS0); /* Regressa a ADC0 / 1,1 V */
      (void)adc_read();
      adc_ticks = 0;
      adc_state = ADC_STATE_SETTLE;
    }
    break;

  default: /* ADC_STATE_SETTLE: aguarda estabilizacao do condensador em AREF */
    (void)adc_read();
    if (++adc_ticks >= AREF_SETTLE_TICKS)
    {
      lm35_sum = 0;
      lm35_count = 0;
      adc_ticks = 0;
      adc_state = ADC_STATE_TEMP;
    }
    break;
  }
}

/* Media entre LM35Z e sensor interno do MPU6050, com filtro exponencial (1/16). */
static int16_t temperature_update(const MPU6050_SI_Data *imu_data)
{
  static int32_t lm35_x100 = 0;
  static uint8_t has_lm35 = 0;
  static int32_t filter_x16 = 0;
  static uint8_t filter_ready = 0;

  if (lm35_count > 0)
  {
    uint16_t adc_avg = (uint16_t)(lm35_sum / lm35_count);
    lm35_x100 = (int32_t)(((uint32_t)adc_avg * 11000UL + 512UL) / 1024UL);
    has_lm35 = 1;
    lm35_sum = 0;
    lm35_count = 0;
  }

  uint8_t has_mpu = imu_data->n > 0;
  if (has_lm35 || has_mpu)
  {
    int32_t mpu_x100 = (int32_t)imu_data->temp_x10 * 10L;
    int32_t new_x100;
    if (has_lm35 && has_mpu)
      new_x100 = (lm35_x100 + mpu_x100) / 2;
    else
      new_x100 = has_lm35 ? lm35_x100 : mpu_x100;

    if (!filter_ready)
    {
      filter_x16 = new_x100 * 16L;
      filter_ready = 1;
    }
    else
    {
      filter_x16 += new_x100 - round_div(filter_x16, 16);
    }
  }
  return (int16_t)round_div(round_div(filter_x16, 16), 10);
}

/* =========================================================================
 * GPS NEO-6M (CONFIGURACAO NO ARRANQUE E LEITURA NMEA RMC)
 * ========================================================================= */
/* Configura o GPS a 9600 bps (5 Hz, automovel, apenas RMC) e passa para 115200 bps. */
static void gps_setup(void)
{
  uart_init_9600();
  _delay_ms(50);

  send_ubx_packet(UBX_SYNC_FF, sizeof(UBX_SYNC_FF));
  _delay_ms(50);
  send_ubx_packet(UBX_SBAS_OFF, sizeof(UBX_SBAS_OFF));
  _delay_ms(50);
  send_ubx_packet(UBX_CONTINUOUS, sizeof(UBX_CONTINUOUS));
  _delay_ms(50);
  send_ubx_packet(UBX_5HZ, sizeof(UBX_5HZ));
  _delay_ms(50);
  send_ubx_packet(UBX_AUTOMOTIVE, sizeof(UBX_AUTOMOTIVE));
  _delay_ms(50);
  send_ubx_packet(UBX_GGA_OFF, sizeof(UBX_GGA_OFF));
  _delay_ms(50);
  send_ubx_packet(UBX_GLL_OFF, sizeof(UBX_GLL_OFF));
  _delay_ms(50);
  send_ubx_packet(UBX_GSA_OFF, sizeof(UBX_GSA_OFF));
  _delay_ms(50);
  send_ubx_packet(UBX_GSV_OFF, sizeof(UBX_GSV_OFF));
  _delay_ms(50);
  send_ubx_packet(UBX_VTG_OFF, sizeof(UBX_VTG_OFF));
  _delay_ms(50);

  send_ubx_packet(UBX_BAUD_115200, sizeof(UBX_BAUD_115200));
  _delay_ms(150);
  uart_init_115200();
  _delay_ms(50);
}

static uint8_t nmea_add_char(char c)
{
  if (c == '$' && nmea_len > 0 && nmea_line[0] != '$')
    nmea_len = 0;

  if (c == '\n' || c == '\r')
  {
    uint8_t complete = nmea_len > 0 && nmea_line[0] == '$';
    nmea_line[nmea_len] = '\0';
    nmea_len = 0;
    return complete;
  }

  if (nmea_len < sizeof(nmea_line) - 1)
    nmea_line[nmea_len++] = c;
  return 0;
}

/* Converte data e hora NMEA (DDMMYY, HHMMSS.sss) para formato ISO simples. */
static void format_nmea_timestamp(const char *t, const char *d, char *out, uint8_t out_size)
{
  if (strlen(t) < 6U || strlen(d) < 6U)
    return;

  char ms_str[4] = "000";
  if (t[6] == '.')
  {
    for (uint8_t i = 0; i < 3 && t[7 + i] >= '0' && t[7 + i] <= '9'; i++)
      ms_str[i] = t[7 + i];
  }

  snprintf_P(out, out_size, PSTR("20%c%c-%c%c-%c%c %c%c:%c%c:%c%c.%s"),
             d[4], d[5], d[2], d[3], d[0], d[1],
             t[0], t[1], t[2], t[3], t[4], t[5], ms_str);
}

static void gps_clear_fix(void)
{
  strcpy_P(gps.status, PSTR("V"));
  strcpy_P(gps.lat, PSTR("0.0"));
  strcpy_P(gps.lon, PSTR("0.0"));
  gps.ns[0] = '\0';
  gps.ew[0] = '\0';
  gps.speed[0] = '\0';
  gps.course[0] = '\0';
}

static void copy_field(char *dst, const char *src, uint8_t size)
{
  strncpy(dst, src, size - 1);
  dst[size - 1] = '\0';
}

static void copy_if_present(char *dst, const char *src, uint8_t size)
{
  if (src[0] != '\0')
    copy_field(dst, src, size);
}

static void split_fields(char *sentence, char *field[], uint8_t max_fields)
{
  uint8_t n = 0;
  char *p = sentence;
  field[n++] = p;
  for (; *p && *p != '*'; p++)
  {
    if (*p == ',')
    {
      *p = '\0';
      if (n < max_fields)
        field[n++] = p + 1;
    }
  }
  *p = '\0';
  while (n < max_fields)
    field[n++] = p;
}

enum { RMC_TIME = 1, RMC_STATUS, RMC_LAT, RMC_NS, RMC_LON, RMC_EW, RMC_SPEED, RMC_COURSE, RMC_DATE, RMC_FIELDS };

static void parse_rmc(char *sentence)
{
  char *field[RMC_FIELDS];
  split_fields(sentence, field, RMC_FIELDS);

  format_nmea_timestamp(field[RMC_TIME], field[RMC_DATE], gps.timestamp, sizeof(gps.timestamp));

  if (field[RMC_STATUS][0] != 'A')
  {
    gps_clear_fix();
    return;
  }

  strcpy_P(gps.status, PSTR("A"));
  copy_if_present(gps.lat, field[RMC_LAT], sizeof(gps.lat));
  copy_if_present(gps.ns, field[RMC_NS], sizeof(gps.ns));
  copy_if_present(gps.lon, field[RMC_LON], sizeof(gps.lon));
  copy_if_present(gps.ew, field[RMC_EW], sizeof(gps.ew));
  copy_field(gps.course, field[RMC_COURSE], sizeof(gps.course));
  copy_field(gps.speed, field[RMC_SPEED], sizeof(gps.speed));
  format_speed_kmh(gps.speed);
}

static void gps_handle_sentence(void)
{
  if (!nmea_checksum_ok(nmea_line) || strlen(nmea_line) <= 6)
    return;

  uint8_t is_gps = nmea_line[1] == 'G' && (nmea_line[2] == 'P' || nmea_line[2] == 'N');
  if (!is_gps || strncmp(&nmea_line[3], "RMC", 3) != 0)
    return;

  parse_rmc(nmea_line);
  gps_seq++;
  last_rmc_ms = now_ms();
  gps_seen = 1;
  gps_fresh = 1;
  fix_pending = 1;
}

static void gps_service(void)
{
  while (uart_available())
  {
    if (nmea_add_char(uart_receive()))
      gps_handle_sentence();
  }
}

/* =========================================================================
 * BOTAO DE VIAGEM (D8) E CONTROLO DA VENTOINHA (PWM D10)
 * ========================================================================= */
static uint8_t button_read(void)
{
  return (PINB & (1 << PB0)) != 0;
}

static void button_init(void)
{
  btn_stable = button_read();
  btn_long_fired = btn_stable;
}

static void trip_command(uint8_t start)
{
  trip_flag = start;
  trip_seq++;
}

static void button_service(void)
{
  uint8_t raw = button_read();
  uint8_t changed = 0;

  if (raw == btn_stable)
    btn_db_cnt = 0;
  else if (++btn_db_cnt >= BTN_DEBOUNCE_TICKS)
  {
    btn_db_cnt = 0;
    btn_stable = raw;
    changed = 1;
  }

  if (changed && btn_stable)
  {
    btn_press_ticks = 0;
    btn_long_fired = 0;
  }
  else if (changed && !btn_long_fired)
  {
    trip_command(1); /* Toque breve: iniciar gravacao */
  }

  if (btn_stable && !btn_long_fired && ++btn_press_ticks >= BTN_LONG_PRESS_TICKS)
  {
    btn_long_fired = 1;
    trip_command(0); /* Pressao de 2 s: terminar gravacao */
  }
}

void adjust_pwm_fan(int16_t temperature)
{
  static uint8_t fan_running = 0;

  if (temperature < 19 || (!fan_running && temperature < 20))
  {
    OCR1B = 0;
    fan_running = 0;
  }
  else if (!fan_running)
  {
    OCR1B = 1023; /* Arranque a 100% para vencer a inercia */
    fan_running = 1;
  }
  else if (temperature >= 40)
  {
    OCR1B = 1023;
  }
  else
  {
    uint8_t steps = (temperature > 20) ? (uint8_t)((temperature - 20) / 2) : 0;
    OCR1B = 200 + steps * 82; /* 20% + ~8% por cada 2 C acima de 20 C */
  }
}

/* =========================================================================
 * CONSTRUCAO E ENVIO DA MENSAGEM JSON (5 HZ)
 * ========================================================================= */
#define SGN(v) ((v) < 0 ? "-" : "")
#define INT_PART(v) (labs(v) / 100L)
#define DECIMALS(v) ((unsigned)(labs(v) % 100L))

static void send_report(uint16_t counter, int16_t temp_x10)
{
  char lux_field[LUX_BUF_SIZE];
  format_lux(lux_field, lux_known, lux_raw);
  uint16_t abs_temp = (uint16_t)abs(temp_x10);

  int len = snprintf_P(tx_buf, sizeof(tx_buf), PSTR(REPORT_JSON_FMT),
                       counter,
                       gps.timestamp, gps.status, gps.lat, gps.ns, gps.lon, gps.ew, gps.speed, gps.course,
                       (unsigned)gps_seq,
                       SGN(temp_x10), abs_temp / 10, abs_temp % 10,
                       (unsigned)battery_life,
                       (unsigned)trip_flag, (unsigned)trip_seq,
                       imu.ax, imu.ay, imu.az,
                       SGN(imu.gx), INT_PART(imu.gx), DECIMALS(imu.gx),
                       SGN(imu.gy), INT_PART(imu.gy), DECIMALS(imu.gy),
                       SGN(imu.gz), INT_PART(imu.gz), DECIMALS(imu.gz),
                       lux_field);
  if (len <= 0)
    return;
  if (len >= (int)sizeof(tx_buf))
    len = sizeof(tx_buf) - 1;
  uart_tx_start((uint16_t)len);
}

static void report_service(void)
{
  static uint16_t counter = 0;
  static uint8_t reports_since_bat = BAT_READ_EVERY_REPORTS - 1;

  uint32_t now = now_ms();
  uint32_t since_report = now - last_report_ms;
  uint32_t since_rmc = gps_seen ? now - last_rmc_ms : UINT32_MAX;

  if (gps_fresh && since_rmc >= GPS_LOST_MS)
  {
    gps_fresh = 0;
    gps_clear_fix();
  }

  if (uart_tx_busy() || !report_due(since_report, fix_pending, since_rmc))
    return;

  last_report_ms = now;
  fix_pending = 0;
  counter++;

  MPU6050_Average_SI(&imu_sum, &imu);
  memset(&imu_sum, 0, sizeof(imu_sum));

  int16_t temp_x10 = temperature_update(&imu);
  adjust_pwm_fan(temp_x10 / 10);

  if (adc_state == ADC_STATE_TEMP && ++reports_since_bat >= BAT_READ_EVERY_REPORTS)
  {
    reports_since_bat = 0;
    battery_start();
  }

  send_report(counter, temp_x10);
}

/* =========================================================================
 * INICIALIZACAO E CICLO PRINCIPAL
 * ========================================================================= */
void setup_inits(void)
{
  gpio_init();
  adc_init();
  timer0_init_1ms();
  sei();
  pwm_init();
  TWI_Init();

  _delay_ms(1500); /* Aguarda arranque do NEO-6M */
  gps_setup();

  MPU6050_Init();
  BH1750_Start();

  uart_rx_flush();
  nmea_len = 0;
}

int main(void)
{
  setup_inits();
  wdt_enable(WDTO_2S);
  button_init();

  flag_5ms = 0;
  last_report_ms = now_ms();

  while (1)
  {
    wdt_reset();

    gps_service();

    if (flag_5ms)
    {
      flag_5ms = 0;
      button_service();
      MPU6050_Accumulate(&imu_sum);
      BH1750_Service();
      adc_service();
    }

    report_service();
  }
}

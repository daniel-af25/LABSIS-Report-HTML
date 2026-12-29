# Firmware ATmega328P — Telemetria Automóvel LABSIS

Firmware do ATmega328P (16 MHz, Arduino Nano V3) com configuração direta dos registos, leitura dos sensores, controlo da ventoinha por PWM e envio de mensagens JSON a 5 Hz.

## Organização

- `src/main.c` — configuração direta dos registos do ATmega328P, rotinas de interrupção, leitura dos sensores (MPU6050, BH1750, NEO-6M, LM35Z e bateria), botão de viagem, controlo da ventoinha por PWM e envio da trama JSON.
- `include/telemetry_logic.h` — funções puras em C (independentes do hardware): validação do checksum NMEA, conversão de velocidade (nós → km/h em inteiros), formatação da luminosidade e temporização de envio.
- `test/test_logic/test_logic.c` — testes unitários executáveis no computador para validar a lógica e o comprimento máximo da linha JSON.

## Compilar e testar no PC

Compilar firmware (PlatformIO):

```powershell
pio run
```

Executar testes unitários da lógica (sem placa):

```powershell
gcc -std=c11 -Wall -Wextra -Iinclude test/test_logic/test_logic.c -o test_logic.exe
./test_logic.exe
```

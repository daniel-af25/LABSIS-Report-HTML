# Firmware ATmega328P — Telemetria Automóvel LABSIS

Versão simplificada e comentada em português do firmware do ATmega328P (16 MHz, Arduino Nano V3), preparada para fácil leitura e apresentação no relatório. Mantém a mesma configuração de periféricos (Timer0, Timer1 PWM, USART0, TWI/I²C, ADC, Watchdog), os mesmos cálculos e exatamente o mesmo formato de mensagem JSON a 5 Hz.

## Organização

- `src/main.c` — configuração direta dos registos do ATmega328P, rotinas de interrupção, leitura dos sensores (MPU6050, BH1750, NEO-6M, LM35Z e bateria), botão de viagem, controlo da ventoinha por PWM e envio da trama JSON.
- `include/telemetry_logic.h` — funções puras em C (independentes do hardware): validação do checksum NMEA, conversão de velocidade (nós → km/h em inteiros), formatação da luminosidade e temporização de envio.
- `test/test_logic/test_logic.c` — testes unitários executáveis no computador para validar a lógica e o comprimento máximo da linha JSON.

## Diferenças face à versão completa de ensaio

Foram removidas apenas rotinas defensivas de recuperação em andamento (UART por software em *assembly*, recuperação automática de barramento I²C preso, re-verificação periódica de registos do MPU6050, reconfiguração dinâmica do GPS após queda de energia e cálculo de horário de verão em Portugal), tornando o código mais curto e legível para defesa.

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

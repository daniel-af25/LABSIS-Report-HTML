O software é composto por três partes: o programa do ATmega328P (versão 15), o programa do ESP8266 e o servidor. Os fluxogramas seguem a simbologia normalizada:

```mermaid
flowchart LR
    A(["Início / fim"]):::ini ~~~ B["Processo"]:::proc ~~~ C{"Decisão"}:::dec ~~~ D[["Subprocesso"]]:::sub
```

### 4.1 Programa do ATmega328P

#### 4.1.1 Organização

O programa foi desenvolvido em C, com acesso direto aos registos, e está organizado em dois ficheiros:

- `main.c`: rotinas de interação com o hardware;
- `telemetry_logic.h`: cálculos e decisões independentes do hardware, o que permite o seu teste num computador.

O programa segue uma estrutura **não bloqueante**: as interrupções executam as operações breves e prioritárias, e o ciclo principal repete três tarefas.

```mermaid
flowchart TB
    I(["main()"]):::ini --> S[["setup_inits()"]]:::sub
    S --> W["Ativar o watchdog de 2 s"]:::proc
    W --> B[["button_init()"]]:::sub
    B --> K["Reiniciar o watchdog"]:::proc
    K --> G[["gps_service()"]]:::sub
    G --> F{"Passaram<br/>5 ms?"}:::dec
    F -->|Sim| N[["button_service()<br/>MPU6050_Service()<br/>BH1750_Service()<br/>adc_service()"]]:::sub
    N --> R[["report_service()"]]:::sub
    F -->|Não| R
    R --> K
```

*Figura 13 – Ciclo principal do ATmega328P.*
{: .legenda }

O ciclo é infinito, pelo que o fluxograma não inclui o símbolo de fim. Caso o programa bloqueie durante 2 s, o *watchdog* reinicia a placa.

#### 4.1.2 Configuração dos periféricos

| Periférico | Registos | Valor | Resultado |
| :--- | :--- | :--- | :--- |
| **Timer0** | `TCCR0A` | `WGM01` | Modo CTC |
| | `TCCR0B` | `CS01`, `CS00` | Divisor de 64: 16 MHz / 64 = 250 kHz (4 µs) |
| | `OCR0A`, `TIMSK0` | 249, `OCIE0A` | 250 × 4 µs = interrupção a cada **1 ms** |
| **Timer1** | `TCCR1A` | `COM1B1`, `WGM11`, `WGM10` | *Fast PWM* de 10 bits, saída não invertida em OC1B |
| | `TCCR1B` | `WGM12`, `CS12` | Divisor de 256: 16 MHz / (256 × 1024) = **61 Hz** |
| | `OCR1B` | 0 a 1023 | Fator de ciclo da ventoinha |
| **USART0** | `UBRR0` | 16 (ou 103) | 117 647 bps (ou 9615 bps) |
| | `UCSR0A` | `U2X0` | Velocidade dupla a 115 200 bps. Também se leem `UDRE0` (pode escrever) e `TXC0` (envio terminado) |
| | `UCSR0B` | `RXEN0`, `TXEN0`, `RXCIE0` | Recetor, emissor e interrupção de receção. `UDRIE0` só é ligado durante um envio |
| | `UCSR0C` | `UCSZ01`, `UCSZ00` | 8 bits de dados, sem paridade, 1 *stop bit* |
| **ADC** | `ADMUX` | `REFS1`, `REFS0` | Canal ADC0 (LM35) com referência de 1,1 V |
| | `ADMUX` | `REFS0`, `MUX0` | Canal ADC1 (bateria) com referência de 5 V |
| | `ADCSRA` | `ADEN`, `ADPS2:0` = 111 | Divisor de 128: 125 kHz, 104 µs por conversão |
| **TWI (I²C)** | `TWBR`, `TWSR` | 12, divisor 1 | 16 MHz / (16 + 2 × 12) = **400 kHz** |
| | `TWCR` | `TWINT`, `TWEN`, `TWSTA`, `TWSTO`, `TWEA` | START, STOP e ACK. O estado é verificado em `TWSR` após cada passo |
| **Watchdog** | `wdt_enable()` | `WDTO_2S` | Reinício ao fim de 2 s. É desligado logo no arranque (`.init3`) |
| **GPIO** | `DDRB`, `PORTB`, `PINB` | PB0 entrada; PB1 e PB2 saídas | Botão, LED e ventoinha |

*Tabela 8 – Configuração dos registos do ATmega328P [[9]](#ref-9).*
{: .legenda }

**Erro da UART a 115 200 bps.** Com um cristal de 16 MHz, o valor mais próximo de 115 200 bps é 117 647 bps, o que corresponde a um erro de +2,1 %. Este valor é inferior ao erro total tolerado pelo recetor (3,9 %), embora superior ao recomendado pelo fabricante (1,5 %) [[9]](#ref-9). A comunicação com o ESP8266 decorre sem dificuldades nestas condições. Os comandos enviados ao GPS, mais sensíveis a este desvio, são gerados por software com 139 ciclos por bit (16 MHz / 139 = 115 108 bps), o que reduz o erro para −0,08 %.

**Configuração dos sensores**

| Dispositivo | Configuração | Valor |
| :--- | :--- | :--- |
| MPU6050 | `PWR_MGMT_1` = 0x00 | Tira o sensor do modo de repouso |
| | `CONFIG` = 0x04 | Filtro passa-baixo de cerca de 20 Hz |
| | `ACCEL_CONFIG` = 0x10 | ±8 g |
| | `GYRO_CONFIG` = 0x10 | ±1000 °/s |
| BH1750 | Comando 0x10 | Medição contínua, resolução de 1 lux |
| NEO-6M [[17]](#ref-17) | `CFG-RATE` | Uma posição a cada 200 ms (5 Hz) |
| | `CFG-NAV5` | Modelo dinâmico "automóvel" |
| | `CFG-MSG` | Só a frase RMC; as restantes são desligadas |
| | `CFG-SBAS`, `CFG-RXM` | SBAS desligado e modo de desempenho máximo |
| | `CFG-PRT` | Passa a UART do GPS para 115 200 bps |

*Tabela 9 – Configuração dos sensores.*
{: .legenda }

#### 4.1.3 Interrupções

<div class="tres" markdown="1">

```mermaid
flowchart TB
    A1(["Timer0<br/>a cada 1 ms"]):::ini --> A2["Incrementar<br/>sys_ms"]:::proc
    A2 --> A3{"Passaram<br/>500 ms?"}:::dec
    A3 -->|Sim| A4["Inverter<br/>o LED"]:::proc --> A5{"Passaram<br/>5 ms?"}:::dec
    A3 -->|Não| A5
    A5 -->|Sim| A6["flag_5ms = 1"]:::proc --> A7(["Fim"]):::fim
    A5 -->|Não| A7
```

```mermaid
flowchart TB
    B1(["USART_RX<br/>chegou um byte"]):::ini --> B2["Ler UDR0"]:::proc
    B2 --> B3{"Há espaço<br/>no buffer?"}:::dec
    B3 -->|Sim| B4["Guardar<br/>o byte"]:::proc --> B5(["Fim"]):::fim
    B3 -->|Não| B5
```

```mermaid
flowchart TB
    C1(["USART_UDRE<br/>emissor livre"]):::ini --> C2["Enviar o<br/>byte seguinte"]:::proc
    C2 --> C3{"Era o<br/>último?"}:::dec
    C3 -->|Sim| C4["Desligar<br/>UDRIE0"]:::proc --> C5(["Fim"]):::fim
    C3 -->|Não| C5
```

</div>

*Figura 14 – As três rotinas de interrupção.*
{: .legenda }

A comutação do LED a cada 500 ms, realizada na interrupção, assegura uma frequência de **1 Hz**, independentemente da carga do ciclo principal.

#### 4.1.4 Configuração do GPS no arranque

No arranque, o GPS pode encontrar-se a 9600 bps (após ser alimentado) ou a 115 200 bps (se apenas a placa tiver sido reiniciada). O programa identifica a velocidade antes de proceder à configuração.

```mermaid
flowchart TB
    I(["gps_setup()"]):::ini --> A["UART a 115 200 bps"]:::proc
    A --> B{"Chega uma<br/>frase NMEA válida<br/>em 1,3 s?"}:::dec
    B -->|Sim| C[["gps_back_to_9600()"]]:::sub
    B -->|Não| D["UART a 9600 bps"]:::proc
    C --> E["Enviar a configuração:<br/>SBAS, modo contínuo, 5 Hz,<br/>automóvel, só RMC"]:::proc
    D --> E
    E --> F{"O GPS está<br/>a 9600 bps?"}:::dec
    F -->|Sim| G["Mandar o GPS passar para<br/>115 200 bps e mudar a UART"]:::proc
    F -->|Não| H["Manter 115 200 bps"]:::proc
    G --> J["Escrever a linha<br/>de diagnóstico"]:::proc
    H --> J
    J --> K(["Fim"]):::fim
```

*Figura 15 – Configuração do GPS.*
{: .legenda }

Caso o GPS perca a alimentação durante a viagem, o programa deteta a situação e volta a configurá-lo, sem reiniciar a placa.

#### 4.1.5 Leitura do MPU6050

```mermaid
flowchart TB
    I(["MPU6050_Service()<br/>a cada 5 ms"]):::ini --> W{"À espera de<br/>uma pausa?"}:::dec
    W -->|Sim| X["Descontar 5 ms"]:::proc --> Z(["Fim"]):::fim
    W -->|Não| C{"Falta<br/>configurar?"}:::dec
    C -->|Sim| D["Escrever o registo<br/>seguinte da tabela"]:::proc --> Z
    C -->|Não| V{"Configuração<br/>verificada?"}:::dec
    V -->|Não| VV[["MPU6050_Check_Config()"]]:::sub --> Z
    V -->|Sim| R[["MPU6050_Accumulate()"]]:::sub
    R --> E{"Passou 1 s ou houve<br/>5 falhas seguidas?"}:::dec
    E -->|Não| Z
    E -->|Sim| Q{"Registos<br/>corretos?"}:::dec
    Q -->|Sim| Z
    Q -->|Não| RR[["MPU6050_Restart()"]]:::sub --> Z
```

*Figura 16 – Máquina de estados do MPU6050 (simplificada).*
{: .legenda }

As leituras válidas são acumuladas em inteiros de 32 bits e, no momento do envio, é calculada a média (cerca de 40 leituras), o que reduz o ruído sem perda de resolução. São rejeitadas as amostras fisicamente impossíveis, indicativas de um sensor reiniciado ou de uma ligação interrompida.

#### 4.1.6 ADC: temperatura e bateria

O LM35 e a bateria requerem tensões de referência distintas. Uma vez que o condensador do pino AREF retarda a transição de 5 V para 1,1 V, a leitura foi organizada em três estados:

```mermaid
flowchart LR
    T["TEMP<br/>lê o LM35 a cada 25 ms"]:::proc -->|a cada 25 envios, cerca de 5 s| B["BAT<br/>8 leituras da bateria, 40 ms"]:::proc
    B -->|muda para 1,1 V| S["SETTLE<br/>descarta leituras, 160 ms"]:::proc
    S -->|referência estável| T
```

*Figura 17 – Estados do ADC.*
{: .legenda }

A temperatura final corresponde à média entre o LM35 e o sensor interno do MPU6050, suavizada por um filtro exponencial com fator 1/16.

#### 4.1.7 Botão e ventoinha

<div class="lado-a-lado" markdown="1">

```mermaid
flowchart TB
    A(["button_service()<br/>a cada 5 ms"]):::ini --> B{"Estado novo<br/>estável há 30 ms?"}:::dec
    B -->|Premido| C["Começar<br/>a contar"]:::proc --> E
    B -->|Solto antes<br/>de 2 s| D["trip = 1<br/>(iniciar viagem)"]:::proc --> E
    B -->|Não| E{"Premido<br/>há 2 s?"}:::dec
    E -->|Sim| F["trip = 0<br/>(terminar viagem)"]:::proc --> G(["Fim"]):::fim
    E -->|Não| G
```

```mermaid
flowchart TB
    J(["adjust_pwm_fan()<br/>em cada envio"]):::ini --> K{"T < 19 °C, ou<br/>parada e T < 20 °C?"}:::dec
    K -->|Sim| L["PWM = 0"]:::proc --> R(["Fim"]):::fim
    K -->|Não| M{"Parada, ou<br/>T ≥ 40 °C?"}:::dec
    M -->|Sim| N["PWM = 100 %"]:::proc --> R
    M -->|Não| P["PWM = 20 % + 8 %<br/>por cada 2 °C<br/>acima de 20 °C"]:::proc --> R
```

</div>

*Figura 18 – Leitura do botão e controlo da ventoinha.*
{: .legenda }

#### 4.1.8 Envio da linha JSON

```mermaid
flowchart TB
    I(["report_service()"]):::ini --> A{"GPS em silêncio<br/>há mais de 1 s?"}:::dec
    A -->|Sim| B[["gps_clear_fix()"]]:::sub --> C
    A -->|Não| C[["gps_recovery_service()"]]:::sub
    C --> D{"Linha livre e<br/>hora de enviar?"}:::dec
    D -->|Não| Z(["Fim"]):::fim
    D -->|Sim| E["Calcular as médias<br/>do MPU6050"]:::proc
    E --> F["Atualizar a temperatura<br/>e a ventoinha"]:::proc
    F --> G["A cada 25 envios,<br/>medir a bateria"]:::proc
    G --> H[["send_report()"]]:::sub --> Z
```

*Figura 19 – Preparação e envio de cada linha.*
{: .legenda }

A mensagem é enviada à chegada de uma nova posição do GPS ou, na sua ausência, a cada 200 ms. O formato é o seguinte (valores de exemplo):

```json
{"counter":1200, "timestamp":"2026-12-28 14:00:00.200", "status":"A",
 "lat":"4100.00000", "ns":"N", "lon":"00830.00000", "ew":"W",
 "speed":"50.004", "course":"180.00", "gps":57, "temp":28.9,
 "battery_life":100, "trip":1, "trip_seq":1,
 "accelX":12, "accelY":-85, "accelZ":1003,
 "gyroX":0.12, "gyroY":-0.31, "gyroZ":1.45,"lux":1306}
```

As acelerações são expressas em mg e as velocidades angulares em °/s. Na ausência de sinal GPS, o campo `status` assume o valor `V` e o campo `speed` é enviado vazio, de modo a distinguir uma velocidade desconhecida de uma velocidade nula.

#### 4.1.9 Funções desenvolvidas

<details markdown="1">
<summary>Arranque, tempo, portos e PWM</summary>

| Função | Descrição |
| :--- | :--- |
| `main` | Inicializa tudo e repete o ciclo principal |
| `setup_inits` | Chama todas as inicializações pela ordem correta |
| `wdt_off_at_boot` | Desliga o *watchdog* antes do `main`, para evitar reinícios sucessivos |
| `ISR(TIMER0_COMPA_vect)` | Relógio de 1 ms, LED de 1 Hz e sinal de 5 ms |
| `ISR(USART_RX_vect)` | Guarda cada byte do GPS num *buffer* circular de 256 posições |
| `ISR(USART_UDRE_vect)` | Envia a linha JSON byte a byte, em segundo plano |
| `gpio_init` | Configura o LED como saída e o botão como entrada |
| `timer0_init_1ms` | Configura o Timer0 para 1 ms |
| `pwm_init` | Configura o Timer1 para o PWM da ventoinha |
| `wait_start`, `wait_ms_timer` | Contagem e espera em milissegundos, usadas só no arranque |
| `now_ms` | Devolve o tempo desde o arranque, lido sem interrupções a meio |

</details>

<details markdown="1">
<summary>UART</summary>

| Função | Descrição |
| :--- | :--- |
| `uart_config` | Escreve a velocidade e o formato nos registos da USART |
| `uart_init_115200`, `uart_init_9600` | Escolhem uma das duas velocidades usadas |
| `uart_tx_busy` | Indica se ainda há uma linha a ser enviada |
| `uart_tx_start` | Começa o envio do *buffer* por interrupção |
| `uart_transmit`, `uart_print_P` | Envio direto de um byte ou de um texto guardado na Flash, só no arranque |
| `uart_rx_flush`, `uart_available`, `uart_receive` | Limpam, consultam e leem o *buffer* de receção |
| `bb_tx_byte_115200` | Envia um byte por software, com 139 ciclos por bit |
| `send_ubx_bytes` | Envia um comando ao GPS pela UART ou por software |

</details>

<details markdown="1">
<summary>I²C, MPU6050 e BH1750</summary>

| Função | Descrição |
| :--- | :--- |
| `TWI_Init` | Configura o I²C a 400 kHz |
| `TWI_Run` | Executa um passo do I²C, com tempo limite |
| `TWI_Start`, `TWI_Stop`, `TWI_Write` | Condições de início e fim, e envio de um byte com verificação do ACK |
| `TWI_Read_ACK`, `TWI_Read_NACK` | Leem um byte e pedem, ou não, o seguinte |
| `TWI_Read_Bytes` | Lê vários bytes seguidos de um dispositivo |
| `TWI_Recover`, `TWI_Abort` | Libertam o barramento quando um sensor o deixa preso |
| `MPU6050_Write_Reg`, `MPU6050_Read_Regs` | Escrevem e leem registos do sensor |
| `MPU6050_Init` | Configuração inicial, no arranque |
| `MPU6050_Check_Config` | Confirma que os registos têm os valores esperados |
| `MPU6050_Restart` | Recomeça a configuração depois de uma falha |
| `MPU6050_Read_Raw` | Lê os 14 bytes, rejeita leituras impossíveis e converte os eixos |
| `MPU6050_Accumulate` | Soma uma leitura às anteriores |
| `MPU6050_Service` | Máquina de estados chamada a cada 5 ms |
| `MPU6050_Average_SI` | Calcula as médias em mg, °/s e °C |
| `round_div`, `scale_avg` | Divisão arredondada e mudança de escala, só com inteiros |
| `BH1750_Start`, `BH1750_Service` | Pedem uma medição e leem-na a cada 200 ms |

</details>

<details markdown="1">
<summary>ADC, temperatura, bateria, ventoinha e botão</summary>

| Função | Descrição |
| :--- | :--- |
| `adc_init`, `adc_read` | Configuram o ADC e fazem uma conversão |
| `adc_service` | Máquina de estados entre o LM35 e a bateria |
| `battery_start` | Muda para o canal e a referência da bateria |
| `get_battery_level` | Converte a leitura em 25, 50, 75 ou 100 % |
| `temperature_update` | Combina os dois sensores e filtra a temperatura |
| `adjust_pwm_fan` | Calcula o PWM da ventoinha, com histerese e arranque a 100 % |
| `button_init`, `button_read`, `button_service` | Leitura do botão, eliminação de ressaltos e duração do toque |
| `trip_command` | Regista o pedido de início ou de fim da viagem |

</details>

<details markdown="1">
<summary>GPS: configuração, leitura e recuperação</summary>

| Função | Descrição |
| :--- | :--- |
| `gps_setup` | Descobre a velocidade do GPS e envia toda a configuração |
| `gps_back_to_9600` | Faz o GPS voltar a 9600 bps |
| `detect_gps_nmea` | Verifica se chegam frases válidas à velocidade atual |
| `send_ubx_wait_ack`, `ubx_check_ack` | Enviam um comando e confirmam a resposta |
| `print_ack` | Escreve o resultado no diagnóstico |
| `nmea_add_char` | Junta os caracteres até formar uma frase |
| `gps_service` | Processa os bytes recebidos |
| `gps_handle_sentence` | Valida a frase e escolhe as RMC |
| `parse_rmc`, `split_fields` | Separam os campos da frase RMC |
| `copy_field`, `copy_if_present` | Copiam um campo sem ultrapassar o tamanho |
| `gps_clear_fix` | Apaga a posição e a velocidade quando não há sinal |
| `gps_probe_start`, `gps_command_send_part`, `gps_recovery_service` | Reconfiguram o GPS em andamento, sem parar o ciclo |
| `format_nmea_to_pt_iso` | Converte a hora UTC na hora de Portugal |
| `parse_two_digits`, `days_in_month`, `day_of_week`, `is_portugal_dst_utc` | Cálculos de calendário e da hora de verão |

</details>

<details markdown="1">
<summary>Envio e lógica testável (telemetry_logic.h)</summary>

| Função | Descrição |
| :--- | :--- |
| `report_service` | Decide quando enviar e prepara os valores |
| `send_report` | Escreve a linha JSON e inicia o envio |
| `report_due` | Regra do momento de envio (100 a 250 ms) |
| `hex_val`, `nmea_checksum_ok` | Verificam a soma de controlo das frases do GPS |
| `format_speed_kmh` | Converte nós em km/h com três casas decimais; abaixo de 1,2 km/h devolve zero |
| `format_lux` | Converte a leitura do BH1750 em lux |
| `gps_rec_init`, `gps_rec_byte`, `gps_rec_sentence` | Registam o que chega do GPS |
| `gps_rec_next`, `gps_rec_probe_done`, `gps_rec_command_done` | Decidem o passo seguinte da recuperação |

</details>

### 4.2 Programa do ESP8266

O ESP8266 estabelece a ligação entre a UART e o MQTT. Recorre às bibliotecas PubSubClient [[18]](#ref-18), para o protocolo MQTT, e WiFiManager [[19]](#ref-19), para a seleção da rede a partir de um telemóvel.

```mermaid
flowchart TB
    I(["Início"]):::ini --> A["setup(): UART em GPIO13,<br/>I²C, ecrã e EEPROM"]:::proc
    A --> B[["startWiFiManagerPortal()"]]:::sub
    B --> C[["startOtaServices()"]]:::sub
    C --> O{"Atualização de<br/>firmware a decorrer?"}:::dec
    O -->|Sim| O
    O -->|Não| D[["handleMqttConnection()"]]:::sub
    D --> E{"Chegou uma linha<br/>completa entre chaves?"}:::dec
    E -->|Sim| F["Publicar em telemetry_01"]:::proc
    F --> G[["parseFieldsForOLED()<br/>updateTelemetryOLED()"]]:::sub
    G --> H{"3 s sem linhas?"}:::dec
    E -->|Não| H
    H -->|Sim| J["Mostrar NO DATA"]:::proc --> K
    H -->|Não| K["A cada 10 s,<br/>publicar o diagnóstico"]:::proc
    K --> O
```

*Figura 20 – Programa do ESP8266.*
{: .legenda }

Na função `handleMqttConnection`, é efetuada uma tentativa de ligação ao *broker* a cada 2 s, sem interromper as restantes tarefas. Após 30 falhas consecutivas, é aberto o portal de configuração.

<div class="tres" markdown="1">

![Ecrã de arranque](assets/imagens/oled_ligar.jpg)

![Ecrã do portal de configuração](assets/imagens/oled_portal.jpg)

![Ecrã em funcionamento](assets/imagens/oled_viagem.jpg)

</div>

*Figura 21 – Ecrãs do OLED: a ligar à rede, portal de configuração e funcionamento normal (Wi-Fi, estado do MQTT, bateria, GPS, temperatura e velocidade).*
{: .legenda }

Se a rede configurada não for encontrada em 20 s, o ESP8266 cria uma rede própria, através da qual é possível selecionar outra rede e indicar o endereço do servidor.

Configurações principais:

- **UART:** 115 200 bps, com `Serial.swap()` para receção em GPIO13 e *buffer* de 1024 bytes.
- **MQTT:** *buffer* de 512 bytes, uma vez que a mensagem mais longa possível tem 368 caracteres e o valor de origem é 256 [[18]](#ref-18). Se a ligação for interrompida, o *broker* publica automaticamente o estado `OFFLINE` (*Last Will*).
- **EEPROM e OTA:** o endereço do *broker* é guardado em EEPROM e o programa pode ser atualizado por Wi-Fi, mediante palavra-passe, sem abrir a caixa.

<details markdown="1">
<summary>Funções do ESP8266</summary>

| Função | Descrição |
| :--- | :--- |
| `setup`, `loop` | Inicialização e ciclo principal |
| `handleMqttConnection` | Mantém o Wi-Fi e o MQTT ligados |
| `mqttCallback` | Recebe o estado da gravação enviado pelo servidor |
| `startWiFiManagerPortal`, `waitForWiFi` | Ligam à rede guardada ou abrem o portal de configuração |
| `saveConfigCallback`, `saveSettings`, `loadSettings`, `resetToDefaultSettings` | Guardam, leem e repõem o endereço do *broker* na EEPROM |
| `parseFieldsForOLED` | Extrai da linha os quatro valores do ecrã, sem reservar memória |
| `updateTelemetryOLED` | Desenha o ecrã principal |
| `drawRSSIBars`, `drawBatteryIcon` | Barras do sinal Wi-Fi e ícone da bateria |
| `showBootConnecting`, `showPortalScreen`, `showOtaReadyScreen`, `showOtaProgressScreen`, `showOtaMessageScreen` | Ecrãs de arranque, configuração e atualização |
| `startOtaServices`, `stopOtaServices` | Ligam e desligam as atualizações por Wi-Fi |
| `handleRootHttp` | Página de estado no navegador |

</details>

### 4.3 Servidor: Node-RED

O fluxo do Node-RED está organizado em oito grupos funcionais: base de dados, tema do painel, telemetria em tempo real, segurança, mapa, perfis de condutor e veículo, gravação e relatório.

```mermaid
flowchart TB
    I(["Mensagem MQTT"]):::ini --> A[["Parse & Transform Ingress"]]:::sub
    A --> B{"JSON<br/>válido?"}:::dec
    B -->|Não| X(["Fim"]):::fim
    B -->|Sim| C[["Telemetry Filter Gateway"]]:::sub
    C --> D["Atualizar o painel e o mapa"]:::proc
    D --> E{"Impacto ≥ 3,5 g<br/>ou capotamento?"}:::dec
    E -->|Sim| F["Enviar email e Telegram<br/>(no máximo 1 por minuto)"]:::proc --> G
    E -->|Não| G{"Pedido de início<br/>ou fim da viagem?"}:::dec
    G -->|Início| H["Criar a viagem<br/>na base de dados"]:::proc --> L
    G -->|Fim| J["Fechar a viagem"]:::proc --> K[["Gerar o relatório"]]:::sub --> X
    G -->|Não| L{"A gravar?"}:::dec
    L -->|Sim| M["Guardar a amostra<br/>em SQLite"]:::proc --> X
    L -->|Não| X
```

*Figura 22 – Tratamento de cada mensagem no Node-RED (o painel, a segurança e a gravação são executados em paralelo).*
{: .legenda }

<details markdown="1">
<summary>Funções desenvolvidas no Node-RED</summary>

| Função | Descrição |
| :--- | :--- |
| Parse & Transform Ingress | Lê o JSON, converte mg em g e as coordenadas NMEA em graus decimais |
| Telemetry Filter Gateway | Rejeita saltos de velocidade do GPS que o acelerómetro não confirma |
| Calculate Vehicle Dynamics | Calcula o raio da curva, R = v / ω, e classifica a manobra |
| Smooth Slide | Estima a posição entre leituras, para o carro se mover no mapa sem saltos |
| Accident Detection | Deteta impactos (≥ 3,5 g) e capotamentos (≥ 120 °/s ou veículo invertido) |
| Session Recorder Engine | Inicia e termina a viagem e grava cada amostra |
| Create All Tables, Add New Columns | Criam a base de dados e acrescentam as colunas em falta |
| Format Drivers Dropdown, Format Vehicles Dropdown, Format HUD Status | Preenchem as listas e o texto de estado do painel |
| Build Insert Driver, Sync Driver Email | Registam um condutor e o respetivo email |
| Catalog Dispatcher, Catalog Formatter | Pesquisam no catálogo de 25 374 automóveis e adicionam um veículo |
| Sync Vehicle Specs & Mass, Apply Specs to Physics Engine, Save Crew & Vehicle Mass | Leem a potência e a massa do veículo e somam os ocupantes |
| Request Car Limits, Store Car Limits | Pedem e guardam os limites de aceleração do automóvel |
| Trigger Debrief Prep | Espera 1 s pelas últimas gravações e lança o relatório |
| Format Email, Score & HUD | Envia o PDF e grava a pontuação |

</details>

**Base de dados.** A informação é armazenada em cinco tabelas:

```mermaid
erDiagram
    car_catalog ||--o{ vehicles : "dá origem a"
    drivers ||--o{ sessions : "conduz"
    vehicles ||--o{ sessions : "é usado em"
    sessions ||--o{ telemetry_points : "contém"
    drivers {
        text name PK
        text email
    }
    vehicles {
        text name PK
        int catalog_id
        int weight_kg
        real power_hp
    }
    sessions {
        text id PK
        text driver
        text vehicle
        datetime start_time
        int efficiency_score
    }
    telemetry_points {
        int id PK
        text session_id
        datetime timestamp
        real speed
        real lat_lon
        real accel_XYZ
        real gyro_XYZ
        real lux
    }
```

*Figura 23 – Base de dados (principais colunas).*
{: .legenda }

### 4.4 Relatório de viagem e pontuação

No final de cada viagem, o programa `generate_trip_debrief.js` gera os ficheiros PDF e CSV.

```mermaid
flowchart TB
    I(["Fim da viagem"]):::ini --> A["Ler a viagem, o condutor<br/>e o veículo da base de dados"]:::proc
    A --> B["Calcular os limites do automóvel"]:::proc
    B --> C["Retirar o desvio dos sensores<br/>e a inclinação da estrada"]:::proc
    C --> D["Exportar o CSV"]:::proc
    D --> E{"Dados suficientes<br/>e de confiança?"}:::dec
    E -->|Sim| F["Detetar incidentes,<br/>pontuar e calcular a margem"]:::proc --> H
    E -->|Não| G["Relatório sem pontuação,<br/>com o motivo"]:::proc --> H
    H["Desenhar o mapa e<br/>gerar o PDF"]:::proc --> J["Enviar por email"]:::proc --> K(["Fim"]):::fim
```

*Figura 24 – Geração do relatório de viagem.*
{: .legenda }

**1. Limites do automóvel.** Para cada veículo são calculados limites de aceleração, travagem e curva, em função da potência, da massa, da tração e dos pneus. Para o Audi A3 utilizado, com 150 kg de ocupantes, obtêm-se 0,47 g em curva, 0,48 g em aceleração e 0,52 g em travagem.

**2. Utilização da aderência.** Em cada amostra é calculado o índice

<div class="formula"><math display="block"><mi>k</mi><mo>=</mo><msqrt><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mi>x</mi></msub><msub><mi>a</mi><mrow><mi>x</mi><mo>,</mo><mi>lim</mi></mrow></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>+</mo><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mi>y</mi></msub><msub><mi>a</mi><mrow><mi>y</mi><mo>,</mo><mi>lim</mi></mrow></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup></msqrt></math></div>

em que a<sub>x</sub> é a aceleração longitudinal e a<sub>y</sub> a lateral. Quando k > 1, o ponto situa-se fora da elipse do diagrama G-G e é registado um **incidente**.

**3. Incidentes.** São considerados sete tipos: travagem, aceleração, curva, travagem em curva, aceleração em curva, lomba e derrapagem. Cada incidente implica uma penalização de 2 a 7 pontos, consoante a gravidade.

**4. Pontuação.** As penalizações são distribuídas por cinco áreas (curva, travagem, tração, suspensão e motor), com valor inicial de 100, e ajustadas à distância percorrida. A pontuação final é a média das cinco áreas.

!!! example "Exemplo: viagem de ida de 28 de dezembro"
    Foi registado um incidente em curva, com 0,48 g para um limite de 0,47 g, a que corresponde uma penalização de 2 pontos.

    - Distância equivalente: 0,7 × 36,1 km + 0,3 × (31,7 min em andamento / 2,5) = 29,1 km
    - Fator de distância: (10 / 29,1)<sup>0,42</sup> = 0,64
    - Desconto na área "curva": 2 × 2,5 × 0,64 = 3,2, logo 97 pontos
    - Pontuação: (97 + 100 + 100 + 100 + 100) / 5 = 99,4, ou seja, **99**

**5. Margem de erro.** O cálculo é repetido 400 vezes com erros de medição simulados, do que resulta um intervalo de confiança (por exemplo, 99 pontos, entre 95 e 100).

### 4.5 Código fonte

O código encontra-se acessível a partir desta página. As credenciais e os contactos foram substituídos por marcadores.

| Parte | Ficheiros |
| :--- | :--- |
| ATmega328P | [main.c](codigo/atmega328p/src/main.c), [telemetry_logic.h](codigo/atmega328p/include/telemetry_logic.h) e [testes](codigo/atmega328p/test/test_logic/test_logic.c) |
| ESP8266 | [main.cpp](codigo/esp8266/src/main.cpp) |
| Node-RED | [Funções JavaScript](codigo/node-red/funcoes.js), [fluxo completo](codigo/node-red/flows.json) e [repositório no GitHub](https://github.com/daniel-af25/LABSIS-node-red-JSON) (privado, acesso a pedido) |
| Relatório de viagem | [generate_trip_debrief.js](codigo/node-red/telemetry/generate_trip_debrief.js) e [telemetry-core.cjs](codigo/node-red/telemetry/telemetry-core.cjs) |
| Simulador (extra) | [Repositório telemetry-sim no GitHub](https://github.com/daniel-af25/telemetry-sim) e [página do simulador](https://daniel-af25.github.io/telemetry-sim/) |

*Tabela 10 – Ficheiros do projeto.*
{: .legenda }

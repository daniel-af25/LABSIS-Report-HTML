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

As interrupções executam as operações breves e prioritárias, e o ciclo principal (Figura 17) repete três tarefas, sem atrasos fixos. As esperas pelo hardware são curtas: cerca de 0,4 ms por leitura do MPU6050 (17 bytes a 400 kHz) e 0,1 ms por conversão do ADC, em cada período de 5 ms.

```mermaid
flowchart TB
    I(["main()"]):::ini --> S[["setup_inits()"]]:::sub
    S --> W["Ativar o watchdog de 2 s"]:::proc
    W --> B[["button_init()"]]:::sub
    B --> K["Reiniciar o watchdog"]:::proc
    K --> G[["gps_service()"]]:::sub
    G --> F{"Passaram<br/>5 ms?"}:::dec
    F -->|Sim| N[["button_service()<br/>MPU6050_Accumulate()<br/>BH1750_Service()<br/>adc_service()"]]:::sub
    N --> R[["report_service()"]]:::sub
    F -->|Não| R
    R --> K
```

*Figura 17 – Ciclo principal do ATmega328P.*
{: .legenda }

O ciclo é infinito, pelo que o fluxograma não inclui o símbolo de fim. Caso o programa bloqueie durante 2 s, o *watchdog* reinicia a placa.

#### 4.1.2 Configuração dos periféricos

A Tabela 7 reúne as configurações do microcontrolador e a Tabela 8 as dos sensores.

| Periférico | Registos | Valor | Resultado |
| :--- | :--- | :--- | :--- |
| **Timer0** | `TCCR0A` | `WGM01` | Modo CTC |
| | `TCCR0B` | `CS01`, `CS00` | Divisor de 64: 16 MHz / 64 = 250 kHz (4 µs) |
| | `OCR0A`, `TIMSK0` | 249, `OCIE0A` | 250 × 4 µs = interrupção a cada **1 ms** |
| **Timer1** | `TCCR1A` | `COM1B1`, `WGM11`, `WGM10` | *Fast PWM* de 10 bits, saída não invertida em OC1B |
| | `TCCR1B` | `WGM12`, `CS12` | Divisor de 256: 16 MHz / (256 × 1024) = **61 Hz** |
| | `OCR1B` | 0 a 1023 | Fator de ciclo da ventoinha |
| **USART0** | `UBRR0` | 16 (ou 103) | 16 MHz / (8 × 17) = 117 647 bps, ou 16 MHz / (16 × 104) = 9615 bps |
| | `UCSR0A` | `U2X0` | Velocidade dupla a 115 200 bps. É consultado `UDRE0` (registo livre no envio direto) e limpo `TXC0` na interrupção de emissão |
| | `UCSR0B` | `RXEN0`, `TXEN0`, `RXCIE0` | Recetor, emissor e interrupção de receção. `UDRIE0` só é ligado durante um envio |
| | `UCSR0C` | `UCSZ01`, `UCSZ00` | 8 bits de dados, sem paridade, 1 *stop bit* |
| **ADC** | `ADMUX` | `REFS1`, `REFS0` | Canal ADC0 (LM35) com referência de 1,1 V |
| | `ADMUX` | `REFS0`, `MUX0` | Canal ADC1 (bateria) com referência de 5 V |
| | `ADCSRA` | `ADEN`, `ADPS2:0` = 111 | Divisor de 128: 125 kHz, 104 µs por conversão |
| **TWI (I²C)** | `TWBR`, `TWSR` | 12, divisor 1 | 16 MHz / (16 + 2 × 12) = **400 kHz** |
| | `TWCR` | `TWINT`, `TWEN`, `TWSTA`, `TWSTO`, `TWEA` | START, STOP e ACK. O estado é verificado em `TWSR` após cada passo |
| **Watchdog** | `wdt_enable()` | `WDTO_2S` | Reinício ao fim de 2 s. É desativado no arranque (`.init3`) |
| **GPIO** | `DDRB`, `PORTB`, `PINB` | PB0 entrada; PB1 e PB2 saídas | Botão, LED e ventoinha |

*Tabela 7 – Configuração dos registos do ATmega328P [[6]](#ref-6).*
{: .legenda }

**Erro da UART a 115 200 bps.** Com um cristal de 16 MHz, o valor mais próximo de 115 200 bps é 117 647 bps (+2,1 %). Na receção do GPS, este desvio está dentro do limite do recetor do ATmega328P (4,0 %), embora acima do valor recomendado (1,5 %) [[6]](#ref-6), e o envio para o ESP8266 funcionou em todos os ensaios em estrada. No arranque, o GPS é configurado a 9600 bps pela USART (+0,2 % de erro) e apenas no final é comutado para 115 200 bps.

**Configuração dos sensores**

| Dispositivo | Configuração | Efeito |
| :--- | :--- | :--- |
| MPU6050 | `PWR_MGMT_1` = 0x00 | Retira o sensor do modo de repouso |
| | `CONFIG` = 0x04 | Filtro passa-baixo de cerca de 20 Hz |
| | `ACCEL_CONFIG` = 0x10 | ±8 g |
| | `GYRO_CONFIG` = 0x10 | ±1000 °/s |
| BH1750 | Comando 0x10 | Medição contínua, resolução de 1 lux |
| NEO-6M [[17]](#ref-17) | `CFG-RATE` | Uma posição a cada 200 ms (5 Hz) |
| | `CFG-NAV5` | Modelo dinâmico "automóvel" |
| | `CFG-MSG` | Apenas a trama RMC; as restantes são desativadas |
| | `CFG-SBAS`, `CFG-RXM` | SBAS desativado e modo de desempenho máximo |
| | `CFG-PRT` | Altera a UART do GPS para 115 200 bps |

*Tabela 8 – Configuração dos sensores [[10]](#ref-10), [[12]](#ref-12), [[17]](#ref-17).*
{: .legenda }

#### 4.1.3 Interrupções

<div class="tres" markdown="1">

```mermaid
flowchart TB
    A1(["Timer0<br/>a cada 1 ms"]):::ini --> A2["Incrementar sys_ms"]:::proc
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

*Figura 18 – As três rotinas de interrupção.*
{: .legenda }

A Figura 18 apresenta as três rotinas. A comutação do LED a cada 500 ms, realizada na interrupção, assegura uma frequência de **1 Hz**, independentemente da carga do ciclo principal.

#### 4.1.4 Configuração do GPS no arranque

No arranque, o GPS inicia a 9600 bps. Após aguardar 1,5 s pela estabilização do módulo, o programa envia os comandos UBX de configuração e, no final, comuta o GPS e a USART para 115 200 bps (Figura 19).

```mermaid
flowchart TB
    I(["gps_setup()"]):::ini --> A["setup_inits() aguarda 1,5 s;<br/>gps_setup() põe UART a 9600 bps"]:::proc
    A --> B["Enviar comandos UBX:<br/>SBAS off, modo contínuo, 5 Hz,<br/>automóvel e só RMC"]:::proc
    B --> C["Enviar comando UBX para<br/>passar a 115 200 bps"]:::proc
    C --> D["Mudar USART do ATmega328P<br/>para 115 200 bps"]:::proc
    D --> K(["Fim"]):::fim
```

*Figura 19 – Configuração do GPS no arranque.*
{: .legenda }

Em funcionamento, a função `gps_service()` reúne os bytes recebidos em tramas, valida a soma de controlo e extrai da trama RMC a posição, a velocidade, o rumo e a hora; as tramas com erro são rejeitadas.

#### 4.1.5 Leitura do MPU6050

```mermaid
flowchart TB
    I(["MPU6050_Accumulate()<br/>a cada 5 ms"]):::ini --> R["Ler 14 bytes por I²C<br/>(MPU6050_Read_Raw)"]:::proc
    R --> V{"Leitura válida e<br/>n &lt; 255?"}:::dec
    V -->|Não| Z(["Fim"]):::fim
    V -->|Sim| A["Remapear eixos e somar nos<br/>acumuladores de 32 bits"]:::proc
    A --> Z
```

*Figura 20 – Leitura e acumulação periódica do MPU6050.*
{: .legenda }

A cada 5 ms são lidos os 14 bytes de aceleração, temperatura interna e giroscópio (Figura 20). As leituras válidas são acumuladas em inteiros de 32 bits e, no momento do envio, `report_service()` (Figura 23) invoca `MPU6050_Average_SI()` para calcular a média (cerca de 40 leituras), o que reduz o ruído, mas também atenua os impactos mais curtos. São rejeitadas as amostras fisicamente impossíveis, indicativas de um sensor reiniciado ou de uma ligação interrompida.

#### 4.1.6 ADC: temperatura e bateria

O LM35 e a bateria requerem tensões de referência distintas. Uma vez que o condensador do pino AREF retarda a transição de 5 V para 1,1 V, a leitura foi organizada em três estados (Figura 21):

```mermaid
flowchart LR
    T["TEMP<br/>lê o LM35 a cada 25 ms"]:::proc -->|a cada 25 envios, cerca de 5 s| B["BAT<br/>8 leituras da bateria, 40 ms"]:::proc
    B -->|muda para 1,1 V| S["SETTLE<br/>descarta leituras, 160 ms"]:::proc
    S -->|referência estável| T
```

*Figura 21 – Estados do ADC na alternância entre o LM35 e a bateria.*
{: .legenda }

A temperatura final corresponde à média entre o LM35 e o sensor interno do MPU6050, suavizada por um filtro exponencial com fator 1/16.

#### 4.1.7 Botão e ventoinha

As duas funções são apresentadas na Figura 22.

<div class="lado-a-lado" markdown="1">

```mermaid
flowchart TB
    A(["button_service()<br/>a cada 5 ms"]):::ini --> B{"Mudança estável<br/>há 30 ms?"}:::dec
    B -->|Sim| H{"Está<br/>premido?"}:::dec
    B -->|Não| E{"Premido há 2 s e<br/>fim por pedir?"}:::dec
    H -->|Sim| C["Começar<br/>a contar"]:::proc --> E
    H -->|Não| I{"Fim já<br/>pedido?"}:::dec
    I -->|Não| D["trip = 1<br/>(iniciar viagem)"]:::proc --> E
    I -->|Sim| E
    E -->|Sim| F["trip = 0<br/>(terminar viagem)"]:::proc --> G(["Fim"]):::fim
    E -->|Não| G
```

```mermaid
flowchart TB
    J(["adjust_pwm_fan()<br/>em cada envio"]):::ini --> K{"T < 19 °C, ou<br/>parada e T < 20 °C?"}:::dec
    K -->|Sim| L["PWM = 0<br/>fan_running = 0"]:::proc --> R(["Fim"]):::fim
    K -->|Não| M{"Parada, ou<br/>T ≥ 40 °C?"}:::dec
    M -->|Sim| N["PWM = 100 %<br/>fan_running = 1"]:::proc --> R
    M -->|Não| P["PWM = 20 % + 8 %<br/>por cada 2 °C<br/>acima de 20 °C"]:::proc --> R
```

</div>

*Figura 22 – Leitura do botão e controlo da ventoinha.*
{: .legenda }

#### 4.1.8 Envio da mensagem JSON

```mermaid
flowchart TB
    I(["report_service()"]):::ini --> A{"GPS em silêncio<br/>há mais de 1 s?"}:::dec
    A -->|Sim| B[["gps_clear_fix()"]]:::sub --> D
    A -->|Não| D{"Linha livre e<br/>hora de enviar?"}:::dec
    D -->|Não| Z(["Fim"]):::fim
    D -->|Sim| E["Calcular as médias<br/>do MPU6050"]:::proc
    E --> F["Atualizar a temperatura<br/>e a ventoinha"]:::proc
    F --> G{"Passaram<br/>25 envios?"}:::dec
    G -->|Sim| Q[["battery_start()"]]:::sub --> H[["send_report()"]]:::sub --> Z
    G -->|Não| H
```

*Figura 23 – Preparação e envio de cada linha.*
{: .legenda }

A mensagem (Figura 23) é enviada à chegada de uma nova posição do GPS, com um intervalo mínimo de 100 ms, aos 250 ms se a posição se atrasar, ou a cada 200 ms na ausência de GPS. O formato é o seguinte (valores de exemplo):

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

As funções estão agrupadas por módulo. Cada grupo deve ser selecionado para consultar a descrição.

<details markdown="1">
<summary>Arranque, tempo, portos e PWM</summary>

| Função | Descrição |
| :--- | :--- |
| `main` | Inicializa o sistema e repete o ciclo principal |
| `setup_inits` | Chama todas as inicializações pela ordem correta |
| `wdt_off_at_boot` | Desliga o *watchdog* antes do `main`, para evitar reinícios sucessivos |
| `ISR(TIMER0_COMPA_vect)` | Relógio de 1 ms, LED de 1 Hz e sinal de 5 ms |
| `ISR(USART_RX_vect)` | Guarda cada byte do GPS num *buffer* circular de 256 posições |
| `ISR(USART_UDRE_vect)` | Envia a mensagem JSON byte a byte, em segundo plano |
| `gpio_init` | Configura o LED como saída e o botão como entrada |
| `timer0_init_1ms` | Configura o Timer0 para 1 ms |
| `pwm_init` | Configura o Timer1 para o PWM da ventoinha |
| `now_ms` | Devolve o tempo desde o arranque, lido sem interrupções a meio |

</details>

<details markdown="1">
<summary>UART</summary>

| Função | Descrição |
| :--- | :--- |
| `uart_config` | Escreve a velocidade e o formato nos registos da USART |
| `uart_init_9600`, `uart_init_115200` | Escolhem uma das duas velocidades usadas |
| `uart_tx_busy` | Indica se ainda há uma linha a ser enviada |
| `uart_tx_start` | Começa o envio do *buffer* por interrupção |
| `uart_transmit` | Envio direto de um byte pela USART |
| `uart_rx_flush`, `uart_available`, `uart_receive` | Limpam, consultam e leem o *buffer* de receção |
| `send_ubx_packet` | Envia um comando UBX guardado em Flash pela USART |

</details>

<details markdown="1">
<summary>I²C, MPU6050 e BH1750</summary>

| Função | Descrição |
| :--- | :--- |
| `TWI_Init` | Configura o I²C a 400 kHz |
| `TWI_Wait` | Executa um passo do I²C, com tempo limite |
| `TWI_Start`, `TWI_Stop`, `TWI_Write` | Condições de início e fim, e envio de um byte com verificação do ACK |
| `TWI_Read_ACK`, `TWI_Read_NACK` | Leem um byte e pedem, ou não, o seguinte |
| `TWI_Read_Bytes` | Lê vários bytes seguidos de um dispositivo |
| `MPU6050_Write_Reg` | Escreve um registo de configuração do sensor |
| `MPU6050_Init` | Configuração inicial do sensor, no arranque |
| `MPU6050_Read_Raw` | Lê os 14 bytes, rejeita leituras impossíveis e converte os eixos |
| `MPU6050_Accumulate` | Soma uma leitura de 5 ms nos acumuladores de 32 bits |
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
<summary>GPS: configuração e leitura</summary>

| Função | Descrição |
| :--- | :--- |
| `gps_setup` | Envia os comandos UBX a 9600 bps e comuta para 115 200 bps |
| `nmea_add_char` | Reúne os caracteres até formar uma trama |
| `gps_service` | Processa os bytes recebidos |
| `gps_handle_sentence` | Valida a soma de controlo e seleciona as tramas RMC |
| `parse_rmc`, `split_fields` | Separam os campos da trama RMC |
| `copy_field`, `copy_if_present` | Copiam um campo sem ultrapassar o tamanho |
| `gps_clear_fix` | Apaga a posição e a velocidade quando não há sinal |
| `format_nmea_timestamp` | Formata a data e a hora NMEA em formato ISO (`AAAA-MM-DD HH:MM:SS.mmm`) |

</details>

<details markdown="1">
<summary>Envio e lógica testável (telemetry_logic.h)</summary>

| Função | Descrição |
| :--- | :--- |
| `report_service` | Decide quando enviar e prepara os valores |
| `send_report` | Constrói a mensagem JSON e inicia o envio |
| `report_due` | Regra do momento de envio (100 a 250 ms) |
| `hex_val`, `nmea_checksum_ok` | Verificam a soma de controlo das tramas do GPS |
| `format_speed_kmh` | Converte nós em km/h com três casas decimais; abaixo de 1,2 km/h devolve zero |
| `format_lux` | Converte a leitura do BH1750 em lux |

</details>

### 4.2 Programa do ESP8266

O ESP8266 estabelece a ligação entre a UART e o MQTT. Recorre às bibliotecas PubSubClient [[18]](#ref-18), para o protocolo MQTT, e WiFiManager [[19]](#ref-19), para a seleção da rede a partir de um telemóvel.

```mermaid
flowchart TB
    I(["Início"]):::ini --> A["setup(): UART em GPIO13,<br/>I²C, ecrã e EEPROM"]:::proc
    A --> B[["startWiFiManagerPortal()"]]:::sub
    B --> C[["startOtaServices()"]]:::sub
    C --> H_OTA["ArduinoOTA.handle()"]:::proc --> O{"Atualização de<br/>firmware a decorrer?"}:::dec
    O -->|Sim| H_OTA
    O -->|Não| D[["handleMqttConnection()"]]:::sub
    D --> E{"Chegou uma linha<br/>completa entre chaves?"}:::dec
    E -->|Sim| F["Se houver MQTT,<br/>publicar em telemetry_01"]:::proc
    F --> G[["parseFieldsForOLED()<br/>updateTelemetryOLED()"]]:::sub
    G --> H{"3 s sem linhas?"}:::dec
    E -->|Não| H
    H -->|Sim| J["Mostrar NO DATA"]:::proc --> K
    H -->|Não| K["A cada 10 s,<br/>publicar o diagnóstico"]:::proc
    K --> H_OTA
```

*Figura 24 – Ciclo principal do ESP8266: ligação, publicação e ecrã.*
{: .legenda }

O funcionamento é apresentado na Figura 24. Na função `handleMqttConnection`, é efetuada uma tentativa de ligação ao *broker* a cada 2 s e, após 30 falhas consecutivas, é aberto o portal de configuração. Cada tentativa pode bloquear o ciclo durante alguns segundos, e o portal até 3 minutos. As mensagens são publicadas com QoS 0 e sem armazenamento local, pelo que as amostras desse período se perdem.

<div class="tres" markdown="1">

![Ecrã de arranque](assets/imagens/oled_ligar.jpg)

![Ecrã do portal de configuração](assets/imagens/oled_portal.jpg)

![Ecrã em funcionamento](assets/imagens/oled_viagem.jpg)

</div>

*Figura 25 – Ecrãs do OLED: arranque, portal Wi-Fi e operação normal (rede, MQTT, bateria, GPS, temperatura e velocidade).*
{: .legenda }

Se a rede configurada não for encontrada em 20 s, o ESP8266 cria uma rede própria (Figura 25), através da qual é possível selecionar outra rede e indicar o endereço do servidor.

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

O fluxo do Node-RED está organizado em oito grupos funcionais: base de dados, tema do painel, telemetria em tempo real, segurança, mapa, perfis de condutor e veículo, gravação e relatório. Os fluxos e funções completos encontram-se atualizados no repositório [LABSIS-node-red-JSON](https://github.com/daniel-af25/LABSIS-node-red-JSON). A Figura 26 resume o tratamento de cada mensagem.

```mermaid
flowchart TB
    I(["Mensagem MQTT"]):::ini --> A[["Parse & Transform Ingress"]]:::sub
    A --> B{"JSON<br/>válido?"}:::dec
    B -->|Não| X(["Fim"]):::fim
    B -->|Sim| C[["Telemetry Filter Gateway"]]:::sub
    C --> D["Atualizar o painel e o mapa"]:::proc
    D --> E{"Impacto ≥ 3,5 g<br/>ou capotamento?"}:::dec
    E -->|Sim| F["Enviar email e Telegram<br/>(no máximo 1 por minuto)"]:::proc --> G
    E -->|Não| G{"Pedido<br/>de início?"}:::dec
    G -->|Sim| H["Criar a viagem<br/>na base de dados"]:::proc --> L
    G -->|Não| N{"Pedido<br/>de fim?"}:::dec
    N -->|Sim| J["Fechar a viagem"]:::proc --> K[["Gerar o relatório"]]:::sub --> X
    N -->|Não| L{"A gravar?"}:::dec
    L -->|Sim| M["Guardar a amostra<br/>em SQLite"]:::proc --> X
    L -->|Não| X
```

*Figura 26 – Tratamento de cada mensagem no Node-RED (o painel, a segurança e a gravação são executados em paralelo).*
{: .legenda }

<details markdown="1">
<summary>Funções desenvolvidas no Node-RED</summary>

| Função | Descrição |
| :--- | :--- |
| Parse & Transform Ingress | Lê o JSON, converte mg em g e as coordenadas NMEA em graus decimais |
| Telemetry Filter Gateway | Rejeita, até quatro amostras seguidas, subidas de velocidade superiores a 15 km/h entre leituras |
| Calculate Vehicle Dynamics | Calcula o raio da curva, R = v / ω, e classifica a manobra |
| Smooth Slide | Estima a posição entre leituras, para um movimento contínuo no mapa |
| Accident Detection | Deteta impactos (`|Δaz| ≥ 3,5 g` ou `az ≥ 3,5 g` na média de 200 ms, ou seja, 2,5 g acima da gravidade em pico positivo) e capotamentos (`|ωx|` ou `|ωy| ≥ 120 °/s`, excluindo guinada `ωz`, ou veículo invertido com `az < −0,2 g` acima de 5 km/h) |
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

O limiar de impacto é aplicado à média de 200 ms, o que corresponde a uma variação de velocidade de cerca de 25 km/h nesse intervalo. Choques mais curtos podem não originar alerta, pelo que se propõe o envio dos valores de pico (secção 6.3).

**Base de dados.** A informação é armazenada em cinco tabelas (Figura 27):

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

*Figura 27 – Base de dados: principais colunas e relações lógicas entre tabelas.*
{: .legenda }

**Separação entre catálogo completo e frota ativa.** A tabela `car_catalog` armazena **25 374 automóveis** com as respetivas especificações técnicas completas (marca, série, segmento, carroçaria, potência, binário, tração, aceleração 0–100 km/h, massa em vazio e medida dos pneus), suportada pelo índice `idx_catalog_lookup (make, serie, year_start)` no SQLite. Durante a operação normal a 5 Hz, nem o Node-RED nem o navegador carregam essa tabela: a lista do painel (`Format Vehicles Dropdown`) e a sincronização de parâmetros (`Sync Vehicle Specs & Mass`) consultam exclusivamente a tabela leve `vehicles`, que contém apenas os automóveis efetivamente adicionados à frota local.

A tabela `car_catalog` só é consultada sob pedido quando o utilizador abre o assistente de adição de veículo (*New Car*): o nó `Catalog Dispatcher` executa pesquisas filtradas em cascata diretamente no SQLite (primeiro `SELECT DISTINCT serie` para a marca escolhida e depois apenas as versões dessa série), evitando transferir dezenas de milhares de registos para a memória do Node-RED ou para a interface web. Ao confirmar a escolha, apenas esse automóvel é inserido na tabela `vehicles` (preservando a referência `catalog_id`). A partir desse momento, todas as viagens utilizam apenas `vehicles`, e o recálculo dos limites (`Request Car Limits`, com *debounce* de 0,8 s) decorre em segundo plano sem interferir com o fluxo MQTT a 5 Hz.

### 4.4 Relatório de viagem e pontuação

No final de cada viagem, o programa `generate_trip_debrief.js` gera os ficheiros PDF e CSV, segundo a Figura 28.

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

*Figura 28 – Geração do relatório de viagem.*
{: .legenda }

**1. Limites dinâmicos do automóvel (aceleração, travagem, lateral e giroscópio).** A lógica de filtragem e pontuação reside em `telemetry-core.cjs` (partilhada com o simulador; `generate_trip_debrief.js` mantém ainda uma cópia local equivalente de `computeDynamicKammLimits`). A função calcula limites empíricos para condução em estrada (inferiores ao limite físico de aderência dos pneus) a partir da massa em vazio (m<sub>vazio</sub>), da massa dos ocupantes (m<sub>ocup</sub>, definindo m<sub>bruta</sub> = m<sub>vazio</sub> + m<sub>ocup</sub> e ρ = m<sub>vazio</sub> / m<sub>bruta</sub>), da potência (P<sub>HP</sub>), do tempo 0–100 km/h (t<sub>0–100</sub>), do binário (τ), da tração, do segmento, da carroçaria e da medida dos pneus. Quando a medida dos pneus não está preenchida no catálogo (como nos registos do Audi A3 utilizados), assume-se o fator por omissão k<sub>pneu</sub> = 1,0.

*Aceleração longitudinal:* combina a aceleração específica estimada pela potência à velocidade de referência de 15 m/s, a<sub>P</sub> = (P<sub>HP</sub> · 745,7) / (m<sub>bruta</sub> · 15 · g), com a aceleração média 0–100 km/h corrigida pela carga, a<sub>0–100</sub> = (27,78 / (t<sub>0–100</sub> · g)) · ρ (ou 0,85 · a<sub>P</sub> se t<sub>0–100</sub> faltar), um bónus de binário b<sub>τ</sub> = clamp((τ / (m<sub>bruta</sub> / 1000) − 120) / 2500, 0, 0,06) e o fator de tração k<sub>tração</sub> (1,08 AWD/4WD, 1,02 RWD, 0,92 FWD):

<div class="formula"><math display="block"><msub><mi>a</mi><mtext>acel,lim</mtext></msub><mo>=</mo><mtext>clamp</mtext><mo>(</mo><mo>(</mo><mn>0,18</mn><mo>+</mo><mn>0,34</mn><mo>⋅</mo><msub><mi>a</mi><mi>P</mi></msub><mo>+</mo><mn>0,32</mn><mo>⋅</mo><msub><mi>a</mi><mtext>0–100</mtext></msub><mo>+</mo><msub><mi>b</mi><mi>τ</mi></msub><mo>)</mo><mo>⋅</mo><msub><mi>k</mi><mtext>tração</mtext></msub><mo>,</mo><mspace width="0.4em"/><mn>0,30</mn><mo>,</mo><mspace width="0.4em"/><mn>0,85</mn><mo>)</mo><mspace width="0.5em"/><mo>(</mo><mi>g</mi><mo>)</mo></math></div>

*Aceleração lateral e travagem:* partem dos referenciais de estrada (0,47 g lateral e 0,52 g em travagem) ajustados pelo fator de pneu k<sub>pneu</sub> = clamp((L<sub>pneu</sub> / 205)<sup>0,32</sup> · (R<sub>pneu</sub> / 0,316)<sup>0,15</sup>, 0,90, 1,18), pelo fator de segmento/chassis k<sub>chassis</sub> (0,94 utilitário a 1,32 superdesportivo), pelo fator de carroçaria k<sub>carroçaria</sub> (0,91 SUV/pickup a 1,04 coupé/roadster) e pela penalização de carga Δ<sub>carga</sub> = 0,12 · min(0,35, m<sub>ocup</sub> / m<sub>vazio</sub>):

<div class="formula"><math display="block"><msub><mi>a</mi><mtext>lat,lim</mtext></msub><mo>=</mo><mtext>clamp</mtext><mo>(</mo><mn>0,47</mn><mo>⋅</mo><msub><mi>k</mi><mtext>pneu</mtext></msub><mo>⋅</mo><msub><mi>k</mi><mtext>chassis</mtext></msub><mo>⋅</mo><msub><mi>k</mi><mtext>carroçaria</mtext></msub><mo>−</mo><msub><mi>Δ</mi><mtext>carga</mtext></msub><mo>,</mo><mspace width="0.4em"/><mn>0,38</mn><mo>,</mo><mspace width="0.4em"/><mn>0,82</mn><mo>)</mo><mspace width="0.5em"/><mo>(</mo><mi>g</mi><mo>)</mo></math></div>

<div class="formula"><math display="block"><msub><mi>a</mi><mtext>trav,lim</mtext></msub><mo>=</mo><mtext>clamp</mtext><mo>(</mo><mn>0,52</mn><mo>⋅</mo><msub><mi>k</mi><mtext>pneu</mtext></msub><mo>⋅</mo><msub><mi>k</mi><mtext>chassis</mtext></msub><mo>−</mo><mn>0,5</mn><mo>⋅</mo><msub><mi>Δ</mi><mtext>carga</mtext></msub><mo>,</mo><mspace width="0.4em"/><mtext>max</mtext><mo>(</mo><mn>0,42</mn><mo>,</mo><mspace width="0.2em"/><msub><mi>a</mi><mtext>acel,lim</mtext></msub><mo>,</mo><mspace width="0.2em"/><msub><mi>a</mi><mtext>lat,lim</mtext></msub><mo>)</mo><mo>,</mo><mspace width="0.4em"/><mn>0,85</mn><mo>)</mo><mspace width="0.5em"/><mo>(</mo><mi>g</mi><mo>)</mo></math></div>

Em pisos com aderência reduzida (μ < 0,95), todos os limites são multiplicados por μ / 0,95 e nunca excedem μ; no modo competição do simulador aplica-se um fator de 1,25×, também limitado por μ. Para o Audi A3 utilizado, com 150 kg de ocupantes, obtêm-se **0,47 g** em curva, **0,48 g** em aceleração e **0,52 g** em travagem.

*Critérios do giroscópio (ω):* não é fixado um limite estático de taxa de guinada por modelo, uma vez que ω<sub>z</sub> = v / R depende da velocidade e do raio da curva. Em vez disso, o giroscópio é avaliado através de dois limites: na deteção de **derrapagem cinemática** (acima de 25 km/h), verifica-se a coerência entre a aceleração lateral medida a<sub>lat</sub> (em múltiplos de g) e a aceleração centrípeta esperada (v · ω<sub>z</sub>) / g, com v em m/s e ω<sub>z</sub> em rad/s; na deteção de **capotamento em tempo real** (`Accident Detection`), verifica-se |ω<sub>x</sub>| ou |ω<sub>y</sub>| ≥ 120 °/s (excluindo guinada ω<sub>z</sub>) ou veículo invertido (a<sub>z</sub> < −0,2 g acima de 5 km/h), em paralelo com o limiar de impacto vertical (|Δa<sub>z</sub>| ≥ 3,5 g ou a<sub>z</sub> ≥ 3,5 g).

<div class="formula"><math display="block"><mo>|</mo><msub><mi>a</mi><mtext>lat</mtext></msub><mo>−</mo><mfrac><mrow><mi>v</mi><mo>⋅</mo><msub><mi>ω</mi><mi>z</mi></msub></mrow><mi>g</mi></mfrac><mo>|</mo><mo>&gt;</mo><mn>0,35</mn><mspace width="0.3em"/><mi>g</mi></math></div>

**2. Índice de utilização.** Em cada amostra é calculado o índice

<div class="formula"><math display="block"><mi>k</mi><mo>=</mo><msqrt><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mtext>long</mtext></msub><msub><mi>a</mi><mtext>long,lim</mtext></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>+</mo><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mtext>lat</mtext></msub><msub><mi>a</mi><mtext>lat,lim</mtext></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup></msqrt></math></div>

em que a<sub>long</sub> e a<sub>lat</sub> são as acelerações longitudinal e lateral (em g), e a<sub>long,lim</sub> toma o valor a<sub>acel,lim</sub> para a<sub>long</sub> ≥ 0 ou a<sub>trav,lim</sub> para a<sub>long</sub> < 0. Quando k > 1, o ponto situa-se fora da elipse do diagrama G-G e é registado um **incidente**.

**3. Incidentes.** São considerados sete tipos: travagem, aceleração, curva, travagem em curva, aceleração em curva, lomba e derrapagem. Todos exigem velocidade superior a 5 km/h e são agrupados em janelas de 1,0 s. A lomba exige |Δa<sub>z</sub>| > 0,8 g, |ω<sub>y</sub>| > 18 °/s e velocidade superior a 35 km/h; a derrapagem exige uma diferença superior a 0,35 g entre a<sub>lat</sub> e (v · ω<sub>z</sub>) / g acima de 25 km/h. Cada incidente implica uma penalização de 2 a 7 pontos, consoante a gravidade.

**4. Pontuação.** As penalizações são distribuídas por cinco áreas (curva, travagem, tração, suspensão e motor), com valor inicial de 100. O desconto é o produto dos pontos pelo peso da área (2,5 em curva, travagem e motor; 2,2 em tração; 3,5 em suspensão) e por um fator que diminui com a distância; a área *motor* penaliza adicionalmente solavancos longitudinais (*jerk* > 1,75 g/s acima de 12 km/h). Cada área possui um piso mínimo de 20 pontos (25 no motor) — razão pela qual uma falha severa numa única área permite ainda obter 84 pontos ((20 + 400) / 5). A pontuação final é a média das cinco áreas.

!!! example "Exemplo: viagem de ida de 28 de dezembro"
    Foi registado um incidente em curva, com 0,48 g laterais e 0,21 g longitudinais (k = 1,11), a que corresponde uma penalização de 2 pontos.

    - Distância equivalente: 0,7 × 36,1 km + 0,3 × (31,7 min em andamento / 2,5) = 29,1 km
    - Fator de distância: (10 / 29,1)<sup>0,42</sup> = 0,64
    - Desconto na área "curva": 2 pontos × peso 2,5 × 0,64 = 3,2, logo 97 pontos
    - Pontuação: (97 + 100 + 100 + 100 + 100) / 5 = 99,4, ou seja, **99**

**5. Margem de erro.** O cálculo é repetido 400 vezes com erros de medição simulados, do que resulta um intervalo de 90 %, relativo apenas a esses erros (por exemplo, 99 pontos, entre 95 e 100).

<details markdown="1">
<summary>Funções principais do gerador do relatório</summary>

| Função | Descrição |
| :--- | :--- |
| `generateDebriefReport` | Coordena a geração do relatório |
| `resolveVehicleSpecs`, `computeDynamicKammLimits` | Reúnem os dados do veículo e calculam os limites |
| `processSignals` | Remove o desvio dos sensores e a inclinação da estrada |
| `scoreTrip`, `detectIncidents`, `computeDrivingSkillPillars` | Detetam os incidentes e calculam a pontuação |
| `buildTripCsvContent` | Constrói o ficheiro CSV |
| `generateReal2DStreetMapSvg`, `generateGGDiagramSvg` | Desenham o mapa e o diagrama G-G |
| `renderPdfWithEdge` | Produz o PDF |

</details>

### 4.5 Código fonte

O código encontra-se acessível a partir desta página (Tabela 9). As credenciais e palavras-passe nos ficheiros de código foram substituídas por marcadores (nas capturas de email da secção 5.6 os endereços são mantidos visíveis para legibilidade).

*Nota de compilação (PlatformIO):* o ficheiro `codigo/atmega328p/platformio.ini` mantém `framework = arduino` apenas como ambiente de compilação e envio da ferramenta, uma vez que `src/main.c` define diretamente `int main(void)` sobre os registos AVR sem invocar bibliotecas Arduino; em `codigo/esp8266/platformio.ini` utiliza-se o perfil `nodemcuv2`, compatível a nível de pinos e memória com o Wemos D1 mini (e um comentário interno remanescente no cabeçalho alude à versão 13 / 466 B, embora o limite efetivo da versão 15 seja 368 caracteres).

| Parte | Ficheiros |
| :--- | :--- |
| ATmega328P | [main.c](codigo/atmega328p/src/main.c), [telemetry_logic.h](codigo/atmega328p/include/telemetry_logic.h) e [testes](codigo/atmega328p/test/test_logic/test_logic.c) |
| ESP8266 | [main.cpp](codigo/esp8266/src/main.cpp) |
| Node-RED | [Funções JavaScript](codigo/node-red/funcoes.js), [fluxo completo](codigo/node-red/flows.json) e [repositório LABSIS-node-red-JSON no GitHub](https://github.com/daniel-af25/LABSIS-node-red-JSON) |
| Relatório de viagem | [generate_trip_debrief.js](codigo/node-red/telemetry/generate_trip_debrief.js) e [telemetry-core.cjs](codigo/node-red/telemetry/telemetry-core.cjs) |
| Simulador (extra) | [Repositório telemetry-sim no GitHub](https://github.com/daniel-af25/telemetry-sim) e [página do simulador](https://daniel-af25.github.io/telemetry-sim/) |

*Tabela 9 – Ficheiros do projeto.*
{: .legenda }

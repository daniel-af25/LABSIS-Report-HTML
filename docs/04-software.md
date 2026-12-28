O software tem três partes: o programa do ATmega328P (versão 15), o programa do ESP8266 e o servidor. Os fluxogramas usam os símbolos normalizados:

```mermaid
flowchart LR
    A(["Início / fim"]):::ini ~~~ B["Processo"]:::proc ~~~ C{"Decisão"}:::dec ~~~ D[["Subprocesso"]]:::sub
```

### 4.1 Programa do ATmega328P

#### 4.1.1 Organização

O programa está escrito em C, diretamente sobre os registos, e divide-se em dois ficheiros:

- `main.c`: tudo o que mexe no hardware;
- `telemetry_logic.h`: apenas cálculos e decisões, sem registos, para os podermos testar num PC.

A regra principal é **nunca esperar** no ciclo principal. As interrupções fazem o trabalho curto e urgente, e o ciclo principal repete três tarefas.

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

O ciclo não tem fim, por isso o fluxograma não tem o símbolo "Fim". Se o programa bloquear durante 2 s, o *watchdog* reinicia a placa.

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

*Tabela 9 – Configuração dos registos do ATmega328P [[9]](#ref-9).*
{: .legenda }

**Erro da UART a 115 200 bps.** Com um cristal de 16 MHz não é possível obter exatamente 115 200 bps. O valor mais próximo é 117 647 bps, um erro de +2,1 %. Está dentro do erro total que o recetor tolera (3,9 %), mas acima dos 1,5 % recomendados pelo fabricante [[9]](#ref-9). A ligação ao ESP8266 funciona com este erro. Os comandos enviados ao GPS a 115 200 bps são mais sensíveis, por isso são gerados por software, com 139 ciclos por bit: 16 MHz / 139 = 115 108 bps, um erro de apenas −0,08 %.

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

*Tabela 10 – Configuração dos sensores.*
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

O LED muda de estado a cada 500 ms, dentro da interrupção, o que dá **exatamente 1 Hz**, seja qual for a carga do ciclo principal. Escrever 1 em `PINB` inverte o pino numa única instrução.

#### 4.1.4 Configuração do GPS no arranque

O GPS pode estar a 9600 bps (acabou de ser ligado) ou a 115 200 bps (só a placa foi reiniciada). O programa descobre a velocidade antes de o configurar.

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

Se o GPS perder a alimentação durante a viagem, volta à configuração de fábrica. O programa deteta-o (chegam bytes, mas nenhuma frase válida durante 3 s), muda-lhe a velocidade e reconfigura-o, sem reiniciar a placa.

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

Cada leitura válida é somada. No momento do envio, dividimos a soma pelo número real de leituras (cerca de 40). A média reduz o ruído e, por ser feita com inteiros de 32 bits, não perde resolução. São rejeitadas as amostras impossíveis: aceleração exatamente nula nos três eixos ou os últimos bytes todos iguais a 0x00 ou 0xFF, sinais de um sensor reiniciado ou de um fio solto.

#### 4.1.6 ADC: temperatura e bateria

O LM35 e a bateria precisam de referências diferentes. Como o pino AREF tem um condensador, a tensão demora a descer de 5 V para 1,1 V. Resolvemos o problema com três estados:

```mermaid
flowchart LR
    T["TEMP<br/>lê o LM35 a cada 25 ms"]:::proc -->|a cada 25 envios, cerca de 5 s| B["BAT<br/>8 leituras da bateria, 40 ms"]:::proc
    B -->|muda para 1,1 V| S["SETTLE<br/>descarta leituras, 160 ms"]:::proc
    S -->|referência estável| T
```

*Figura 17 – Estados do ADC.*
{: .legenda }

A temperatura final é a média entre o LM35 e o sensor interno do MPU6050, suavizada por um filtro exponencial: em cada envio, o valor aproxima-se 1/16 do novo.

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

A linha sai quando chega uma posição nova do GPS. Sem GPS, sai a cada 200 ms. O aspeto é o seguinte (valores de exemplo):

```json
{"counter":1200, "timestamp":"2026-12-28 14:00:00.200", "status":"A",
 "lat":"4100.00000", "ns":"N", "lon":"00830.00000", "ew":"W",
 "speed":"50.004", "course":"180.00", "gps":57, "temp":28.9,
 "battery_life":100, "trip":1, "trip_seq":1,
 "accelX":12, "accelY":-85, "accelZ":1003,
 "gyroX":0.12, "gyroY":-0.31, "gyroZ":1.45,"lux":1306}
```

As acelerações vão em mg e as rotações em °/s. Sem GPS, `status` é `V` e `speed` fica **vazio**, porque velocidade desconhecida não é o mesmo que velocidade zero. Da mesma forma, `lux` só aparece se o sensor responder.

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

O ESP8266 é uma ponte entre a UART e o MQTT. Usa as bibliotecas PubSubClient [[18]](#ref-18), para o MQTT, e WiFiManager [[19]](#ref-19), para escolher a rede a partir do telemóvel.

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

```mermaid
flowchart TB
    I(["handleMqttConnection()"]):::ini --> A{"Há Wi-Fi?"}:::dec
    A -->|Não| B[["startWiFiManagerPortal()"]]:::sub --> Z(["Fim"]):::fim
    A -->|Sim| C{"MQTT<br/>ligado?"}:::dec
    C -->|Sim| Z
    C -->|Não| D{"Passaram 2 s desde<br/>a última tentativa?"}:::dec
    D -->|Não| Z
    D -->|Sim| E["Tentar ligar"]:::proc
    E --> F{"Ligou?"}:::dec
    F -->|Sim| G["Publicar ONLINE e<br/>subscrever rec_status"]:::proc --> Z
    F -->|Não| H{"30 falhas<br/>seguidas?"}:::dec
    H -->|Não| Z
    H -->|Sim| K[["Abrir o portal de<br/>configuração"]]:::sub --> Z
```

*Figura 21 – Gestão da ligação MQTT.*
{: .legenda }

<div class="tres" markdown="1">

![Ecrã de arranque](assets/imagens/oled_ligar.jpg)

![Ecrã do portal de configuração](assets/imagens/oled_portal.jpg)

![Ecrã em funcionamento](assets/imagens/oled_viagem.jpg)

</div>

*Figura 22 – Ecrãs do OLED: a ligar à rede, portal de configuração e funcionamento normal (Wi-Fi, estado do MQTT, bateria, GPS, temperatura e velocidade).*
{: .legenda }

Se não encontrar a rede em 20 s, o ESP8266 cria a sua própria rede Wi-Fi. Basta ligar um telemóvel a essa rede para escolher outra e indicar o endereço do servidor.

Configurações principais:

- **UART:** 115 200 bps, com `Serial.swap()` para receber em GPIO13, separado do conversor USB. O *buffer* de receção tem 1024 bytes, porque atualizar o ecrã demora cerca de 25 ms.
- **MQTT:** *buffer* de 512 bytes, em vez dos 256 de origem [[18]](#ref-18). A linha mais longa possível tem 368 caracteres.
- **Mensagem de despedida (*Last Will*):** se a ligação cair, é o próprio *broker* que publica `OFFLINE`.
- **EEPROM:** guarda o endereço e a porta do *broker*.
- **OTA:** o programa pode ser atualizado por Wi-Fi, sem abrir a caixa, com palavra-passe.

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

O fluxo do Node-RED está organizado em oito grupos: base de dados, tema do painel, telemetria ao vivo, segurança, mapa, perfis de condutor e veículo, gravação e relatório.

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

*Figura 23 – Tratamento de cada mensagem no Node-RED (no Node-RED, o painel, a segurança e a gravação correm em paralelo).*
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

![Escolha do veículo no catálogo](assets/imagens/catalogo.png)

*Figura 24 – Escolha do veículo no catálogo. A massa, a potência e a tração são usadas para calcular os limites do automóvel.*
{: .legenda }

**Base de dados.** Tem cinco tabelas:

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

*Figura 25 – Base de dados (principais colunas).*
{: .legenda }

### 4.4 Relatório de viagem e pontuação

No fim de cada viagem, o programa `generate_trip_debrief.js` produz o PDF e o CSV.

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

*Figura 26 – Geração do relatório de viagem.*
{: .legenda }

**1. Limites do automóvel.** Cada veículo tem limites próprios de aceleração, travagem e curva, calculados a partir da potência, da massa com ocupantes, da tração e dos pneus. Para o Audi A3 usado, com 150 kg de ocupantes: 0,47 g em curva, 0,48 g a acelerar e 0,52 g a travar.

**2. Utilização da aderência.** Em cada amostra calculamos

<div class="formula"><math display="block"><mi>k</mi><mo>=</mo><msqrt><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mi>x</mi></msub><msub><mi>a</mi><mrow><mi>x</mi><mo>,</mo><mi>lim</mi></mrow></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>+</mo><msup><mrow><mo>(</mo><mfrac><msub><mi>a</mi><mi>y</mi></msub><msub><mi>a</mi><mrow><mi>y</mi><mo>,</mo><mi>lim</mi></mrow></msub></mfrac><mo>)</mo></mrow><mn>2</mn></msup></msqrt></math></div>

em que a<sub>x</sub> é a aceleração longitudinal e a<sub>y</sub> a lateral. Quando k > 1, o ponto sai da elipse do diagrama G-G e é registado um **incidente**.

**3. Incidentes.** Há sete tipos: travagem, aceleração, curva, travagem em curva, aceleração em curva, lomba e derrapagem. Cada um desconta 2 a 7 pontos, conforme a gravidade.

**4. Cinco áreas.** Os descontos são distribuídos por cinco áreas (curva, travagem, tração, suspensão e motor), que começam em 100, e são ajustados à distância percorrida. A pontuação final é a média das cinco.

!!! example "Exemplo: viagem de ida de 28 de dezembro"
    A viagem teve um incidente em curva, com 0,48 g para um limite de 0,47 g, o que vale 2 pontos.

    - Distância equivalente: 0,7 × 36,1 km + 0,3 × (31,7 min em andamento / 2,5) = 29,1 km
    - Fator de distância: (10 / 29,1)<sup>0,42</sup> = 0,64
    - Desconto na área "curva": 2 × 2,5 × 0,64 = 3,2, logo 97 pontos
    - Pontuação: (97 + 100 + 100 + 100 + 100) / 5 = 99,4, ou seja, **99**

**5. Margem de erro.** O cálculo é repetido 400 vezes com pequenos erros simulados nos sensores. O resultado é um intervalo, por exemplo "99, entre 95 e 100". A margem cobre os erros de medição, mas não prova que a fórmula avalia bem a condução: por isso, a pontuação é apresentada como **provisória**.

### 4.5 Código fonte

Todo o código pode ser aberto a partir desta página. As credenciais e os contactos foram substituídos por marcadores.

| Parte | Ficheiros |
| :--- | :--- |
| ATmega328P | [main.c](codigo/atmega328p/src/main.c), [telemetry_logic.h](codigo/atmega328p/include/telemetry_logic.h) e [testes](codigo/atmega328p/test/test_logic/test_logic.c) |
| ESP8266 | [main.cpp](codigo/esp8266/src/main.cpp) |
| Node-RED | [Funções JavaScript](codigo/node-red/funcoes.js), [fluxo completo](codigo/node-red/flows.json) e [repositório no GitHub](https://github.com/daniel-af25/LABSIS-node-red-JSON) (privado, acesso a pedido) |
| Relatório de viagem | [generate_trip_debrief.js](codigo/node-red/telemetry/generate_trip_debrief.js) e [telemetry-core.cjs](codigo/node-red/telemetry/telemetry-core.cjs) |
| Simulador (extra) | [Repositório telemetry-sim no GitHub](https://github.com/daniel-af25/telemetry-sim) e [página do simulador](https://daniel-af25.github.io/telemetry-sim/) |

*Tabela 11 – Ficheiros do projeto.*
{: .legenda }

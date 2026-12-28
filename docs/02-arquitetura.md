### 2.1 Visão geral

O sistema está dividido em cinco subsistemas. Os quatro primeiros estão no automóvel e o quinto corre num computador.

```mermaid
flowchart TB
    GPS["GPS<br/>NEO-6M"]:::hw
    IMU["Acelerómetro e<br/>giroscópio MPU6050"]:::hw
    LUZ["Luminosidade<br/>BH1750"]:::hw
    TMP["Temperatura<br/>LM35"]:::hw
    BAT["Tensão da<br/>bateria"]:::hw
    BTN["Botão de<br/>viagem"]:::hw
    MCU["<b>Processamento</b><br/>ATmega328P a 16 MHz<br/>(Arduino Nano V3)"]:::mcu
    FAN["<b>Potência</b><br/>MOSFET e ventoinha"]:::hw
    LED["LED de<br/>1 Hz"]:::hw
    ESP["<b>Comunicação</b><br/>ESP8266 (Wemos D1 mini)"]:::mcu
    OLED["Ecrã OLED<br/>SSD1306"]:::hw
    SRV["<b>Servidor</b><br/>Mosquitto, Node-RED e SQLite"]:::srv
    GPS <-->|UART| MCU
    IMU <-->|I²C| MCU
    LUZ <-->|I²C| MCU
    TMP -->|ADC| MCU
    BAT -->|ADC| MCU
    BTN -->|GPIO| MCU
    MCU -->|PWM| FAN
    MCU -->|GPIO| LED
    MCU -->|UART, JSON a 5 Hz| ESP
    ESP -->|I²C| OLED
    ESP <-->|Wi-Fi, MQTT| SRV
```

*Figura 1 – Diagrama de blocos geral, com o tipo de interface em cada ligação.*
{: .legenda }

O percurso de uma medição é sempre o mesmo:

1. O ATmega328P lê os sensores, filtra os valores e constrói **uma linha JSON** a cada 200 ms.
2. O ESP8266 recebe essa linha e publica-a, sem a alterar, num tópico MQTT [[5]](#ref-5).
3. O Node-RED recebe a mensagem, atualiza o painel, verifica se houve um acidente e grava a amostra.
4. Quando a gravação termina, um programa lê a viagem da base de dados e gera o PDF e o CSV.

**Porquê dois microcontroladores?** A pilha Wi-Fi pode ocupar o processador durante muito tempo quando a rede falha. Ao separar as funções, o ATmega328P mantém sempre o ritmo da aquisição e o controlo da ventoinha, mesmo sem rede.

### 2.2 Interfaces entre os blocos

| Ligação | Interface | Pinos | Velocidade / nível |
| :--- | :--- | :--- | :--- |
| GPS → ATmega328P | UART (frases NMEA) | D0 (RX) | 115 200 bps |
| ATmega328P → GPS | UART (comandos UBX) | D1 (TX), com divisor | 9600 e 115 200 bps, 5 V → 3,3 V |
| ATmega328P → ESP8266 | UART (linhas JSON) | D1 → D7 (GPIO13), com divisor | 115 200 bps, 5 V → 3,3 V |
| MPU6050 ↔ ATmega328P | I²C, endereço 0x68 | A4 (SDA), A5 (SCL) | 400 kHz |
| BH1750 ↔ ATmega328P | I²C, endereço 0x23 | A4 (SDA), A5 (SCL) | 400 kHz |
| LM35 → ATmega328P | ADC0, referência de 1,1 V | A0 | 10 mV/°C |
| Bateria → ATmega328P | ADC1, referência de 5 V | A1 | 3,0 a 4,2 V |
| Botão → ATmega328P | GPIO, *pull-up* externo | D8 (PB0) | 0 / 5 V |
| ATmega328P → LED | GPIO | D9 (PB1) | 1 Hz |
| ATmega328P → MOSFET | PWM de 10 bits (OC1B) | D10 (PB2) | 61 Hz |
| ESP8266 → OLED | I²C, endereço 0x3C | D2 (SDA), D1 (SCL) | 400 kHz |
| ESP8266 ↔ servidor | Wi-Fi, TCP, MQTT | — | Porta 1883 |

*Tabela 2 – Interfaces, pinos e velocidades.*
{: .legenda }

O ATmega328P só tem **uma UART**. Por isso, usamos a entrada (RX) para o GPS e a saída (TX) para dois destinos: as linhas JSON para o ESP8266 e os comandos de configuração para o GPS. Cada um ignora o que não lhe é dirigido: o ESP8266 só aceita linhas entre `{` e `}`, e o GPS só aceita os seus próprios comandos.

### 2.3 Subsistema de sensores e processamento

```mermaid
flowchart LR
    GPS["NEO-6M<br/>posição, velocidade,<br/>rumo e hora"]:::hw
    IMU["MPU6050<br/>aceleração e rotação"]:::hw
    LUZ["BH1750<br/>luminosidade"]:::hw
    LM["LM35<br/>temperatura"]:::hw
    BAT["Bateria"]:::hw
    BTN["Botão"]:::hw
    subgraph MCU["ATmega328P"]
        U["USART0"]:::mcu
        T["TWI"]:::mcu
        A["ADC"]:::mcu
        P["Porto B"]:::mcu
        CPU["Filtragem, conversão<br/>de unidades e JSON"]:::mcu
        U --> CPU
        T --> CPU
        A --> CPU
        P --> CPU
    end
    GPS <-->|D0 / D1| U
    IMU <-->|A4 / A5| T
    LUZ <-->|A4 / A5| T
    LM -->|A0| A
    BAT -->|A1| A
    BTN -->|D8| P
```

*Figura 2 – Subsistema de aquisição e processamento.*
{: .legenda }

- **GPS NEO-6M.** Fornece a posição, a velocidade, o rumo e a hora UTC, a 5 Hz.
- **MPU6050.** Mede a aceleração e a velocidade angular em três eixos. É lido 200 vezes por segundo e enviamos a média de cerca de 40 leituras.
- **BH1750.** Mede a luminosidade no habitáculo, em lux.
- **LM35.** Dá uma tensão proporcional à temperatura. O valor é combinado com o sensor de temperatura interno do MPU6050.
- **Bateria.** Medida diretamente na célula de iões de lítio e convertida em quatro níveis (25, 50, 75 e 100 %).
- **Botão de viagem.** Um toque curto pede o início da gravação e 2 s premido pedem o fim.
- **ATmega328P.** Lê tudo sem bloquear, converte as unidades e constrói a mensagem.

### 2.4 Subsistema de potência e atuação

```mermaid
flowchart LR
    T["Temperatura<br/>filtrada"]:::mcu -->|cálculo do fator de ciclo| OC["Timer1<br/>OC1B (D10)"]:::mcu
    OC -->|PWM, 220 Ω| Q["MOSFET<br/>IRLZ44N"]:::hw
    Q -->|comuta o lado da massa| M["Ventoinha<br/>5 V"]:::hw
    D["Díodo 1N4007<br/>roda livre"]:::hw --- M
```

*Figura 3 – Subsistema de potência.*
{: .legenda }

Um pino do microcontrolador não fornece corrente suficiente para um motor. O sinal PWM comanda, por isso, a porta de um MOSFET, que liga e desliga a ventoinha. O díodo em antiparalelo dá caminho à corrente da bobina quando o MOSFET corta, o que evita picos de tensão. Este controlo não depende do Wi-Fi nem do servidor.

### 2.5 Subsistema de comunicação

```mermaid
flowchart LR
    N["ATmega328P<br/>TX, 5 V"]:::mcu -->|UART| DV["Divisor<br/>1 kΩ / 2 kΩ"]:::hw
    DV -->|3,3 V, GPIO13| E["ESP8266"]:::mcu
    E -->|I²C| O["OLED 128 × 64"]:::hw
    E -->|"telemetry_01 (5 Hz)<br/>debug_01 (10 s)"| B["Broker<br/>Mosquitto"]:::srv
    B -->|rec_status| E
```

*Figura 4 – Subsistema de comunicação. Os nomes são tópicos MQTT, todos com o prefixo `isep/labsis/`.*
{: .legenda }

| Tópico | Sentido | Conteúdo |
| :--- | :--- | :--- |
| `isep/labsis/telemetry_01` | ESP8266 → servidor | Linha JSON com todas as medições, a 5 Hz |
| `isep/labsis/debug_01` | ESP8266 → servidor | Estado (*online*/*offline*) e diagnóstico a cada 10 s |
| `isep/labsis/rec_status` | servidor → ESP8266 | `1` se a viagem está a ser gravada, `0` se não está |

*Tabela 3 – Tópicos MQTT.*
{: .legenda }

O texto "REC ON" no ecrã vem do servidor, e não do botão. Assim, só aparece quando a viagem está mesmo a ser gravada.

### 2.6 Subsistema do servidor

```mermaid
flowchart TB
    B["Mosquitto<br/>(broker MQTT)"]:::srv --> P["Conversão e<br/>filtragem"]:::srv
    P --> D["Painel ao vivo<br/>e mapa"]:::srv
    P --> A["Deteção de<br/>acidentes"]:::srv
    P --> R["Gravador<br/>de viagens"]:::srv
    A -->|SMTP e Telegram| AL["Alertas"]:::hw
    R <-->|SQL| DB[("SQLite")]:::srv
    R -->|fim da viagem| G["Gerador do relatório<br/>(Node.js)"]:::srv
    DB --> G
    G --> PDF["PDF e CSV"]:::hw
    G -->|email| AL2["Condutor"]:::hw
```

*Figura 5 – Subsistema do servidor.*
{: .legenda }

- **Mosquitto** [[6]](#ref-6): *broker* MQTT que recebe as mensagens e as entrega a quem subscreveu o tópico.
- **Node-RED** [[7]](#ref-7): ferramenta de programação por fluxos, onde construímos o painel, os filtros, os alertas e a gravação.
- **SQLite** [[8]](#ref-8): base de dados num único ficheiro. O modo WAL permite escrever amostras enquanto outro programa lê.
- **Gerador do relatório**: programa em Node.js que calcula a pontuação e produz o PDF e o CSV.

### 2.7 Alimentação

```mermaid
flowchart LR
    PB["Powerbank<br/>5 V"]:::hw -->|J2| SW["Interruptor<br/>geral (J8)"]:::hw
    SW -->|+5 V| C["Condensadores<br/>470 µF e 100 nF"]:::hw
    C --> NANO["Arduino Nano,<br/>sensores e ventoinha"]:::mcu
    C --> WEMOS["Wemos D1 mini"]:::mcu
    WEMOS -->|+3,3 V| OLED["OLED"]:::hw
```

*Figura 6 – Distribuição da alimentação na PCB V3.*
{: .legenda }

A placa é alimentada a 5 V por uma *powerbank*. O Wemos D1 mini tem um regulador próprio, que fornece também os 3,3 V do ecrã.

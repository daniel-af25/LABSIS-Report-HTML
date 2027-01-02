### 2.1 Visão geral

O funcionamento do sistema está dividido em quatro blocos funcionais interligados, que asseguram o fluxo contínuo da informação desde a medição física até à visualização no computador. A Figura 1 reproduz o diagrama de blocos entregue na especificação do projeto.

![Diagrama de blocos do projeto](assets/imagens/arquitetura_geral.png)

*Figura 1 – Diagrama de blocos do projeto, conforme a especificação entregue.*
{: .legenda }

Durante o desenvolvimento, esta arquitetura foi mantida e complementada com um sensor de luminosidade (BH1750), a leitura da bateria, um botão de viagem, um ecrã OLED e, no servidor, uma base de dados SQLite, alertas de acidente e um relatório automático.

O percurso da informação compreende quatro etapas:

1. O ATmega328P adquire os sinais dos sensores, procede à sua filtragem e constrói **uma mensagem JSON** a cada 200 ms.
2. O ESP8266 recebe a mensagem por UART e publica-a, sem alterações, num tópico MQTT [[5]](#ref-5).
3. O Node-RED recebe a mensagem, atualiza o painel, verifica a ocorrência de acidentes e regista a amostra.
4. Concluída a gravação, um programa dedicado consulta a base de dados e gera os ficheiros PDF e CSV da viagem.

A utilização de dois microcontroladores justifica-se pelo facto de a gestão da rede sem fios poder ocupar o processador durante intervalos prolongados, em particular quando a ligação falha. A separação das funções garante que o ATmega328P mantém a cadência de aquisição e o controlo da ventoinha, independentemente do estado da rede.

### 2.2 Interfaces entre os blocos

| Ligação | Interface | Pinos | Velocidade / nível |
| :--- | :--- | :--- | :--- |
| GPS → ATmega328P | UART (tramas NMEA) | D0 (RX) | 115 200 bps |
| ATmega328P → GPS | UART (comandos UBX) | D1 (TX), com divisor | 9600 e 115 200 bps, 5 V → 3,3 V |
| ATmega328P → ESP8266 | UART (mensagens JSON) | D1 → D7 (GPIO13), com divisor | 115 200 bps, 5 V → 3,3 V |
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

A Tabela 2 resume todas as ligações. O ATmega328P dispõe de **uma única UART**. A linha de receção (RX) foi atribuída ao GPS e a linha de transmissão (TX) é partilhada por dois destinos: as mensagens JSON, destinadas ao ESP8266, e os comandos de configuração, destinados ao GPS. A partilha é possível porque cada dispositivo ignora as mensagens que não lhe são dirigidas: o ESP8266 aceita apenas linhas delimitadas por `{` e `}`, e o GPS aceita apenas os respetivos comandos.

No sentido inverso, os sinais de 3,3 V são aplicados diretamente ao ATmega328P. Na UART RX, a margem é reduzida face ao nível mínimo garantido ($V_{IH(\min)} = 0,6\,V_{CC} = 3,0\text{ V}$) [[6]](#ref-6). Nos pinos TWI/I²C (`PC4`/`PC5`) alimentados a 5 V, a *datasheet* especifica $V_{IH(\min)} = 0,7\,V_{CC} = 3,5\text{ V}$ [[6]](#ref-6): como os *pull-ups* integrados nos módulos GY-521 e GY-302 elevam a linha apenas a 3,3 V (e a associação em paralelo reduz a resistência equivalente), o barramento a 400 kHz opera fora da especificação garantida, funcionando por margem típica do silício. Numa revisão futura recomenda-se um conversor de nível lógico bidirecional (secção 6.3).

### 2.3 Blocos 1 e 2: aquisição de dados e processamento central

```mermaid
flowchart LR
    GPS["NEO-6M<br/>posição, velocidade,<br/>rumo e hora"]:::hw
    IMU["MPU6050<br/>aceleração e<br/>velocidade angular"]:::hw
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

*Figura 2 – Blocos de aquisição de dados e de processamento central.*
{: .legenda }

A Figura 2 apresenta os periféricos utilizados.

- **Sensores.** O GPS fornece a posição, a velocidade, o rumo e a hora, a 5 Hz. O MPU6050 mede a aceleração e a velocidade angular em três eixos, 200 vezes por segundo. O BH1750 mede a luminosidade e o LM35 a temperatura.
- **Bateria e botão.** A tensão da bateria é convertida em quatro níveis. Um toque breve no botão inicia a gravação e uma pressão de 2 s termina-a.
- **ATmega328P.** Executa a aquisição sem atrasos fixos, converte as unidades e constrói a mensagem a transmitir.

### 2.4 Bloco 3A: etapa de potência e atuação

```mermaid
flowchart LR
    T["Temperatura<br/>filtrada"]:::mcu -->|cálculo do fator de ciclo| OC["Timer1<br/>OC1B (D10)"]:::mcu
    OC -->|PWM, 220 Ω| Q["MOSFET<br/>IRLZ44N"]:::hw
    Q -->|comuta o lado da massa| M["Ventoinha<br/>5 V"]:::hw
    D["Díodo 1N4007<br/>roda livre"]:::hw --- M
```

*Figura 3 – Etapa de potência e atuação.*
{: .legenda }

Os pinos do microcontrolador não possuem capacidade de corrente para alimentar diretamente um motor (Figura 3). O sinal PWM é, por isso, aplicado à porta de um MOSFET, que atua como interruptor eletrónico e modula a alimentação da ventoinha. O díodo de roda livre, colocado em antiparalelo, conduz a corrente da bobina no instante do corte e protege o circuito contra picos de tensão. O controlo térmico é executado integralmente no ATmega328P, pelo que não depende do Wi-Fi nem do servidor.

### 2.5 Bloco 3B: interface e transmissão sem fios

```mermaid
flowchart LR
    N["ATmega328P<br/>TX, 5 V"]:::mcu -->|UART| DV["Divisor<br/>1 kΩ / 2 kΩ"]:::hw
    DV -->|3,3 V, GPIO13| E["ESP8266"]:::mcu
    E -->|I²C| O["OLED 128 × 64"]:::hw
    E -->|"telemetry_01 (5 Hz)<br/>debug_01 (10 s)"| B["Broker<br/>Mosquitto"]:::srv
    B -->|rec_status| E
```

*Figura 4 – Interface e transmissão sem fios. Os nomes correspondem a tópicos MQTT com o prefixo `isep/labsis/`.*
{: .legenda }

O ESP8266 publica as medições no tópico `telemetry_01` e o seu estado no tópico `debug_01`, destinado a diagnóstico (Figura 4). O servidor indica em `rec_status` se a viagem está a ser gravada. O ecrã apresenta, assim, o estado comunicado pelo servidor, e não o do botão, e apaga-o se a ligação MQTT for interrompida. O início da gravação exige a seleção prévia do condutor e do veículo no painel.

### 2.6 Bloco 4: servidor local

```mermaid
flowchart TB
    B["Mosquitto<br/>(broker MQTT)"]:::srv --> P["Conversão e<br/>filtragem"]:::srv
    P --> D["Painel em tempo<br/>real e mapa"]:::srv
    P --> A["Deteção de<br/>acidentes"]:::srv
    P --> R["Gravador<br/>de viagens"]:::srv
    A -->|SMTP e Telegram| AL["Alertas"]:::hw
    R <-->|SQL| DB[("SQLite")]:::srv
    R -->|fim da viagem| G["Gerador do relatório<br/>(Node.js)"]:::srv
    DB --> G
    G --> PDF["PDF e CSV"]:::hw
    G -->|email| AL2["Condutor"]:::hw
```

*Figura 5 – Servidor local: receção, tratamento, armazenamento e alertas.*
{: .legenda }

O servidor (Figura 5) integra quatro componentes:

- **Mosquitto** [[7]](#ref-7): *broker* MQTT que recebe as mensagens e as distribui pelos clientes subscritos em cada tópico.
- **Node-RED** [[8]](#ref-8): ferramenta de programação baseada em fluxos, na qual foram implementados o painel, os filtros, os alertas e a gravação.
- **SQLite** [[9]](#ref-9): base de dados contida num único ficheiro. O modo WAL permite o registo de amostras em simultâneo com operações de leitura.
- **Gerador do relatório**: programa em Node.js que calcula a pontuação e produz os ficheiros PDF e CSV.

### 2.7 Alimentação

```mermaid
flowchart LR
    PB["Powerbank<br/>5 V"]:::hw -->|J2| SW["Interruptor<br/>geral (J8)"]:::hw
    SW -->|+5 V| C["Condensadores<br/>470 µF e 100 nF"]:::hw
    C --> NANO["Arduino Nano,<br/>sensores e ventoinha"]:::mcu
    C --> WEMOS["Wemos D1 mini"]:::mcu
    WEMOS -->|+3,3 V| OLED["OLED"]:::hw
    CEL["Célula Li-ion<br/>3,0 a 4,2 V"]:::hw -->|J3, só leitura| NANO
```

*Figura 6 – Distribuição da alimentação na PCB V3.*
{: .legenda }

A totalidade do circuito é alimentada a 5 V por uma *powerbank* (Figura 6), o que confere autonomia energética ao sistema. O Wemos D1 mini integra um regulador próprio, que fornece igualmente os 3,3 V necessários ao ecrã.

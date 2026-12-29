### 3.1 Componentes

| Bloco | Componente | Função | Interface | Alimentação |
| :--- | :--- | :--- | :--- | :--- |
| Processamento | Arduino Nano V3 (ATmega328P [[9]](#ref-9), 16 MHz) | Aquisição, controlo e construção da mensagem JSON | — | 5 V |
| Sensor | MPU6050 [[10]](#ref-10), módulo GY-521 | Aceleração e velocidade angular em 3 eixos | I²C, 0x68 | 5 V (regulador no módulo) |
| Sensor | u-blox NEO-6M [[11]](#ref-11), com antena externa | Posição, velocidade, rumo e hora | UART | 5 V (regulador no módulo) |
| Sensor | BH1750 [[12]](#ref-12), módulo GY-302 | Luminosidade | I²C, 0x23 | 5 V (regulador no módulo) |
| Sensor | LM35Z [[13]](#ref-13) | Temperatura | Analógica | 5 V |
| Atuador | Ventoinha DC de 5 V, 30 × 30 mm | Arrefecimento | PWM | 5 V |
| Potência | MOSFET IRLZ44N [[14]](#ref-14) e díodo 1N4007 | Comutação da ventoinha | *Gate* a 5 V | — |
| Comunicação | Wemos D1 mini (ESP8266 [[15]](#ref-15)) | Ligação Wi-Fi e MQTT | UART | 5 V, lógica a 3,3 V |
| Interface | OLED de 0,96" (SSD1306 [[16]](#ref-16)) | Estado do sistema | I²C, 0x3C | 3,3 V |
| Interface | Botão e LED | Início e fim da viagem, sinalização de funcionamento | GPIO | 5 V |
| Energia | *Powerbank* de 5 V | Alimentação autónoma | — | — |

*Tabela 3 – Componentes principais.*
{: .legenda }

Entre os componentes da Tabela 3, o Arduino Nano V3 (baseado no ATmega328P [[9]](#ref-9)) foi selecionado por ser o microcontrolador de referência da unidade curricular, permitir programação direta ao nível dos registos em C sem bibliotecas de abstração e disponibilizar todos os periféricos necessários (I²C, UART, ADC e Timer/PWM), além do cristal externo de 16 MHz e da ligação USB integrados num formato compacto para encaixe em *headers* na PCB. O microcontrolador é alimentado diretamente pelo pino de 5 V e o programa não recorre a qualquer função da biblioteca Arduino.

### 3.2 Sensores

Os sensores escolhidos cobrem três métodos de aquisição distintos: barramento digital I²C para os dados inerciais e luminosidade (MPU6050 e BH1750), comunicação série UART para as tramas GPS (NEO-6M) e leitura analógica direta no ADC para a temperatura e a tensão da bateria (LM35Z e célula Li-ion).

#### MPU6050: aceleração e velocidade angular

O MPU6050 integra um giroscópio e um acelerómetro MEMS de três eixos num único encapsulamento. A comunicação por I²C requer apenas dois fios (SDA e SCL), poupando pinos de I/O do microcontrolador. Além disso, o módulo suporta taxas internas até 8 kHz no giroscópio e 1 kHz no acelerómetro, o que permite (com o filtro digital a 20 Hz e leitura a 200 Hz no programa) calcular a média de cerca de 40 amostras antes de enviar cada trama JSON a 5 Hz para o ESP8266.

Foram selecionadas as escalas de **±8 g** (4096 LSB/g) e de **±1000 °/s** (32,8 LSB por °/s) [[10]](#ref-10). Em condução normal, as acelerações mantêm-se abaixo de 1 g; contudo, um impacto pode exceder 3 g, valor que se pretende detetar. O filtro passa-baixo interno foi configurado para cerca de 20 Hz, com o objetivo de atenuar as vibrações do motor e do pavimento.

As medições são convertidas para o referencial do automóvel: eixo **X** lateral (positivo para a direita), eixo **Y** longitudinal (positivo no sentido da marcha) e eixo **Z** vertical (positivo no sentido ascendente). Como o módulo é montado perpendicularmente à placa, estes correspondem, respetivamente, aos eixos +Y, +Z e +X do sensor.

#### NEO-6M: posição e velocidade

O NEO-6M é um padrão industrial acessível e de baixo consumo energético para telemetria móvel. Emite tramas padrão NMEA sobre UART em *baudrates* convencionais (9600 bps no arranque), suporta até 5 Hz via configuração UBX externa e disponibiliza um modelo dinâmico específico para automóveis, que considera a inércia do veículo na estimação da trajetória.

No arranque, o recetor inicia a 9600 bps com uma posição por segundo e, através de comandos UBX, é configurado para **5 Hz** (a frequência máxima do módulo) e para 115 200 bps. O fabricante indica uma precisão horizontal de 2,5 m [[11]](#ref-11).

#### BH1750: luminosidade

Este sensor digital de luminosidade foi selecionado por partilhar o mesmo barramento I²C do MPU6050 (sem consumir pinos adicionais do microcontrolador) e por fornecer diretamente o valor em lux, evitando a calibração não linear necessária num sensor resistivo analógico (LDR).

O valor em lux obtém-se dividindo por 1,2 a leitura de 16 bits. Cada medição em alta resolução tem uma duração máxima de 180 ms [[12]](#ref-12), pelo que o sensor é lido a cada 200 ms.

#### LM35Z: temperatura

O LM35Z é um sensor térmico analógico de precisão calibrado linearmente em graus Celsius (10 mV/°C) [[13]](#ref-13), o que permite a leitura direta da temperatura sem calibrações ou linearizações matemáticas complexas na conversão analógico-digital. Como a saída é de apenas 250 mV a 25 °C, recorre-se à **referência interna de 1,1 V** do microcontrolador de modo a obter a máxima resolução digital possível: 0,11 °C por passo (em vez de 0,49 °C com 5 V), permitindo medir até 110 °C. A exatidão é limitada pela tolerância dessa referência (1,0 a 1,2 V) [[9]](#ref-9), que não foi calibrada.

#### Bateria

A monitorização direta da célula de iões de lítio (3,0 a 4,2 V) aproveita um canal analógico livre do ATmega328P (ADC1) sem necessidade de hardware conversor adicional. Como a tensão da célula é inferior à referência de 5 V, é ligada ao pino através de um filtro RC de 4,7 kΩ e 100 nF. O programa adiciona uma constante de 190 mV, para compensar a queda de tensão em carga, e converte o resultado em quatro níveis (Tabela 4). Trata-se, portanto, de uma indicação aproximada.

| Tensão corrigida | < 3,3 V | 3,3 a 3,6 V | 3,6 a 3,9 V | ≥ 3,9 V |
| :--- | :---: | :---: | :---: | :---: |
| **Nível** | 25 % | 50 % | 75 % | 100 % |

*Tabela 4 – Níveis da bateria.*
{: .legenda }

### 3.3 Atuador, comunicação e interface

O MOSFET *logic-level* IRLZ44N permite comutar a carga de potência de 5 V DC da ventoinha via sinal PWM lógico com perdas reduzidas, enquanto o díodo de roda livre (*flyback*) 1N4007 protege o semicondutor contra picos indutivos no corte. Com 5 V aplicados à porta, a resistência em condução do IRLZ44N é, no máximo, de 25 mΩ [[14]](#ref-14). Para uma corrente de 1 A, a potência dissipada seria de apenas 25 mW, o que dispensa a utilização de dissipador. A resistência de 220 Ω limita a corrente de carga da porta e a resistência de 10 kΩ assegura que a ventoinha permanece desligada durante o arranque do microcontrolador.

![Fator de ciclo da ventoinha em função da temperatura](assets/graficos/ventoinha_pwm.svg)

*Figura 7 – Fator de ciclo da ventoinha em função da temperatura, definido no programa.*
{: .legenda }

A Figura 7 representa a lei de controlo. A ventoinha é ativada aos 20 °C e desativada abaixo de 19 °C. Esta histerese evita comutações sucessivas em torno do limiar. No arranque, é aplicado um fator de ciclo de 100 % durante 200 ms, de modo a vencer a inércia do motor.

#### Comunicação sem fios, ecrã local e servidor

- **Módulo Wi-Fi ESP8266 (Wemos D1 mini):** atua como cliente de telemetria autónomo, capturando a trama JSON no pino RX (nível lógico de 3,3 V) e ligando-se a uma rede Wi-Fi para transmissão sem fios ao servidor, libertando o ATmega328P da gestão da rede.
- **Ecrã OLED SSD1306 (0,96"):** ecrã I²C de baixo consumo ligado ao ESP8266 que fornece diagnóstico imediato no habitáculo (Wi-Fi, MQTT, bateria, *fix* GPS, temperatura, velocidade e estado `REC ON/OFF`) sem depender de dispositivo externo.
- **MQTT, Mosquitto e Node-RED:** substituem a abordagem de pedidos HTTP POST para um servidor Flask/Django (Python) prevista na proposta inicial, garantindo menor latência e sobrecarga na transmissão contínua a 5 Hz e facilitando a criação do painel interativo na porta 1880, com configuração flexível dos indicadores a partir do JSON recebido.

### 3.4 Esquema elétrico

O esquema da placa construída encontra-se na Figura 8, o espaço reservado para o esquema equivalente com o microcontrolador ATmega328P discreto e oscilador externo na Figura 9, e os circuitos auxiliares são descritos na Tabela 5.

[![Esquema elétrico da PCB V3](assets/imagens/esquema_eletrico_v3.png)](assets/imagens/esquema_eletrico_v3.png)

*Figura 8 – Esquema elétrico da versão V3 (selecionar para ampliar). Disponível também em [PDF](dados/esquema/esquema_eletrico_v3.pdf).*
{: .legenda }

<!-- ESQUEMA ATMEGA328P DISCRETO: substituir placeholder_esquema_atmega328p.svg pela imagem definitiva. -->

![Espaço reservado para o esquema elétrico com ATmega328P e oscilador externo de 16 MHz](assets/imagens/placeholder_esquema_atmega328p.svg)

*Figura 9 – Esquema elétrico com microcontrolador ATmega328P e oscilador externo de 16 MHz (em substituição do Arduino Nano V3), conforme solicitado pelos docentes.*
{: .legenda }

| Circuito | Componentes | Descrição |
| :--- | :--- | :--- |
| Divisor da UART | R2 = 1 kΩ, R3 = 2 kΩ | Reduz os 5 V do ATmega328P para 5 × 2/3 = **3,33 V**, nível compatível com o ESP8266 e com o GPS |
| Botão | R9 = 10 kΩ, C10 = 100 nF | Botão normalmente fechado, com *pull-up*: em repouso é lido o nível 0 e, quando premido, o nível 1. O condensador atenua os ressaltos |
| *Reset* | R1 = 10 kΩ, SW1 | Mantém o pino a 5 V e permite a reinicialização da placa |
| Referência do ADC | C3 = 100 nF | Estabiliza a tensão de referência no pino AREF |
| Alimentação | C5 = 470 µF, C6 = 100 nF, D3 | Os condensadores absorvem os picos de corrente do Wi-Fi e da ventoinha; o LED sinaliza a presença de tensão |
| *Jumper* J5 | — | Isola o GPS do pino RX durante a programação do Nano por USB, que utiliza o mesmo pino |
| Desacoplamento | C7, C8, C9 = 100 nF; R10 = 1 kΩ | Filtram a alimentação dos módulos e protegem a saída do LM35 |
| Expansão | J7 | Disponibiliza A2, A3, D2, D3 e o barramento I²C para sensores adicionais |

*Tabela 5 – Circuitos auxiliares do esquema.*
{: .legenda }

O cristal e os dois condensadores assinalados no esquema como "DNP" (*do not populate*) representam o circuito de relógio do ATmega328P. Estes componentes não são montados, uma vez que já se encontram integrados no Arduino Nano.

### 3.5 Montagem 1: breadboard

A primeira montagem (Figura 10) permitiu validar individualmente os sensores, o controlo da ventoinha e o programa, e foi utilizada em todas as viagens anteriores a 28 de dezembro. O circuito corresponde ao da Figura 8, sem o sensor de luminosidade e o botão de viagem, integrados posteriormente.

![Montagem inicial em breadboard](assets/imagens/breadboard.jpg)

*Figura 10 – Montagem inicial em breadboard em funcionamento, com Arduino Nano, GPS NEO-6M com antena externa, MPU6050, ESP8266, ventoinha de 5 V, powerbank e ecrã OLED.*
{: .legenda }

A sua utilização em ambiente automóvel evidenciou a necessidade de uma solução mecanicamente mais robusta, com ligações permanentes e uma orientação fixa do acelerómetro.

### 3.6 Montagem 2: placa de circuito impresso (V3)

A PCB substitui a *breadboard* de prototipagem utilizada nos primeiros ensaios, integrando de forma robusta o hardware central e os componentes do sistema mínimo e diminuindo drasticamente o ruído elétrico e os maus contactos característicos de uma *breadboard*. A placa foi projetada no KiCad, com duas camadas, dimensões de 116 × 82 mm e um plano de massa na face inferior (Figura 11). As pistas têm 0,3 mm nos sinais, 0,5 mm nas alimentações e 0,65 mm na entrada de energia e na ventoinha. Os módulos são encaixados em *headers*, o que facilita a sua substituição. A antena do Wemos encontra-se sobre uma zona sem cobre, de modo a preservar a qualidade do sinal. A Figura 12 mostra a placa em utilização.

<div class="lado-a-lado" markdown="1">

![Pistas da face superior](assets/imagens/pcb_v3_cobre_superior.svg)

![Pistas da face inferior](assets/imagens/pcb_v3_cobre_inferior.svg)

![Vista 3D da face superior](assets/imagens/pcb_v3_topo.jpg)

![Vista 3D da face inferior](assets/imagens/pcb_v3_inferior.jpg)

</div>

*Figura 11 – Layout da PCB V3: pistas e vista 3D da face superior (à esquerda) e da face inferior (à direita).*
{: .legenda }

![PCB V3 em funcionamento](assets/imagens/placa_em_uso.jpg)

*Figura 12 – PCB V3 completa em funcionamento, com todos os módulos montados, ecrã OLED ativo e ventoinha de 5 V ligada.*
{: .legenda }

### 3.7 Caixa e montagem final

A alimentação é assegurada por uma **powerbank interna de 5 V**, fonte de energia dedicada e fixada sob a PCB que alimenta a totalidade do circuito e a ventoinha, conferindo independência energética e autonomia. A **caixa impressa em 3D** (Figura 13) constitui uma estrutura fechada que garante a integridade física do sistema, organizando-o em dois pisos: a *powerbank* no piso inferior e a PCB no piso superior, aparafusada a quatro pilares M3. A tampa inclui grelha para a ventoinha, janela térmica e de luminosidade para os sensores, e aberturas para o ecrã, os LEDs e a antena GPS. A montagem completa é apresentada na Figura 14.

![Modelo 3D da caixa](assets/imagens/caixa_3d.jpg)

*Figura 13 – Modelo 3D da caixa: base, separador da PCB e tampa.*
{: .legenda }

<!-- FOTOGRAFIA FINAL: substituir placeholder_pcb_caixa.svg pela fotografia e escrever a legenda definitiva. -->

![Espaço reservado para a fotografia da montagem completa](assets/imagens/placeholder_pcb_caixa.svg)

*Figura 14 – Colocar foto completa PCB + Caixa 3D.*
{: .legenda }

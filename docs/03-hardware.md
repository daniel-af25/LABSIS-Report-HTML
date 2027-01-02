### 3.1 Componentes

| Bloco | Componente | Função | Interface | Alimentação |
| :--- | :--- | :--- | :--- | :--- |
| Processamento | Arduino Nano V3 (ATmega328P [[6]](#ref-6), 16 MHz) | Aquisição, controlo e construção da mensagem JSON | — | 5 V |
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

Entre os componentes da Tabela 3, o Arduino Nano V3 (baseado no ATmega328P [[6]](#ref-6)) foi selecionado por ser o microcontrolador de referência da unidade curricular, permitir programação direta ao nível dos registos em C sem bibliotecas de abstração e disponibilizar todos os periféricos necessários (I²C, UART, ADC e Timer/PWM), além do cristal externo de 16 MHz e da ligação USB integrados num formato compacto para encaixe em *headers* na PCB. O microcontrolador é alimentado diretamente pelo pino de 5 V e o programa não recorre a qualquer função da biblioteca Arduino.

### 3.2 Sensores

Os sensores escolhidos cobrem três métodos de aquisição distintos: barramento digital I²C para os dados inerciais e luminosidade (MPU6050 e BH1750), comunicação série UART para as tramas GPS (NEO-6M) e leitura analógica direta no ADC para a temperatura e a tensão da bateria (LM35Z e célula Li-ion).

#### MPU6050: aceleração e velocidade angular

O MPU6050 integra um giroscópio e um acelerómetro MEMS de três eixos num único encapsulamento. A comunicação por I²C requer apenas dois fios (SDA e SCL), poupando pinos de I/O do microcontrolador. Além disso, o módulo suporta taxas internas até 8 kHz no giroscópio e 1 kHz no acelerómetro, o que permite (com o filtro digital a 20 Hz e leitura a 200 Hz no programa) calcular a média de cerca de 40 amostras antes de enviar cada trama JSON a 5 Hz para o ESP8266.

Foram selecionadas as escalas de **±8 g** (4096 LSB/g) e de **±1000 °/s** (32,8 LSB por °/s) [[10]](#ref-10). Em condução normal, as acelerações mantêm-se abaixo de 1 g; contudo, um impacto pode exceder 3 g, valor que se pretende detetar. O filtro passa-baixo interno foi configurado para cerca de 20 Hz, com o objetivo de atenuar as vibrações do motor e do pavimento.

As medições são convertidas para o referencial do automóvel: eixo **X** lateral (positivo para a direita), eixo **Y** longitudinal (positivo no sentido da marcha) e eixo **Z** vertical (positivo no sentido ascendente). Como o módulo é montado perpendicularmente à placa, estes correspondem, respetivamente, aos eixos +Y, +Z e +X do sensor. Na fronteira de calibração do simulador (`calibration.ts`, secção 5.8), estes valores são convertidos para a convenção **ISO 8855** (**X** longitudinal à frente, **Y** lateral à esquerda e **Z** vertical para cima).

#### NEO-6M: posição e velocidade

O NEO-6M é um padrão industrial acessível e de baixo consumo energético para telemetria móvel. Emite tramas padrão NMEA sobre UART em *baudrates* convencionais (9600 bps no arranque), suporta até 5 Hz via configuração UBX externa e disponibiliza um modelo dinâmico específico para automóveis, que considera a inércia do veículo na estimação da trajetória.

No arranque, o recetor inicia a 9600 bps com uma posição por segundo e, através de comandos UBX, é configurado para **5 Hz** (a frequência máxima do módulo) e para 115 200 bps. O fabricante indica uma precisão horizontal de 2,5 m [[11]](#ref-11).

#### BH1750: luminosidade

Este sensor digital de luminosidade foi selecionado por partilhar o mesmo barramento I²C do MPU6050 (sem consumir pinos adicionais do microcontrolador) e por fornecer diretamente o valor em lux, evitando a calibração não linear necessária num sensor resistivo analógico (LDR).

O valor em lux obtém-se dividindo por 1,2 a leitura de 16 bits. Cada medição em alta resolução tem uma duração máxima de 180 ms [[12]](#ref-12), pelo que o sensor é lido a cada 200 ms.

#### LM35Z: temperatura

O LM35Z é um sensor térmico analógico de precisão calibrado linearmente em graus Celsius (10 mV/°C) [[13]](#ref-13), o que permite a leitura direta da temperatura sem calibrações ou linearizações matemáticas complexas na conversão analógico-digital. Como a saída é de apenas 250 mV a 25 °C, recorre-se à **referência interna de 1,1 V** do microcontrolador de modo a obter a máxima resolução digital possível: 0,11 °C por passo (em vez de 0,49 °C com 5 V), permitindo medir até 110 °C. A exatidão é limitada pela tolerância dessa referência (1,0 a 1,2 V, ±9 %) [[6]](#ref-6), que não foi calibrada. Adicionalmente, o programa calcula a média entre o LM35Z e o sensor interno do silício do MPU6050 (sujeito a autoaquecimento da placa e proximidade do ESP8266), pelo que o valor reportado representa a **temperatura interna junto à placa/caixa**, e não a temperatura ambiente do habitáculo.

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

A Figura 7 representa a lei de controlo. A ventoinha é ativada aos 20 °C e desativada abaixo de 19 °C. Esta histerese evita comutações sucessivas em torno do limiar. No arranque, é aplicado um fator de ciclo de 100 % durante um ciclo de envio (100 a 250 ms), de modo a vencer a inércia do motor.

#### Comunicação sem fios, ecrã local e servidor

- **Módulo Wi-Fi ESP8266 (Wemos D1 mini):** atua como cliente de telemetria autónomo, capturando a trama JSON no pino RX (nível lógico de 3,3 V) e ligando-se a uma rede Wi-Fi para transmissão sem fios ao servidor, libertando o ATmega328P da gestão da rede.
- **Ecrã OLED SSD1306 (0,96"):** ecrã I²C de baixo consumo ligado ao ESP8266 que fornece diagnóstico imediato no habitáculo (Wi-Fi, MQTT, bateria, *fix* GPS, temperatura, velocidade e estado `REC ON/OFF`) sem depender de dispositivo externo.
- **MQTT, Mosquitto e Node-RED:** substituem a abordagem de pedidos HTTP POST para um servidor Flask/Django (Python) prevista na proposta inicial, garantindo menor latência e sobrecarga na transmissão contínua a 5 Hz e facilitando a criação do painel interativo na porta 1880, com configuração flexível dos indicadores a partir do JSON recebido.

### 3.4 Esquema elétrico

O esquema da placa construída (baseada no Arduino Nano V3) encontra-se na Figura 8, o esquema equivalente com o microcontrolador ATmega328P discreto e oscilador externo de 16 MHz na Figura 9, e os circuitos auxiliares são descritos na Tabela 5.

[![Esquema elétrico da PCB V3](assets/imagens/esquema_eletrico_v3.png)](assets/imagens/esquema_eletrico_v3.png)

*Figura 8 – Esquema elétrico da PCB V3 com Arduino Nano V3 (selecionar para ampliar). Também em [PDF](dados/esquema/esquema_eletrico_v3.pdf).*
{: .legenda }

[![Esquema elétrico com ATmega328P discreto e oscilador externo de 16 MHz](assets/imagens/esquema_eletrico_atmega328p.png)](assets/imagens/esquema_eletrico_atmega328p.png)

*Figura 9 – Esquema elétrico equivalente com ATmega328P-AU discreto e cristal de 16 MHz (selecionar para ampliar). Também em [PDF](dados/esquema/esquema_eletrico_atmega328p.pdf).*
{: .legenda }

| Circuito | Componentes | Descrição |
| :--- | :--- | :--- |
| Divisor da UART | R2 = 1 kΩ, R3 = 2 kΩ | Reduz os 5 V do ATmega328P para 5 × 2/3 = **3,33 V**, nível compatível com o ESP8266 e com o GPS |
| Botão | R9 = 10 kΩ, C10 = 100 nF | Botão normalmente fechado, com *pull-up*: em repouso é lido o nível 0 e, quando premido, o nível 1. O condensador atenua os ressaltos |
| *Reset* | R1 = 10 kΩ, SW1 | Mantém o pino a 5 V e permite a reinicialização da placa |
| Referência do ADC | C3 = 100 nF | Estabiliza a tensão de referência no pino AREF |
| Alimentação | C5 = 470 µF, C6 = 100 nF, D3, R8 = 1 kΩ | Os condensadores absorvem os picos de corrente do Wi-Fi e da ventoinha; R8 limita a corrente do LED D3 de presença de tensão |
| Filtro da bateria | R4 = 4,7 kΩ, C4 = 100 nF | Filtro RC na entrada analógica ADC1 (leitura da célula Li-ion) |
| Interruptor geral e LED 1 Hz | J8, R7 = 330 Ω, D2 | J8 liga ao interruptor deslizante externo (corte geral dos +5 V); R7 e D2 implementam o LED de estado a 1 Hz no pino D9 (PB1) |
| *Jumper* J5 | — | Isola o GPS do pino RX durante a programação por USB/UART, que utiliza o mesmo pino |
| Desacoplamento | C7, C8, C9 = 100 nF; R10 = 1 kΩ | Filtram a alimentação dos módulos e protegem a saída do LM35 |
| Expansão | J7 | Disponibiliza A2, A3, D2, D3 e o barramento I²C para sensores adicionais |
| Oscilador e desacoplamento do MCU (Fig. 9) | Y1 = 16 MHz; C1, C2 = 22 pF; C11, C12 = 100 nF | Relógio externo de quartzo ligado a XTAL1/XTAL2 (PB6/PB7) e desacoplamento local de VCC e AVCC na versão com ATmega328P discreto |
| Programação ICSP e UART/FTDI (Fig. 9) | J4 (2×3), J9 (1×6), C13 = 100 nF | Gravação de *fuses*/*bootloader* por SPI (J4) e programação série com *auto-reset* via DTR (J9 + C13) na versão discreta |

*Tabela 5 – Circuitos auxiliares do esquema.*
{: .legenda }

*Nota:* na anotação do esquema da versão V3 (Figura 8) figura a referência `Mauser 010-0221` para o interruptor geral; o interruptor efetivamente montado na caixa V2 (e indicado na Figura 9) é o `Mauser 010-1219`.

Na placa efetivamente construída e ensaiada em estrada (Figura 8), recorreu-se ao Arduino Nano V3, pelo que o cristal de 16 MHz e os dois condensadores de 22 pF aparecem assinalados como "DNP" (*do not populate*), uma vez que já se encontram integrados no módulo. De forma a cumprir integralmente o requisito de desenho do sistema mínimo do microcontrolador, a Figura 9 apresenta o esquema equivalente com o ATmega328P-AU (TQFP-32) discreto, onde o cristal Y1 e os condensadores C1 e C2 são ligados diretamente aos pinos PB6/XTAL1 e PB7/XTAL2, complementados pelo desacoplamento local (C11, C12) e pelos conectores de programação ICSP (J4) e UART/FTDI (J9 + C13), preservando exatamente o mesmo mapeamento de pinos e o mesmo programa em C.

### 3.5 Montagem 1: breadboard

A primeira montagem (Figura 10) permitiu validar individualmente os sensores, o controlo da ventoinha e o programa, e foi utilizada em todas as viagens anteriores a 28 de dezembro. O circuito corresponde ao da Figura 8, sem o sensor de luminosidade e o botão de viagem, integrados posteriormente.

![Montagem inicial em breadboard](assets/imagens/breadboard.jpg)

*Figura 10 – Protótipo inicial em breadboard com os sensores, ventoinha de 5 V, powerbank e OLED.*
{: .legenda }

A sua utilização em ambiente automóvel evidenciou a necessidade de uma solução mecanicamente mais robusta, com ligações permanentes e uma orientação fixa do acelerómetro.

### 3.6 Montagem 2: placa de circuito impresso (V3 e equivalente ATmega328P)

A PCB substitui a *breadboard* de prototipagem utilizada nos primeiros ensaios, integrando de forma robusta o hardware central e os componentes do sistema mínimo e diminuindo drasticamente o ruído elétrico e os maus contactos característicos de uma *breadboard*. A placa foi projetada no KiCad, com duas camadas, dimensões de 116 × 82 mm e planos de massa (GND) nas faces superior e inferior (Figura 11). As pistas têm 0,3 mm nos sinais, 0,5 mm nas alimentações e 0,65 mm na entrada de energia e na ventoinha. Os módulos são encaixados em *headers*, o que facilita a sua substituição. A antena do Wemos encontra-se sobre uma zona sem cobre (*keepout*), de modo a preservar a qualidade do sinal. A Figura 12 mostra a placa construída em utilização.

<div class="lado-a-lado" markdown="1">

![Pistas da face superior](assets/imagens/pcb_v3_cobre_superior.svg)

![Pistas da face inferior](assets/imagens/pcb_v3_cobre_inferior.svg)

![Vista 3D da face superior](assets/imagens/pcb_v3_topo.jpg)

![Vista 3D da face inferior](assets/imagens/pcb_v3_inferior.jpg)

</div>

*Figura 11 – Layout da PCB V3 (Arduino Nano V3): pistas e vista 3D da face superior (à esquerda) e da face inferior (à direita).*
{: .legenda }

![PCB V3 em funcionamento](assets/imagens/placa_em_uso.jpg)

*Figura 12 – PCB V3 montada em funcionamento, com OLED ativo e ventoinha de 5 V.*
{: .legenda }

Em correspondência direta com o esquema discreto da Figura 9, foi igualmente projetada e validada no KiCad (0 erros ERC, 0 violações DRC e 0 ligações em falta) a **PCB equivalente com o microcontrolador ATmega328P-AU (TQFP-32) discreto** (Figura 13). Todo o bloco mínimo do microcontrolador — `U1` (ATmega328P-AU), cristal `Y1` (16 MHz), condensadores de carga `C1`/`C2` (22 pF), desacoplamento `C11`/`C12` (100 nF), header `J4` (ICSP 2×3) e header `J9` (UART/FTDI 1×6) com condensador `C13` (100 nF) de *auto-reset* — foi acomodado exatamente na área anteriormente ocupada pelo Arduino Nano V3, mantendo inalteradas as dimensões externas (116 × 82 mm), os quatro furos M3 e a posição de todos os restantes módulos, garantindo compatibilidade direta com a mesma caixa impressa em 3D.

<div class="lado-a-lado" markdown="1">

![Pistas da face superior (ATmega328P discreto)](assets/imagens/pcb_atmega_cobre_superior.svg)

![Pistas da face inferior (ATmega328P discreto)](assets/imagens/pcb_atmega_cobre_inferior.svg)

![Vista 3D da face superior (ATmega328P discreto)](assets/imagens/pcb_atmega_topo.png)

![Vista 3D da face inferior (ATmega328P discreto)](assets/imagens/pcb_atmega_inferior.png)

</div>

*Figura 13 – Layout da PCB equivalente com ATmega328P-AU discreto (116 × 82 mm): pistas e vista 3D superior (esquerda) e inferior (direita).*
{: .legenda }

### 3.7 Caixa e montagem final

A alimentação é assegurada por uma **powerbank interna de 5 V** (*Urban Factory Juicee Max*, 5000 mAh), fonte de energia dedicada e fixada sob a PCB que alimenta a totalidade do circuito e a ventoinha, conferindo independência energética e autonomia. A **caixa impressa em 3D (versão V2)** (Figura 14 e Figura 15), com dimensões exteriores de **158,6 × 95,6 × 57,7 mm** (concebida em três peças encaixáveis compatíveis com a área de impressão de uma Bambu Lab A1 Mini), constitui uma estrutura fechada que garante a integridade física do sistema, organizando-o em dois pisos: a *powerbank* no piso inferior (com janela lateral direita de carregamento) e a PCB no piso superior, assente sobre um separador isolador e aparafusada a quatro pilares M3.

A tampa superior integra a grelha e os furos M3 para a ventoinha de 30 × 30 mm, as janelas para o ecrã OLED e para o sensor de luminosidade BH1750, ranhuras de exaustão térmica e a gravação identificativa do projeto. Nas paredes laterais da base foram incorporados:

- **Parede esquerda:** encaixe do botão de viagem (*Ninigi PS15BBK*, ligado a J6) e do interruptor deslizante geral ON/OFF (*Mauser 010-1219*, ligado a J8).
- **Parede frontal:** ranhura lateral de visualização do LED de 1 Hz (D2, soldado na PCB), janela de acesso à porta USB-C / interface série (J9 na versão discreta) e rasgo superior (fechado pela tampa) para passagem de cabos do conector de expansão J7.
- **Parede direita e traseira:** ranhura lateral para visualização do LED de alimentação (D3), ranhuras de saída de ar, passagem superior fechada pela tampa para o cabo coaxial RG-174 da antena GPS exterior (*Qoltec 57055*) e furo traseiro de Ø 6,7 mm opcional para conector SMA fêmea de painel.

A montagem completa é apresentada na Figura 16 e demonstrada em funcionamento no Vídeo 1.

[![Modelo 3D da caixa V2](assets/imagens/caixa_3d_v2.png)](assets/imagens/caixa_3d_v2.png)

*Figura 14 – Modelo 3D da caixa V2: base, separador da PCB e tampa gravada (selecionar para ampliar).*
{: .legenda }

[![Guia legendado das aberturas laterais da caixa V2](assets/imagens/caixa_3d_aberturas_v2.png)](assets/imagens/caixa_3d_aberturas_v2.png)

*Figura 15 – Aberturas laterais da caixa V2: controlos, ranhuras dos LEDs, USB-C, expansão J7, antena GPS e powerbank (selecionar para ampliar).*
{: .legenda }

<div class="lado-a-lado" markdown="1">

[![Piso inferior com a powerbank ligada e cablagem](assets/imagens/caixa_montagem_powerbank.jpg)](assets/imagens/caixa_montagem_powerbank.jpg)

[![Separador isolador perfurado instalado sobre a powerbank](assets/imagens/caixa_montagem_separador.jpg)](assets/imagens/caixa_montagem_separador.jpg)

[![Interior da caixa com PCB aparafusada](assets/imagens/caixa_montagem_interior.jpg)](assets/imagens/caixa_montagem_interior.jpg)

[![Caixa aberta com PCB montada, tampa com ventoinha de 30 × 30 mm e parafusos M3](assets/imagens/caixa_montagem_aberta_tampa.jpg)](assets/imagens/caixa_montagem_aberta_tampa.jpg)

[![Vista superior da caixa fechada em funcionamento](assets/imagens/caixa_montagem_topo.jpg)](assets/imagens/caixa_montagem_topo.jpg)

[![Parede frontal com LED 1 Hz aceso, USB-C e rasgo J7](assets/imagens/caixa_montagem_frente.jpg)](assets/imagens/caixa_montagem_frente.jpg)

[![Parede esquerda com botão PS15BBK e interruptor geral](assets/imagens/caixa_montagem_esquerda.jpg)](assets/imagens/caixa_montagem_esquerda.jpg)

[![Parede traseira com LED PWR verde aceso, furo SMA e exaustão](assets/imagens/caixa_montagem_traseira.jpg)](assets/imagens/caixa_montagem_traseira.jpg)

[![Perspetiva exterior da parede direita com saída da antena GPS e janela da powerbank](assets/imagens/caixa_montagem_direita.jpg)](assets/imagens/caixa_montagem_direita.jpg)

[![Acesso exterior às portas USB-A e USB-C da powerbank](assets/imagens/caixa_montagem_usb_powerbank.jpg)](assets/imagens/caixa_montagem_usb_powerbank.jpg)

</div>

*Figura 16 – Montagem final na caixa 3D (selecionar para ampliar): powerbank e separador perfurado; PCB aparafusada e tampa com ventoinha; vista superior fechada; as quatro paredes laterais (LEDs, controlos, USB-C e antena GPS) e acesso USB da powerbank.*
{: .legenda }

<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/caixa_3d_demo.jpg" src="assets/videos/caixa_3d_demo.mp4"></video>
<figcaption>Vídeo 1 – Caixa 3D final: arranque aberta (interruptor, LEDs e OLED) e inspeção exterior completa (tampa gravada, ranhuras dos LEDs, antena GPS e janela da powerbank).</figcaption>
</figure>

**Orçamento teórico de potência e autonomia.** A Tabela 6 reúne os consumos típicos e de pico a 5 V retirados das *datasheets* dos módulos (não tendo sido efetuada medição contínua em bancada). Considerando cerca de 3100 a 3400 mAh úteis a 5 V na *powerbank* de 5000 mAh (3,7 V nominal e ~85 % de rendimento do conversor *boost*), estima-se uma autonomia teórica entre **9 e 15 horas** em operação contínua, consoante o ciclo da ventoinha.

| Bloco / módulo | Corrente típica (mA) | Pico estimado (mA) |
| :--- | ---: | ---: |
| Arduino Nano V3 (ATmega328P @ 16 MHz + LEDs) | 20 – 25 | 30 |
| MPU6050 (GY-521, ativo) | 3,9 | 4 |
| BH1750 (GY-302, contínuo) | 0,12 | 0,2 |
| GPS u-blox NEO-6M (5 Hz) | 45 | 67 |
| LM35Z | < 0,1 | 0,1 |
| Wemos D1 mini (ESP8266, Wi-Fi ativo) | 75 | 200 |
| Ecrã OLED SSD1306 (0,96") | 15 – 20 | 25 |
| Ventoinha DC 5 V (30 × 30 mm, 0–100 %) | 0 – 150 | 150 |
| **Total (sem ventoinha / com ventoinha a 100 %)** | **~160 – 185 / ~250 – 335** | **~476** |

*Tabela 6 – Estimativa teórica de consumo por bloco (valores de datasheet a 5 V).*
{: .legenda }

### 3.1 Componentes

| Bloco | Componente | Função | Interface | Alimentação |
| :--- | :--- | :--- | :--- | :--- |
| Processamento | Arduino Nano V3 (ATmega328P [[9]](#ref-9), 16 MHz) | Aquisição, controlo e construção do JSON | — | 5 V |
| Sensor | MPU6050 [[10]](#ref-10), módulo GY-521 | Aceleração e rotação em 3 eixos | I²C, 0x68 | 5 V (regulador no módulo) |
| Sensor | u-blox NEO-6M [[11]](#ref-11), com antena externa | Posição, velocidade, rumo e hora | UART | 5 V (regulador no módulo) |
| Sensor | BH1750 [[12]](#ref-12), módulo GY-302 | Luminosidade | I²C, 0x23 | 5 V (regulador no módulo) |
| Sensor | LM35Z [[13]](#ref-13) | Temperatura | Analógica | 5 V |
| Atuador | Ventoinha DC de 5 V, 30 × 30 mm | Arrefecimento | PWM | 5 V |
| Potência | MOSFET IRLZ44N [[14]](#ref-14) e díodo 1N4007 | Comutação da ventoinha | *Gate* a 5 V | — |
| Comunicação | Wemos D1 mini (ESP8266 [[15]](#ref-15)) | Ligação Wi-Fi e MQTT | UART | 5 V, lógica a 3,3 V |
| Interface | OLED de 0,96" (SSD1306 [[16]](#ref-16)) | Estado do sistema | I²C, 0x3C | 3,3 V |
| Interface | Botão e LED | Início e fim da viagem, sinal de vida | GPIO | 5 V |
| Energia | *Powerbank* de 5 V | Alimentação autónoma | — | — |

*Tabela 4 – Componentes principais.*
{: .legenda }

O Arduino Nano é usado apenas como suporte do ATmega328P: traz o cristal de 16 MHz, o regulador e a ligação USB. O programa não usa nenhuma função da biblioteca Arduino.

### 3.2 Sensores

#### MPU6050: aceleração e rotação

Escolhemos a escala de **±8 g** (4096 LSB/g) e de **±1000 °/s** (32,8 LSB por °/s) [[10]](#ref-10). Na condução normal as acelerações ficam abaixo de 1 g, mas um impacto pode ultrapassar 3 g, que é o que queremos detetar. O filtro passa-baixo interno está configurado para cerca de 20 Hz, para atenuar as vibrações do motor e da estrada.

Os eixos do sensor são convertidos para os eixos do automóvel: **X** lateral (positivo para a direita), **Y** longitudinal (positivo para a frente) e **Z** vertical (positivo para cima).

#### NEO-6M: posição e velocidade

O recetor arranca a 9600 bps com uma posição por segundo. Por comandos UBX, passamo-lo para **5 Hz**, que é o máximo do módulo, e para 115 200 bps. A precisão horizontal indicada pelo fabricante é de 2,5 m [[11]](#ref-11).

#### BH1750: luminosidade

O valor em lux obtém-se dividindo a leitura de 16 bits por 1,2. Cada medição em alta resolução demora até 180 ms [[12]](#ref-12), por isso lemos o sensor de 200 em 200 ms.

#### LM35Z: temperatura

O LM35 dá 10 mV por °C [[13]](#ref-13). A 25 °C a saída é de apenas 250 mV, pelo que usamos a **referência interna de 1,1 V** do ADC em vez dos 5 V:

| Referência | Tensão por passo do ADC | Resolução em temperatura | Máximo |
| :--- | :---: | :---: | :---: |
| 5 V | 4,88 mV | 0,49 °C | — |
| **1,1 V (usada)** | **1,07 mV** | **0,11 °C** | 110 °C |

*Tabela 5 – Efeito da referência do ADC na leitura do LM35.*
{: .legenda }

#### Bateria

A tensão da célula de iões de lítio (3,0 a 4,2 V) é inferior aos 5 V da referência, por isso liga diretamente ao ADC1, com um filtro RC de 4,7 kΩ e 100 nF. O programa soma 190 mV para compensar a queda de tensão em carga e converte o resultado em quatro níveis:

| Tensão corrigida | < 3,3 V | 3,3 a 3,6 V | 3,6 a 3,9 V | ≥ 3,9 V |
| :--- | :---: | :---: | :---: | :---: |
| **Nível** | 25 % | 50 % | 75 % | 100 % |

*Tabela 6 – Níveis da bateria.*
{: .legenda }

### 3.3 Atuador

A ventoinha é comandada pelo MOSFET IRLZ44N, do tipo *logic-level*: com 5 V na porta, a resistência em condução é no máximo de 25 mΩ [[14]](#ref-14), e não precisa de dissipador. A resistência de 220 Ω limita a corrente de carga da porta e a de 10 kΩ garante que a ventoinha fica desligada enquanto o microcontrolador arranca.

![Fator de ciclo da ventoinha em função da temperatura](assets/graficos/ventoinha_pwm.svg)

*Figura 7 – Fator de ciclo da ventoinha em função da temperatura (valores calculados a partir do programa).*
{: .legenda }

A ventoinha liga aos 20 °C e só desliga abaixo de 19 °C. Esta diferença (histerese) evita que esteja sempre a ligar e a desligar. No arranque recebe 100 % durante 200 ms, para vencer a inércia.

### 3.4 Esquema elétrico

[![Esquema elétrico da PCB V3](assets/imagens/esquema_eletrico_v3.png)](assets/imagens/esquema_eletrico_v3.png)

*Figura 8 – Esquema elétrico da versão V3 (clicar para ampliar). Também disponível em [PDF](dados/esquema/esquema_eletrico_v3.pdf).*
{: .legenda }

| Circuito | Componentes | Explicação |
| :--- | :--- | :--- |
| Divisor da UART | R2 = 1 kΩ, R3 = 2 kΩ | Reduz os 5 V do ATmega328P para 5 × 2/3 = **3,33 V**, o nível aceite pelo ESP8266 e pelo GPS |
| Botão | R9 = 10 kΩ, C10 = 100 nF | Botão normalmente fechado com *pull-up*: solto lê 0, premido lê 1. O condensador atenua os ressaltos |
| *Reset* | R1 = 10 kΩ, SW1 | Mantém o pino a 5 V e permite reiniciar a placa |
| Referência do ADC | C3 = 100 nF | Estabiliza a tensão de referência no pino AREF |
| Alimentação | C5 = 470 µF, C6 = 100 nF, D3 | Absorvem os picos de corrente do Wi-Fi e da ventoinha. O LED indica que há energia |
| *Jumper* J5 | — | Desliga o GPS do pino RX enquanto se programa o Nano por USB, que usa o mesmo pino |
| Expansão | J7 | Deixa livres A2, A3, D2, D3 e o I²C para sensores futuros |

*Tabela 7 – Circuitos auxiliares do esquema.*
{: .legenda }

O cristal e os dois condensadores que aparecem no esquema como "DNP" (*do not populate*) representam o circuito de relógio do ATmega328P. Não são montados, porque já existem no Arduino Nano.

### 3.5 Montagem 1: breadboard

A primeira montagem serviu para validar cada sensor e o programa. As ligações ao microcontrolador são as da Tabela 2 e os sensores são do mesmo tipo dos da PCB, alimentados a 5 V. Foi com ela que gravámos todas as viagens anteriores a 28 de dezembro.

<!-- FOTOGRAFIA DA BREADBOARD: colocar o ficheiro em docs/assets/imagens/ e acrescentar aqui a imagem e a legenda. -->

A breadboard permitiu alterar o circuito rapidamente, mas mostrou limites para o uso no automóvel: os fios soltam-se com a vibração, os contactos introduzem ruído e o conjunto é difícil de fixar numa posição conhecida, o que é essencial para o acelerómetro.

### 3.6 Montagem 2: placa de circuito impresso (V3)

Desenhámos a PCB no KiCad, com duas camadas, 116 × 82 mm e um plano de massa na face inferior. Os módulos encaixam em *headers*, para poderem ser trocados. A antena do Wemos fica numa zona sem cobre, para não perder sinal.

<div class="lado-a-lado" markdown="1">

![Vista superior da PCB](assets/imagens/pcb_v3_topo.jpg)

![Vista inferior da PCB](assets/imagens/pcb_v3_inferior.jpg)

</div>

*Figura 9 – Layout da PCB V3: face superior e face inferior.*
{: .legenda }

![Vista 3D da PCB](assets/imagens/pcb_v3_3d.jpg)

*Figura 10 – Vista 3D da PCB V3, gerada no KiCad.*
{: .legenda }

![PCB V3 montada e ligada](assets/imagens/placa_em_uso.jpg)

*Figura 11 – PCB V3 montada e em funcionamento, a 28 de dezembro. O ecrã mostra o GPS com posição válida, a gravação ativa e a temperatura. O MPU6050 está montado na vertical, ao centro. Neste ensaio, o MOSFET e os conectores do botão, da ventoinha e da bateria ainda não estavam ocupados: a viagem foi iniciada no painel.*
{: .legenda }

<!-- OUTRAS FOTOGRAFIAS DA PCB E DA CAIXA: colocar aqui. -->

### 3.7 Comparação entre as duas montagens

| Aspeto | Breadboard | PCB V3 |
| :--- | :--- | :--- |
| Utilização | Desenvolvimento e viagens até novembro | Viagens de 28 de dezembro |
| Ligações | Fios amovíveis, sensíveis à vibração | Pistas soldadas e módulos em *headers* |
| Massa | Calhas da breadboard | Plano de massa |
| Sensor de luminosidade | Ainda não era gravado | Integrado |
| Início da viagem | No painel | No painel ou no botão da placa |
| Ecrã | OLED ligado por fios | OLED com lugar próprio na placa (na Figura 11 ainda está ligado por fios) |
| Expansão | Livre | *Header* J7 com 4 pinos livres e I²C |
| Alterações ao circuito | Imediatas | Exigem uma nova placa |

*Tabela 8 – Comparação das duas montagens. A comparação dos dados gravados com cada uma está na [secção 5.5](#breadboard-pcb).*
{: .legenda }

### 3.8 Caixa

A caixa foi desenhada para impressão 3D e já está impressa. Tem dois pisos, com a *powerbank* em baixo e a PCB em cima, aparafusada a quatro pilares M3.

![Modelo 3D da caixa](assets/imagens/caixa_3d.jpg)

*Figura 12 – Modelo 3D da caixa: base, separador da PCB e tampa, com aberturas para o ecrã, o sensor de luz, a ventoinha e os LEDs.*
{: .legenda }

As viagens apresentadas neste relatório foram feitas **ainda sem a caixa**, com a placa num suporte provisório. Essa opção teve consequências nos dados, que explicamos na [secção 5.3](#correcao-dados).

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

*Tabela 4 – Componentes principais.*
{: .legenda }

O Arduino Nano é utilizado exclusivamente como suporte do ATmega328P, uma vez que integra o cristal de 16 MHz, o regulador de tensão e a ligação USB. O programa não recorre a qualquer função da biblioteca Arduino.

### 3.2 Sensores

#### MPU6050: aceleração e velocidade angular

O MPU6050 integra um acelerómetro e um giroscópio de três eixos num único encapsulamento. Foram selecionadas as escalas de **±8 g** (4096 LSB/g) e de **±1000 °/s** (32,8 LSB por °/s) [[10]](#ref-10). Em condução normal, as acelerações mantêm-se abaixo de 1 g; contudo, um impacto pode exceder 3 g, valor que se pretende detetar. O filtro passa-baixo interno foi configurado para cerca de 20 Hz, com o objetivo de atenuar as vibrações do motor e do pavimento.

As medições são convertidas para o referencial do automóvel: eixo **X** lateral (positivo para a direita), eixo **Y** longitudinal (positivo no sentido da marcha) e eixo **Z** vertical (positivo no sentido ascendente).

#### NEO-6M: posição e velocidade

O recetor inicia o funcionamento a 9600 bps, com uma posição por segundo. Através de comandos UBX, é configurado para **5 Hz**, a frequência máxima do módulo, e para 115 200 bps. O fabricante indica uma precisão horizontal de 2,5 m [[11]](#ref-11).

#### BH1750: luminosidade

O valor em lux obtém-se dividindo por 1,2 a leitura de 16 bits. Cada medição em alta resolução tem uma duração máxima de 180 ms [[12]](#ref-12), pelo que o sensor é lido a cada 200 ms.

#### LM35Z: temperatura

O LM35 apresenta uma sensibilidade de 10 mV/°C [[13]](#ref-13). A 25 °C, a tensão de saída é de apenas 250 mV, razão pela qual se optou pela **referência interna de 1,1 V** do ADC, em detrimento dos 5 V:

| Referência | Tensão por passo do ADC | Resolução em temperatura | Máximo |
| :--- | :---: | :---: | :---: |
| 5 V | 4,88 mV | 0,49 °C | — |
| **1,1 V (adotada)** | **1,07 mV** | **0,11 °C** | 110 °C |

*Tabela 5 – Efeito da tensão de referência do ADC na leitura do LM35.*
{: .legenda }

#### Bateria

A tensão da célula de iões de lítio (3,0 a 4,2 V) é inferior à referência de 5 V, o que permite a ligação direta ao canal ADC1, através de um filtro RC de 4,7 kΩ e 100 nF. O programa adiciona 190 mV ao valor lido, para compensar a queda de tensão em carga, e converte o resultado em quatro níveis:

| Tensão corrigida | < 3,3 V | 3,3 a 3,6 V | 3,6 a 3,9 V | ≥ 3,9 V |
| :--- | :---: | :---: | :---: | :---: |
| **Nível** | 25 % | 50 % | 75 % | 100 % |

*Tabela 6 – Níveis da bateria.*
{: .legenda }

### 3.3 Atuador

A ventoinha é comandada pelo MOSFET IRLZ44N, do tipo *logic-level*. Com 5 V aplicados à porta, a sua resistência em condução é, no máximo, de 25 mΩ [[14]](#ref-14), o que dispensa a utilização de dissipador. A resistência de 220 Ω limita a corrente de carga da porta e a resistência de 10 kΩ assegura que a ventoinha permanece desligada durante o arranque do microcontrolador.

![Fator de ciclo da ventoinha em função da temperatura](assets/graficos/ventoinha_pwm.svg)

*Figura 7 – Fator de ciclo da ventoinha em função da temperatura, definido no programa.*
{: .legenda }

A ventoinha é ativada aos 20 °C e desativada abaixo de 19 °C. Esta histerese evita comutações sucessivas em torno do limiar. No arranque, é aplicado um fator de ciclo de 100 % durante 200 ms, de modo a vencer a inércia do motor.

### 3.4 Esquema elétrico

[![Esquema elétrico da PCB V3](assets/imagens/esquema_eletrico_v3.png)](assets/imagens/esquema_eletrico_v3.png)

*Figura 8 – Esquema elétrico da versão V3 (selecionar para ampliar). Disponível também em [PDF](dados/esquema/esquema_eletrico_v3.pdf).*
{: .legenda }

| Circuito | Componentes | Descrição |
| :--- | :--- | :--- |
| Divisor da UART | R2 = 1 kΩ, R3 = 2 kΩ | Reduz os 5 V do ATmega328P para 5 × 2/3 = **3,33 V**, nível compatível com o ESP8266 e com o GPS |
| Botão | R9 = 10 kΩ, C10 = 100 nF | Botão normalmente fechado, com *pull-up*: em repouso é lido o nível 0 e, quando premido, o nível 1. O condensador atenua os ressaltos |
| *Reset* | R1 = 10 kΩ, SW1 | Mantém o pino a 5 V e permite a reinicialização da placa |
| Referência do ADC | C3 = 100 nF | Estabiliza a tensão de referência no pino AREF |
| Alimentação | C5 = 470 µF, C6 = 100 nF, D3 | Os condensadores absorvem os picos de corrente do Wi-Fi e da ventoinha; o LED sinaliza a presença de tensão |
| *Jumper* J5 | — | Isola o GPS do pino RX durante a programação do Nano por USB, que utiliza o mesmo pino |
| Expansão | J7 | Disponibiliza A2, A3, D2, D3 e o barramento I²C para sensores adicionais |

*Tabela 7 – Circuitos auxiliares do esquema.*
{: .legenda }

O cristal e os dois condensadores assinalados no esquema como "DNP" (*do not populate*) representam o circuito de relógio do ATmega328P. Estes componentes não são montados, uma vez que já se encontram integrados no Arduino Nano.

### 3.5 Montagem 1: breadboard

A primeira montagem, em breadboard, permitiu validar individualmente cada sensor, o controlo da ventoinha e o programa. As ligações ao microcontrolador são as indicadas na Tabela 2. Com esta montagem foram registadas todas as viagens anteriores a 28 de dezembro.

<!-- FOTOGRAFIA DA BREADBOARD: colocar o ficheiro em docs/assets/imagens/ e acrescentar aqui a imagem e a legenda. -->

A sua utilização em ambiente automóvel evidenciou a necessidade de uma solução mecanicamente mais robusta, com ligações permanentes e uma orientação fixa do acelerómetro.

### 3.6 Montagem 2: placa de circuito impresso (V3)

A PCB foi projetada no KiCad, com duas camadas, dimensões de 116 × 82 mm e um plano de massa na face inferior. Os módulos são encaixados em *headers*, o que facilita a sua substituição. A antena do Wemos encontra-se sobre uma zona sem cobre, de modo a preservar a qualidade do sinal.

<div class="lado-a-lado" markdown="1">

![Vista superior da PCB](assets/imagens/pcb_v3_topo.jpg)

![Vista inferior da PCB](assets/imagens/pcb_v3_inferior.jpg)

</div>

*Figura 9 – Layout da PCB V3: face superior e face inferior.*
{: .legenda }

![PCB V3 em funcionamento](assets/imagens/placa_em_uso.jpg)

*Figura 10 – PCB V3 em funcionamento durante os ensaios em estrada de 28 de dezembro, antes da montagem final na caixa. O ecrã indica posição GPS válida, gravação ativa e temperatura.*
{: .legenda }

### 3.7 Caixa e montagem final

A caixa foi projetada para impressão 3D e organiza o sistema em dois pisos: a *powerbank* no piso inferior e a PCB no piso superior, aparafusada a quatro pilares M3. A tampa inclui aberturas para o ecrã, o sensor de luminosidade, a ventoinha e os LEDs.

![Modelo 3D da caixa](assets/imagens/caixa_3d.jpg)

*Figura 11 – Modelo 3D da caixa: base, separador da PCB e tampa.*
{: .legenda }

<!-- FOTOGRAFIA FINAL: substituir placeholder_pcb_caixa.svg pela fotografia e escrever a legenda definitiva. -->

![Espaço reservado para a fotografia da montagem completa](assets/imagens/placeholder_pcb_caixa.svg)

*Figura 12 – Colocar foto completa PCB + Caixa 3D.*
{: .legenda }

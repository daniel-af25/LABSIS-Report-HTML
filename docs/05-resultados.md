### 5.1 Demonstração do sistema

<div class="tres" markdown="1">
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/dashboard_curvas.jpg" src="assets/videos/dashboard_curvas.mp4"></video>
<figcaption>Vídeo 1 – Painel em zona de curvas, com classificação da manobra e cálculo do raio.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/dashboard_autoestrada.jpg" src="assets/videos/dashboard_autoestrada.mp4"></video>
<figcaption>Vídeo 2 – Painel em autoestrada, com seguimento do automóvel no mapa.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/placa_em_viagem.jpg" src="assets/videos/placa_em_viagem.mp4"></video>
<figcaption>Vídeo 3 – PCB V3 em funcionamento durante a viagem. O LED branco pisca a 1 Hz.</figcaption>
</figure>
</div>

Os vídeos foram registados a 28 de dezembro e apresentam os dados em tempo real, anteriores à correção descrita na secção 5.4. Mapa: © OpenStreetMap contributors.

### 5.2 Ensaios realizados

| Ensaio | Procedimento | Resultado |
| :--- | :--- | :--- |
| Sensores e comunicação | Cinco viagens em estrada, com transmissão a 5 Hz | Cerca de 104 km e 2 h 17 min de dados registados |
| Ventoinha e MOSFET | Acionamento da ventoinha ligada à PCB, comandada por PWM | Funcionamento verificado |
| Botão de viagem | Início e fim de uma viagem a partir do botão ligado à PCB | Funcionamento verificado |
| Leitura da bateria | Medição do nível através do conector J3 da PCB | Funcionamento verificado |
| Montagem final | Funcionamento do sistema completo no interior da caixa 3D | Funcionamento verificado |
| Lógica do programa | Testes em computador: conversões, somas de controlo e recuperação do GPS | Todos os testes concluídos com sucesso |
| Cadência de envio | Simulação do GPS a 5 Hz, com atrasos, com perda de uma trama e desligado | Intervalos entre 117 e 250 ms |
| Dimensão da mensagem | Pior caso de todos os campos | 368 caracteres, 31 ms de transmissão |

*Tabela 11 – Ensaios realizados.*
{: .legenda }

### 5.3 Viagens em estrada

| Viagem | Montagem | Automóvel | Duração | Distância | Amostras | Vel. máxima | Pontuação (intervalo) | Incidentes |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :---: | ---: |
| 7/11 | Breadboard | Toyota Yaris | 40 min 29 s | 26,7 km | 12 119 | 85,1 km/h | 93 (86 a 100) | 8 |
| 17/11, 17h21 | Breadboard | Audi A3 | 18 min 10 s | 5,5 km | 5421 | 58,5 km/h | 100 (97 a 100) | 0 |
| 17/11, 17h52 | Breadboard | Audi A3 | 12 min 15 s | 2,4 km | 3667 | 39,6 km/h | 100 (98 a 100) | 0 |
| 28/12, ida | PCB V3 | Audi A3 | 36 min 3 s | 36,1 km | 9779 | 132,0 km/h | 99 (95 a 100) | 1 |
| 28/12, volta | PCB V3 | Audi A3 | 29 min 56 s | 33,1 km | 7949 | 116,9 km/h | 100 (98 a 100) | 0 |

*Tabela 12 – Viagens realizadas. As de 28 de dezembro utilizaram a versão 15 do programa e correspondem aos dados corrigidos (secção 5.4).*
{: .legenda }

As viagens de 7 de novembro e de 28 de dezembro (volta) foram registadas em duas partes, posteriormente reunidas. Na volta, os 9 min 25 s em que a placa foi segurada à mão são contabilizados na distância e no mapa, mas não na pontuação.

<div class="lado-a-lado" markdown="1">

![Velocidade na ida](assets/graficos/velocidade_ida.svg)

![Velocidade na volta](assets/graficos/velocidade_volta.svg)

</div>

*Figura 25 – Velocidade medida pelo GPS a 28 de dezembro. As interrupções da linha correspondem a falhas de gravação.*
{: .legenda }

**Resposta da pontuação ao estilo de condução.** A viagem de 7 de novembro, realizada com um automóvel de menor potência, apresentou uma condução mais dinâmica. O sistema detetou oito incidentes: três em curva, dois em aceleração, um combinado e dois assinalados pelo critério de derrapagem. A pontuação foi de 93, inferior à das restantes viagens (99 e 100), nas quais foi registado, no máximo, um incidente. Os limites do Yaris (0,42 g em curva, 0,33 g em aceleração e 0,47 g em travagem) foram calculados sem a massa dos ocupantes, por não ter sido registada.

![Viagem de 7 de novembro](assets/graficos/viagem_0711.svg)

*Figura 26 – Viagem de 7 de novembro: diagrama G-G e pontuação por área.*
{: .legenda }

![Diagrama G-G](assets/graficos/diagrama_gg.svg)

*Figura 27 – Diagramas G-G das viagens de 28 de dezembro. O único ponto fora do limite corresponde a uma curva apertada a 20 km/h, com 0,48 g laterais.*
{: .legenda }

### 5.4 Correção dos dados de 28 de dezembro {: #correcao-dados }

Nos ensaios de 28 de dezembro, a placa foi instalada num suporte provisório, em posição invertida e com folga mecânica. Os dados foram, por isso, corrigidos posteriormente por software:

1. **Orientação:** inversão do sinal dos eixos X e Y, correspondente à rotação de 180° da placa em torno do eixo vertical.
2. **Inclinação:** remoção da inclinação do suporte, variável ao longo da viagem, e do desvio vertical do sensor.
3. **Interrupções do GPS:** estimativa da posição e da velocidade durante 31 s na ida e 24 s na volta. Estes valores estão identificados nos dados.

A validação da orientação baseou-se na relação a = v × ω, que permite calcular a aceleração lateral a partir da velocidade (GPS) e da velocidade angular (giroscópio), de forma independente do acelerómetro.

![Aceleração lateral medida e esperada](assets/graficos/correcao_orientacao.svg)

*Figura 28 – Aceleração lateral medida e esperada na ida, antes e depois da correção.*
{: .legenda }

Antes da correção, os dois valores variavam em sentidos opostos (r = −0,72); após a correção, passaram a ser concordantes (r = 0,89). O efeito na pontuação é significativo: com os dados originais, a viagem de ida obteria 74 pontos (68 a 82), devido a falsas derrapagens resultantes da contradição entre os sinais, e com os dados corrigidos obtém 99. Os registos originais foram preservados e estão disponíveis na Tabela 14.

A estimativa sem GPS foi avaliada ocultando troços de posição conhecida: para interrupções de 30 s, o erro típico foi de 4 m na posição e de 1,2 km/h na velocidade. Este valor refere-se ao método aplicado na ida; na volta, a estimativa utilizou apenas as posições anterior e posterior à interrupção.

### 5.5 Comparação entre a breadboard e a PCB {: #breadboard-pcb }

| Parâmetro | Breadboard (novembro) | PCB V3 (28/12) |
| :--- | :---: | :---: |
| Ligações | Fios amovíveis | Pistas soldadas e módulos em *headers* |
| Início da viagem | Painel | Painel ou botão da placa |
| Sensor de luminosidade | Não registado | Registado em todas as amostras |
| Amostras registadas, face às esperadas | 99,5 % a 99,8 % | 90,4 % (ida) e 88,5 % (volta) |
| Falhas superiores a 1 s | 0, 1 e 0 | 67 (ida) e 70 (volta) |
| Aceleração total com o automóvel parado (ideal: 1 g) | 0,97 g a 0,99 g | 1,07 g |

*Tabela 13 – Comparação entre as duas montagens.*
{: .legenda }

A PCB proporcionou uma montagem mais robusta e a integração de todos os sensores numa única placa. As viagens de 28 de dezembro apresentam, contudo, mais falhas de gravação, com uma perda de cerca de 10 % do tempo. Uma vez que decorreram em percursos distintos, maioritariamente em autoestrada, a causa mais provável é a interrupção da ligação móvel entre o automóvel e o servidor.

### 5.6 Relatórios de viagem

Os relatórios seguintes foram gerados automaticamente pelo sistema. Cada página pode ser ampliada.

<details markdown="1" open>
<summary>Viagem de 7/11 (breadboard, Toyota Yaris): 93 pontos</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 7/11 (breadboard, Toyota Yaris)](assets/debriefs/2026-11-07_1.jpg)](assets/debriefs/2026-11-07_1.jpg)

[![Página 2 do relatório da viagem de 7/11 (breadboard, Toyota Yaris)](assets/debriefs/2026-11-07_2.jpg)](assets/debriefs/2026-11-07_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-11-07.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-11-07.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 17/11, 17h21 (breadboard, Audi A3): 100 pontos</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 17/11, 17h21 (breadboard, Audi A3)](assets/debriefs/2026-11-17_17h21_1.jpg)](assets/debriefs/2026-11-17_17h21_1.jpg)

[![Página 2 do relatório da viagem de 17/11, 17h21 (breadboard, Audi A3)](assets/debriefs/2026-11-17_17h21_2.jpg)](assets/debriefs/2026-11-17_17h21_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-11-17_17h21.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-11-17_17h21.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 17/11, 17h52 (breadboard, Audi A3): 100 pontos</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 17/11, 17h52 (breadboard, Audi A3)](assets/debriefs/2026-11-17_17h52_1.jpg)](assets/debriefs/2026-11-17_17h52_1.jpg)

[![Página 2 do relatório da viagem de 17/11, 17h52 (breadboard, Audi A3)](assets/debriefs/2026-11-17_17h52_2.jpg)](assets/debriefs/2026-11-17_17h52_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-11-17_17h52.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-11-17_17h52.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 28/12, ida (PCB V3, Audi A3): 99 pontos</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 28/12, ida (PCB V3, Audi A3)](assets/debriefs/2026-12-28_ida_1.jpg)](assets/debriefs/2026-12-28_ida_1.jpg)

[![Página 2 do relatório da viagem de 28/12, ida (PCB V3, Audi A3)](assets/debriefs/2026-12-28_ida_2.jpg)](assets/debriefs/2026-12-28_ida_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-12-28_ida.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-12-28_ida.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 28/12, volta (PCB V3, Audi A3): 100 pontos</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 28/12, volta (PCB V3, Audi A3)](assets/debriefs/2026-12-28_volta_1.jpg)](assets/debriefs/2026-12-28_volta_1.jpg)

[![Página 2 do relatório da viagem de 28/12, volta (PCB V3, Audi A3)](assets/debriefs/2026-12-28_volta_2.jpg)](assets/debriefs/2026-12-28_volta_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-12-28_volta.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-12-28_volta.csv)
{: .ficheiros }

</details>

*Figura 29 – Relatórios de viagem gerados pelo sistema. Mapa: © OpenStreetMap contributors.*
{: .legenda }

### 5.7 Alertas e envio por email

<div class="lado-a-lado" markdown="1">

![Email de alerta de acidente](assets/imagens/email_alerta.png)

![Email com o relatório da viagem](assets/imagens/email_relatorio.png)

</div>

*Figura 30 – Mensagens enviadas automaticamente: alerta de impacto e relatório de viagem. Os endereços e a localização foram ocultados.*
{: .legenda }

O alerta foi recebido durante uma viagem de 28 de outubro e comprova o funcionamento de toda a cadeia, desde o sensor até ao email. Tratou-se de um falso alarme, originado por leituras isoladas sem significado físico, que não voltaram a ocorrer nas viagens apresentadas neste relatório.

### 5.8 Dados disponíveis

| Ficheiros CSV | Conteúdo |
| :--- | :--- |
| [7/11](dados/csv/viagem_2026-11-07.csv), [17/11 (17h21)](dados/csv/viagem_2026-11-17_17h21.csv), [17/11 (17h52)](dados/csv/viagem_2026-11-17_17h52.csv) | Viagens com a breadboard |
| [28/12 (ida)](dados/csv/viagem_2026-12-28_ida.csv), [28/12 (volta)](dados/csv/viagem_2026-12-28_volta.csv) | Viagens com a PCB, corrigidas |
| [Ida](dados/csv/original_2026-12-28_ida.csv), volta [parte 1](dados/csv/original_2026-12-28_volta_parte1.csv) e [parte 2](dados/csv/original_2026-12-28_volta_parte2.csv) | Viagens de 28/12 tal como foram registadas |
| [Descrição das colunas](dados/LEIA-ME.txt) | Significado e unidades de cada campo |

*Tabela 14 – Ficheiros de dados. Por motivos de privacidade, a posição foi omitida nas proximidades de cada partida e chegada.*
{: .legenda }

Como complemento, fora do âmbito da unidade curricular, foi desenvolvido um [simulador web](https://daniel-af25.github.io/telemetry-sim/) [[20]](#ref-20) que reproduz as viagens em 3D a partir destes ficheiros.

![Simulador](assets/imagens/simulador.jpg)

*Figura 31 – Simulador com uma viagem de exemplo, fictícia, no Autódromo do Algarve. Mapa: © OpenStreetMap contributors, © CARTO.*
{: .legenda }

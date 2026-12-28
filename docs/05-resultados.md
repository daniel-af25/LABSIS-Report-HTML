Nesta secção distinguimos sempre três tipos de valores: **medidos** pela placa, **calculados** a partir deles e **estimados** onde faltaram medições.

### 5.1 Demonstração

<div class="lado-a-lado" markdown="1">
<figure>
<video controls muted playsinline preload="metadata" src="assets/videos/dashboard_curvas.mp4"></video>
<figcaption>Vídeo 1 – Painel numa zona de curvas: o painel classifica a curva e calcula o raio.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" src="assets/videos/dashboard_autoestrada.mp4"></video>
<figcaption>Vídeo 2 – Painel na autoestrada, com o mapa a seguir o automóvel.</figcaption>
</figure>
</div>

<figure>
<video controls muted playsinline preload="metadata" src="assets/videos/placa_em_viagem.mp4"></video>
<figcaption>Vídeo 3 – PCB V3 ligada durante a viagem, com o painel aberto num <i>tablet</i>. O LED branco pisca a 1 Hz.</figcaption>
</figure>

Os vídeos são de 28 de dezembro e mostram o painel ao vivo, **antes** da correção descrita na secção 5.3. Por isso, os sinais da aceleração lateral e longitudinal aparecem trocados. Mapa: © OpenStreetMap contributors.

![Painel no Node-RED](assets/imagens/dashboard.jpg)

*Figura 27 – Painel durante a viagem de ida, visto no telemóvel: velocidade, temperatura, luminosidade, rotação, forças G, mapa e controlos da viagem.*
{: .legenda .estreita }

### 5.2 Viagens realizadas

| Viagem | Montagem | Duração | Distância | Amostras | Velocidade máxima | Pontuação (intervalo) | Incidentes |
| :--- | :--- | ---: | ---: | ---: | ---: | :---: | ---: |
| 17/11, 17h21 | Breadboard | 18 min 10 s | 5,47 km | 5421 | 58,5 km/h | 100 (97 a 100) | 0 |
| 17/11, 17h52 | Breadboard | 12 min 15 s | 2,41 km | 3667 | 39,6 km/h | 100 (98 a 100) | 0 |
| 28/12, ida | PCB V3 | 36 min 3 s | 36,1 km | 9779 | 132,0 km/h | 99 (95 a 100) | 1 |
| 28/12, volta | PCB V3 | 29 min 56 s | 33,1 km | 7949 | 116,9 km/h | 100 (98 a 100) | 0 |

*Tabela 12 – Viagens usadas neste relatório, todas no mesmo Audi A3. As de 28 de dezembro são as versões corrigidas (secção 5.3).*
{: .legenda }

A volta foi gravada em duas partes, que juntámos. Em 9 min 25 s dessa viagem a placa estava a ser **segurada à mão**. Esses dados contam para a distância e para o mapa, mas não entram na pontuação. As viagens de 28 de dezembro usaram a versão 15 do programa do ATmega328P.

![Velocidade na ida](assets/graficos/velocidade_ida.svg)

![Velocidade na volta](assets/graficos/velocidade_volta.svg)

*Figura 28 – Velocidade medida pelo GPS a 28 de dezembro. As interrupções da linha são falhas de gravação.*
{: .legenda }

![Velocidade nas viagens de novembro](assets/graficos/velocidade_novembro.svg)

*Figura 29 – Velocidade medida pelo GPS a 17 de novembro, com a breadboard.*
{: .legenda }

![Percurso da ida](assets/graficos/percurso_ida.svg)

*Figura 30 – Percurso da ida, entre Rio Tinto e Santa Maria da Feira. O início e o fim foram cortados por privacidade.*
{: .legenda }

### 5.3 Correção dos dados de 28 de dezembro {: #correcao-dados }

Nestas viagens a placa ia **ao contrário** e o suporte provisório estava **solto**. Os dados em bruto não podiam ser usados diretamente, por isso foram corrigidos depois, por software:

1. **Orientação:** trocámos o sinal dos eixos X e Y, porque a placa estava rodada 180° em torno do eixo vertical.
2. **Inclinação:** retirámos a inclinação do suporte, que variou ao longo da viagem, e o desvio vertical do sensor.
3. **Falhas do GPS:** houve uma paragem de 31 s na ida e outra de 24 s na volta. A posição e a velocidade desses trechos são **estimadas** e estão marcadas nos dados.

Os registos originais foram mantidos. As viagens corrigidas foram guardadas à parte.

**Como confirmámos a orientação?** Numa curva, a aceleração lateral deve ser igual à velocidade vezes a rotação (a = v × ω). A velocidade vem do GPS e a rotação vem do giroscópio, por isso podemos comparar esse valor com o que o acelerómetro mediu.

![Aceleração lateral medida e esperada](assets/graficos/correcao_orientacao.svg)

*Figura 31 – Aceleração lateral medida e esperada na ida, antes e depois da correção.*
{: .legenda }

Antes da correção, os dois valores variavam em sentidos opostos (r = −0,72), o que confirma a placa ao contrário. Depois, passam a concordar (r = 0,89).

**Que efeito teve na pontuação?** Muito grande. Com os dados em bruto, a mesma viagem teria **74 pontos** (entre 68 e 82), com derrapagens que não existiram: com os sinais trocados, a aceleração e a rotação contradizem-se, e o programa interpreta isso como perda de aderência. Com os dados corrigidos tem 99. A correção baseou-se na orientação física da placa e na comparação com o GPS, e não na pontuação que se pretendia obter.

**E a estimativa sem GPS?** Escondemos partes conhecidas do GPS e comparámos a estimativa com o valor real. Em 30 s, o erro típico foi de 4 m na posição e de 1,2 km/h na velocidade. Este teste corresponde ao método usado na ida. Na volta usámos apenas os pontos de GPS antes e depois da falha, por isso a incerteza é maior.

### 5.4 Forças medidas

![Diagrama G-G](assets/graficos/diagrama_gg.svg)

*Figura 32 – Diagrama G-G das duas viagens de 28 de dezembro, acima de 5 km/h.*
{: .legenda }

Quase todos os pontos ficam bem dentro do limite do automóvel. A forma em cruz mostra que quase sempre se curvou **ou** se travou, e raramente as duas coisas ao mesmo tempo. O único ponto fora do limite é o incidente da ida, uma curva apertada a 20 km/h com **0,48 g** laterais, para um limite de 0,47 g.

![Luminosidade na ida](assets/graficos/luminosidade_ida.svg)

*Figura 33 – Luminosidade no habitáculo durante a ida. As descidas bruscas são compatíveis com passagens por baixo de pontes ou por zonas de sombra.*
{: .legenda }

### 5.5 Breadboard e PCB {: #breadboard-pcb }

| Medida | Breadboard (17/11) | PCB V3 (28/12) |
| :--- | :---: | :---: |
| Amostras gravadas, em relação às esperadas | 99,5 % e 99,7 % | 90,4 % (ida) e 88,5 % (volta) |
| Falhas com mais de 1 s | 1 e 0 | 67 (ida) e 70 (volta) |
| Amostras com 200 ms de intervalo | 99 % | 97 % (ida) |
| Aceleração total medida com o automóvel parado | 0,99 g | 1,07 g |
| Concordância entre a aceleração lateral medida e a esperada | 0,84 (17h21) | 0,89 (ida, corrigida) |
| Luminosidade | Não gravada | Gravada em todas as amostras |

*Tabela 13 – Dados gravados com cada montagem. Com o automóvel parado, o valor ideal é 1 g.*
{: .legenda }

A PCB deu uma montagem mais limpa e integrou todos os sensores. No entanto, as viagens de 28 de dezembro têm **mais falhas de gravação**: perdeu-se cerca de 10 % do tempo.

![Falhas de gravação](assets/graficos/falhas_gravacao.svg)

*Figura 34 – Falhas de gravação por duração.*
{: .legenda }

Não podemos concluir que a causa seja a PCB. As viagens de novembro foram curtas, dentro da cidade e a baixa velocidade, e as de dezembro foram longas e em autoestrada. A explicação mais provável são quebras da ligação móvel entre o automóvel e o servidor, mas não a confirmámos. Para comparar as duas montagens de forma justa seria preciso repetir o mesmo percurso com ambas.

### 5.6 Relatórios de viagem

Estes são os relatórios gerados pelo sistema no fim de cada viagem. Clicar numa página para a ampliar.

<details markdown="1" open>
<summary>Viagem de 28/12, ida (PCB V3): pontuação 99</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 28/12, ida (PCB V3)](assets/debriefs/2026-12-28_ida_1.jpg)](assets/debriefs/2026-12-28_ida_1.jpg)

[![Página 2 do relatório da viagem de 28/12, ida (PCB V3)](assets/debriefs/2026-12-28_ida_2.jpg)](assets/debriefs/2026-12-28_ida_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-12-28_ida.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-12-28_ida.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 28/12, volta (PCB V3): pontuação 100</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 28/12, volta (PCB V3)](assets/debriefs/2026-12-28_volta_1.jpg)](assets/debriefs/2026-12-28_volta_1.jpg)

[![Página 2 do relatório da viagem de 28/12, volta (PCB V3)](assets/debriefs/2026-12-28_volta_2.jpg)](assets/debriefs/2026-12-28_volta_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-12-28_volta.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-12-28_volta.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 17/11, 17h21 (breadboard): pontuação 100</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 17/11, 17h21 (breadboard)](assets/debriefs/2026-11-17_17h21_1.jpg)](assets/debriefs/2026-11-17_17h21_1.jpg)

[![Página 2 do relatório da viagem de 17/11, 17h21 (breadboard)](assets/debriefs/2026-11-17_17h21_2.jpg)](assets/debriefs/2026-11-17_17h21_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-11-17_17h21.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-11-17_17h21.csv)
{: .ficheiros }

</details>

<details markdown="1">
<summary>Viagem de 17/11, 17h52 (breadboard): pontuação 100</summary>

<div class="lado-a-lado debrief" markdown="1">

[![Página 1 do relatório da viagem de 17/11, 17h52 (breadboard)](assets/debriefs/2026-11-17_17h52_1.jpg)](assets/debriefs/2026-11-17_17h52_1.jpg)

[![Página 2 do relatório da viagem de 17/11, 17h52 (breadboard)](assets/debriefs/2026-11-17_17h52_2.jpg)](assets/debriefs/2026-11-17_17h52_2.jpg)

</div>

[Abrir o PDF](dados/debriefs/debrief_2026-11-17_17h52.pdf) · [Descarregar o CSV](dados/csv/viagem_2026-11-17_17h52.csv)
{: .ficheiros }

</details>

*Figura 35 – Relatórios das quatro viagens, tal como o sistema os gera. As zonas de partida e chegada e a rua do incidente foram desfocadas. Mapa: © OpenStreetMap contributors.*
{: .legenda }

O relatório indica a pontuação, o intervalo de erro, os incidentes e também as limitações dos dados: tempo de gravação em falta e trechos sem GPS.

As quatro viagens têm pontuações entre 99 e 100. É um resultado coerente com uma condução calma, mas **não prova que distingue uma condução calma de uma agressiva**. Esse ensaio ainda não foi feito.

### 5.7 Alertas e envio por email

<div class="lado-a-lado" markdown="1">

![Email de alerta de acidente](assets/imagens/email_alerta.png)

![Email com o relatório da viagem](assets/imagens/email_relatorio.png)

</div>

*Figura 36 – Emails enviados automaticamente: alerta de impacto (28 de outubro) e relatório da viagem (17 de novembro). Os endereços e a localização foram desfocados.*
{: .legenda }

O alerta indica o condutor, o veículo, a força, a velocidade e a localização. O exemplo da figura foi recebido durante uma viagem real e mostra que toda a cadeia funciona, do sensor ao email. Foi, no entanto, um **falso alarme**: os dados dessa viagem têm valores isolados impossíveis, como −14 g numa única amostra. O problema já não aparece nas viagens apresentadas neste relatório, em que nenhuma aceleração lateral ou longitudinal passou de 0,8 g.

### 5.8 Dados das viagens

Cada viagem é exportada em CSV, com uma linha por amostra. Um excerto da ida, em que a última linha é o incidente:

| Hora | Tempo (s) | Velocidade (km/h) | Aceleração lateral (g) | Aceleração longitudinal (g) | Rotação (°/s) | Luz (lux) | Índice k |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 13:51:44 | 300,0 | 37,4 | −0,01 | 0,09 | 0,6 | 1338 | 0,20 |
| 13:56:44 | 600,0 | 59,1 | −0,09 | −0,03 | 6,6 | 1488 | 0,20 |
| 14:01:44 | 900,0 | 117,0 | −0,05 | 0,03 | −0,1 | 1382 | 0,13 |
| 14:06:44 | 1200,0 | 60,5 | −0,01 | 0,08 | 1,5 | 324 | 0,16 |
| 14:11:44 | 1500,0 | 74,1 | 0,01 | −0,06 | −2,9 | 1768 | 0,12 |
| 14:18:03 | 1878,4 | 20,0 | −0,48 | 0,21 | 23,2 | 2198 | 1,11 |

*Tabela 14 – Excerto do ficheiro da ida. Um índice k acima de 1 é um incidente.*
{: .legenda }

| Ficheiro | Conteúdo |
| :--- | :--- |
| [Ida](dados/csv/viagem_2026-12-28_ida.csv), [volta](dados/csv/viagem_2026-12-28_volta.csv) | Viagens de 28/12, corrigidas |
| [Ida](dados/csv/original_2026-12-28_ida.csv), volta [parte 1](dados/csv/original_2026-12-28_volta_parte1.csv) e [parte 2](dados/csv/original_2026-12-28_volta_parte2.csv) | As mesmas viagens **tal como foram gravadas**, para comparação |
| [17h21](dados/csv/viagem_2026-11-17_17h21.csv), [17h52](dados/csv/viagem_2026-11-17_17h52.csv) | Viagens de 17/11, com a breadboard |
| [Descrição](dados/LEIA-ME.txt) | Significado das colunas |

*Tabela 15 – Ficheiros de dados. Por privacidade, a posição e o rumo estão vazios a menos de 1 km de cada partida e chegada.*
{: .legenda }

### 5.9 Testes no computador

A lógica do ficheiro `telemetry_logic.h` foi testada num PC, com o mesmo código que corre na placa. Todos os testes passaram. Além disso, recalculámos as quatro pontuações da Tabela 12 a partir dos ficheiros CSV e obtivemos os mesmos valores.

| Teste | O que verifica | Resultado |
| :--- | :--- | :--- |
| Velocidade | Conversão de nós em km/h, valores em falta e inválidos | Passou |
| Luminosidade | Conversão e ausência do sensor | Passou |
| Soma de controlo NMEA | Frases corretas e danificadas | Passou |
| Momento do envio | GPS a 5 Hz, com atrasos, com uma frase perdida e desligado | Intervalos de 117 a 250 ms |
| Recuperação do GPS | GPS desligado, à velocidade errada e por configurar | Passou |
| Tamanho da linha | Pior caso de todos os campos | 368 caracteres, 31 ms de envio |

*Tabela 16 – Testes da lógica do programa, no PC.*
{: .legenda }

### 5.10 Extra: simulador

Como complemento, fora do âmbito da unidade curricular, desenvolvemos um simulador web que reproduz uma viagem em 3D a partir do CSV [[20]](#ref-20). Está disponível em [daniel-af25.github.io/telemetry-sim](https://daniel-af25.github.io/telemetry-sim/).

![Simulador](assets/imagens/simulador.jpg)

*Figura 37 – Simulador com a viagem de exemplo no Autódromo do Algarve, que é fictícia. Mapa: © OpenStreetMap contributors, © CARTO.*
{: .legenda }

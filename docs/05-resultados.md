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

Os ensaios são resumidos na Tabela 9. Os que não apresentam valor numérico foram verificados por observação do comportamento previsto no programa.

| Ensaio | Procedimento | Resultado |
| :--- | :--- | :--- |
| Sensores e comunicação | Cinco viagens em estrada, com transmissão a 5 Hz | Cerca de 104 km e 2 h 17 min de viagem; temperatura no habitáculo até 35,2 °C |
| Ventoinha e MOSFET | Ventoinha ligada à PCB: ativação aos 20 °C e desativação abaixo de 19 °C | Funcionamento verificado |
| Botão de viagem | Botão ligado à PCB: toque breve para iniciar e 2 s para terminar | Funcionamento verificado |
| Leitura da bateria | Indicação do nível, em quatro patamares, através do conector J3 | Funcionamento verificado |
| Montagem final | Funcionamento do sistema completo no interior da caixa 3D | Funcionamento verificado |
| Lógica do programa | Testes em computador: conversões, somas de controlo e recuperação do GPS | Todos os testes concluídos com sucesso |
| Cadência de envio | Simulação do GPS a 5 Hz, com atrasos, com perda de uma trama e desligado | Intervalos entre 117 e 250 ms |
| Dimensão da mensagem | Pior caso de todos os campos | 368 caracteres, 31 ms de transmissão |

*Tabela 9 – Ensaios realizados.*
{: .legenda }

### 5.3 Viagens em estrada

| Viagem | Automóvel | Duração | Distância | Amostras | Vel. máxima | Pontuação (intervalo de 90 %) | Incidentes |
| :--- | :--- | ---: | ---: | ---: | ---: | :---: | ---: |
| 7/11 (breadboard) | Toyota Yaris | 40 min 29 s | 26,7 km | 12 119 | 85,1 km/h | 93 (86 a 100) | 8 |
| 17/11, 17h21 (breadboard) | Audi A3 | 18 min 10 s | 5,5 km | 5421 | 58,5 km/h | 100 (97 a 100) | 0 |
| 17/11, 17h52 (breadboard) | Audi A3 | 12 min 15 s | 2,4 km | 3667 | 39,6 km/h | 100 (98 a 100) | 0 |
| 28/12, ida (PCB V3) | Audi A3 | 36 min 3 s | 36,1 km | 9779 | 132,0 km/h | 99 (95 a 100) | 1 |
| 28/12, volta (PCB V3) | Audi A3 | 29 min 56 s | 33,1 km | 7949 | 116,9 km/h | 100 (98 a 100) | 0 |

*Tabela 10 – Viagens realizadas. As de 28 de dezembro utilizaram a versão 15 do programa e correspondem aos dados corrigidos (secção 5.4).*
{: .legenda }

As viagens são apresentadas na Tabela 10 e na Figura 26. As de 7 de novembro e de 28 de dezembro (volta) foram registadas em duas partes, posteriormente reunidas. Na volta, os 9 min 25 s (16,9 km) em que a placa foi segurada à mão contam para a distância e para o mapa, mas não para a pontuação, que se refere aos restantes 16,2 km.

<div class="lado-a-lado" markdown="1">

![Velocidade na ida](assets/graficos/velocidade_ida.svg)

![Velocidade na volta](assets/graficos/velocidade_volta.svg)

</div>

*Figura 26 – Velocidade medida pelo GPS a 28 de dezembro. As interrupções da linha correspondem a falhas de gravação.*
{: .legenda }

**Influência do automóvel na pontuação.** Na viagem de 7 de novembro, realizada com um Toyota Yaris, foram assinalados oito incidentes: três em curva, dois em aceleração, um combinado e duas derrapagens (Figura 27). A pontuação de 93 resulta sobretudo dos limites mais baixos deste automóvel (0,42 g em curva, 0,33 g em aceleração e 0,47 g em travagem), calculados sem a massa dos ocupantes, por não ter sido registada. Com os limites do Audi A3, nenhuma amostra excederia a elipse. As duas derrapagens assentam, cada uma, numa única amostra, pelo que se consideram prováveis falsas deteções. Os resultados mostram, assim, que a pontuação é sensível aos limites de cada automóvel, não permitindo ainda comparar estilos de condução.

![Viagem de 7 de novembro](assets/graficos/viagem_0711.svg)

*Figura 27 – Viagem de 7 de novembro: diagrama G-G [[1]](#ref-1) e pontuação por área.*
{: .legenda }

Nas viagens de 28 de dezembro (Figura 28), apenas uma amostra se situa fora do limite, com 0,48 g laterais e 0,21 g longitudinais, numa curva percorrida a 20 km/h.

![Diagrama G-G](assets/graficos/diagrama_gg.svg)

*Figura 28 – Diagramas G-G [[1]](#ref-1) das viagens de 28 de dezembro.*
{: .legenda }

### 5.4 Correção dos dados de 28 de dezembro {: #correcao-dados }

Nos ensaios de 28 de dezembro, a placa foi instalada num suporte provisório com folga, rodada cerca de 180° em torno do eixo vertical. Os dados foram, por isso, corrigidos posteriormente por software, com dois procedimentos distintos, uma vez que a placa mudou de posição durante a primeira parte da volta:

- **Ida e segunda parte da volta:** inversão dos eixos X e Y do acelerómetro e do giroscópio e remoção do desvio de cada eixo. No acelerómetro, este desvio varia lentamente com a inclinação do suporte (entre 0,03 g e 0,31 g no eixo X, na ida).
- **Primeira parte da volta:** correção por troços, delimitados pelos instantes em que a placa se moveu. Em cada troço, a direção vertical foi obtida pela média do acelerómetro (filtro gaussiano, σ = 30 s) e o ângulo horizontal pelo método dos mínimos quadrados, por comparação com as acelerações calculadas a partir do GPS e do giroscópio. Obtiveram-se cerca de 175° com a placa no suporte e entre 75° e 117° enquanto foi segurada à mão. O desvio restante foi removido com um filtro semelhante (σ = 15 s).

Foram também estimadas a posição e a velocidade durante duas interrupções do GPS (31 s na ida e 24 s na volta), assinaladas nos dados, e corrigida de 75 kg para 150 kg a massa dos ocupantes na ida e na segunda parte da volta.

A orientação foi verificada com a relação a = v × ω, que permite calcular a aceleração lateral esperada a partir da velocidade (GPS) e da velocidade angular (giroscópio).

![Aceleração lateral medida e esperada](assets/graficos/correcao_orientacao.svg)

*Figura 29 – Aceleração lateral medida e esperada na ida, antes e depois da correção.*
{: .legenda }

Nos dados originais, os dois valores variavam em sentidos opostos (r = −0,72, Figura 29), o que confirma a rotação da placa. A inversão dos eixos altera a correlação para +0,72 e a remoção da inclinação eleva-a para 0,89. No eixo longitudinal, a comparação com a variação da velocidade do GPS conduz ao mesmo resultado (de −0,74 para +0,74 com a inversão e 0,85 após a correção). Na volta, com a placa no suporte, a correlação lateral passa de −0,71 para 0,94 na primeira parte e de −0,90 para 0,91 na segunda.

Na primeira parte da volta, o desvio foi calculado com as mesmas grandezas utilizadas na verificação, pelo que a correlação final não constitui uma validação independente. A prova independente da rotação é o sinal invertido dos dados originais. Aplicado à segunda parte da volta, este procedimento difere do primeiro em apenas 0,024 g (lateral) e 0,019 g (longitudinal), em valor eficaz, excluindo o intervalo em que a placa se moveu.

O efeito na pontuação é significativo: com os dados originais, a viagem de ida obteria 74 pontos (68 a 82), devido a falsas derrapagens resultantes da contradição entre os sinais, e com os dados corrigidos obtém 99. Os registos originais foram preservados (secção 5.8).

A estimativa sem GPS foi avaliada na ida, ocultando 60 troços aleatórios de cerca de 31 s, percorridos acima de 50 km/h. A mediana do erro médio foi de 4 m na posição e de 1,2 km/h na velocidade (percentil 90: 8 m e 2,5 km/h). Na volta, foram utilizadas apenas as posições anterior e posterior à interrupção, com um erro mediano de 8 m em troços equivalentes (percentil 90: 21 m). O primeiro resultado pode ser otimista, por terem sido utilizados dados inerciais já corrigidos.

### 5.5 Comparação entre a breadboard e a PCB {: #breadboard-pcb }

| Parâmetro | Breadboard (novembro) | PCB V3 (28/12) |
| :--- | :---: | :---: |
| Ligações | Fios amovíveis | Pistas soldadas e módulos em *headers* |
| Sensor de luminosidade | Não registado | Registado em todas as amostras |
| Amostras registadas, face às esperadas | 99,5 % a 99,8 % | 90,4 % (ida) e 88,5 % (volta) |
| Falhas superiores a 1 s | 0, 1 e 0 | 67 (ida) e 70 (volta) |
| Frequência de atualização do GPS | 1 Hz (7/11) e 5 Hz (17/11) | 5 Hz |

*Tabela 11 – Comparação entre as duas montagens.*
{: .legenda }

A PCB eliminou os fios amovíveis e reuniu todos os sensores numa única placa. As viagens de 28 de dezembro apresentam, contudo, mais falhas de gravação, também a baixa velocidade, com uma perda de cerca de 10 % do tempo na ida e 12 % na volta (Tabela 11). A duração mais frequente das falhas (1,8 s) é compatível com quebras e religações da ligação MQTT, agravadas por o ESP8266 não armazenar as amostras. Uma vez que também mudaram o percurso, o programa e a rede, estas diferenças não podem ser atribuídas à montagem.

### 5.6 Relatórios de viagem

A Figura 30 reúne os relatórios gerados automaticamente pelo sistema. Cada página pode ser ampliada.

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

*Figura 30 – Relatórios de viagem gerados pelo sistema. Mapa: © OpenStreetMap contributors.*
{: .legenda }

### 5.7 Alertas e envio por email

<div class="lado-a-lado" markdown="1">

![Email de alerta de acidente](assets/imagens/email_alerta.png)

![Email com o relatório da viagem](assets/imagens/email_relatorio.png)

</div>

*Figura 31 – Mensagens enviadas automaticamente: alerta de impacto e relatório de viagem. Os contactos e a localização foram ocultados.*
{: .legenda }

O alerta (Figura 31) foi recebido durante uma viagem de 28 de outubro e demonstra o envio automático da mensagem. Tratou-se de um falso alarme, originado por leituras isoladas sem significado físico, que não voltaram a originar alertas nas viagens apresentadas, nas quais a aceleração horizontal não excedeu 0,71 g por eixo.

### 5.8 Dados disponíveis

Os ficheiros CSV de cada viagem estão disponíveis na secção 5.6. Os dados de 28 de dezembro, tal como foram registados, podem ser consultados separadamente: [ida](dados/csv/original_2026-12-28_ida.csv), [volta, parte 1](dados/csv/original_2026-12-28_volta_parte1.csv) e [volta, parte 2](dados/csv/original_2026-12-28_volta_parte2.csv). O significado das colunas é indicado na [descrição dos ficheiros](dados/LEIA-ME.txt). Por motivos de privacidade, a posição foi omitida nas proximidades de cada partida e chegada.

Como complemento, fora do âmbito da unidade curricular, foi desenvolvido um [simulador web](https://daniel-af25.github.io/telemetry-sim/) [[20]](#ref-20) que reproduz as viagens em 3D a partir destes ficheiros (Figura 32).

![Simulador](assets/imagens/simulador.jpg)

*Figura 32 – Simulador [[20]](#ref-20) com uma viagem de exemplo, fictícia, no Autódromo do Algarve. Mapa: © OpenStreetMap contributors, © CARTO.*
{: .legenda }

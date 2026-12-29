### 5.1 Demonstração do sistema

<div class="tres" markdown="1">
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/dashboard_curvas.jpg" src="assets/videos/dashboard_curvas.mp4"></video>
<figcaption>Vídeo 1 – Painel em zona de curvas, com classificação da manobra e cálculo do raio.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/dashboard_completo.jpg" src="assets/videos/dashboard_completo.mp4"></video>
<figcaption>Vídeo 2 – Vista completa do painel em nó rodoviário (~1550 lux), com ondas G-Force, mapa e controlos de sessão.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/pcb_e_painel_autoestrada.jpg" src="assets/videos/pcb_e_painel_autoestrada.mp4"></video>
<figcaption>Vídeo 3 – Ensaio real em autoestrada (~108 km/h): PCB V3 em funcionamento lado a lado com o painel no tablet.</figcaption>
</figure>
</div>

<div class="tres" markdown="1">
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/estrada_e_painel.jpg" src="assets/videos/estrada_e_painel.mp4"></video>
<figcaption>Vídeo 4 – Vista real do habitáculo e da estrada (~78 km/h), com transição para a telemetria em tempo real.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/placa_em_viagem.jpg" src="assets/videos/placa_em_viagem.mp4"></video>
<figcaption>Vídeo 5 – PCB V3 em funcionamento durante a viagem. O LED branco pisca a 1 Hz.</figcaption>
</figure>
<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/pcb_bancada_ventoinha.jpg" src="assets/videos/pcb_bancada_ventoinha.mp4"></video>
<figcaption>Vídeo 6 – PCB V3 completa em bancada alimentada por powerbank de 5 V, com LED a 1 Hz, ventoinha em funcionamento e ecrã OLED a atualizar a temperatura em tempo real.</figcaption>
</figure>
</div>

Os vídeos foram registados durante os ensaios em estrada de 28 de dezembro e apresentam o sistema e o painel em funcionamento em tempo real. Mapa: © OpenStreetMap contributors.

### 5.2 Ensaios realizados

Os ensaios são resumidos na Tabela 9. Os que não apresentam valor numérico foram verificados por observação do comportamento previsto no programa.

| Ensaio | Procedimento | Resultado |
| :--- | :--- | :--- |
| Sensores e comunicação | Cinco viagens em estrada, com transmissão a 5 Hz | Cerca de 104 km e 2 h 17 min de viagem; temperatura no habitáculo até 35,2 °C |
| Ventoinha e MOSFET | Ventoinha ligada à PCB: ativação aos 20 °C e desativação abaixo de 19 °C | Funcionamento verificado |
| Botão de viagem | Botão ligado à PCB: toque breve para iniciar e 2 s para terminar | Funcionamento verificado |
| Leitura da bateria | Indicação do nível, em quatro patamares, através do conector J3 | Funcionamento verificado |
| Montagem final | Funcionamento do sistema completo no interior da caixa 3D | Funcionamento verificado |
| Lógica do programa | Testes em computador: conversões, somas de controlo, cadência de envio e dimensão da mensagem | Todos os testes concluídos com sucesso |
| Cadência de envio | Simulação do GPS a 5 Hz, com atrasos, com perda de uma trama e desligado | Intervalos entre 117 e 250 ms |
| Dimensão da mensagem | Pior caso de todos os campos | 368 caracteres, 31 ms de transmissão |

*Tabela 9 – Ensaios realizados.*
{: .legenda }

### 5.3 Viagens em estrada

Foram realizadas cinco viagens reais em estrada, totalizando cerca de 104 km e 2 h 17 min de telemetria (Tabela 10). Os ensaios refletem a evolução do sistema: início em *breadboard* com GPS a 1 Hz (7/11), evolução em *breadboard* para GPS a 5 Hz (17/11) e validação final em autoestrada com a PCB V3 a 5 Hz (28/12).

| Viagem | Automóvel | Duração | Distância | Amostras | Vel. máxima | Pontuação (intervalo de 90 %) | Incidentes |
| :--- | :--- | ---: | ---: | ---: | ---: | :---: | ---: |
| 7/11 (breadboard) | Toyota Yaris | 40 min 29 s | 26,7 km | 12 119 | 85,1 km/h | 93 (86 a 100) | 8 |
| 17/11, 17h21 (breadboard) | Audi A3 | 18 min 10 s | 5,5 km | 5421 | 58,5 km/h | 100 (97 a 100) | 0 |
| 17/11, 17h52 (breadboard) | Audi A3 | 12 min 15 s | 2,4 km | 3667 | 39,6 km/h | 100 (98 a 100) | 0 |
| 28/12, ida (PCB V3) | Audi A3 | 36 min 3 s | 36,1 km | 9779 | 132,0 km/h | 99 (95 a 100) | 1 |
| 28/12, volta (PCB V3) | Audi A3 | 29 min 56 s | 33,1 km | 7949 | 116,9 km/h | 100 (98 a 100) | 0 |

*Tabela 10 – Viagens realizadas. As viagens de 28 de dezembro utilizaram a versão 15 do programa na PCB V3.*
{: .legenda }

#### 5.3.1 Viagem de 7 de novembro (breadboard, 1 Hz, Toyota Yaris)

Registada em duas partes posteriormente reunidas, esta viagem percorreu 26,7 km em 40 min 29 s, atingindo 85,1 km/h (Figura 27). Foram assinalados oito incidentes: três em curva, dois em aceleração, um combinado e duas derrapagens. A pontuação de **93 pontos** (86 a 100) resulta sobretudo dos limites mais baixos atribuídos ao Toyota Yaris (0,42 g em curva, 0,33 g em aceleração e 0,47 g em travagem), calculados sem a massa dos ocupantes por não ter sido registada. Com os limites do Audi A3, nenhuma amostra excederia a elipse. As duas derrapagens assentam numa única amostra cada, pelo que se consideram prováveis falsas deteções — evidenciando a sensibilidade da pontuação aos parâmetros de cada automóvel.

![Viagem de 7 de novembro](assets/graficos/viagem_0711.svg)

*Figura 27 – Viagem de 7 de novembro (Toyota Yaris, breadboard a 1 Hz): perfil de velocidade e círculo de Kamm (diagrama G-G) [[1]](#ref-1).*
{: .legenda }

#### 5.3.2 Viagens de 17 de novembro, 17h21 e 17h52 (breadboard, 5 Hz, Audi A3)

Estes dois ensaios urbanos foram realizados com o Audi A3 ainda na montagem em *breadboard*, mas já com o recetor GPS NEO-6M configurado para **5 Hz**, registando taxas de receção de 99,5 % e 99,7 % (Figura 28). A primeira viagem (17h21) percorreu 5,5 km em 18 min 10 s, com velocidade máxima de 58,5 km/h (média de 17,9 km/h), picos de 0,40 g lateral e −0,39 g em travagem e temperatura no habitáculo até 35,2 °C. A segunda (17h52) percorreu 2,4 km em 12 min 15 s, com velocidade máxima de 39,6 km/h (média de 11,7 km/h), picos de 0,34 g lateral e 0,26 g em aceleração e 33,1 °C. Em ambas as sessões, todas as amostras permaneceram dentro da elipse de limites do Audi A3, resultando em **100 pontos** e zero incidentes — servindo de referência urbana para o mesmo automóvel antes da passagem para a PCB V3 em autoestrada.

![Viagens urbanas de 17 de novembro](assets/graficos/viagens_1711.svg)

*Figura 28 – Viagens urbanas de 17 de novembro (Audi A3, breadboard a 5 Hz): perfis de velocidade e círculo de Kamm (diagrama G-G) [[1]](#ref-1).*
{: .legenda }

#### 5.3.3 Viagens de 28 de dezembro, ida e volta (PCB V3, 5 Hz, Audi A3)

Os ensaios com a PCB V3 decorreram maioritariamente em autoestrada (Figuras 29 e 30). Na **ida** (36,1 km, 36 min 3 s, máx. 132,0 km/h), foi registado apenas um incidente fora do limite — numa curva percorrida a 20 km/h, com 0,48 g laterais e 0,21 g longitudinais — resultando em **99 pontos** (95 a 100). Na **volta** (33,1 km, 29 min 56 s, máx. 116,9 km/h), reunida a partir de duas partes, obtiveram-se **100 pontos** (98 a 100) e zero incidentes; os 9 min 25 s (16,9 km) em que a placa foi segurada à mão contam para a distância e para o mapa, mas foram excluídos da pontuação (referente aos restantes 16,2 km).

<div class="lado-a-lado" markdown="1">

![Velocidade na ida](assets/graficos/velocidade_ida.svg)

![Velocidade na volta](assets/graficos/velocidade_volta.svg)

</div>

*Figura 29 – Perfis de velocidade medidos pelo GPS a 28 de dezembro (ida e volta). As interrupções da linha correspondem a falhas pontuais de transmissão.*
{: .legenda }

![Diagrama G-G](assets/graficos/diagrama_gg.svg)

*Figura 30 – Círculos de Kamm (diagramas G-G) [[1]](#ref-1) das viagens de 28 de dezembro (ida e volta com a placa fixa).*
{: .legenda }

Nos ensaios de 28 de dezembro, realizados ainda com a PCB instalada num suporte provisório antes da montagem definitiva na caixa 3D, os registos de orientação inercial foram alinhados em pós-processamento com o referencial do automóvel e foram estimadas duas breves interrupções do sinal GPS (31 s na ida e 24 s na volta). Os ficheiros originais encontram-se preservados na secção de dados disponíveis (secção 5.7).

### 5.4 Comparação entre a breadboard e a PCB {: #breadboard-pcb }

| Parâmetro | Breadboard (novembro) | PCB V3 (28/12) |
| :--- | :---: | :---: |
| Ligações e robustez elétrica | Fios amovíveis, suscetíveis a ruído e maus contactos | Pistas soldadas, plano de massa e módulos em *headers* |
| Sensores e interface integrados | MPU6050, NEO-6M e LM35 | Adiciona BH1750, botão de viagem, leitura de bateria, OLED e expansão J7 |
| Frequência de atualização do GPS | 1 Hz (7/11) e 5 Hz (17/11) | 5 Hz contínuo (configuração UBX automática) |
| Alimentação, proteção e atualização | Protótipo aberto em bancada/habitáculo | *Powerbank* 5 V dedicada, caixa 3D e atualização OTA |
| Perfil dos ensaios em estrada | Percursos urbanos curtos (2,4 a 26,7 km, até 85 km/h) | Percursos em autoestrada (33,1 e 36,1 km, até 132 km/h) |

*Tabela 11 – Comparação entre as duas montagens.*
{: .legenda }

A passagem para a PCB V3 representou uma evolução substancial em estabilidade elétrica, integração de periféricos e robustez mecânica, eliminando os fios amovíveis e reunindo todos os módulos numa placa única preparada para a caixa 3D. Embora a aquisição local a 5 Hz tenha funcionado continuamente, os ensaios de 28 de dezembro registaram perdas pontuais de transmissão (90,4 % e 88,5 % das amostras gravadas, com interrupções típicas de cerca de 1,8 s). Estas falhas resultaram de quebras momentâneas da ligação móvel/MQTT em autoestrada — agravadas por o ESP8266 publicar com QoS 0 e sem *buffer* local — e de um mau contacto pontual no cabo do GPS durante o ensaio provisório, tratando-se de fatores externos à PCB.

### 5.5 Relatórios de viagem

A Figura 31 reúne os relatórios gerados automaticamente pelo sistema. Cada página pode ser ampliada.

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

*Figura 31 – Relatórios de viagem gerados pelo sistema. Mapa: © OpenStreetMap contributors.*
{: .legenda }

### 5.6 Alertas e envio por email

<div class="lado-a-lado" markdown="1">

![Email de alerta de acidente](assets/imagens/email_alerta.png)

![Email com o relatório da viagem](assets/imagens/email_relatorio.png)

</div>

*Figura 32 – Mensagens enviadas automaticamente: alerta de impacto e relatório de viagem.*
{: .legenda }

O alerta (Figura 32) foi recebido durante uma viagem de 28 de outubro e demonstra o envio automático da mensagem. Tratou-se de um falso alarme, originado por leituras isoladas sem significado físico, que não voltaram a originar alertas nas viagens apresentadas, nas quais a aceleração horizontal não excedeu 0,71 g por eixo.

### 5.7 Dados disponíveis

Os ficheiros CSV completos de cada viagem (incluindo partidas e chegadas) estão disponíveis na secção 5.5. Os dados de 28 de dezembro, tal como foram registados, podem ser consultados separadamente: [ida](dados/csv/original_2026-12-28_ida.csv), [volta, parte 1](dados/csv/original_2026-12-28_volta_parte1.csv) e [volta, parte 2](dados/csv/original_2026-12-28_volta_parte2.csv). O significado das colunas é indicado na [descrição dos ficheiros](dados/LEIA-ME.txt).

### 5.8 Simulador 3D e análise pós-viagem (extra)

Como complemento fora do âmbito da unidade curricular, foi desenvolvido o **[telemetry-sim](https://github.com/daniel-af25/telemetry-sim)** [[20]](#ref-20), uma aplicação web disponível online em [daniel-af25.github.io/telemetry-sim](https://daniel-af25.github.io/telemetry-sim/) (também compilável como aplicação Windows) que reproduz e analisa os ficheiros CSV LABSIS de 5 Hz diretamente no navegador. A solução é 100 % *client-side* (TypeScript, MapLibre GL e Three.js), sem necessidade de servidor nem de chaves de API, mantendo os ficheiros locais no computador do utilizador.

Principais funcionalidades implementadas:

- **Núcleo físico ISO 8855 em Web Worker:** leitura dos CSVs de 5 Hz com reparação temporal, calibração do acelerómetro com estimação de declive da estrada, transferência dinâmica de carga nas quatro rodas (`Fz`, `Fx`, `Fy` e momento de guinada) e catálogo local de 25 374 automóveis.
- **Visualização 3D e Laboratório de Engenharia (Lab 2D/3D):** mapa 3D com relevo (DEM) e edifícios extrudidos, modelo 3D articulado do veículo com inclinação de carroçaria e vetores de força por roda, além dos modos **Lab 3D Isométrico** e **Lab 2D Top-Down** com séries temporais sincronizadas.
- **Análise pós-viagem e exportação:** repetição de incidentes em câmara lenta (*Black Box Replay* a 0,25×), reavaliação de limites (aderência seco/molhado/gelo, massa de ocupantes ou troca de veículo), modo *Ghost Car*, comparação entre viagens, margem até ao limite por curva, diagnóstico de qualidade de dados e exportação de relatório A4 e vídeo WebM.

O Vídeo 7 ilustra o simulador atualizado em execução na vista Mapa 3D Vetorial (viagem real de 28 de dezembro, ida) e a Figura 33 apresenta a interface completa com mapa vetorial 3D, HUD, barras de carga, canal de luminosidade e painel de incidentes.

<figure>
<video controls muted playsinline preload="metadata" poster="assets/videos/simulador_demo.jpg" src="assets/videos/simulador_demo.mp4"></video>
<figcaption>Vídeo 7 – Demonstração do simulador telemetry-sim em modo Mapa 3D Vetorial (viagem real de 28 de dezembro, ida).</figcaption>
</figure>

![Simulador 3D em mapa](assets/imagens/simulador.jpg)

*Figura 33 – Interface completa do simulador telemetry-sim [[20]](#ref-20) em vista Mapa 3D Vetorial aplicada à viagem real de 28 de dezembro (ida), com HUD, diagrama G-G, carga vertical Fz, 5 pilares, luminosidade e Black Box. Mapa: © OpenStreetMap contributors, © OpenFreeMap.*
{: .legenda }

A Figura 34 mostra o laboratório de engenharia aplicado à viagem real de 17 de novembro (17h21, Audi A3), permitindo inspecionar em detalhe a distribuição vertical de carga e o comportamento dinâmico em cada instante.

<div class="lado-a-lado" markdown="1">

![Laboratório 3D isométrico do simulador](assets/imagens/simulador_lab_3d.png)

![Laboratório 2D top-down do simulador](assets/imagens/simulador_lab_2d.png)

</div>

*Figura 34 – Laboratório de engenharia do simulador aplicado à viagem real de 17 de novembro (17h21, Audi A3): vista 3D isométrica com forças verticais Fz (à esquerda) e vista 2D top-down com trajeto ENU, diagrama G-G, barras de carga e séries temporais (à direita).*
{: .legenda }

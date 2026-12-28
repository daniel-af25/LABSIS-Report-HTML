### 1.1 Apresentação e motivação

A telemetria automóvel consiste na recolha das grandezas físicas de um veículo em movimento, na sua transmissão à distância e no seu registo para análise posterior. É utilizada na competição, no diagnóstico técnico e na avaliação do estilo de condução, domínios em que a perceção do condutor não é suficiente para quantificar acelerações, travagens ou forças laterais.

O presente projeto teve como finalidade o desenvolvimento de um sistema de telemetria completo, desde a aquisição dos sinais até à elaboração do relatório final de cada viagem. O sistema é constituído por três elementos:

- uma **placa instalada no automóvel**, responsável pela medição da aceleração, da velocidade angular, da posição, da velocidade, da temperatura, da luminosidade e do nível da bateria;
- um **módulo de comunicação Wi-Fi**, que transmite os dados cinco vezes por segundo e apresenta o estado do sistema num ecrã local;
- um **servidor**, que disponibiliza um painel em tempo real, armazena as viagens, emite alertas de acidente e gera automaticamente um relatório em PDF com a avaliação da condução.

A escolha do tema deveu-se ao facto de reunir, num único protótipo, a maioria dos periféricos estudados na unidade curricular (temporizadores, PWM, ADC, I²C e UART), programados diretamente ao nível dos registos do ATmega328P, e de permitir a validação do sistema em condições reais de utilização.

### 1.2 Objetivos

O sistema foi concebido para recolher, processar e transmitir, em tempo real, parâmetros cinemáticos, geográficos e térmicos de um veículo. Na especificação formal do projeto foram definidos os seguintes requisitos funcionais e estruturais:

- **Aquisição de sensores:** leitura da aceleração e do giroscópio por I²C (MPU6050), das coordenadas GPS por UART (NEO-6M) e da temperatura, em formato analógico, pelo ADC (LM35Z).
- **Expansibilidade modular:** integração de barramentos e canais analógicos e digitais redundantes para sensores auxiliares (por exemplo, humidade ou percentagem de bateria), com espaço reservado para até dois sensores adicionais.
- **Processamento a baixo nível:** programação em C com configuração direta dos registos, relógio de quartzo externo de 16 MHz e intermitência de um LED a 1 Hz por interrupção de um temporizador.
- **Controlo térmico ativo:** regulação da velocidade de uma ventoinha de 5 V DC por sinal PWM, em função da temperatura, de forma autónoma e independente da ligação Wi-Fi.
- **Serialização e telemetria:** agregação das leituras numa cadeia de caracteres em formato JSON, enviada por comunicação série para o módulo Wi-Fi, que transmite os dados ao servidor local através do protocolo MQTT.
- **Visualização e hardware final:** painel dinâmico com mapa em tempo real e integração do circuito numa PCB, alimentada por uma *powerbank* de 5 V e alojada numa caixa impressa em 3D.

O cumprimento de cada requisito é analisado na [secção 6.1](#avaliacao-objetivos).

### 1.3 Estado da arte

Foi realizado um levantamento de trabalhos e produtos semelhantes, com o intuito de identificar as soluções existentes e de enquadrar as opções tomadas neste projeto.

- **Avaliação da condução através do diagrama G-G.** Vaiana *et al.* [[1]](#ref-1) recorrem ao acelerómetro e ao GPS de um telemóvel e representam as acelerações lateral e longitudinal num diagrama G-G, no qual uma área delimitada corresponde a uma condução segura. Este princípio constitui a base da pontuação adotada nos relatórios de viagem.
- **RaceCapture/Pro MK3** [[2]](#ref-2). Sistema comercial destinado à competição, com GPS até 50 Hz, acelerómetro e giroscópio de três eixos e transmissão opcional por rede móvel para uma plataforma na nuvem.
- **MQTT OBD Vehicle Telemetry** [[3]](#ref-3). Projeto aberto baseado num Arduino MKR1000, num adaptador OBD-II e num GPS NEO-6M, que transmite os dados por MQTT e os apresenta no Node-RED. Aproxima-se do presente projeto ao nível do servidor, mas não inclui a medição de acelerações.
- **Blackbox** [[4]](#ref-4). Projeto aberto baseado num ESP32-C3, numa unidade inercial e num GPS u-blox. A telemetria é apresentada num painel alojado no próprio módulo e as gravações podem ser exportadas em CSV.

| Característica | RaceCapture [[2]](#ref-2) | MQTT OBD [[3]](#ref-3) | Blackbox [[4]](#ref-4) | Este projeto |
| :--- | :---: | :---: | :---: | :---: |
| Posição e velocidade por GPS | Sim | Sim | Sim | Sim |
| Aceleração e velocidade angular | Sim | Não | Sim | Sim |
| Transmissão | Rede móvel (opcional) | MQTT | Wi-Fi local | Wi-Fi e MQTT |
| Painel em tempo real | Sim | Node-RED | No próprio módulo | Node-RED |
| Relatório automático com pontuação | — | — | — | Sim |
| Alertas de acidente | — | — | — | Sim |

*Tabela 1 – Comparação com projetos semelhantes. O traço indica que a função não é referida na fonte consultada.*
{: .legenda }

O projeto desenvolvido distingue-se em dois aspetos: a aquisição é realizada **sem recurso a bibliotecas de abstração**, por configuração direta dos registos do microcontrolador, e cada viagem é convertida num **relatório com pontuação, registo de incidentes e margem de erro**.

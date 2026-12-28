### 1.1 Apresentação e motivação

Quem conduz sente as acelerações, as travagens e as curvas, mas não as consegue medir. A telemetria automóvel resolve esse problema: recolhe as grandezas do veículo em andamento, envia-as sem fios e guarda-as para análise. É usada na competição, no diagnóstico técnico e na avaliação do estilo de condução.

Neste projeto desenvolvemos um sistema de telemetria completo, desde o sensor até ao relatório final:

- uma **placa no automóvel** lê a aceleração, a rotação, a posição, a velocidade, a temperatura, a luminosidade e o nível da bateria;
- um **módulo Wi-Fi** envia os dados cinco vezes por segundo e mostra o estado num pequeno ecrã;
- um **servidor** apresenta um painel ao vivo, grava a viagem, envia alertas de acidente e gera, no fim, um relatório em PDF com uma pontuação da condução.

O tema motivou-nos por juntar num só protótipo quase todos os periféricos estudados em LABSI (temporizadores, PWM, ADC, I²C e UART), programados diretamente nos registos do ATmega328P, e por poder ser testado em condições reais, na estrada.

### 1.2 Objetivos

Os objetivos foram definidos na proposta de projeto e divididos em duas fases.

| Fase | Objetivo |
| :--- | :--- |
| **1. Protótipo em breadboard** | Ler o GPS por UART, o acelerómetro por I²C e a temperatura pelo ADC |
| | Controlar uma ventoinha de 5 V por PWM, em função da temperatura |
| | Piscar um LED a exatamente 1 Hz com a interrupção de um temporizador |
| | Usar um relógio de 16 MHz e programar em C, ao nível dos registos |
| **2. Produto final** | Reunir as leituras numa mensagem JSON e enviá-la a um módulo Wi-Fi |
| | Mostrar os dados e a posição num painel web, em tempo real |
| | Passar o circuito para uma placa de circuito impresso (PCB), com alimentação por *powerbank* e caixa impressa em 3D |
| **Extras** | Manter o controlo da ventoinha mesmo sem Wi-Fi |
| | Guardar o histórico das viagens numa base de dados |

A avaliação de cada objetivo está na [secção 6.1](#avaliacao-objetivos).

### 1.3 Estado da arte

Procurámos projetos e trabalhos semelhantes, para perceber o que já existe e o que faria sentido fazer de forma diferente.

- **Avaliação da condução com o diagrama G-G.** Vaiana *et al.* [[1]](#ref-1) usam o acelerómetro e o GPS de um telemóvel e representam a aceleração lateral e a longitudinal num diagrama G-G. Os pontos dentro de uma área definida correspondem a uma condução segura. É a base da pontuação que usamos no nosso relatório de viagem.
- **RaceCapture/Pro MK3** [[2]](#ref-2). Sistema comercial para competição, com GPS até 50 Hz, acelerómetro e giroscópio de três eixos e envio opcional por rede móvel para uma plataforma na nuvem.
- **MQTT OBD Vehicle Telemetry** [[3]](#ref-3). Projeto aberto com um Arduino MKR1000, um adaptador OBD-II e um GPS NEO-6M. Envia os dados por MQTT e mostra-os no Node-RED. É o mais parecido com o nosso no lado do servidor, mas não mede acelerações.
- **Blackbox** [[4]](#ref-4). Projeto aberto com um ESP32-C3, uma unidade inercial e um GPS u-blox. Mostra a telemetria num painel servido pelo próprio módulo e exporta a gravação em CSV.

| Característica | RaceCapture [[2]](#ref-2) | MQTT OBD [[3]](#ref-3) | Blackbox [[4]](#ref-4) | Este projeto |
| :--- | :---: | :---: | :---: | :---: |
| Posição e velocidade por GPS | Sim | Sim | Sim | Sim |
| Aceleração e rotação | Sim | Não | Sim | Sim |
| Transmissão | Rede móvel (opcional) | MQTT | Wi-Fi local | Wi-Fi e MQTT |
| Painel ao vivo | Sim | Node-RED | No próprio módulo | Node-RED |
| Relatório automático com pontuação | — | — | — | Sim |
| Alertas de acidente | — | — | — | Sim |

*Tabela 1 – Comparação com projetos semelhantes. O traço indica que a fonte consultada não refere essa função.*
{: .legenda }

O nosso projeto distingue-se em dois pontos: a aquisição é feita **sem bibliotecas**, diretamente nos registos do microcontrolador, e o sistema não termina no painel, porque transforma cada viagem num **relatório com pontuação, incidentes e margem de erro**.

### 1.4 Organização do relatório

A secção 2 apresenta a arquitetura e as interfaces entre os blocos. A secção 3 descreve o hardware e as duas montagens. A secção 4 explica o software do microcontrolador, do módulo Wi-Fi e do servidor. A secção 5 mostra os resultados na estrada e a secção 6 faz a análise crítica e aponta as melhorias futuras.

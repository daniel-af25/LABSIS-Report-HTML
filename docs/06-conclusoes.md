### 6.1 Avaliação dos objetivos {: #avaliacao-objetivos }

Desenvolvemos um sistema de telemetria que funciona de ponta a ponta: mede no automóvel, transmite, mostra ao vivo, grava e gera um relatório. Foi testado na estrada, com cerca de 77 km e 1 h 36 min de viagens analisadas.

| Objetivo | Estado | Observações |
| :--- | :---: | :--- |
| Leitura do GPS por UART | Cumprido | A 5 Hz, com verificação da soma de controlo |
| Leitura do acelerómetro por I²C | Cumprido | 200 leituras por segundo, com média |
| Leitura da temperatura pelo ADC | Cumprido | Com referência de 1,1 V |
| Ventoinha controlada por PWM | Parcial | Feito no programa e usado na breadboard; falta montar e testar na PCB |
| LED a 1 Hz por interrupção | Cumprido | Timer0 |
| Programação em C com registos e relógio de 16 MHz | Cumprido | Sem bibliotecas Arduino no ATmega328P |
| Mensagem JSON enviada para o módulo Wi-Fi | Cumprido | 5 Hz |
| Painel web com mapa em tempo real | Cumprido | Node-RED |
| PCB dedicada | Cumprido | Versão V3, usada a 28 de dezembro |
| Alimentação autónoma | Cumprido | *Powerbank* de 5 V |
| Caixa impressa em 3D | Parcial | Impressa, mas ainda não usada em viagem |
| Ventoinha independente do Wi-Fi | Cumprido | O controlo está todo no ATmega328P |
| Histórico das viagens | Cumprido | Base de dados SQLite |

*Tabela 17 – Avaliação dos objetivos.*
{: .legenda }

Fizemos também funções que não estavam na proposta: ecrã local, sensor de luminosidade, atualização por Wi-Fi, alertas de acidente e relatório automático com pontuação.

**O que mudou em relação ao plano.** Trocámos os pedidos HTTP pelo protocolo MQTT, mais adequado a um envio contínuo de mensagens pequenas, e o servidor em Python pelo Node-RED. O sensor de humidade foi substituído pelo de luminosidade. O carregamento direto a partir da rede de 230 V foi abandonado e usamos uma *powerbank*, que é mais simples e segura.

### 6.2 Análise crítica

**O que correu bem.** Separar as funções em dois microcontroladores tornou o sistema robusto: as falhas de rede não afetam a aquisição. Dispensar bibliotecas obrigou-nos a compreender cada periférico e permitiu resolver problemas que elas escondem, como o erro de velocidade da UART ou a mudança de referência do ADC.

**O que correu menos bem.** O ensaio de 28 de dezembro mostrou limitações que não eram visíveis na bancada:

- a placa foi montada ao contrário e o suporte soltou-se, o que obrigou a corrigir os dados;
- perdeu-se cerca de 10 % do tempo de gravação em falhas curtas;
- o GPS parou 31 s na ida e 24 s na volta.

**O que aprendemos.** Um acelerómetro só é útil se a sua orientação for conhecida e fixa. A mecânica é tão importante como o programa. Aprendemos também a desconfiar dos dados: foi a comparação entre sensores independentes (GPS, giroscópio e acelerómetro) que revelou o erro de montagem.

**Limitação principal.** A pontuação é provisória. Ainda não a validámos com conduções calma e agressiva no mesmo percurso.

### 6.3 Ponto de situação de cada subsistema

| Subsistema | Situação | O que falta |
| :--- | :--- | :--- |
| Sensores e processamento | Funcional, testado na estrada | Calibrar o acelerómetro, fixar a placa e ligar o botão e a medição da bateria |
| Potência | Funcional na breadboard | Montar o MOSFET e ensaiar a ventoinha na PCB |
| Comunicação | Funcional, com falhas curtas | Guardar os dados durante as falhas |
| Servidor e painel | Funcional | Proteger o acesso e recuperar viagens interrompidas |
| Relatório e pontuação | Funcional, provisório | Validar com ensaios controlados |
| Mecânica | Caixa impressa | Montar e ensaiar na estrada |

*Tabela 18 – Ponto de situação.*
{: .legenda }

### 6.4 Melhorias futuras

As melhorias seguintes foram **identificadas durante os ensaios, mas não foram implementadas**, por falta de tempo.

#### Hardware

- **Caixa rígida com marca de orientação**, para a placa não poder ser montada ao contrário nem mover-se.
- **Conectores com fixação**, porque as paragens do GPS podem ter origem num mau contacto.
- **Melhor recetor GPS**, com maior frequência de atualização.
- **Calibração do acelerómetro em seis posições.** Com o automóvel parado, o sensor mediu 1,07 g em vez de 1 g.

#### Programa do ATmega328P

- **Enviar os picos verticais** (mínimo e máximo), porque a média de 200 ms esconde impactos curtos, como as lombas.
- **Autoteste no arranque**: verificar os sensores e a orientação da placa antes de permitir a gravação.
- **Base de tempo própria**, para a hora não parar quando o GPS para.
- **Detetar o LM35 desligado**, que hoje continua a dar um valor.

#### Comunicação (ESP8266)

- **Guardar os dados localmente e reenviá-los** quando a ligação volta, para recuperar os 10 % perdidos.
- **MQTT cifrado (TLS), com utilizador e palavra-passe.**
- **Voltar a ligar sem abrir a página de configuração** durante a condução, porque ela pode interromper o envio até 3 minutos.
- **Retirar as palavras-passe do código.**

#### Servidor (Node-RED)

- **Acesso remoto seguro** ao painel, por VPN, e palavra-passe no editor.
- **Recuperar uma viagem** se o Node-RED reiniciar durante a gravação.
- **Detetar automaticamente a placa solta ou invertida** e avisar o condutor. A comparação da Figura 31 pode ser a base deste teste.
- **Detetar acidentes pelos valores de pico**, e não pelas médias de 200 ms.

#### Pontuação

- **Dar mais peso à pior área.** Hoje, quem falha numa só área ainda pode chegar a 84 pontos.
- **Confirmar as derrapagens com o percurso do GPS**, para evitar falsas deteções quando a placa se move.
- **Penalização gradual**, que comece antes do limite e tenha em conta a duração e a velocidade.
- **Validar os limites** com viagens reais no mesmo percurso: calma, rápida e sobre lombas conhecidas.
- **Considerar o contexto**: piso molhado, limites de velocidade e medida real dos pneus.

#### Simulador

- **Combinar o GPS e a unidade inercial com um filtro de Kalman**, para estimar melhor a posição sem GPS.
- **Encaixar o percurso nas estradas do mapa**, para corrigir os desvios do GPS.
- **Usar as mesmas regras do servidor** para as paragens do GPS e para os trechos com a placa solta.

**Prioridades.** Se continuássemos o projeto, começaríamos por cinco pontos: caixa e conectores, gravação local, validação da pontuação, picos verticais e filtro de Kalman.

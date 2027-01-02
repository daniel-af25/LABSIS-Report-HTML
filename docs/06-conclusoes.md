### 6.1 Avaliação dos objetivos {: #avaliacao-objetivos }

Foi desenvolvido um sistema de telemetria funcional em toda a cadeia, desde a medição no automóvel até ao relatório da viagem. Os requisitos definidos na especificação foram cumpridos, conforme se resume na Tabela 13.

| Requisito | Estado | Concretização |
| :--- | :---: | :--- |
| Aquisição de sensores | Cumprido | MPU6050 a 200 leituras por segundo, NEO-6M a 5 Hz e LM35Z com referência de 1,1 V |
| Expansibilidade modular | Cumprido | Luminosidade e bateria integradas; conector J7 disponível para novos sensores |
| Processamento a baixo nível | Cumprido | Programa em C ao nível dos registos, relógio de 16 MHz e LED a 1 Hz por interrupção |
| Controlo térmico ativo | Cumprido | Ventoinha regulada por PWM no ATmega328P, sem dependência do Wi-Fi |
| Serialização e telemetria | Cumprido | Mensagem JSON a 5 Hz transmitida por MQTT; quebras pontuais da ligação móvel em autoestrada originaram perda de cerca de 10 % das amostras a 28/12 |
| Visualização e hardware final | Cumprido | Painel com mapa em tempo real, PCB, *powerbank* e caixa impressa em 3D |

*Tabela 13 – Avaliação dos requisitos do projeto.*
{: .legenda }

Foram ainda implementadas funções não previstas inicialmente: ecrã local, atualização por Wi-Fi, base de dados, alertas de acidente e relatório automático com pontuação. O sensor de humidade considerado na fase de especificação foi substituído pelo de luminosidade.

### 6.2 Análise crítica

A separação das funções por dois microcontroladores revelou-se adequada, uma vez que as falhas de rede não afetam a aquisição. A programação sem bibliotecas exigiu um conhecimento aprofundado de cada periférico e permitiu resolver questões que estas normalmente ocultam, como o erro de velocidade da UART ou a mudança de referência do ADC.

Os ensaios em estrada evidenciaram aspetos que não eram observáveis em bancada. A utilização de um suporte provisório antes da montagem definitiva na caixa 3D exigiu alinhar a orientação inercial após a viagem, e as quebras pontuais da rede móvel em autoestrada originaram perda de cerca de 10 % das amostras transmitidas por MQTT. Concluiu-se que a fixação mecânica e a orientação do acelerómetro são tão determinantes como o programa — justificando a montagem final em caixa — e que um *buffer* local no ESP8266 será prioritário para eliminar perdas em viagem.

A pontuação é reprodutível e apresenta sempre uma margem de erro, mas revelou-se sensível aos limites atribuídos a cada automóvel. Os seus limiares são considerados provisórios até serem aferidos com uma condução de referência, no mesmo percurso e com o mesmo automóvel.

### 6.3 Ponto de situação e melhorias futuras

A Tabela 14 apresenta o estado de cada subsistema e as melhorias identificadas durante os ensaios, propostas para uma versão futura.

| Subsistema | Situação | Melhorias propostas |
| :--- | :--- | :--- |
| **Hardware e mecânica** | PCB e caixa concluídas e ensaiadas | Marca de orientação na caixa; conectores com fixação; recetor GPS com maior frequência; calibração do acelerómetro em seis posições (1,07 g medidos com o automóvel parado) e da referência do ADC; conversão de nível nos dois sentidos |
| **Programa do ATmega328P** | Funcional | Envio dos picos verticais, que a média de 200 ms atenua (lombas); autoteste dos sensores e da orientação no arranque; base de tempo própria, independente do GPS; deteção do LM35 desligado |
| **Comunicação (ESP8266)** | Funcional, com falhas curtas de gravação | Armazenamento local e reenvio dos dados; MQTT cifrado (TLS) e com autenticação; restabelecimento da ligação sem abrir o portal de configuração; credenciais fora do código |
| **Servidor (Node-RED)** | Funcional | Acesso remoto seguro (VPN) e palavra-passe no editor; recuperação de viagens após reinício; deteção automática de placa solta ou invertida, com base na coerência entre a aceleração lateral medida e o produto (v × ω) / g; deteção de acidentes por valores de pico |
| **Pontuação** | Funcional, com limiares provisórios | Maior peso da pior área (atualmente, uma falha numa única área permite ainda 84 pontos devido ao piso mínimo de 20); confirmação das derrapagens com o GPS; penalização gradual; aferição em percurso fixo; consideração do piso molhado, dos limites de velocidade e preenchimento completo da medida dos pneus no catálogo (omissa nos registos do Audi A3, que usam o valor por omissão) |
| **Simulador (extra)** | Funcional | Filtro de Kalman para combinar GPS e unidade inercial; ajuste do percurso às estradas; unificação completa de `computeDynamicKammLimits` num único módulo (eliminando a cópia local em `generate_trip_debrief.js`) |

*Tabela 14 – Ponto de situação e melhorias propostas por subsistema.*
{: .legenda }

Consideram-se prioritários o armazenamento local dos dados, a aferição da pontuação e o envio dos valores de pico.

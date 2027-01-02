/*
 * Telemetria Automovel LABSIS - ponte Wi-Fi (Wemos D1 mini / ESP8266)
 *
 * O Arduino Nano / ATmega328P le os sensores e envia uma linha JSON cinco vezes por segundo. Este programa:
 *   1. encaminha cada linha, sem alteracoes, para o Node-RED via Wi-Fi (protocolo MQTT);
 *   2. mostra os valores principais e o estado da gravacao num pequeno ecra OLED;
 *   3. aceita novo firmware por Wi-Fi (OTA, "over the air"), mantendo a caixa impressa em 3D fechada.
 *
 *   Pino (Wemos/D1)   Ligado a
 *   ----------------  ------------------------------------------------------------
 *   D7 (GPIO13)       Entrada serie: linhas JSON vindas do ATmega328P, 115200 bps
 *   D8 (GPIO15)       Saida serie (nao utilizada por este programa)
 *   D2 (GPIO4)        Dados I2C do OLED (SDA)
 *   D1 (GPIO5)        Relogio I2C do OLED (SCL)
 *
 *   ATmega328P --serie--> ESP8266 --MQTT "telemetry_01"--> Node-RED (painel, base de dados)
 *                         ESP8266 <--MQTT "rec_status"---- Node-RED (esta a gravar?)
 *
 * Como as linhas sao encaminhadas tal como chegam, qualquer novo campo enviado pelo ATmega328P
 * (por exemplo "lux") chega ao Node-RED sem alterar este programa, desde que caiba no buffer MQTT.
 */
#include <Arduino.h>
#include <ESP8266WiFi.h>
#include <ESP8266mDNS.h>             // Nome na rede local: esp-telemetry.local
#include <ESP8266WebServer.h>        // Pagina de estado na porta 80
#include <ESP8266HTTPUpdateServer.h> // Envio de firmware pelo navegador (/update)
#include <ArduinoOTA.h>              // Envio de firmware pelo PlatformIO
#include <PubSubClient.h>            // Cliente MQTT
#include <WiFiManager.h>             // Portal de configuracao para escolher o Wi-Fi pelo telemovel
#include <EEPROM.h>                  // Definicoes que se mantem apos corte de energia
#include <Wire.h>                    // Barramento I2C do ecra OLED
#include <Adafruit_GFX.h>            // Texto e primitivas graficas
#include <Adafruit_SSD1306.h>        // Controlador do ecra OLED

// =====================================================================
// 0. CREDENCIAIS WI-FI, MQTT E OTA POR OMISSAO (EDITAR ANTES DE GRAVAR)
// =====================================================================
// Credenciais do ponto de acesso por omissao usadas no primeiro arranque
// (quando a Flash Wi-Fi esta vazia) ou ao repor definicoes pelo portal WiFiManager.
const char* DEFAULT_SSID        = "<SSID>";
const char* DEFAULT_PASSWORD    = "<PALAVRA_PASSE_WIFI>";
const char* DEFAULT_MQTT_SERVER = "<ENDERECO_DO_BROKER>";
const uint16_t DEFAULT_MQTT_PORT = 1883;

// Definicoes de atualizacao sem fios (OTA):
// - O PlatformIO usa OTA_HOSTNAME + OTA_PASSWORD (protocolo espota)
// - O envio pelo navegador em http://<IP>/update usa OTA_USER + OTA_PASSWORD
const char* OTA_HOSTNAME = "esp-telemetry";
const char* OTA_USER     = "admin";
const char* OTA_PASSWORD = "<PALAVRA_PASSE_OTA>";

// Topicos MQTT:
// - topic_telemetry : ESP8266 -> Node-RED, fluxo JSON de telemetria a 5 Hz
// - topic_debug     : ESP8266 -> Node-RED, estado ONLINE/OFFLINE e diagnostico a cada 10 s
// - topic_rec_status: Node-RED -> ESP8266, estado de gravacao "1"/"0". E "retained": o broker guarda
//                     o ultimo valor e envia-o assim que o ESP8266 se liga
const char* topic_telemetry  = "isep/labsis/telemetry_01";
const char* topic_debug      = "isep/labsis/debug_01";
const char* topic_rec_status = "isep/labsis/rec_status";

// =====================================================================
// 1. CONFIGURACAO DO ECRA OLED I2C (128x64 BICOLOR AMARELO / AZUL)
// =====================================================================
// Divisao fisica nos modulos SSD1306 bicolores:
// - 16 px superiores (Y = 0..15) : faixa amarela (Wi-Fi, RSSI, estado MQTT, bateria)
// - 48 px inferiores (Y = 16..63): faixa azul (sinal GPS, REC ON/OFF, temperatura, velocidade)
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1       // O modulo nao tem pino de reset separado
#define SCREEN_ADDRESS 0x3C // Endereco I2C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
bool oled_ok = false; // Fica false se o ecra nao responder; o resto do programa continua a funcionar

// Estado da telemetria mostrado no OLED (atualizado a partir do JSON UART e do MQTT)
char current_gps_status = 'V';       // 'A' = Fix GPS valido, 'V' = A procurar
char current_temp_str[10]  = "--.-"; // Ultima temperatura medida pela placa (C)
char current_speed_str[10] = "--.-"; // Ultima velocidade do veiculo (km/h), "--.-" = desconhecida
uint8_t current_battery    = 100;    // Nivel da bateria em percentagem (25, 50, 75, 100)
bool current_rec_active    = false;  // True quando o Node-RED confirma REC ON

// Mostra "NO DATA" no OLED se o ATmega328P deixar de enviar linhas. 3 s da folga confortavel
// acima de qualquer pausa de arranque ou recuperacao.
const uint32_t NANO_TIMEOUT_MS = 3000;
uint32_t last_line_ms = 0;  // millis() da ultima linha JSON valida
bool nano_data_ok = false;  // False no arranque e apos NANO_TIMEOUT_MS sem linhas

// =====================================================================
// 2. PERSISTENCIA EEPROM, SERVIDOR OTA E ESTADO DA COMUNICACAO
// =====================================================================
#define EEPROM_SIZE 64          // Bytes reservados; a estrutura Settings ocupa 48
#define EEPROM_MAGIC 0x4C414256 // "LABV": se nao existir, a EEPROM ainda nao foi escrita por nos

// Definicoes guardadas em EEPROM. O nome e a palavra-passe do Wi-Fi sao geridos pelo proprio ESP8266.
struct Settings {
  uint32_t magic;
  char mqtt_server[40];
  uint16_t mqtt_port;
};

Settings config;
bool shouldSaveConfig = false; // Ativado pelo callback do WiFiManager quando se carrega em Save

WiFiClient espClient;           // Ligacao TCP...
PubSubClient client(espClient); // ...e o cliente MQTT que a utiliza

// Servidor web interno na porta 80 + atualizacao de firmware por HTTP (/update)
// Nota: e parado automaticamente antes de o WiFiManager abrir o portal na porta 80
ESP8266WebServer otaServer(80);
ESP8266HTTPUpdateServer httpUpdater;

// Buffer nao-bloqueante de rececao UART (512 B suportam tramas JSON a 5 Hz sem alocacao dinamica)
char rx_buffer[512];
uint16_t rx_index = 0; // Caracteres da linha atual ja recebidos

// Contadores de diagnostico e temporizadores nao-bloqueantes
// (os tempos vem de millis(); a diferenca mantem-se valida quando millis() da a volta aos 49 dias)
uint32_t total_lines_received = 0; // Linhas validas recebidas desde o arranque
uint32_t last_heartbeat = 0;       // Instante da ultima mensagem de diagnostico
uint32_t last_mqtt_retry = 0;      // Instante da ultima tentativa de ligacao MQTT
uint8_t mqtt_fail_count = 0;       // Falhas consecutivas, mostradas no OLED como M:E#

// Flags de execucao OTA
bool ota_in_progress = false;      // Envio via PlatformIO a decorrer: pausa as restantes tarefas
bool ota_services_started = false; // Servidor web e mDNS ativos

// Temporizacoes:
// 30 falhas MQTT seguidas, espacadas de pelo menos 2 s, dao cerca de 1 minuto para iniciar o broker
// ou enviar firmware antes de abrir o portal de configuracao
const uint8_t MAX_MQTT_FAILS       = 30;
const uint32_t MQTT_RETRY_INTERVAL = 2000;  // 2 s entre tentativas de ligacao MQTT
const uint32_t HEARTBEAT_INTERVAL  = 10000; // Intervalo de 10 s entre mensagens de diagnostico
const uint32_t IP_SPLASH_MS        = 2500;  // 2,5 s de ecra inicial com IP/mDNS apos ligar ao Wi-Fi

// Declaracoes previas para manter a ordem de compilacao C++/Arduino
void stopOtaServices();
void startOtaServices();
void updateTelemetryOLED();

// =====================================================================
// 3. AUXILIARES DO ECRA OLED E PARSER JSON UART (SEM ALOCACAO DINAMICA)
// =====================================================================

// Ecra mostrado durante a tentativa inicial de ligacao ao Wi-Fi
void showBootConnecting() {
  if (!oled_ok) return;
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(4, 24);
  display.print(F("Connecting"));
  display.display();
}

// Ecra do portal cativo mostrado quando o Wi-Fi/MQTT falha e abre o modo AP
void showPortalScreen() {
  if (!oled_ok) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 4);
  display.print(F("WiFi: AP Portal Mode"));
  display.drawLine(0, 15, 128, 15, SSD1306_WHITE);
  display.setCursor(0, 24);
  display.print(F("SSID: ESP-Telemetry-Setup"));
  display.setCursor(0, 40);
  display.print(F("IP:   192.168.4.1"));
  display.display();
}

// Ecra temporario (2,5 s) apos ligar ao Wi-Fi com o IP e hostname mDNS para OTA
void showOtaReadyScreen() {
  if (!oled_ok) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  // Faixa superior amarela (Y = 0..15)
  display.setCursor(0, 4);
  display.print(F("WiFi Connected"));
  display.drawLine(0, 15, 128, 15, SSD1306_WHITE);

  // Faixa inferior azul (Y = 16..63): IP, nome mDNS e rota Web OTA
  display.setCursor(0, 22);
  display.print(F("IP: "));
  display.print(WiFi.localIP().toString());
  display.setCursor(0, 36);
  display.print(OTA_HOSTNAME);
  display.print(F(".local"));
  display.setCursor(0, 50);
  display.print(F("OTA: /update Ready"));
  display.display();
}

// Barra de progresso em ecra inteiro durante a atualizacao sem fios (OTA)
void showOtaProgressScreen(uint8_t pct) {
  if (!oled_ok) return;
  if (pct > 100) pct = 100;

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  // Faixa superior amarela
  display.setCursor(6, 4);
  display.print(F("OTA FIRMWARE UPDATE"));
  display.drawLine(0, 15, 128, 15, SSD1306_WHITE);

  // Faixa inferior azul: percentagem + barra de progresso de 120x12 px
  display.setCursor(26, 25);
  display.print(F("Progress: "));
  display.print(pct);
  display.print(F("%"));

  display.drawRect(4, 42, 120, 12, SSD1306_WHITE);
  uint8_t fill_w = (uint8_t)(((uint16_t)pct * 116U) / 100U);
  if (fill_w > 0) {
    display.fillRect(6, 44, fill_w, 8, SSD1306_WHITE);
  }
  display.display();
}

// Ecra de duas linhas usado no fim da atualizacao OTA ou em caso de erro
void showOtaMessageScreen(const __FlashStringHelper* line1, const __FlashStringHelper* line2) {
  if (!oled_ok) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(6, 4);
  display.print(F("OTA FIRMWARE UPDATE"));
  display.drawLine(0, 15, 128, 15, SSD1306_WHITE);
  display.setCursor(4, 28);
  display.print(line1);
  display.setCursor(4, 44);
  display.print(line2);
  display.display();
}

// Desenha 4 barras de sinal Wi-Fi na faixa amarela (X: 57..67, Y: 3..12).
// O RSSI e a potencia recebida em dBm: sempre negativo e mais proximo de 0 significa melhor sinal.
// Cada barra nao atingida e desenhada apenas como um ponto.
void drawRSSIBars(int32_t rssi) {
  uint8_t bars = 0;
  if (rssi >= -60)      bars = 4;
  else if (rssi >= -70) bars = 3;
  else if (rssi >= -80) bars = 2;
  else if (rssi > -100) bars = 1;

  for (uint8_t b = 0; b < 4; b++) {
    uint8_t bar_h = (b + 1) * 2 + 2; // Alturas das barras: 4, 6, 8, 10 px
    uint8_t x = 57 + (b * 3);        // 2 px de largura + 1 px de espaco
    uint8_t y = 13 - bar_h;          // Alinhadas pela base em Y = 13

    if (b < bars) {
      display.fillRect(x, y, 2, bar_h, SSD1306_WHITE);
    } else {
      display.drawPixel(x, 12, SSD1306_WHITE);
    }
  }
}

// Desenha o icone horizontal da bateria no canto superior direito (X: 104..126, Y: 3..12).
// O ATmega328P envia 25, 50, 75 ou 100: 1 barra <= 25%, 2 <= 50%, 3 <= 75%, 4 <= 100%.
void drawBatteryIcon(uint8_t bat_pct) {
  display.drawRect(104, 3, 20, 10, SSD1306_WHITE);     // Contorno principal da bateria
  display.fillRect(124, 6, 2, 4, SSD1306_WHITE);       // Polo positivo

  uint8_t portions = 0;
  if (bat_pct == 0)         portions = 0;
  else if (bat_pct <= 25)   portions = 1;
  else if (bat_pct <= 50)   portions = 2;
  else if (bat_pct <= 75)   portions = 3;
  else                      portions = 4;

  // Quatro segmentos de 3x6 px espacados de 1 px (X = 106, 110, 114, 118)
  for (uint8_t i = 0; i < portions; i++) {
    display.fillRect(106 + (i * 4), 5, 3, 6, SSD1306_WHITE);
  }
}

// Atualiza o ecra principal de telemetria a 5 Hz:
// - Faixa amarela (Y: 0..15): estado Wi-Fi + barras RSSI + estado MQTT (M:OK/M:E#) + bateria
// - Faixa azul    (Y: 16..63): sinal GPS + estado REC ON/OFF + temperatura + velocidade
// As funcoes graficas escrevem em RAM; display.display() envia a imagem completa para o OLED.
void updateTelemetryOLED() {
  if (!oled_ok || ota_in_progress) return; // Durante um envio OTA mostra apenas a barra de progresso
  display.clearDisplay();

  // --- 1. BARRA SUPERIOR AMARELA DE ESTADO (0..15 px) ---
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 4);

  if (WiFi.status() == WL_CONNECTED) {
    display.print(F("WiFi:Conn")); // 9 caracteres (54 px -> X: 0..53)
    drawRSSIBars(WiFi.RSSI());     // Barras de sinal (X: 57..67)

    // Indicador do estado MQTT (X: 71..101, a esquerda da bateria em X: 104)
    if (client.connected()) {
      display.setCursor(74, 4);
      display.print(F("M:OK"));
    } else {
      // Caixa invertida alarga ligeiramente quando mqtt_fail_count >= 10 (2 digitos)
      uint8_t box_x = (mqtt_fail_count >= 10) ? 71 : 72;
      uint8_t box_w = (mqtt_fail_count >= 10) ? 31 : 27;
      display.fillRect(box_x, 2, box_w, 11, SSD1306_WHITE);
      display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
      display.setCursor(box_x + 2, 4);
      display.print(F("M:E"));
      display.print(mqtt_fail_count);
      display.setTextColor(SSD1306_WHITE);
    }
  } else {
    display.print(F("WiFi:Wait"));
  }

  drawBatteryIcon(current_battery); // Icone da bateria no canto superior direito (X: 104..126)
  display.drawLine(0, 15, 128, 15, SSD1306_WHITE); // Linha divisoria amarelo/azul

  // --- 2. AREA AZUL DE TELEMETRIA (16..63 px) ---
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  // Linha 1 (Y = 22): estado GPS a esquerda (X: 0..77) + REC ON/OFF a direita (X: 84..125)
  display.setCursor(0, 22);
  if (!nano_data_ok) {
    display.print(F("NO DATA"));
  } else if (current_gps_status == 'A') {
    display.print(F("FIXED GPS"));
  } else {
    display.print(F("Searching GPS"));
  }

  // Estado da gravacao confirmado pelo Node-RED (nao apenas pelo botao): texto preto em caixa cheia quando ON
  if (current_rec_active) {
    display.fillRect(84, 20, 42, 11, SSD1306_WHITE);
    display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
    display.setCursor(87, 22);
    display.print(F("REC ON"));
    display.setTextColor(SSD1306_WHITE);
  } else {
    display.setCursor(84, 22);
    display.print(F("REC OFF"));
  }

  // Linha 2 (Y = 36): temperatura em graus Celsius
  display.setCursor(0, 36);
  display.print(F("Temp : "));
  display.print(nano_data_ok ? current_temp_str : "--.-");
  display.print(F(" "));
  display.cp437(true);
  display.write(248); // Simbolo de grau na tabela CP437
  display.print(F("C"));

  // Linha 3 (Y = 50): velocidade do veiculo em km/h
  display.setCursor(0, 50);
  display.print(F("Speed: "));
  display.print(nano_data_ok ? current_speed_str : "--.-");
  display.print(F(" km/h"));

  display.display();
}

// Le "status", "temp", "speed" e "battery_life" diretamente da linha JSON.
// Como so sao necessarios quatro campos, procurar pelo nome evita usar uma biblioteca JSON
// e evita criar objetos String (alocar memoria 5 vezes por segundo fragmentaria o heap).
// Se um campo faltar, mantem-se o valor anterior.
void parseFieldsForOLED(const char* json) {
  // 1. Extrair "status":"X"
  const char* p_status = strstr(json, "\"status\":\"");
  if (p_status != nullptr) {
    current_gps_status = p_status[10]; // Primeiro caracter apos "status":" (10 caracteres)
  }

  // 2. Extrair "temp":XX.X
  const char* p_temp = strstr(json, "\"temp\":");
  if (p_temp != nullptr) {
    p_temp += 7; // Salta "temp":
    uint8_t i = 0;
    while (*p_temp != '\0' && *p_temp != ',' && *p_temp != '}' && *p_temp != ' ' && i < (sizeof(current_temp_str) - 1)) {
      current_temp_str[i++] = *p_temp++;
    }
    current_temp_str[i] = '\0';
  }

  // 3. Extrair "speed":"XX.X"
  const char* p_speed = strstr(json, "\"speed\":\"");
  if (p_speed != nullptr) {
    p_speed += 9; // Salta "speed":" incluindo a aspa de abertura
    uint8_t i = 0;
    while (*p_speed != '\0' && *p_speed != '\"' && *p_speed != ',' && i < (sizeof(current_speed_str) - 1)) {
      current_speed_str[i++] = *p_speed++;
    }
    current_speed_str[i] = '\0';
    if (i == 0) {
      strcpy(current_speed_str, "--.-"); // Velocidade vazia: sem fix GPS valido
    }
  }

  // 4. Extrair "battery_life":XX
  const char* p_bat = strstr(json, "\"battery_life\":");
  if (p_bat != nullptr) {
    p_bat += 15; // Salta "battery_life":
    int val = atoi(p_bat);
    if (val >= 0 && val <= 100) {
      current_battery = (uint8_t)val;
    }
  }
}

// =====================================================================
// 4. CALLBACK MQTT (NODE-RED -> ESP8266, ESTADO DA GRAVACAO)
// =====================================================================

// Executado quando o Node-RED publica nos topicos subscritos (isep/labsis/rec_status).
// A viagem pode ser iniciada pelo botao na placa ou pelo painel, e o Node-RED confirma o estado.
// Mostrar a resposta do servidor garante que "REC ON" so aparece quando esta mesmo a gravar.
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  if (strcmp(topic, topic_rec_status) == 0 && length > 0) {
    bool next_rec = (payload[0] == '1'); // O payload nao termina em '\0', le apenas o primeiro byte
    if (next_rec != current_rec_active) {
      current_rec_active = next_rec;
      updateTelemetryOLED();
    }
  }
}

// =====================================================================
// 5. SERVICOS OTA SEM FIOS (ArduinoOTA + HTTP /update + mDNS)
// =====================================================================
// Duas formas de atualizar o firmware, ambas com palavra-passe e apenas na mesma rede local:
//   - PlatformIO:  pio run -e ota -t upload   (mostra barra de progresso no OLED)
//   - Navegador:   http://<IP>/update         (dispensa PlatformIO; sem barra de progresso)
// O novo programa e gravado ao lado do atual e so o substitui no reinicio seguinte se chegar completo.
// Uma falha mantem o firmware anterior operacional.

// Para o servidor Web OTA e o mDNS na porta 80 para o portal do WiFiManager poder usa-la.
void stopOtaServices() {
  if (ota_services_started) {
    otaServer.stop();
    MDNS.end();
    ota_services_started = false;
  }
}

// Serve uma pagina leve de estado em http://<IP>/ com ligacao direta para /update
void handleRootHttp() {
  String html = F("<!DOCTYPE html><html><head><meta charset='utf-8'>"
                  "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                  "<title>LABSIS ESP8266 Telemetry</title>"
                  "<style>body{font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;}"
                  "a.btn{display:inline-block;margin-top:14px;padding:12px 18px;background:#2563eb;"
                  "color:#fff;text-decoration:none;border-radius:6px;font-weight:700;}</style></head><body>"
                  "<h2>LABSIS Telemetry Bridge (ESP8266)</h2>");
  html += F("<p><b>Hostname:</b> ");
  html += OTA_HOSTNAME;
  html += F(".local</p><p><b>IP:</b> ");
  html += WiFi.localIP().toString();
  html += F("</p><p><b>Wi-Fi RSSI:</b> ");
  html += String(WiFi.RSSI());
  html += F(" dBm</p><p><b>MQTT:</b> ");
  html += client.connected() ? F("Connected") : F("Reconnecting");
  html += F("</p><p><b>Recording:</b> ");
  html += current_rec_active ? F("REC ON") : F("REC OFF");
  html += F("</p><a class='btn' href='/update'>Upload New Firmware (.bin)</a></body></html>");
  otaServer.send(200, "text/html", html);
}

// Inicializa ArduinoOTA (espota), rota HTTP /update e mDNS,
// e mostra o ecra com IP/hostname durante 2,5 s ja pronto a aceitar pedidos OTA.
void startOtaServices() {
  static uint8_t last_ota_pct = 255;

  // Configuracao dos eventos de inicio, progresso, fim e erro OTA
  ArduinoOTA.setHostname(OTA_HOSTNAME);
  ArduinoOTA.setPassword(OTA_PASSWORD);

  ArduinoOTA.onStart([]() {
    ota_in_progress = true;
    last_ota_pct = 255;
    // Liberta sockets/buffers para maximizar a estabilidade da escrita em Flash
    if (client.connected()) {
      client.disconnect();
    }
    otaServer.stop();
    showOtaProgressScreen(0);
  });

  ArduinoOTA.onProgress([](unsigned int progress, unsigned int total) {
    uint8_t pct = (total > 0) ? (uint8_t)((progress * 100U) / total) : 0;
    // Redesenha o OLED apenas de 5% em 5% (e aos 100%) para o I2C nao atrasar a escrita em Flash
    if (last_ota_pct == 255 || pct == 100 || (pct >= last_ota_pct + 5)) {
      last_ota_pct = pct;
      showOtaProgressScreen(pct);
    }
  });

  // A biblioteca reinicia automaticamente o ESP8266 apos esta funcao
  ArduinoOTA.onEnd([]() {
    showOtaMessageScreen(F("OTA Complete!"), F("Rebooting ESP..."));
    delay(500);
  });

  // Mostra o erro durante 1,5 s e regressa ao funcionamento normal com o firmware atual
  ArduinoOTA.onError([](ota_error_t error) {
    ota_in_progress = false;
    (void)error;
    showOtaMessageScreen(F("OTA Upload Failed"), F("Check WiFi / Auth"));
    delay(1500);
    otaServer.begin();
    updateTelemetryOLED();
  });

  ArduinoOTA.begin();

  // Regista a pagina de estado "/" e o formulario protegido "/update"
  otaServer.on("/", HTTP_GET, handleRootHttp);
  httpUpdater.setup(&otaServer, "/update", OTA_USER, OTA_PASSWORD);
  otaServer.begin();

  if (MDNS.begin(OTA_HOSTNAME)) {
    MDNS.addService("http", "tcp", 80);
  }

  ota_services_started = true;

  // Mostra IP e esp-telemetry.local durante 2,5 s mantendo o OTA recetivo
  showOtaReadyScreen();
  uint32_t splash_start = millis();
  while ((millis() - splash_start) < IP_SPLASH_MS) {
    ArduinoOTA.handle();
    if (ota_in_progress) return;
    otaServer.handleClient();
    MDNS.update();
    yield();
  }
  updateTelemetryOLED();
}

// =====================================================================
// 6. PERSISTENCIA EEPROM E PORTAL DE CONFIGURACAO WI-FI
// =====================================================================

// Chamado pelo WiFiManager quando o utilizador carrega em Save no portal
void saveConfigCallback() {
  shouldSaveConfig = true;
}

// Escreve as definicoes na EEPROM; commit() grava efetivamente em Flash
void saveSettings() {
  config.magic = EEPROM_MAGIC;
  EEPROM.put(0, config);
  EEPROM.commit();
}

// Repoe o endereco do broker MQTT por omissao definido no topo do ficheiro
void resetToDefaultSettings() {
  config.magic = EEPROM_MAGIC;
  strncpy(config.mqtt_server, DEFAULT_MQTT_SERVER, sizeof(config.mqtt_server) - 1);
  config.mqtt_server[sizeof(config.mqtt_server) - 1] = '\0';
  config.mqtt_port = DEFAULT_MQTT_PORT;
  saveSettings();
}

// Le as definicoes no arranque, ou inicializa-as na primeira utilizacao
void loadSettings() {
  EEPROM.begin(EEPROM_SIZE);
  Settings temp;
  EEPROM.get(0, temp);

  if (temp.magic == EEPROM_MAGIC) {
    config = temp;
  } else {
    // Primeiro arranque apos limpar a Flash: grava as definicoes por omissao em EEPROM
    resetToDefaultSettings();
  }
}

// Aguarda a ligacao Wi-Fi; devolve false se exceder timeout_ms.
// delay() cede tempo a pilha Wi-Fi do ESP8266, evitando disparos do watchdog.
bool waitForWiFi(uint32_t timeout_ms) {
  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - start) < timeout_ms) {
    delay(250);
  }
  return (WiFi.status() == WL_CONNECTED);
}

// Liga usando o Wi-Fi guardado em Flash (ou valores por omissao) com timeout de 20 s; abre o
// portal cativo ("ESP-Telemetry-Setup") se falhar ou se forcePortal == true.
// No portal, o ESP8266 cria a sua propria rede Wi-Fi para configurar rede e broker pelo telemovel
// sem computador. Enquanto esta aberto (ate 3 min), nao encaminha telemetria.
void startWiFiManagerPortal(bool forcePortal) {
  WiFi.mode(WIFI_STA);
  WiFi.persistent(true); // Mantem as credenciais Wi-Fi apos reinicios
  WiFi.hostname(OTA_HOSTNAME);

  if (!forcePortal) {
    showBootConnecting();

    if (WiFi.SSID().length() > 0) {
      WiFi.begin(); // Liga com as credenciais guardadas
      if (waitForWiFi(20000)) {
        client.setServer(config.mqtt_server, config.mqtt_port);
        return;
      }
    } else {
      // Flash vazia: tenta as credenciais por omissao durante 20 s
      WiFi.begin(DEFAULT_SSID, DEFAULT_PASSWORD);
      if (waitForWiFi(20000)) {
        client.setServer(config.mqtt_server, config.mqtt_port);
        return;
      }
    }
  }

  // Dois servidores nao podem partilhar a porta 80:
  // para o Web OTA antes de o WiFiManager abrir o portal cativo
  stopOtaServices();
  showPortalScreen();

  WiFiManager wm;
  wm.setDebugOutput(false); // Evita mensagens de depuracao na UART ligada ao ATmega328P
  wm.setSaveConfigCallback(saveConfigCallback);
  wm.setConfigPortalTimeout(180); // Fecha ao fim de 3 min para tentar ligar novamente sozinho
  wm.setBreakAfterConfig(true); // Permite gravar com SSID/Password vazios para repor omissao

  char port_str[6];
  snprintf(port_str, sizeof(port_str), "%u", config.mqtt_port);

  // Campos extra do portal: endereco do broker, porta e reposicao das definicoes por omissao
  WiFiManagerParameter custom_mqtt_server("server", "MQTT Broker IP", config.mqtt_server, 40);
  WiFiManagerParameter custom_mqtt_port("port", "MQTT Port", port_str, 6);
  WiFiManagerParameter custom_reset_default(
    "reset_def",
    "Return to Default (<SSID>)",
    "1", 2,
    "type=\"checkbox\" style=\"width:auto; display:inline-block; margin-right:8px;\"",
    WFM_LABEL_AFTER
  );
  WiFiManagerParameter custom_hint(
    "<p style=\"font-size:12px;color:#666;margin-top:2px;\">"
    "Note: To restore default credentials, check the box above and click Save (SSID/Password can stay blank)."
    "</p>"
  );

  wm.addParameter(&custom_mqtt_server);
  wm.addParameter(&custom_mqtt_port);
  wm.addParameter(&custom_reset_default);
  wm.addParameter(&custom_hint);

  // Bloqueia aqui ate o utilizador guardar ou terminarem os 3 minutos
  shouldSaveConfig = false;
  wm.startConfigPortal("ESP-Telemetry-Setup");

  if (shouldSaveConfig) {
    // Caixa marcada: repoe a rede e o broker por omissao e reinicia
    if (strncmp(custom_reset_default.getValue(), "1", 1) == 0) {
      resetToDefaultSettings();
      WiFi.mode(WIFI_STA);
      WiFi.persistent(true);
      WiFi.begin(DEFAULT_SSID, DEFAULT_PASSWORD);
      delay(500);
      ESP.restart();
    } else {
      // Caso contrario guarda o broker indicado; se a porta for invalida usa a de omissao
      strncpy(config.mqtt_server, custom_mqtt_server.getValue(), sizeof(config.mqtt_server) - 1);
      config.mqtt_server[sizeof(config.mqtt_server) - 1] = '\0';

      int parsed_port = atoi(custom_mqtt_port.getValue());
      config.mqtt_port = (parsed_port > 0 && parsed_port <= 65535) ? parsed_port : DEFAULT_MQTT_PORT;
      saveSettings();
    }
  }

  // Sem Wi-Fi apos sair do portal: reinicia para repetir a sequencia
  if (WiFi.status() != WL_CONNECTED) {
    ESP.restart();
  }

  client.setServer(config.mqtt_server, config.mqtt_port);

  // Descarta tramas UART parciais acumuladas enquanto o portal esteve bloqueado
  while (Serial.available()) {
    Serial.read();
  }
  rx_index = 0;
  last_line_ms = millis(); // As linhas descartadas aqui nao contam como ausencia da placa
}

// =====================================================================
// 7. GESTOR DE LIGACAO MQTT (RECONETA SEM PARAR OS SERVICOS OTA)
// =====================================================================

// Chamar uma vez por volta do loop(). Se o broker estiver offline, tenta uma vez a cada 2 s e
// devolve o controlo nos intervalos para manter ArduinoOTA e /update acessiveis. Uma tentativa pode
// demorar alguns segundos se o servidor nao responder; as linhas que nao caibam no buffer perdem-se.
// Devolve true quando o MQTT esta ligado e pronto a publicar/subscrever.
bool handleMqttConnection() {
  // 1. Recupera primeiro o Wi-Fi se a ligacao caiu (tenta ate 20 s e depois abre o portal)
  if (WiFi.status() != WL_CONNECTED) {
    current_rec_active = false;
    stopOtaServices();
    startWiFiManagerPortal(false);
    startOtaServices();
    last_mqtt_retry = millis() - MQTT_RETRY_INTERVAL; // Tenta ligar ao MQTT logo na volta seguinte
    return false;
  }

  // 2. Caminho rapido: MQTT ja ligado
  if (client.connected()) {
    return true;
  }

  // Limpa a indicacao REC ON enquanto desligado para nao mostrar estado antigo no OLED
  current_rec_active = false;

  // 3. Limita as tentativas a uma a cada 2 s sem usar delay()
  uint32_t now = millis();
  if ((now - last_mqtt_retry) < MQTT_RETRY_INTERVAL) {
    return false;
  }
  last_mqtt_retry = now;

  // O ID do chip torna o nome unico: o broker desliga clientes com nomes repetidos
  String clientId = "ESP-Telemetry-" + String(ESP.getChipId(), HEX);

  // A mensagem "OFFLINE" e o Last Will and Testament: o broker guarda-a e publica-a sozinho
  // se a ligacao cair, permitindo ao Node-RED detetar um corte de energia
  if (client.connect(clientId.c_str(), topic_debug, 0, true, "{\"status\":\"OFFLINE\"}")) {
    mqtt_fail_count = 0;

    // Anuncia que ficou ONLINE e indica o IP e nome da pagina web
    char connectMsg[160];
    snprintf(connectMsg, sizeof(connectMsg),
             "{\"status\":\"ONLINE\",\"ip\":\"%s\",\"hostname\":\"%s.local\",\"broker\":\"%s\"}",
             WiFi.localIP().toString().c_str(), OTA_HOSTNAME, config.mqtt_server);
    client.publish(topic_debug, connectMsg, true);
    client.subscribe(topic_rec_status); // Recebe de imediato o estado retido REC ON/OFF

    updateTelemetryOLED();

    // Descarta bytes antigos acumulados na UART durante uma breve reconexao ao broker
    while (Serial.available()) {
      Serial.read();
    }
    rx_index = 0;
    last_line_ms = millis(); // As linhas descartadas aqui nao contam como ausencia da placa
    return true;
  }

  // Falha de ligacao: incrementa o contador e atualiza M:E# no OLED
  mqtt_fail_count++;
  updateTelemetryOLED();

  // Apos ~60 s (30 falhas), assume que o IP do broker pode ter mudado e abre o portal cativo
  if (mqtt_fail_count >= MAX_MQTT_FAILS) {
    mqtt_fail_count = 0;
    startWiFiManagerPortal(true);
    startOtaServices();
  }
  return false;
}

// =====================================================================
// 8. SETUP E CICLO PRINCIPAL NAO-BLOQUEANTE (UART 5 HZ + MQTT + OTA)
// =====================================================================

// Executado uma vez no arranque
void setup() {
  // O ATmega328P nao espera pelo ESP8266, pelo que o buffer RX precisa de reter dados enquanto
  // outras tarefas correm: 1024 B equivalem a ~89 ms continuos e um refresh do OLED leva ~25 ms.
  // Aumenta o buffer RX para 1024 B e troca os pinos para GPIO15 (TX=D8) / GPIO13 (RX=D7),
  // isolando a ligacao serie do adaptador USB a 115200 bps.
  Serial.setRxBufferSize(1024);
  Serial.begin(115200);
  Serial.swap();

  // Inicializa o I2C em D2 (SDA = GPIO4) e D1 (SCL = GPIO5) a 400 kHz (Fast Mode).
  // Cada atualizacao completa do ecra envia 1024 bytes x 9 bits / 400 kHz ~ 25 ms
  Wire.begin(4, 5);
  Wire.setClock(400000);

  if (display.begin(SSD1306_SWITCHCAPVCC, SCREEN_ADDRESS)) {
    oled_ok = true;
    showBootConnecting();
  }

  // Pede ao TCP para enviar cada linha de imediato sem agrupar pacotes pequenos (algoritmo de Nagle)
  espClient.setNoDelay(true);

  loadSettings();
  // O buffer MQTT por omissao (256 bytes) e insuficiente. Cada mensagem reserva ainda 5 + 2 bytes
  // e o nome do topico (24), cabendo ate 481 caracteres num buffer de 512 bytes.
  // A linha mais longa possivel do ATmega328P (versao 15, com "lux") tem 368 caracteres.
  client.setBufferSize(512);
  client.setCallback(mqttCallback);

  // Liga ao Wi-Fi (ou abre o portal se nao encontrar rede) e arranca ArduinoOTA + servidor /update
  startWiFiManagerPortal(false);
  startOtaServices();
}

// Executado continuamente; cada volta e curta para nenhuma tarefa bloquear as restantes
void loop() {
  // 1. Atende sempre primeiro o OTA sem fios e o mDNS; pausa telemetria/MQTT durante gravacao em Flash
  ArduinoOTA.handle();
  if (ota_in_progress) {
    return;
  }
  otaServer.handleClient();
  MDNS.update();

  // 2. Mantem a ligacao MQTT de forma nao-bloqueante e processa mensagens recebidas (rec_status)
  bool mqtt_ok = handleMqttConnection();
  if (mqtt_ok) {
    client.loop();
  }

  // 3. Reune os caracteres recebidos em linhas terminadas por '\n'.
  //    Drena continuamente a UART para o rx_buffer nao transbordar e atualiza o OLED a 5 Hz
  //    mesmo se o MQTT estiver temporariamente desligado.
  while (Serial.available() > 0) {
    char c = (char)Serial.read();

    if (c == '\n') {
      rx_buffer[rx_index] = '\0';

      // Remove '\r' final se existir
      if (rx_index > 0 && rx_buffer[rx_index - 1] == '\r') {
        rx_index--;
        rx_buffer[rx_index] = '\0';
      }

      // Aceita apenas objetos JSON delimitados por "{...}"
      if (rx_index > 1 && rx_buffer[0] == '{' && rx_buffer[rx_index - 1] == '}') {
        total_lines_received++;

        // Encaminha a linha sem alteracoes; se falhar (ex.: payload longo demais), reporta em debug
        if (mqtt_ok && !client.publish(topic_telemetry, rx_buffer)) {
          char err[64];
          snprintf(err, sizeof(err), "{\"error\":\"PUBLISH_FAILED\",\"payload_len\":%u}", rx_index);
          client.publish(topic_debug, err);
        }

        last_line_ms = millis();
        nano_data_ok = true;
        parseFieldsForOLED(rx_buffer);
        updateTelemetryOLED();
      }
      rx_index = 0;
    } else if (rx_index < sizeof(rx_buffer) - 1) {
      // Descarta lixo inicial nao-JSON ate chegar o '{' de abertura
      if (rx_index > 0 || c == '{') {
        rx_buffer[rx_index++] = c;
      }
    } else {
      // Reposicao de seguranca se uma linha malformada exceder 511 bytes
      rx_index = 0;
    }
  }

  // 4. Substitui valores antigos por "NO DATA" se o ATmega328P deixar de enviar
  if (nano_data_ok && (millis() - last_line_ms) >= NANO_TIMEOUT_MS) {
    nano_data_ok = false;
    updateTelemetryOLED();
  }

  // 5. Publica mensagem periodica de diagnostico (heartbeat) a cada 10 s quando ligado ao MQTT
  uint32_t now = millis();
  if (mqtt_ok && (now - last_heartbeat >= HEARTBEAT_INTERVAL)) {
    last_heartbeat = now;
    char hb[96];
    snprintf(hb, sizeof(hb), "{\"heartbeat_s\":%u,\"lines_rx\":%u,\"rssi_dbm\":%d}",
             now / 1000, total_lines_received, WiFi.RSSI());
    client.publish(topic_debug, hb);
  }
}

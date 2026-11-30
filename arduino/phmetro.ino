#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

#include <WiFiClientSecure.h>
#include "secrets.h"
#include <time.h>

// --- CONFIGURAÇÕES DE ENVIO ---
const String googleScriptURL = "https://script.google.com/macros/s/AKfycbxD026GRuwsrpp4ZtVupe28RtveiGlBh_EIm5JTVj0ZVDQr7-PpcuFOE49jmAYInrWP/exec";
const String boardID = "ESP32_pH_01"; // Identificação única da sua placa

const char* apiURL = "https://congenial-rotary-phone-r46jgr9p79953594v-3000.app.github.dev/api/device/readings/ph";
bool enviarLeituraAPI(float ph);

Preferences wifiPreferences;
WebServer wifiPortalServer(80);
DNSServer wifiDnsServer;
bool wifiCredentialsSubmitted = false;
String wifiConnectionState = "idle";
uint8_t wifiFailureCode = 0;

// --- CONFIGURAÇÃO DO LCD (I2C) ---
LiquidCrystal_I2C lcd(0x27, 16, 2);

// --- CONFIGURAÇÕES DO SENSOR DE pH ---
#define PH_SENSOR_PIN 34  // GPIO34 conectado ao sensor de pH
#define WIFI_RESET_PIN 0   // Botão BOOT; segure por 3 segundos na inicialização
float calibration_value = 21.34 + 1.5;
unsigned long int avgval;
int buffer_arr[10], temp;
float ph_act;

// Intervalo de envio para a planilha (ex: a cada 30 segundos)
unsigned long ultimaLeitura = 0;
const long intervaloEnvio = 5000; 

const char wifiPortalPage[] PROGMEM = R"rawliteral(
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Configurar Wi-Fi do MOpH</title>
  <style>
    body{font:16px system-ui,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:24px}
    main{max-width:420px;margin:6vh auto;background:white;padding:24px;border-radius:16px;box-shadow:0 12px 36px #0f172a1a}
    h1{font-size:1.4rem;margin-top:0}p{color:#475569;line-height:1.5}
    label{display:block;font-weight:600;margin:18px 0 6px}
    input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}
    button{width:100%;margin-top:20px;padding:12px;border:0;border-radius:8px;background:#0891b2;color:white;font:600 1rem system-ui}
    #status{min-height:1.5em;margin-top:16px}
  </style>
</head>
<body>
  <main>
    <h1>Conectar o MOpH ao Wi-Fi</h1>
    <p>Informe os dados da rede Wi-Fi que o ESP32 deve usar. A senha é enviada somente para este dispositivo.</p>
    <form action="/save" method="post">
      <label for="ssid">Nome da rede (SSID)</label>
      <input id="ssid" name="ssid" maxlength="32" required autocomplete="off">
      <label for="password">Senha da rede</label>
      <input id="password" name="password" type="password" maxlength="63" autocomplete="new-password">
      <button type="submit">Conectar</button>
    </form>
    <button type="button" onclick="fetch('/forget',{method:'POST'}).then(()=>location.reload())">Esquecer rede atual</button>
    <p id="status" role="status"></p>
  </main>
  <script>
    const statusText = document.getElementById('status');
    window.setInterval(async () => {
      try {
        const response = await fetch('/status');
        const result = await response.json();
        if (result.status === 'connected') statusText.textContent = 'Conectado! Você já pode voltar à rede Wi-Fi habitual.';
        if (result.status === 'failed') {
          const messages = {
            1: 'Rede não encontrada. Confira o nome (SSID) e se a rede 2,4 GHz está ativa.',
            4: 'O roteador recusou a conexão. Confira a senha e o tipo de autenticação.',
            6: 'O ESP32 foi desconectado. Confira o sinal, a banda 2,4 GHz e as regras da rede.',
          };
          statusText.textContent = messages[result.code] || `Não foi possível conectar (código Wi-Fi ${result.code}). Rede escolar com login institucional pode não ser compatível.`;
        }
      } catch {}
    }, 1500);
    if (new URLSearchParams(location.search).has('saved')) {
      statusText.textContent = 'Dados recebidos. Tentando conectar à rede…';
    }
  </script>
</body>
</html>
)rawliteral";

bool connectToSavedWiFi(bool keepPortalAvailable) {
  if (!wifiPreferences.begin("wifi", true)) return false;
  const String ssid = wifiPreferences.getString("ssid", "");
  const String password = wifiPreferences.getString("password", "");
  wifiPreferences.end();
  if (ssid.isEmpty()) return false;

  WiFi.mode(keepPortalAvailable ? WIFI_AP_STA : WIFI_STA);
  if (password.isEmpty()) {
    WiFi.begin(ssid.c_str());
  } else {
    WiFi.begin(ssid.c_str(), password.c_str());
  }
  const unsigned long startedAt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startedAt < 20000) {
    if (keepPortalAvailable) {
      wifiDnsServer.processNextRequest();
      wifiPortalServer.handleClient();
    }
    delay(100);
  }
  const wl_status_t status = WiFi.status();
  wifiFailureCode = static_cast<uint8_t>(status);
  Serial.printf("Resultado da conexão Wi-Fi: status %u\n", wifiFailureCode);
  return status == WL_CONNECTED;
}

bool clearSavedWiFiCredentials() {
  WiFi.disconnect(true, true);
  if (!wifiPreferences.begin("wifi", false)) return false;
  const bool cleared = wifiPreferences.clear();
  wifiPreferences.end();
  return cleared;
}

bool startWiFiSetupPortal() {
  WiFi.mode(WIFI_AP_STA);
  const IPAddress portalIP(192, 168, 4, 1);
  if (!WiFi.softAPConfig(portalIP, portalIP, IPAddress(255, 255, 255, 0))) {
    Serial.println("Falha ao configurar o endereço do portal Wi-Fi.");
    return false;
  }

  String mac = WiFi.macAddress();
  mac.replace(":", "");
  String apName = "MOpH-";
  apName += mac.substring(mac.length() - 4);
  const char alphabet[] = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  char apPassword[9];
  for (size_t i = 0; i < sizeof(apPassword) - 1; i++) {
    apPassword[i] = alphabet[esp_random() % (sizeof(alphabet) - 1)];
  }
  apPassword[sizeof(apPassword) - 1] = '\0';

  if (!WiFi.softAP(apName.c_str(), apPassword)) {
    Serial.println("Falha ao iniciar a rede de configuração do Wi-Fi.");
    return false;
  }

  wifiDnsServer.start(53, "*", WiFi.softAPIP());
  wifiPortalServer.on("/", HTTP_GET, []() {
    wifiPortalServer.send_P(200, "text/html; charset=utf-8", wifiPortalPage);
  });
  wifiPortalServer.on("/save", HTTP_POST, []() {
    const String ssid = wifiPortalServer.arg("ssid");
    const String password = wifiPortalServer.arg("password");
    if (ssid.isEmpty() || ssid.length() > 32 || password.length() > 63 ||
        (!password.isEmpty() && password.length() < 8)) {
      wifiPortalServer.send(400, "text/plain; charset=utf-8",
                            "Dados inválidos. Verifique o nome da rede e a senha.");
      return;
    }

    if (!wifiPreferences.begin("wifi", false)) {
      wifiPortalServer.send(500, "text/plain; charset=utf-8",
                            "Não foi possível salvar as configurações no ESP32.");
      return;
    }
    const size_t savedSsid = wifiPreferences.putString("ssid", ssid);
    const size_t savedPassword = wifiPreferences.putString("password", password);
    wifiPreferences.end();
    if (savedSsid != ssid.length() || savedPassword != password.length()) {
      wifiPortalServer.send(500, "text/plain; charset=utf-8",
                            "Não foi possível salvar as configurações no ESP32.");
      return;
    }

    wifiCredentialsSubmitted = true;
    wifiConnectionState = "connecting";
    wifiPortalServer.sendHeader("Location", "/?saved=1");
    wifiPortalServer.send(303);
  });
  wifiPortalServer.on("/forget", HTTP_POST, []() {
    if (!clearSavedWiFiCredentials()) {
      wifiPortalServer.send(500, "text/plain; charset=utf-8",
                            "Não foi possível apagar os dados da rede.");
      return;
    }
    wifiPortalServer.send(200, "text/plain; charset=utf-8",
                          "Rede apagada. Reiniciando...");
    wifiCredentialsSubmitted = false;
    delay(300);
    ESP.restart();
  });
  wifiPortalServer.on("/status", HTTP_GET, []() {
    String response = "{\"status\":\"";
    response += wifiConnectionState;
    response += "\",\"code\":";
    response += String(wifiFailureCode);
    response += "}";
    wifiPortalServer.send(200, "application/json", response);
  });
  wifiPortalServer.onNotFound([]() {
    wifiPortalServer.sendHeader("Location", "http://192.168.4.1/", true);
    wifiPortalServer.send(302, "text/plain", "");
  });
  wifiPortalServer.begin();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(apName.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(apPassword);
  Serial.println("Modo de configuração Wi-Fi ativo; credencial temporária exibida no LCD.");
  return true;
}

void configureWiFiConnection() {
  if (connectToSavedWiFi(false)) return;

  wifiCredentialsSubmitted = false;
  wifiConnectionState = "idle";
  if (!startWiFiSetupPortal()) return;
  while (true) {
    while (!wifiCredentialsSubmitted) {
      wifiDnsServer.processNextRequest();
      wifiPortalServer.handleClient();
      delay(2);
    }
    wifiCredentialsSubmitted = false;
    if (connectToSavedWiFi(true)) {
      wifiConnectionState = "connected";
      wifiFailureCode = 0;
      lcd.clear();
      lcd.print("Wi-Fi conectado");
      const unsigned long connectedAt = millis();
      while (millis() - connectedAt < 2500) {
        wifiDnsServer.processNextRequest();
        wifiPortalServer.handleClient();
        delay(10);
      }
      wifiPortalServer.stop();
      wifiDnsServer.stop();
      WiFi.softAPdisconnect(true);
      WiFi.mode(WIFI_STA);
      return;
    }

    wifiConnectionState = "failed";
    WiFi.disconnect(false, false);
    lcd.clear();
    lcd.print("Falha no Wi-Fi");
    delay(1500);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(WIFI_RESET_PIN, INPUT_PULLUP);
  
  // Inicializa LCD
  Wire.begin();
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Conectando Wi-Fi");

  if (digitalRead(WIFI_RESET_PIN) == LOW) {
    lcd.clear();
    lcd.print("Segure para");
    lcd.setCursor(0, 1);
    lcd.print("esquecer Wi-Fi");
    const unsigned long pressedAt = millis();
    while (digitalRead(WIFI_RESET_PIN) == LOW && millis() - pressedAt < 3000) {
      delay(20);
    }
    if (digitalRead(WIFI_RESET_PIN) == LOW) {
      if (clearSavedWiFiCredentials()) {
        lcd.clear();
        lcd.print("Wi-Fi apagado");
      } else {
        lcd.clear();
        lcd.print("Erro ao apagar");
      }
      delay(1500);
      ESP.restart();
    }
  }

  // Usa credenciais salvas ou abre o portal local de configuração.
  configureWiFiConnection();
  
  Serial.println("\nWi-Fi Conectado!");
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 10000)) {
    Serial.println("Horário NTP indisponível; continuando sem sincronização de horário.");
  }
  lcd.clear();
  lcd.print("WiFi Conectado!");
  delay(2000);
  lcd.clear();
}

void loop() {
  // 1. Faz a leitura do sensor de pH (mesma lógica do seu projeto)
  for (int i = 0; i < 10; i++) {
   buffer_arr[i] = analogReadMilliVolts(PH_SENSOR_PIN); 
    delay(30);
  }

  // Ordena os dados (Bubble Sort) para remover ruídos
  for (int i = 0; i < 9; i++) {
    for (int j = i + 1; j < 10; j++) {
      if (buffer_arr[i] > buffer_arr[j]) {
        temp = buffer_arr[i];
        buffer_arr[i] = buffer_arr[j];
        buffer_arr[j] = temp;
      }
    }
  }

  // Média dos valores centrais
  avgval = 0;
  for (int i = 2; i < 8; i++)
    avgval += buffer_arr[i];

float volt = (float)avgval / 6.0 / 1000.0;
ph_act = -6.72646 * volt + 24.71749;

Serial.print("Tensao media: ");
Serial.print(volt * 1000.0, 0);
Serial.print(" mV | pH: ");
Serial.println(ph_act, 2);

  // Exibe no Serial Monitor e LCD em tempo real
  Serial.print("pH Value: ");
  Serial.println(ph_act);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("pH Value:");
  lcd.setCursor(0, 1);
  lcd.print(ph_act, 2);

  // 2. Envia para o Google Sheets periodicamente (respeitando o intervalo)
  if (millis() - ultimaLeitura >= intervaloEnvio || ultimaLeitura == 0) {
    ultimaLeitura = millis();
    
    if (WiFi.status() == WL_CONNECTED) {
      Serial.println("Enviando dados para o Google Sheets...");
      
      float dadosParaEnviar[1] = {ph_act};
      bool sucesso = escreverEmLista(boardID, 1, dadosParaEnviar);
      
      if (sucesso) {
        Serial.println("Dados enviados com sucesso!");
      } else {
        Serial.println("Falha no envio.");
      }
      bool sucessoApi = enviarLeituraAPI(ph_act);

if (sucessoApi) {
  Serial.println("Leitura enviada ao site.");
} else {
  Serial.println("Falha ao enviar leitura ao site.");
}
    } else {
      Serial.println("Erro: Wi-Fi desconectado.");
    }
  }

  delay(1000); 
}

// --- FUNÇÕES DE COMUNICAÇÃO COM O GOOGLE SHEETS ---

bool escreverEmLista(String identificacao, int numDados, float dados[]) {
  bool flag_envio = false;
  HTTPClient http;
  
  http.begin(googleScriptURL);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS); // Trata redirecionamentos automaticamente
  http.addHeader("Content-Type", "application/json");

  StaticJsonDocument<200> jsonDoc;
  jsonDoc["action"] = "escreverEmLista";
  jsonDoc["identificacao"] = identificacao;
  
  JsonArray jsonDados = jsonDoc.createNestedArray("dados");
  for (int i = 0; i < numDados; i++) {
    jsonDados.add(dados[i]);
  }

  String jsonString;
  serializeJson(jsonDoc, jsonString);

  int httpResponseCode = http.POST(jsonString);

  if (httpResponseCode >= 200 && httpResponseCode < 300) {
    String response = http.getString();
    Serial.print("Google Sheets respondeu HTTP ");
    Serial.println(httpResponseCode);
    Serial.println(response.substring(0, 200));
    flag_envio = true;
  } else {
    Serial.print("Falha no envio ao Google Sheets. HTTP/transporte: ");
    Serial.println(httpResponseCode);
    if (httpResponseCode > 0) {
      Serial.println(http.getString().substring(0, 200));
    } else {
      Serial.println(http.errorToString(httpResponseCode));
    }
    flag_envio = false;
  }
  
  http.end();
  return flag_envio;
}

bool escreverEmCelula(String identificacao, String celula, String dado) {
  bool flag_envio = false;
  HTTPClient http;
  
  http.begin(googleScriptURL);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.addHeader("Content-Type", "application/json");

  StaticJsonDocument<200> jsonDoc;
  jsonDoc["action"] = "escreverEmCelula";
  jsonDoc["identificacao"] = identificacao;
  jsonDoc["celula"] = celula;
  jsonDoc["dado"] = dado;

  String jsonString;
  serializeJson(jsonDoc, jsonString);

  int httpResponseCode = http.POST(jsonString);

  if (httpResponseCode >= 200 && httpResponseCode < 300) {
    flag_envio = true;
  } else {
    Serial.print("Falha ao escrever célula. HTTP/transporte: ");
    Serial.println(httpResponseCode);
    if (httpResponseCode > 0) {
      Serial.println(http.getString().substring(0, 200));
    } else {
      Serial.println(http.errorToString(httpResponseCode));
    }
  }
  
  http.end();
  return flag_envio;
}

String lerCelula(String identificacao, String celula) {
  HTTPClient http;
  http.begin(googleScriptURL);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.addHeader("Content-Type", "application/json");

  StaticJsonDocument<200> jsonDoc;
  jsonDoc["action"] = "lerCelula";
  jsonDoc["identificacao"] = identificacao;
  jsonDoc["celula"] = celula;

  String jsonString;
  serializeJson(jsonDoc, jsonString);

  int httpResponseCode = http.POST(jsonString);
  String response = "";

  if (httpResponseCode >= 200 && httpResponseCode < 300) {
    response = http.getString();
  } else if (httpResponseCode > 0) {
    response = "Falha HTTP ao ler célula: ";
    response += String(httpResponseCode);
  } else {
    response = "Falha de transporte ao ler célula: ";
    response += http.errorToString(httpResponseCode);
  }
  
  http.end();
  return response;
}

bool enviarLeituraAPI(float ph) {
  static const char* rootCACert = R"EOF(
-----BEGIN CERTIFICATE-----
MIIDjjCCAnagAwIBAgIQAzrx5qcRqaC7KGSxHQn65TANBgkqhkiG9w0BAQsFADBh
MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3
d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH
MjAeFw0xMzA4MDExMjAwMDBaFw0zODAxMTUxMjAwMDBaMGExCzAJBgNVBAYTAlVT
MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j
b20xIDAeBgNVBAMTF0RpZ2lDZXJ0IEdsb2JhbCBSb290IEcyMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuzfNNNx7a8myaJCtSnX/RrohCgiN9RlUyfuI
2/Ou8jqJkTx65qsGGmvPrC3oXgkkRLpimn7Wo6h+4FR1IAWsULecYxpsMNzaHxmx
1x7e/dfgy5SDN67sH0NO3Xss0r0upS/kqbitOtSZpLYl6ZtrAGCSYP9PIUkY92eQ
q2EGnI/yuum06ZIya7XzV+hdG82MHauVBJVJ8zUtluNJbd134/tJS7SsVQepj5Wz
tCO7TG1F8PapspUwtP1MVYwnSlcUfIKdzXOS0xZKBgyMUNGPHgm+F6HmIcr9g+UQ
vIOlCsRnKPZzFBQ9RnbDhxSJITRNrw9FDKZJobq7nMWxM4MphQIDAQABo0IwQDAP
BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQUTiJUIBiV
5uNu5g/6+rkS7QYXjzkwDQYJKoZIhvcNAQELBQADggEBAGBnKJRvDkhj6zHd6mcY
1Yl9PMWLSn/pvtsrF9+wX3N3KjITOYFnQoQj8kVnNeyIv/iPsGEMNKSuIEyExtv4
NeF22d+mQrvHRAiGfzZ0JFrabA0UWTW98kndth/Jsw1HKj2ZL7tcu7XUIOGZX1NG
Fdtom/DzMNU+MeKNhJ7jitralj41E6Vf8PlwUHBHQRFXGU7Aj64GxJUTFy8bJZ91
8rGOmaFvE7FBcf6IKshPECBV1/MUReXgRPTqh5Uykw7+U0b6LJ3/iyK5S9kJRaTe
pLiaWN0bfVKfjllDiIGknibVb63dDcY3fe0Dkhvld1927jyNxF1WW6LZZm6zNTfl
MrY=
-----END CERTIFICATE-----
)EOF";

  WiFiClientSecure client;
  client.setCACert(rootCACert);

  HTTPClient http;
  if (!http.begin(client, apiURL)) {
    Serial.println("Falha ao iniciar conexão HTTPS com o site.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", ESP32_DEVICE_KEY);

  String payload = "{\"ph\":" + String(ph, 2) + "}";
  int responseCode = http.POST(payload);

  if (responseCode > 0) {
    Serial.print("Resposta da API: ");
    Serial.println(responseCode);
    Serial.println(http.getString());
  } else {
    Serial.print("Erro no envio à API: ");
    Serial.println(http.errorToString(responseCode));
  }

  http.end();
  return responseCode == 201;
}
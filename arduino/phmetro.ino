#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

#include <WiFiClientSecure.h>
#include "secrets.h"
#include <time.h>

// --- CONFIGURAÇÕES DE REDE ---
const char* ssid = "ROFIMOSE";
const char* password = "2b2p9y8q";
const String googleScriptURL = "https://script.google.com/macros/s/AKfycbxD026GRuwsrpp4ZtVupe28RtveiGlBh_EIm5JTVj0ZVDQr7-PpcuFOE49jmAYInrWP/exec";
const String boardID = "ESP32_pH_01"; // Identificação única da sua placa

const char* apiURL = "https://congenial-rotary-phone-r46jgr9p79953594v-3000.app.github.dev/api/device/readings/ph";
bool enviarLeituraAPI(float ph);

// --- CONFIGURAÇÃO DO LCD (I2C) ---
LiquidCrystal_I2C lcd(0x27, 16, 2);

// --- CONFIGURAÇÕES DO SENSOR DE pH ---
#define PH_SENSOR_PIN 34  // GPIO34 conectado ao sensor de pH
float calibration_value = 21.34 + 1.5;
unsigned long int avgval;
int buffer_arr[10], temp;
float ph_act;

// Intervalo de envio para a planilha (ex: a cada 30 segundos)
unsigned long ultimaLeitura = 0;
const long intervaloEnvio = 5000; 

void setup() {
  Serial.begin(115200);
  Serial.print("Comprimento da chave carregada: ");
  Serial.println(strlen("cde1a5c3f2a619d0978f28ef72598f5ee6d16b79a48dfa4d5a783ddb708ed773"));
  
  // Inicializa LCD
  Wire.begin();
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Conectando Wi-Fi");

  // Conecta ao Wi-Fi
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  
  Serial.println("\nWi-Fi Conectado!");
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  struct tm timeInfo;
  while (!getLocalTime(&timeInfo, 10000)) {
    Serial.println("Aguardando sincronização do relógio...");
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

  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.println("Resposta do Servidor: " + response);
    flag_envio = true;
  } else {
    Serial.print("Erro no envio HTTP, código: ");
    Serial.println(httpResponseCode);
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

  if (httpResponseCode > 0) {
    flag_envio = true;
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

  if (httpResponseCode > 0) {
    response = http.getString();
  } else {
    response = "Erro ao ler célula";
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
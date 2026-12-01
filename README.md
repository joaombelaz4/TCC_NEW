# MOpH

Aplicação web para cadastrar piscinas, acompanhar o pH atual e consultar o histórico de medições. O pH pode ser registrado manualmente ou enviado por um ESP32 conectado à rede Wi-Fi.

## Tecnologias

- Backend: Node.js, Express e MySQL
- Frontend: React, TypeScript, Vite e Recharts
- Comunicação com o ESP32: API HTTP sobre HTTPS e Wi-Fi

## Requisitos

- Node.js 20.19 ou superior e npm
- Docker com acesso ao daemon
- ESP32 conectado à internet para enviar leituras ao servidor

Execute os comandos abaixo na raiz do projeto.

## Configuração inicial

### 1. Criar o arquivo de ambiente

Este comando preserva um `.env` que já exista:

```bash
cp -n .env.example .env
```

Confira os valores de `DB_HOST`, `DB_USER`, `DB_PASSWORD` e `DB_NAME`. Para uso local, troque também o valor de exemplo de `JWT_SECRET` por uma chave aleatória.

### 2. Criar o banco MySQL

Execute este comando **uma única vez**. Ele cria o container, o volume persistente e importa `create-db.sql` na primeira inicialização:

```bash
docker run --name aquamonitor-mysql --detach --restart unless-stopped \
  --publish 3306:3306 \
  --env MYSQL_ROOT_PASSWORD=tcc2026 \
  --env MYSQL_DATABASE=tcc \
  --volume aquamonitor-mysql-data:/var/lib/mysql \
  --volume "$PWD/create-db.sql:/docker-entrypoint-initdb.d/001-create-db.sql:ro" \
  mysql:8.0
```

Os valores de `MYSQL_ROOT_PASSWORD` e `MYSQL_DATABASE` precisam corresponder a `DB_PASSWORD` e `DB_NAME` no `.env`. Se personalizar esses valores, ajuste o comando antes de criar o container. Nas próximas inicializações, use apenas:

```bash
docker start aquamonitor-mysql
```

### 3. Instalar dependências

```bash
npm install
npm --prefix web install
```

### 4. Atualizar um banco já existente

Se o banco foi criado antes de a aplicação aceitar leituras sem cloro, aplique esta migração uma vez:

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/001-allow-ph-only-readings.sql
```

Todos os bancos existentes também precisam da migração que permite escolher a piscina do ESP32 pelo Dashboard. Bancos novos já recebem essa tabela por `create-db.sql`:

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/002-shared-esp32-pool-selection.sql
```

Para habilitar as análises laboratoriais em um banco existente, aplique também:

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/003-lab-analysis-module.sql
```

## Executar

Com o MySQL ativo, escolha um dos modos.

### Express com frontend compilado

O comando compila o frontend e inicia a aplicação em http://localhost:3000:

```bash
npm run dev
```

### Vite para desenvolvimento

Abra dois terminais na raiz do projeto.

Terminal 1, backend:

```bash
npm run dev
```

Terminal 2, frontend:

```bash
npm --prefix web run dev
```

Abra http://localhost:5173. O Vite encaminha as chamadas da API ao backend em `localhost:3000`.

Crie uma conta no formulário de cadastro e registre uma piscina. O banco não inclui usuário de demonstração.

## Receber leituras do ESP32 pela API

O ESP32 compartilhado envia leituras para uma piscina ativa por vez, em `POST /api/device/readings/ph`.

1. Gere uma chave aleatória no seu terminal com `openssl rand -hex 32`. Configure o mesmo valor como `ESP32_DEVICE_KEY` no `.env` do servidor e em `arduino/secrets.local.h`. Crie o arquivo local copiando `arduino/secrets.example.h` para `arduino/secrets.local.h` e substitua o texto de exemplo pela chave. Esse arquivo local é ignorado pelo Git; não compartilhe nem versione a chave.
2. No Dashboard, selecione a piscina desejada e clique em **Usar pHmetro nesta piscina**. A troca é imediata e vale para todas as contas: a partir daí, as próximas leituras vão somente para essa piscina.
3. No Codespaces, a porta 3000 precisa estar com visibilidade **Public** para que o ESP32 consiga alcançá-la; uma porta **Private** exige autenticação do GitHub, que o dispositivo não consegue fazer. Altere a visibilidade na aba **Ports** somente depois de trocar a chave. Uma porta pública torna o site e a API acessíveis pela internet; as rotas da aplicação continuam exigindo autenticação e a rota do dispositivo exige a chave.
4. No firmware, use a URL encaminhada da porta do backend seguida por `/api/device/readings/ph`. A conexão deve usar HTTPS com verificação de certificado.
5. A rota exige a chave no header `X-Device-Key` e recebe um JSON como `{"ph":7.35}`. Se nenhuma piscina estiver selecionada no Dashboard, a API retorna HTTP 503 e não grava a leitura.

Essa rota registra as leituras no mesmo histórico usado pelo site. O Dashboard consulta o servidor a cada 30 segundos para atualizar o painel; o cabo USB ainda é necessário para gravar um novo firmware, mas não para transmitir medições depois do upload. Como há um único destino ativo compartilhado, a última conta que clicar em **Usar pHmetro nesta piscina** direciona as próximas leituras do aparelho. A variável antiga `ESP32_POOL_ID` não é mais usada e pode ser removida do `.env` ou dos secrets do Codespaces.

## Análises laboratoriais

A seção **Análises laboratoriais** permite criar análises independentes, identificar amostras, configurar intervalos automáticos de 1 segundo a 365 dias e solicitar execuções manuais. O backend executa o agendamento mesmo sem a página aberta. Resultados são classificados e persistidos no MySQL; histórico e gráficos consultam os registros salvos. A classificação aceita pH de 0 a 14 e os resultados inválidos são rejeitados.

Uma execução automática ou manual fica pendente até a próxima leitura válida que o ESP32 enviar à API. Cada leitura conclui no máximo uma execução pendente; sem uma leitura nova, a execução expira como falha após 10 minutos. O intervalo automático é independente das execuções manuais.

O firmware atual mede e transmite continuamente o pH da solução que está em contato com a sonda. Ele não identifica a amostra e não possui mecanismo para trocar frascos. Portanto, antes de solicitar uma execução, confirme que a sonda está na amostra indicada; a automação agenda e processa leituras, mas não movimenta fisicamente amostras. As execuções pendentes compartilham um único ESP32 e são serializadas entre contas.

Para validar regras de classificação, intervalos e agendamento, execute `npm test`.

## Firmware Arduino

`arduino/phmetro.txt` é uma cópia de referência do código; editá-lo não altera o firmware gravado no ESP32. Para mudar o programa da placa, abra ou copie o código para um sketch `.ino` no Arduino IDE, selecione a placa e a porta e use **Upload**. Grave apenas depois de conferir as configurações de rede e calibração.

### Configurar o Wi-Fi sem editar o firmware

Depois de gravar no ESP32 a versão atualizada de `arduino/phmetro.ino` (essa atualização inicial ainda exige Arduino IDE e cabo USB), não é mais necessário editar o sketch para trocar a rede:

1. Ligue o ESP32. Se ele não conseguir conectar à rede salva, o visor LCD mostrará o nome e a senha temporária da rede de configuração `MOpH-XXXX`.
2. Conecte o celular ou computador a essa rede. Se o sistema avisar que não há internet, escolha permanecer conectado.
3. Abra `http://192.168.4.1`, informe o nome e a senha da rede Wi-Fi desejada e toque em **Conectar**.
4. Quando a página confirmar a conexão, volte a conectar o celular ou computador à rede habitual.

As credenciais ficam armazenadas na memória do ESP32 e são enviadas somente pelo portal local; não são enviadas ao site ou ao servidor. O portal volta a abrir automaticamente se a conexão salva falhar.

Redes Wi-Fi abertas (sem senha) também podem ser configuradas. Redes escolares que exigem usuário institucional, WPA2-Enterprise/802.1X ou uma página de autenticação no navegador não são suportadas por este firmware; nesses casos, use uma rede 2,4 GHz compatível, como uma rede de convidados WPA2-Personal.

O firmware de referência também contém envio ao Google Sheets. Esse envio é separado da integração do site: o Dashboard recebe a leitura serial pelo navegador.

## Estrutura do projeto

```text
server/           API Express, autenticação e acesso ao banco
web/              Aplicação React e configuração do Vite
arduino/          Código-fonte de referência do ESP32
create-db.sql     Schema para bancos novos
migrations/       Migrações para bancos existentes
.env.example      Exemplo de configuração local
```

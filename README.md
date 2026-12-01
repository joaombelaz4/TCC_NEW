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

## Tutorial rápido: Codespaces + ESP32

Este é o caminho recomendado para usar o site e o ESP32 pela internet. O ESP32 envia os dados ao endereço HTTPS público do Codespace; estar no mesmo Wi-Fi não substitui a configuração da porta, da chave e da piscina. Não use `localhost` no firmware.

### Configurar uma vez

1. Crie o `.env` sem sobrescrever um arquivo existente e gere uma chave:

```bash
cp -n .env.example .env
openssl rand -hex 32
```

Copie a chave gerada, sem aspas ou espaços, para `ESP32_DEVICE_KEY` no `.env`; você vai copiá-la para o firmware no passo 6. Gere outro valor aleatório para `JWT_SECRET`. Não publique nem compartilhe essas chaves.

2. Crie o banco apenas se ainda não existir um container MySQL. O schema inicial já inclui as tabelas do ESP32 e das análises laboratoriais:

```bash
docker run --name aquamonitor-mysql --detach --restart unless-stopped \
  --publish 3306:3306 \
  --env MYSQL_ROOT_PASSWORD=tcc2026 \
  --env MYSQL_DATABASE=tcc \
  --volume aquamonitor-mysql-data:/var/lib/mysql \
  --volume "$PWD/create-db.sql:/docker-entrypoint-initdb.d/001-create-db.sql:ro" \
  mysql:8.0
```

Os valores de `MYSQL_ROOT_PASSWORD` e `MYSQL_DATABASE` devem ser iguais a `DB_PASSWORD` e `DB_NAME` no `.env`. Se o container já existir, não repita `docker run`; use `docker start aquamonitor-mysql` quando ele estiver parado.

3. Instale as dependências do site uma vez:

```bash
npm install
npm --prefix web install
```

4. Se estiver reutilizando um banco antigo, aplique apenas as migrações que ainda faltam. Bancos criados agora com `create-db.sql` não precisam delas. Rode cada comando necessário uma única vez:

- `001`: somente para bancos anteriores às leituras sem cloro.

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/001-allow-ph-only-readings.sql
```

- `002`: somente para bancos anteriores à seleção compartilhada da piscina do ESP32.

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/002-shared-esp32-pool-selection.sql
```

- `003`: somente para bancos anteriores ao módulo de análises laboratoriais.

```bash
docker exec -i -e MYSQL_PWD="$(sed -n 's/^DB_PASSWORD=//p' .env)" aquamonitor-mysql mysql -uroot "$(sed -n 's/^DB_NAME=//p' .env)" < migrations/003-lab-analysis-module.sql
```

Não execute uma migração novamente se ela já foi aplicada; a migração `001` altera uma tabela existente.

5. Inicie o site e deixe esse terminal aberto:

```bash
npm run dev
```

Esse comando compila o frontend e inicia o backend na porta 3000. No Codespaces, abra a aba **Ports** e copie o endereço HTTPS encaminhado da porta 3000; deixe-a **Private** por enquanto.

6. Prepare e grave o firmware uma vez. Crie o arquivo de chave local:

```bash
cp -n arduino/secrets.example.h arduino/secrets.local.h
```

Substitua o valor de `ESP32_DEVICE_KEY` nesse arquivo pela mesma chave do `.env`. Em `arduino/phmetro.ino`, confira `apiURL`: deve ser o endereço HTTPS copiado da porta 3000, seguido de `/api/device/readings/ph`. Se o endereço não corresponder ao Codespace atual, atualize-o antes de gravar. Instale o suporte à placa ESP32 e as bibliotecas **ArduinoJson** e **LiquidCrystal_I2C**, abra o sketch, selecione sua placa e faça **Upload**. Se o Arduino IDE pedir que o nome da pasta do sketch corresponda ao arquivo `.ino`, aceite criar a pasta sugerida e mantenha `secrets.local.h` junto do `.ino`. Só depois de configurar a mesma chave no servidor e no firmware, mude a porta 3000 para **Public** na aba **Ports**. A porta pública deixa o site e a API acessíveis pela internet; as rotas do site exigem login e a rota do dispositivo exige a chave. O arquivo `secrets.local.h` não deve ser compartilhado ou enviado ao Git.

7. Configure o Wi-Fi do aparelho uma vez. Se ele já tiver uma rede salva e conseguir conectar, o portal não aparece. Para configurar ou trocar a rede, reinicie o ESP32 e, assim que a tela acender, segure **BOOT** por 3 segundos até o LCD indicar que a rede será apagada. Não mantenha BOOT pressionado antes de energizar a placa; isso pode colocá-la no modo de gravação. Depois, conecte o celular/computador à rede temporária `MOpH-XXXX`, abra `http://192.168.4.1`, informe a rede Wi-Fi com internet e aguarde a confirmação. As credenciais ficam salvas no ESP32.

8. No site, crie sua conta, cadastre uma piscina e, no Dashboard, clique em **Usar pHmetro nesta piscina**. O destino é compartilhado: se outra conta associar o aparelho, essa associação substitui a anterior.

### Ligar no dia a dia

1. Se o MySQL estiver parado, execute `docker start aquamonitor-mysql`.
2. Na raiz do projeto, execute `npm run dev` e mantenha o terminal aberto.
3. Confirme que a porta 3000 continua **Public** na aba **Ports**.
4. Ligue o ESP32. Ele reconecta ao Wi-Fi salvo e envia uma leitura a cada 5 segundos. Não precisa deixar o Arduino IDE aberto nem conectar o cabo USB; só grave firmware novamente se mudar a chave ou o endereço da API.
5. Abra o site pelo endereço encaminhado e confira o Dashboard. A página atualiza as leituras a cada 30 segundos.

Para esse fluxo, não execute `npm --prefix web run dev`: esse comando abre o Vite separado e é apenas para desenvolvimento do frontend. O banco não inclui usuário de demonstração.

### Erros comuns

- `ESP32_DEVICE_KEY deve ter pelo menos 32 bytes`: gere uma chave com `openssl rand -hex 32`, configure-a no `.env` e em `secrets.local.h`, reinicie `npm run dev` e grave o sketch novamente.
- `ECONNREFUSED` ou erro ao conectar ao MySQL: confirme que o container `aquamonitor-mysql` está rodando e que `DB_PASSWORD`/`DB_NAME` correspondem à configuração usada ao criar o container.
- Erro de compilação `secrets.local.h: No such file`: crie o arquivo copiando `arduino/secrets.example.h` e configure a chave.
- Erro `ArduinoJson.h` ou `LiquidCrystal_I2C.h` não encontrado: instale a biblioteca indicada pelo Library Manager do Arduino IDE e compile de novo.
- Resposta HTTP `401`: a chave gravada no ESP32 não corresponde à chave do servidor. Atualize os dois lados; mudança no firmware exige novo **Upload**.
- Resposta HTTP `503` dizendo que não há piscina associada: selecione a piscina no Dashboard e clique em **Usar pHmetro nesta piscina**.
- Erro de conexão HTTPS no Monitor Serial: confirme que a porta está **Public**, que `apiURL` usa o endereço encaminhado HTTPS atual e que o ESP32 tem acesso à internet para sincronizar o horário.
- Avisos do Vite sobre `outDir` ou tamanho do bundle não são falhas se o build terminar com `built`. O build do frontend já foi validado neste projeto.

O endpoint recebe `POST /api/device/readings/ph`, com a chave no header `X-Device-Key` e JSON como `{"ph":7.35}`. HTTP `201` confirma que a leitura foi gravada. O ESP32 registra no mesmo histórico do site; a conta que fizer a última associação define a piscina que recebe as próximas leituras. `ESP32_POOL_ID` não é mais usado.

## Análises laboratoriais

A seção **Análises laboratoriais** permite criar análises independentes, identificar amostras e solicitar execuções manuais. O agendamento automático usa o intervalo já salvo; novas análises usam o padrão de 30 minutos. O backend executa o agendamento mesmo sem a página aberta. Resultados são classificados e persistidos no MySQL; histórico e gráficos consultam os registros salvos. A classificação aceita pH de 0 a 14 e os resultados inválidos são rejeitados.

Uma execução automática ou manual fica pendente até a próxima leitura válida que o ESP32 enviar à API. Cada leitura conclui no máximo uma execução pendente; sem uma leitura nova, a execução expira como falha após 10 minutos. O intervalo automático é independente das execuções manuais.

O firmware atual mede e transmite continuamente o pH da solução que está em contato com a sonda. Ele não identifica a amostra e não possui mecanismo para trocar frascos. Portanto, antes de solicitar uma execução, confirme que a sonda está na amostra indicada; a automação agenda e processa leituras, mas não movimenta fisicamente amostras. As execuções pendentes compartilham um único ESP32 e são serializadas entre contas.

Para validar regras de classificação, intervalos e agendamento, execute `npm test`.

## Firmware Arduino

`arduino/phmetro.ino` é o código-fonte do sketch. Para gravar ou atualizar o programa, abra-o no Arduino IDE, selecione a placa e a porta e use **Upload**. Se o IDE pedir uma pasta de sketch com o mesmo nome do arquivo, aceite a criação e mantenha `secrets.local.h` ao lado do `.ino`.

### Configurar o Wi-Fi sem editar o firmware

Depois do primeiro **Upload**, o ESP32 guarda as credenciais e reconecta sozinho. Se a conexão salva falhar, ele abre o portal `MOpH-XXXX`; para trocar uma conexão que ainda funciona, reinicie o ESP32 e, assim que a tela acender, segure **BOOT** por 3 segundos para apagar as credenciais e abrir o portal. Não segure BOOT antes de energizar a placa. As credenciais são enviadas somente ao ESP32, não ao site ou ao servidor.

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

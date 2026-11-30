# BusqueSeuÔnibus — v0.3 (Java 25)

Aplicação local de consulta à rede de ônibus de São Paulo. Java 25, Spring Boot 4.2.0, Maven, HTML/CSS/JavaScript e Leaflet 1.9.4. O GTFS fornecido pelo usuário está em `data/gtfs.zip`. Não há dependência de Node.js ou banco de dados. Requer internet para baixar dependências, carregar mapas e acessar Olho Vivo.

## Windows / PowerShell

1. Instale JDK 25 e Maven 3.10.2 e confira `java -version` e `mvn -version`.
2. Extraia o ZIP e abra PowerShell na pasta que contém `pom.xml`.
3. Configure a chave somente no terminal (não no código):

```powershell
$secret = Read-Host 'Token SPTrans' -AsSecureString
$env:SPTRANS_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
mvn spring-boot:run
```

4. Abra http://localhost:8080. Autorize geolocalização se desejar. Sem a chave, busca e pontos GTFS continuam funcionando. O servidor fica restrito a 127.0.0.1.
   - Uma chave recém-homologada pode levar de 24 a 48 h para passar a valer na API. Até lá, `/api/v1/status` retorna `AUTH_FAILED` mesmo com a chave correta no portal. Use `GET /api/v1/diagnose` para ver o HTTP e o corpo bruto do login.
5. Para testar a API em outro terminal: `Invoke-RestMethod http://localhost:8080/api/v1/status` (ONLINE, TOKEN_MISSING, AUTH_FAILED ou UNAVAILABLE).
6. Se quiser substituir a base posteriormente, troque `data/gtfs.zip` e reinicie, ou configure `GTFS_PATH` antes de iniciar. Não extraia o GTFS.

## Fluxo

A tela do mapa é dividida em painel (busca, camadas e detalhes) e mapa, com legenda. O uso é organizado em três passos: buscar a linha, escolher um ponto no mapa e acompanhar as previsões. Os ônibus exibidos são somente os da linha selecionada, para não poluir o mapa. Filtros de camadas ficam recolhidos por padrão.

Pesquisar 1016-10 ou Jabaquara, escolher linha, mover mapa e clicar em ponto verde; habilitar somente pontos da linha se necessário. O zoom mínimo de pontos é 14. Marcadores laranja representam veículos com GPS. A opção Pontos Olho Vivo (roxo) carrega paradas oficiais de corredores sob demanda; a primeira carga pode demorar por consultar cada corredor. Esses pontos usam a identificação oficial e mostram previsões, não o catálogo completo GTFS. O painel GTFS lista todas as linhas/sentidos cadastrados para o ponto; as frequências refletem o calendário e o deslocamento programado entre o início da viagem e a parada. Prefixo numérico é consultado na frota se não houver linha correspondente. O botão Ver itinerário no mapa centraliza o mapa no traçado.

## Dados e limites

- 1.351 linhas, 22.058 pontos atendidos por ônibus, 2.236 viagens modelo e 2.236 shapes após filtro route_type=3 e relacionamento por stop_times. O feed completo também inclui metrô/trem.
- As frequências são faixas planejadas, não horários exatos de chegada. Não existe calendar_dates.txt no arquivo fornecido; não há ajustes específicos para feriados.
- A correspondência automática GTFS/Olho Vivo exige ID idêntico e distância de até 25 m. Não presume que códigos de fontes distintas sejam equivalentes. A camada roxa é independente e evita associação errada. Quando não houver previsão, o sistema informa o motivo quando identificável, sem inventar ETA. O GPS é atualizado a cada 30 s, respeitando cache compartilhado de 30 s. As coordenadas de itinerários são da base e não representam desvios operacionais atuais.
- O mapa padrão utiliza OpenStreetMap (com atribuição). Para publicação, revisar termos e política de tiles: https://operations.osmfoundation.org/policies/tiles/ . Não há armazenamento da geolocalização; o navegador envia os limites do mapa ao backend local.
- Documentação SPTrans: https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/documentacao-api . Autenticação POST com token e cookie de sessão mantido no backend; nenhum token é entregue ao frontend.

## API local

`GET /api/v1/catalog`, `/status`, `/diagnose`, `/lines?query=Jabaquara`, `/stops?south=-23.62&west=-46.66&north=-23.60&east=-46.63`, `/stops/{id}`, `/stops/{id}/arrivals`, `/lines/{id}/route`, `/vehicles?line=1016-10`, `/official-stops?south=...&west=...&north=...&east=...`, `/official-stops/{id}/arrivals`.

## Migração e verificação

Nesta versão: Java 25, Spring Boot 4.2.0, starter Web MVC, Jackson 3 (JsonMapper) e virtual threads habilitadas. O cliente HTTP usa java.net.http.HttpClient com cookies de sessão. O catálogo, GTFS e frontend foram preservados.

## Verificação feita (30/11/2026)

`mvn clean package` compilou no JDK 25 (Temurin 25.0.5.1) e a aplicação subiu localmente. A integração Olho Vivo foi testada com chave real: login `200 true`, `/Posicao` `200` com cerca de 1,38 MB e o painel retornou 17 veículos para a linha 1016-10, com status `ONLINE`.

Correções desta rodada:

- O login enviava POST sem `Content-Length` e o Cloudflare da SPTrans respondia `411 Length Required`. O cliente passou a usar HTTP/1.1 com corpo vazio, o que envia `Content-Length: 0`.
- O token deixou de ter valor padrão embutido no `application.properties`; agora vem somente de `SPTRANS_TOKEN`.
- Interface refeita em três passos (buscar linha, escolher ponto, acompanhar), com legenda do mapa e estados vazios didáticos.
- Novo `GET /api/v1/diagnose` mostra o HTTP e o corpo bruto do último login, útil quando o portal diz "homologada" mas a API responde `false`.

Para repetir o teste do catálogo, sem Maven:

```powershell
New-Item -ItemType Directory -Force build/checks | Out-Null
javac -encoding UTF-8 -d build/checks src/main/java/br/com/busqueseuonibus/Catalog.java checks/CatalogCheck.java
java -Xmx512m -cp build/checks br.com.busqueseuonibus.CatalogCheck data/gtfs.zip
```

Próximos passos: testes automatizados do cliente HTTP, limites de uso da API, validação manual da correspondência de paradas, ETA própria por map matching, histórico GPS, persistência PostGIS, testes E2E e revisão de acessibilidade.

## Aplicativo instalável (PWA)
Hospede o mesmo Spring Boot com HTTPS. Configure SERVER_ADDRESS=0.0.0.0, PORT conforme provedor, GTFS_PATH se necessário e SPTRANS_TOKEN como segredo de ambiente. Não habilite DIAGNOSTICS_ENABLED em produção. Revogue tokens anteriormente publicados no histórico Git. Android: Chrome > Instalar app. iPhone: Safari > Compartilhar > Adicionar à Tela de Início. APK nativo não incluído; iPhone não instala APK. O service worker não armazena respostas da API nem tiles. O aplicativo requer internet para previsões. As cores das linhas usam route_color do GTFS quando presente e válido, caso contrário azul-marinho. A distância de pontos próximos é em linha reta, não a distância de caminhada.

Alertas: selecione uma previsão e toque em Avisar em 5 min. O aviso é visual e pode vibrar em dispositivos compatíveis, somente enquanto o app está aberto no ponto selecionado; não é push em segundo plano. A distância veículo–ponto, quando GPS recente de veículo correspondente está carregado no mapa, é em linha reta e não estima percurso.

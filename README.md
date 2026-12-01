# BusqueSeuÔnibus

Consulta de transporte público e planejamento de viagens em São Paulo e região, desenvolvido pela **LUPOTEC**. O aplicativo Android funciona diretamente no dispositivo, sem servidor próprio, domínio ou banco de dados externo. O backend Java original continua disponível para execução local e PWA.

**Versão Android publicada: 1.0.36 — 30/11/2026**

[Baixar APK assinado](https://github.com/herbertlupo/busqueseuonibus/releases/download/bso-mobile-36/busqueseuonibus.apk) · [Release 1.0.36](https://github.com/herbertlupo/busqueseuonibus/releases/tag/bso-mobile-36) · [Build e testes](https://github.com/herbertlupo/busqueseuonibus/actions/runs/46539535720)

Branch de desenvolvimento: `feature/ui-realtime-improvements`. [PR #1](https://github.com/herbertlupo/busqueseuonibus/pull/1). O número de versão Android é gerado pela pipeline (1.0.<run_number>), independentemente da versão interna do package.json.

**Revisão 1.0.37:** código integrado; publicação ainda não confirmada — [pipeline](https://github.com/herbertlupo/busqueseuonibus/actions/runs/46541534114).

## Instalação e atualização

1. Baixe o APK assinado da release oficial acima e instale no Android, autorizando a origem quando solicitado.
2. Abra o aplicativo e permita localização precisa durante o uso. Para acompanhamento de viagem, autorize também notificações.
3. A tela inicial tenta obter automaticamente a posição do aparelho e mostrar os pontos próximos. Se o GPS falhar, use a busca manual.
4. Atualizações compatíveis são disponibilizadas no próprio aplicativo. Se a interface indicar novo APK, instale a nova versão assinada sobre a anterior, preservando a assinatura e os dados locais.

O APK é para Android. O código iOS existe, mas ainda não há IPA assinado publicado nem acompanhamento nativo de viagem para iPhone. Consulte a seção de desenvolvimento abaixo.

## Funcionalidades atuais

| Área | Estado |
| --- | --- |
| Chegadas | Busca por linha, destino ou prefixo; pontos próximos; previsões Olho Vivo verificadas; GPS dos ônibus SPTrans |
| Itinerário do veículo | Ao tocar na previsão, destaca o ônibus específico (linha, prefixo e sentido) e o traçado compatível com o destino, quando disponível |
| De / Para | Busca de endereços com autocomplete, origem pelo GPS, alternativas sem seleção automática, ordenação por duração, caminhada ou baldeações |
| Mapa de viagem | Traçados GTFS, caminhadas Geoapify pelas ruas quando disponíveis, origem/destino/embarque/desembarque e etapas selecionáveis |
| Viagem ativa Android | Detecção automática de embarque, progresso pelas paradas, notificações locais, som/vibração, cancelamento |
| GPS do passageiro | Posição atual e círculo de precisão no mapa durante viagem ativa; opção de focalizar a posição |
| Favoritos | Pontos e linhas locais |
| Aparência | Modo claro, escuro ou automático (18h–6h); mapa Geoapify Positron/Dark Matter com fallback OpenStreetMap |
| Interface | Abas Chegadas, De / Para e Favoritos; rodapé LUPOTEC e versão à direita; mapa sem legendas flutuantes na versão atual |
| Atualizações | APK assinado e OTA com manifesto assinado, verificação de integridade e compatibilidade nativa |

O mapa mantém os créditos exigidos pelos provedores em formato compacto; na 1.0.36 foi removido o botão flutuante de créditos e a atribuição permanece visível. O logotipo gráfico original LUPOTEC ainda não substituiu a marca textual no rodapé.

### O que mudou nas versões recentes

- **1.0.23–1.0.30:** integração regional ARTESP, catálogo comprimido sem perda, reformulação do itinerário e da consulta, caminhada pelas ruas, seleção explícita de alternativa, mapa simplificado, GPS inicial automático e rodapé LUPOTEC.
- **1.0.31:** primeira implementação do serviço nativo Android para acompanhamento em segundo plano e alertas sonoros.
- **1.0.32:** reavaliação de caminhadas e horários, integração de previsões no primeiro embarque.
- **1.0.33:** detecção automática do embarque por correlação do GPS do passageiro e do ônibus durante pelo menos dois minutos, sem botão Embarquei.
- **1.0.34:** ampliação da cobertura metropolitana ARTESP, até oito resultados, candidatos diversificados, previsão nas conexões e cores do GTFS.
- **Revisão 35 / commit a0b9e5f:** até 24 candidatos para refinamento, avaliação das conexões antes de limitar resultados, auditoria de linhas e regressões, ajustes de interface e sobreposição de barras.
- **1.0.36:** seleção do ônibus específico na tela Chegadas com traçado por destino; GPS do passageiro no mapa durante viagem ativa; remoção de legendas e controles flutuantes desnecessários, mantendo os créditos do mapa compactos. Abertura do painel de acompanhamento não é forçada a cada retorno ao aplicativo.

- **1.0.37:** permite consultar chegadas no ponto exato de desembarque e pontos próximos ao destino (até 12 pontos em raio de 600 m em linha reta), pelos marcadores ou pelas etapas do itinerário. Botão Voltar ao itinerário recupera a viagem selecionada. A consulta usa dados ao vivo somente quando disponíveis e verificados.

## Planejamento de viagens

O algoritmo atual é uma busca heurística própria, executada no dispositivo. Não é uma implementação RAPTOR nem usa a API de rotas do Google Maps.

- Busca paradas de origem/destino em raio de 1.500 m e conexões de até 650 m em linha reta.
- Considera viagens diretas e até duas baldeações (três trechos de ônibus).
- Avalia calendário, exceções quando fornecidas, horários programados, frequências e offsets de chegada/partida.
- A caminhada inicial é estimada a 75 m/min com fator de distância 1,25; conexões têm margens de 1–3 min, conforme distância.
- Preserva candidatos e variantes de embarque/desembarque; refina até 24 alternativas com Geoapify e previsões oficiais SPTrans, reaproveitando consultas.
- Recalcula espera, embarque, desembarque e chegada usando o tempo de caminhada refinado. Previsões recentes são usadas somente quando há correspondência de linha/destino e horário alcançável, inclusive em conexões próximas (janela de até 45 min para o horário em que o passageiro estará pronto).
- Ordena e deduplica até oito opções por linha, fonte, sentido e destino. O passageiro escolhe; nenhuma é aberta automaticamente.
- Cores oficiais GTFS quando disponíveis, com cores alternativas para distinguir trechos no mapa. Sem previsão ao vivo, usa horários estimados e informa a limitação.

As durações não são garantidas: dependem dos dados GTFS, da atualização das previsões, do trajeto a pé e das condições operacionais. Não há ainda modelo próprio de trânsito ou ETA do veículo por histórico.

### Acompanhamento automático no Android

1. Escolha o trajeto e toque **Iniciar viagem**.
2. Aguarde o reconhecimento do embarque; o aplicativo consulta o GPS oficial dos ônibus SPTrans a cada 30 s, no serviço de localização em primeiro plano do Android.
3. O reconhecimento exige o mesmo veículo, proximidade de até 50 m, precisão do celular de até 40 m, capturas alinhadas temporalmente (até 5 s), quatro amostras distintas, movimento compatível durante no mínimo 120 s, deslocamento acumulado de 100 m e líquido de 60 m. O primeiro par deve estar próximo do ponto de embarque (até 200 m).
4. Após confirmar, trava o prefixo e atualiza a contagem de paradas nos intervalos verificados. Se perder correspondência, pausa. Não troca de ônibus por conta própria.
5. Avisa a duas paradas, no próximo ponto e no desembarque, quando reconhecidos, com notificação de alta prioridade, som padrão e vibração. No ponto de desembarque, confirme **Já desci** para liberar a próxima baldeação ou caminhada final. Novo embarque também é automático.
6. Cancele a viagem para encerrar GPS e notificação persistente. Atualização do app fica bloqueada durante viagem ativa.

O reconhecimento pode demorar mais de dois minutos; não há garantia em percursos curtos, sinais imprecisos, veículos com GPS atrasado ou sentido/letreiro sem correspondência. Acompanhe também a sinalização do ônibus. O serviço não reinicia sozinho após encerramento forçado; Android pode limitar notificações e execução em economia de bateria. Ainda exige validação de campo.

Em linhas ARTESP sem GPS integrado, permanece em espera, sem inventar confirmação. O aviso **Avisar em 5 min** na tela Chegadas emite notificação nativa quando a previsão cruza o limite, mas a consulta ainda depende dessa tela aberta. Não confundir com o serviço de acompanhamento da viagem.

Detalhes: [mobile/TRIP_TRACKING.md](mobile/TRIP_TRACKING.md).

## Fontes de dados e cobertura

| Fonte | Dados | Limitação |
| --- | --- | --- |
| SPTrans GTFS | Linhas, paradas, shapes, horários e calendário | Snapshot local em data/gtfs.zip; precisa de atualização periódica |
| SPTrans Olho Vivo | Previsão de chegada e posição dos veículos | Autenticação oficial, dependência de internet, cobertura e atualização da API |
| ARTESP GTFS | Ônibus intermunicipais da Grande São Paulo | Horários programados/interpolados; sem GPS ao vivo integrado |
| Geoapify | Endereços, autocomplete, roteamento de pedestres e tiles | Chave e limites do serviço; fallback de caminhada aproximada |
| OpenStreetMap / OpenMapTiles | Base cartográfica e atribuição | Respeitar licenças e condições de uso |
| Cittamobi / Osasco municipal | Investigação de cobertura em andamento | Sem integração autorizada de GPS e GTFS municipal no app |

O build Android inclui ARTESP, com recorte regional ampliado de Osasco, ABC e conexões metropolitanas a leste. IDs regionais são separados dos IDs SPTrans. A correspondência de previsão GTFS/Olho Vivo exige ID coincidente e distância de até 25 m. A base municipal de Osasco poderá ser adicionada em `data/osasco.zip` quando houver feed autorizado. Metrô e trem não fazem parte do planejador atual.

Links oficiais: [Olho Vivo](https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/documentacao-api), [ARTESP GTFS](https://dadosabertos.artesp.sp.gov.br/dataset/gtfs), [Geoapify](https://www.geoapify.com/), [OpenStreetMap](https://www.openstreetmap.org/copyright). Ver [mobile/OSASCO.md](mobile/OSASCO.md) e [pesquisa de transporte](tools/transit-research/README.md).

## Arquitetura

| Componente | Responsabilidade |
| --- | --- |
| src/main/java | Backend local Java 25 / Spring Boot 4.2 / Maven |
| src/main/resources/static | HTML, CSS, JavaScript, Leaflet 1.9.4; interface base e lógica de chegadas |
| mobile/scripts/catalog.py, regional_catalog.py | Conversão GTFS e integração regional |
| mobile/scripts/prepare.py, redesign.py | Geração da interface mobile, recursos e catálogo gzip |
| mobile/src/bridge.js, live.js, catalog.js | Ponte Capacitor, HTTP nativo, SPTrans, catálogo local |
| mobile/src/planner.js, journey-timing.js | Busca e reavaliação de horários/conexões |
| mobile/src/journey-navigation.js, journey-view.js, planner-ui.js | Caminhadas, apresentação e seleção das alternativas |
| mobile/src/appearance.js, location.js, redesign.css | Mapa, aparência, GPS e interface |
| mobile/src/trip-tracking.js, mobile/native/android/ | UI de acompanhamento, serviço Java, correlação GPS e notificações |
| mobile/src/updater.js, update-policy.js, scripts/update_metadata.py | Atualização OTA, assinatura e ABI |
| mobile/checks, mobile/scripts/audit-routes.mjs | Testes e auditoria de cobertura |
| .github/workflows | Validação, compilação Android e publicação |

O catálogo comprimido `catalog.bin` é carregado e descomprimido em memória. O aplicativo mobile usa Capacitor 8, Node 22, Python 3, esbuild e Java nativo para Android. Não precisa do Spring Boot em execução. A conexão com APIs e mapas exige internet. Favoritos e preferências ficam no dispositivo. A posição do passageiro usada para correlação é mantida em memória no serviço; serviços de mapa/geocodificação/roteamento recebem as consultas necessárias.

## Desenvolvimento mobile

Na raiz do repositório, Windows PowerShell, com Node.js 22+, Python 3.12, JDK 21 para testes/build Android, Android Studio e SDK Android 36:

```powershell
git switch feature/ui-realtime-improvements
git pull --ff-only
cd mobile
npm install
npm test
python -m unittest discover -s checks -p 'test_*.py'
$env:BSO_INCLUDE_ARTESP = "1"
npm run build
# Somente na primeira configuração da plataforma:
npm run android:add
npm run android:sync
npm run android:open
```

Para compilar APK de debug local após sincronizar:
```powershell
cd android
.\gradlew.bat assembleDebug
```

Saída: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Para a instalação normal, prefira o APK assinado da release. Um APK debug não substitui necessariamente uma instalação assinada com outra chave. Para iOS, é necessário macOS/Xcode, assinatura Apple e os comandos ios:add, ios:sync e ios:open; não há IPA publicado. As instruções históricas em [mobile/README.md](mobile/README.md) complementam a preparação do ambiente, mas o estado funcional e as versões devem seguir este README.

### Releases e segurança

A pipeline [mobile-android.yml](.github/workflows/mobile-android.yml) publica APK assinado, `web-bundle.zip` e `update.json` na tag `bso-mobile-N`. O manifesto é assinado e a integridade do pacote é verificada antes da aplicação. O hash ABI inclui configuração Capacitor, lockfile e código Java nativo. Alterações incompatíveis exigem novo APK; alterações apenas web podem chegar via OTA quando a ABI coincide.

Preservar keystore e assinatura nas atualizações. Não incluir valores de tokens, senhas, chaves privadas ou HAR autenticados em documentação, logs ou commits. A configuração mobile atual tem valores padrão embutidos e admite substituição local; isso não protege segredos em repositório público ou APK. Revogar/rotacionar chaves expostas e avaliar restrições/quotas dos provedores antes de distribuir a terceiros. No backend local, usar variável SPTRANS_TOKEN. O armazenamento Preferences não é um cofre criptografado.

## Validação da versão 1.0.36

Build [46539535720](https://github.com/herbertlupo/busqueseuonibus/actions/runs/46539535720), commit `23c2297`, concluído com sucesso:

- 50 testes JavaScript aprovados, nenhum reprovado.
- 2 testes Python aprovados, incluindo as verificações Java TripProgressCheck e BusMatchCheck.
- Auditoria de rotas, build Gradle, assinatura e publicação concluídos.
- Catálogo SPTrans: 1.351 linhas e 22.058 pontos. Catálogo combinado: 61,41 MiB antes da compressão e 12,76 MiB gzip (sem perda).
- APK assinado: aproximadamente 18,1 MB; pacote OTA: aproximadamente 13,5 MB.

Esses resultados comprovam a pipeline e os cenários automatizados, não o funcionamento de todas as viagens em condições reais.

### Auditoria de divergências com Google Maps / Moovit

Em comparações reais até Eco Berrini, o Google Maps mostrou itinerários de aproximadamente 1h13–1h15, enquanto versões anteriores do app mostraram aproximadamente 1h42 ou mais. A origem GPS exata e as previsões daquela janela não foram reproduzidas.

A auditoria da 1.0.36 confirmou no catálogo:
- **SPTrans:** 574J-10, 4734-10, 477P-10, 6414-10, 6338-10, 709A-10, 5106-21, 4732-31, 502J-10 e 607C-21.
- **ARTESP:** 051 e 446.
- **279:** ausente do catálogo combinado auditado.
- Teste substituto entre paradas públicas: indisponível porque os rótulos exatos procurados não constavam do catálogo.
- Diagnóstico específico 574J-10 → 5106-21: zero conexões encontradas pelo filtro do script, que depende do ponto de embarque público procurado. Isso não prova que a baldeação é impossível na rede real.

Para reproduzir a auditoria após gerar o catálogo regional:
```powershell
cd mobile
node scripts/audit-routes.mjs
```

## Roadmap e pendências

- [ ] Validar a inspeção de desembarque/destino e o retorno ao itinerário em dispositivo real (revisão 1.0.37).

- [ ] Validar em campo embarque automático, viagens curtas, paradas, tela bloqueada, interrupção de GPS, economia de bateria, baldeações, alertas e cancelamento.
- [ ] Validar tela de chegada/itinerário do ônibus específico e posição do passageiro em Android real; comparar interface com o protótipo aprovado e corrigir eventuais sobreposições.
- [ ] Reproduzir Eco Berrini com coordenadas de origem/destino e data/hora fixadas, testar as linhas auditadas e localizar diferenças de dados/algoritmo.
- [ ] Revisar atualização GTFS, cobertura da linha 279 e correspondência de pontos; avaliar algoritmo por rodadas RAPTOR, Pareto, diferentes horários de partida e até três baldeações. RAPTOR ainda não implementado.
- [ ] Melhorar estimativas com dados de trânsito/velocidade históricos e previsões confiáveis, sem reduzir artificialmente os tempos.
- [ ] Obter feed municipal autorizado de Osasco e fonte de GPS regional; prosseguir investigação offline de modelos de dados, sem reutilizar credenciais de terceiros. Integrar metrô/CPTM posteriormente.
- [ ] Implementar alertas por voz, desvio de rota, recálculo e aviso de ponto perdido; considerar acompanhamento da espera do ônibus fora da tela Chegadas.
- [ ] Compactar e testar opções de itinerário, cores por operador e acessibilidade; incorporar logo gráfico LUPOTEC no rodapé quando houver asset adequado.
- [ ] Validar iOS, assinatura de IPA e acompanhamento nativo; medir bateria, memória e quotas em dispositivos reais.
- [ ] Revisar distribuição, licenças e gestão de chaves antes de publicação pública ampla.

## Backend local / PWA (documentação histórica v0.3)

O conteúdo abaixo se refere ao backend original, não ao aplicativo Android 1.0.36. Os números e verificações históricas são referentes ao snapshot e ao ambiente então usados. A PWA não possui o serviço nativo de viagem.

### Windows / PowerShell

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

### Fluxo

A tela do mapa é dividida em painel (busca, camadas e detalhes) e mapa, com legenda. O uso é organizado em três passos: buscar a linha, escolher um ponto no mapa e acompanhar as previsões. Os ônibus exibidos são somente os da linha selecionada, para não poluir o mapa. Filtros de camadas ficam recolhidos por padrão.

Pesquisar 1016-10 ou Jabaquara, escolher linha, mover mapa e clicar em ponto verde; habilitar somente pontos da linha se necessário. O zoom mínimo de pontos é 14. Marcadores laranja representam veículos com GPS. A opção Pontos Olho Vivo (roxo) carrega paradas oficiais de corredores sob demanda; a primeira carga pode demorar por consultar cada corredor. Esses pontos usam a identificação oficial e mostram previsões, não o catálogo completo GTFS. O painel GTFS lista todas as linhas/sentidos cadastrados para o ponto; as frequências refletem o calendário e o deslocamento programado entre o início da viagem e a parada. Prefixo numérico é consultado na frota se não houver linha correspondente. O botão Ver itinerário no mapa centraliza o mapa no traçado.

### Dados e limites

- 1.351 linhas, 22.058 pontos atendidos por ônibus, 2.236 viagens modelo e 2.236 shapes após filtro route_type=3 e relacionamento por stop_times. O feed completo também inclui metrô/trem.
- As frequências são faixas planejadas, não horários exatos de chegada. Não existe calendar_dates.txt no arquivo fornecido; não há ajustes específicos para feriados.
- A correspondência automática GTFS/Olho Vivo exige ID idêntico e distância de até 25 m. Não presume que códigos de fontes distintas sejam equivalentes. A camada roxa é independente e evita associação errada. Quando não houver previsão, o sistema informa o motivo quando identificável, sem inventar ETA. O GPS é atualizado a cada 30 s, respeitando cache compartilhado de 30 s. As coordenadas de itinerários são da base e não representam desvios operacionais atuais.
- O mapa padrão utiliza OpenStreetMap (com atribuição). Para publicação, revisar termos e política de tiles: https://operations.osmfoundation.org/policies/tiles/ . Não há armazenamento da geolocalização; o navegador envia os limites do mapa ao backend local.
- Documentação SPTrans: https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/documentacao-api . Autenticação POST com token e cookie de sessão mantido no backend; nenhum token é entregue ao frontend.

### API local

`GET /api/v1/catalog`, `/status`, `/diagnose`, `/lines?query=Jabaquara`, `/stops?south=-23.62&west=-46.66&north=-23.60&east=-46.63`, `/stops/{id}`, `/stops/{id}/arrivals`, `/lines/{id}/route`, `/vehicles?line=1016-10`, `/official-stops?south=...&west=...&north=...&east=...`, `/official-stops/{id}/arrivals`.

### Migração e verificação

Nesta versão: Java 25, Spring Boot 4.2.0, starter Web MVC, Jackson 3 (JsonMapper) e virtual threads habilitadas. O cliente HTTP usa java.net.http.HttpClient com cookies de sessão. O catálogo, GTFS e frontend foram preservados.

### Verificação feita (30/11/2026)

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

### Aplicativo instalável (PWA)
Hospede o mesmo Spring Boot com HTTPS. Configure SERVER_ADDRESS=0.0.0.0, PORT conforme provedor, GTFS_PATH se necessário e SPTRANS_TOKEN como segredo de ambiente. Não habilite DIAGNOSTICS_ENABLED em produção. Revogue tokens anteriormente publicados no histórico Git. Android: Chrome > Instalar app. iPhone: Safari > Compartilhar > Adicionar à Tela de Início. Esta seção descreve somente a PWA; o APK nativo está disponível na release Android acima. iPhone não instala APK. O service worker não armazena respostas da API nem tiles. O aplicativo requer internet para previsões. As cores das linhas usam route_color do GTFS quando presente e válido, caso contrário azul-marinho. A distância de pontos próximos é em linha reta, não a distância de caminhada.

Alertas: selecione uma previsão e toque em Avisar em 5 min. O aviso é visual e pode vibrar em dispositivos compatíveis, somente enquanto o app está aberto no ponto selecionado; não é push em segundo plano. A distância veículo–ponto, quando GPS recente de veículo correspondente está carregado no mapa, é em linha reta e não estima percurso.

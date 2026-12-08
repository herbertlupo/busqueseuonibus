# BusqueSeuÔnibus

**Transporte público em São Paulo e região metropolitana, na palma da mão.**

Desenvolvido pela **LUPOTEC**, o BusqueSeuÔnibus reúne consulta de ônibus em tempo real, previsão de chegada, planejamento de itinerários e acompanhamento de viagens por GPS em uma única aplicação.

A versão Android executa o catálogo de transporte e o planejador diretamente no celular, sem depender de um backend próprio em produção.

[![Android](https://img.shields.io/badge/Android-APK-3DDC84?logo=android&logoColor=white)](https://github.com/herbertlupo/busqueseuonibus/releases/latest)
[![Java](https://img.shields.io/badge/Java-25-ED8B00)](pom.xml)
[![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor)](mobile/package.json)
[![Build Android](https://github.com/herbertlupo/busqueseuonibus/actions/workflows/mobile-android.yml/badge.svg?branch=feature%2Fui-realtime-improvements)](https://github.com/herbertlupo/busqueseuonibus/actions/workflows/mobile-android.yml)

## Download

| Plataforma | Disponibilidade |
| --- | --- |
| Android | **[Baixar APK oficial assinado — 1.0.132](https://github.com/herbertlupo/busqueseuonibus/releases/download/bso-mobile-132/busqueseuonibus.apk)** |
| Web/PWA | Backend local disponível neste repositório |
| iOS | Código experimental; desenvolvimento suspenso por enquanto |

**Última versão Android verificada em 03/12/2026:** [1.0.132](https://github.com/herbertlupo/busqueseuonibus/releases/tag/bso-mobile-132), publicada em 02/12/2026. Consulte também [todas as releases](https://github.com/herbertlupo/busqueseuonibus/releases) para versões mais novas.

### Instalação

1. Baixe o APK assinado da release oficial.
2. Autorize a instalação pelo navegador ou gerenciador de arquivos, quando solicitado pelo Android.
3. Permita acesso à localização durante o uso e às notificações para acompanhar viagens.
4. Instale novas versões sobre a anterior, preservando a assinatura e os dados locais.

A alteração nativa de embarque da versão 1.0.132 exige atualização do APK, não apenas do pacote OTA.

## Funcionalidades

### Chegadas e mapa

- Localização de pontos próximos ao passageiro.
- Consulta por número da linha, destino, prefixo e endereço.
- Previsões oficiais da SPTrans (Olho Vivo), com indicação da qualidade/idade dos dados.
- Localização dos ônibus da linha selecionada no mapa.
- Agrupamento de pontos próximos compatíveis, inclusive entre operadores.
- Consulta do itinerário e das paradas da linha; visualização do veículo específico a partir de uma previsão.
- Integração regional ARTESP, com GPS e estimativas quando a fonte disponibiliza dados suficientes.

### Planejamento De / Para

- Busca de origem e destino por endereço, coordenadas ou GPS.
- Alternativas com ônibus diretos ou até duas baldeações.
- Caminhadas por vias públicas via Geoapify, com aproximação quando não há rota disponível.
- Ordenação por recomendação, tempo de viagem, caminhada e baldeações.
- Consideração do calendário, horários, frequências, conexões e previsões recentes.
- Mapa do itinerário e consulta de pontos de embarque/desembarque.

### Acompanhamento de viagem no Android

- Embarque automático por correlação do GPS do passageiro com o veículo, quando possível.
- Detecção alternativa de movimento compatível com o itinerário pelo GPS do celular.
- Acompanhamento das paradas percorridas e restantes.
- Serviço nativo em primeiro plano, com notificação persistente durante a viagem.
- Alertas de proximidade do desembarque, com som e vibração.
- Confirmação manual de embarque/desembarque como alternativa.
- Mapa acompanhando o passageiro e rodapé expansível com as paradas da viagem.

A detecção é heurística e depende da precisão do GPS, geometria do itinerário, velocidade e atualização dos veículos. Não substitui a conferência da linha e do ponto pelo passageiro.

### Endereços, favoritos e experiência

- Autocomplete com debounce de 300 ms e reaproveitamento de requisições simultâneas.
- Cache IndexedDB de até 2.000 consultas, com validade de 30 dias para resultados positivos.
- Histórico local de até 30 endereços selecionados.
- Índice offline de nomes e endereços das paradas GTFS, sem pretensão de cobrir todas as ruas.
- Prioridade geográfica baseada na última localização disponível (aproximada na consulta ao provedor), sem solicitar GPS a cada digitação.
- Favoritos de pontos, linhas e itinerários.
- Temas claro, escuro e automático.

## Fontes de dados e cobertura

| Fonte | Uso no aplicativo |
| --- | --- |
| [SPTrans GTFS / Olho Vivo](https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/documentacao-api) | Catálogo de linhas e paradas, itinerários, posições e previsões oficiais |
| [ARTESP GTFS](https://dadosabertos.artesp.sp.gov.br/dataset/gtfs) / [CCM](https://ccm.artesp.sp.gov.br/) | Transporte intermunicipal, dados programados e posições disponíveis |
| [Geoapify](https://www.geoapify.com/) | Geocodificação, autocomplete, roteamento a pé e mapas |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Base cartográfica, com atribuição |

A cobertura é determinada pelos feeds disponíveis e pelas condições de cada API. O catálogo regional inclui conexões metropolitanas; não garante cobertura integral de todas as linhas municipais. Metrô e trem não estão integrados ao planejador atual.

Os dados GTFS são estáticos e precisam ser atualizados periodicamente. O aplicativo preserva as previsões oficiais SPTrans mesmo quando há divergência entre os rótulos de destino do GTFS e do Olho Vivo. A associação da parada continua exigindo ID coincidente e coordenadas compatíveis (até 25 m). Na ARTESP, as estimativas próprias dependem de posições recentes, movimento e correspondência com o traçado; horários programados são diferenciados de previsões ao vivo.

## Arquitetura

```mermaid
flowchart TD
    U[Passageiro] --> UI[Interface mobile - HTML CSS JS / Leaflet]
    UI --> B[Capacitor bridge]
    B --> C[Catálogo GTFS local]
    B --> L[Clientes de dados ao vivo]
    L --> SP[SPTrans Olho Vivo]
    L --> AR[ARTESP CCM]
    B --> P[Planejador de itinerários]
    C --> P
    P --> G[Geoapify - endereços e caminhada]
    UI --> A[Cache IndexedDB e favoritos locais]
    UI --> T[Serviço Android nativo]
    T --> GPS[GPS do aparelho]
    T --> SP
    T --> N[Notificações de viagem]
    R[GitHub Releases] --> O[Atualizador APK / OTA]
    O --> UI
```

O aplicativo possui duas modalidades independentes:

- **Mobile:** Capacitor 8, JavaScript, Leaflet, esbuild, código Android nativo em Java e catálogo GTFS comprimido. Acesso às APIs via HTTP nativo.
- **Backend local/PWA:** Java 25, Spring Boot 4.2.0, Maven, Jackson e cliente HTTP com cookies de sessão. A interface web base também é reaproveitada na geração mobile.

O planejador local combina busca por rodadas (até três trechos), busca direta e heurísticas de conexão, com refinamento dos horários e das caminhadas. Não é uma implementação integral de RAPTOR nem depende do Google Maps para calcular rotas.

## Estrutura do repositório

```text
busqueseuonibus/
├── data/                    # Feeds GTFS
├── src/main/
│   ├── java/                 # Backend Spring Boot
│   └── resources/static/     # Interface web compartilhada
├── mobile/
│   ├── src/
│   │   ├── bridge.js         # Integração Capacitor
│   │   ├── live.js           # SPTrans Olho Vivo
│   │   ├── artesp-live.js    # Integração regional
│   │   ├── catalog.js        # Catálogo e consultas locais
│   │   ├── planner.js        # Planejamento de itinerários
│   │   ├── journey-timing.js # Refinamento dos horários
│   │   ├── address-cache.js  # Cache, histórico e índice de busca
│   │   ├── trip-tracking.js  # Interface de viagem ativa
│   │   └── updater.js        # Atualizações
│   ├── native/android/      # Serviço GPS e lógica nativa
│   ├── scripts/             # Preparação, catálogo e empacotamento
│   └── checks/              # Testes automatizados
├── .github/workflows/        # CI/CD e publicação
└── pom.xml
```

## Desenvolvimento local

### Aplicativo Android

Requisitos: Git, Node.js 22+, Python 3.12, JDK 21 e Android Studio com Android SDK 36.

No Windows, utilizando PowerShell:

```powershell
git clone -b feature/ui-realtime-improvements https://github.com/herbertlupo/busqueseuonibus.git
cd busqueseuonibus/mobile
npm install
npm test
python -m unittest discover -s checks -p 'test_*.py'

$env:BSO_INCLUDE_ARTESP = "1"
npm run build

# Apenas na primeira configuração:
npm run android:add

npm run android:sync
npm run android:open
```

Para gerar APK de debug:

```powershell
cd android
.\gradlew.bat assembleDebug
```

Saída: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Um APK de debug pode ter assinatura diferente da versão distribuída e não substituí-la diretamente.

### Backend web local

Requisitos: JDK 25, Maven e o arquivo `data/gtfs.zip`.

Na raiz do projeto:

```powershell
$secret = Read-Host 'Token SPTrans' -AsSecureString
$env:SPTRANS_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
mvn spring-boot:run
```

Acesse [http://localhost:8080](http://localhost:8080). Por padrão, o backend escuta em `127.0.0.1`.

Configurações: `SPTRANS_TOKEN`, `GTFS_PATH`, `PORT`, `SERVER_ADDRESS` e `DIAGNOSTICS_ENABLED`. Mantenha diagnósticos desativados em produção.

### API REST local

Base: `/api/v1`.

| Método | Endpoint | Finalidade |
| --- | --- | --- |
| GET | `/status` | Estado da integração Olho Vivo |
| GET | `/metrics` | Contagem, erros, cache e p95 por endpoint |
| GET | `/catalog` | Estatísticas do catálogo |
| GET | `/lines?query=477P-10` | Pesquisa de linhas |
| GET | `/stops/nearby?lat=-23.55&lon=-46.63` | Pontos próximos |
| GET | `/stops?south=...&west=...&north=...&east=...` | Pontos na área do mapa |
| GET | `/stops/{id}` | Detalhes e linhas da parada |
| GET | `/stops/{id}/arrivals` | Previsões de chegada |
| GET | `/lines/{id}/route?withStops=true` | Itinerário e paradas |
| GET | `/vehicles?line=477P-10` | Posições dos veículos |

A API local não oferece todas as funcionalidades exclusivas do aplicativo nativo.

## Testes e publicação

O workflow [Android APK e atualizações](.github/workflows/mobile-android.yml) executa testes JavaScript, testes Python/Java, geração do catálogo e frontend, auditoria de rotas, build Gradle e publicação assinada.

```powershell
cd mobile
npm test
python -m unittest discover -s checks -p 'test_*.py'
npm run build
node scripts/audit-routes.mjs
```

A versão 1.0.132 teve a [pipeline Android concluída com sucesso](https://github.com/herbertlupo/busqueseuonibus/actions/runs/46962231652). Os testes automatizados verificam cenários controlados; ainda é necessário testar o GPS, a interface e as previsões em campo.

### APK e OTA

Cada release Android assinada publica:

- `busqueseuonibus.apk` — instalação ou atualização nativa.
- `web-bundle.zip` — pacote de atualização da interface e lógica web.
- `update.json` — manifesto de versão e integridade assinado.

O atualizador verifica assinatura, integridade e compatibilidade nativa (ABI). Mudanças somente web podem ser entregues via OTA quando compatíveis. Mudanças no serviço Java, plugins ou configuração nativa exigem novo APK.

Mais detalhes em [mobile/UPDATES.md](mobile/UPDATES.md).

## Resiliência da integração SPTrans (código atual, próxima release 1.0.x)

- Cache de posições: 15 s; previsões: 30 s; consultas cadastrais: 6 h. A idade de `hr` limita o reaproveitamento de respostas em cache; uma resposta oficial recém-recebida não é descartada por divergência de destino ou por idade de referência.
- Posições de uma linha: consulta direcionada por `codigoLinha` oficial, incluindo todos os sentidos conhecidos. A frota global continua sendo usada para descoberta, saúde e fallback.
- Até três tentativas para falhas transitórias, com backoff exponencial e jitter. HTTP 429 abre uma janela de espera de pelo menos 60 s, respeitando Retry-After, sem repetir imediatamente.
- Circuit breaker por endpoint: cinco falhas transitórias consecutivas abrem o circuito por 60 s; uma tentativa de recuperação após a espera.
- Cache de contingência por até 180 s desde a consulta, com indicação de dado desatualizado; não reutilizado para falhas de autenticação.
- Métricas locais em memória no bridge mobile: `window.BSO_MOBILE.api('/metrics')`. Contagens de tentativas, falhas, hits, deduplicação e p95 numérico das últimas 200 durações por endpoint; sem tokens ou coordenadas.
- Backend Java: TTL por endpoint, retry/circuit breaker, métricas em `GET /api/v1/metrics` e remoção do token padrão do application.properties. A API REST não compartilha o cache do mobile. [Contrato OpenAPI (endpoints de integração)](docs/api/openapi.yaml).
- O workflow [update-gtfs.yml](.github/workflows/update-gtfs.yml) baixa somente feeds configurados nos secrets `SPTRANS_GTFS_URL` e `ARTESP_GTFS_URL` (aceita `EMTU_GTFS_URL` como alternativa), valida ZIP, tabelas e cobertura, e prepara o catálogo antes de substituir a versão. Sem URLs configuradas, não altera dados. A execução agendada e o despacho manual pelo GitHub dependem de o workflow estar disponível na branch padrão; o arquivo está na branch de desenvolvimento. Nenhum feed foi atualizado nesta alteração.
- O iOS passa a ser executado somente manualmente. O Android continua com publicação 1.0.x automática.
- Proteção nativa com Android Keystore, remoção de tokens ainda embarcados no mobile, gestão de credenciais, rate limiting por cliente e testes completos de campo permanecem pendentes.

## Privacidade e segurança

- Endereços pesquisados, favoritos e histórico ficam armazenados localmente no aparelho; não há conta de usuário obrigatória nem banco de dados próprio remoto para esses registros.
- Consultas necessárias são enviadas aos provedores externos de mapa, geocodificação, roteamento e transporte.
- O serviço de viagem utiliza localização durante o acompanhamento; encerre a viagem quando não precisar mais do rastreamento.
- Nunca publique tokens, chaves privadas, senhas ou dados de sessão. A configuração mobile ainda contém chaves padrão embutidas no código; elas devem ser rotacionadas e a gestão de credenciais revisada antes de distribuição ampla. O backend agora exige SPTRANS_TOKEN no ambiente para consultas ao vivo. Valores embarcados no APK ou em repositório não são segredos protegidos.
- Preserve a keystore Android e a chave privada OTA fora do Git; utilize GitHub Actions Secrets para assinatura.
- Respeite as condições de uso, quotas e atribuições de cada provedor.

## Histórico recente

| Versão | Mudança principal |
| --- | --- |
| 1.0.128–129 | Isolamento dos pontos da linha no mapa e recuperação da exibição da frota nos dois sentidos |
| 1.0.130 | Experimento de estimativas SPTrans por GPS, posteriormente revertido |
| 1.0.131 | Restauração da consulta original de previsões oficiais SPTrans |
| 1.0.132 | Cache e autocomplete de endereços; ajuste da detecção automática de embarque para leituras GPS a cada segundo |

## Roadmap

- [ ] Validar a versão atual em viagens reais, especialmente embarque em trânsito lento, atualização das paradas e vibração nativa no aviso de próxima parada.
- [ ] Comparar previsões oficiais e resultados do planejador com os dados observados em campo.
- [ ] Aprimorar cobertura metropolitana e atualização dos feeds.
- [ ] Medir latência de busca, consumo de memória, bateria e quotas das APIs.
- [ ] Melhorar acessibilidade e tratamento de falhas de rede.
- [ ] Revisar armazenamento de credenciais e privacidade antes de distribuição pública ampla.
- [ ] Avaliar integração de metrô/CPTM e retomar iOS futuramente.

## Documentação complementar

- [Desenvolvimento mobile](mobile/README.md)
- [Atualizações e assinatura](mobile/UPDATES.md)
- [Acompanhamento de viagem](mobile/TRIP_TRACKING.md)
- [Integração regional / Osasco](mobile/OSASCO.md)
- [iOS](mobile/IOS.md)

Os documentos complementares podem conter detalhes históricos; o README principal descreve a revisão atual.

## Sobre

Projeto desenvolvido pela **LUPOTEC** para facilitar o uso diário do transporte público. Não é um aplicativo oficial da SPTrans ou da ARTESP, nem garante horários de chegada.

[Repositório](https://github.com/herbertlupo/busqueseuonibus) · [Releases](https://github.com/herbertlupo/busqueseuonibus/releases) · [Issues](https://github.com/herbertlupo/busqueseuonibus/issues)

# Diagnóstico de fontes municipais de Osasco
Ferramenta de análise local, fora do build do aplicativo. Não armazena nem redistribui o HAR, não executa chamadas de rede, não usa credenciais capturadas. 
Executar na raiz: python tools/transit-research/inspect_har.py caminho.har
Teste: python -m unittest discover -s tools/transit-research -p 'test_*.py'

## Resultado da inspeção manual do HAR de 30/11/2026
245 requisições; diretório público com 39.687 registros nacionais. Em Osasco, Viação Osasco (29 códigos, 105 registros) e Urubupungá Municipal Osasco (19 códigos, 39 registros): 48 códigos municipais, 144 registros. Cinco páginas completas de linhas intermunicipais, 303 posições de parada (67+103+41+65+27). Há horários estruturados por posição, mas não há atributos HTML de latitude/longitude nas páginas examinadas; os mapas são imagens. Não se confirmou calendário semanal completo, coordenadas, geometria ou GPS ao vivo das linhas municipais. Não é um feed GTFS pronto. Não misturar horários ou trajetos com ARTESP/SPTrans. 
O GTFS oficial da ARTESP já é integrado pela compilação Android. O build 23 importou 176 linhas regionais, 5637 paradas, 844 padrões, 25477 viagens; catálogo total comprimido 9 MiB. 
Discussão comunitária: https://prosa.raulhc.cc/t/des-cittamobi-e-uma-proposta-para-pwnar-gps-info-dos-buzu/174 — não documenta uma integração de transporte funcional, trata de Salvador. Não utilizar endpoints de pagamento, homologação ou bancos privados.
Próximo requisito: fonte autorizada de paradas georreferenciadas, sequências, horários/calendário e geometria, preferencialmente GTFS municipal. A CMTO tem portal de transparência em https://cmto.com.br/transparencia.php. A integração de tempo real deve usar API com acesso autorizado.

## CCM e CKAN — 01/12/2026

HAR sanitizado: 195 requisições, consultas GET de linhas, rotas e posições em `/onibus/ao-vivo/`. A posição contém `atualizado_em`, `linhas[].codigo`, `disponivel` e `onibus[]` com `prefixo`, `sentido`, `lat`, `lng`, `idade_s`. A captura da linha 390 mostrou dois veículos; não confirma movimento real nem cobertura contínua. O adaptador mobile converte a idade em timestamp, preserva o sentido, limita cache e não inventa ETA. `BSO_ARTESP_POSITIONS_URL` deve permanecer vazio até haver uma fonte autorizada compatível; não incorporar chaves no app. Termos: https://ccm.artesp.sp.gov.br/termos-de-uso-das-apis.

CKAN: https://dadosabertos.artesp.sp.gov.br/api/3/action/package_show?id=gtfs — descoberta de recursos e atualização do catálogo estático. O recurso atual, 061f18c6-e294-42ca-92ce-52d3030ee12d, de 09/11/2026, já corresponde ao URL fixado em regional_catalog.py. DataStore inativo para esse ZIP. Não foi identificado feed GTFS-RT no grupo público Ônibus. A consulta JSON direta não foi validada nesta sessão; nenhuma mudança na rotina de download.

# EMTU GPS — 03/12/2026
Fonte observada no mapa público: GET https://rest-emtu.noxxonsat.com.br/rest/lineDetails?linha=380.
Captura: 16 respostas HTTP 200, 5 veículos, atualização a cada 30 s. A autenticação não aparece nas requisições HAR, mas há referência Basic no JavaScript; acesso anônimo independente ainda não confirmado. Não usar credenciais capturadas, cookies nem cabeçalhos falsificados. O cliente consulta anonimamente, respeita 401/403 e 429 e mantém CCM como fonte alternativa independente; confirmar condições de uso com o provedor antes de distribuição ampla.
Somente GPS é integrado; geometria/horários/pontos permanecem no GTFS oficial. seqPonto=0 em todas as observações, não deve ser utilizado para ETA. Não publicar HAR bruto.
GTFS ARTESP: recurso 061f18c6-e294-42ca-92ce-52d3030ee12d atualizado em 03/12/2026. O workflow agora baixa essa fonte pública por padrão (configurações existentes têm precedência) e valida antes de substituir.

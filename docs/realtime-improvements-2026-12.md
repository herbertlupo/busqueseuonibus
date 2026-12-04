# Incremento de experiência e tempo real — 04/12/2026
- Radar do ponto: consulta todas as linhas cadastradas, frota e disponibilidade parcial. Não garante que um veículo em operação atende aquele sentido.
- Previsões por parada: consulta sob demanda e separa estimado/programado/ao vivo.
- GPS regional Android: NoxxonSat anônimo quando linha/destino/sentido são verificados, CCM contingência por sentido e código único. Não utiliza credenciais do HAR. Integração ainda depende de permissão e disponibilidade; a API ao vivo não foi confirmada de modo independente nesta revisão.
- Estimativas: histórico de três posições, velocidade ponderada e rejeição de posição explicitamente fora da rota. Não são previsões oficiais.
- Acessibilidade: Olho Vivo atributo a booleano e HAR EMTU acessibilidade sim/não; desconhecido fica omitido.
- Desvios: dois fixes fora da mesma rota, não é alerta operacional confirmado. Avisos oficiais: links para SPTrans (busca por linha) e página EMTU de alterações operacionais. Sem feed autorizado estruturado, não há notificação automática de interrupções.
- Aviso de saída: opt-in, app visível, previsão fresca, caminhada + dois minutos de margem. Não promete entrega em segundo plano.
- Conexões: reavaliação em foreground e sugestão de alternativas a partir da próxima parada de desembarque; não altera a viagem ativa automaticamente. As alternativas devem ser conferidas pelo passageiro.
- Rotinas: armazenamento local de dia e horário em itinerários favoritos; sugestões na tela Chegadas.
- Widget Android: snapshot de horários absolutos com data da consulta. Atualiza quando o ponto configurado é consultado no app; não é rastreamento em segundo plano.
- Worker: cálculo em thread separada com fallback à implementação anterior; pode usar memória adicional ao descompactar catálogo. Não foi feito benchmark no dispositivo.
- APK novo necessário porque o hash ABI muda com o serviço nativo e widget. Pipeline mantém 1.0.x.
Fontes: https://www.sptrans.com.br/desenvolvedores/api-do-olho-vivo-guia-de-referencia/documentacao-api/ ; https://www.emtu.sp.gov.br/emtu/home/alteracoesOperacionais.htm ; https://dadosabertos.artesp.sp.gov.br/dataset/gtfs ; HAR EMTU 03/12/2026 (não publicado).

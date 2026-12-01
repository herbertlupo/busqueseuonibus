# iOS — instalação gratuita (experimental)

O aplicativo iOS é gerado no GitHub Actions em macOS/Xcode 26, sem conta Apple Developer paga. O IPA da release **não está assinado pela Apple**: não instala por simples toque no arquivo. Requer assinatura pessoal gratuita no dispositivo via SideStore ou AltStore. iOS 17 ou superior é o alvo inicial.

## Instalação
1. No Windows, siga o guia oficial de instalação do [SideStore](https://docs.sidestore.io/), com iPhone disponível para o pareamento inicial. Use sua própria conta Apple; não forneça credenciais ao GitHub.
2. Ative Modo Desenvolvedor se solicitado e conclua a configuração do SideStore/LocalDevVPN conforme o guia oficial.
3. Baixe busqueseuonibus.ipa da release iOS mais recente (tag bso-ios-N) e importe no SideStore para assinar e instalar.
4. Conceda localização durante uso, valide busca, mapa, GPS, previsão e itinerário. Use normalmente longe do Windows com internet.
5. Renove a assinatura a cada sete dias no SideStore. A renovação automática pode falhar e exige as condições de rede do SideStore; não confundir com OTA. Não desinstale o app para atualizar se deseja preservar dados.

## Atualizações
A pipeline mobile-ios.yml gera IPA, manifesto e bundle web assinados com a chave OTA já usada no projeto. Tags bso-ios-N são independentes de bso-mobile-N, não alteram o latest do Android. O app iOS seleciona releases iOS por sequência numérica, valida assinatura, plataforma e ABI, e aplica somente bundles compatíveis. Alteração nativa exige novo IPA e assinatura pessoal. OTA não renova o perfil Apple.

## Limites da primeira versão
O serviço Java de acompanhamento automático é exclusivo do Android. A primeira versão iOS inclui a interface compartilhada, consultas, planejamento, mapas, favoritos e localização em primeiro plano; precisa de validação real de cookies SPTrans, WebView, GPS, OTA e assinatura SideStore. Notificações nativas de viagem e GPS em segundo plano para iOS ficam para uma implementação Swift posterior. A publicação da pipeline não equivale a instalação bem-sucedida no iPhone. Não há IPA assinado por conta Apple paga.

O repositório público usa runner macOS padrão gratuito. APIs externas estão sujeitas a franquias e condições de uso.

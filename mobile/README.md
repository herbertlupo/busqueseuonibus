# BusqueSeuÔnibus Mobile — sem servidor próprio
A versão nativa reutiliza a interface web, empacota um catálogo JSON derivado de data/gtfs.zip e usa HTTP nativo para a API Olho Vivo. Não requer Java/Spring Boot em execução, servidor, domínio ou banco externo. Os mapas online e a API exigem internet. Os favoritos ficam em cada aparelho. O token é informado localmente e guardado em Preferences (não é um cofre criptografado).
## Android / Windows
Instale Node.js 22+, Python 3, Android Studio 2025.2.1+ e o SDK Android 36. Use o JDK do Android Studio. No PowerShell, a partir da raiz do repositório:
```powershell
cd mobile
npm install
npm test
npm run build
npm run android:add
npm run android:sync
npm run android:open
```
Execute em um Android real por USB (depuração USB autorizada), ou use Build > Generate App Bundles or APKs > Generate APKs. Alternativamente, no PowerShell com JAVA_HOME apontando para o JDK do Android Studio e SDK configurado:
```powershell
cd android
.\gradlew.bat assembleDebug
```
O APK de teste fica em android/app/build/outputs/apk/debug/app-debug.apk. Instale no aparelho autorizando a origem, abra o app e informe a chave SPTrans. Para atualizações, use npm run android:sync e gere o APK novamente. Preserve a mesma chave de assinatura para atualizar sem perder dados.
## iPhone
APK não é compatível com iOS. É necessário construir o aplicativo iOS em macOS com Xcode 26+, localmente ou em um ambiente de build macOS. Após npm install e npm run build: npm run ios:add, npm run ios:sync, npm run ios:open. Confira as descrições de localização no Info.plist e inclua PrivacyInfo.xcprivacy no target App no Xcode. Configure Signing & Capabilities para uma conta Apple autorizada. A conta gratuita (Personal Team) exige renovação periódica, em geral a cada 7 dias. AltStore pode ajudar a assinar um IPA compatível a partir do Windows, mas não compila código iOS; um IPA precisa existir primeiro. O projeto não inclui um IPA assinado.
## Testes e limites
- npm test usa respostas simuladas. Não prova cookies/autenticação em Android ou iOS reais.
- A SPTrans exige POST de autenticação e reutilização da sessão. O cliente nativo tenta reutilizá-la e reautentica em 401/403. Testar com dados móveis, incluindo eventual HTTP 411 e uso simultâneo nos dois aparelhos.
- Catálogo JSON local, sem SQLite nesta versão. O tamanho e consumo de memória com o GTFS completo ainda precisam ser medidos. O GTFS é estático e só muda ao recompilar. O catálogo usa a mesma correspondência de parada (ID + distância até 25 m).
- Busca de endereços via Geoapify e catálogo local; a integração de pesquisa Google Places foi removida. Locais anteriormente salvos mantêm a origem dos dados e o prazo de validade original.
- Trânsito e avisos de ocorrências foram removidos; o acompanhamento de viagem e as previsões de ônibus permanecem ativos.
- Não publicar a chave no Git ou no APK; configure no próprio celular. Consulte os termos da SPTrans e dos tiles OpenStreetMap.

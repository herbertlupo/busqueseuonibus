# Atualizações Android e OTA

O workflow gera um APK de teste se os quatro segredos não estiverem configurados. O APK de teste não recebe OTA. Para publicar versões permanentes, configure uma única vez os segredos de assinatura no GitHub. Não coloque chaves privadas no repositório.

## Gerar chaves no Windows

Instale Git para Windows (inclui OpenSSL) e JDK. No PowerShell, fora da pasta Git:

```powershell
New-Item -ItemType Directory -Force "$HOME\bso-signing" | Out-Null
cd "$HOME\bso-signing"
keytool -genkeypair -v -keystore bso-android.p12 -storetype PKCS12 -alias busqueseuonibus -keyalg RSA -keysize 2048 -validity 10000
& "C:\Program Files\Git\usr\bin\openssl.exe" genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out bso-ota.pem
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\bso-android.p12")) | Set-Clipboard
```

Em Settings > Secrets and variables > Actions > New repository secret, crie:
- BSO_ANDROID_KEYSTORE_B64: conteúdo base64 da keystore (já copiado).
- BSO_ANDROID_STORE_PASSWORD: senha escolhida no keytool.
- BSO_ANDROID_KEY_PASSWORD: mesma senha, para PKCS12.
- BSO_OTA_PRIVATE_KEY: conteúdo integral do arquivo PEM (incluindo BEGIN/END). Para copiar: Get-Content -Raw .\bso-ota.pem | Set-Clipboard.

Guarde os arquivos e senhas em local seguro, com backup. Não cole no chat. Não perca nem troque a keystore entre versões. Após configurar os segredos, faça novo commit/push em mobile/ ou reexecute o workflow. Baixe o APK assinado da seção Releases. O APK debug anterior provavelmente precisa ser desinstalado uma vez; salve os favoritos e a chave antes.

## Fluxo
- O app consulta a última release ao abrir, ao voltar para primeiro plano e a cada cinco minutos enquanto aberto.
- O manifesto de atualização é assinado com RSA/SHA-256 e a integridade do ZIP é verificada pelo plugin Live Update. O bundle inclui metadados de compatibilidade (dependências nativas, configuração e chave pública).
- Atualizações compatíveis são baixadas após confirmação do usuário e aplicadas com recarga. Se a inicialização falhar, o plugin pode retornar ao bundle original e bloquear o bundle defeituoso.
- Alterações nativas exigem um novo APK assinado. O usuário confirma a instalação no Android.
- No iOS, um novo IPA continua necessário para mudanças nativas. Atualizações OTA compatíveis só funcionarão se o IPA for construído com a mesma chave pública, ABI e metadados; a assinatura Apple continua necessária.
- Sem hospedagem própria. Releases públicas contêm código e APK, mas não a chave SPTrans, a chave Geoapify ou as chaves privadas.

## Planejamento de trajetos
Abra De → Para, busque e selecione cada endereço. Para endereços completos, configure uma chave gratuita Geoapify (https://www.geoapify.com/). Sem chave, use GPS como origem, coordenadas ou pesquisa de paradas GTFS. O algoritmo considera somente ônibus, até uma baldeação no mesmo ponto, distâncias em linha reta, janelas de frequência e calendário da base GTFS. O resultado não é uma garantia de chegada nem navegação por ruas.

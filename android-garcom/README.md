# Kora Garçom (app Android)

App do celular do garçom. Ele acha sozinho o Kora Printer do computador do caixa na
rede do estabelecimento e abre o Palm, a tela do garçom. Se o IP do computador mudar,
o app acompanha sozinho; não precisa ler QR Code de novo.

## Como gerar o APK

O APK sai pronto do GitHub Actions, no workflow **Kora Garçom**
(`.github/workflows/kora-garcom.yml`). Ele roda sozinho a cada push que mexa nesta
pasta, e também pode ser disparado à mão em Actions, Kora Garçom, Run workflow.

1. Abra a execução que terminou com sucesso.
2. Em **Artifacts**, baixe `kora-garcom-apk` (vem um .zip com o `app-debug.apk`).

Para gerar no próprio computador, com Java 17, Gradle 8.7 e o SDK do Android
(variável `ANDROID_HOME`):

```
gradle -p android-garcom assembleDebug
```

O arquivo fica em `android-garcom/app/build/outputs/apk/debug/app-debug.apk`.

## Como instalar no celular

1. Passe o `app-debug.apk` para o celular (WhatsApp, Google Drive ou cabo).
2. Toque no arquivo. Na primeira vez o Android pede para permitir **instalar apps de
   fontes desconhecidas** para o app que abriu o arquivo (Drive, Arquivos, WhatsApp).
   Permita e volte.
3. Toque em **Instalar**. Se o Play Protect avisar, toque em **Instalar mesmo assim**.

## Como parear (uma vez por celular)

1. Ligue o celular no **mesmo Wi-Fi** do computador do caixa.
2. Abra o **Kora Printer** no computador do caixa.
3. Abra o **Kora Garçom** no celular. Ele mostra os Kora Printer achados na rede pelo
   nome do estabelecimento. Toque no seu.
4. No Kora Printer, toque em **Ligar celular do garçom**. Aparece um código de 6
   números, válido por 5 minutos.
5. Digite o código no celular e toque em **Ligar este celular**.

Pronto. Daí em diante o app abre direto a tela do garçom.

Cada celular recebe uma chave só dele. Celular perdido ou de quem saiu da equipe é
desligado na janela do Kora Printer, em **Celulares dos garçons**, no botão
**Desligar** ao lado do nome; os outros continuam funcionando.

## Como ele escolhe a tela

- **Com internet:** abre o Palm do sistema online.
- **Sem internet:** abre o Palm do Kora Printer pela rede local. A cada 30 segundos
  confere se a internet voltou e volta para o online sozinho.
- **Sem internet e sem Kora Printer:** mostra uma tela explicando o que conferir e
  tenta de novo sozinho.

## Trocar de estabelecimento

Qualquer um destes caminhos pede confirmação e apaga o pareamento:

- segurar o botão voltar do Android;
- segurar o ícone do app na tela inicial e tocar em **Trocar estabelecimento**;
- na tela de sem conexão, tocar em **Trocar de estabelecimento**.

## Rede usada

- Anúncio do Kora Printer: UDP, porta 8125 (o app só escuta).
- Ponte do Kora Printer: HTTP, porta 8123 (`/parear`, `/saude`, `/palm`).

Se o roteador isolar os aparelhos do Wi-Fi (rede de visitante, "isolamento de
cliente"), o celular não acha o Kora Printer. Use a rede principal do estabelecimento.

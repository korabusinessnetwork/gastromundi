# Relatório final, fila do dono de 2026-11-30

## Na main (PR #142, produção)
- Kora Printer: impressoras, áreas, o que vai para cada área e o layout do papel escolhidos na janela dele. O sistema manda o pedido inteiro e ele separa por área. A configuração do banco é importada uma vez.
- Configurações, Impressão mostra o estado do Kora Printer.
- App Kora Garçom (Android): acha o Kora Printer pelo Wi-Fi e liga por código de 6 dígitos. APK compilado no Actions (artefato kora-garcom-apk), ainda não testado num celular de verdade.
- Instalador do Kora Printer gerado e conferido no Windows do Actions (artefato kora-printer-windows), falta subir no Drive.
- Dashboard (rodada anterior, já em produção).

## Na branch, esperando o dono
- Site novo do kora.codes com pacote único e cadastro sozinho em /comecar. Pagamento só com provedor de teste.

## Verificação
- Suíte 345 arquivos, 5477 testes; lint e build limpos. Actions: instalador, APK e CI verdes.

## Mockado
- Provedor de pagamento (só o de teste). A função cadastro-self-service e as RPCs novas não rodaram contra banco de verdade.

Pendências em PENDENCIAS-DO-MATHEUS.md.

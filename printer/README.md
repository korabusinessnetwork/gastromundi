# Kora Printer

Programa do computador do caixa. Imprime as comandas e cupons do sistema KORA e
recebe os pedidos do celular quando a internet cai. Fica perto do relógio do
Windows, sem janela preta, e substitui a KORA Ponte.

Por dentro ele roda o mesmo servidor da Ponte (`../ponte/servidor.js`), com o
Node do próprio Electron e a janela escondida. O motor, a fila de impressão e o
vínculo com o estabelecimento são os mesmos, e os dados ficam na mesma pasta da
Ponte (`%LOCALAPPDATA%\KORA\Ponte\dados`): quem migra não liga nada de novo.

## O que acontece ao abrir pela primeira vez

1. Se a KORA Ponte antiga estiver ligada, o Kora Printer pede a ela para
   desligar a abertura com o Windows e sair. Depois apaga a tarefa agendada
   "KORA Ponte" e os atalhos "KORA Ponte" que tenham sobrado. É isso que tira a
   tela preta que aparecia ao ligar o computador.
2. Liga a abertura junto com o Windows, já escondido perto do relógio. O dono
   pode desligar no rodapé da janela.
3. Liga a Ponte por dentro e passa a mostrar o estado.

## Impressoras, áreas e o papel

Tudo é escolhido na janela do Kora Printer, em **Escolher impressoras e áreas**,
e não mais no navegador:

- **Áreas**: caixa, cozinha, bar, cada uma com a sua impressora do Windows. A
  principal recebe os cupons do caixa e tudo que não tiver área escolhida.
- **O que sai em cada área**: a área de cada categoria do cardápio, e a exceção
  de um produto que não segue a categoria dele.
- **Papel**: largura (58 ou 80 mm), vias e corte.
- **O que aparece no papel**: os blocos do cupom e da comanda, ligados ou
  desligados, na ordem escolhida com ↑ e ↓ (a lista segue a ordem do papel, com as
  linhas divisórias), e os textos (endereço, CNPJ, rodapé).

O QR Code do Pix na conta não é um bloco desta lista: ele sai logo abaixo do TOTAL, e quem
liga é o dono, no sistema, em Configurações, Meios de Pagamento.

O sistema manda o pedido inteiro (`POST /documento`) e o Kora Printer separa por
área e monta o papel com o motor do sistema (`ponte/gerado/motorImpressao.js`,
gerado por `npm run gerar-motor`). Na primeira vez, o sistema entrega a
configuração que estava no banco, para ninguém começar do zero.

O cardápio que aparece na tela é o mesmo que o caixa já manda para a Ponte; se
ainda não chegou, basta abrir o sistema neste computador com internet.

## Celular do garçom

Em **Ligar celular do garçom** sai um código de 6 dígitos, válido por 5
minutos. O app Kora Garçom (pasta `android-garcom/`) acha o Kora Printer sozinho
no Wi-Fi e pede esse código uma vez só.

## Gerar o instalador

O instalador sai de uma máquina Windows de verdade, no GitHub Actions
(`.github/workflows/kora-printer.yml`). Ele roda sozinho a cada push que mexe
em `printer/` ou `ponte/`, e também pode ser disparado à mão na aba Actions.
A execução:

- gera `KoraPrinter-Setup-<versão>.exe`;
- instala sem perguntar nada e abre o programa;
- confere que a Ponte de dentro responde na porta 8123, que nenhum CMD foi
  aberto e que o executável é de janela (sem console);
- tira uma foto da janela.

Instalador, foto e conferência ficam em **Actions, Kora Printer, a execução,
Artifacts, kora-printer-windows**.

No Linux o gerador do instalador precisa do Wine, e o Wine do ambiente de
desenvolvimento não funciona. Para testar a janela no Linux:
`npm install` e `npx electron . --no-sandbox` (com `xvfb-run` se não houver tela).

## Publicar uma versão

O instalador sai das Releases do GitHub (repositório público, download direto e
gratuito, sem a página de "não deu para verificar vírus" que o Google Drive mostra
para arquivo grande).

1. Suba o número em `printer/package.json` (`version`) e mescle na main. É só
   isso: o Actions gera o instalador, instala, abre, confere e, se essa versão
   ainda não tem Release, cria a `kora-printer-v<versão>` com `KoraPrinter-Setup.exe`.
2. Em `public/kora-printer/versao.json`, coloque a versão nova e o link
   `https://github.com/korabusinessnetwork/gastromundi/releases/download/kora-printer-v<versão>/KoraPrinter-Setup.exe`.
   O site publica o arquivo em `https://kora.codes/kora-printer/versao.json`, e
   todo Kora Printer aberto mostra "Versão nova disponível" com o botão Baixar
   (confere ao abrir e a cada 6 horas).
3. Os botões "Baixar o Kora Printer" do sistema usam `VITE_KORA_PRINTER_DOWNLOAD_URL`
   (Vercel), que aponta para o link fixo da última versão:
   `https://github.com/korabusinessnetwork/gastromundi/releases/latest/download/KoraPrinter-Setup.exe`.
   Não precisa mudar a cada versão.

## Aviso do Windows na instalação

Sem certificado de assinatura digital, o Windows mostra "O Windows protegeu o
seu computador" na primeira vez. Clique em **Mais informações** e depois em
**Executar assim mesmo**. O certificado custa de R$ 400 a R$ 2.000 por ano;
fica para depois (Restrições de Custo).

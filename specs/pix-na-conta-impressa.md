# Rodada 323: QR Code do Pix, no valor certo, na conta impressa

## 1. Escopo
A rodada 230 pôs o Pix com QR Code no valor certo na tela do caixa. Faltava o papel. Agora "Imprimir conta", a conta
que vai para a mesa antes de pagar, pode sair com o QR Code do valor dela: o cliente paga da mesa, avisa, e o caixa
confere no aplicativo do banco, como já confere.

- **No papel, logo abaixo do TOTAL:** "Pague com Pix", o valor, o QR Code, "Recebe: Cantina da Praca", "Leia o QR Code no
  aplicativo do seu banco e avise quem atende você." e "Vale só para esta conta, impressa em 25/12 às 21:30. Já pagou?
  Não pague de novo.". A chave Pix nunca sai escrita.
- **Nos três caminhos:** a janela do navegador (imagem), a Ponte KORA e o Kora Printer (a própria impressora desenha, pelo
  comando de QR Code do ESC/POS), em 58 e 80 mm.
- **Com o programa antigo no computador do restaurante,** a conta sai igual à de hoje, e a tela diz que falta atualizar.
- **A chave do dono,** desligada por padrão, em Configurações, Meios de Pagamento, no cartão da chave Pix, no computador e
  no celular, com "Ver como fica".
- **Quando não dá para pôr o QR Code,** a conta sai do mesmo jeito, na hora, e o motivo aparece embaixo do botão.

Por que cada tela é intuitiva:
- **Fechamento:** nenhum toque a mais. O botão é o mesmo, no mesmo lugar, e o recado, quando há, é uma linha que diz o que
  houve e o que fazer ("Abra o Kora Printer e toque em Procurar atualização.").
- **Configurações:** uma chave só, junto da chave Pix, com um texto que muda com a posição, e o papel de exemplo à vista
  antes de ligar.
- **Papel:** quem lê sabe quanto, para quem, como, a quem avisar e que não paga duas vezes.

## 2. Fora de escopo
- O comprovante de depois de pagar, a segunda via, a conta do delivery e a via da cozinha: sem QR Code.
- Um QR Code por parte na conta dividida (seção 3).
- Saber sozinho se o Pix entrou: exige gateway ou API de banco, com custo.
- Publicar o Kora Printer novo: pendência do dono, com o passo a passo na seção 7.
- Migration: não há. A escolha mora no JSON de `config_impressao`, que já existe.
- Notas de atualização, backlog, pendências, `memory/`, histórico do loop e manuais: integração.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-25 ("Pode começar as próximas features em paralelo"). CLAUDE.md: intuitividade, custo zero,
  white-label, sem travessão nem emoji na tela, regra pura com teste, organização por domínio.

**Decisões tomadas aqui:**

- **A chave mora junto do cadastro da chave Pix, e não no layout.** Quem procura "QR Code do Pix" vai aonde a chave está,
  e ali o cartão já explica o Pix e tem o teste. O layout do papel, desde 2026-11-30, é escolhido na janela do Kora
  Printer: a chave lá sumiria para quem imprime pelo navegador ou pelo celular, e só existiria no programa novo. Os dois
  outros lugares onde alguém procuraria apontam para ela: Configurações, Impressão, e a lista "O que aparece no papel" do
  Kora Printer.
- **Desligada por padrão, com o convite à vista.** Ligada sozinha, ela mudaria o papel de quem já usa sem ninguém pedir, e
  numa impressora que não conhece o comando sairiam letras no lugar do desenho. O convite: o texto do cartão conta que dá
  para ter na conta impressa mesmo antes de haver chave, e com a chave salva a opção aparece logo abaixo dela.
- **O gerente também liga e desliga.** A chave Pix é só do administrador porque desvia o dinheiro; esta não muda para onde
  ele vai. É a regra que o banco já tem para a `config`.
- **A chave é lida do banco a cada conta, e a cópia do aparelho não serve no papel.** É a mesma leitura da tela
  (`lerChavePix`), com uma regra a mais. Na tela, a cópia entra com aviso para quem cobra, e o QR Code some; o papel fica
  na mesa, sem ninguém para avisar. Sem internet, ou sem resposta até 2 segundos depois do toque, a conta sai sem ele. A
  leitura é a do toque em "Imprimir conta", e não a que a tela fez ao abrir: a chave trocada com o fechamento aberto já vale.
- **O valor é um só.** A venda é montada de novo depois da leitura, e o papel e o QR Code saem dela. O último portão é o
  próprio papel: se o valor do QR Code não for o do TOTAL, o bloco não sai.
- **Conta dividida sai sem QR Code, e a tela diz.** O do total cobraria a mesa inteira de quem paga uma parte. Um por parte
  poria dois ou mais códigos lado a lado no mesmo papel: a câmera lê o vizinho, ninguém sabe qual já foi pago, e a tela
  mostra um por vez justamente por isso. O de cada parte continua na tela.
- **Forma já escolhida que não é Pix também sai sem.** O papel já escreve "Pagamento: Crédito"; o convite embaixo pediria
  para pagar de novo.
- **Sem recado repetido.** Pix na maquininha, Pix fora das formas de pagamento, conta zerada e loja sem chave saem sem QR
  Code e sem aviso: é escolha da casa, e o recado viria em toda conta.
- **Garçom:** o banco não deixa o cargo ler a chave, então a conta que ele imprime sai sem o QR Code, com o motivo. No
  celular do garçom não há "Imprimir conta": ele toca em "Pedir a conta", e quem imprime é o caixa. O celular só imprime o
  comprovante da venda rápida, depois de paga.
- **O identificador do código continua `***`.** Um identificador por conta ajudaria a achar no extrato o pagamento em dobro.
  O manual permite, mas há relato público de banco que recusa o Pix com identificador que não foi gerado no aplicativo dele
  (Itaú, no README do projeto `renatomb/php_qrcode_pix`). Trocar um resíduo raro por uma cobrança recusada na mesa é pior, e
  o código da mesa passaria a ser diferente do que o dono testa no cadastro.
- **"Leia no aplicativo do seu banco", e não "pela câmera do celular".** A câmera comum de muitos celulares mostra o código
  como texto. E "quem atende você", porque nem todo estabelecimento tem garçom.
- **O QR Code vai à parte para o programa da impressora** (`qrCode`, com os textos dele), e as `linhas` são a conta inteira
  sem ele. O programa antigo ignora o campo: não sobra frase solta mandando ler um código que não está ali. Quem diz se ele
  vai sair é a resposta do programa, então não é preciso perguntar a versão antes, e a tela não afirma o que não sabe.
- **Só a primeira via leva o QR Code**, e reimprimir pela janela do Kora Printer manda só as linhas: a conta pode já ter
  sido paga.
- **Tamanho:** 5 pontos por quadrinho no papel de 58 mm (0,63 mm) e 6 no de 80 (0,75 mm). Com o maior código que o Pix
  permite, o desenho e a margem clara ainda cabem. No navegador, 44 mm de lado, ou a largura que houver.
- **O exemplo não é um Pix.** O QR Code da prévia diz, para quem o ler, que é só um exemplo.

## 4. Arquivos afetados
- **Regras do papel:** `src/features/impressao/regras/pixNaConta.js` (novo), `layoutComanda.js`, `renderizar.js`,
  `comprovante.css`, `escposFormatador.js`, `motorDocumento.js`, `mudancaNaConfig.js` (comentário), `contaDeExemplo.js`
  (novo, a venda de mentira que morava no editor) e `drivers/`
- **Dados:** `src/features/impressao/dados/impressao.js` (`pixNaConta`), `src/features/caixa/dados/chavePix.js`
  (`pedirChavePix` e `comecarPrazoDaChave`), `src/features/ponte/dados/ponte.js` (`programaImprimeQrCode`)
- **Telas:** `src/features/pdv/desktop/ImpressaoAcoes.jsx` e `.css`; em `src/features/pdv/pix/`, `usePixNaConta.js`,
  `qrCodeNaConta.js`, `QrNaConta.jsx`, `QrNaConta.css` e `PreviaDaConta.jsx` (novos) e `CadastroChavePix.jsx`; em
  `src/features/impressao/desktop/`, `ImpressaoNoKoraPrinter.jsx`, `.css` e `LayoutComanda.jsx`
- **Programas:** `ponte/lib/qrCode.js` (novo), `ponte/lib/escpos.js`, `ponte/lib/filaImpressao.js`, `ponte/servidor.js`,
  `printer/main.js` (comentário), `printer/janela/index.html` (uma frase)
- **Documentos:** `docs/03_REGRAS_DE_NEGOCIO/PDV.md` e `PONTE.md`, `ponte/README.md`, `printer/README.md`

`useCheckout.js` (PR 316) e `CheckoutView.jsx` não foram tocados: a conta vem do `montarVenda` que já existia.

## 5. Critérios de aceite
1. A conta sai com o QR Code do total da tela, com taxa e desconto, e o papel e o código dizem o mesmo valor. Prova:
   "o papel e o QR Code dizem o total que está na tela, com a taxa" e "a conta mudou enquanto a chave vinha"
   (`ImpressaoAcoes.pix.test.jsx`); "QR Code de outro valor não sai" (`regras/pixNaConta.test.js`).
2. O bloco sai logo abaixo do TOTAL, com o valor, quem recebe e o que fazer, também no layout gravado no Kora Printer e com
   o TOTAL escondido. Prova: "sai logo abaixo do total", "com o TOTAL escondido no layout" e "o QR Code vem junto do papel,
   sem depender de um bloco no layout salvo lá".
3. O comprovante, a via da cozinha e o comprovante de caixa nunca o levam. Prova: "o comprovante de depois de pagar nunca
   leva QR Code, nem se alguém mandar" e "via da cozinha e comprovante de caixa não têm QR Code".
4. Conta dividida, outra forma escolhida, garçom e sem internet: a conta sai na hora, sem ele, com o motivo. Prova: os
   quatro casos de "a conta sai na hora, sem QR Code, e a tela diz por quê" e "dividiram a conta enquanto a chave vinha".
5. Pix na maquininha e Pix fora das formas de pagamento: sem QR Code e sem recado. Prova: os dois casos de "sem recado
   repetido em toda conta".
6. A chave é a do banco agora; a trocada vale na próxima conta, com a tela aberta. Prova: "cada conta lê a chave de novo".
7. A cópia do aparelho não vai para o papel, nem a chave de outro estabelecimento. Prova: "com a leitura falha, a guardada
   no aparelho NÃO serve" e "chave de outro estabelecimento" (`chavePix.test.js`).
8. A impressão não falha por causa do Pix: com a opção ligada, o papel sai na mesma hora em que sairia com ela desligada
   ou, se isso levaria menos de 2 segundos, até 2 segundos depois do toque. Prova: os nove casos de "a conta com o QR Code
   do Pix sai sempre que sairia sem ele" (`ImpressaoAcoes.prazo.test.jsx`), "banco parado: desiste no prazo curto"
   (`chavePix.test.js`), "não deu para desenhar: a conta sai assim mesmo" e a medição no Chrome (seção 11). A primeira
   versão deste critério não valia: ver a seção 11.
9. Conta paga ou abandonada enquanto a chave vinha: o papel sai sem convite. Prova: "a conta foi paga (ou desistiram dela)".
10. A conta automática segue a mesma regra, uma vez só. Prova: "a conta que sai sozinha ao abrir o fechamento".
11. Os bytes são os do manual do comando. Prova: "são os do manual: modelo 2, tamanho do quadrinho, correção M, guardar o
    texto e imprimir" (`ponte/lib/qrCode.test.js`), que também lê o fluxo como a impressora leria.
12. O código cabe no papel de 58 e no de 80 mm, com margem, e cada quadrinho passa de 0,6 mm. Prova: "com 32 colunas, o
    maior código possível cabe na largura" e o par de 48.
13. Programa antigo: papel igual ao de hoje, e a tela diz para atualizar. Prova: "as linhas são as de sempre, e o QR Code vai
    à parte", "programa antigo: a conta sai certa e a tela diz que falta atualizar", e o programa da base rodando de verdade
    (seção 8).
14. O papel do sistema passa inteiro pelo programa novo, até os bytes. Prova: "o papel que o sistema monta em 32 colunas
    passa inteiro por aqui, até os bytes" (e o de 48).
15. QR Code torto não impede o papel de sair. Prova: os casos de `validarQrCode` e "QR Code torto não impede o papel de sair".
16. Só a primeira via o leva. Prova: "com duas vias, só a primeira leva o QR Code".
17. A chave Pix não aparece escrita, e o nome digitado não vira código na página. Prova: "a chave não aparece escrita: pode
    ser o CPF do dono" e "nome de quem recebe não vira código na página".
18. Nasce desligado, liga num toque, grava só esta parte, e não afirma o que não leu nem o que não gravou. Prova:
    `QrNaConta.test.jsx` e `dados/pixNaConta.test.js` ("ligar não mexe em mais nada da impressão, nem no que outro aparelho
    mudou no meio").
19. Gerente e administrador mudam, os outros só veem. Prova: "gerente: pode mudar? true, como o banco decide" e o par.
20. A prévia mostra o papel de verdade, com um código que não cobra nada. Prova: "mostra o papel de verdade, com um QR Code
    que não cobra nada" e, no editor de layout, "ligado: aparece abaixo do TOTAL, nas duas saídas".
21. O aviso de programa antigo só aparece para quem ligou o QR Code (e só se a conta passa pelo programa, critério 25).
    Prova: "versão antiga, mas o QR Code na conta está desligado: nada a avisar" e "desligada, ou no celular, não procura programa nenhum".

Do ajuste 1 da revisão (seção 11):

22. A chave que chegou antes da configuração é usada, mesmo passados os 2 segundos: ninguém esperou por ela. Prova: "a chave
    que chegou antes da configuração não é jogada fora" e "a que chegou depois do prazo, mas antes do papel, vale".
23. A configuração sozinha gastou o prazo: a conta sai na hora, sem o QR Code e com o recado de sempre. Prova: "a
    configuração sozinha gastou o prazo".
24. A conta automática usa a configuração que já leu, e quem não a usa não lê a chave só por abrir o fechamento. Prova: os
    dois casos de "a conta automática", em `ImpressaoAcoes.prazo.test.jsx`.
25. O aviso de programa antigo só aparece quando a conta passa mesmo por ele, nas duas telas. Prova: "versão antiga aberta, mas
    sem impressora: a conta sai pelo navegador", "a conta vai para a térmica pelo perfil gravado aqui: avisa" e os quatro
    casos de "passaPeloPrograma, a mesma escolha de imprimirDocumento".
26. A tela manda recolher o papel também quando a conta muda. Prova: "nasce desligada, com o convite à vista, e liga num toque
    só" (`QrNaConta.test.jsx`).

## 6. Edge cases
- **Chave removida com a opção ligada:** a conta sai como antes, sem recado, e a opção volta a aparecer quando houver chave.
- **Desconto que zera a conta:** sem QR Code.
- **Outra aba entrou em outro estabelecimento:** a chave que chega é de lá e não vale; a conta sai sem.
- **Duas chamadas do Kora Printer com o mesmo id:** a resposta de repetido diz se aquele papel tinha o QR Code.
- **Reenvio depois de falha:** o QR Code não entra na assinatura do trabalho; a mesma conta não sai duas vezes por isso.
- **Papel de 58 mm com margem larga do navegador:** o QR Code encolhe até a largura que houver, e ainda foi lido.
- **Nome de quem recebe com letra especial:** vai como está no cadastro, que já é sem acento.

## 7. Ordem segura de publicação
Não há migration, e nada quebra em ordem nenhuma: com a opção desligada nada muda, o programa antigo ignora o campo novo, e o
programa novo imprime como sempre o que o site antigo manda. **Para quem usa térmica, porém, a ordem importa.** Com o site no
ar e o Kora Printer 1.8.0 ainda não publicado, o dono liga a opção, e o fechamento e as duas telas de Configurações mandam
atualizar. Ele toca em "Procurar atualização" e lê "Você já está na versão mais nova.", porque
`public/kora-printer/versao.json` ainda diz 1.2.0; e "Baixar o Kora Printer" entrega a versão sem QR Code até haver Release
nova. É um pedido de atualização que ainda não existe.

**Recomendado:** o Kora Printer 1.8.0 publicado e o `versao.json` atualizado antes de anunciar a novidade, ou no mesmo dia. O
push na `main` põe o site no ar e gera o instalador, então o caminho mais curto é subir a versão junto desta rodada (passo
2.1), esperar a Release e, no mesmo dia, subir o `versao.json`. Se não der para publicar junto, a nota de atualização tem de
dizer que, na impressora térmica, o QR Code chega com a próxima versão do Kora Printer.

1. **Site:** mesclar na `main`. Nenhum estabelecimento muda de papel até alguém ligar a opção.
2. **Kora Printer (dono).** O push que mexe em `ponte/` ou `printer/` já roda o Actions, que gera e confere o instalador. Ele
   só publica quando a versão de `printer/package.json` ainda não tem Release. Para publicar:
   1. subir `version` em `printer/package.json` de 1.7.0 para 1.8.0, com o `printer/package-lock.json` junto (é o mesmo
      passo que a pendência G, das rodadas 200 e 204, já pede: uma versão só leva tudo);
   2. mesclar na `main` e esperar a Release `kora-printer-v1.8.0`;
   3. logo em seguida, pôr 1.8.0 e o link dela em `public/kora-printer/versao.json`, que hoje ainda diz 1.2.0. **Sem isto,
      "Procurar atualização", que as telas mandam tocar, não acha nada.** Não antes da Release: o link daria em página de erro;
   4. em cada computador de caixa, abrir o Kora Printer e tocar em Procurar atualização, ou baixar de novo.
3. **KoraPonte.exe avulso,** para quem ainda usa: `cd ponte`, `npm install`, `npm run build:exe`, e trocar o arquivo; ou
   passar para o Kora Printer.
4. **Antes de ligar para clientes (dono):** imprimir uma conta de verdade em cada impressora, ler com o aplicativo do banco
   e conferir o valor e o nome.

## 8. O que foi medido
- **Navegador, com o app de verdade no Chromium:** a conta foi impressa em PDF de 58 e 80 mm, com margens de 0, 5 e 10 mm, com
  uma chave aleatória e com uma de 77 letras, rasterizada a 203 pontos por polegada em preto e branco puro (como a cabeça
  térmica) e lida com `jsQR`: 12 de 12, com a chave e os R$ 35,20 certos.
- **Térmica, com os programas de verdade rodando:** `ponte/servidor.js` desta rodada e o da base, cada um com o motor
  gerado do próprio código, e uma impressora de rede de mentira que guardou os bytes. Novo, pelos dois caminhos e nas duas
  larguras: o QR Code foi lido dos bytes, nenhuma linha passou de 32 ou 48 colunas, e a segunda via saiu sem ele. Antigo: o
  papel de hoje, sem linha a mais, e a tela pedindo para atualizar.
- **Os bytes** bateram com os de um codificador independente (`@point-of-sale/receipt-printer-encoder`) para o mesmo texto.
  Os campos das funções 165, 169 e 181 foram confirmados num resumo da referência da Epson; a página das funções 167 e 180
  não abriu desta máquina (a rede da sessão bloqueia o endereço).
- **Telas:** fechamento e Configurações em 1366x657 e 960x657, e Configurações no celular em 390x844, com e sem o sino do
  Jarvas, nos temas claro e escuro, sem rolagem de lado e sem erro na página. A primeira versão do recado empurrava o botão
  de imprimir para outra linha e, em 960, cobria as formas de pagamento: virou uma linha só, embaixo do cabeçalho.
- **Suíte inteira:** 12.204 de 12.206. As duas que falharam (`CardapioPage.agendar.test.jsx` e `CardapioModulo.test.jsx`, de
  telas que esta rodada não toca) são intermitentes: a primeira falhou igual no código da base, e as duas passaram ao
  repetir. Lint e build limpos.
- **Não testado:** nenhuma impressora de verdade, nenhum aplicativo de banco, nenhum Windows. A janela do Kora Printer ganhou
  só uma frase, e não foi aberta.

## 9. Resíduos
- **A conta paga duas vezes.** O QR Code estático vale para sempre. O papel traz a comanda, o dia, a hora e "Já pagou? Não
  pague de novo.", mas nada impede quem ler de novo. O caixa vê no extrato dois Pix do mesmo valor e devolve pelo banco.
  Resolver de vez pede QR Code dinâmico, com gateway e custo.
- **Papel que sai tarde.** Com a impressora parada, o programa insiste por até 30 minutos. A conta pode sair com o QR Code
  depois de paga de outro jeito. O mesmo no instante entre tocar em Receber e a venda ser gravada.
- **A conta que muda depois de impressa.** O papel sai antes de fechar, e na conta automática antes de qualquer desconto ou
  divisão. Se a mesa pede mais um item, ganha desconto ou divide, o QR Code que ficou lá cobra o valor antigo: o cliente pode
  pagar R$ 32,00 de uma conta que já é R$ 50,00. Cada novo toque em "Imprimir conta" põe outro papel, com QR Code que também
  vale, ao lado do primeiro. O papel traz o dia e a hora, a tela de Configurações pede para recolher o antigo, e o caixa vê o
  valor que entrou no aplicativo do banco antes de confirmar. Cancelar um QR Code já impresso pede QR Code dinâmico, com
  gateway e custo.
- **Contas já nas mesas quando a chave muda** continuam na chave antiga. A tela pede para recolher.
- **Navegador que não é o Chrome.** O limite de 5 segundos para abrir a janela foi medido no Chrome 159. O do Safari costuma
  ser bem menor, e lá os 2 segundos da chave podem bastar para a janela ser bloqueada. Não foi medido (não há Safari aqui). O
  Kora Printer não abre janela, e por isso não tem esse limite.
- **Conta automática com a internet lenta.** Ela só pede a chave depois de saber que vai sair, com o que sobrou dos 2 segundos:
  com a configuração levando 1,6 s, sobram 0,4 s, e o mais provável é a conta sair sem o QR Code, com o recado. Um toque em
  "Imprimir conta" pede a chave desde o começo.
- **Kora Printer antigo e sem impressoras, com o perfil do sistema em "Janela de impressão do navegador" e impressora gravada
  nele ou nos pontos.** A tela não avisa, porque a conta sai pelo navegador. Com o perfil na térmica, ela já avisa. Na primeira comanda ele recebe a configuração sozinho, e a conta passa a ir por ele, sem o QR Code: aí o
  fechamento e as Configurações avisam.
- **Impressora que não conhece o comando** pode imprimir letras no lugar do desenho, e entre elas está a chave Pix. Não há
  como perguntar isso à impressora pelo Windows. A tela pede a conta de teste.
- **Defeito antigo, não corrigido:** com desconto de 100%, o papel escreve o subtotal no TOTAL (`Number(venda.total) ||
  subtotal`, em `montarComprovantePagamento`). O QR Code não sai nesse caso. Vale também para o comprovante e a reimpressão.
- **Telas sem caminho desde 2026-11-30:** o editor de layout do sistema (`LayoutComanda.jsx`) e a chave "Imprimir a conta do
  cliente ao fechar a comanda" não são abertos por nenhum menu. A prévia do editor mostra o QR Code, mas quem o dono vê é o
  "Ver como fica". Quem tinha a conta automática ligada continua com ela, sem onde desligar.
- **Voltar e Desconto / Acréscimo,** no cabeçalho do fechamento, aparecem com o fundo padrão do navegador nos temas escuros.
  É de antes desta rodada.

## 10. Para o manual e as notas (integração)
- Manual, configurações: onde ligar, "Ver como fica", testar antes com o próprio banco, atualizar o Kora Printer (só com a
  versão nova já publicada, seção 7).
- Manual, vendas: a conta com o QR Code, o que fazer quando o cliente avisa que pagou (conferir no banco, abrir a comanda,
  Pix, "Recebi o Pix de..."), por que a conta dividida sai sem ele, e quando recolher o papel da mesa: ao trocar a chave Pix, e
  sempre que a conta mudar (mais um item, desconto, divisão). **Recolha o papel antigo antes de levar o novo**, e confira no
  banco se o valor que entrou é o da conta.
- Notas de atualização: dizer que, na impressora térmica, o QR Code precisa do Kora Printer 1.8.0, e só anunciar com ele
  publicado ou no mesmo dia.

## 11. Ajuste 1 da revisão
**O papel que não saía por causa do Pix (importante).** O ponto procede, e foi reproduzido antes de corrigir. Os 2 segundos da
chave começavam só depois da leitura da configuração, e a pergunta ao Kora Printer vinha depois dos dois. O Chrome só deixa
abrir a janela de impressão até 5 segundos depois do toque; a soma passava disso, não saía papel nenhum, e a tela culpava o
navegador. A medição da primeira versão (2,07 s) foi com a configuração rápida. Agora:

- **A chave é pedida no toque,** junto com a configuração, e o prazo de 2 segundos conta dali.
- **A pergunta ao Kora Printer vem antes da espera da chave,** e não depois. Faltava no ponto do revisor: com o programa
  travado (3 segundos até o app desistir), a conta também não saía, mesmo com a configuração rápida.
- **A espera que sobra é a que a conta sempre teve.** Com a opção ligada, o papel sai na mesma hora que sem ela ou, no máximo,
  2 segundos depois do toque. O prazo gasto não joga fora a chave que já chegou.
- **A conta automática usa a configuração que já leu,** e o prazo dela conta da abertura do fechamento. A chave só é pedida
  se a conta vai mesmo sair: pedir antes faria todo estabelecimento ler a chave a cada fechamento aberto, por uma opção que
  nenhum menu liga mais (seção 9).
- **Com a opção desligada,** cada conta impressa lê a chave e descarta a resposta, sem esperar por ela. É uma linha,
  que o cargo já podia ler, e o preço de não esperar a configuração para pedir.

Medido no Chrome 159 com o bloqueador de pop-up ligado, o componente e o cliente do Supabase de verdade numa página
de teste, e as respostas do banco e do Kora Printer atrasadas de propósito. Tempo do toque ao papel:

| Caso | Desligada | Ligada, antes | Ligada, agora |
|---|---|---|---|
| Tudo rápido | 0,16 s | 0,30 s, com QR Code | 0,18 s, com QR Code |
| Tudo rápido, chave parada | 0,14 s | 2,17 s | 2,05 s |
| Configuração em 3,2 s, chave parada | 3,29 s | **não saiu** | 3,27 s |
| Configuração em 3,2 s, chave em 1,9 s | 3,29 s | **não saiu** | 3,33 s, com QR Code |
| Configuração em 1,2 s, porta do Kora Printer em 2 s, chave parada | 3,27 s | **não saiu** | 3,29 s |
| Kora Printer travado (3 s), chave parada | 3,14 s | **não saiu** | 3,17 s |
| Conta automática, configuração em 1,6 s, chave parada | 3,30 s antes, 1,70 s agora | **não saiu** | 2,06 s |

**O aviso que afirmava o que não acontece (menor).** Procede. Com o programa antigo aberto e sem impressoras, a conta sai pela
janela do navegador, com o QR Code, e as duas telas de Configurações diziam que saía sem ele. Agora só avisam quando a conta
passa pelo programa: Kora Printer com impressora, ou perfil do sistema que manda para a térmica (`passaPeloPrograma`, ao lado de
`imprimirDocumento`, que faz a mesma escolha).

**A ordem de publicação (menor).** Procede. A seção 7 foi reescrita, e a ordem recomendada foi para a pendência do dono e para a
seção 10.

**A conta que muda depois de impressa (menor).** Procede. Entrou nos resíduos, no que o manual precisa contar, na regra do PDV e na
dica da tela: "Se a conta mudar, ou se você trocar a chave Pix, recolha o papel que já está na mesa: o QR Code impresso
continua com o valor e a chave de antes."

**Conferido no fim:** lint e build limpos; suíte inteira com 12.231 de 12.232. A que falhou é a intermitente
`CardapioPage.agendar.test.jsx`, já citada na seção 8, de tela que esta rodada não toca: passou nas duas repetições.
Continua sem teste em impressora, em banco e em Windows de verdade.

## 12. Acertos da integração (2026-12-25)

A segunda revisão aprovou, e a de segurança não achou falha. Entraram os cinco pontos menores, com teste visto falhando antes:
- **Uma pergunta só ao Kora Printer por papel.** A resposta guardada por 10 segundos podia vencer na espera da chave, e a segunda
  pergunta passava do tempo em que o navegador deixa imprimir. A resposta agora vai junto para `imprimirDocumento`.
- **Dividida, outra forma e zerada valem na hora do papel**, e não na do toque: quem juntou a conta ou trocou para Pix no meio leva o
  QR Code. A chave é pedida mesmo assim, e quando não serve ninguém a espera.
- **O recado do programa antigo diz o que qualquer cargo faz ali** ("Abra o Kora Printer e toque em Procurar atualização."): o caixa
  não abre Configurações.
- **Com o Pix na maquininha, ou fora das formas de pagamento, a chave não promete o QR Code**, ligada ou desligada, e diz o motivo ao
  lado.
- **O resíduo do Kora Printer antigo sem impressoras** foi reescrito como o código faz.
- **Da leitura independente:** a loja que tirou a chave Pix não lê mais "O de cada parte aparece aqui na tela" na conta dividida; o garçom
  lê a frase do cargo, e não a da divisão; com o Pix na maquininha ou fora das formas de pagamento, as dicas e o aviso do programa antigo
  somem, nas duas telas; e com o programa antigo o quadro não promete o QR Code. **As telas mandam tocar em Procurar atualização: a
  versão 1.8.0 e o `versao.json` precisam sair junto com o app** (pendência G).

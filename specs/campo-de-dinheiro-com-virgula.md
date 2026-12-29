# Rodada 330: o campo de dinheiro com vírgula (TD096), o zero no preço do combo (TD089) e o botão do balcão sem o total

## 1. Escopo
Três itens, todos só de tela e de regra no navegador. Nada muda no banco.

### 1.1. TD096, o dinheiro digitado com vírgula
Os campos de dinheiro eram o campo de número do navegador (`type="number"`). Com a interface do
navegador em inglês, ele descartava a vírgula sem aviso: "8,50" virava 850, e "1.234,56" virava vazio ou
outro número. O reteste do QA achou o defeito no preço do produto, mas ele estava em todo campo de
dinheiro do sistema.

- **Um campo de dinheiro só para o sistema inteiro**, `src/components/shared/CampoDinheiro.jsx` (com
  `CampoDinheiro.css`, nas variáveis `--gm-*`). É texto com o teclado de números (`type="text"`,
  `inputMode="decimal"`), e o que a pessoa digita é lido por `lerValorDigitado`
  (`src/lib/dinheiroDigitado.js`), que faz a conta dos centavos com `centavosDoPreco`
  (`src/features/cardapio/regras/arredondarPreco.js`).
- **Aceita** "8,50", "8.50", "1.234,56", "1234,56", "R$ 8,50" (quem cola o valor) e "1,234.56". Os dois
  sinais juntos: o último é o dos centavos. Um sinal só, uma vez: é o dos centavos. O ponto mais de uma vez:
  é milhar ("1.234.567").
- **Enquanto edita, o campo mostra vírgula**: o valor guardado aparece como "8,50"; ao sair do campo, o que
  foi lido aparece como vai ser gravado ("8.5" vira "8,50"), para a pessoa ver o que o sistema entendeu.
- **O que não dá para entender não grava, e a tela diz por quê junto do campo**, sem jargão, com
  `role="alert"`, `aria-invalid` e `aria-describedby`. As frases:
  - "Digite só números, com vírgula nos centavos. Exemplo: 8,50"
  - "O valor não pode ser negativo."
  - "Use uma vírgula só, antes dos centavos. Exemplo: 1.234,56"
  - "Confira os pontos: o ponto separa o milhar, como em 1.234,56"
  - "Use no máximo dois números depois da vírgula. Exemplo: 8,50"
  - "Se for mil reais ou mais, escreva com vírgula nos centavos: 1.234,00" (para "1.234", ver decisão 3);
    nos campos com mais de duas casas, "Se for R$ 5 e pouco, escreva 5,879; se for mil reais ou mais,
    escreva 5.879,00" (para "5.879", ajuste 2, decisão 18). Desde o ajuste 3 (seção 12), esta pergunta e a
    dos pontos com o milhar pela metade ("1.234.5") só aparecem quando a pessoa sai do campo ou aperta
    Enter: quem digita "1.234,56" passa por "1.234"
  - "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."
  - No percentual: "Digite só números, com vírgula se precisar. Exemplo: 2,5", "O percentual não pode ser
    negativo." e "Percentual grande demais: confira o número digitado."
- **Cada tela troca o campo e a leitura dele.** A tela recebe o número (reais, ou % no percentual), `null`
  com o campo vazio e `NaN` quando o texto não dá para entender; a leitura que a tela fazia do texto
  (`parseFloat`, `Number`, `valorRecebido`) passou a usar esse número ou `valorGuardado`. Com `NaN` o botão
  de salvar fica desligado ou a gravação para, com uma frase que aponta para o campo ("Confira o valor
  digitado: o aviso está junto do campo.").
- **Os percentuais com casas usam a mesma leitura com vírgula** (decisão 7): a taxa de serviço das
  Configurações, o desconto ou acréscimo em % do fechamento da comanda (com quatro casas desde o ajuste 3,
  "33,333%") e as alíquotas da aba Impostos.
- **Uma guarda da suíte**, `src/lib/campoDeDinheiroGuard.test.js`: reprova qualquer `type="number"` novo
  em `src/` que não esteja na lista explícita dos campos que não são dinheiro (`NAO_DINHEIRO`, com o motivo
  de cada um), e reprova a lista que guarda campo que já não existe. Desde o ajuste 3, cada entrada vale
  por um campo: a guarda conta as repetições do arquivo e do `value`, e o campo a mais com o mesmo `value`
  de uma entrada é reprovado.

### 1.2. TD089, o zero no "preço para este combo"
No combo, o zero digitado no "preço para este combo" era gravado como "sem preço próprio" (o item voltava
ao preço de catálogo), enquanto o "Preço total calculado" contava R$ 0. Agora as duas contas usam a mesma
leitura (`precoCustomizado` e `precoDoItemNoCombo`, em `src/features/cardapio/dados/combos.js`): o zero
digitado é o item a R$ 0 neste combo (decisão 9).

### 1.3. O botão "Finalizar comanda" no modo balcão
Decisão do dono (26/12): no balcão o botão nunca mostra o total, em tela nenhuma. Ele diz só "Finalizar
comanda", com a carteira e o F9, e o total fica no "Total da comanda", logo acima. Os outros modos não
mudam. O resíduo do reteste 4 sobre o valor no balcão fica resolvido em
`specs/comandas-e-avisos-que-batem.md`.

## 2. Fora de escopo
- **Os campos que não são dinheiro** (quantidade, peso, fator de conversão, minutos, km, dias, lugares da
  mesa, tamanho da letra) continuam o campo de número do navegador. Os que aceitam casas (km da faixa,
  quantidade em kg, fatores) têm o mesmo defeito da vírgula; ficam como resíduo (seção 9), porque o pedido
  desta rodada é o dinheiro e cada um tem regra própria de unidade.
- **Os campos de dinheiro que já eram texto** e têm leitura própria: o valor do teste do QR Pix
  (`lerValor`, de `caixaMovimentos.js`), a meta do mês e o limite do CMV do painel, o novo preço pelo
  painel (`lerPrecoDigitado`), a mensalidade do Console (`valorDigitado`), o troco do cardápio público, o
  valor do entregador e do pedido no delivery e o recebido do PDV do celular. Já aceitavam vírgula; a
  unificação deles com `lerValorDigitado` fica como resíduo.
- **`CaixaProvider.jsx`** (rodada 331) também usa `lerValor`: a regra não foi mexida no caminho do texto,
  só ganhou a recusa do `NaN` que chega do campo novo.
- Banco, migration, RLS e cenário de banco: nada.

## 3. Decisões
1. **O campo trabalha com o valor, não com o texto.** A tela guarda número, `null` ou `NaN`; o campo guarda
   o texto digitado por dentro e só o troca quando a tela muda o valor por fora (limpar, preencher a
   sugestão do custo, voltar ao preço do catálogo). Assim as contas que já existiam (`parseFloat` de número,
   o `jsonb` dos grupos) continuam com o mesmo formato de dado, e nenhuma tela precisou aprender a ler texto.
2. **A terceira casa é recusada, não arredondada.** "33,333" no dinheiro diz "Use no máximo dois números
   depois da vírgula" em vez de virar 33,33 calado. O preço de três casas que as rodadas anteriores
   arredondavam ao salvar ("1,005") agora para no campo; os testes antigos foram reescritos para isso.
3. **"1.234" no dinheiro é recusado como ambíguo** (mil e duzentos ou um real e pouco?), com a frase que
   mostra o jeito certo ("1.234,00"). Vale só quando há algo diferente de zero antes do ponto, de um a três
   números antes dele e exatamente três números depois; "0.125" na ficha técnica e "8.50" passam. Nos
   campos com mais de duas casas, a frase mostra as duas escritas (ajuste 2, decisão 18). Com quatro
   números ou mais antes do ponto ("1000.500", "12345.678"), o ponto não pode ser o do milhar (que seria
   "1.000.500"), e é o dos centavos: com mais de duas casas, vale; no dinheiro, recebe a frase das casas
   (ajuste 3, decisão 24). A pergunta só aparece quando a pessoa sai do campo ou aperta Enter, e enquanto
   isso a tela recebe NaN (ajuste 3, decisão 23).
4. **Negativo é recusado no campo**, com a frase; a recusa que o banco e as regras já tinham continua.
5. **O máximo é o do `numeric(12,2)`**: R$ 9.999.999.999,99.
6. **Casas por campo.** Dinheiro com 2. O custo de 1 unidade do ingrediente na ficha técnica com 6 (o custo
   de 1 grama, como "0,0125"). As alíquotas da aba Impostos com 4 (a coluna é `numeric(7,4)`). Desde o
   ajuste 1 da revisão: o valor de 1 unidade do item da compra com 6, como a ficha (o copo descartável a
   0,087), e o preço unitário da nota manual com 10, o que a NF-e permite no valor unitário e a coluna
   `preco_unitario numeric(18,10)` guarda. Desde o ajuste 3: o desconto ou acréscimo em % do fechamento
   com 4, o que `autorizacoes_desconto.valor numeric(14,4)` guarda (decisão 25); em R$, 2.
7. **Percentual com vírgula.** `percentual` no campo muda as frases e aceita o "%" no fim. A taxa de serviço
   (Configurações, Geral), o desconto ou acréscimo em % do fechamento (o rótulo do resumo mostra "Desconto
   (2,5%)", e "Desconto (33,333%)" desde o ajuste 3) e o `FPct` da aba Impostos usam o campo. O "acima de 100%" continua com o botão desligado e a
   regra de cada tela.
8. **As listas em `jsonb` continuam no formato de sempre.** Os itens da compra e os ingredientes da ficha
   guardavam o texto com ponto que o campo do navegador entregava ("8.5"); `textoParaGuardar` devolve esse
   formato ao gravar, para relatórios, painel e o preço do ingrediente lerem como antes.
9. **TD089: o item a R$ 0 no combo é permitido.** O banco aceita (`preco_customizado IS NULL OR >= 0`) e a
   regra do combo em `docs/03_REGRAS_DE_NEGOCIO/PDV.md` dizia "pode ficar vazio ou zerado". Agora: zero
   digitado grava 0 e o total conta R$ 0 (o brinde do combo); vazio, com "preço para este combo" ligado,
   grava `null` e o total conta o preço de catálogo; o que não é valor recusa o combo com "Confira os preços
   dos itens: um deles não está escrito como valor." O trecho do PDV.md foi corrigido.
10. **O preço fixo do combo também passou ao campo.** Era texto livre lido com `parseFloat`, e "1.234,56"
    virava R$ 1,23.
11. **O botão do balcão** não põe o valor no `CartPanel.jsx` (nem para o leitor de tela): o nome do botão
    é "Finalizar comanda" com qualquer total. Fora do balcão, nada mudou.
12. **`src/features/pdv/desktop/checkout/apoio.js` saiu**: só tinha `valorRecebido`, a leitura do recebido
    que o campo substituiu.
13. **Chave estável nas listas de campos.** Nas listas com o campo (opções de escolha, produtos novos em
    lote, opções do grupo de extras, itens da compra, ingredientes), a chave do React é a do item, não o
    índice: com o índice, apagar a linha do meio passaria o texto digitado de uma linha para outra.

## 4. Arquivos
Novos:
- `src/lib/dinheiroDigitado.js` e `.test.js`: `lerValorDigitado`, `valorGuardado`, `mesmoValor`,
  `textoParaEditar`, `textoParaGuardar`.
- `src/components/shared/CampoDinheiro.jsx`, `.css` e `.test.jsx`.
- `src/lib/campoDeDinheiroGuard.test.js`.
- `src/features/admin/desktop/ComprasTab.test.jsx` e `src/features/delivery/desktop/GrupoEditor.dinheiro.test.jsx`.

Trocados (campo e leitura): ver a tabela da seção 5. Além das telas:
- `src/features/caixa/regras/caixaMovimentos.js` (`NaN` recusado em `validarMovimento`),
  `src/features/caixa/regras/conferenciaFechamento.js` (a forma com valor ilegível, `ilegiveis`).
- `src/features/pdv/hooks/useCheckout.js` (`valorIlegivel` desliga o Confirmar),
  `src/features/pdv/desktop/checkout/ResumoPedido.jsx` (o rótulo do % com vírgula).
- `src/features/cardapio/hooks/useProdutos.js` (só a leitura do preço e das opções de escolha),
  `src/features/cardapio/desktop/produtos/PrecoNoCadastro.jsx`, `src/features/cardapio/dados/combos.js`,
  `src/features/fiscal/desktop/impostos/ModalFiscal.jsx`.
- `src/features/pdv/desktop/CartPanel.jsx` e `.css` (o botão do balcão).
- `src/features/admin/desktop/FichasTecnicasTab.css` (a frase do custo na linha inteira).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (só o parágrafo do preço próprio no combo) e
  `specs/comandas-e-avisos-que-batem.md` (os resíduos do reteste 4).
- Desde o ajuste 3: `src/features/caixa/regras/vendas.js` (só a constante `CASAS_DO_PERCENTUAL`) e
  `src/pages/mobile/modulos/estoque/EstoqueModulo.jsx` (só o nome da quantidade contada, que era `valor`).

Removido: `src/features/pdv/desktop/checkout/apoio.js`.

## 5. Os 29 arquivos que tinham `type="number"`
Eram 49 campos em 29 arquivos. Os 25 de dinheiro ou percentual com casas foram trocados (19 arquivos); os
24 que não são dinheiro ficaram, e estão na lista da guarda, cada um com o motivo.

| Arquivo | Trocado (dinheiro) | Ficou (não é dinheiro) |
|---|---|---|
| `admin/desktop/ComprasTab.jsx` | valor de 1 unidade do item, 6 casas (ajuste 1) | quantidade |
| `admin/desktop/FichasTecnicasTab.jsx` | custo de 1 unidade do ingrediente (computador e tela estreita), 6 casas | rendimento, quantidade do ingrediente |
| `caixa/desktop/AberturaCaixaModal.jsx` | fundo de troco | |
| `caixa/desktop/FechamentoModal.jsx` | valor conferido de cada forma | |
| `caixa/desktop/MovimentoCaixaModal.jsx` | valor da retirada ou do reforço | |
| `cardapio/desktop/EditorGruposEscolha.jsx` | acréscimo ou preço da opção | |
| `cardapio/desktop/NovosProdutosInline.jsx` | preço de cada produto novo | |
| `cardapio/desktop/SubprodutosView.jsx` | preço unitário | quantidade, estoque mínimo |
| `cardapio/desktop/combos/ModalCombo.jsx` | preço para este combo (produto e subproduto); também o preço fixo, que era texto | |
| `cardapio/desktop/produtos/ModalCadastroProduto.jsx` | preço | fator da unidade de compra, fator de consumo |
| `configuracoes/desktop/GeralTab.jsx` | taxa de serviço (%), limite de retirada | dias do histórico |
| `delivery/desktop/AbaEntrega.jsx` | pedido mínimo, taxa da faixa | minutos de preparo, km da faixa |
| `delivery/desktop/GrupoEditor.jsx` | preço da opção no grupo | máximo de opções |
| `delivery/desktop/ModalProduto.jsx` | preço | |
| `delivery/desktop/NovoGrupoExtrasInline.jsx` | preço de cada opção | |
| `financeiro/desktop/NovoLancamentoModal.jsx` | valor do lançamento | |
| `fiscal/desktop/impostos/FPct.jsx` | alíquota (%), 4 casas | |
| `pdv/desktop/checkout/PainelPagamento.jsx` | recebido, valor de cada parte e recebido de cada parte da conta dividida | |
| `pdv/desktop/checkout/PopupAjuste.jsx` | desconto ou acréscimo, em R$ ou em % | |
| `estoque/desktop/EstoqueView.jsx` | | estoque mínimo, quantidade que entra, saldo |
| `estoque/desktop/notasFiscais/NotaManual.jsx` | preço unitário do item, 10 casas (era texto; ajuste 1) | quantidade do item da nota |
| `estoque/desktop/notasFiscais/VinculaRow.jsx` | | fator de conversão da nota |
| `impressao/desktop/BlocoComanda.jsx` | | tamanho da letra, em px |
| `mesas/desktop/ModalMesa.jsx` | | lugares da mesa |
| `pdv/desktop/CartPanel.jsx` | | quantidade a cancelar, inteira |
| `pdv/desktop/checkout/PopupRemocao.jsx` | | quantidade a remover, inteira |
| `pages/mobile/modulos/configuracoes/SecaoGeral.jsx` | | dias do histórico |
| `pages/mobile/modulos/configuracoes/SecaoMesas.jsx` | | lugares da mesa nova, lugares da mesa |
| `pages/mobile/modulos/estoque/EstoqueModulo.jsx` | | quantidade contada |

(Os caminhos são a partir de `src/features/`, menos os de `pages/`, que são a partir de `src/`.)

Na primeira entrega, o "Preço Unit. (R$)" da nota manual ficou sem troca: era texto (não `type="number"`),
lido com `parseFloat` trocando só a primeira vírgula, e a tabela o tinha classificado só pela quantidade.
O ajuste 1 da revisão o trocou pelo campo de dinheiro (seção 10). Com isso, nenhum campo de dinheiro dos 29
arquivos ficou sem troca; os campos de dinheiro de fora deles que já eram texto estão na seção 2.

## 6. Critérios de aceite
Cada critério com a prova. Todos os testes de tela foram vistos falhando antes da troca, pelo motivo certo:
o jsdom limpa o "8,50" do campo de número como o navegador em inglês, e a tela gravava 850, 2550 ou vazio.

1. O campo é texto com o teclado de números, lê "8,50", "8.50", "1.234,56" e "1234,56", e entrega `NaN`
   com a frase junto do campo para o que não é valor. Prova: `src/components/shared/CampoDinheiro.test.jsx`
   e `src/lib/dinheiroDigitado.test.js` (`lerValorDigitado`, os quatro formatos e cada recusa).
2. Ao editar, o valor aparece com vírgula; ao sair, como vai ser gravado. Prova: `CampoDinheiro.test.jsx`,
   "o valor guardado aparece com vírgula ao editar" e "ao sair do campo, o valor lido aparece do jeito que
   vai ser gravado".
3. Nenhum `type="number"` de dinheiro em `src/`, e a lista do que ficou é explícita. Prova:
   `src/lib/campoDeDinheiroGuard.test.js`.
4. Caixa: "150,50" abre o caixa com R$ 150,50; "16,10" confere R$ 16,10; "8,50" registra R$ 8,50; o que não é
   valor não grava. Prova: `AberturaCaixaModal.test.jsx`, `FechamentoModal.test.jsx`,
   `MovimentoCaixaModal.test.jsx` (blocos "com vírgula (rodada 330)") e `conferenciaFechamento.test.js`.
5. Fechamento da comanda: "70,50" recebido grava R$ 70,50 e R$ 2,20 de troco; "30,15" numa parte da conta
   dividida vale R$ 30,15; desconto de "8,50" vai ao banco como R$ 8,50; "2,5" por cento vale 2,5%; o que não
   é valor desliga o Confirmar. Prova: `src/features/pdv/desktop/PDVView.checkout.test.jsx`, "CheckoutView,
   dinheiro digitado com vírgula (rodada 330)", e `PainelPagamento.test.jsx`.
6. Cardápio: "8,50" grava o produto a R$ 8,50 (`ProdutosView.test.jsx`), "8,50" e "1.234,56" nos produtos
   novos (`NovosProdutosInline.test.jsx`), "7,50" no subproduto (`SubprodutosView.test.jsx`), "2,50" na
   opção de escolha (`EditorGruposEscolha.test.jsx`), "5,50" no preço para este combo e "1.234,56" no preço
   fixo (`CombosView.test.jsx`).
7. Delivery: "7,50" na taxa da faixa e "25,50" no pedido mínimo (`AbaEntrega.faixasEntreAparelhos.test.jsx`),
   "32,50" no produto (`ModalProduto.test.jsx`), "2,50" na opção do grupo e no grupo de extras novo
   (`GrupoEditor.dinheiro.test.jsx`).
8. Configurações, financeiro e impostos: "12,5" na taxa de serviço e "150,50" no limite
   (`GeralTab.test.jsx`), "1.234,56" no lançamento (`NovoLancamentoModal.test.jsx`), "18,5" no ICMS
   (`ModalFiscal.test.jsx`).
9. Estoque e ficha técnica: "8,50" no item da compra grava 8,50 e o total R$ 17,00 (`ComprasTab.test.jsx`);
   "0,05" e "0,0125" no custo do ingrediente (`FichasTecnicasTab.test.jsx`, "custo digitado com vírgula").
10. Em cada tela trocada, o texto que não é valor não grava e a frase aparece junto do campo. Prova: o teste
    "que não é valor" de cada bloco acima.
11. TD089: zero no preço para este combo grava 0 e o total conta R$ 0; vazio grava `null` e conta o
    catálogo; o que não é valor recusa com a frase. Prova: `src/features/cardapio/dados/combos.test.js`
    (`precoCustomizado`, `precoDoItemNoCombo`, `recusaDoCombo`) e `CombosView.test.jsx` ("zero no preço
    para este combo grava o item a R$ 0, como o total mostra", "vazio no preço para este combo conta e grava
    o preço de catálogo").
12. No balcão o botão diz só "Finalizar comanda", com a carteira e o F9, sem o total, com os sete totais do
    reteste; o total continua no "Total da comanda". Fora do balcão, o valor continua. Prova:
    `src/features/pdv/desktop/CartPanel.botaoFinalizar.test.jsx`, "no modo balcão, com %s, o botão diz só
    Finalizar comanda, com o ícone e o F9, sem o total", e os testes do salão no mesmo arquivo.

## 7. Edge cases
- **Campo apagado**: entrega `null`, sem frase. Cada tela trata como antes (o recebido vazio é o valor exato;
  o preço vazio pede "Informe o preço."; a taxa vazia é R$ 0).
- **Valor que veio do banco como texto** ("32.50"): aparece "32,50".
- **A tela preenche o campo por fora** (a sugestão do custo pela última compra, o preço do catálogo ao ligar
  o preço para este combo, o valor da parte na conta dividida): o campo mostra o novo valor, com vírgula, e
  o texto que a pessoa digitou depois não é trocado se a tela não mudou o valor.
- **"0,004" no preço**: recusado pela terceira casa no campo; o preço zero continua recusado pela regra.
- **"0" no preço para este combo**: item a R$ 0 (decisão 9). "0" no preço do produto: continua "Preço deve
  ser maior que zero."
- **"R$ 8,50" colado**: aceito. "8,50%" no percentual: aceito.
- **Linha removida do meio de uma lista**: o texto das outras linhas fica com elas (decisão 13).
- **Conta dividida com uma parte ilegível e as outras fechando o total**: o Confirmar continua desligado.
- **Recebido ilegível numa parte que passa de Dinheiro para outro método** (ajuste 1): o recebido é zerado
  junto com o campo, e não trava o Confirmar. De volta ao Dinheiro, o campo vem vazio (o valor exato).
- **Campo que sai de cena e volta com a tela guardando NaN** (troca de aba no `ModalFiscal`, "Vender também
  avulso" desligado e ligado, a conta dividida que volta a ter uma parte só em dinheiro com o recebido
  ilegível; ajuste 1, corrigido no ajuste 2): vem vazio, com "Digite de novo: o que estava escrito não é um
  valor. Exemplo: 8,50". A tela continua sem gravar até a pessoa digitar de novo (para deixar o campo
  vazio, digitar algo e apagar: apagar um campo que já está vazio não muda nada). A troca de R$ para % no
  ajuste do fechamento não passa por aqui: ela limpa o valor (`setAjusteValor("")`), e o ajuste reaberto
  relê o que foi aplicado.
- **Pedido mínimo apagado** (ajuste 1, corrigido no ajuste 2): o campo fica vazio enquanto a pessoa digita;
  ao sair, grava sem mínimo (R$ 0) e continua vazio, com "Sem mínimo" no lugar do número.
- **Loja sem pedido mínimo** (a loja nova, sem a linha da configuração, ou o mínimo R$ 0 gravado; ajuste 2):
  o campo vem vazio, com "Sem mínimo"; clicar e digitar 30 grava R$ 30. Passar pelo campo sem digitar não
  grava nada. Desde o ajuste 3, o vazio vale só para o zero que veio do banco (ao abrir, ao gravar e ao sair
  do campo sem mudar nada), e não a cada tecla: o que a pessoa digita fica no campo como ela digitou, "0"
  e "0," inclusive. Trocar R$ 25 por "0" deixa o "0" no campo; ao sair, grava sem mínimo e o campo fica
  vazio. Na loja sem mínimo, digitar "0" e sair não grava e o campo volta vazio (antes, "0,00", e o 30
  digitado depois virava "0,0030").
- **Pedido mínimo digitado passando por um zero** (ajuste 3): "0,50" sobre o R$ 25 selecionado grava
  R$ 0,50; de R$ 0,50, apagar até "0," e digitar 75 grava R$ 0,75. Antes do ajuste 3, o campo apagava o
  texto no "0" ou no "0,", e o segundo caso gravava R$ 75.
- **Conta dividida que volta a ter uma parte só** (ajuste 2): a tela volta ao pagamento único, em que vale o
  total. O valor da parte que sobrou, ilegível ou não, não conta mais; o Confirmar liga com o método que a
  parte tinha e grava o total. Se a parte era dinheiro com o recebido ilegível, o campo do recebido do
  pagamento único aparece com "Digite de novo", e o Confirmar espera o recebido. Com três partes, remover
  uma deixa a conta dividida, e o valor ilegível de uma parte continua travando, com a frase junto do campo.
- **"5.879" nos campos com mais casas** (o preço da nota manual, o valor de 1 unidade da compra, o custo do
  ingrediente; ajuste 2): recusado, com as duas escritas: "Se for R$ 5 e pouco, escreva 5,879; se for mil
  reais ou mais, escreva 5.879,00". As duas escritas sugeridas são aceitas. Desde o ajuste 3, a frase
  aparece ao sair do campo ou no Enter.
- **"1.234,56" digitado tecla a tecla** (ajuste 3): passa por "1.234" sem aviso nenhum; a tela recebe NaN
  nesse instante (nada grava) e 1234,56 no fim. "1.234" e sair do campo (ou Enter) mostra a pergunta junto
  do campo. O mesmo com "1.234.567,89", que passa por "1.234." e "1.234.5": a frase dos pontos espera a
  pessoa sair. As outras recusas ("8,5x", "1,005", "1.23,45") continuam na hora.
- **Quatro números ou mais antes do ponto** (ajuste 3): "1000.500" e "12345.678" valem 1000,5 e 12345,678
  nos campos com mais de duas casas; no dinheiro, "Use no máximo dois números depois da vírgula. Exemplo:
  8,50".
- **Parte da conta dividida com o valor ilegível e o recebido digitado** (ajuste 3): nenhum "Troco" nem
  "Falta" na parte, e nenhum "Ainda falta dividir" ou "Passou do total em" na lista; ficam a frase junto do
  campo e "Confira o valor digitado: o aviso está junto do campo." no lugar do botão. Corrigido o valor, o
  troco e a conta das partes voltam.
- **Desconto ou acréscimo em %** (ajuste 3): "33,333" vale 33,333% e vai assim à autorização; "33,33333"
  diz "Use no máximo quatro números depois da vírgula."; em R$, "8,505" continua com a frase das duas
  casas.

## 8. Ordem segura de publicação
Só front, sem migration: o deploy da Vercel publica tudo de uma vez, e o banco não muda. O dado gravado tem
o mesmo formato de antes (reais em `numeric`, as listas em `jsonb` com o texto com ponto), então o front novo
lê o que o velho gravou e vice-versa. Cenários de banco: sem migration.

## 9. Resíduos
- **Pendência do dono: os campos de quantidade com casas, que não são dinheiro, têm o mesmo defeito da
  vírgula**: o km da faixa de entrega, a quantidade e o estoque mínimo em kg (estoque, subproduto, ficha
  técnica, compra, nota manual) e os fatores de conversão. Com o navegador em inglês, "1,5" vira 15 ou
  vazio. Pedem um campo de quantidade com a mesma leitura (sem as frases de reais). O dono decide se entra
  numa próxima rodada. Continuam na lista `NAO_DINHEIRO` da guarda, cada um com o motivo.
- **Pendência do dono: as leituras de texto antigas ainda não foram unificadas** com `lerValorDigitado`.
  Cada uma continua com a sua regra: `lerValor` do caixa (`caixaMovimentos.js`, também usada pelo
  `CaixaProvider.jsx` da rodada 331 e pelo teste do QR Pix), `valorDigitado` (delivery e Console),
  `parsearPrecoBR`, `lerPrecoDigitado` (o novo preço pelo painel), a meta do mês e o limite do CMV do
  painel. Já aceitavam vírgula; unificar é outra rodada.
- **O campo não diz o mínimo e o máximo de cada tela** (o "acima de 100%" da taxa de serviço, o preço maior
  que zero): isso continua com o botão desligado e a frase de cada tela, como antes.
- **O acréscimo zerado do sabor** no editor de opções aparece "0,00" (antes, "0"): é o mesmo valor, só o
  formato com vírgula. Como no pedido mínimo antes do ajuste 2, quem clica no fim do "0,00" e digita 2 fica
  com "0,002", recusado com a frase das duas casas, e apaga antes. O jeito de resolver em todo campo de uma
  vez é o campo selecionar o texto ao ganhar o foco; ficou de fora (ajuste 2, decisão 19).
- **Quem digita "0" no pedido mínimo de uma loja já sem mínimo** via "0,00" ao sair do campo. **Resolvido no
  ajuste 3**: sair do campo sem mudar o mínimo devolve ao campo o que o banco tem, e o zero aparece vazio.
- **O aviso do botão do fechamento enquanto o ponto é dúvida** (ajuste 3): com "1.234" no recebido ou no
  valor de uma parte, antes de a pessoa sair do campo, o lugar do botão já diz "Confira o valor digitado: o
  aviso está junto do campo.", e a frase junto do campo só aparece ao sair dele ou no Enter. O botão fica
  desligado o tempo todo (nada grava); é o instante da digitação, e a próxima tecla ("," ou "00") resolve.
- **Quem digita no formato americano tecla a tecla** ("1,234.56") vê a frase das casas em "1,234" até
  digitar o ponto. O ajuste 3 só esperou a pessoa sair do campo nas recusas do jeito brasileiro ("1.234" a
  caminho de "1.234,56", "1.234.5" a caminho de "1.234.567,89"); o formato americano colado continua aceito.

## 10. Ajuste 1 da revisão
A revisão independente pediu três correções obrigatórias e três menores. Cada ponto foi conferido no código
antes de mexer, e nenhum foi contestado. Sem migration.

### O que mudou, ponto a ponto
1. **Conta dividida travava o caixa (obrigatório, corrigido).** Conferido: as três causas estavam juntas.
   `valorIlegivel` (`src/features/pdv/hooks/useCheckout.js`) olhava `Number.isNaN(p.recebido)` em toda
   parte, qualquer que fosse o método; a troca de método da parte (`PainelPagamento.jsx`, os botões de
   método da conta dividida) não zerava o recebido, como o pagamento único já zera; e o campo montado de
   novo com NaN vinha vazio, sem frase. Agora:
   - o recebido ilegível só conta na parte em dinheiro, a única que mostra o campo:
     `pagamentos.some(p => Number.isNaN(p.valor) || (p.metodo === "dinheiro" && Number.isNaN(p.recebido)))`;
   - trocar o método da parte zera o recebido; tocar de novo no método já escolhido não apaga o que foi
     digitado (decisão 14);
   - o campo que volta vazio com a tela guardando NaN mostra a frase (ponto 4).

   A mesma classe de defeito ficou aberta por outro caminho, e o ajuste 2 a fechou (seção 11, ponto 1): o
   `Number.isNaN(p.valor)` contava em qualquer modo, e a conta dividida que voltava a ter uma parte só
   (remover a outra) levava o valor ilegível para o pagamento único, que não tem campo de valor. A regra
   agora é `pagamentos.some(p => (isSplit && Number.isNaN(p.valor)) || (p.metodo === "dinheiro" &&
   Number.isNaN(p.recebido)))`.
2. **Pedido mínimo do delivery (obrigatório, corrigido).** Conferido: `valor={config.pedido_minimo ?? 0}`
   devolvia 0 quando o campo era apagado, e o campo se reescrevia como "0,00" com o cursor no fim; "30"
   digitado depois virava "0,0030", recusado. Agora o campo recebe `config.pedido_minimo` como está, e o
   vazio continua sendo gravado como sem mínimo (R$ 0) por `salvarPedidoMinimo`, ao sair do campo. O
   caminho mais comum, a loja que nunca pôs mínimo (o zero aparecia "0,00"), ficou para o ajuste 2 (seção
   11, ponto 2).
3. **Preço unitário da nota manual (obrigatório, corrigido).** Conferido: o campo era texto, e
   `useNotasFiscais.confirmarManual` lia com `parseFloat(String(x).replace(",", "."))`: "1.234,56" virava
   R$ 1,23, "1.000,00" virava R$ 1,00, "12,5o" virava R$ 12,50 e "abc" virava R$ 0, sem frase. Agora o
   campo é o `CampoDinheiro` com 10 casas (decisão 6), com `aria-label` "Preço unitário do item N", e o
   `confirmarManual` usa o número (`valorGuardado`, vazio continua R$ 0, como antes) e recusa o NaN com
   "Confira o preço de um dos itens: o aviso está junto do campo." (a frase do porquê fica junto do campo).
   A tabela da seção 5 e a frase "Nenhum campo de dinheiro ficou sem troca" foram corrigidas.
4. **O texto inválido sumia quando o campo era montado de novo (menor, corrigido).** Conferido no
   `ModalFiscal` (trocar de aba) e nos produtos novos ("Vender também avulso" desligado e ligado). Correção
   do ajuste 2: o ajuste do fechamento não tinha o defeito, porque a troca de R$ para % limpa o valor
   (`setAjusteValor("")` no `PopupAjuste.jsx`) e o ajuste reaberto relê o que foi aplicado; e, na conta
   dividida, a frase aparece quando a parte que sobra é dinheiro com o recebido ilegível (seção 11). O `CampoDinheiro` agora mostra, quando o texto está vazio
   e a tela guarda NaN, "Digite de novo: o que estava escrito não é um valor. Exemplo: 8,50" (no
   percentual, "Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5"), com `role="alert"`,
   `aria-invalid` e `aria-describedby`, como as outras frases. A frase sai em `fraseDoValorPerdido`
   (`src/lib/dinheiroDigitado.js`). No `ModalFiscal`, o Salvar que leva de volta à aba do ICMS agora
   encontra a frase junto do campo.
5. **Valor de 1 unidade da compra com só duas casas (menor, corrigido).** Conferido: o campo antigo
   aceitava qualquer casa, e "0,087" era recusado e travava a compra; a compra antiga com "0.087" abria
   "0,09". Agora são 6 casas, como o custo de 1 unidade da ficha técnica: "0,087" grava "0.087" (o formato
   de sempre do `jsonb`) e a compra antiga abre "0,087".
6. **Documentos (menor, corrigido).** `docs/03_REGRAS_DE_NEGOCIO/PDV.md`: a frase do preço do produto novo
   no grupo ("1,005 vira 1,01") passou a dizer que o campo recusa a terceira casa; a do combo passou a dizer
   que o negativo é recusado no próprio campo ("O valor não pode ser negativo."), que o salvar diz "Confira
   os preços dos itens: um deles não está escrito como valor." e que o banco, chamado sem a tela, recusa com
   "Confira os preços dos itens: nenhum pode ser negativo.". `specs/combo-so-de-escolhas.md`: o edge case
   do zero, o critério 26 e o resíduo "Item a R$ 0 pela tela" foram marcados como resolvidos na rodada 330.

### Decisões do ajuste
14. **Trocar o método da parte zera o recebido; tocar no mesmo método não.** O pagamento único zera a cada
    toque, mas lá a grade recolhe depois da escolha; na conta dividida os botões de método ficam sempre à
    vista, e um toque de novo no Dinheiro apagaria o recebido digitado.
15. **A frase do valor perdido fica no campo, não em cada tela.** A outra saída (a tela troca NaN por
    `null` quando o campo sai de cena) precisaria de código em cada tela que esconde o campo, e transformaria
    o ilegível em vazio, que grava. Com a frase no campo, toda tela que já guarda NaN passa a dizer o que
    corrigir, sem mudar o que grava.
16. **10 casas no preço da nota manual.** A nota é transcrita do papel, e a NF-e permite até dez casas no
    valor unitário: recusar "0,0870000000" mandaria a pessoa reescrever o número da nota. A coluna guarda
    dez (`numeric(18,10)`), e o preço vai como foi digitado para o custo pela última compra.

### Critérios de aceite novos
13. Conta dividida: a parte em dinheiro com o recebido "5o" desliga o Confirmar e mostra a frase; ao passar a
    parte para cartão, o campo sai, a frase sai e o Confirmar liga; de volta ao Dinheiro, o campo vem vazio,
    sem frase, e a venda confirma. Tocar de novo no Dinheiro já escolhido não apaga o recebido. Prova:
    `PDVView.checkout.test.jsx`, "CheckoutView, recebido ilegível numa parte que deixa de ser dinheiro
    (ajuste 1 da rodada 330)".
14. Pedido mínimo: de R$ 25, apagar com o backspace e digitar 30 grava R$ 30, com o campo vazio entre um e
    outro; apagar e sair grava R$ 0 (desde o ajuste 2, o campo continua vazio, com "Sem mínimo"). Prova: `AbaEntrega.faixasEntreAparelhos.test.jsx`, "aba Entrega, trocar
    o pedido mínimo apagando e digitando (ajuste 1 da rodada 330)".
15. Nota manual: "1.234,56" grava 1234.56 (e o total do item e da nota com ele), "8,50" grava 8,5 e
    "0,0870" grava 0,087; "12,5o", "abc" e "1.234" não continuam, com a frase junto do campo e "Confira o
    preço de um dos itens: o aviso está junto do campo."; vazio continua R$ 0. Prova:
    `NotasFiscaisTab.test.jsx`, "NotasFiscaisTab, preço unitário da nota manual com vírgula (ajuste 1 da
    rodada 330)".
16. Campo montado de novo com NaN: vem vazio com a frase de digitar de novo (no dinheiro e no percentual), e
    digitar de novo tira a frase. Prova: `CampoDinheiro.test.jsx`, "CampoDinheiro montado de novo com um
    valor que não foi entendido", e `ModalFiscal.test.jsx`, "o Salvar leva de volta ao ICMS com a frase
    junto do campo".
17. Compra: "0,087" por unidade grava "0.087" e o total de 1000 unidades dá R$ 87,00; a compra antiga com
    "0.087" abre "0,087". Prova: `ComprasTab.test.jsx`, "ComprasTab, valor de 1 unidade abaixo do centavo
    (ajuste 1 da rodada 330)".

### Vistos falhando antes, pelo motivo certo
- Conta dividida: o Confirmar continuava desligado depois de a parte passar para Crédito (o recebido NaN
  contava). O teste do toque repetido no Dinheiro já passava antes e ficou como guarda da decisão 14.
- Pedido mínimo: o campo mostrava "0,00" depois do backspace (os dois testes).
- Nota manual: "1.234,56" gravava 1.234; "12,5o", "abc" e "1.234" não tinham frase junto do campo
  (`aria-describedby` vazio). "8,50", "0,0870" e o vazio já passavam e ficaram como guarda.
- CampoDinheiro: nenhum `role="alert"` depois de o campo voltar (dinheiro e percentual); o "digitar de novo"
  já passava. ModalFiscal: o campo do ICMS voltava sem `aria-invalid`.
- Compra: "0,087" mostrava a frase das duas casas, e a compra antiga abria "0,09".
- Os dois testes puros novos de `dinheiroDigitado.test.js` (as dez casas, com "dez" por extenso, e
  `fraseDoValorPerdido`) foram escritos depois da função; a frase já tinha sido vista faltando pelo teste do
  `CampoDinheiro`. As dez casas não tiveram teste vermelho próprio: "0,0870" já passava com a leitura antiga
  da nota, e o teste fica como guarda da decisão 16.

### Arquivos do ajuste
- `src/features/pdv/hooks/useCheckout.js`, `src/features/pdv/desktop/checkout/PainelPagamento.jsx`.
- `src/features/delivery/desktop/AbaEntrega.jsx`.
- `src/features/estoque/desktop/notasFiscais/NotaManual.jsx`, `src/features/estoque/hooks/useNotasFiscais.js`.
- `src/components/shared/CampoDinheiro.jsx`, `src/lib/dinheiroDigitado.js` (`fraseDoValorPerdido` e as
  casas por extenso até dez).
- `src/features/admin/desktop/ComprasTab.jsx`.
- Testes: `PDVView.checkout.test.jsx`, `AbaEntrega.faixasEntreAparelhos.test.jsx`, `NotasFiscaisTab.test.jsx`,
  `CampoDinheiro.test.jsx`, `ModalFiscal.test.jsx`, `ComprasTab.test.jsx`, `dinheiroDigitado.test.js`.
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (só os dois trechos desta rodada), `specs/combo-so-de-escolhas.md` (só o
  edge case do zero, o critério 26 e o resíduo do item a R$ 0).

## 11. Ajuste 2 da revisão
A revisão independente do ajuste 1 pediu uma correção obrigatória e três menores. Cada ponto foi conferido
no código antes de mexer, e nenhum foi contestado. Sem migration.

### O que mudou, ponto a ponto
1. **A conta dividida que volta a ter uma parte só travava o caixa (obrigatório, corrigido).** Conferido:
   `valorIlegivel` (`src/features/pdv/hooks/useCheckout.js`) contava `Number.isNaN(p.valor)` em qualquer
   modo, e `removePagamento` só tira a parte da lista. Dividir em 2, Crédito e Pix, "34,1o" no valor da
   parte 2 e remover a parte 1: a tela voltava ao pagamento único (que não tem campo de valor, lá vale o
   total), sem campo nenhum e sem `role="alert"`, com o Confirmar desligado e "Confira o valor digitado: o
   aviso está junto do campo." no lugar do botão. "Trocar" o método não resolvia (só zera o recebido).
   Agora o valor da parte só conta na conta dividida:
   `pagamentos.some(p => (isSplit && Number.isNaN(p.valor)) || (p.metodo === "dinheiro" && Number.isNaN(p.recebido)))`
   (decisão 17). A parte que sobra vale o total, com o método que tinha. Se ela era dinheiro com o recebido
   ilegível, o recebido continua contando, e agora com o campo à vista: o pagamento único mostra o campo
   do recebido com "Digite de novo".
2. **Loja sem pedido mínimo mostrava "0,00" (menor, corrigido).** Conferido: com `pedido_minimo: 0` (o
   padrão da loja nova, sem a linha da configuração, e o mínimo apagado e gravado), o campo mostrava
   "0,00"; clicar e digitar 30 dava "0,0030", recusado com a frase das duas casas, e nada gravava. Agora o
   zero aparece vazio, com "Sem mínimo" no lugar do número (`src/features/delivery/desktop/AbaEntrega.jsx`,
   `valor={mesmoValor(config.pedido_minimo, 0) ? "" : config.pedido_minimo}` e
   `placeholder="Sem mínimo"`), como o `PainelPagamento` já faz com o recebido (decisão 20). O vazio
   continua gravando sem mínimo ao sair do campo, e passar pelo campo sem digitar não grava. **Trocado no
   ajuste 3** (seção 12, ponto 1): a troca olhava cada tecla e apagava o texto que passava por um zero; agora
   vale só para o zero que veio do banco (`minimoNaTela`, ao abrir, ao gravar e ao sair sem mudar).
3. **O spec descrevia situações que o código não produz (menor, corrigido).** (a) Conferido: o
   `PopupAjuste.jsx` limpa o valor na troca de modo (`setAjusteMode(m.id); setAjusteValor("")`) e o
   `abrirAjuste` relê `ajusteAplicado`, então o NaN nunca sobrevive à troca de R$ para %. O edge case da
   seção 7 e o ponto 4 da seção 10 foram corrigidos, e também os comentários de `fraseDoValorPerdido`
   (`src/lib/dinheiroDigitado.js`) e do `CampoDinheiro.jsx`, que diziam o mesmo. (b) Conferido: apagar um
   campo que já está vazio não dispara mudança. O texto passou a dizer "digitar de novo (para deixar o campo
   vazio, digitar algo e apagar)". O comportamento ficou como está (decisão 21).
4. **"5.879" nos campos com mais casas só oferecia a leitura de milhar (menor, corrigido).** Conferido: no
   preço unitário da nota manual (10 casas), no valor de 1 unidade da compra (6) e no custo do ingrediente
   da ficha técnica (6), "5.879" (o litro de combustível a R$ 5,879, comum na NF-e) era recusado com "Se
   for mil reais ou mais, escreva com vírgula nos centavos: 5.879,00", e quem quis dizer R$ 5,879 não ficava
   sabendo que devia escrever "5,879". Agora, com mais de duas casas, a frase mostra as duas escritas: "Se
   for R$ 5 e pouco, escreva 5,879; se for mil reais ou mais, escreva 5.879,00" (`fraseDoPontoAmbiguo`, em
   `src/lib/dinheiroDigitado.js`; decisão 18). Com duas casas, a frase continua a de antes, porque "5,879"
   não cabe no campo.

### Decisões do ajuste
17. **O valor da parte conta só na conta dividida, e o `removePagamento` continua só tirando a parte.** A
    outra saída da revisão (remover até sobrar uma e voltar ao pagamento único como o `voltarParaUnico`,
    com o recebido zerado) apagaria o recebido que a pessoa digitou na parte em dinheiro que sobrou, e uma
    conta que antes mostrava "Falta R$ 18,30" passaria a confirmar como valor exato. Com a regra no
    `valorIlegivel`, o que conta é o que tem campo à vista, a mesma regra do ajuste 1 para o recebido.
18. **A frase das duas leituras diz o número em algarismos** ("R$ 5 e pouco"), não por extenso: o número
    antes do ponto pode ter qualquer tamanho ("12.500" diz "R$ 12 e pouco"), e os zeros à esquerda saem
    ("05.879" diz "R$ 5"). As duas escritas que a frase sugere são aceitas pelo próprio campo.
19. **O campo não seleciona o texto ao ganhar o foco.** Resolveria todo "0,00" de uma vez, mas muda o
    comportamento dos campos de dinheiro do sistema inteiro, e o clique do mouse depois do foco desfaz a
    seleção em parte dos navegadores. Ficou como resíduo (seção 9); o pedido mínimo foi resolvido na tela.
20. **O zero do pedido mínimo é "sem mínimo" e aparece vazio**, com "Sem mínimo" no lugar do número, para o
    vazio não parecer campo que não carregou. A comparação usa `mesmoValor`, que também entende o zero que
    o banco devolve como texto ("0.00"). Trocar R$ 25 por "0" esvaziava o campo na hora; desde o ajuste 3
    (decisão 22), o "0" fica enquanto a pessoa digita, e o campo fica vazio depois de gravar.
21. **Deixar vazio um campo que voltou com "Digite de novo" pede digitar e apagar.** A outra saída (o campo
    entregar vazio ao sair, sem a pessoa digitar) transformaria o ilegível em vazio, que grava, sem a
    pessoa ter escolhido isso (a decisão 15 já recusou essa troca).

### Critérios de aceite novos
18. Conta dividida em 2, Crédito e Pix, "34,1o" no valor da parte 2, remover a parte 1: nenhuma frase, o
    Confirmar liga com "R$ 68,30" e a venda grava o Pix de R$ 68,30. A parte que sobra em dinheiro com o
    recebido "5o": o campo do recebido do pagamento único aparece vazio com "Digite de novo", o Confirmar
    fica desligado, e "70" libera a venda com R$ 70 recebidos. Com três partes, remover uma deixa a conta
    dividida, e o valor "x" de uma parte continua travando, com a frase. Prova: `PDVView.checkout.test.jsx`,
    "CheckoutView, conta dividida que volta a ter uma parte só (ajuste 2 da rodada 330)".
19. Pedido mínimo: a loja nova (sem a linha) e a loja com R$ 0 gravado mostram o campo vazio, com "Sem
    mínimo"; clicar e digitar 30 grava R$ 30 e o campo mostra "30,00"; passar pelo campo sem digitar não
    grava; apagar R$ 25 e sair grava R$ 0 e deixa o campo vazio. Prova:
    `AbaEntrega.faixasEntreAparelhos.test.jsx`, "aba Entrega, loja sem pedido mínimo (ajuste 2 da rodada
    330)" e "apagar o mínimo e sair do campo grava sem mínimo (R$ 0)".
20. Com mais de duas casas, "1.234", "5.879", "12.500" e "05.879" dizem as duas escritas; "5,879" e
    "5.879,00" são aceitos; com duas casas, "5.879" continua com a frase do milhar. Na nota manual, "1.234"
    e "5.879" mostram a frase nova junto do campo (desde o ajuste 3, depois de a pessoa sair do campo) e
    não continuam. Prova: `src/lib/dinheiroDigitado.test.js`,
    "com mais casas, \"5.879\" mostra as duas leituras, sem jargão (ajuste 2 da rodada 330)" e "com mais
    casas (o custo de 1 grama), aceita até as casas pedidas"; `NotasFiscaisTab.test.jsx`, "NotasFiscaisTab,
    preço unitário da nota manual com vírgula (ajuste 1 da rodada 330)".

### Vistos falhando antes, pelo motivo certo
- Conta dividida: depois de remover a parte 1, a frase "Confira o valor digitado: o aviso está junto do
  campo." continuava no lugar do botão, sem campo nenhum, e o Confirmar desligado. Os outros dois testes do
  bloco (a parte em dinheiro com o recebido ilegível e as três partes) já passavam antes e ficaram como
  guarda: o primeiro prova que o recebido ilegível continua travando com o campo à vista, o segundo que a
  conta dividida continua travando com o valor ilegível.
- Pedido mínimo: o campo vinha "0,00" na loja nova e na loja com R$ 0 gravado, e voltava "0,00" depois de
  apagar R$ 25 e sair. O "passar pelo campo sem digitar" já passava e ficou como guarda.
- Frase das duas leituras: as quatro afirmações novas de `dinheiroDigitado.test.js` e os dois casos da nota
  manual recebiam "Se for mil reais ou mais, escreva com vírgula nos centavos: ...". "5,879", "5.879,00" e a
  frase com duas casas já passavam e ficaram como guarda.
- O ponto 3 é só de texto (spec e comentários), sem teste.

### Arquivos do ajuste
- `src/features/pdv/hooks/useCheckout.js` (`valorIlegivel`).
- `src/features/delivery/desktop/AbaEntrega.jsx` (o zero do pedido mínimo e o "Sem mínimo").
- `src/lib/dinheiroDigitado.js` (`fraseDoPontoAmbiguo` e o comentário de `fraseDoValorPerdido`),
  `src/components/shared/CampoDinheiro.jsx` (só o comentário).
- Testes: `PDVView.checkout.test.jsx`, `AbaEntrega.faixasEntreAparelhos.test.jsx`,
  `dinheiroDigitado.test.js`, `NotasFiscaisTab.test.jsx`.
- Este spec: as seções 1.1, 3 (decisão 3), 7, 9 e 10 (pontos 1, 2 e 4 e o critério 14) e esta seção.

## 12. Ajuste da revisão (ajuste 3, sobre o 2116fcf2)
A última revisão da rodada pediu uma correção importante (uma regressão do ajuste 2) e uma menor, e a
revisão de segurança trouxe quatro achados baixos, cada um reproduzido por um verificador adversarial.
Cada ponto foi conferido no código antes de mexer, e nenhum foi contestado. Sem migration, sem banco.

### O que mudou, ponto a ponto
1. **O pedido mínimo apagava o texto que passava por um zero (importante, corrigido).** Conferido: o
   ajuste 2 pôs `valor={mesmoValor(config.pedido_minimo, 0) ? "" : config.pedido_minimo}` no campo, e
   `config.pedido_minimo` muda a cada tecla. Com R$ 25 selecionado, o "0" de "0,50" levava a tela a 0, o
   campo recebia vazio, diferente do 25 de antes, e se reescrevia vazio no meio da digitação. De R$ 0,50,
   apagar até "0," dava o mesmo, e o "75" digitado depois gravava R$ 75 no lugar de R$ 0,75. Agora o zero
   vira vazio só no que veio do banco: `minimoNaTela` e `linhaNaTela` (`AbaEntrega.jsx`) valem ao abrir a
   aba, ao gravar (`mostrarSalvo`) e ao sair do campo sem mudar o mínimo (`salvarPedidoMinimo` devolve ao
   campo o que o banco tem). O campo recebe `config.pedido_minimo` como está (decisão 22). O defeito
   anterior não volta: na loja sem mínimo o campo continua vazio, e o 30 digitado grava R$ 30.
2. **B-1, a guarda não contava as repetições (baixa, corrigido).** Conferido: a chave era
   `${arquivo} value={${valor}}` num `Set`, e um `type="number"` novo com o mesmo `value` de uma entrada
   no mesmo arquivo passava calado. Agora cada entrada vale por um campo: `camposSemNome` e
   `camposQueSumiram` (`src/lib/campoDeDinheiroGuard.test.js`) contam as repetições, e o campo a mais é
   reprovado, como a entrada a mais sem campo. O `value` genérico era o do `EstoqueModulo` do celular
   (`value={valor}`, a quantidade contada): a prop passou a se chamar `quantidadeContada`, e a entrada da
   lista também (decisão 26). Duas sondas provam a guarda: uma tela de mentira com dois campos e o mesmo
   `value` para uma entrada só, e a lista de verdade com um campo a mais copiado da primeira entrada.
3. **A-1, "Falta: R$ 0,00" na parte com o valor ilegível (baixa, corrigido).** Conferido: na conta dividida,
   a parte em dinheiro com o valor "34,1o" e o recebido 50 calculava `50 - NaN`, e a tela mostrava "Falta:
   R$ 0,00" (`checkout-view__split-troco--falta`); o "Ainda falta dividir" somava a parte ilegível como R$ 0.
   O Confirmar já estava travado pelo valor ilegível. Agora o troco e a falta da parte só aparecem com
   `Number.isFinite(p.valor)`, e o quanto falta dividir (ou passou do total) só com todas as partes
   legíveis (`partesLegiveis`, `PainelPagamento.jsx`). Ficam a frase junto do campo e o aviso do botão
   (decisão 27).
4. **A-2, a pergunta do milhar no meio da digitação (baixa, corrigido).** Conferido: digitar "1.234,56"
   tecla a tecla mostrava e anunciava (`role="alert"`) "Se for mil reais ou mais..." em "1.234". Agora
   `lerValorDigitado` marca essa recusa como dúvida (`duvida: true`), e o `CampoDinheiro` só a mostra quando
   a pessoa sai do campo ou aperta Enter (o estado `saiu`, que a próxima tecla desfaz). Enquanto o texto é
   dúvida, a tela recebe NaN, e nada grava (decisão 23). O mesmo valeu para o milhar com ponto ainda pela
   metade ("1.234." e "1.234.5", a caminho de "1.234.567,89"), que mostrava "Confira os pontos" no meio da
   digitação pelo mesmo motivo. As outras recusas continuam na hora.
5. **A-3, o percentual do desconto recusava a terceira casa (baixa, corrigido).** Conferido: o
   `PopupAjuste.jsx` passava o percentual sem `casas`, e o padrão é 2: "33,333" era recusado, e o campo de
   número de antes aceitava. A coluna que guarda o percentual autorizado é `autorizacoes_desconto.valor
   numeric(14,4)` (migration 20270213), e o comentário dela diz que as quatro casas guardam "o percentual
   quebrado que a janela aceita (33,333%)"; quem grava é `autorizar_desconto`, com o número do campo.
   Decidido pelo banco: o percentual aceita quatro casas (`CASAS_DO_PERCENTUAL`, em
   `src/features/caixa/regras/vendas.js`), e o rótulo do resumo mostra as mesmas ("Desconto (33,333%)"); em
   reais, duas (decisão 25).
6. **O ponto com quatro números ou mais antes dele (menor, corrigido).** Conferido: "1000.500" e
   "12345.678" recebiam a pergunta do milhar, mas o milhar seria "1.000.500", que o próprio campo exige, e a
   frase sugeria uma escrita que ele recusa. Agora a dúvida só vale com um a três números antes do ponto,
   como `milharCerto` já exige; com quatro ou mais, o ponto é o dos centavos: nos campos com mais de duas
   casas, vale ("1000.500" é 1000,5 na nota manual); no dinheiro, recebe "Use no máximo dois números depois
   da vírgula. Exemplo: 8,50", a frase de "0.045" (decisão 24).
7. **Os pontos das revisões anteriores continuam fechados (conferido).**
   - A trava da conta dividida que volta a ter uma parte só: `valorIlegivel` continua
     `(isSplit && Number.isNaN(p.valor)) || (p.metodo === "dinheiro" && Number.isNaN(p.recebido))`, e os três
     testes da seção 11 (critério 18) passam.
   - As casas da compra (6), da ficha técnica (6) e da nota manual (10) continuam (`casas={6}` em
     `ComprasTab.jsx` e `FichasTecnicasTab.jsx`, `CASAS_DO_PRECO_DA_NOTA = 10` em `NotaManual.jsx`), com os
     critérios 9, 15, 17 e 20; a nota manual ganhou o "1000.500".
   - "Digite de novo" depois de o campo ser montado de novo: a frase não depende do estado novo `saiu`, e
     os testes do critério 16 passam.
   - `PDV.md`: conferido contra o código. A terceira casa do preço do produto novo no grupo é recusada no
     campo de duas casas (`NovosProdutosInline.jsx`), e o negativo do preço próprio no combo é recusado no
     campo ("O valor não pode ser negativo."), chega como NaN e o salvar diz a frase do que não está escrito
     como valor (`recusaDoCombo`, em `combos.js`). Nada a corrigir; o PDV.md não fala das casas do desconto
     em %, e a regra ficou neste spec (decisão 25).
   - O spec foi corrigido onde o ajuste tornou o texto falso: as seções 1.1, 3 (decisões 3, 6 e 7), 4, 7 e
     9, o ponto 2 e a decisão 20 da seção 11 e o critério 20. Os resíduos do dono (os campos de quantidade
     com casas e as leituras de texto antigas) estão na seção 9.

### Decisões do ajuste
22. **O zero vira vazio na tela só no que veio do banco, e não no campo.** A outra saída da revisão (o
    `CampoDinheiro` deixar de reescrever o texto quando o valor de fora é o eco do que ele entregou) não
    servia: a tela entregava 0 e devolvia vazio, que não é eco, e o campo teria de conhecer a troca que só
    esta tela faz; e mexeria no campo de todas as telas. Com a troca no que vem do banco, o campo segue a
    regra de sempre (texto da pessoa enquanto a tela guarda o mesmo valor). Sair do campo sem mudar nada
    também devolve o que o banco tem: é o que fecha o "0" digitado na loja sem mínimo, que ficava "0,00".
23. **A pergunta do ponto espera a pessoa sair do campo ou apertar Enter.** O Enter conta porque é o gravar
    de várias telas (o Aplicar do desconto, os formulários do caixa): sem ele, quem digitasse "1.234" e
    apertasse Enter ficaria sem gravar e sem a frase. A tela recebe NaN durante a dúvida, como a revisão
    pediu, para nada gravar com o texto pela metade. Só as recusas que a próxima tecla do jeito brasileiro
    desfaz esperam ("1.234" antes da vírgula, "1.234.5" antes do terceiro número); as outras continuam na
    hora, porque nenhuma tecla a mais as conserta.
24. **Com quatro números ou mais antes do ponto, o ponto é o dos centavos.** É a mesma regra de
    `milharCerto` (de um a três números antes do primeiro ponto do milhar). No dinheiro, a frase das casas é
    a mesma de "0.045".
25. **Quatro casas no percentual do desconto e do acréscimo.** A coluna foi desenhada para elas, e o campo
    antigo aceitava. O total continua em centavos (`calcAjuste` arredonda com `round2`), então o percentual
    com mais casas não cria centavo fantasma. A taxa de serviço das Configurações ficou com as duas casas
    da rodada: a revisão não a apontou, e ela não foi revista nesta volta.
26. **Uma entrada da guarda por campo, contando as repetições,** em vez de um identificador mais longo
    (`aria-label` ou `onChange`): a contagem pega o campo a mais em qualquer arquivo, e a lista continua
    legível. O nome genérico do `EstoqueModulo` saiu porque "valor" é o nome que um campo de dinheiro
    teria.
27. **Na conta dividida, a conta das partes some enquanto uma delas é ilegível**, em vez de contar a parte
    como R$ 0: um número calculado com um valor que a tela não entendeu seria uma informação falsa ao lado
    do aviso verdadeiro.

### Critérios de aceite novos
21. Pedido mínimo, tecla a tecla, sem o campo apagar o texto nem aviso: a partir do mínimo R$ 0 gravado,
    "0,50", "30" e "10,05" gravam R$ 0,50, R$ 30 e R$ 10,05; a partir de R$ 25 selecionado, os mesmos três
    gravam os mesmos valores; de R$ 0,50, apagar até "0," e digitar 75 grava R$ 0,75; de R$ 25, "0" fica no
    campo e, ao sair, grava R$ 0 e o campo fica vazio, com "Sem mínimo"; na loja sem mínimo, "0" e sair não
    grava, o campo volta vazio, e o 30 digitado depois grava R$ 30. Prova:
    `AbaEntrega.faixasEntreAparelhos.test.jsx`, "aba Entrega, o pedido mínimo digitado tecla a tecla
    (ajuste 3 da rodada 330)".
22. A guarda reprova o `type="number"` a mais com o mesmo `value` de uma entrada, e a entrada repetida sem o
    segundo campo. Prova: `src/lib/campoDeDinheiroGuard.test.js`, "cada entrada da lista vale por um campo"
    e "duas entradas com o mesmo value pedem dois campos".
23. Conta dividida, parte em dinheiro com o valor "34,1o" e o recebido 50: sem "Troco" nem "Falta" na
    parte, sem "Ainda falta dividir", com a frase junto do campo, o aviso do botão e o Confirmar desligado;
    "34,15" traz "Troco: R$ 15,85" e liga o Confirmar. Com uma parte em R$ 100 e a outra "x", o "Passou do
    total em" sai. Prova: `PDVView.checkout.test.jsx`, "CheckoutView, parte da conta dividida com o valor
    ilegível (ajuste 3 da rodada 330)".
24. "1.234,56" e "1.234.567,89" digitados tecla a tecla não mostram aviso em nenhuma tecla e valem 1234,56 e
    1234567,89; "1.234" entrega NaN sem aviso; "1.234" e sair do campo, ou Enter, mostra a pergunta com
    `aria-invalid` e `aria-describedby`; "1.234.5" e sair mostra a frase dos pontos; "1,005" continua
    recusado na hora. Prova: `CampoDinheiro.test.jsx`, "CampoDinheiro, o ponto que pode ser milhar enquanto
    a pessoa digita"; `dinheiroDigitado.test.js`, "a pergunta do ponto vem marcada como dúvida, e as outras
    recusas não" e "o milhar ainda pela metade ... também é dúvida"; `NotasFiscaisTab.test.jsx` (a frase da
    nota manual ao sair do campo).
25. Desconto de "33,333" por cento vai à autorização como 33,333 e o resumo mostra "Desconto (33,333%)";
    "33,33333" diz "Use no máximo quatro números depois da vírgula." e desliga o Aplicar; em R$, "8,505"
    continua com a frase das duas casas. Prova: `PDVView.checkout.test.jsx`, "CheckoutView, desconto em
    percentual com casas (ajuste 3 da rodada 330)".
26. "1000.500" e "12345.678" valem 1000,5 e 12345,678 com seis casas, e "1000.500" com dez; no dinheiro,
    recebem a frase das duas casas; "123.456" continua com a pergunta. Na nota manual, "1000.500" grava o
    item a R$ 1000,5. Prova: `dinheiroDigitado.test.js`, "com quatro números ou mais antes do ponto, o
    ponto é o dos centavos (ajuste 3 da rodada 330)"; `NotasFiscaisTab.test.jsx`, "\"1000.500\" grava o
    item a 1000.5".

### Vistos falhando antes, pelo motivo certo
- Pedido mínimo: o campo ficava vazio no "0" de "0,50" sobre o R$ 25 selecionado, no "0," vindo de R$ 0,50
  e no "0" sobre R$ 25; na loja sem mínimo, "0" e sair deixava "0,00". Os casos a partir do R$ 0 gravado e
  o "30" e o "10,05" sobre R$ 25 já passavam (nenhum passa por um zero com valor de antes diferente) e
  ficaram como guarda de que o defeito do ajuste 2 ("0,0030") não volta.
- Guarda: as duas sondas recebiam `[]`, o `Set` não via o campo a mais nem a entrada repetida.
- A-1: "Falta: R$ 0,00" na parte, e "Passou do total em" com a outra parte ilegível.
- A-2: o `role="alert"` em "1.234" (e "1.235") no meio da digitação, e em "1.234." no "1.234.567,89"; as
  duas afirmações puras recebiam a recusa sem a marca `duvida`. "1.234" e sair, e o Enter, já mostravam a
  frase e ficaram como guarda.
- A-3: "33,333" recebia "Use no máximo dois números depois da vírgula. Exemplo: 2,5".
- Ponto 6: "1000.500" com seis casas era recusado com a pergunta; o caso da nota manual foi visto falhando
  com a regra nova desligada.
- Dois testes antigos mudaram para o comportamento novo: "\"1.234\" pergunta se é mil" (`CampoDinheiro`)
  sai do campo antes de conferir a frase, e o "não continua e diz por quê" da nota manual sai do campo
  antes de clicar em Continuar, como o navegador faz.

### Arquivos do ajuste
- `src/features/delivery/desktop/AbaEntrega.jsx` (`minimoNaTela`, `linhaNaTela`, `salvarPedidoMinimo`).
- `src/lib/campoDeDinheiroGuard.test.js` (a contagem e as sondas),
  `src/pages/mobile/modulos/estoque/EstoqueModulo.jsx` (só o nome `quantidadeContada`).
- `src/features/pdv/desktop/checkout/PainelPagamento.jsx` (`partesLegiveis` e o troco da parte).
- `src/lib/dinheiroDigitado.js` (`duvida`, `milharPelaMetade`, o ponto com quatro números antes),
  `src/components/shared/CampoDinheiro.jsx` (o estado `saiu`, o Enter).
- `src/features/pdv/desktop/checkout/PopupAjuste.jsx` e `ResumoPedido.jsx` (as quatro casas),
  `src/features/caixa/regras/vendas.js` (só `CASAS_DO_PERCENTUAL`).
- Testes: `AbaEntrega.faixasEntreAparelhos.test.jsx`, `campoDeDinheiroGuard.test.js`,
  `PDVView.checkout.test.jsx`, `CampoDinheiro.test.jsx`, `dinheiroDigitado.test.js`,
  `NotasFiscaisTab.test.jsx`.
- Este spec: as seções 1.1, 3, 4, 7, 9 e 11 (ponto 2, decisão 20 e critério 20) e esta seção.

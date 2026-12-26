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
  - "Se for mil reais ou mais, escreva com vírgula nos centavos: 1.234,00" (para "1.234", ver decisão 3)
  - "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."
  - No percentual: "Digite só números, com vírgula se precisar. Exemplo: 2,5", "O percentual não pode ser
    negativo." e "Percentual grande demais: confira o número digitado."
- **Cada tela troca o campo e a leitura dele.** A tela recebe o número (reais, ou % no percentual), `null`
  com o campo vazio e `NaN` quando o texto não dá para entender; a leitura que a tela fazia do texto
  (`parseFloat`, `Number`, `valorRecebido`) passou a usar esse número ou `valorGuardado`. Com `NaN` o botão
  de salvar fica desligado ou a gravação para, com uma frase que aponta para o campo ("Confira o valor
  digitado: o aviso está junto do campo.").
- **Os percentuais com casas usam a mesma leitura com vírgula** (decisão 7): a taxa de serviço das
  Configurações, o desconto ou acréscimo em % do fechamento da comanda e as alíquotas da aba Impostos.
- **Uma guarda da suíte**, `src/lib/campoDeDinheiroGuard.test.js`: reprova qualquer `type="number"` novo
  em `src/` que não esteja na lista explícita dos campos que não são dinheiro (`NAO_DINHEIRO`, com o motivo
  de cada um), e reprova a lista que guarda campo que já não existe.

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
   mostra o jeito certo ("1.234,00"). Vale só quando há algo diferente de zero antes do ponto e exatamente
   três números depois; "0.125" na ficha técnica e "8.50" passam.
4. **Negativo é recusado no campo**, com a frase; a recusa que o banco e as regras já tinham continua.
5. **O máximo é o do `numeric(12,2)`**: R$ 9.999.999.999,99.
6. **Casas por campo.** Dinheiro com 2. O custo de 1 unidade do ingrediente na ficha técnica com 6 (o custo
   de 1 grama, como "0,0125"). As alíquotas da aba Impostos com 4 (a coluna é `numeric(7,4)`).
7. **Percentual com vírgula.** `percentual` no campo muda as frases e aceita o "%" no fim. A taxa de serviço
   (Configurações, Geral), o desconto ou acréscimo em % do fechamento (o rótulo do resumo mostra "Desconto
   (2,5%)") e o `FPct` da aba Impostos usam o campo. O "acima de 100%" continua com o botão desligado e a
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

Removido: `src/features/pdv/desktop/checkout/apoio.js`.

## 5. Os 29 arquivos que tinham `type="number"`
Eram 49 campos em 29 arquivos. Os 25 de dinheiro ou percentual com casas foram trocados (19 arquivos); os
24 que não são dinheiro ficaram, e estão na lista da guarda, cada um com o motivo.

| Arquivo | Trocado (dinheiro) | Ficou (não é dinheiro) |
|---|---|---|
| `admin/desktop/ComprasTab.jsx` | valor de 1 unidade do item | quantidade |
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
| `estoque/desktop/notasFiscais/NotaManual.jsx` | | quantidade do item da nota |
| `estoque/desktop/notasFiscais/VinculaRow.jsx` | | fator de conversão da nota |
| `impressao/desktop/BlocoComanda.jsx` | | tamanho da letra, em px |
| `mesas/desktop/ModalMesa.jsx` | | lugares da mesa |
| `pdv/desktop/CartPanel.jsx` | | quantidade a cancelar, inteira |
| `pdv/desktop/checkout/PopupRemocao.jsx` | | quantidade a remover, inteira |
| `pages/mobile/modulos/configuracoes/SecaoGeral.jsx` | | dias do histórico |
| `pages/mobile/modulos/configuracoes/SecaoMesas.jsx` | | lugares da mesa nova, lugares da mesa |
| `pages/mobile/modulos/estoque/EstoqueModulo.jsx` | | quantidade contada |

(Os caminhos são a partir de `src/features/`, menos os de `pages/`, que são a partir de `src/`.)

Nenhum campo de dinheiro ficou sem troca.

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

## 8. Ordem segura de publicação
Só front, sem migration: o deploy da Vercel publica tudo de uma vez, e o banco não muda. O dado gravado tem
o mesmo formato de antes (reais em `numeric`, as listas em `jsonb` com o texto com ponto), então o front novo
lê o que o velho gravou e vice-versa. Cenários de banco: sem migration.

## 9. Resíduos
- **Os campos de número com casas que não são dinheiro têm o mesmo defeito da vírgula**: km da faixa de
  entrega, quantidade e estoque mínimo em kg (estoque, subproduto, ficha técnica, compra, nota manual),
  fatores de conversão. Com o navegador em inglês, "1,5" vira 15 ou vazio. Pedem um campo de quantidade
  com a mesma leitura (sem as frases de reais). Pendência do dono: decidir se entra numa próxima rodada.
- **As leituras de texto que já aceitavam vírgula** continuam cada uma com a sua regra (`lerValor` do caixa,
  também usada pelo `CaixaProvider.jsx` da rodada 331 e pelo teste do QR Pix; `valorDigitado` do delivery e
  do Console; `parsearPrecoBR`; `lerPrecoDigitado`; a meta do mês e o limite do CMV). Unificar com
  `lerValorDigitado` é outra rodada.
- **O campo não diz o mínimo e o máximo de cada tela** (o "acima de 100%" da taxa de serviço, o preço maior
  que zero): isso continua com o botão desligado e a frase de cada tela, como antes.
- **O acréscimo zerado do sabor** no editor de opções aparece "0,00" (antes, "0"): é o mesmo valor, só o
  formato com vírgula.

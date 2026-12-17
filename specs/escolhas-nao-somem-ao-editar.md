# Editar produto ou combo não apaga as opções de escolha nem a composição

## 1. Escopo
As janelas de editar produto e de editar combo só deixam salvar depois que as opções de escolha
(sabor, ponto da carne) e, no combo, a composição (subprodutos e outros produtos) chegaram do banco.
Enquanto carregam, o botão de salvar fica travado e diz "Carregando opções…" (produto) ou
"Carregando o combo…" (combo). Se a carga falhar, o botão continua travado e a janela avisa:
"Não deu para carregar as opções de escolha deste produto. Feche e abra de novo para editar." (no
combo: "Não deu para carregar a composição e as escolhas deste combo. Feche e abra de novo para
editar.").

## 2. Fora de escopo
- Botão "Tentar de novo" dentro da janela: fechar e abrir já recarrega, e a frase diz isso.
- Tornar `salvarGrupos` atômico (hoje apaga e regrava em chamadas separadas). É outro defeito.
- Travar os campos do combo durante a carga: a carga é curta e o botão já diz que está carregando.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): corrigir a perda de escolhas ao editar produto ou combo.
- Causa: salvar regrava os grupos inteiros (apaga todos do produto ou combo e grava a lista da tela),
  e no combo a RPC `salvar_combo` regrava a composição inteira. A lista da tela começava vazia e a
  falha de carga era ignorada (produto; subprodutos e produtos do combo) ou só avisada sem travar
  (grupos do combo). Salvar com a carga falha, ou antes de ela chegar, gravava listas vazias.
- Princípio nº 1, prevenção de erro antes de mensagem de erro: o salvar é travado, não avisado depois.
- Corrida entre aberturas: no produto, cada abertura ganha um número (`cargaVez`), e só a resposta da
  abertura mais recente vale. Número em vez do id do produto para cobrir também A, B e A de novo. No
  combo, a limpeza do efeito descarta a resposta de um combo que não é mais o aberto.
- Promessa rejeitada (rede caiu) também vira "erro", para a janela não ficar carregando para sempre.

## 4. Arquivos afetados
- `src/features/cardapio/hooks/useProdutos.js` (estado `cargaGrupos`, trava no `salvar`)
- `src/features/cardapio/desktop/produtos/ModalCadastroProduto.jsx`
- `src/features/cardapio/desktop/combos/ModalCombo.jsx` (três cargas viram uma com estado)
- `src/features/cardapio/desktop/ProdutosView.css`, `CombosView.css` (só o comentário do disabled)
- `src/features/cardapio/hooks/useProdutos.gruposCarga.test.jsx` (novo)
- `src/features/cardapio/desktop/ProdutosView.test.jsx`, `CombosView.test.jsx` (casos novos)

## 5. Critérios de aceite
1. Produto: carga falha deixa salvar sem efeito, `salvarGrupos` e `updateProduct` não são chamados, a
   janela mostra a mensagem e o botão fica desabilitado. Prova: "carga que falha trava o salvar..." e
   "falha ao carregar as opções avisa na janela e não deixa salvar".
2. Produto: durante a carga o salvar não faz nada e o botão diz "Carregando opções…". Prova: "durante a
   carga o salvar não faz nada" e "enquanto as opções carregam, o botão diz isso e fica travado".
3. Produto: carga certa libera e salva com os grupos carregados. Prova: "carga certa libera e salva...".
4. Produto novo, insumo e item de produção salvam sem esperar carga. Prova: "produto novo salva na
   hora..." e "insumo e item de produção não esperam carga de opções".
5. Resposta ou erro atrasado do produto aberto antes não afeta o aberto depois. Prova: os dois testes
   "...do produto aberto antes...".
6. Combo: falha em qualquer das três cargas avisa, trava e não chama `salvar_combo` nem apaga grupos.
   Prova: "falha ao carregar combo_subprodutos / combo_produtos / grupos_escolha avisa e não deixa
   salvar".
7. Combo: durante a carga o botão diz "Carregando o combo…" e fica travado; depois libera. Prova:
   "enquanto carrega, o botão diz isso e fica travado".
8. Combo novo salva sem esperar carga. Prova: "criar combo novo salva sem esperar carga nenhuma".

## 6. Edge cases
- Rejeição da promessa de carga (não só `{ error }`) também trava, com a mesma mensagem.
- No produto, o editor de opções some durante a carga (aparece "Carregando opções…" no lugar) e na
  falha, para ninguém montar opções que seriam sobrescritas ou não poderiam ser salvas.
- Carga certa com zero grupos libera normalmente: produto vendido direto continua salvável.

## 7. Aprovado sem ressalvas
Os 8 critérios em sim, lint sem erro, suíte verde.

## Resultado da review (2026-12-17)
8 de 8 critérios em sim. Os testes novos foram vistos falhando antes da correção (8 do hook e 6 de tela;
o de criar combo novo é guarda de regressão e já passava). `npm run lint` sem erro; `npm test` 434
arquivos e 6114 testes, verde.

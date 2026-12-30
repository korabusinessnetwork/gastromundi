# Rodada 344, na conta impressa e no comprovante cada sabor sai na sua linha

## 1. Escopo
Um Refri de Coca e um Refri de Fanta, do mesmo preço, saíam na conta impressa como "2 Refri" com "1x Coca" embaixo. A Fanta sumia, e o cliente que confere o papel lia errado. O que muda:

- **O que o papel escreveria diferente na escolha é outra linha.** O Refri de Coca e o de Fanta são duas, cada uma com a sua quantidade, a sua escolha e o seu valor.
- **A mesma escolha continua numa linha só**, com a quantidade somada, em qualquer ordem em que a pessoa a tenha tocado.
- Vale na conta impressa antes de pagar e no comprovante depois de pagar, da Frente de Caixa, em 58 e em 80 mm, na impressora térmica e pela janela do navegador.

Numa conta com três Refrigerantes de Coca, um deles "sem gelo", um de Fanta uva e dois Chopes:

| Antes | Agora |
|---|---|
| 4 Refrigerante lata, 1x Coca, Obs.: sem gelo | 3 Refrigerante lata, 1x Coca, Obs.: sem gelo |
| | 1 Refrigerante lata, 1x Fanta uva |
| 2 Chope | 2 Chope |

**O que não muda:** o subtotal, a taxa, o desconto, o total, a divisão da conta, a venda gravada, a nota fiscal, o estoque e o QR Code do Pix na conta. O papel de item sem escolha sai igual ao de antes, byte a byte. A tela de finalizar
não muda.

## 2. Fora de escopo
- Separar o papel pela observação ou por quem pôs o item (o pedido da mesa ou a equipe). Continuam juntos, de propósito: o mesmo Chope em duas linhas pareceria cobrado duas vezes.
- O papel da cozinha, o cupom do delivery, a nota fiscal, a Ponte e o Kora Printer.
- A reimpressão em Relatórios e o comprovante do PDV rápido do celular (decisão 5).
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/` e registros do loop ficam com a integração.

## 3. Origem e decisões
- Decisão do dono de 2026-12-30, em resposta a "A conta impressa junta dois sabores do mesmo preço e escreve só o primeiro. Quer cada sabor na sua linha?": sim. Fecha o resíduo da seção 13 de `specs/pedido-da-mesa-linha-separada.md`.
- **1. A regra da igualdade sai do que o papel escreve.** `itensDoPapel` compara o nome, o preço e as escolhas, e as escolhas vêm de `escolhasDoItem`, a mesma função que as entrega à impressora. Assim as duas não divergem: se um dia o
  papel passar a escrever a escolha de outro jeito, a conta de quais linhas são uma só muda junto.
  - Não foi reusada a regra da tela de finalizar (`mesmoNoResumo`), que separa também por observação, por dono e pela receita do combo. Ela não mudou.
- **2. O combo cuja receita mudou no meio do turno, com as mesmas escolhas, é uma linha.** Conferido em `escolhasDoItem`: o papel do cliente escreve só `combo.escolhas`, e não o que já vem no combo (`produtos` e `subprodutos`). Separadas, as
  duas linhas sairiam idênticas, com o mesmo nome e o mesmo preço, e pareceriam cobrança em dobro. Na tela de finalizar elas são duas, porque lá a receita aparece.
- **3. A escolha que saiu duas vezes ("1x Coca" e "1x Coca") e a que saiu em dobro ("2x Coca") são linhas diferentes.** É o mesmo refrigerante, mas o papel as escreve diferente, e cada linha continua verdadeira. Juntar exigiria reescrever a
  escolha de uma delas.
- **4. A opção de não escrever as escolhas não existe para o dono, e esta rodada não gasta código com ela.** O que foi conferido:
  - `opcoes.escolhas` existe em `layoutComanda.js`, e a tela que a desligava é `BlocoComanda.jsx`, dentro de `LayoutComanda.jsx`. Essa tela saiu de Configurações em 2026-11-30, quando o layout passou para o Kora Printer: hoje só os
    testes a abrem. A janela do Kora Printer deixa mudar a ordem, o texto e se o bloco sai, e não mostra as opções da lista de itens (`blocosParaEditor`, em `ponte/lib/catalogoImpressao.js`). Quem nunca mexeu tem as escolhas ligadas.
  - **O caso que sobra** é o de um layout gravado com ela desligada entre 27 e 30/11/2026, os três dias em que a opção esteve na tela, ou levado assim para o Kora Printer. Nele a conta sairia "1 Refri R$ 8,00" duas vezes, sem dizer o sabor.
    O total estaria certo.
  - **Por que não tratar aqui:** `itensDoPapel` não sabe que layout vai imprimir. Quem sabe é `resolverBlocosComanda`, que serve também à reimpressão da venda do delivery e vai dentro do Kora Printer, com o layout dele. Juntar lá mudaria
    papéis que esta rodada não pode tocar, por um caso que ninguém consegue criar hoje. A consulta para saber se ele existe em algum estabelecimento está em "Para o integrador".
  - **Se a opção voltar a uma tela**, quem a trouxer precisa juntar de novo, com ela desligada, as linhas de mesmo nome e preço.
- **5. Os outros papéis com itens de venda não têm o defeito, e não foram tocados.**
  - **Reimprimir em Relatórios** (`BotaoReimprimirComprovante.jsx`): imprime as linhas da venda como foram gravadas, sem juntar nada. Cada sabor já sai na sua.
  - **PDV rápido do celular** (`usePdvCelular.js`): imprime o carrinho, e nele o mesmo produto com outra escolha já é outra linha (`mesmoItemDeVenda`).
  - **Prévia da conta em Configurações** (`PreviaDaConta.jsx`): monta o papel pelo mesmo caminho, com uma venda de mentira de dois produtos sem escolha. Sai igual.
- **6. O manual não mudou.** "A conta, antes de pagar" e "O comprovante, depois de pagar" (`vendas.js`), e "Pôr o QR Code do Pix na conta impressa" (`configuracoes.js`), não dizem como os itens são somados. Nada neles ficou errado.

## 4. Arquivos
- `src/features/comandas/regras/itensDaConta.js`: `itensDoPapel` e a comparação dela.
- `src/features/comandas/regras/itensDaConta.test.js` e `src/features/pdv/desktop/PDVView.duasLinhas.test.jsx`.
- `specs/conta-impressa-por-sabor.md` (novo) e notas curtas em `specs/pedido-da-mesa-linha-separada.md`.

`useCheckout.js` não precisou mudar: a conta e o comprovante já pediam a lista a `itensDoPapel`.

### Teste de antes que mudou
- "no papel, dois sabores do mesmo preço continuam numa linha só, como antes" (`itensDaConta.test.js`) saiu. Ele fixava o que esta decisão muda, e no lugar dele entraram os da seção 5. Os que fixam o papel de item sem escolha ("comanda %i: o
  papel sai igual ao de antes..." e "no papel o mesmo Chope é uma linha só...") continuam como estavam, e passam.

## 5. Critérios de aceite
"Conta" é `itensDaConta.test.js`; "duas linhas", `PDVView.duasLinhas.test.jsx`.

1. Dois sabores do mesmo preço são duas linhas, cada uma com a sua quantidade, a sua escolha e a sua observação, e o sabor lançado em duas vezes soma numa linha só. Prova: "a Coca e a Fanta são duas linhas..." (conta).
2. Duas linhas que sairiam idênticas no papel nunca aparecem separadas, e duas que sairiam diferentes na escolha nunca aparecem juntas. Prova: onze casos (conta), cada um conferido contra o texto que o formatador da impressora escreve. Uma
   linha só: escolhas em outra ordem, quantidade da escolha que falta, escolha sem nome, receita do combo, sem combo e com combo sem escolha. Duas linhas: outra escolha, uma a mais, a mesma duas vezes, em dobro, com e sem escolha.
3. A observação e o dono continuam sem separar, e as observações das linhas juntas saem todas, sem repetir. Prova: "a observação e o dono continuam sem separar..." e "no papel o mesmo Chope é uma linha só..." (conta).
4. O item cancelado não vai para o papel e não soma no que ficou. Prova: "o sabor cancelado não vai para o papel..." (conta).
5. A soma das linhas do papel é a da comanda, com centavos, também somando os valores como saem escritos, e é a do papel de antes. Prova: "a soma das linhas do papel é a da comanda..." e "comanda %i: o papel sai igual ao de antes..." (conta).
6. Na Frente de Caixa, a conta antes de pagar e o comprovante depois de pagar trazem cada sabor na sua linha, em 58 e em 80 mm, com o subtotal e o total de sempre, e a venda gravada leva as linhas da comanda como foram lançadas. A nota e a
   baixa do estoque saem dela. Prova: "a conta e o comprovante dizem cada sabor na sua linha..." (duas linhas).
7. A tela de finalizar não mudou. Prova: os testes de `itensDoResumo` e de "tirar um item da conta" (conta) e os da tela (duas linhas), sem nenhuma alteração.

## 6. Edge cases
- **A escolha cujo nome só difere num espaço a mais** ("Coca  Zero"): uma linha, porque o papel não mostra o espaço. Achado da revisão de segurança, corrigido na integração, com teste visto falhando antes.
- **Produtos diferentes com o mesmo nome na escolha** (duas "Coca" no cadastro): uma linha, porque o papel escreve o mesmo.
- **A opção que mudou de nome no meio do turno** ("Coca" e "Coca-Cola"): duas linhas, cada uma com o nome que tinha quando foi lançada.
- **A mesma escolha com outro acréscimo no preço**: duas linhas, pelo preço, como antes. A ordem em que a pessoa toca nas opções não muda o preço, que é calculado em centavos (`precoComEscolhas`).
- **Observação só numa das unidades da mesma escolha**: "3 Refri, 1x Coca, Obs.: sem gelo", com o "sem gelo" de uma delas. É como sempre foi, por decisão.
- **O papel fica mais comprido** quando há muitos sabores: duas linhas de papel por sabor a mais, ou três quando o nome não cabe na coluna.

## 7. Ordem segura de publicação
Só o site: sem migration e sem versão nova do Kora Printer, que já escreve as escolhas que recebe. Pode ir para a `main` quando a rodada fechar. Nada é gravado diferente, então voltar para a versão anterior não quebra nada. O caixa que não tocou
em Atualizar continua imprimindo como antes, com o total certo.

## 8. Resíduos
- **O layout gravado com as escolhas desligadas** (decisão 4). A consulta de "Para o integrador" rodou em produção em 2026-12-30, só lendo, e não achou nenhum. Se um dia achar: ligar a opção no banco só resolve o papel que sai pelo navegador e o Kora Printer ainda sem configuração. No computador já configurado a cópia do layout fica no programa e precisa ser trocada lá, ou o caso vai para uma rodada que junte as linhas em `resolverBlocosComanda`.
- **O comprovante reimpresso em Relatórios não junta nada**: três Cocas lançadas em três vezes saem em três linhas iguais, enquanto o comprovante da hora traz uma, com 3. O total é o mesmo. É anterior à rodada, e juntar lá é decisão do dono.
  **Fechado na rodada 345** (decisão do dono de 2026-12-30): o reimpresso junta pela mesma `itensDoPapel`, menos na venda do delivery. Ver `specs/comprovante-reimpresso-igual.md`.

## 9. Por que é intuitivo
O cliente lê na conta o que pediu, com o nome do que veio, e acha cada refrigerante sem perguntar. O que é igual continua somado, então nenhuma linha parece repetida. Quem está no caixa vê no papel a mesma separação por sabor da tela de finalizar, e
não precisa aprender nada.

## 10. Para o integrador
Em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, duas frases dizem o contrário do que passou a valer.

No item "O que a pessoa soma vai em outra linha, sem a observação do cliente", a última frase ("Na conta impressa o mesmo produto sai numa linha só.") passa a ser:

> Na conta impressa e no comprovante, a observação e o dono não separam: o mesmo produto, com a mesma escolha, sai numa linha só.

No item "Na tela de finalizar, só são uma linha os itens iguais em tudo", a última frase ("Na conta impressa continuam por nome e preço.") passa a ser:

> Na conta impressa e no comprovante também são duas, cada uma com a sua quantidade, a sua escolha e o seu valor: ali só são uma linha os itens de mesmo nome, preço e escolha, que o papel escreveria iguais (decisão do dono de 2026-12-30,
> rodada 344).

Também: as notas de atualização e, na produção, só leitura, a consulta que diz se algum estabelecimento tem as escolhas desligadas no layout (decisão 4). Foi testada num Postgres 16 descartável, com os dois formatos em que o layout pode estar
gravado. O esperado é nenhuma linha:

```sql
SELECT tenant_id FROM public.config
 WHERE key = 'config_impressao'
   AND jsonb_path_exists(value, '$.layoutComanda.**.opcoes.escolhas ? (@ == false)');
```

## 11. Resultado da verificação (2026-12-30)
7 de 7 critérios em sim.

- **15 testes novos** (14 da conta, 1 da Frente de Caixa) e um que saiu. Rodados contra o código de antes, 8 falham, pelo defeito: uma linha em vez de duas. Os outros 7 já passavam e ficam como guarda do que não podia mudar: os cinco casos de uma
  linha só, a observação e o dono, e o cancelado.
- **10 mutações** da regra, uma por vez: sem a ordem, sem a quantidade da escolha, sem contar a repetida, com a receita, com a observação, com o dono, sem o produto, a regra de antes, a escolha pelo id e sem somar a quantidade. As 10 foram pegas.
- **O papel lido inteiro** nas duas larguras da térmica e pela janela do navegador, com a conta do exemplo da seção 1.
- **Segurança**, com as skills `security-review` e `security-audit` no modo guia: nada a corrigir. O valor cobrado, o QR Code e a venda não passam por esta lista. Nenhuma escolha nova chega ao papel por outro caminho: o nome continua escapado no
  navegador (`esc`) e sem caractere de controle na térmica. Nenhuma leitura, chamada de rede ou dado guardado mudou, então não há como entrar no papel algo de outro estabelecimento.
- `npm run lint` sem erro e sem aviso; `npm test` com 895 arquivos e 15229 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

# TD025, um recorte de período só nos Relatórios

## 1. Escopo
A lista de vendas dos Relatórios e as agregações (consolidado do Admin, relatório de Delivery) passam a
recortar o período pela mesma regra, `intervaloPeriodo`. O fim do período é o fim do período (fim do dia
de hoje no fuso do estabelecimento para hoje, 7 e 30 dias; fim do último dia no personalizado; sem fim no
personalizado sem data final), e não "agora". Uma venda com horário no futuro que caia no período entra
nas duas contas.

## 2. Fora de escopo
- A regra de fuso do estabelecimento (R-08, um fuso só): não muda.
- O início de 7 e 30 dias continua sendo "agora menos N dias", e não a meia-noite de N dias atrás.
- A janela de comparação do Admin continua sendo o trecho imediatamente antes do início do período, com a
  mesma duração do trecho já decorrido. Se essa comparação deveria ser "mesmo trecho de ontem" é outra
  discussão.
- O filtro das vendas atuais do consolidado do Admin repete a condição de `filtrarPorPeriodo` em vez de
  chamá-lo; o resultado é o mesmo e trocar não pertence a esta correção.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16), item TD025 em `docs/09_BACKLOG/tech-debt.md`.
- Decisão do dono: as duas contas incluem a venda com horário no futuro que cai dentro do período. A venda
  existe e o dinheiro entrou; sumir do total é pior do que aparecer com horário estranho.
- Achado na conferência: `filtrarPorPeriodo` já chamava `intervaloPeriodo`, mas jogava fora o fim dele
  (usava infinito fora do personalizado com data final). Por isso a lista de "Hoje" também mostrava uma venda
  com data de amanhã. Agora a lista usa o `ini` e o `fim` de `intervaloPeriodo` sem regra própria, e a venda
  de amanhã fica fora das duas contas, porque não cai no período.
- Uso que dependia de o fim ser "agora": a comparação com o período anterior do Admin mede a duração por
  `fim - ini`. Com o fim no fim do dia, "Hoje" ao meio-dia compararia meio dia contra um dia inteiro. Essa
  duração passou a vir de `intervaloPeriodoAteAgora`, função separada com o recorte antigo, documentada como
  só para medir o trecho decorrido. O resultado da comparação não muda.

## 4. Arquivos afetados
- `src/utils/datas.js` (`intervaloPeriodo`, `intervaloPeriodoAteAgora` nova)
- `src/features/relatorios/regras/relatorio.js` (`filtrarPorPeriodo`)
- `src/features/relatorios/hooks/useRelatorios.js` (comparação do consolidado do Admin)
- `src/utils/datas.test.js`, `src/utils/fuso.test.js`

## 5. Critérios de aceite
1. Venda com horário no futuro, ainda hoje, entra na lista e nas agregações em Hoje, 7 e 30 dias, e as duas
   contas dão o mesmo conjunto. Prova: teste "venda com horário no futuro, ainda hoje, entra na lista e nas
   agregações" (`fuso.test.js`).
2. Personalizado só com data inicial conta a venda no futuro nas duas contas. Prova: teste "custom só com
   data inicial conta a venda no futuro nas duas contas".
3. `intervaloPeriodo` termina no fim do dia de hoje (Hoje e 7 dias) e não tem fim no personalizado sem data
   final. Prova: testes de `intervaloPeriodo` em `datas.test.js`; o teste antigo que fixava o fim em "agora"
   foi ajustado, com o motivo escrito no próprio teste.
4. A comparação com o período anterior mantém a duração "até agora". Prova: testes de
   `intervaloPeriodoAteAgora`.

## 6. Edge cases
- Venda com data de amanhã em Hoje, 7 ou 30 dias: fora das duas contas (antes entrava só na lista).
- Personalizado só com data final: começa no início dos tempos (`ini: 0`), como antes.
- Registro sem o campo de data: conta como instante zero, como antes.
- "Tudo" e personalizado vazio: sem recorte, como antes.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
4 de 4 critérios em sim. Os 9 testes novos foram vistos falhando antes (a lista contava a venda de amanhã e o
fim das agregações era "agora") e passando depois. `npm run lint` sem erro; `npm test` 433 arquivos e 6091
testes, verde; build limpo.

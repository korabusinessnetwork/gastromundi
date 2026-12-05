# Kora Printer: ordem dos blocos do papel

Pedido do dono (2026-12-05), T01 do Full Automático. Entrevista pulada: fronteira vazia
(item mecânico, comportamento definido pelo critério de pronto).

## Escopo
- Na tela "Impressoras e áreas" do Kora Printer, seção "O que aparece no papel", cada
  bloco ganha **↑ Subir** e **↓ Descer**.
- As linhas divisórias passam a aparecer na lista ("Linha divisória"), para a ordem da
  tela ser a ordem do papel.
- A ordem é salva no `layoutComanda` da configuração (mesmo formato de hoje), que o motor
  de impressão já lê na ordem do array.

## Fora de escopo
- Arrastar e soltar; criar ou apagar blocos (incluindo linhas novas).

## Critérios de aceite (e como provar)
1. `moverBloco(r, id, -1|+1)` troca o bloco com o vizinho; no topo não sobe, no fim não
   desce; id desconhecido não muda nada; não altera o objeto original.
   Prova: `printer/lib/rascunhoImpressao.test.js`.
2. `paraSalvar` grava o layout na ordem nova e a Ponte aceita.
   Prova: mesmo teste, com `validarConfigImpressao`.
3. O motor imprime na ordem do layout salvo. Prova: teste em `motorDocumento.test.js`
   com um layout invertido (rodapé antes dos itens).
4. Na janela, Subir e Descer funcionam e o botão inválido fica desligado (primeiro não
   sobe, último não desce). Prova: Playwright dirigindo a janela no xvfb, salvando e
   lendo a ordem gravada.
5. Instalador do Kora Printer conferido no CI.

## Aprovado sem ressalvas quando
Os 5 critérios com evidência na rodada, suíte, lint e build verdes.

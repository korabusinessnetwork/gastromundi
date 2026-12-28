# Rodada 311: o teste "Conta entregue tira o destaque e confirma" deixa de falhar com a máquina carregada

## 1. Escopo
O teste "Conta entregue tira o destaque e confirma, sem fechar a comanda", em
`src/features/pdv/desktop/PDVView.contaPedida.test.jsx`, falhava às vezes com a máquina carregada e passava sozinho:
na revisão da rodada 281 (suíte inteira), no CI do PR 342 em 2026-12-25 (job 159848541749, com "Unable to find an
element with the text: Conta entregue, Comanda 7.") e, nesta rodada, 6 vezes em 40 com a CPU disputada.

O que muda:

- **A causa foi achada e provada** (seção 4): o teste lia o relógio duas vezes para montar o mesmo pedido, e o
  milissegundo que vira entre as duas leituras fazia a tela entender, com razão, que a mesa tinha pedido a conta de
  novo. A tela está certa; o defeito era do teste.
- **O teste monta o pedido encerrado a partir do aberto**, como o banco faz: é a mesma linha, com um só `pedido_em`.
- **Um segundo teste com a mesma causa**, "a mesa que insiste", em `PDVView.mesasChamando.test.jsx`, apareceu na
  procura pelos irmãos (falhou 1 vez em 8 execuções dos arquivos do PDV com a CPU disputada) e foi corrigido do mesmo
  jeito: as duas horas do chamado saem de uma leitura só do relógio.

Nenhum teste foi pulado, desligado, marcado como instável ou repetido automaticamente, e nenhum tempo de espera foi
aumentado. Nenhuma asserção ficou mais fraca: as duas continuam procurando exatamente o mesmo texto na tela.

Por que é intuitivo: nada muda na tela. A rodada só tira um alarme falso da suíte, que é o que protege as telas do PDV.

## 2. Fora de escopo
- Qualquer mudança no componente da Frente de Caixa, nas comandas, na conta pedida ou nos chamados da mesa: a seção 4
  mostra por que a tela está certa.
- A configuração global do vitest: a causa não estava nela.
- Banco, migrations, cenários, delivery, funções de borda e produção.
- Notas de atualização, backlog, `docs/`, `memory/` e o histórico do loop: ficam com a integração.
- Os padrões dos irmãos que dependem do relógio por outro motivo (seção 7 e resíduos).

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-25: "Pode fazer essa rodada pra estabilizar o teste".
- **Decisões tomadas aqui:**
  - **Corrigir o teste, e não a tela.** No banco o pedido aberto e o encerrado são a mesma linha de
    `pedidos_de_conta`, e a lista, a resposta de `encerrar_pedido_de_conta` e o tempo real trazem o mesmo
    `pedido_em`. A regra de `desfechoDe`, que esquece o desfecho quando há um pedido aberto mais novo, está certa para
    o caso que ela cobre: a mesa que pediu de novo.
  - **`ENCERRADO(desfecho, aberto)` recebe o pedido que ele encerra.** Sem o segundo argumento, faz como antes. Os
    outros usos ficaram como estavam porque neles o encerrado é montado sempre depois do aberto (seção 7), e a tela
    trata "mais novo ou igual" do mesmo jeito.
  - **`haPouco(ms, agora)` recebe a leitura do relógio** no arquivo dos chamados, com `Date.now()` como antes quando
    ela não vem.
  - **A prova é feita duas vezes**: com a CPU disputada, que é como a falha aparece no CI, e com uma espera de
    propósito entre as duas leituras do relógio, que reproduz a falha sempre e mostra que a causa é essa e não outra.

## 4. A causa, com prova

### 4.1 "Conta entregue tira o destaque e confirma"
1. `pedido()` lê o relógio a cada chamada: `pedido_em` é `Date.now() - 185_000`.
2. O teste montava a resposta da função antes da lista: `setRpcResult(..., ENCERRADO("entregue"))` e depois
   `montar([pedido()])`. `ENCERRADO` chama `pedido()`. São duas leituras do relógio para o mesmo pedido `p7`.
3. Quando o milissegundo vira entre as duas, o `p7` aberto da lista fica 1 ms mais novo que o `p7` encerrado da
   resposta.
4. Depois do toque, `desfechoDe` (`src/features/contaPedida/hooks/useContasPedidas.js`, linha 125) compara o último
   pedido aberto que a tela viu com o último encerrado. O aberto é mais novo, então para a tela a mesa pediu de novo, e
   o desfecho volta `null`.
5. Na Frente de Caixa (`src/features/pdv/desktop/index.jsx`, linhas 95 a 98), sem desfecho "entregue" o aviso não tem
   o que mostrar, e o efeito esquece a comanda entregue. A função foi chamada (a primeira asserção passa) e o aviso
   "Conta entregue, Comanda 7." não aparece: a mensagem do CI, letra por letra.
6. Por que só com a máquina carregada: entre as duas leituras há a chamada de `setRpcResult`. Sozinho, o processo faz
   as duas no mesmo milissegundo quase sempre; com a CPU disputada, ele é interrompido ali e o milissegundo vira.

### 4.2 "a mesa que insiste", em `PDVView.mesasChamando.test.jsx`
1. O teste mandava o segundo toque da mesa com `chamado_em: haPouco(0)` e `esperando_desde: haPouco(14 * 60_000)`:
   duas leituras do relógio, que deveriam estar 14 minutos exatos uma da outra.
2. A faixa das mesas (`src/features/qrNaMesa/componentes/MesasChamando.jsx`, linha 55) mede a espera até
   `Math.max(agora, chamado_em)`. O `agora` da faixa é de quando ela apareceu, antes do segundo toque, então a conta é
   `chamado_em - esperando_desde`.
3. Quando o milissegundo vira entre as duas leituras, a espera fica 1 ms abaixo de 14 min, e a faixa mostra, certa,
   "Chamou de novo, espera há 13 min". O teste procurava "14 min" e falhava.

### 4.3 Como medir de novo
A máquina desta rodada tem 4 processadores. O método "com a CPU disputada" é: 4 laços que ocupam a CPU e o teste
repetido em processos paralelos, cada um com o seu `vitest run`.

```sh
for i in 1 2 3 4; do ( while :; do :; done ) & done
seq 1 40 | xargs -P 8 -I{} sh -c 'npx vitest run src/features/pdv/desktop/PDVView.contaPedida.test.jsx \
  -t "Conta entregue tira o destaque" > /tmp/r311-{}.log 2>&1; echo $? > /tmp/r311-{}.rc'
kill $(jobs -p); grep -L '^0$' /tmp/r311-*.rc | wc -l   # quantas falharam
```

Para os arquivos do PDV inteiros, o mesmo com `src/features/pdv/desktop/PDVView` no lugar do arquivo, `-t "."`,
`-P 4` e menos execuções.

O método "com espera de propósito" põe, só na cópia de trabalho e nunca no commit, um laço de 2 ms (e depois de
50 ms) entre as duas leituras: entre o `setRpcResult` e o `montar` no primeiro teste, e entre os dois `haPouco` no
segundo.

## 5. Arquivos afetados
- `src/features/pdv/desktop/PDVView.contaPedida.test.jsx`: `ENCERRADO` recebe o pedido aberto; o teste "Conta
  entregue tira o destaque e confirma" monta a lista e a resposta da função com o mesmo pedido.
- `src/features/pdv/desktop/PDVView.mesasChamando.test.jsx`: `haPouco` recebe a leitura do relógio; "a mesa que
  insiste" lê o relógio uma vez para as duas horas do chamado.
- `specs/teste-conta-entregue-estavel.md`: este arquivo.

Nenhum arquivo de produção mudou.

## 6. Critérios de aceite
1. A falha do CI foi reproduzida antes da correção, com a mesma mensagem. Prova: com a CPU disputada, 6 falhas em 40
   execuções do teste, todas com "Unable to find an element with the text: Conta entregue, Comanda 7.".
2. A causa é a leitura dupla do relógio, e não outra. Prova: com 2 ms de espera de propósito entre as duas leituras,
   5 falhas em 5, com a mesma mensagem.
3. Depois da correção, o teste não falha com a CPU disputada. Prova: 0 falhas em 80 execuções, pelo mesmo método do
   critério 1 (o dobro de execuções).
4. Depois da correção, a espera de propósito não muda nada. Prova: 0 falhas em 5 com 2 ms e 0 falhas em 5 com 50 ms.
5. O arquivo inteiro aguenta a CPU disputada. Prova: 24 execuções do arquivo, 24 verdes (576 testes).
6. O segundo caso foi reproduzido antes da correção. Prova: 1 falha em 8 execuções dos 11 arquivos
   `PDVView.*.test.jsx` com a CPU disputada, em "a mesa que insiste"; com 2 ms de espera de propósito entre os dois
   `haPouco`, 5 falhas em 5, e a tela mostrava "Chamou de novo, espera há 13 min". Sozinho e com a CPU disputada, 0
   falhas em 40: as duas leituras ficam lado a lado, a janela é de microssegundos, e a prova que vale para ele é a da
   espera de propósito.
7. Depois da correção, o segundo caso não falha. Prova: 0 falhas em 5 com 2 ms e 0 falhas em 5 com 50 ms de espera de
   propósito; e os 11 arquivos `PDVView.*.test.jsx` com a CPU disputada, 0 falhas em 16 execuções (o dobro do
   critério 6), 131 testes verdes em cada uma.
8. Nenhum teste pulado, desligado, em quarentena ou repetido automaticamente, e nenhum tempo de espera aumentado.
   Prova: o diff tem só os fixtures e os comentários; nenhum `skip`, `todo`, `retry`, `repeats` ou `timeout`.
9. Lint, suíte completa e build limpos. Prova: seção 11.

**Vistos falhando antes da correção, pelo motivo certo:** os dois testes, nos critérios 1, 2 e 6. Não há teste novo:
a correção é dos dois testes que já existiam.

## 7. O mesmo padrão nos irmãos
Procurado em `PDVView.contaPedida.test.jsx` e nos outros dez `PDVView.*.test.jsx`: duas leituras do relógio para
horas que o teste supõe iguais ou a uma distância exata, em que a ordem das leituras decide o resultado.

| Lugar | Situação | O que foi feito |
|---|---|---|
| `PDVView.contaPedida.test.jsx`, "Conta entregue tira o destaque e confirma" | Encerrado montado antes do aberto | Corrigido (4.1) |
| `PDVView.mesasChamando.test.jsx`, "a mesa que insiste" | Duas horas a 14 min exatos, de duas leituras | Corrigido (4.2) |
| `PDVView.contaPedida.test.jsx`, "toque errado em Conta entregue" (`entregarA7`) | O encerrado é montado no teste, depois de `DUAS`, que é montado quando o arquivo carrega: fica sempre igual ou mais novo, e a tela trata os dois casos do mesmo jeito | Sem mudança |
| `PDVView.contaPedida.test.jsx`, "a resposta que demora" | O encerrado é montado depois de `andar(1000)`: 1 s mais novo que o aberto | Sem mudança |
| `PDVView.mesasChamando.test.jsx`, "Já vou tira o destaque" | A resposta da função é montada antes da lista, com outra leitura do relógio, mas o chamado vale pela `vez`, e não pela hora. Prova: com 50 ms de espera de propósito ali, 3 verdes em 3 | Sem mudança |
| Os outros nove arquivos (checkout, comandaRepetida, janelas, pix, primeirosPassos, smoke, totais, transferir, vendavel) | Uma leitura só do relógio por comanda (`created_at`), sem comparar duas leituras | Sem mudança |

## 8. Edge cases
- **Milissegundo que vira entre as duas leituras**: era a falha. Agora o pedido e o chamado têm horas de uma leitura
  só, e a espera de 50 ms de propósito não muda o resultado.
- **Outros usos de `ENCERRADO` sem o segundo argumento**: fazem o que faziam antes, com `pedido()` lido na hora.
- **Outros usos de `haPouco` sem o segundo argumento**: fazem o que faziam antes, com `Date.now()` lido na hora.

## 9. Ordem segura de publicação
Só testes e este spec mudaram: sem migration, sem mudança na tela, sem ordem a seguir. Entra na `main` como qualquer
rodada; a nota de atualização, se a integração quiser uma, é `interno`.

## 10. Resíduos
1. `PDVView.contaPedida.test.jsx`, `OUTRO` (em "a resposta que demora") tem a hora de quando o arquivo carrega, e o
   teste supõe que ela é mais nova que a do pedido encerrado, que é de 3 min antes do teste. Só se inverteria com mais
   de 184 s entre carregar o arquivo e rodar o teste. A ordem é garantida, a folga é grande, e não é a mesma causa:
   não foi mexido.
2. Os testes que leem "há 3 min" e "há 14 min" contra o relógio de verdade (nos dois arquivos) mudariam de rótulo
   com mais de 55 s entre montar o pedido e a tela aparecer. É outra causa, não foi vista falhando, e não foi mexida.
3. `PDVView.janelas.test.jsx`, `vencendo` é a data de daqui a dois dias, com alerta de sete: a virada do dia e o fuso
   não tiram ela da janela. Conferido, sem mudança.

## 11. Resultado
Em 2026-12-25, na branch `rodada-311`, com a máquina parada:

- `npm run lint`: limpo.
- `npm test`: 733 arquivos, 12.109 testes, todos verdes.
- `npm run build`: limpo, sem aviso.
- Cenários de banco: não se aplicam, a rodada não tem migration.

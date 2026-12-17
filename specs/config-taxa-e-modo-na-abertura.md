# Rodada 190, modo do caixa e percentual da taxa de serviço lidos na abertura

## 1. Escopo
A abertura do sistema passa a pedir ao banco as chaves `modo_pdv` e `taxa_servico_percentual` da
tabela `config`. Com isso, o que o dono salva em Configurações (Balcão ou Salão, e o percentual da
taxa de serviço) continua valendo depois de recarregar a página, o caixa cobra o percentual salvo, e a
cópia para abrir sem internet sai com os dois valores.

## 2. Fora de escopo
- `dias_alerta_validade` e `limite_sangria` não entram na cópia offline (o snapshot). Já eram assim
  antes desta rodada e não fazem parte do achado.
- Mudar o desenho de como a configuração é carregada (por exemplo, ler a tabela `config` inteira em
  vez de uma lista de chaves).
- Qualquer migration: a leitura de `config` já é liberada a qualquer usuário logado do estabelecimento
  (`config_select_auth`, com a regra restritiva de estabelecimento por cima).

## 3. Origem e decisões que este item honra
- Varredura de 2026-12-17, achado C2 (`docs/09_BACKLOG/varredura_2026-12-17.md`), tratado na Rodada 190.
- Causa confirmada no código: `CHAVES_CONFIG_DA_ABERTURA` (`src/features/configuracoes/dados/config.js`)
  não tinha as duas chaves, e `lerConfigDaAbertura` filtra `.in("key", lista)`. A gravação
  (`ConfigProvider.jsx`, `setModoPdv` e `setPercentualTaxa`) e a leitura do resultado
  (`hidratarDaCarga`) já usavam os nomes certos, e o snapshot de `CoordenacaoDaCarga.jsx` já montava
  `modoPdv` e `percentualTaxa` a partir do mesmo resultado. Faltava só pedir as chaves ao banco.
- Por que os testes existentes não pegaram: o dublê do Supabase nos testes do contexto ignora o
  filtro `.in()` e devolve a config inteira. O teste novo usa uma tabela `config` de mentira que
  guarda o que foi gravado e só devolve as chaves pedidas, como o banco de verdade.
- Decisão 017 (white-label): modo e percentual são do estabelecimento, guardados em `config`, sem
  valor cravado no código. A correção mantém isso.
- Decisão tomada: além do teste de ida e volta, uma guarda que lê `ConfigProvider.jsx` e
  `CaixaProvider.jsx`, acha toda chave gravada com `gravarConfig("chave", ...)` e cobra que ela esteja
  na lista da abertura. É o que impede a próxima chave nova de nascer com o mesmo defeito.

## 4. Arquivos afetados
- `src/features/configuracoes/dados/config.js` (as duas chaves na lista)
- `src/features/configuracoes/dados/config.test.js` (novo, guarda da lista)
- `src/context/AppContext.configDaAbertura.test.jsx` (novo, ida e volta com o contexto de verdade)

## 5. Critérios de aceite
1. O dono salva Balcão e 12%, reabre o sistema, e o sistema continua em Balcão e 12%.
   Prova: teste "o dono salva Balcão e 12%, reabre, e o sistema continua em Balcão e 12%".
2. Percentual com casa decimal volta igual. Prova: teste "percentual quebrado (8,5%) também volta
   igual ao reabrir".
3. A cópia offline sai com o modo e o percentual salvos. Prova: teste "a cópia para abrir sem internet
   sai com o modo e o percentual que o dono salvou".
4. Abrindo sem internet, o caixa usa a cópia e fica em Balcão com 12%. Prova: teste "no dia seguinte
   sem internet, o caixa abre em Balcão e cobra 12%".
5. Estabelecimento que nunca mexeu continua no padrão, Salão e 10%. Prova: teste "estabelecimento que
   nunca mexeu continua em Salão e 10%".
6. Toda chave que o app grava em `config` é pedida na abertura. Prova: testes de `config.test.js`
   ("inclui o modo do caixa e o percentual da taxa de serviço" e "toda chave que ... grava é lida de
   volta na abertura", para `ConfigProvider.jsx` e `CaixaProvider.jsx`).

## 6. Edge cases
- Valor torto salvo no banco (texto qualquer no modo, percentual negativo ou acima de 30%) cai no
  padrão por `modoPdvValido` e `percentualTaxaValido`, que já existiam; nada muda aqui.
- Chave ausente no banco: o estado fica no padrão (critério 5), e a cópia offline não leva a chave,
  então a abertura sem internet também fica no padrão.
- A guarda falha se não achar nenhuma gravação no arquivo lido, para não passar verde caso a forma de
  gravar mude e a expressão deixe de casar.

## 7. Aprovado sem ressalvas
Os 6 critérios em sim, lint sem erro, suíte verde.

## Resultado da review (2026-12-17)
6 de 6 critérios em sim. Os 6 testes que cobrem o defeito foram vistos falhando antes da correção pelo
motivo certo (a gravação chegava ao banco, a reabertura voltava a "salao" e 10, e a cópia offline saía
sem `modoPdv`) e passando depois; os 2 que cobrem o padrão passavam antes e continuam passando.
`npm run lint` sem erro; `npm test` 444 arquivos e 6173 testes, verde.

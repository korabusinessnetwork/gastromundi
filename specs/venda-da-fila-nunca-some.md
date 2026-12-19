# TD050: a venda paga da fila nunca some

## 1. Escopo
A venda fechada sem internet vai para a fila do aparelho (`src/lib/offline/fila.js`) e sobe quando a
internet volta (`src/app/useDrenoFilaOffline.js`). Até aqui, toda recusa do banco que não era de rede, nem
nota fiscal pendente, nem o desconto sem autorização da rodada 210, tirava a operação da fila de vez e só
deixava o registro da falha. Com a venda, isso jogava fora uma venda já paga. O que muda:

- **Mensalidade bloqueada: a fila para e guarda tudo** (decisão 1 do dono). Antes de mandar a primeira
  operação da passada, o reenvio pergunta ao banco `assinatura_atual_ativa()`, a mesma pergunta que as regras
  do banco fazem antes de cada leitura e gravação. Com o "não", nenhuma operação sai: vendas, comandas,
  lançamentos, baixas de estoque e notas ficam na fila, sem carimbo, e sobem sozinhas na primeira passada
  depois da regularização (o reenvio de cada minuto já existe). Se a pergunta não tiver resposta (a função não
  existe, outra falha), a fila segue como antes, e a recusa da mensalidade, reconhecida pelo que o banco diz,
  também para a fila. O indicador de envio diz "N registros guardados esperando a mensalidade ser
  regularizada".
- **Cargo que não grava venda logado: a venda espera quem grava** (decisão 2 do dono). Com o garçom logado,
  a venda, a baixa de estoque, a receita do Financeiro e a nota fiscal ficam na fila sem ir ao banco, nem
  descartadas nem carimbadas; as comandas, que o garçom grava, continuam subindo. Quando entra no aparelho
  alguém que grava (caixa, gerente ou admin), tudo sobe na ordem em que entrou, a venda antes da receita e da
  nota. O indicador diz "N registros guardados esperando o caixa, o gerente ou o admin entrar neste
  aparelho". A matriz de quem grava cada operação está na seção 4.
- **Qualquer outra recusa definitiva da venda paga: a venda fica guardada** (decisão 3 do dono), no aviso das
  vendas guardadas da rodada 210, com "O sistema recusou esta venda ao enviar, e ela ficou guardada aqui para
  não se perder." e o botão **Tentar de novo**, que libera a venda (e a receita e a nota que esperam por ela) e
  pede uma passada na hora. Recusada de novo, volta para a guarda e o aviso passa a dizer "O sistema recusou
  esta venda de novo. Anote a comanda e o total e fale com o suporte.", com o botão ainda lá. Ninguém descarta
  venda paga pela tela. O registro da falha vai ao suporte (`reportarFalha` e o evento
  `venda.gravacao.incompleta`) uma vez, quando a venda é guardada pela primeira vez, e não a cada tentativa.
- **O que espera não aparece como "enviando"**: o indicador de envio desconta o que está guardado (rodada
  210) e agora também o que espera a mensalidade ou quem grava. O que espera quem grava também não impede reler
  as comandas ao voltar para o app (nunca é comanda).

## 2. Fora de escopo
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). Nada do delivery foi editado nem precisou ser.
- A recusa definitiva de uma operação que **não é venda** e não é mensalidade nem cargo (uma comanda que o
  banco recusa por outro motivo, uma baixa de estoque recusada pelo caixa logado, um lançamento inválido):
  continua como antes, sai da fila com o registro da falha, e a baixa descartada continua gerando o alerta de
  estoque (`gerarAlertaBaixaFalhou`). Pedido da rodada.
- Abrir e fechar o caixa pela API gravando direto nas configurações (TD046), e o resto do que o dono deixou
  para o TD046.
- Sem migration: a pergunta `assinatura_atual_ativa()` já existe e já é liberada a `authenticated`
  (20260720), e a matriz de cargos é lida das regras e funções que já estão no banco.
- Atualizar o backlog, as notas de atualização e o histórico do loop: ficam com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 212. Item TD050 de `docs/09_BACKLOG/tech-debt.md`, achado na revisão da rodada 210 (o defeito já
  existia antes dela). Modelo: o destino "guardar" da rodada 210 (`specs/desconto-com-autorizacao.md`).
- Decisões do dono (2026-12-19): (1) com a mensalidade bloqueada, a fila para e guarda tudo, sobe sozinha
  quando regularizar, e um aviso simples diz quantos registros esperam; (2) com um cargo que não grava venda
  logado, a venda e o que depende dela esperam na fila até entrar alguém que grava venda, e o que o cargo grava
  continua subindo; (3) qualquer outra recusa definitiva da venda paga deixa a venda guardada com aviso e
  "Tentar de novo", ninguém descarta pela tela, e o suporte é avisado uma vez.
- **Medido no banco antes de escrever** (o banco dos cenários montado com todas as migrations, como produção,
  com o login de um caixa e de um garçom do estabelecimento A):
  - mensalidade vencida: `assinatura_atual_ativa()` devolve falso; `registrar_venda_completa` recusa com
    `42501 new row violates row-level security policy "vendas_assinatura_insert" for table "vendas"`; a
    comanda nova, com `"pending_assinatura_insert"`; o lançamento, com `"lancamentos_assinatura_insert"`;
    mas **a alteração (`UPDATE 0`) e a exclusão (`DELETE 0`) da comanda e o `gravar_itens_comanda` (devolve
    nulo) passam sem erro e sem gravar nada**, e `baixar_estoque` (roda como dono) **grava** a baixa. Por isso
    reconhecer só a recusa não bastava: a fila daria por enviadas as alterações de comanda que vinham antes da
    venda, e elas se perderiam. A pergunta antes da passada é o que garante "a fila para e guarda tudo".
  - garçom: a venda recusa com `42501 new row violates row-level security policy for table "vendas"` (a regra
    sem nome, porque é a permissiva que falha), o lançamento da mesma forma, a baixa de estoque com
    `P0001 Sem permissão para baixar estoque.`, e a comanda grava.
- **Vistos falhando antes da correção, pelo motivo certo**: no contexto (`AppContext.vendaDaFilaNuncaSome`),
  com o reenvio de antes, a mensalidade bloqueada deixou subir a baixa e a nota e descartou o resto
  ("expected [ 'baixa:4', 'nota' ] to deeply equal []"); sem a pergunta, a recusa da regra da mensalidade não
  parou nada ("expected [ 'registrar_venda_completa' ] to deeply equal [ 'assinatura_atual_ativa', …(1) ]");
  com o garçom, a venda foi descartada e a nota subiu antes dela ("expected [ 'nota', …(2) ] to deeply equal
  [ 'comanda-apagada:comanda-7', …(1) ]"); e a venda recusada saiu da fila ("expected [] to deeply equal [ [
  'insert_venda', …(1) ], …(2) ]"). Na fila, os 9 testes novos (sem o destino esperar, sem a parada da
  mensalidade, sem a conferência antes, sem a contagem). As regras puras não carregavam (o módulo não existia).
  No aviso, os 5 testes novos (não havia o "Tentar de novo"). No indicador, os 2 testes do aviso de espera (o
  indicador sumia sem nada saindo); os outros 2 descrevem o que continua.
- CLAUDE.md: tela não fala com o Supabase (a pergunta mora em `src/features/assinatura/dados/assinatura.js`),
  regras puras com teste (`src/features/caixa/regras/esperaDaFila.js`), segurança multi-estabelecimento (a
  op de outro estabelecimento continua sem sair, e o aviso e o liberar continuam só da sessão), sem travessão
  nem emoji no texto de tela.
- **Decisões tomadas aqui:**
  - **A mensalidade só pelo que o banco diz.** A pergunta devolve `false` (e só o `false` para a fila); a
    recusa é reconhecida pela regra RESTRICTIVE da mensalidade, pelo nome (`<tabela>_assinatura_<operação>`,
    com o código 42501), ou pela frase que as funções levantam (`RECUSA_DA_MENSALIDADE_NO_BANCO`). A recusa por
    cargo (a regra sem nome), as outras regras, P0001 e qualquer recusa desconhecida não param a fila.
  - **A pergunta roda uma vez por passada, e só quando há o que mandar.** Ela vem antes da primeira operação
    que iria ao banco; a passada que só tem guardadas, de outro estabelecimento ou esperando quem grava não
    pergunta nada. Com a mensalidade bloqueada, cada passada (a de cada minuto) faz uma pergunta e para. Sem
    internet na pergunta, a passada para como na rede. Sem resposta (a função não existe), segue como antes.
  - **O aviso da mensalidade vale para o estabelecimento em que foi visto.** O reenvio guarda de qual
    estabelecimento o banco disse "bloqueado"; quem entra de outro estabelecimento no mesmo aparelho não vê o
    aviso. A marca cai quando a pergunta diz "em dia" ou quando alguma operação sobe; sem internet ou sem nada a
    mandar, fica como estava.
  - **O cargo é o da sessão** (`currentUser.role`, o mesmo que o banco lê do token em `gastro_role`), lido na
    hora da passada. **Só com um dos quatro cargos conhecidos** (garçom, caixa, gerente, admin) a fila segura
    alguma operação pelo cargo: sem cargo na sessão, ou com um cargo que o sistema não tem, quem decide é o
    banco, e a venda que ele recusar fica guardada com o aviso. Assim um cadastro sem o campo nunca trava a fila.
  - **A receita e a nota de uma venda que espera esperam junto**, mesmo com um cargo que as gravaria (a matriz
    de hoje não tem esse cargo: quem grava receita grava venda; a ordem não depende disso). Pelo
    `dados.venda_id` da receita e pelo `vendaId` da nota, como o `vendaGuardadaDaOp` da rodada 210.
  - **O que espera não leva carimbo.** A operação que espera quem grava ou a mensalidade fica na fila como
    estava: não há nada a liberar, e ela sobe sozinha quando a condição muda. Só a venda guardada (recusada)
    leva o carimbo `retida`, como na rodada 210.
  - **A contagem das recusas fica na operação** (`guardadaVezes`), fora do carimbo, porque liberar apaga o
    carimbo. A primeira guarda vai ao suporte; as seguintes não. O aviso usa a contagem para mudar a frase.
  - **O suporte recebe a venda guardada por recusa e a conta que não fecha** (GMD02), uma vez; o desconto sem
    autorização (GMD01, o caso previsto da aba antiga) e a receita e a nota que esperam a venda não vão. Antes,
    o registro saía de dentro da gravação a cada tentativa; como a gravação é uma transação só, toda falha dela
    é da venda inteira, e o registro passou para o momento da guarda.
  - **"Tentar de novo" só para quem grava venda** (caixa, gerente e admin); com o garçom logado, o aviso diz
    "Para tentar de novo, entre neste aparelho com o usuário do caixa, do gerente ou do admin.", como o
    desconto da rodada 210 faz. O botão mostra "Enviando..." e não aceita outro toque durante a passada.
  - **O aviso da espera mora no indicador de envio**, no rodapé, no mesmo lugar onde a pessoa já vê "Enviando
    N pedidos guardados...": é o mesmo assunto (o que está na fila), uma linha só, sem botão, porque não há o
    que fazer no aparelho além do que a frase diz. Aparece com internet e com nada saindo; sem internet, vale a
    frase da internet. O ponto não pulsa (nada está acontecendo), e as cores vêm do tema (`--gm-surface`,
    `--gm-text`, `--gm-warn`).

**Por que é intuitivo.** Ninguém precisa aprender nada novo. O que espera aparece no mesmo indicador do rodapé
que já mostra o envio, numa frase que diz quantos registros e o que falta acontecer ("esperando a mensalidade
ser regularizada", "esperando o caixa, o gerente ou o admin entrar neste aparelho"), e some sozinho quando
sobe. A venda recusada aparece no aviso que o caixa já conhece, com o que aconteceu em português do balcão ("o
sistema recusou esta venda ao enviar, e ela ficou guardada aqui para não se perder") e um botão só, "Tentar de
novo"; se não passar, a frase muda para o próximo passo (anotar e falar com o suporte). Não existe botão de
descartar: a venda paga não some por engano.

## 4. Matriz de quem grava cada operação da fila
Conferida nas regras e funções do banco montado com todas as migrations (`pg_policies` e as funções), em
2026-12-19. "Todo cargo" é qualquer usuário logado do estabelecimento; o banco lê o cargo de `gastro_role` no
token. Toda tabela da operação tem também a regra RESTRICTIVE de isolamento por estabelecimento e as quatro da
mensalidade (`<tabela>_assinatura_select/insert/update/delete`).

| Operação da fila | O que grava no banco | Regra ou checagem | Garçom | Caixa | Gerente | Admin |
|---|---|---|---|---|---|---|
| `insert` (comanda nova) | upsert em `pending` | `pending_all_auth` | sim | sim | sim | sim |
| `update` (comanda) | update em `pending` | `pending_all_auth` | sim | sim | sim | sim |
| `update_itens` (itens da comanda) | `gravar_itens_comanda` (roda com o login de quem chama) | `pending_all_auth` | sim | sim | sim | sim |
| `delete` (comanda fechada) | delete em `pending` | `pending_all_auth` | sim | sim | sim | sim |
| `insert_venda` | `registrar_venda_completa` (login de quem chama) em `vendas`, `venda_itens`, `venda_pagamentos` | `vendas_all_caixa_up`, `venda_itens_all_caixa_up`, `venda_pagamentos_all_caixa_up` | não | sim | sim | sim |
| `rpc_baixar_estoque` | `baixar_estoque` (roda como dono) | confere `gastro_role` em caixa, gerente, admin (P0001 "Sem permissão para baixar estoque.") | não | sim | sim | sim |
| `rpc_baixar_estoque_subproduto` | `baixar_estoque_subproduto` (roda como dono) | a mesma checagem | não | sim | sim | sim |
| `insert_lancamento` | insert em `lancamentos` | `lancamentos_all_gerencia` (gerente e admin); `lancamentos_insert_venda_caixa` (caixa, só `origem = 'venda'`) | não | só o da venda | sim | sim |
| `emitir_nfce` | função de borda `emitir-nfce` e `nfce_emitidas` | `PAPEIS_FISCAL_EMISSAO` (admin, gerente, caixa, ativo) e `nfce_emitidas_insert` | não | sim | sim | sim |
| tipo desconhecido | nada (o reenvio descarta, como antes) | | não espera | | | |

Com a mensalidade bloqueada: as inserções em `pending`, `vendas` (e filhas) e `lancamentos` recusam com a regra
da mensalidade pelo nome; a alteração e a exclusão em `pending` e o `gravar_itens_comanda` passam sem gravar
nada; `baixar_estoque` e `baixar_estoque_subproduto`, que rodam como dono, gravam. Por isso a pergunta antes da
passada.

## 5. Arquivos afetados
- `src/lib/offline/fila.js` (os destinos esperar e mensalidade, a conferência antes da passada, a contagem
  `guardadaVezes` e `primeiraVez`)
- `src/features/caixa/regras/esperaDaFila.js` (novo: a matriz `cargoGravaOp`, `cargoGravaVenda`,
  `opEsperaQuemGrava`, `opNaoSobeAgora`, `recusaPelaMensalidade`, `resumoDaEspera`, `textoDaEspera`, o
  motivo `venda_recusada` e as frases do aviso)
- `src/features/assinatura/dados/assinatura.js` (`assinaturaAtivaNoBanco`)
- `src/app/useDrenoFilaOffline.js` (a pergunta, a espera pelo cargo, a parada da mensalidade, a guarda de
  toda outra recusa da venda, o registro da falha uma vez)
- `src/context/OfflineProvider.jsx` (`esperaDaFila` e `definirMensalidadeBloqueada`)
- `src/app/CoordenacaoDaCarga.jsx` (o indicador com o aviso da espera, a releitura das comandas)
- `src/components/shared/IndicadorRede.jsx` e `.css` (o aviso da espera)
- `src/features/caixa/desktop/VendaGuardada.jsx`, `src/features/caixa/hooks/useVendaGuardada.js` ("Tentar de
  novo") e `src/features/caixa/regras/descontoNoBanco.js` (`tentativas` na venda guardada)
- `src/test/mockApp.jsx` (padrão novo do contexto)
- Testes novos: `src/features/caixa/regras/esperaDaFila.test.js`,
  `src/context/AppContext.vendaDaFilaNuncaSome.test.jsx`, `src/components/shared/IndicadorRede.test.jsx`.
  Acrescentados: `src/lib/offline/fila.test.js`, `src/features/caixa/desktop/AvisoVendasGuardadas.test.jsx`,
  `src/features/caixa/regras/descontoNoBanco.test.js`. Mudado: `AppContext.vendaGuardadaNaFila.test.jsx` (o
  teste "outra recusa do banco continua tirando a venda da fila, como antes" descrevia o defeito e virou "outra
  recusa do banco guarda a venda com o Tentar de novo"); os dublês do `drenarFila` em
  `useDrenoFilaOffline.periodico.test.jsx` e `useDrenoFilaOffline.sessao.test.jsx` passaram a devolver o
  resultado inteiro.

## 6. Critérios de aceite
1. Com a mensalidade bloqueada, nada da fila vai ao banco (nem a alteração de comanda, que o banco aceitaria
   sem gravar, nem a baixa de estoque, que ele gravaria), nada é descartado nem carimbado, e nada vai ao
   suporte. Prova: `AppContext.vendaDaFilaNuncaSome.test.jsx`, "a fila para e guarda tudo, sem gravar nada em
   silêncio, e sobe sozinha na passada seguinte à regularização" (sete operações, zero gravações, só a
   pergunta).
2. O indicador diz quantos registros esperam a mensalidade, e nada aparece como "enviando". Prova: o mesmo
   teste ("7 registros guardados esperando a mensalidade ser regularizada"); `IndicadorRede.test.jsx`.
3. Com a mensalidade bloqueada, cada passada de minuto faz uma pergunta e para; regularizada, a passada
   seguinte sobe tudo, na ordem da fila, sem ninguém tocar, e o aviso some. Prova: o mesmo teste (o reenvio de
   cada minuto com o relógio falso).
4. Sem resposta da pergunta, a recusa da regra da mensalidade para a fila e guarda a venda e a receita, sem
   descartar e sem carimbo; regularizada, sobem. Prova: "sem a resposta da pergunta, a recusa da regra da
   mensalidade para a fila e guarda a venda, sem descartar"; `fila.test.js`, "a recusa da mensalidade para a
   passada e mantém a op e as seguintes".
5. A mensalidade é reconhecida só pelo que o banco diz: a regra pelo nome, em qualquer tabela e operação, ou a
   frase das funções; a recusa por cargo, a de isolamento, outro código e a rede não. Prova:
   `esperaDaFila.test.js`, "recusaPelaMensalidade, só pelo que o banco diz".
6. A pergunta roda uma vez por passada, antes da primeira operação que vai ao banco, e não roda quando não há
   nada a mandar; sem internet para a passada; com outra falha, a fila segue. Prova: `fila.test.js`,
   "conferirAntes roda uma vez...", "sem nada para mandar ao banco ... não confere nada", "conferirAntes
   dizendo mensalidade", "conferirAntes sem rede...", "conferirAntes com outra falha...".
7. Com o garçom logado, as comandas sobem; a venda, a baixa, a receita e a nota ficam na fila sem ir ao banco,
   sem carimbo, sem alerta de estoque e sem registro de falha, nem quando a rede pisca. Prova: "as comandas
   sobem; a venda, a baixa, a receita e a nota esperam sem ir ao banco; o caixa entra e elas sobem, a venda
   primeiro".
8. Quando a caixa entra, tudo sobe na ordem, a venda antes da baixa, da receita e da nota, e o indicador some.
   Prova: o mesmo teste.
9. O indicador diz quantos registros esperam alguém do caixa entrar. Prova: o mesmo teste ("4 registros
   guardados esperando o caixa, o gerente ou o admin entrar neste aparelho"); `esperaDaFila.test.js`, "o
   texto do aviso diz quantos registros esperam e o quê".
10. A matriz de quem grava é a do banco (seção 4). Prova: `esperaDaFila.test.js`, "cargoGravaOp, a matriz do
    banco".
11. A receita e a nota de uma venda que espera esperam junto, mesmo com um cargo que as gravaria. Prova:
    `esperaDaFila.test.js`, "a receita e a nota de uma venda que espera esperam junto...".
12. Sem cargo conhecido na sessão, a fila não segura nada pelo cargo. Prova: `esperaDaFila.test.js`, "cargo
    desconhecido ou ausente não segura nada"; `useDrenoFilaOffline.nfce.test.jsx` (sessão sem cargo, a nota
    da cortesia sai na primeira passada, como antes).
13. Outra recusa definitiva da venda paga deixa a venda guardada com o motivo `venda_recusada`, e a receita e a
    nota esperam com ela; o aviso mostra a venda, a frase e o "Tentar de novo"; nada disso conta como
    "enviando". Prova: "a venda fica guardada com o aviso e o Tentar de novo, a receita e a nota esperam com
    ela, e o suporte é avisado uma vez"; `AppContext.vendaGuardadaNaFila.test.jsx`, "outra recusa do banco
    guarda a venda com o Tentar de novo".
14. O suporte é avisado uma vez, quando a venda é guardada, com o código da recusa e o id da venda, e o evento
    `venda.gravacao.incompleta` sai uma vez; nem a rede piscando nem o "Tentar de novo" recusado de novo avisam
    outra vez. Prova: o mesmo teste; `fila.test.js`, "conta quantas vezes a op foi guardada e diz se é a
    primeira".
15. "Tentar de novo" libera a venda e pede a passada na hora; recusada de novo, a frase muda para anotar e falar
    com o suporte, e o botão continua; aceita, a venda sobe e a receita e a nota atrás dela, e o aviso some.
    Prova: o mesmo teste; `AvisoVendasGuardadas.test.jsx`, "Tentar de novo libera a venda e pede o envio na
    hora" e "recusada de novo, diz para anotar e falar com o suporte".
16. Ninguém descarta venda paga pela tela, e o botão não aceita dois toques. Prova: `AvisoVendasGuardadas.test.jsx`,
    "diz que o sistema recusou e oferece Tentar de novo, sem campo de senha e sem descartar" e "enquanto envia,
    o botão diz Enviando e não aceita outro toque".
17. Com o garçom logado, a venda recusada diz quem precisa entrar, sem o botão. Prova:
    `AvisoVendasGuardadas.test.jsx`, "com o garçom logado, diz quem precisa entrar, sem o botão".
18. O que já existia continua: o isolamento por estabelecimento (op de outro estabelecimento não sai, o aviso e
    o liberar só da sessão), o desconto sem autorização com o aviso e a senha, a venda já registrada que sai da
    guarda, a nota pendente que insiste sem travar, a trava entre abas, o reenvio periódico, e o alerta de baixa
    descartada para as recusas que continuam descartando. Prova: a suíte inteira verde, em especial
    `AppContext.vendaGuardadaNaFila.test.jsx`, `fila.test.js` ("pula e PRESERVA ops de outro tenant", "op que
    pede para ficar", "drenarFila, op guardada"), `useDrenoFilaOffline.periodico.test.jsx`,
    `AppContext.offlinePontaAPonta.test.jsx` e `AppContext.estoqueIdempotencia.test.jsx`.

## 7. Edge cases
- **Mensalidade bloqueada e garçom logado ao mesmo tempo**: o que o garçom não grava espera sem ir ao banco; se
  houver comanda na fila, a pergunta roda antes dela, o banco diz "bloqueado", e o indicador passa a falar da
  mensalidade (ela vale para tudo). Sem comanda na fila, a pergunta nem roda, e o indicador fala do caixa.
- **A mensalidade bloqueia no meio da passada** (a pergunta disse "em dia" um instante antes): a primeira
  inserção recusada pela regra para a fila. Uma alteração de comanda que tenha passado nesse instante, antes da
  recusa, é aceita sem gravar (resíduo).
- **Regularizada a mensalidade por outro aparelho**: a próxima passada (no máximo um minuto) sobe tudo; a marca
  do aviso cai na mesma passada.
- **Outro estabelecimento entra no aparelho** depois do bloqueio: não vê o aviso da mensalidade do primeiro; a
  fila do primeiro continua dele, sem sair.
- **Recarregar a página com a mensalidade bloqueada**: a marca começa limpa; a primeira passada (depois da carga)
  pergunta de novo e o aviso volta.
- **Sem internet**: o indicador mostra a frase da internet, descontando o que espera; o aviso da espera volta
  quando a internet volta e nada está saindo.
- **Venda guardada pela recusa e a mensalidade bloqueada**: "Tentar de novo" libera a venda, a passada para na
  pergunta, e a venda passa a esperar a mensalidade (sai do aviso das guardadas e entra na contagem do
  indicador); regularizada, sobe sozinha. Se for recusada de novo, volta para a guarda sem novo aviso ao suporte.
- **Garçom logado com uma venda recusada no aviso**: sem o botão; o aviso diz quem precisa entrar.
- **Servidor fora do ar com uma resposta que não parece rede** (um 503, por exemplo): a venda fica guardada com
  "Tentar de novo" em vez de ser descartada; as operações que não são venda continuam descartando (fora de
  escopo).
- **Sessão expirada que não renova**: a pergunta falha sem ser rede, a fila segue, e a venda recusada fica
  guardada (antes, descartada).
- **Venda guardada antes desta versão** (pelo desconto ou pela conta, sem a contagem): o aviso a mostra como
  antes; se, liberada, o banco a recusar por outro motivo, ela é guardada como recusada e o suporte é avisado
  uma vez (é a primeira guarda contada).
- **Uma venda já guardada pelo desconto (rodada 210)** com o garçom logado: continua no aviso pedindo para
  entrar com quem autoriza; a receita e a nota dela esperam com ela.

## 8. Ordem segura de publicação
Sem migration: é só o deploy do app. O app novo funciona com o banco de hoje (a pergunta existe desde a
20260720 e é liberada a `authenticated`); se ela não existir, a fila segue como antes e reconhece a recusa.
Como na rodada 210, **a aba que ficou na versão velha continua descartando** o que o banco recusa, e pode
descartar também o que a aba nova deixou esperando no mesmo aparelho (a fila é uma só para as abas do
aparelho, e o código velho não conhece a espera). O passo de atualizar cada aba de cada caixa (seção 7 do
`specs/desconto-com-autorizacao.md`, passo 2) vale aqui também; nada no banco depende disso.

## Resultado do build (2026-12-19)
18 de 18 critérios em sim. Vistos falhando antes da correção, pelo motivo certo (seção 3). No meio do build, o
teste da nota da cortesia (`useDrenoFilaOffline.nfce.test.jsx`, com uma sessão sem cargo) caiu porque a regra
segurava a nota sem cargo conhecido: era um falso positivo real, e a regra passou a segurar só com um dos quatro
cargos conhecidos (seção 3). Os dublês do `drenarFila` nos testes do reenvio periódico e da sessão devolviam só
`falhas`, e passaram a devolver o resultado inteiro.

Testes novos: 40 (9 na fila, 17 nas regras da espera, 5 no aviso, 4 no contexto, 4 no indicador e 1 nas
regras do desconto); 1 teste mudado (descrevia o defeito). `npm run lint` sem erro; `npm test` verde; `npm
run build` limpo; sem migration, sem cenário de banco novo. Nada do delivery foi editado.

## Resíduos e pendências (registrados, fora deste item)
- **A janela entre a pergunta e a gravação**: se a mensalidade bloquear depois da pergunta e antes de uma
  alteração ou exclusão de comanda da mesma passada, o banco a aceita sem gravar e ela sai da fila. A janela é
  de uma passada (segundos); fechar de vez pede que a alteração da comanda diga quantas linhas gravou e que zero
  linhas não conte como enviada, o que muda o reenvio das comandas (outra comanda apagada por outro aparelho
  também dá zero linhas).
- **A baixa de estoque com a mensalidade bloqueada**: `baixar_estoque` roda como dono e grava mesmo com o
  estabelecimento bloqueado. A fila não a manda (para na pergunta), mas a função continua aceitando pela API.
  Igualar ao resto pede migration (a função conferir `assinatura_atual_ativa()`), decisão do dono.
- **Recusas definitivas de operações que não são venda** (comanda, baixa, lançamento, nota recusada de vez)
  continuam saindo da fila com o registro da falha, como antes (pedido da rodada). A baixa descartada continua
  gerando o alerta de estoque.
- **Lançamento que não é de venda na fila com o caixa logado** espera o gerente ou o admin, e o indicador diz
  "esperando o caixa, o gerente ou o admin entrar neste aparelho", com o caixa já logado. Nenhum caminho do app
  enfileira lançamento que não seja de venda hoje (só o fechamento da comanda, com `origem = 'venda'`), então o
  caso é teórico.
- **A aba velha** descarta o que o banco recusa e o que a aba nova deixou esperando (seção 8), como na rodada
  210.
- **Vendas guardadas por uma queda do servidor** (respostas que não parecem rede) pedem um "Tentar de novo" por
  venda. Se o caso aparecer, um botão para tentar todas de uma vez fica como pendência.

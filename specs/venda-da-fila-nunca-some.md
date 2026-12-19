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
  `venda.gravacao.incompleta`) uma vez por motivo, na primeira guarda daquele motivo, e não a cada tentativa
  (ajuste 1 da revisão: a guarda do desconto não conta como recusa da venda).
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
    aviso. A marca cai quando a pergunta diz "em dia", quando alguma operação sobe, quando muda quem está logado
    ou o estabelecimento da sessão, e quando a passada não perguntou nada e há operação esperando o cargo (ajuste
    1 da revisão: aí o indicador fala do cargo); sem internet, sem resposta ou sem nada a mandar, fica como
    estava.
  - **O cargo é o que o banco lê**, o `app_metadata.gastro_role` do token do Supabase guardado no navegador
    (ajuste 1 da revisão). O token é um só para todas as abas (o do último login, no `localStorage`), e o
    cadastro da aba (`currentUser.role`, no `sessionStorage`) é de uma aba só, então os dois podem divergir; o
    do token vale, e o da aba é a reserva quando o token não diz. Lido a cada operação da passada. Serve só
    para decidir esperar: quem autoriza continua sendo o banco. **Só com um dos quatro cargos conhecidos** (garçom, caixa, gerente, admin) a fila segura
    alguma operação pelo cargo: sem cargo na sessão, ou com um cargo que o sistema não tem, quem decide é o
    banco, e a venda que ele recusar fica guardada com o aviso. Assim um cadastro sem o campo nunca trava a fila.
    **Correção do ajuste 2 da revisão:** "o banco decide" vale para o cargo, não para o estabelecimento. O banco
    grava no estabelecimento do token (`tenant_id` é `DEFAULT tenant_atual_id()` em `vendas`, nas filhas e em
    `lancamentos`, e nem `registrar_venda_completa` nem o lançamento mandam o estabelecimento), então o token de
    outro estabelecimento, guardado por outra aba da mesma origem, gravaria a venda de A no caixa de B. Por isso
    a fila só sai quando o token guardado é do estabelecimento da sessão, e o cargo do token só vale nesse caso
    e quando é um dos quatro conhecidos; senão, vale o da aba (seção 10).
  - **A receita e a nota de uma venda que espera esperam junto**, mesmo com um cargo que as gravaria (a matriz
    de hoje não tem esse cargo: quem grava receita grava venda; a ordem não depende disso). Pelo
    `dados.venda_id` da receita e pelo `vendaId` da nota, como o `vendaGuardadaDaOp` da rodada 210.
  - **O que espera não leva carimbo.** A operação que espera quem grava ou a mensalidade fica na fila como
    estava: não há nada a liberar, e ela sobe sozinha quando a condição muda. Só a venda guardada (recusada)
    leva o carimbo `retida`, como na rodada 210.
  - **A contagem das recusas fica na operação, por motivo** (`guardadaPorMotivo`, ajuste 1 da revisão), fora
    do carimbo, porque liberar apaga o carimbo. A primeira guarda de cada motivo que vai ao suporte avisa; as
    seguintes do mesmo motivo não. O aviso usa a contagem do motivo de agora para mudar a frase, então "de novo"
    só aparece na segunda recusa `venda_recusada`, e a guarda do desconto (GMD01) não conta.
  - **O suporte recebe a venda guardada por recusa e a conta que não fecha** (GMD02), uma vez por motivo; o desconto sem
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
  por motivo `guardadaPorMotivo`, que no ajuste 1 substituiu a `guardadaVezes`, e `primeiraVez`; no ajuste 1
  também o `continuar`, o `sessaoAcabou`, o `conferiu` e o `recusaDaExcecao`)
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
- Ajuste 1 da revisão: `src/features/caixa/desktop/AvisoVendasGuardadas.jsx` (o cabeçalho só com o fato),
  `src/utils/session.js` (`lerCargoDoTokenLocal`) e, de novo, a fila, as regras da espera
  (`cargoQueOBancoLe`, `pendenciasDaSessao`, `marcaDaMensalidadeDepoisDaPassada`), as regras do desconto
  (`AUTORIZAR_COM_A_SENHA`, a contagem por motivo e a venda sem os dados no aviso), o reenvio, o
  `OfflineProvider` (`pendenciasDaSessao`, a marca que cai na troca de sessão), a coordenação e o
  `VendaGuardada.jsx`. Testes acrescentados nos mesmos arquivos da rodada (seção 9).
- Ajuste 2 da revisão: `src/utils/session.js` (`tokenLocalDoEstabelecimento` e `lerCargoDoTokenLocal(tenant)`),
  o reenvio (`temSessaoParaDrenar` e `continuar`), as regras da espera (`cargoQueOBancoLe` só com os quatro
  cargos, `resumoDaVendaSemDados`, `VENDA_SEM_DADOS_NO_AVISO`), a fila (o que não é operação fica de fora), o
  `OfflineProvider` (`cargoDaSessao` no contexto), a coordenação, o `VendaGuardada.jsx` e o
  `src/test/mockApp.jsx` (`cargoDaSessao` segue o cargo da aba por padrão). Seção 10.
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
    outra vez. Prova: o mesmo teste; `fila.test.js`, "conta por motivo quantas vezes a op foi guardada e diz se
    é a primeira daquele motivo".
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
  mensalidade (ela vale para tudo). Sem comanda na fila, a pergunta nem roda, e o indicador fala do caixa,
  mesmo que a mensalidade tenha sido vista bloqueada antes neste aparelho: a marca cai na troca de login e na
  passada que não perguntou nada e tem operação esperando o cargo (ajuste 1 da revisão). Quando o caixa entra,
  a pergunta roda e, se ainda estiver bloqueada, o indicador volta a falar da mensalidade.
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
  uma vez (é a primeira guarda contada desse motivo).
- **Venda guardada pelo desconto, autorizada, e recusada por outro motivo** (ajuste 1 da revisão): é a primeira
  recusa `venda_recusada`; o suporte é avisado uma vez e o aviso diz "O sistema recusou esta venda ao
  enviar...". Só a segunda recusa desse motivo diz "de novo".
- **A caixa sai no meio da passada** (o botão Sair, a inatividade, o fim do turno; ajuste 1 da revisão): a
  passada para antes da operação seguinte, sem carimbo e sem descarte; a que já subiu sai da fila, e o resto
  sobe no próximo login do mesmo estabelecimento. A recusa que chega depois que a sessão acabou também não
  carimba nem descarta.
- **Operação ruim na fila** (a venda sem os dados, outra que faça o reenvio quebrar; ajuste 1 da revisão): a
  venda fica guardada no aviso, sem comanda e sem total, com "Tentar de novo", e o suporte é avisado uma vez;
  outra operação tem o destino de hoje (sai com o registro da falha). O que vem depois continua subindo.
- **Operação de outro estabelecimento ou sem carimbo no aparelho** (ajuste 1 da revisão): não conta no
  "Enviando" nem esconde o aviso da espera desta sessão.
- **Uma venda já guardada pelo desconto (rodada 210)** com o garçom logado: continua no aviso pedindo para
  entrar com quem autoriza; a receita e a nota dela esperam com ela.
- **O token guardado é de outro estabelecimento** (outra aba da mesma origem, como o apex, um IP ou um preview,
  entrou em B; ajuste 2 da revisão): a fila de A não sai por nenhuma aba de A, nem do garçom nem do caixa, sem
  carimbo e sem descarte. Se o token muda no meio da passada, ela para antes da operação seguinte. Tudo sobe
  quando o token volta a ser de A (alguém de A entra de novo neste aparelho). O cargo do token de B não vale para
  a aba de A: a espera, o indicador, a releitura das comandas e o aviso usam o cargo da aba.
- **O token guardado não tem estabelecimento** (alguém entrou no Console na mesma origem, cargo `plataforma`;
  ajuste 2 da revisão): como o de outro estabelecimento, a fila não sai, e a venda espera em vez de ir ao banco
  para ser recusada e virar chamado no suporte.
- **Aba do caixa e token do garçom do mesmo estabelecimento, com uma venda recusada no aviso** (ajuste 2 da
  revisão): o aviso diz quem precisa entrar, sem o "Tentar de novo", porque a fila a faria esperar o caixa.
- **Uma entrada que não é operação na fila** (um `null`, um número; ajuste 2 da revisão): a fila nem a lista, e
  o que vem depois sobe. Ela some na próxima gravação da fila; não havia nada nela para perder.

## 8. Ordem segura de publicação
Sem migration: é só o deploy do app. O app novo funciona com o banco de hoje (a pergunta existe desde a
20260720 e é liberada a `authenticated`); se ela não existir, a fila segue como antes e reconhece a recusa.
Como na rodada 210, **a aba que ficou na versão velha continua descartando** o que o banco recusa, e pode
descartar também o que a aba nova deixou esperando no mesmo aparelho (a fila é uma só para as abas do
aparelho, e o código velho não conhece a espera). Além disso, a aba velha não conhece o motivo novo
`venda_recusada`: a venda guardada pela aba nova com esse motivo aparece no aviso da aba velha com a frase da
conta que não fecha (GMD02, "O total desta venda não fecha com a conta..."), sem o "Tentar de novo" (ajuste 1
da revisão). Nada se perde (a venda continua guardada, e a aba nova mostra a frase certa), mas a frase engana.
Por isso o passo de atualizar cada aba de cada caixa (seção 7 do `specs/desconto-com-autorizacao.md`, passo 2)
vale aqui também, logo depois do deploy e antes do próximo fechamento sem internet; nada no banco depende disso.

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
  210, e mostra a venda guardada com o motivo novo `venda_recusada` com a frase da conta que não fecha, sem o
  "Tentar de novo" (ajuste 1 da revisão). Resolve atualizar as abas depois do deploy (seção 8).
- **A venda sem os dados** (fila corrompida ou editada à mão) fica guardada no aviso, e o suporte é avisado uma
  vez. Desde o ajuste 2 da revisão, ela aparece como "Venda sem os dados, guardada em 19/12 às 14:32", com
  "Os dados desta venda não ficaram guardados neste aparelho, e ela não pode ser enviada. Fale com o suporte." e
  sem o "Tentar de novo" (não há o que mandar). Ela continua no aviso até o suporte tirá-la do aparelho:
  descartá-la pela tela continua proibido (decisão 3 do dono).
- **A aba de A com o token de outro estabelecimento** (ajuste 2 da revisão): a fila não sai, mas a aba do caixa
  continua mostrando "Enviando N pedidos guardados..." até o token voltar a ser de A, porque não há frase para
  esse caso. É a parte visível de um furo mais largo, anterior à rodada: com o token de B guardado, toda leitura
  da aba de A também vai com ele. Fechar pede sessão por aba ou reagir ao login de outra aba (o supabase-js avisa,
  e o `SessaoProvider` só escuta a saída), decisão de autenticação, fora deste item.
- **O cargo do token lido na tela** (ajuste 2 da revisão): o indicador e o aviso releem o token a cada desenho do
  provedor, e a troca do token por outra aba não pede desenho. A tela pode mostrar o cargo anterior até o próximo
  desenho (a próxima passada, uma venda, a rede); a fila lê o token a cada operação e nunca decide pelo velho.
- **Vendas guardadas por uma queda do servidor** (respostas que não parecem rede) pedem um "Tentar de novo" por
  venda. Se o caso aparecer, um botão para tentar todas de uma vez fica como pendência.

## 9. Ajuste 1 da revisão (2026-12-19)
A revisão e a revisão de segurança da rodada confirmaram oito pontos, cada um com sonda reproduzida. Todos foram
reproduzidos aqui por um teste que falhou antes da correção, pelo motivo certo.

1. **Contagem por motivo** (P-02 e A-01 da revisão de segurança). `guardadaVezes` contava toda guarda, inclusive
   a do desconto (GMD01). A venda guardada pelo desconto, autorizada e recusada por outro motivo virava
   `venda_recusada` com a contagem 2: o suporte nunca sabia, e o aviso já dizia "de novo" na primeira recusa
   desse tipo. Agora a op guarda `guardadaPorMotivo` (quantas guardas de cada motivo); `primeiraVez` é a
   primeira daquele motivo; o suporte é avisado uma vez por motivo que vai ao suporte (`venda_recusada` e
   `conta_nao_fecha`); e o aviso usa a contagem do motivo de agora.
2. **A marca da mensalidade velha** (P-03 e menor 3). A marca só caía com o "em dia" ou com uma op que subisse;
   com a troca de login (a caixa sai, o garçom entra) e só operações esperando o cargo, a pergunta não rodava e
   o indicador seguia dizendo "esperando a mensalidade" com a mensalidade paga. Agora a marca cai quando muda a
   chave da sessão (quem está logado ou o estabelecimento) e quando a passada não perguntou nada e há op
   esperando o cargo (`marcaDaMensalidadeDepoisDaPassada`); a passada que terminou com outra sessão não mexe
   na marca.
3. **O cabeçalho do aviso** (A-02). O parágrafo fixo mandava chamar um gerente ou admin, contradizendo o
   "Tentar de novo" e o "entre com o usuário do caixa". O cabeçalho diz só o fato ("O dinheiro já foi recebido,
   mas a venda ainda não entrou no caixa."); a venda com desconto diz, nela mesma, "Para autorizar, um gerente
   ou admin digita a senha aqui.", e as outras já diziam o que fazer.
4. **Sair no meio da passada** (P-01; já existia antes da rodada). A passada conferia a sessão só no começo; se
   a caixa saía no meio, o resto da fila ia ao banco sem login: a receita da venda que acabou de subir era
   descartada (no fiado, a dívida do cliente sumia) e a venda seguinte ficava recusada. Agora o `drenarFila`
   recebe `continuar()`, conferido antes da pergunta, antes de cada op que vai ao banco e de novo quando a op
   volta recusada (a mesma sessão desta aba, o mesmo estabelecimento e o token ainda guardado), e para ali, sem
   carimbo e sem descarte (`sessaoAcabou`).
5. **Op ruim trava a fila** (menor 1). A venda com `payload.data` nulo fazia o reenvio lançar, a exceção escapava
   antes do `removerPorUid`, e o que já tinha subido subia de novo a cada passada. Agora o reenvio da venda sem
   os dados devolve a recusa guardada (sem ir ao banco), e o `drenarFila` envolve o `executar` num try/catch: a
   exceção vira a recusa daquela op pelo `recusaDaExcecao` (a venda fica guardada com o aviso; as outras têm o
   destino de hoje; a mensagem de rede continua sendo rede). Resposta sem forma também é recusa. O aviso mostra
   a venda sem os dados como "Venda sem comanda", sem total.
6. **Op de outro estabelecimento esconde o aviso** (menor 4). Ela entrava na conta do "Enviando" sem nunca sair
   nesta sessão. Agora o indicador conta só o que é do estabelecimento da sessão e não está guardado
   (`pendenciasDaSessao`), e a cópia da fila que o provedor usa é relida também ao enfileirar.
7. **O cargo do token** (menor 5). A espera usava o cargo da aba; o banco decide pelo do token. Agora a fila, o
   indicador e a releitura das comandas usam `cargoQueOBancoLe(lerCargoDoTokenLocal(), currentUser.role)`.
   **Corrigido no ajuste 2 da revisão:** confiar no cargo do token sem conferir de qual estabelecimento ele é
   abriu o caminho da aba do garçom de A, com o token de um caixa de B, mandar a venda de A para o caixa de B
   (o caminho da aba do caixa de A já existia). Agora a fila só sai com o token do estabelecimento da sessão, e o
   cargo do token só vale nesse caso (seção 10).
8. **A aba velha** (menor 6, só documento): seção 8 e resíduos.

### Critérios novos
19. A guarda do desconto não conta como recusa da venda: guardada pelo GMD01, autorizada e recusada por outro
    motivo, a venda vai ao suporte uma vez (`reportarFalha` e `venda.gravacao.incompleta`) e o aviso diz "ao
    enviar"; só a segunda recusa `venda_recusada` diz "de novo", sem novo aviso ao suporte. Prova:
    `AppContext.vendaDaFilaNuncaSome.test.jsx`, "a venda guardada pelo desconto, autorizada e recusada por outro
    motivo, vai ao suporte uma vez e não diz de novo"; `fila.test.js`, "a guarda do desconto não conta como a
    primeira recusa de outro motivo" e "conta por motivo..."; `descontoNoBanco.test.js`, "diz quantas vezes o
    banco já recusou a venda guardada pelo motivo de agora".
20. A marca da mensalidade cai na troca de login, e o indicador diz que falta o caixa quando só há o que o cargo
    logado não grava. Prova: "a caixa sai e o garçom entra: a marca da mensalidade cai, e o indicador diz que
    falta o caixa"; `esperaDaFila.test.js`, "marcaDaMensalidadeDepoisDaPassada".
21. O cabeçalho do aviso diz só o fato, e o que fazer fica em cada venda. Prova:
    `AvisoVendasGuardadas.test.jsx`, "com a venda recusada, o cabeçalho não manda chamar ninguém" e "a venda com
    desconto diz, nela mesma, que um gerente ou admin digita a senha".
22. A caixa que sai no meio da passada não perde nada: o que subiu sai da fila, o resto fica sem carimbo e sem
    descarte, nada vai ao suporte, e tudo sobe em ordem quando ela volta. Prova: "a caixa sai no meio da passada:
    nada é descartado nem carimbado, e tudo sobe quando ela volta" (fila `[venda, receita, venda, receita]`);
    `fila.test.js`, "drenarFila, a sessão que acaba no meio da passada" (cinco testes).
23. Uma op ruim nunca trava a fila: a venda sem os dados fica guardada com o aviso e o suporte é avisado uma
    vez, o que vem depois sobe, e o que subiu não sobe de novo. Prova: "a venda sem os dados não trava a fila:
    fica guardada com o aviso, e o que vem depois sobe uma vez"; `fila.test.js`, "drenarFila, op que faz o
    executar lançar" (quatro testes); `descontoNoBanco.test.js`, "mostra a venda guardada sem os dados, sem
    comanda e sem total"; `AvisoVendasGuardadas.test.jsx`, "a venda guardada sem os dados aparece sem total,
    com o Tentar de novo".
24. A op de outro estabelecimento ou sem carimbo não aparece como "Enviando" nem esconde o aviso da espera.
    Prova: "a op de outro estabelecimento não aparece como enviando nem esconde o aviso da espera";
    `esperaDaFila.test.js`, "pendenciasDaSessao".
25. A espera segue o cargo do token, com o da aba de reserva: com a aba da caixa e o token do garçom, a venda
    espera sem ir ao banco. Prova: "a aba é da caixa, mas o token guardado é do garçom: a venda espera, sem ir
    ao banco"; `esperaDaFila.test.js`, "cargoQueOBancoLe".
26. A aba velha está registrada na ordem de publicação e nos resíduos. Prova: seção 8 e "Resíduos e
    pendências".

### Resultado do ajuste 1
8 de 8 pontos corrigidos; critérios 1 a 26 em sim. Vistos falhando antes, pelo motivo certo: na fila, 12 testes
(sem o `continuar`, a exceção escapando, a contagem única); nas regras, 8 (as funções novas não existiam, a
contagem não era do motivo, a venda sem os dados ficava fora do aviso); no aviso, 3 (o cabeçalho mandava chamar
o gerente, a venda sem os dados não aparecia); no contexto, 6, rodados contra o código da rodada: o item 1
mostrou "recusou esta venda de novo" na primeira recusa desse tipo, o item 2 manteve "esperando a mensalidade
ser regularizada" com o garçom logado, o item 4 descartou a receita da primeira venda e carimbou a segunda
(`venda_recusada`), o item 5 estourou `TypeError: Cannot read properties of null (reading 'id')` sem subir a
comanda de depois, o item 6 mostrou "Enviando 1 pedido guardado..." e o item 7 mandou a venda ao banco.

Testes novos: 26 (10 na fila, 6 nas regras da espera, 1 nas regras do desconto, 3 no aviso e 6 no contexto).
Testes mudados: 4, porque descreviam o que o ajuste mudou: o formato do resultado do `drenarFila` (ganhou
`conferiu` e `sessaoAcabou`), a contagem por motivo no lugar de `guardadaVezes` (na fila e nas regras do
desconto), e a venda guardada sem os dados, que saiu da lista do que o aviso deixa de fora. `npm run lint` sem
erro; `npm test` verde (523 arquivos, 7410 testes); `npm run build` limpo; sem migration, sem cenário de banco
novo. Nada do delivery foi editado.


## 10. Ajuste 2 da revisão (2026-12-19)
O revisor independente pediu um ponto obrigatório e quatro menores. Os cinco foram confirmados no código e
reproduzidos aqui por um teste que falhou antes da correção, pelo motivo certo. Nenhum foi recusado.

1. **O token de outro estabelecimento** (importante). O token do Supabase guardado no navegador é um só para as
   abas da mesma origem (o do último login), e a gravação vai com ele. O banco grava no estabelecimento do token:
   `vendas`, `venda_itens`, `venda_pagamentos` e `lancamentos` têm `tenant_id DEFAULT tenant_atual_id()`
   (20260724), e nem `registrar_venda_completa` (20270110) nem `criarLancamento` mandam o estabelecimento. O
   reenvio conferia só se havia token. Com a aba do caixa de A e o token de B, a venda de A já ia para o caixa de
   B antes da rodada; o ajuste 1, ao usar o cargo do token, estendeu isso à aba do garçom de A com o token de um
   caixa de B. Agora `temSessaoParaDrenar()` e `continuar()` exigem `tokenLocalDoEstabelecimento(tenant)`, o
   estabelecimento do token guardado igual ao da sessão: com o token de outro estabelecimento, ou sem
   estabelecimento, a passada nem começa, ou para antes da operação seguinte, sem carimbo e sem descarte, como na
   saída da caixa. E `lerCargoDoTokenLocal(tenant)` devolve o cargo só quando o token é do estabelecimento pedido,
   usado no reenvio, no `OfflineProvider` e na `CoordenacaoDaCarga`; sem o estabelecimento, devolve null.
2. **O cargo que a fila não conhece** (menor). `cargoQueOBancoLe` punha qualquer cargo do token por cima do da
   aba; com o `plataforma` de quem entrou no Console, a aba do garçom ficava "sem cargo conhecido" e a venda ia
   ao banco, era recusada e virava chamado no suporte. Agora só vale o cargo do token que é um dos quatro; senão,
   o da aba. Com o item 1, esse token (sem estabelecimento) nem deixa a passada rodar.
3. **O aviso e a fila com o mesmo cargo** (menor). O `VendaGuardada` decidia pelo cargo da aba, e a fila pelo do
   token: com a aba do caixa e o token do garçom, o aviso oferecia o "Tentar de novo" e, no clique, a venda ia
   esperar o caixa, com a caixa logada. O `OfflineProvider` expõe o `cargoDaSessao` que já calculava, e o aviso o
   usa para o "Tentar de novo" e para o campo da senha do desconto.
4. **Uma entrada nula trava a fila** (menor, anterior à rodada). Com a fila `[null, update]`, o `drenarFila`
   lançava `TypeError: Cannot read properties of null (reading 'retida')` fora do try/catch, a cada passada, e a
   comanda nunca subia. Agora o `ler()` da fila deixa de fora o que não é objeto (lista, tamanho, remover e
   atualizar ficam seguros juntos), e o `drenarFila` pula o que não é operação, para quem lhe passa outra fila.
   A hidratação (`mesclarPorUid`) continua guardando a entrada; a fila não a lê, e ela some na próxima gravação.
5. **A venda sem os dados no aviso** (menor). Aparecia como "Venda sem comanda", que no balcão é a venda de
   balcão, e na segunda recusa mandava anotar a comanda e o total, que ela não tem. Agora diz "Venda sem os
   dados, guardada em 19/12 às 14:32" (o dia e a hora em que entrou na fila, no fuso do estabelecimento, para o
   suporte achá-la) e "Os dados desta venda não ficaram guardados neste aparelho, e ela não pode ser enviada.
   Fale com o suporte.".

**Decisões tomadas aqui:**
- **A venda sem os dados não tem o "Tentar de novo".** O revisor pediu a frase; o botão saiu junto porque não
  há o que mandar, e um botão que nunca resolve é a instrução que o operador não consegue seguir. Nada é
  descartado pela tela (decisão 3 do dono continua de pé); ela fica no aviso até o suporte cuidar dela.
- **O que não é operação sai na leitura da fila**, e não com aviso: um `null` não carrega venda, comanda nem
  dinheiro. Objeto sem tipo continua indo ao reenvio, que o descarta como tipo desconhecido, como antes.
- **O token conferido é o guardado no navegador**, o mesmo que o supabase-js usa na gravação, e não o do login
  da aba: é ele que decide em que estabelecimento a venda entra.
- **Os testes do reenvio** (`useDrenoFilaOffline.sessao`, `.periodico` e `.nfce`) usavam o estabelecimento "t1"
  com o token de teste de outro estabelecimento, ou um token sem estabelecimento ("tok-teste"). Passaram a usar o
  estabelecimento do token de teste, como o `SessaoProvider` faz (o estabelecimento da sessão sai do token).
- **O `mockApp` dá o `cargoDaSessao` igual ao cargo da aba** quando o teste não diz outro, como o provedor faz
  sem token com cargo.

**Por que continua intuitivo.** Nada de novo para aprender. Com o token de outro estabelecimento, nada se perde
nem entra no caixa errado; tudo sobe quando alguém do estabelecimento entra de novo. O aviso das vendas
guardadas mostra o botão só para quem a fila deixa enviar, então o toque nunca leva a uma frase que contradiz
quem está logado. E a venda sem os dados diz o que é, quando foi guardada e o único passo possível, falar com o
suporte, em vez de pedir comanda e total que ela não tem.

### Critérios novos
27. Com o token guardado de outro estabelecimento, nada da fila de A vai ao banco, na aba do garçom e na do
    caixa, sem carimbo e sem descarte. Prova: `AppContext.vendaDaFilaNuncaSome.test.jsx`, "a aba do garçom de A
    com o token de um caixa de B: nada vai ao banco..." e "a aba do caixa de A com o token de B: nada vai ao
    banco..."; `useDrenoFilaOffline.sessao.test.jsx`, "com o token de outro estabelecimento, não manda a fila";
    `session.test.js`, "tokenLocalDoEstabelecimento só diz sim para o estabelecimento do token".
28. O token trocado para outro estabelecimento no meio da passada a faz parar; com o de A de volta, o resto
    sobe. Prova: "o token trocado para B no meio da passada a faz parar..."; `useDrenoFilaOffline.sessao.test.jsx`,
    "o token trocado por outro estabelecimento no meio da passada a faz parar".
29. Com o token sem estabelecimento (cargo `plataforma`), a fila não sai e a venda do garçom espera, sem ir ao
    suporte. Prova: "a aba do garçom com o token de quem entrou no Console..."; `useDrenoFilaOffline.sessao.test.jsx`,
    "com o token sem estabelecimento (quem entrou no Console), não manda a fila"; `esperaDaFila.test.js`, "o cargo
    do token que a fila não conhece não vale: fica o da aba".
30. O cargo do token só vale com o estabelecimento da sessão. Prova: `session.test.js`, "lerCargoDoTokenLocal
    devolve o cargo só quando o token é do estabelecimento pedido" e "sem token, com token ilegível ou sem
    estabelecimento (o Console), diz não".
31. O aviso das vendas guardadas usa o mesmo cargo da fila. Prova: "a aba do caixa com o token do garçom: a venda
    recusada diz quem precisa entrar, sem o Tentar de novo"; `AvisoVendasGuardadas.test.jsx`, "AvisoVendasGuardadas,
    o cargo é o mesmo da fila" (dois testes).
32. Uma entrada que não é operação não trava a fila. Prova: `fila.test.js`, "com a fila [null, update], a comanda
    sobe e a passada não lança" e "a fila não lista nem conta o que não é operação, e remover e atualizar não
    quebram".
33. A venda sem os dados diz o que é e quando foi guardada, manda falar com o suporte, sem "Venda sem comanda",
    sem anotar comanda e total e sem o "Tentar de novo". Prova: `AvisoVendasGuardadas.test.jsx`, "a venda guardada
    sem os dados diz o que ela é e quando foi guardada, e manda falar com o suporte"; `esperaDaFila.test.js`,
    "resumoDaVendaSemDados" (três testes); "a venda sem os dados não trava a fila..." no contexto.

### Resultado do ajuste 2
5 de 5 pontos corrigidos; critérios 1 a 33 em sim. Vistos falhando antes, pelo motivo certo, 21 testes: na
sessão, 3 (a função nova não existia; `lerCargoDoTokenLocal("loja-a")` devolveu o "caixa" do token de B); nas
regras da espera, 4 ("expected 'plataforma' to be 'garcom'"; a frase e o resumo não existiam); na fila, 2
(`TypeError: Cannot read properties of null (reading 'retida')`; a fila contou 5 entradas em vez de 1); no
reenvio, 3 (a fila foi mandada 3 vezes com o token de outro estabelecimento e com o sem estabelecimento, e o
`continuar()` disse sim depois da troca); no aviso, 3 (o "Tentar de novo" e o campo da senha apareceram com o
token do garçom; a venda sem os dados dizia "Venda sem comanda"); no contexto, 6: a aba do garçom de A com o
token do caixa de B chamou `assinatura_atual_ativa` e `registrar_venda_completa` (a sonda do revisor), a do caixa
de A também, a troca no meio da passada mandou a receita ("expected [ 'venda:venda-paga', …(1) ] to deeply equal
[ 'venda:venda-paga' ]"), o token `plataforma` mandou a venda ao banco, a aba do caixa com o token do garçom
mostrou o "Tentar de novo", e a venda sem os dados mostrou "Venda sem comanda".

Testes novos: 19 (3 na sessão, 4 nas regras da espera, 2 na fila, 3 no reenvio, 2 no aviso e 5 no contexto).
Testes mudados: 2, porque descreviam o que o revisor apontou (a venda sem os dados como "Venda sem comanda" e
com o "Tentar de novo", no aviso e no contexto). Dublês ajustados em 3 arquivos do reenvio (o estabelecimento da
sessão passou a ser o do token de teste). `npm run lint` sem erro; `npm test` verde (523 arquivos, 7429 testes);
`npm run build` limpo; sem migration, sem cenário de banco novo. Nada do delivery foi editado.

## 11. Integração da rodada (2026-12-19)
A revisão do ajuste 2 aprovou com três pontos menores, todos do mesmo caso: o login guardado neste navegador
(um só para todas as abas da mesma origem) é de outro estabelecimento, ou não há login guardado. Desde o
ajuste 2 a fila não envia nada nesse caso. Dois pontos eram de tela e foram corrigidos na integração; o
terceiro fica no backlog.

- **O indicador ficava em "Enviando" para sempre** (corrigido). A espera ganhou o motivo `login`
  (`MOTIVO_ESPERA_LOGIN` em `esperaDaFila.js`), que vem antes da mensalidade e do cargo: sem o login do
  estabelecimento da sessão no navegador, tudo o que é da sessão e não está guardado espera, e o indicador
  diz "N registros guardados esperando alguém deste estabelecimento entrar de novo neste aparelho". O
  `OfflineProvider` calcula `loginDaSessao` com `tokenLocalDoEstabelecimento` e o expõe no contexto.
- **O aviso oferecia ações que a fila não faria** (corrigido). Sem o login do estabelecimento, a venda
  guardada não mostra o "Tentar de novo" nem o campo da senha (a senha iria com o login do outro
  estabelecimento) e diz "Para enviar, entre de novo neste aparelho com o seu usuário.".
- **A janela entre a conferência e a gravação** (resíduo, TD051). O `continuar()` confere o login antes de
  cada operação, mas o supabase-js lê o token do armazenamento dentro da própria chamada: se outra aba
  gravar o login de outro estabelecimento exatamente nesse intervalo, aquela operação vai com ele e sai da
  fila deste. O banco não confere o estabelecimento da operação (`tenant_id` nasce de `tenant_atual_id()`, e
  a `registrar_venda_completa` e o lançamento não o recebem). Fechar de vez é o banco receber o
  estabelecimento da operação e recusar quando ele difere do login, o que é migration (TD051).

**Critérios novos**
27. Sem o login do estabelecimento da sessão no navegador, o indicador conta como espera tudo o que é da
    sessão e não está guardado, com a frase do login, antes da mensalidade e do cargo. Prova:
    `esperaDaFila.test.js`, "sem o login do estabelecimento no navegador, tudo da sessão espera o login, antes
    da mensalidade e do cargo".
28. Sem o login do estabelecimento, o aviso das vendas guardadas não oferece "Tentar de novo" nem o campo da
    senha e diz para entrar de novo. Prova: `AvisoVendasGuardadas.test.jsx`, "sem o login do estabelecimento
    neste navegador" (2 testes).

Vistos falhando antes, pelo motivo certo, com as regras, o provedor e o aviso do ajuste 2: os 3 testes novos.

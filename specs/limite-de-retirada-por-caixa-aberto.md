# TD047: o limite de retirada do caixa vale para a soma das retiradas sem senha do caixa aberto

## 1. Escopo
A janela Movimentar dinheiro do caixa (barra lateral do computador, "Retirar / Colocar Dinheiro") continua
com os dois botões grandes, o dinheiro na gaveta em destaque, o campo só da senha e o botão que explica por
que ainda não dá para confirmar. O que muda:

- **O limite de retirada vale para a soma, não para cada retirada.** O limite do estabelecimento
  (`limite_sangria`, padrão R$ 200,00) passa a olhar a soma das retiradas **sem senha** desde a abertura do
  caixa. A retirada que, somada a elas, passa do limite pede a senha de um gerente ou admin. Antes, o caixa
  fazia quantas retiradas abaixo do limite quisesse, sem senha.
- **No banco**, a `registrar_movimento_caixa` (migration `20270214_limite_de_retirada_por_caixa_aberto.sql`)
  é a da 20270210 linha a linha, com quatro mudanças: (a) uma retirada por vez no estabelecimento; (b) a soma
  das retiradas sem quem autorizou da sessão do caixa aberto (sem sessão válida na config, as das últimas 24
  horas); (c) a senha pedida pela soma; (d) a recusa `senha_necessaria` diz também `ja_retirado`. O
  ajuste 1 da revisão (seção 8) acrescentou: a sessão só vale como data com fuso, a recusa manda em
  `limite` o que ainda cabe sem senha e o limite inteiro em `limite_total`, e a gerência sem senha grava
  sempre o próprio nome.
- **Na janela**, uma linha simples diz quanto já saiu sem senha neste caixa e o limite ("Já saíram
  R$ 150,00 sem senha neste caixa, o limite é R$ 200,00."), no lugar onde o quadro da senha aparece. Quando
  a soma com esta passa do limite, a linha dá lugar ao quadro da senha, com a mesma frase e "Esta retirada
  precisa da senha de um gerente ou admin.". A conta é feita com os movimentos deste caixa aberto que o app
  já tem.
- **Quando o banco acha mais** (outro aparelho retirou), a recusa dele abre o quadro da senha com o número
  dele, anunciado como alerta e com o foco no campo da senha, mesmo que a conta da janela não pedisse.

Por que a tela continua intuitiva: a pessoa vê, antes de digitar o valor, quanto já saiu sem senha e qual
é o limite, então a senha pedida não é surpresa. A frase fica sempre no mesmo lugar (a linha vira o quadro
da senha), em português do balcão, sem número técnico, e a recusa do banco aparece uma vez só, no quadro
onde o olho já está, sem repetir a mesma frase embaixo do campo.

## 2. Fora de escopo
- **TD046** (decisão do dono): abrir e fechar o caixa continuam gravando direto na config. Pela API, o
  caixa ainda grava uma sessão nova (o caixa reaberto) e começa a soma do zero. Fica registrado como resíduo.
- **TD045**: a gerência sem senha no banco (o pagamento de entregador) continua passando sem senha; o
  ajuste 1 só fixou que ela grava sempre o próprio nome (seção 8).
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). O pagamento de entregador (`FechamentoEntregadores.jsx`) não
  foi editado.
- A janela de retirada do celular: não existe (a sangria é só no computador).
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com o dono e
  com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 211. Item TD047 de `docs/09_BACKLOG/tech-debt.md`, achado na revisão de segurança da rodada 208
  (resíduo "o limite vale por retirada, não pela soma da sessão" de `specs/sangria-com-autorizacao.md`).
- Confirmado antes da correção, no banco montado pelos cenários com a migration fora (a função vigente da
  20270210): o cenário 105 caiu em "FALHOU: 1. a de 80, que somada à primeira passa do limite, pede a senha
  (o defeito: antes passava sem senha)". A caixa tirou 150 e depois 80, sem senha, com o limite em 200.
- **Decisões do dono (2026-12-19):**
  1. Entram na soma só as retiradas **sem senha**: as sangrias da sessão sem quem autorizou. A retirada
     autorizada pela senha do gerente não gasta o limite. Exemplo do dono: limite 200; tira 150 sem senha; a
     de 60 pede senha (150 + 60 > 200); depois dela, uma de 30 ainda passa sem senha (150 + 30 <= 200).
  2. A soma vale **por caixa aberto**: da abertura ao fechamento (a sessão, config `sessao_aberta_em`, que
     cada movimento guarda na coluna `sessao_aberta_em`). Abrir o caixa de novo começa do zero.
  3. Reabrir pela API e zerar a soma fica para o TD046.
- Regras que continuam (rodada 208): gerente e admin também digitam a senha na janela; a janela pede só a
  senha e o banco registra o dono; no banco, a gerência sem senha passa com o próprio nome em
  `autorizado_por` (pagamento de entregador, TD045), sempre desde o ajuste 1, e por isso não entra na
  soma; só "caixa fechado" é
  recusado no banco além do limite; o suprimento não pede senha e não desconta da soma.
- CLAUDE.md: tela não fala com o Supabase, regras puras com teste (`src/features/caixa/regras`), segurança
  multi-estabelecimento (tudo recortado por `tenant_atual_id()`, trava por estabelecimento), migration
  idempotente que termina avisando o vigia, sem travessão nem emoji no texto de tela.
- **Decisões tomadas aqui:**
  - **A trava: `pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0))`**, e não
    `FOR UPDATE` na linha `caixa_aberto` da config. A trava da transação some sozinha no fim (gravação ou
    erro), não depende de linha nenhuma existir e é o molde das travas do delivery (20270207) e do login
    (20270208). O `FOR UPDATE` na config também serializaria, mas seguraria a gravação da config pelo app
    (abrir, fechar, fundo) enquanto a senha é conferida, e misturaria este item com o TD046. A chave é do
    estabelecimento: a loja B não espera a trava da loja A.
  - **Onde a trava e a soma entram:** só na retirada (`IF p_tipo = 'sangria'`), depois de ler o caixa
    aberto, a sessão e o limite, e antes da decisão da senha. As recusas de antes (cargo, cadastro,
    mensalidade, tipo, valor, motivo, caixa fechado) não seguram a trava, e a senha continua por último. A
    soma é lida depois da trava: em READ COMMITTED cada comando lê o banco de novo, então a segunda
    retirada, solta a trava, já vê a primeira gravada.
  - **"Sem senha" é `autorizado_por` vazio** (`NULLIF(btrim(m.autorizado_por), '') IS NULL`), no banco e
    no app: nulo ou em branco. O app e a função só gravam nulo ou um nome, mas o servidor e o dono do banco
    gravam direto; em branco não quer dizer que alguém autorizou, então conta. É um pouco mais estrito que
    "nulo".
  - **Sem sessão válida na config** (sem a chave, outro tipo, fora do formato de data com fuso ou data
    ilegível; o formato é do ajuste 1), as retiradas sem senha das últimas 24 horas, de qualquer sessão. Mais estrito, e o caixa não zera a soma apagando a chave (a regra
    `config_write_caixa_sessao` deixa o caixa apagar a chave pela API; o cenário prova). A retirada sem
    sessão continua gravada sem sessão, como antes.
  - **A frase da recusa do banco (`mensagem`) ficou a mesma** ("Retirada acima do limite precisa da senha
    de um gerente ou admin."). O app não mostra essa frase (monta a dele com o limite e o já retirado), e
    mudar a mensagem não estava na lista de mudanças; quem lê pela API tem `ja_retirado`.
  - **A soma no app usa os movimentos deste caixa aberto que o app já tem**, pelo mesmo recorte da gaveta e
    do fechamento (`movimentosDaSessao` com `inicioSessao(sessaoAbertaEm)`, por `created_at` desde a
    abertura), e não pela coluna `sessao_aberta_em`, que a lista do app não carrega. Quando os dois recortes
    divergem (relógio do aparelho, movimento de outro aparelho que a lista não tem), vale o banco: a recusa
    dele abre o campo da senha com o número dele.
  - **A recusa do banco vira o aviso do quadro da senha, com `role="alert"`**, e não um segundo texto
    embaixo do campo (antes, o mesmo texto aparecia duas vezes). O quadro fica aberto pela recusa até mudar o
    valor ou o tipo; aí a conta é refeita com o limite e o já retirado do banco.
  - **A frase**: `fraseDoJaRetirado` ("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00.")
    e `senhaNecessaria(limite, jaRetirado)` (a mesma frase mais "Esta retirada precisa da senha de um
    gerente ou admin."). Sem nada retirado, ou sem o número do banco (20270210), a frase de antes ("Retirada
    acima de R$ 200,00 precisa da senha de um gerente ou admin.").
  - **A comparação do app é a do banco**: `round2(esta + jaRetirado) > limite`, o mesmo "maior que" de
    sempre; somar exatamente o limite passa.
  - **Cenário 101 ajustado** para a regra nova, sem mudar o que cada conferência prova: no bloco 2 o limite
    é R$ 1.000,00 para as quatro retiradas caberem na soma (o "exatamente no limite" passou para o 105); no
    bloco 3 a recusa exata ganhou `"ja_retirado": 0`; no bloco 7 cada limite é conferido numa sessão
    própria. O resto do 101 (99 conferências) roda contra a função nova sem mudança.

## 4. Arquivos afetados
- `supabase/migrations/20270214_limite_de_retirada_por_caixa_aberto.sql` (nova)
- `supabase/schema.sql` (nota em `caixa_movimentos`)
- `scripts/cenarios-banco/105-limite-de-retirada-por-caixa-aberto.sql` (novo), `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova) e `scripts/cenarios-banco/101-sangria-com-autorizacao.sql` (blocos 2, 3 e 7)
- `src/features/caixa/regras/caixaMovimentos.js` (`totalRetiradoSemSenha`, `exigeAutorizacao` com
  `jaRetirado`, `fraseDoJaRetirado`)
- `src/features/caixa/regras/movimentoNoBanco.js` (`senhaNecessaria(limite, jaRetirado)`)
- `src/context/CaixaProvider.jsx` (a recusa traz `jaRetirado` quando o banco manda)
- `src/features/caixa/desktop/MovimentoCaixaModal.jsx` e `.css` (prop `retiradoSemSenha`, a linha do já
  retirado, a senha pela soma, a recusa do banco no quadro da senha)
- `src/pages/desktop/DesktopLayout.jsx` (soma do caixa aberto para a janela)
- `docs/03_REGRAS_DE_NEGOCIO/CAIXA.md` (a regra do limite pela soma)
- Testes novos: `src/lib/limiteDeRetiradaPorCaixaAbertoSqlGuard.test.js` e novos casos em
  `caixaMovimentos.test.js`, `movimentoNoBanco.test.js`, `MovimentoCaixaModal.test.jsx`,
  `AppContext.movimentoCaixa.test.jsx` e `DesktopLayout.test.jsx`.

## 5. Critérios de aceite
1. Várias retiradas sem senha abaixo do limite não somam acima dele: a que passa da soma pede a senha.
   Prova: bloco 1 do cenário 105 ("1. a de 80, que somada à primeira passa do limite, pede a senha (o
   defeito: antes passava sem senha)"), visto falhando com a migration fora.
2. Somar exatamente o limite passa sem senha; um centavo a mais pede. Prova: "1. a de 50 passa..." e "1.
   depois dela, nem um centavo sai sem senha" no 105; "somando exatamente o limite não pede, um centavo a
   mais pede" em `caixaMovimentos.test.js`.
3. A retirada autorizada pela senha não gasta o limite (150, 60 com senha, 30 sem senha). Prova: bloco 2 do
   105; "o exemplo do dono..." nas regras e na janela.
4. A gerência sem senha grava com o próprio nome e não entra na soma, abaixo ou acima do limite (mudado
   pelo ajuste 1; antes, abaixo da soma gravava sem quem autorizou e contava). Prova: os dois blocos 3 do
   105 e o critério 22.
5. Outra sessão (caixa reaberto) e outro estabelecimento não entram na soma, e o caixa fechado continua
   recusado antes dela. Prova: bloco 4 do 105.
6. O suprimento não pede senha e não desconta da soma. Prova: bloco 5 do 105; "o reforço de troco não
   desconta da soma..." nas regras; "no reforço de troco a linha some..." na janela.
7. Sem sessão válida, vale a soma das últimas 24 horas (sem as de 25 horas, as autorizadas e as de outra
   loja), a sessão ilegível é o mesmo, e apagar a chave pela API não zera a soma. Prova: os dois blocos 6
   do 105.
8. A recusa devolve o que ainda cabe sem senha (`limite`, desde o ajuste 1), o limite do estabelecimento
   (`limite_total`) e quanto já saiu sem senha, e não grava nem gasta tentativa; senha em branco é o mesmo
   que sem senha. Prova: bloco 7 do 105 (e a recusa exata do bloco 1); bloco 3 do 101 com
   `"limite_total": 200, "ja_retirado": 0`.
9. A senha errada pela soma devolve a recusa da senha, conta a falha e não grava; a certa grava o dono.
   Prova: bloco 8 do 105.
10. Duas retiradas ao mesmo tempo no mesmo estabelecimento passam uma de cada vez: a segunda espera a
    primeira, vê a soma com ela e pede a senha; sem a trava, as duas passavam (a corrida existe); a loja B
    não espera a trava da loja A. Prova: bloco 9 do 105, com duas e três conexões do banco (dblink).
11. A função é a da 20270210 linha a linha, com só a trava, a soma, a decisão pela soma e a recusa nova, e
    as mudanças do ajuste 1 (a sessão com fuso e a gerência sempre com o próprio nome); mesma assinatura,
    mesmas permissões, nenhuma regra, tabela, gatilho ou permissão de tabela nova, e o aviso ao vigia.
    Prova: `limiteDeRetiradaPorCaixaAbertoSqlGuard.test.js` (18 testes; 18 mutantes da soma e da recusa, 7
    da sessão e da gerência, 2 de ordem e 5 fora da lista, cada um pego).
12. A migration aplica duas vezes sem erro. Prova: "ok: a migration 20270214_limite_de_retirada_por_caixa_aberto
    aplica de novo sem erro" no `rodar.sh`.
13. A janela mostra quanto já saiu sem senha neste caixa e o limite, só na retirada e só quando já saiu
    algo; a soma é a do caixa aberto, sem as autorizadas, sem o reforço de troco e sem as de antes da
    abertura. Prova: "mostra quanto já saiu...", "sem retirada sem senha neste caixa, não mostra a linha" e
    "no reforço de troco a linha some..." na janela; "a janela recebe quanto já saiu sem senha nesta
    sessão..." no `DesktopLayout.test.jsx`; `totalRetiradoSemSenha` nas regras.
14. A janela pede a senha quando a soma com esta passa do limite, com a frase do já retirado, e manda a
    senha junto do movimento; abaixo, manda sem senha. Prova: "o exemplo do dono: com 150 já retirados, a de
    60 pede a senha e a de 30 passa sem senha" e "a senha pedida pela soma vai para o banco junto do
    movimento".
15. A recusa do banco abre o quadro da senha com o já retirado dele, como alerta e sem repetir a frase,
    mesmo que a conta da janela não pedisse; mudar o valor refaz a conta com o número do banco; a senha
    errada depois fica no campo. Prova: os quatro testes da janela a partir de "o banco achou mais retiradas
    sem senha..."; o teste do limite menor do banco (rodada 208) continua passando.
16. O app lê o `ja_retirado` do banco e, com o banco ainda na 20270210 (sem ele), não inventa um número.
    Prova: "TD047: a recusa pela soma do caixa aberto traz o já retirado do banco..." e a conferência a mais
    em "sem senha acima do limite do banco..." no contexto.
17. O pagamento de entregador continua funcionando sem editar o delivery. Prova: bloco 3 do 105; bloco 4 e
    12 do 101 contra a função nova; os testes do pagamento de entregador no contexto, sem mudança.
18. As frases novas não têm travessão nem emoji. Prova: "não tem travessão" nas regras, a frase nova em
    "nenhuma frase de tela tem travessão" do `movimentoNoBanco.test.js`, "os recados do banco não têm
    travessão nem emoji" na guarda; `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.
19. As regras da rodada 208 continuam valendo contra a função nova. Prova: o cenário 101 inteiro (99
    conferências) com os ajustes da seção 3, e `sangriaComAutorizacaoSqlGuard.test.js` sem mudança.

## 6. Edge cases
- **Outro aparelho retirou** depois que a janela abriu (a lista do app não recebe os movimentos dos outros
  aparelhos ao vivo): a janela não pede a senha, o banco soma e devolve `senha_necessaria` com o número
  dele, e a janela abre o quadro da senha com "Já saíram ... sem senha neste caixa".
- **Relógio do aparelho adiantado ou atrasado**: o app recorta pelo `created_at` (hora do servidor) desde a
  abertura (hora do aparelho) e o banco pela coluna da sessão. Se o app contar menos, o banco pede a senha;
  se contar mais, a janela pede a senha à toa, e a senha dada é conferida e gravada como quem autorizou.
- **Sem sessão na config** (só pela API ou config torta): o app conta desde a meia-noite (o recorte da
  gaveta) e o banco as últimas 24 horas; vale o banco.
- **Mais de 200 movimentos no caixa aberto**: a lista do app tem os 200 mais recentes, e a conta da janela
  pode sair menor; vale o banco.
- **Limite baixado em outro aparelho, abaixo do que já saiu**: a frase diz, por exemplo, "Já saíram
  R$ 250,00 sem senha neste caixa, o limite é R$ 200,00.", e qualquer retirada pede a senha.
- **Pagamento de entregador**: grava sempre com o nome do gerente ou admin logado, abaixo ou acima do
  limite, e nunca entra na soma da caixa (ajuste 1; antes, abaixo da soma gravava sem quem autorizou e
  gastava o limite da caixa, dependendo da ordem). No comprovante e no sucesso da janela, a retirada da
  gerência sem senha aparece como "Autorizada por" ela mesma.
- **Gerente e admin na janela**: digitam a senha quando a soma passa do limite, como o caixa (rodada 208).
  Abaixo, a janela não pede senha e o banco grava o nome de quem está logado como quem autorizou.
- **Relógio do aparelho que abre o caixa adiantado**: a sessão com data no futuro vale (o banco não exige a
  data no passado); uma data futura fixa não zera a soma.
- **Caixa aberto há dias**: a soma vale pelo caixa aberto inteiro, até fechar.
- **Retirada repetida depois de uma resposta perdida** (Wi-Fi instável): grava outra, como antes desta
  rodada, e agora ela entra na soma; a repetição pode pedir a senha.
- **Espera na trava**: com a senha, a conferência (bcrypt) roda com a trava presa; outra retirada do mesmo
  estabelecimento espera essa fração de segundo. O reforço de troco não trava.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** O app novo funciona com o banco na 20270210: a janela pede a senha pela soma,
   e o banco confere e grava a senha que vier (a senha que chega é sempre conferida, revisão de segurança da
   rodada 208). Até a migration, a soma só vale na janela; pela API vale a regra de cada retirada.
   **Efeito da transição (revisão de segurança, A-1):** com o banco ainda na 20270210, a retirada da gerência
   sem senha abaixo do limite (o pagamento de entregador) grava sem quem autorizou, e o app novo a soma no
   "já saíram sem senha" da caixa; depois da migration, essas linhas da sessão que estiver aberta continuam
   somando também no banco. É mais estrito (não burla o limite) e a senha do gerente resolve, mas num turno
   de delivery a caixa pode precisar da senha depois de alguns pagamentos. Some no próximo caixa aberto
   depois da migration. Por isso, o passo 3 vem logo depois do passo 2, de preferência com o caixa fechado.
2. **Cada caixa na versão nova**, em cada aba aberta: recarregar a página (é o que faz o aparelho procurar
   a versão nova; recarregar sozinho não troca a versão), esperar o aviso "Versão nova do sistema pronta" e
   tocar em Atualizar; depois recarregar mais uma vez, com internet, e conferir que o aviso não volta. Se o
   aviso não aparecer em meio minuto, a aba já está na versão nova (o mesmo passo da rodada 210).
3. **Depois, a migration** `20270214_limite_de_retirada_por_caixa_aberto.sql` no SQL Editor, logo depois do
   passo 2 e, de preferência, com o caixa fechado.
4. **O que a aba velha (aberta antes do deploy) faz com o banco novo**, conferido com a janela da `main`
   contra a recusa nova (sonda do ajuste 1, seção 8): a aba velha grava o `limite` da recusa como o limite
   e refaz a conta. Como, desde o ajuste 1, esse `limite` é o que ainda cabe sem senha, a retirada que
   sozinha cabe no limite mas cuja soma passa **abre o campo da senha** ("Retirada acima de R$ 50,00
   precisa da senha de um gerente ou admin"), e com a senha grava. A única que ainda trava sem aviso é a
   retirada de exatamente R$ 0,01 com o limite já todo gasto (o `limite` mínimo é um centavo, e a aba velha
   compara com "maior que"); recarregar resolve. Gerente e admin numa aba velha não travam: a aba não manda
   senha, e o banco grava o próprio nome deles (TD045).

## Resultado do build (2026-12-19)
19 de 19 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 105, com a
migration fora, "FALHOU: 1. a de 80, que somada à primeira passa do limite, pede a senha (o defeito: antes
passava sem senha)"; a guarda nova, 14 de 14 (a migration não existia); nas regras, `totalRetiradoSemSenha`
e `fraseDoJaRetirado` não existiam e `exigeAutorizacao` ignorava o já retirado; na frase, `senhaNecessaria`
não dizia o já retirado; na janela, 7 de 9 (sem a linha, sem a senha pela soma, sem abrir o quadro pela
recusa do banco); no contexto, o `jaRetirado` não vinha; no layout, a janela não recebia a soma. Com a
migration nova, o 101 caiu em três pontos que dependiam da regra de cada retirada (blocos 2, 3 e 7),
ajustados como na seção 3. Testes novos: 38 (14 na guarda, 13 nas regras, 9 na janela, 1 no contexto e 1 no
layout); 53 conferências no cenário 105. `npm run lint` sem erro; `npm test` 520 arquivos e 7337 testes,
verde; `npm run build` limpo; `npm run cenarios-banco` 1111 conferências, 0 falhas, com a migration nova
aplicando duas vezes. Migration nova: `20270214_limite_de_retirada_por_caixa_aberto.sql`, ainda não aplicada
no Supabase.

## Resíduos (registrados, fora deste item)
- **TD046, reabrir pela API zera a soma** (decisão do dono): abrir e fechar o caixa gravam direto na config,
  e a caixa pode gravar uma sessão nova pela API e começar a soma do zero sem fechar o caixa. Apagar a chave
  não zera (cai nas últimas 24 horas), gravar "now", "today", "infinity" ou uma data sem fuso também não
  (desde o ajuste 1, a sessão fora do formato é nula e cai nas últimas 24 horas), mas gravar outra data
  válida com fuso zera, e gravar uma data nova a cada retirada zera a cada vez. Fechar: abrir e fechar o
  caixa por função do banco, e a sessão sair da regra de escrita do caixa.
- **TD045, a gerência sem senha no banco**: continua passando sem senha, sempre com o próprio nome (desde
  o ajuste 1, também abaixo do limite), e por isso nunca gasta o limite da caixa. A gerência retira pela
  API ou numa aba velha acima da soma sem digitar senha; o rastro é o nome dela.
- **A aba velha travada sem aviso** (seção 7): desde o ajuste 1, só na retirada de exatamente R$ 0,01 com o
  limite já todo gasto. Some quando todos os aparelhos estiverem na versão nova.
- **A conta da janela é uma estimativa**: o recorte do app (relógio do aparelho, 200 movimentos recentes,
  sem os de outros aparelhos ao vivo) pode diferir do banco; vale o banco, que abre o campo da senha.
- **O pagamento de entregador na transição** (revisão de segurança, A-1, baixa, confirmada): até a migration,
  e no caixa que estiver aberto quando ela for aplicada, a retirada da gerência sem senha abaixo do limite
  conta na soma da caixa (seção 7, item 1). Some no próximo caixa aberto depois da migration.
- **Repetir depois de uma resposta perdida grava de novo** (sem chave de idempotência no movimento), como
  antes, e agora soma.

## 8. Ajuste 1 da revisão (2026-12-19)
A revisão independente aprovou a rodada com cinco pontos menores. Os cinco foram conferidos no código antes
da correção e corrigidos na migration, ainda não aplicada (editada no lugar), no app e nos documentos.

1. **A sessão "now" zerava a soma (segurança).** A caixa grava a config `sessao_aberta_em` (regra
   `config_write_caixa_sessao`). A string "now" passava no `::timestamptz` e virava o `now()` de cada
   transação: cada retirada numa sessão própria, e a soma sempre zero com uma gravação só (o revisor provou
   150, 150 e 199 sem senha com o limite em 200). Correção: antes do cast, a sessão só vale se casar com
   `^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$`, a
   data ISO 8601 com fuso que o app grava (`toISOString`, por exemplo "2026-12-19T12:34:56.789Z"); fora
   disso, a sessão é nula e vale a soma das últimas 24 horas. Produção conferida só lendo, pelo
   integrador: as duas sessões gravadas hoje casam com o formato. **Não** se exige a data no passado: o
   relógio do aparelho que abre o caixa pode estar adiantado, e uma data futura fixa não zera a soma
   (gravar uma data nova a cada retirada é o resíduo do TD046).
2. **A aba velha travava sem aviso na transição.** A janela da `main`, na recusa `senha_necessaria`, só abre
   o campo da senha quando a retirada sozinha passa do `limite` que o banco devolve (ela grava esse número
   como limite e recalcula). Correção no banco: na recusa, `limite` passa a ser o que ainda cabe sem senha,
   `greatest(limite menos já retirado, 0.01)` em centavos, e o limite inteiro vai em `limite_total`, junto
   do `ja_retirado`. O app novo lê `limite_total` (com recuo para `limite` quando ele não vem, o banco na
   20270210) e `ja_retirado`.
3. **O pagamento de entregador gastava o limite da caixa conforme a ordem.** Abaixo da soma, a gerência
   gravava sem `autorizado_por` e entrava na soma; acima, gravava com o próprio nome e ficava fora. Decisão
   do integrador: a gerência ativa (gerente ou admin) que retira sem senha grava **sempre** o próprio nome
   em `autorizado_por`, abaixo ou acima do limite, e por isso nunca entra na soma. A retirada da gerência é
   autorizada por ela mesma, a ordem deixa de importar, e o pagamento de entregador nunca gasta o limite
   da caixa. Na janela, gerente e admin continuam digitando a senha quando a soma da caixa com esta passa
   do limite (rodada 208, a janela é igual para todos). No app, a soma de "já saíram sem senha" já usava só
   as retiradas sem `autorizado_por`, então a da gerência sai da conta sem mudar código. Na função, a
   mudança é uma palavra na condição da senha: `v_gerencia OR` antes da soma.
4. **CAIXA.md, matriz de permissões**: na linha da sangria que, somada às sem senha do caixa aberto, passa
   do limite, admin e gerente estavam com ✓, como quem não precisa de autorização. Agora as três colunas
   dizem "senha na janela", com a nota de que a retirada da gerência sem senha (pagamento de entregador,
   TD045) grava o próprio nome e não entra na soma.
5. **Foco**: quando a recusa do banco abre o quadro da senha, o foco vai para o campo da senha (`ref` no
   campo e `useEffect` ligado a `pedidaPeloBanco`). Quando é a conta da janela que abre o quadro, a pessoa
   ainda está digitando o valor, e o foco fica onde está.

Por que a tela continua intuitiva: a janela não ganhou nada novo para ler. Quando o banco pede a senha, a
próxima ação já está com o cursor (o campo da senha), e a pessoa da aba velha, em vez de um botão que volta
sem dizer nada, vê o campo da senha com a frase de sempre.

### Critérios novos
20. A sessão da config só vale como data com fuso: com "now", "today", "infinity" ou a data sem fuso, a
    retirada é gravada sem sessão e a soma é a das últimas 24 horas; com "now", a segunda retirada, noutra
    transação, pede a senha (o defeito: passava); com a data que o app grava, a sessão vale e é gravada.
    Prova: bloco 10 do 105 (cada retirada numa transação própria, por dblink), visto falhando com a
    migration de antes do ajuste em "FALHOU: 10. "now" não é sessão: a segunda de 150, noutra transação, pede
    a senha" e nos "fica sem sessão" de "now", "today", "infinity" e da data sem fuso; na guarda, "a sessão
    da config só vale como data com fuso, conferida antes de virar data" e "a sessão aceita só a data que o
    app grava" (a expressão do banco conferida contra 5 datas válidas, incluindo o formato de produção, e 14
    tortas), mais 4 mutantes da sessão e o cast antes da conferência.
21. A recusa `senha_necessaria` manda em `limite` o que ainda cabe sem senha, nunca abaixo de um centavo, e
    o limite inteiro em `limite_total`. Prova: a recusa exata do bloco 1 do 105 (`"limite": 50,
    "limite_total": 200, "ja_retirado": 150`) e "1. com o limite gasto, o que ainda cabe vai como um
    centavo, nunca zero"; a do bloco 7 (`49.5`, `300`, `250.5`); bloco 3 do 101; os blocos 7 e 8 do 101
    passaram a ler o limite configurado em `limite_total`; 4 mutantes da recusa na guarda. Visto falhando
    com a migration de antes do ajuste em "FALHOU: 1. a recusa diz o que ainda cabe sem senha (50...)", "7.
    a recusa traz o que ainda cabe sem senha (49,50)..." e nos blocos 3, 7 e 8 do 101.
22. A janela da `main` (aba velha) abre o campo da senha com a recusa nova. Prova: sonda (não commitada)
    com a janela, as regras e a leitura da recusa da `main` copiadas por `git show origin/main:...`, num
    teste de componente: com a recusa de antes do ajuste (`limite: 200`, `ja_retirado: 150`) e uma retirada
    de 60, a aba velha fica sem campo da senha e com o botão de volta (o travamento); com a recusa nova
    (`limite: 50`) o campo abre com "Retirada acima de R$ 50,00 precisa da senha de um gerente ou admin" e,
    com a senha, a retirada vai ao banco com ela; com o limite gasto (`limite: 0.01`) a de 10 abre o campo;
    e a de exatamente 0,01 ainda trava (o resíduo). 4 de 4.
23. O app novo lê `limite_total` e `ja_retirado`, com recuo para `limite` quando `limite_total` não vem.
    Prova: "TD047: a recusa pela soma do caixa aberto traz o limite inteiro e o já retirado do banco..." no
    contexto (visto falhando: o app usava o `limite` 50 como o limite); "sem senha acima do limite do banco
    (o limite mudou em outro aparelho)..." continua passando com a resposta da 20270210; na guarda, "o app
    lê o limite inteiro e o já retirado...".
24. A gerência ativa sem senha grava sempre o próprio nome e nunca entra na soma: o exemplo do revisor
    (três pagamentos de 60 pelo gerente, um de 50 pela admin, e depois a de 30 da caixa passa sem senha, e
    ela ainda tem o limite inteiro). Prova: o segundo bloco 3 do 105, visto falhando com a migration de
    antes do ajuste em "FALHOU: 3. o pagamento abaixo do limite também grava com o próprio nome do
    gerente"; "4. abaixo do limite também, com o próprio nome..." no 101 (visto falhando); na guarda, "a
    gerência ativa sem senha grava sempre o próprio nome..." e 2 mutantes; nas regras, "o pagamento de
    entregador da gerência, que o banco grava com o nome dela, fica fora da soma da caixa". O pagamento de
    entregador continua funcionando sem editar o delivery: blocos 4 e 12 do 101 e os testes do pagamento de
    entregador no contexto, sem mudança.
25. A matriz de permissões do CAIXA.md diz "senha na janela" para admin, gerente e caixa na sangria que,
    somada às sem senha do caixa aberto, passa do limite, com a nota da gerência sem senha (TD045). Prova:
    `docs/03_REGRAS_DE_NEGOCIO/CAIXA.md`.
26. Quando a recusa do banco abre o quadro da senha, o foco vai para o campo da senha; quando é a conta da
    janela, o foco fica no valor. Prova: "quando a recusa do banco abre o quadro da senha, o foco vai para o
    campo da senha" (visto falhando: o foco ficava no outro campo) e "o quadro aberto pela conta da janela
    não tira o foco de quem ainda está digitando o valor" na janela.

### Resultado do ajuste 1
26 de 26 critérios em sim (os 19 da construção, com os critérios 4, 8 e 11 atualizados, e os 7 novos).
Vistos falhando antes da correção, pelo motivo certo, com a migration de antes do ajuste num banco dos
cenários: no 105, os blocos 1, 3, 7 e 10 (o "now" deixou passar a segunda de 150 sem senha); no 101, os
blocos 3, 4, 7 e 8; a guarda, 8 de 18; o contexto, o teste do limite inteiro; a janela, o teste do foco; a
sonda, a aba velha travada com a recusa de antes. Testes novos: 7 (4 na guarda, 2 na janela e 1 nas
regras), mais o do contexto reescrito; 16 conferências novas no cenário 105 (de 53 para 69). `npm run
lint` sem erro; `npm test` 520 arquivos e 7344 testes, verde; `npm run build` limpo; `npm run
cenarios-banco` 1127 conferências, 0 falhas, com a migration aplicando duas vezes. A migration
`20270214_limite_de_retirada_por_caixa_aberto.sql` continua não aplicada no Supabase, e a ordem segura da
seção 7 continua valendo.

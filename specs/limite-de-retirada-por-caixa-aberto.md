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
  horas); (c) a senha pedida pela soma; (d) a recusa `senha_necessaria` diz também `ja_retirado`.
- **Na janela**, uma linha simples diz quanto já saiu sem senha neste caixa e o limite ("Já saíram
  R$ 150,00 sem senha neste caixa, o limite é R$ 200,00."), no lugar onde o quadro da senha aparece. Quando
  a soma com esta passa do limite, a linha dá lugar ao quadro da senha, com a mesma frase e "Esta retirada
  precisa da senha de um gerente ou admin.". A conta é feita com os movimentos deste caixa aberto que o app
  já tem.
- **Quando o banco acha mais** (outro aparelho retirou), a recusa dele abre o quadro da senha com o número
  dele, anunciado como alerta, mesmo que a conta da janela não pedisse.

Por que a tela continua intuitiva: a pessoa vê, antes de digitar o valor, quanto já saiu sem senha e qual
é o limite, então a senha pedida não é surpresa. A frase fica sempre no mesmo lugar (a linha vira o quadro
da senha), em português do balcão, sem número técnico, e a recusa do banco aparece uma vez só, no quadro
onde o olho já está, sem repetir a mesma frase embaixo do campo.

## 2. Fora de escopo
- **TD046** (decisão do dono): abrir e fechar o caixa continuam gravando direto na config. Pela API, o
  caixa ainda grava uma sessão nova (o caixa reaberto) e começa a soma do zero. Fica registrado como resíduo.
- **TD045**: a gerência sem senha no banco (o pagamento de entregador) continua como está.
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
  `autorizado_por` (pagamento de entregador, TD045), e por isso não entra na soma; só "caixa fechado" é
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
  - **Sem sessão válida na config** (sem a chave, outro tipo ou data ilegível), as retiradas sem senha das
    últimas 24 horas, de qualquer sessão. Mais estrito, e o caixa não zera a soma apagando a chave (a regra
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
4. A gerência sem senha, com a soma acima do limite, grava com o próprio nome e não entra na soma; abaixo
   da soma, grava sem quem autorizou e conta. Prova: os dois blocos 3 do 105.
5. Outra sessão (caixa reaberto) e outro estabelecimento não entram na soma, e o caixa fechado continua
   recusado antes dela. Prova: bloco 4 do 105.
6. O suprimento não pede senha e não desconta da soma. Prova: bloco 5 do 105; "o reforço de troco não
   desconta da soma..." nas regras; "no reforço de troco a linha some..." na janela.
7. Sem sessão válida, vale a soma das últimas 24 horas (sem as de 25 horas, as autorizadas e as de outra
   loja), a sessão ilegível é o mesmo, e apagar a chave pela API não zera a soma. Prova: os dois blocos 6
   do 105.
8. A recusa devolve o limite do estabelecimento e quanto já saiu sem senha, e não grava nem gasta
   tentativa; senha em branco é o mesmo que sem senha. Prova: bloco 7 do 105 (e a recusa exata do bloco 1);
   bloco 3 do 101 com `"ja_retirado": 0`.
9. A senha errada pela soma devolve a recusa da senha, conta a falha e não grava; a certa grava o dono.
   Prova: bloco 8 do 105.
10. Duas retiradas ao mesmo tempo no mesmo estabelecimento passam uma de cada vez: a segunda espera a
    primeira, vê a soma com ela e pede a senha; sem a trava, as duas passavam (a corrida existe); a loja B
    não espera a trava da loja A. Prova: bloco 9 do 105, com duas e três conexões do banco (dblink).
11. A função é a da 20270210 linha a linha, com só a trava, a soma, a decisão pela soma e o já retirado na
    recusa; mesma assinatura, mesmas permissões, nenhuma regra, tabela, gatilho ou permissão de tabela nova,
    e o aviso ao vigia. Prova: `limiteDeRetiradaPorCaixaAbertoSqlGuard.test.js` (14 testes; 14 mutantes da
    soma, 2 de ordem e 5 fora da lista, cada um pego).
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
- **Pagamento de entregador**: abaixo da soma grava sem quem autorizou e conta na soma do caixa (decisão 1:
  toda retirada sem senha conta, de quem for); com a soma acima do limite, grava com o nome do gerente ou
  admin logado (antes, isso só acontecia com a retirada sozinha acima do limite).
- **Gerente e admin na janela**: digitam a senha quando a soma passa do limite, como o caixa (rodada 208).
- **Caixa aberto há dias**: a soma vale pelo caixa aberto inteiro, até fechar.
- **Retirada repetida depois de uma resposta perdida** (Wi-Fi instável): grava outra, como antes desta
  rodada, e agora ela entra na soma; a repetição pode pedir a senha.
- **Espera na trava**: com a senha, a conferência (bcrypt) roda com a trava presa; outra retirada do mesmo
  estabelecimento espera essa fração de segundo. O reforço de troco não trava.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** O app novo funciona com o banco na 20270210: a janela pede a senha pela soma,
   e o banco confere e grava a senha que vier (a senha que chega é sempre conferida, revisão de segurança da
   rodada 208). Até a migration, a soma só vale na janela; pela API vale a regra de cada retirada.
2. **Cada caixa na versão nova**: o aviso "Versão nova do sistema pronta" aparece no pé da tela, e tocar em
   Atualizar (ou recarregar a página) troca a versão. Avisar os caixas antes do passo 3.
3. **Depois, a migration** `20270214_limite_de_retirada_por_caixa_aberto.sql` no SQL Editor.
4. **O que a aba velha (aberta antes do deploy) faz com o banco novo**, conferido com a janela da `main`
   contra a recusa nova: ela só mostra o campo da senha quando a retirada sozinha passa do limite. Numa
   retirada que sozinha cabe no limite, mas cuja soma passa, o banco devolve `senha_necessaria` e a aba
   velha **fica travada sem aviso**: a pessoa toca em "Registrar retirada", o botão mostra "Registrando..."
   e volta para "Registrar retirada", habilitado, sem campo da senha, sem mensagem e sem pendência. Nada é
   gravado, nem errado. Tocar de novo repete o mesmo. Recarregar resolve. As outras retiradas da aba velha
   funcionam como antes: a que cabe na soma passa, a que sozinha passa do limite mostra o campo da senha.
   Gerente e admin numa aba velha não travam: a aba não manda senha, e o banco deixa a gerência passar com o
   próprio nome (o resíduo do TD045).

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
  não zera (cai nas últimas 24 horas), mas gravar outra data válida zera. Fechar: abrir e fechar o caixa por
  função do banco, e a sessão sair da regra de escrita do caixa.
- **TD045, a gerência sem senha no banco**: continua passando com o próprio nome, agora também quando é a
  soma que passa do limite; e a gerência numa aba velha retira acima da soma sem digitar senha.
- **A aba velha travada sem aviso** até recarregar (seção 7): nada é gravado errado, mas a pessoa não sabe
  por quê. Some quando todos os aparelhos estiverem na versão nova.
- **A conta da janela é uma estimativa**: o recorte do app (relógio do aparelho, 200 movimentos recentes,
  sem os de outros aparelhos ao vivo) pode diferir do banco; vale o banco, que abre o campo da senha.
- **Repetir depois de uma resposta perdida grava de novo** (sem chave de idempotência no movimento), como
  antes, e agora soma.

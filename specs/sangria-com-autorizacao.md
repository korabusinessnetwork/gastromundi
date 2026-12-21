# TD036, segunda parte: sangria com a senha do gerente conferida no banco, e TD043

## 1. Escopo
A janela Movimentar dinheiro do caixa (barra lateral do computador) continua registrando retirada
(sangria) e entrada de troco (suprimento), com os mesmos dois botões grandes, o dinheiro na gaveta em
destaque e o botão que explica por que ainda não dá para confirmar. O que muda:

- O registro passa a ser feito pelo banco, numa função só: `registrar_movimento_caixa(tipo, valor, motivo,
  senha)`. Ela confere cargo, mensalidade, tipo, valor, motivo, caixa aberto e limite do estabelecimento, e
  a senha do gerente ou admin por último, quando a retirada passa do limite. O app não grava mais direto em
  `caixa_movimentos`: um gatilho recusa o INSERT do usuário comum.
- A janela pede **só a senha** acima do limite. A lista para escolher o gerente saiu: o banco descobre de
  qual gerente ou admin ativo do estabelecimento é a senha (`autorizador_pela_senha`) e grava o nome dele
  em `autorizado_por`. O nome aparece no sucesso ("Autorizada por Gil Gerente") e no comprovante.
- **Gerente e admin logados passam a digitar a senha** na janela, como o caixa.
- O banco **recusa o movimento com o caixa fechado**, lendo `caixa_aberto` do próprio banco, e grava a
  sessão que ele mesmo lê (`sessao_aberta_em`), e não a que a aba lembra.
- `autor` passa a vir do login (o usuário do cadastro, o mesmo formato que o app gravava), e o "autorizado
  por" que o app mandava é ignorado.
- Senha errada, muitas tentativas e o limite que o banco achou menor aparecem no campo da senha; caixa
  fechado, sem internet e mensalidade atrasada têm frase própria no aviso da janela. Sem internet não
  registra nem guarda na fila.
- **TD043**: acertar a senha de gerência deixa de apagar as falhas, na `verificar_senha_admin` e na
  `autorizador_pela_senha`. As 5 falhas por minuto só recomeçam quando a janela de 1 minuto vence.

## 2. Fora de escopo
- A conta do dinheiro na gaveta continua só na tela (decisão do dono): o banco não recusa a retirada maior
  que a gaveta. Vai para o backlog, pela integração da rodada.
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). O pagamento de entregador
  (`FechamentoEntregadores.jsx`) não foi editado; o teste do contexto prende a chamada dele.
- As partes 3 (estoque) e 4 (desconto e acréscimo) do TD036.
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com o
  dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 208. Item TD036 de `docs/09_BACKLOG/tech-debt.md`, segunda parte (sangria acima do limite), e item
  TD043 do mesmo arquivo. Modelo: o TD035 e a rodada 207 (`20270203_cancelar_venda_com_autorizacao.sql`,
  `20270209_cancelar_comanda_e_item_com_autorizacao.sql`, `specs/cancelar-venda-com-autorizacao-no-servidor.md`,
  `specs/cancelar-comanda-e-item-com-autorizacao.md`).
- Confirmado antes da correção, no banco montado pelos cenários, com a migration fora: com o login do caixa,
  sem senha nenhuma e com o caixa fechado, `INSERT INTO public.caixa_movimentos (tipo, valor, motivo, autor,
  autorizado_por, ...) VALUES ('sangria', 5000, 'qualquer', 'outro_funcionario', 'Gil Gerente', ...)` passou
  (o cenário 101 caiu com "FALHOU: 1. o caixa, direto na tabela, não grava sangria sem senha, com outro
  autor e outro "autorizado por" (o defeito)"). E, no mesmo banco antigo, o bloco do TD043 caiu com
  "FALHOU: 10. verificar_senha_admin: o acerto não apagou as quatro falhas (TD043)".
- Decisões do dono que esta rodada segue: a janela pede só a senha e o banco descobre o dono; gerente e
  admin logados digitam a senha na janela; o banco recusa com o caixa fechado e grava a sessão que lê; a
  conta da gaveta fica na tela; sem internet não registra, sem fila; o acerto não apaga as falhas (TD043).
- **Decisão do integrador, para não mexer no delivery.** O pagamento de entregador chama
  `registrarMovimentoCaixa({ tipo: "sangria", valor, motivo, autorizadoPor: currentUser?.username,
  disponivel })`, sem senha, só para admin e gerente, acima ou abaixo do limite, e esse arquivo não pode ser
  editado. Por isso, no banco: sangria acima do limite **sem senha** é recusada para o caixa; para gerente e
  admin **ativos no cadastro**, é aceita, e `autorizado_por` fica com o nome do próprio login. Com senha,
  vale o dono da senha, para qualquer cargo. A exigência de a gerência digitar a senha (decisão 2 do dono)
  é da janela de Movimentar dinheiro, que manda a senha sempre que a retirada passa do limite. O motivo:
  exigir a senha no banco para a gerência quebraria o pagamento de entregador acima do limite, e a gerência
  autorizando a si mesma não abre nada que ela já não pudesse fazer com a própria senha.
- CLAUDE.md: tela não fala com o Supabase (chamada em `src/features/caixa/dados/caixa.js`), regras puras
  com teste (`src/features/caixa/regras/movimentoNoBanco.js`), segurança multi-estabelecimento (tudo
  recortado por `tenant_atual_id()`), `SECURITY DEFINER` só onde precisa e com `search_path` fixo, `REVOKE`
  de `PUBLIC` e `anon`, migration idempotente que termina avisando o vigia, sem travessão nem emoji no texto
  de tela.
- Decisões tomadas aqui:
  - **Assinatura** `registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text, p_senha text
    DEFAULT NULL) RETURNS json`, a pedida.
  - **Ordem das conferências**: cargo (`admin`, `gerente`, `caixa`, os de `CARGOS_MOVIMENTO_CAIXA` e da
    regra de INSERT da tabela; 42501 "Seu usuário não pode movimentar o dinheiro do caixa.") junto do
    cadastro do login neste estabelecimento (login sem cadastro aqui recebe a mesma recusa); mensalidade
    (42501, a frase das outras funções); tipo (22023, a frase da janela); valor (22023: vazio, NaN e
    infinito recusados com "Digite quanto está saindo ou entrando."; arredondado com `round(p_valor, 2)`,
    que para valor positivo é o `round2` do app; zero ou negativo depois de arredondar recusado; acima de
    9999999999,99, o teto de `numeric(12,2)` da 20261203, recusado com frase em vez do erro técnico de
    estouro); motivo (aparado de todo espaço, como o `trim()` do app; pelo menos 3 letras, `MOTIVO_MIN`, com
    a frase da janela; no máximo 60); caixa aberto (`config.caixa_aberto` deste estabelecimento igual a
    `true` ou `"true"`, como `estadoDoCaixaDaConfig` lê; fechado ou ausente é o código próprio GMC04 com a
    frase que o app já usava); a sessão (`config.sessao_aberta_em`, ilegível vira vazia sem impedir o
    registro); o limite; e, por último, a senha.
  - **Teto do motivo: 60 letras** (`MOTIVO_MAX`). É o corte que o app sempre fez ao gravar
    (`sanitizeInput`, 60 por padrão), então o banco não recusa nada que o app de antes gravava. A caixa de
    texto da janela ganhou `maxLength={MOTIVO_MAX}` (antes cortava calada ao gravar). O pagamento de
    entregador monta um motivo que pode passar de 60 com nome longo, e o provider continua cortando, então
    ele cabe.
  - **Limite lido como o app** (`limiteSangriaValido`): número, ou texto de número decimal; zero, negativo,
    outro tipo e o que passa do maior número do navegador caem em 200; o limite válido vai em centavos. A
    comparação é a do app: `valor > limite` (exatamente no limite não pede senha).
  - **Sem senha acima do limite**, o caixa recebe `{"registrado": false, "recusa": "senha_necessaria",
    "mensagem": ..., "limite": n}` (resposta, não erro), para a janela abrir o campo da senha com o limite
    que o banco usou: o limite pode ter mudado em outro aparelho depois que a janela abriu. Senha em branco
    é o mesmo que sem senha. Pedir a senha não gasta tentativa.
  - **A senha errada devolve a recusa, não levanta erro**: `{"registrado": false, "recusa":
    "senha_incorreta", "mensagem": "Senha incorreta. Só gerente ou admin pode autorizar a retirada."}`. A
    guarda confere que a frase do banco e a do app são a mesma.
  - **A gerência sem senha** é a do cadastro (`users.role` gerente ou admin e `active`), além do cargo do
    token. Desde a integração da rodada, o funcionário desligado, com o token ainda valendo, não registra
    nada (o autor tem de estar ativo no cadastro).
  - **Resposta de sucesso**: `{"registrado": true, "movimento": {id, tipo, valor, motivo, autor,
    autorizado_por, created_at}}`, as colunas que a lista do caixa e o comprovante usam.
  - **O gatilho `caixa_movimento_so_pela_funcao`** (BEFORE INSERT, função sem `SECURITY DEFINER`,
    `search_path` fixo) recusa por `current_user` em `('authenticated', 'anon')`, com 42501 "Este
    aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo." (frase trocada na
    revisão de segurança: é a aba antiga que a recebe, e ela tem de recarregar). UPDATE e DELETE continuam
    negados pela falta de regra.
  - **TD043**: as duas funções foram redefinidas iguais às vigentes, linha a linha, com só o ramo do acerto a
    menos (`IF v_ok THEN DELETE ... ELSE INSERT` virou `IF NOT v_ok THEN INSERT`, e o mesmo na
    `autorizador_pela_senha`). A guarda compara as duas com as vigentes depois de trocar só esse trecho. A
    outra função que mexe em `senha_admin_tentativas`, `apagar_dados_estabelecimento` (20270111), apaga as
    linhas das contas de um estabelecimento que sai, não é um acerto, e ficou como está. Nenhum cenário
    existente dependia de "o acerto zera": os cenários 94 e 100 passaram sem mudança.
  - **App**: `registrarMovimentoNoBanco` em `src/features/caixa/dados/caixa.js`; `registrarMovimentoCaixa`
    no `CaixaProvider` recebe `senha`, continua aceitando `autorizadoPor` (o delivery manda) mas não o leva
    ao banco, aplica a linha devolvida na lista e devolve `{ error: null, movimento }`. As recusas viram
    `{ code, message }` por `recusaDoMovimento`: `senha_incorreta`, `senha_nao_verificada` e
    `senha_necessaria` (com `limite`) vão para o campo da senha; `caixa_fechado` (também deixa a tela com o
    caixa fechado), `sem_conexao`, `mensalidade_atrasada` e `recusado` vão para o aviso da janela; o resto
    é o recado genérico e fica registrado como falha. Sem internet não é registrado como falha do sistema.
  - **Recuo curto (banco sem a 20270210, PGRST202 ou 42883)**: o caminho de antes, com a senha conferida à
    parte pela `verificar_senha_admin` e o INSERT direto. Sem a lista de gerentes, a conferência diz só que
    a senha é de algum gerente ou admin, não de qual; por isso `autorizado_por` grava "Gerente ou admin,
    pela senha" (`AUTORIZADO_PELA_SENHA_SEM_NOME`), que é verdade, em vez de um nome que pode não ser o
    dono da senha. Sem senha (o pagamento de entregador), grava o que o chamador mandou, como antes.

## 4. Arquivos afetados
- `supabase/migrations/20270210_sangria_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (nota da função e do gatilho em `caixa_movimentos`, e do TD043)
- `scripts/cenarios-banco/101-sangria-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova)
- `src/features/caixa/dados/caixa.js` (`registrarMovimentoNoBanco`)
- `src/features/caixa/regras/movimentoNoBanco.js` (novo: frases, código do caixa fechado,
  `recusaDoMovimento`, `senhaNecessaria`)
- `src/features/caixa/regras/caixaMovimentos.js` (`MOTIVO_MAX`)
- `src/context/CaixaProvider.jsx` (`registrarMovimentoCaixa` pela função, o recuo e a tradução das recusas)
- `src/features/caixa/desktop/MovimentoCaixaModal.jsx` e `.css` (só a senha, para todos os cargos; recusas
  no campo certo; teto do motivo; quem autorizou no sucesso e no comprovante)
- `src/pages/desktop/DesktopLayout.jsx` (sai a lista de gerentes e o "autoriza sozinho")
- Testes novos: `src/lib/sangriaComAutorizacaoSqlGuard.test.js`,
  `src/features/caixa/regras/movimentoNoBanco.test.js`, `src/context/AppContext.movimentoCaixa.test.jsx`.
  Reescritos: `src/features/caixa/desktop/MovimentoCaixaModal.test.jsx` (autorização e gravação) e um teste
  de `src/context/AppContext.caixaEntreAparelhos.test.jsx` (o caixa aberto segue para a função).

## 5. Critérios de aceite
1. O caixa e o gerente não gravam direto em `caixa_movimentos`, nem sangria nem suprimento, nem com outro
   autor ou outro "autorizado por". Prova: bloco 1 do cenário 101 ("1. o caixa, direto na tabela, não grava
   sangria sem senha, com outro autor e outro "autorizado por" (o defeito)" e as seguintes).
2. Abaixo do limite e exatamente no limite a sangria passa sem senha; o suprimento nunca pede senha; o valor
   vai em centavos, o motivo aparado, e a resposta traz a linha gravada. Prova: bloco 2 do cenário 101.
3. Acima do limite, o caixa sem senha (ou com senha em branco) recebe `senha_necessaria` com o limite, sem
   gastar tentativa; com a senha do gerente ou da admin, grava e quem autorizou é o dono da senha. Prova:
   bloco 3 do cenário 101.
4. Gerente e admin logados, sem senha, acima do limite, gravam com o próprio nome em "autorizado por" (o
   pagamento de entregador); com a senha de outro, vale o dono dela; o gerente desligado no cadastro não
   registra, nem sem senha; a senha errada do gerente é recusada. Prova: bloco 4 do cenário 101.
5. O autor vem do login: a função não recebe autor, quem autorizou nem a sessão, e login sem cadastro no
   estabelecimento é recusado. Prova: bloco 5 do cenário 101; "o app chama a função com os nomes e
   parâmetros que o banco tem, e sem autor nem autorizado" na guarda.
6. Caixa fechado ou sem a chave é recusado com GMC04, sem gastar tentativa; aberto gravado como texto vale;
   a sessão gravada é a do banco, e a ilegível fica vazia sem impedir o registro. Prova: bloco 6 do
   cenário 101.
7. Limite torto (zero, negativo, ilegível, outro tipo, maior que o número do navegador) cai no padrão de
   R$ 200,00; limite em texto vale como número; o limite e o valor vão em centavos antes de comparar. Prova:
   bloco 7 do cenário 101.
8. Outro estabelecimento não interfere: o caixa fechado, o limite e a senha do gerente da loja B não valem
   na loja A, e cada loja lê só os seus movimentos. Prova: bloco 8 do cenário 101.
9. A senha errada devolve a recusa com a frase da janela, não grava e soma no mesmo limite das outras
   janelas (sangria, `verificar_senha_admin` e cancelar venda): na sexta, nem a senha certa registra. Prova:
   bloco 9 do cenário 101.
10. TD043 nas duas funções: quatro erradas, uma certa (as quatro falhas continuam), uma errada, e a próxima
    é bloqueada; vencida a janela, a certa volta a passar e a falha seguinte começa uma janela nova. Prova:
    os dois blocos 10 do cenário 101 (vistos falhando no banco antigo); "TD043: ..." na guarda.
11. As recusas antes da senha (cargo, tipo, valor vazio, NaN, infinito, zero, negativo, que arredonda para
    zero, maior que a coluna, motivo curto, vazio ou maior que 60, visitante e mensalidade) não gastam
    tentativa; o motivo com 60 letras passa. Prova: bloco 11 do cenário 101.
12. A trilha continua sem UPDATE nem DELETE para o app; o servidor e o dono do banco seguem gravando direto;
    o token de servidor com o usuário do app não passa. Prova: bloco 12 do cenário 101.
13. A migration aplica duas vezes sem erro. Prova: "a migration 20270210_sangria_com_autorizacao aplica de
    novo sem erro".
14. O SQL tem cada recorte na ordem certa, a senha por último e sem erro na senha errada, os cargos da barra
    lateral, o teto do motivo da janela, o teto do valor da coluna, o padrão e a comparação do limite do app,
    a gerência sem senha pelo cadastro ativo, o INSERT com o autor e a sessão do banco, a linha devolvida com
    as colunas da tela, o gatilho por `current_user` sem `SECURITY DEFINER`, as frases iguais às do app,
    nenhuma regra nem permissão de tabela nova, `REVOKE` e `GRANT` no padrão e o aviso ao vigia. Prova:
    `sangriaComAutorizacaoSqlGuard.test.js`, com 27 mutantes da função e do gatilho, um da ordem do limite e
    cinco do TD043, cada um pego.
15. O app registra pela função, com a senha e sem autor nem autorizado, e põe na lista a linha que o banco
    devolveu. Prova: "chama a função com tipo, valor, motivo e senha, sem gravar direto na tabela, e põe na
    lista a linha que o banco devolveu" e "abaixo do limite vai sem senha (null)..." no contexto.
16. O pagamento de entregador continua funcionando sem editar o delivery: a chamada dele é a que o teste
    faz, vai sem senha, o nome que ele manda não vai para o banco, e o motivo longo é cortado em 60. Prova:
    "o pagamento de entregador, chamado como o delivery chama, ..." e "o motivo longo do pagamento de
    entregador é cortado no teto..." no contexto; bloco 4 do cenário 101.
17. A janela pede só a senha, sem lista de gerentes, para caixa, gerente e admin, e manda a senha junto do
    movimento. Prova: "sangria acima do limite pede só a senha, sem lista de gerentes...", "gerente e admin
    logados também digitam a senha acima do limite (decisão do dono)" e "a senha vai para o banco junto do
    movimento..." na janela.
18. Senha errada, muitas tentativas e o limite menor do banco aparecem no campo da senha, com a janela
    aberta. Prova: "senha errada fica no campo da senha...", "muitas tentativas também fica no campo da
    senha" e "o banco com limite menor (mudou em outro aparelho) abre o campo da senha com o limite dele" na
    janela; os testes de senha do contexto.
19. Caixa fechado e sem internet têm frase própria, a janela continua aberta e nada vai para a fila nem é
    registrado como falha. Prova: "caixa fechado e sem internet têm frase própria..." na janela; "caixa
    fechado no banco: frase própria, e a tela passa a mostrar o caixa fechado", "caixa fechado lido antes da
    chamada: nem chama a função" e "sem internet diz que precisa de conexão, não grava, não vai para a fila
    e não conta como falha do sistema" no contexto.
20. O sucesso e o comprovante mostram o que o banco gravou, com o gerente dono da senha. Prova: "o sucesso e
    o comprovante mostram o que o banco gravou, com o gerente dono da senha" na janela.
21. Banco sem a função: o caminho de antes, com a senha conferida à parte, nada gravado com a senha errada,
    "autorizado por" sem nome quando houve senha e o do delivery como antes. Prova: os quatro testes de
    "banco ainda sem a função" no contexto.
22. As frases de tela não têm travessão, e as recusas desconhecidas não mostram texto técnico. Prova:
    `movimentoNoBanco.test.js`; "os recados do banco não têm travessão nem emoji" na guarda;
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

## 6. Edge cases
- O limite muda em outro aparelho depois que a janela abriu, para menos: a janela não pediu a senha, o
  banco devolve `senha_necessaria` com o limite dele, e a janela abre o campo da senha com esse limite. Para
  mais: a janela pede a senha que o banco não exigiria, e ela é conferida e gravada como quem autorizou.
- O caixa fecha em outro aparelho com a janela aberta: o app relê o estado antes de chamar e não chama; se
  fechar entre a leitura e a gravação, o banco recusa com GMC04 e a tela passa a mostrar o caixa fechado.
- Fechamento e retirada no mesmo instante: o banco não trava a linha do caixa aberto, e a retirada gravada
  um instante antes de o caixa fechar pode ficar fora da conferência daquele fechamento (a conta do
  fechamento é feita na tela, como antes desta rodada).
- Funcionário desligado com o token ainda valendo (até renovar): é recusado com "Seu usuário não pode
  movimentar o dinheiro do caixa.", com ou sem senha, abaixo ou acima do limite (integração da rodada).
- Duas contas de gerência com a mesma senha: vale a cadastrada primeiro (regra da 20270209).
- Motivo só com aspas ou sinais que o app tira (`'''`): passa na validação da tela e vira vazio ao gravar;
  o banco recusa com "Escreva o motivo...". Antes gravava motivo vazio.
- Limite gravado pela API num formato que o navegador lê e o banco não (texto hexadecimal, lista com um
  número, `true`): o banco usa o padrão de R$ 200,00, que pode ser mais ou menos rigoroso que o valor que o
  navegador lê. Com `"0x10"` o navegador lê 16 e o banco usa 200, então pela API a caixa retira entre 16 e
  200 sem senha; com um valor lido acima de 200 é o contrário, e a janela recebe `senha_necessaria` e pede
  a senha. Só gerente ou admin gravam esse formato, e só pela API: a tela de Configurações grava número,
  que os dois leem igual.
- Retirada maior que o dinheiro na gaveta pela API: o banco aceita (a conta da gaveta é da tela, decisão do
  dono, e vai para o backlog).
- Pagamento de entregador abaixo do limite: `autorizado_por` fica vazio (antes, o usuário que o delivery
  mandava); acima, o nome do gerente ou admin logado (antes, o usuário). O delivery não lê essa coluna.
- Resposta da função perdida depois de gravar (Wi-Fi instável): a janela diz que precisa de conexão (ou que
  não foi possível registrar); o movimento existe no banco e aparece na próxima carga. Repetir grava outro
  movimento, como antes desta rodada.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem a função no banco, cai no caminho
   de antes (senha conferida à parte, INSERT direto), por pouco tempo.
2. Depois, a migration `20270210_sangria_com_autorizacao.sql` no SQL Editor.
3. Avisar para recarregar as abas abertas antes do deploy. Depois da migration, a aba velha deixa de
   registrar retirada e entrada de troco e de pagar entregador (o gatilho recusa o INSERT direto e a tela
   mostra que não foi possível registrar) até recarregar. Nada é gravado errado nesse intervalo.

## Resultado do build (2026-12-18)
22 de 22 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: a guarda do SQL e as
regras puras não carregavam (o módulo de regras não existia), e com ele escrito a guarda ainda reprovava a
janela, os dados e o `rodar.sh`; no contexto, 16 de 17 testes (o app fazia o INSERT direto e não chamava a
função); na janela, 9 testes (a tela tinha a lista de gerentes e a gerência passava sem senha); no cenário
101, com a migration fora, a primeira conferência caiu mostrando o defeito no banco, e o bloco do TD043 caiu
no banco antigo ("o acerto não apagou as quatro falhas"). Testes novos: 51 (18 na guarda, 12 nas regras,
17 no contexto e 4 na janela), com 9 da janela e 1 do caixa entre aparelhos reescritos para o caminho
novo; 87 conferências no cenário 101. Nenhum cenário existente precisou de ajuste pelo TD043 (nenhum
dependia de o acerto zerar as falhas). `npm run lint` sem erro; `npm test` 509 arquivos e 7095 testes,
verde; `npm run build` limpo; `npm run cenarios-banco` 773 conferências, 0 falhas, com a migration nova
aplicando duas vezes. Migration nova: `20270210_sangria_com_autorizacao.sql`, ainda não aplicada no
Supabase.

## Resíduos (registrados, fora deste item)
- **A conta da gaveta no banco**: o banco não recusa retirada maior que o dinheiro na gaveta (decisão do
  dono; vai para o backlog). Fechar exige o banco somar fundo, vendas em dinheiro e movimentos da sessão,
  com a mesma conta do fechamento.
- **O caixa aberto é uma chave de `config` que o caixa pode gravar** (`caixa_aberto`, regra
  `config_write_caixa_sessao`, de 20260744 e 20270122):
  pela API, o caixa ainda reabre o caixa e então registra. A recusa do caixa fechado protege a conferência
  do fechamento contra a aba velha, não contra quem grava a chave. Fechar exige abrir e fechar o caixa
  por função do banco.
- **Fechamento e retirada no mesmo instante**: o banco não trava o estado do caixa (edge case acima).
- **Repetir depois de uma resposta perdida grava de novo**: sem chave de idempotência no movimento, como
  antes desta rodada.
- **No banco, gerente e admin passam sem senha acima do limite** (decisão do integrador, seção 3): o
  dono decidiu que a gerência também digita a senha, mas o pagamento de entregador, na tela do delivery,
  que esta sessão não pode editar, registra sangria pela gerência sem senha. Então a senha da gerência é
  cobrada só na janela de Movimento de caixa; pela API, o gerente retira sem senha, com o próprio nome em
  "autorizado por". Há também um caso em que nem a janela pede: com o limite da aba maior que o do banco
  (mudou em outro aparelho), a janela não mostra o campo e o banco aceita a gerência sem `senha_necessaria`.
  O risco é baixo (o gerente já pode subir o limite nas Configurações), mas desvia da decisão do dono.
  Caminho: uma função própria para o pagamento de entregador, e então a `registrar_movimento_caixa` passa a
  exigir a senha da gerência também.
- **O limite vale por retirada, não pela soma da sessão** (revisão de segurança, decisão do dono): o caixa
  faz quantas retiradas de até o limite quiser, sem senha, pela janela ou pela API. É a regra do
  `CAIXA.md` ("sangria acima do limite", por operação). O rastro fica (autor pelo login, motivo
  obrigatório). Fechar: somar as retiradas sem autorização desde o início da sessão e pedir a senha quando a
  soma passar do limite.
- **Estoque e desconto ou acréscimo**: as partes 3 e 4 do TD036.

## Integração da rodada (2026-12-18)

A revisão aprovou a construção sem ponto crítico nem importante. Dos cinco pontos menores, na integração:

- **Corrida na primeira rajada** (corrigido). Sem linha em `senha_admin_tentativas`, o `FOR UPDATE` não
  travava nada, e chamadas ao mesmo tempo conferiam a senha antes de qualquer falha gravada (o revisor
  provou 10 chutes de uma vez, com o limite em 5). Vinha da 20260802. A `verificar_senha_admin` e a
  `autorizador_pela_senha` criam a linha antes da conferência (`INSERT ... ON CONFLICT DO NOTHING`), e as
  chamadas esperam umas pelas outras ali. A guarda passou a esperar essa linha na conferência linha a linha,
  com um mutante que tira a trava. Prova no cenário 101: "13. e a linha de tentativas dele já existe, com
  zero falhas". A corrida em si não se prova num cenário de sessão única; fica coberta pela guarda.
- **Funcionário desligado registrando movimento** (corrigido). A busca do autor exige `u.active IS TRUE`:
  a caixa desligada, com o token ainda valendo, é recusada abaixo do limite e no suprimento. Prova: as três
  conferências "13. ..." do cenário 101 e o mutante novo na guarda. As funções irmãs (cancelar venda,
  comanda e item) seguem o padrão de antes e ficam como estão.
- **Gerência sem senha no banco** (registrado): o item novo nos resíduos acima, no backlog e no aviso ao
  dono.
- **Frase do limite em formato torto** (corrigida): o caso de borda acima.
- **Notas de atualização e backlog**: feitos na integração.

## Revisão de segurança da rodada (2026-12-18)

Três revisores independentes, cada um com um verificador que tentou derrubar os achados no Postgres
descartável: as skills `security-review` e `security-audit` (modo guia), a tentativa de burlar as travas com
o login de caixa e de garçom, e o app. Nenhum achado crítico, alto ou médio. O caixa não muda o limite da
sangria (a regra de `config` dele só cobre fundo, caixa aberto, sessão e endereço da Ponte), nenhuma função
grava `config` nem `caixa_movimentos` por fora, a corrida da primeira rajada ficou fechada (12 chamadas ao
mesmo tempo: 5 conferidas e 7 bloqueadas) e ninguém trava a conta de outra pessoa.

Quatro achados baixos, todos confirmados:

- **Funcionário rebaixado com o token velho** (corrigido): a garçom com o token de caixa ainda valendo
  registrava sangria até o limite e suprimento. A busca do autor exige também o cargo do cadastro entre
  admin, gerente e caixa. Prova: "14. a garçom com o token velho de caixa não registra sangria" e "14. nem
  suprimento" no cenário 101, e o mutante novo da guarda.
- **A senha pedida pela aba e ignorada pelo banco** (corrigido): com o limite da aba menor que o do banco,
  a janela pedia a senha e qualquer uma passava, sem gravar quem autorizou. Agora a senha que vem numa
  sangria é sempre conferida: a errada é recusada e contada, a certa grava o dono. O pagamento de entregador
  não manda senha e não muda. Prova: as conferências "14. abaixo do limite do banco..." e "14. e a certa
  grava o dono..." no cenário 101, e dois mutantes na guarda.
- **A frase da trava para a aba antiga** (corrigida): mandava usar a janela em que a pessoa já estava, e no
  delivery levava a pagar o entregador por fora. Agora diz "Este aparelho está com uma versão antiga do
  sistema. Recarregue a página e tente de novo.".
- **Fracionar a retirada** (registrado, decisão do dono): o resíduo acima.

# Emissor de notas por provedor (Brasil NFe), lado do servidor

## 1. Escopo
O estabelecimento passa a poder emitir a NFC-e por um emissor de notas (a Brasil NFe), além do caminho
direto na Sefaz, que continua existindo e é o padrão. Esta rodada faz o lado do servidor: banco,
adaptador do provedor, cadastro de cada estabelecimento no provedor e a emissão. As telas são da rodada
241, que roda em paralelo e consome o contrato abaixo.

- **Banco** (`20270240_provedor_fiscal.sql`):
  - `tenant_fiscal_config.provedor text NOT NULL DEFAULT 'sefaz'`, CHECK em `sefaz` e `brasilnfe`. Um
    gatilho recusa o INSERT com outro emissor e o UPDATE que troca o emissor por quem não é super-admin
    nem o servidor.
  - `fiscal_definir_provedor(p_tenant, p_provedor)`: só o super-admin (guarda `IS NOT TRUE`), SECURITY
    DEFINER com search_path vazio. Recusa emissor desconhecido, estabelecimento sem configuração fiscal e
    troca com nota esperando envio.
  - `tenant_provedor_fiscal`: a situação do cadastro no emissor (`cadastrada` ou `recusada`), a mensagem
    (até 500 caracteres, sem segredo), o id do segredo do Token no Vault, o ambiente do cadastro, quando e
    quem. RLS ligada, sem policy, sem grant para anon e authenticated.
  - `fiscal_gravar_provedor_empresa` e `fiscal_ler_token_provedor`: só do service_role, no padrão da
    20261222.
  - `fiscal_situacao_provedor()`: admin ou gerente ativos do próprio estabelecimento; devolve
    `{provedor, situacao, mensagem, atualizado_em, ambiente}`, sem token nem id de segredo.
  - `fiscal_situacao_provedores_plataforma()`: só o super-admin; a lista de todos os estabelecimentos com
    configuração fiscal.
  - `nfce_emitidas.provedor`: a nota que saiu pelo emissor. O envio guardado da pendente (para o reenvio
    mandar o mesmo número) fica em `nfce_envio_provedor`, só do servidor (ajuste 1, abaixo).
  - `apagar_dados_estabelecimento` apaga também o segredo do Token (cópia da definição da 20270111).
- **Adaptador** (`supabase/functions/_shared/provedorFiscal.ts`): interface `ProvedorFiscal`,
  `escolherProvedorFiscal`, `criarProvedorBrasilNfe` (UserToken de `BRASILNFE_USER_TOKEN`, base de
  `BRASILNFE_URL` com o padrão oficial, tempo limite), `conciliarNotaPendente`, `provedorDaConfig`,
  `mensagemSegura`, `sortearCodigoNumerico`. Sem global de Deno.
- **Tradução pura** (`src/features/fiscal/regras/provedores/brasilNfe.js`): configuração para
  `EmpresaEnvio`, venda para `NotaFiscalEnvio`, retornos para o desfecho de sempre, linha de
  `nfce_emitidas`.
- **Função `provedor-fiscal`**: `{ acao: "cadastrar" }` com o JWT do dono; `AdicionarEmpresa` (ou
  `EditarEmpresa` com token guardado) e `AlterarCertificado`.
- **emitir, reenviar, cancelar e inutilizar** usam o emissor quando `provedor = 'brasilnfe'`, cada uma num
  `pelaBrasilNfe.ts`.
- Docs: `docs/07_APIS/brasilnfe.md`, bloco 7 do `docs/NFCE_CHECKLIST_GO_LIVE.md`, decisão 055.

## 2. Fora de escopo
- As telas (Console, Configuração fiscal, situação do emissor): rodada 241.
- Preço e o portão do adicional (o dono decide se a nota fica no pacote ou à parte).
- Emitir nota de verdade, nem em homologação (decisão 054), e qualquer chamada real ao provedor.
- Outra UF além do RS: a conferência de UF continua comum aos dois caminhos.
- `BuscarEmpresa`, webhook do provedor, NF-e modelo 55.
- O Jarvas.

## 3. Origem e decisões que este item honra
- Rodada 240. Decisão 055 (nova): emissor por estabelecimento, Sefaz direta como padrão.
- Decisão 054: sem contingência offline no provedor; falha de transmissão vira pendente e o reenvio
  consulta antes de mandar de novo. Nenhuma nota emitida até haver cliente real.
- Decisão 002 e a regra de segurança do CLAUDE.md: tabela que só o servidor usa nasce com RLS e sem
  policy; credencial no Vault; guarda de super-admin `IS NOT TRUE`.
- Campos e métodos exatamente como no SDK oficial (npm `brasilnfe` 3.7.0).
- Decisões desta rodada:
  - o provedor é lido por uma consulta própria e tolerante: banco sem a coluna vale como Sefaz direta
    (função publicada antes da migration não quebra); outro erro de leitura recusa, em vez de cair calado
    na Sefaz;
  - `nfce_emitidas` ganhou `provedor` (fora da lista do pedido, necessária para a conciliação sem
    duplicar); o envio guardado mora em `nfce_envio_provedor` desde o ajuste 1;
  - o gatilho decide por `current_user` e não é SECURITY DEFINER (padrão da 20270130);
  - a troca de emissor é recusada com nota pendente da Sefaz (XML assinado) ou do provedor; a reserva que
    falhou antes de assinar não segura;
  - o Token é guardado logo depois do `AdicionarEmpresa`, antes do certificado, para a nova tentativa
    editar em vez de cadastrar o mesmo CNPJ de novo;
  - recusa do próprio provedor (HTTP 4xx, acesso) vira nota rejeitada; rede, tempo esgotado, 5xx, 408, 425
    e 429 viram pendente;
  - a consulta que devolve outra nota da mesma venda (número diferente do envio guardado) conta como "não
    encontrada";
  - o cancelamento vai pelo provedor só quando a nota saiu por ele; a nota que saiu direto continua sendo
    cancelada direto.

## 4. Arquivos afetados
- `supabase/migrations/20270240_provedor_fiscal.sql` (nova)
- `scripts/cenarios-banco/130-provedor-fiscal.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a migration
  na lista de reaplicar)
- `supabase/functions/_shared/provedorFiscal.ts` (novo)
- `supabase/functions/_shared/credenciaisFiscais.ts` (só exports novos: `carregarTokenDoProvedor`,
  `gravarSituacaoDoProvedor`, `lerProvedorDoEstabelecimento`, `provedorFiscalDoServidor` e, no ajuste 1,
  `guardarEnvioDoProvedor`, `lerEnviosDoProvedor`, `descartarEnvioDoProvedor`)
- `supabase/functions/provedor-fiscal/index.ts` (nova)
- `supabase/functions/{emitir,reenviar,cancelar,inutilizar}-nfce/index.ts` (o desvio) e
  `pelaBrasilNfe.ts` em cada uma (novos)
- `src/features/fiscal/regras/provedores/brasilNfe.js` e `brasilNfe.test.js` (novos)
- `src/features/fiscal/regras/provedores/provedorFiscal.test.js` (novo, testa o adaptador)
- `src/lib/provedorFiscalSqlGuard.test.js` (novo)
- `docs/07_APIS/brasilnfe.md` (novo), `docs/NFCE_CHECKLIST_GO_LIVE.md`, `memory/decisions.md`

## 5. Critérios de aceite
1. A coluna nasce `sefaz`; o dono não troca o emissor por UPDATE nem cria a configuração com outro
   emissor; continua mudando o resto da configuração; o servidor troca direto. Prova: bloco 1 do cenário
   130; guarda "o gatilho recusa a troca por quem não é plataforma nem servidor".
2. Só o super-admin troca pela `fiscal_definir_provedor`; emissor desconhecido (22023), estabelecimento sem
   configuração (P0002) e nota do provedor esperando envio (55006) são recusados; a reserva que falhou antes
   de assinar não segura a troca. Prova: bloco 2 do cenário 130; guarda "fiscal_definir_provedor: só o
   super-admin (IS NOT TRUE)".
3. Só o service_role grava e lê o Token; o dono não lê nem grava a tabela nem as funções; cadastrada sem
   token é recusada; a mensagem sai sem o token; a recusa depois do cadastro mantém o token; o token novo
   substitui o antigo no mesmo segredo. Prova: bloco 3 do cenário 130; guarda "REVOKE de PUBLIC, anon e
   authenticated; EXECUTE só para o service_role" e "RLS ligada, sem policy".
4. A situação: admin e gerente do próprio estabelecimento veem, sem token nem id de segredo; caixa, garçom,
   dono desligado e login sem cadastro são recusados; a loja B vê só a própria situação e não mexe no
   emissor da A. Prova: bloco 4 do cenário 130.
5. A lista da plataforma é só do super-admin e não leva segredo. Prova: bloco 5 do cenário 130.
6. Visitante sem login não alcança nenhuma função nem a tabela. Prova: bloco 6 do cenário 130.
7. Apagar o estabelecimento apaga o segredo do Token e a linha do cadastro, e não toca no segredo de outro.
   Prova: bloco 7 do cenário 130; guarda "a nova contém a anterior linha a linha, na ordem" e "guarda o id
   do segredo antes da varredura e apaga do Vault depois".
8. Cada chamada é `POST {base}{Metodo}` com JSON; `UserToken` só no `AdicionarEmpresa`, `Token` nas outras;
   a rejeição da Sefaz volta como resposta, não como erro. Prova: `provedorFiscal.test.js`, bloco "Brasil
   NFe: chamadas".
9. Nenhum token sai em mensagem de erro; 401/403 é acesso, 5xx, rede e tempo esgotado são transmissão, 4xx
   é recusa sem o corpo cru; sem UserToken, o cadastro nem chama o provedor; base que não é https não cria
   adaptador. Prova: `provedorFiscal.test.js`, blocos "falhas viram erro legível" e
   "escolherProvedorFiscal".
10. A pendente é consultada pelo `IdentificadorInterno` antes de reenviar: autorizada e em processamento
    não reenviam; não encontrada manda o mesmo envio uma vez; consulta que falha continua pendente; nota
    antiga da mesma venda (outro número) conta como não encontrada. Prova: `provedorFiscal.test.js`, bloco
    "conciliarNotaPendente".
11. A tradução gera o `NotaFiscalEnvio` com os mesmos valores do XML do caminho direto (chave, itens,
    impostos, pagamentos, CPF), o `EmpresaEnvio` com o CSC do ambiente certo, e lê os retornos no desfecho
    de sempre. Prova: `brasilNfe.test.js`.
12. O provedor da configuração é lido sem quebrar o banco antigo (sem a coluna, vale Sefaz) e erro de
    leitura não vira Sefaz calada. Prova: `provedorFiscal.test.js`, bloco "provedorDaConfig".
13. Com `sefaz`, as quatro funções de nota seguem o caminho de antes: o desvio só entra quando o provedor
    lido é `brasilnfe`. Prova: leitura do diff (o único trecho novo no caminho direto é a leitura do
    provedor e o desvio).
14. Com `brasilnfe` e sem cadastro, a emissão recusa (412) antes de reservar número; a nota é registrada
    pendente antes de ir ao provedor; autorizada guarda o XML autorizado como `proc`. Prova: leitura de
    `emitir-nfce/pelaBrasilNfe.ts` (ordem: cadastro, itens, idempotência, montagem conferida, número,
    registro, envio); `brasilNfe.test.js`, "linhaDaNotaPeloProvedor".
15. A migration termina com a conferência DO e com `vigia_aceitar`, e aplica duas vezes. Prova: guarda;
    `rodar.sh` reaplica a 20270240.

## 6. Edge cases
- Função publicada antes da migration: o provedor lido falha com coluna inexistente e vale Sefaz direta.
- Certificado recusado depois do `AdicionarEmpresa`: o token fica guardado, a situação vai a `recusada`, e
  a próxima tentativa usa `EditarEmpresa`.
- Cadastro feito em homologação e configuração passada para produção: a emissão recusa até cadastrar de
  novo.
- Resposta do provedor perdida depois de autorizar: a linha fica pendente e o envio fica guardado pelo
  servidor; o reenvio (ou a nova tentativa da mesma venda) consulta, acha autorizada e fecha a nota sem
  mandar de novo. O caixa recebe "erro" e a venda vai para a fila (ajuste 1).
- Nota rejeitada e nova tentativa da mesma venda: número novo, mesmo `IdentificadorInterno`; o número
  rejeitado fica para a inutilização.
- Gravação do desfecho que falha depois da resposta: o envio guardado só sai quando a gravação deu certo,
  e a consulta reconcilia.
- Pendente da Sefaz direta de antes da troca: a emissão pelo provedor devolve a mesma nota (não emite
  outra); a troca de emissor é recusada enquanto ela existir.
- Inutilização pelo provedor de outro ano: recusada (o envio do provedor não tem o ano).

## 7. Ordem segura de publicação
1. Migration `20270240_provedor_fiscal.sql` no SQL Editor (a conferência no fim aborta se faltar ponta).
2. Segredo `BRASILNFE_USER_TOKEN` (só quando a conta existir).
3. Deploy das funções `provedor-fiscal`, `emitir-nfce`, `reenviar-nfce`, `cancelar-nfce`,
   `inutilizar-nfce`. Publicadas antes da migration, as quatro de nota seguem na Sefaz direta.
4. Telas da rodada 241.
Todo estabelecimento continua `sefaz` até o super-admin escolher, então nada muda para quem já usa.

## Resultado do build (2026-12-22)
Vistos falhando antes, pelo motivo certo: a tradução (`brasilNfe.test.js`, 35 de 37 com o módulo ainda
sem implementação), o adaptador (`provedorFiscal.test.js`, 27 de 27, e depois 1 a mais para a nota antiga
da mesma venda) e a guarda do SQL (19 de 21 sem a migration). Testes novos: 86 (37 da tradução, 28 do
adaptador, 21 da guarda); 47 conferências no cenário 130. `npm run lint` sem erro; `npm run build` limpo;
`npm run cenarios-banco` 1858 conferências, 0 falhas, com a 20270240 aplicando duas vezes. `npm test`:
8434 passam e 3 falham, todas por arquivo do integrador ou pelo número reservado, e não por comportamento:
- `migrationsNomeGuard`: 20270240 não é data de calendário (fevereiro não tem dia 40). O número foi o
  reservado para a rodada; renumerar (por exemplo para a próxima data livre) é do integrador, junto com o
  `vigia_aceitar` da última linha, o `rodar.sh` e a guarda nova, que leem o nome.
- `schemaSqlGuard` (2): `supabase/schema.sql` não descreve `tenant_provedor_fiscal`. O schema é do
  integrador.
Migration nova: `20270240_provedor_fiscal.sql`, ainda não aplicada no Supabase.

## Ajuste 1 da revisão

A revisão independente pediu cinco correções obrigatórias e quatro menores. Cada ponto foi conferido no
código antes de mexer; todos se confirmaram.

### Obrigatórios
1. **Crítico, o envio guardado ficava numa tabela que o caixa grava.** Confirmado:
   `nfce_emitidas_insert` e `nfce_emitidas_update` (20270105) deixam caixa, gerente e admin gravarem
   qualquer coluna, e a `conciliarNotaPendente` mandava o `envio_provedor` lido de lá direto ao
   `EnviarNotaFiscal`. As funções de nota gravam `nfce_emitidas` com o JWT de quem chamou, então nem dá
   para separar a gravação do servidor da do app nessa tabela. Correção: o envio saiu de `nfce_emitidas`
   (a coluna não é mais criada, e a primeira versão dela sai com `DROP COLUMN IF EXISTS`) e foi para
   `nfce_envio_provedor`, com RLS ligada, sem policy e sem grant para anon e authenticated, ligada ao id da
   nota e gravada, lida e descartada só por funções do service_role (`fiscal_guardar_envio_provedor`,
   `fiscal_ler_envios_provedor`, `fiscal_descartar_envio_provedor`). A guarda confere `Numero`, `Serie`,
   `TipoAmbiente` e `IdentificadorInterno` do envio com a nota e a nota com o estabelecimento; a
   `conciliarNotaPendente` confere de novo o identificador e o ambiente antes de mandar (segunda tranca).
   A "pendente do provedor" passa a ser a que tem envio guardado: é ela que segura a
   `fiscal_definir_provedor`, então a linha inventada pelo caixa não trava mais a troca. Linha pendente do
   emissor sem envio guardado é só consultada; não encontrada vira rejeitada, para a inutilização.
2. **Pendente do provedor virava cupom na tela de hoje.** Confirmado em `ModalCupomNfce` (`temCupom`
   inclui "pendente"). Correção: `respostaDaNotaPeloProvedor` devolve "erro" com
   `pendenteNoEmissor: true`, sem chave, sem `emit` e sem QR; o caixa põe a venda na fila
   (`useFinalizarPagamento`) e a nova tentativa cai na conciliação idempotente. A rodada 241 pode mostrar
   um estado próprio lendo `pendenteNoEmissor`, sem mudar este contrato.
3. **Nova tentativa de cadastro que falhava derrubava a emissão.** Confirmado: qualquer falha gravava
   "recusada" por cima de "cadastrada", e a emissão respondia 412, que o caixa lê como emissão desligada.
   Correção: o passo a passo saiu da função para `cadastrarNoProvedor` (`_shared/provedorFiscal.ts`,
   testado com fetch simulado). Com cadastro "cadastrada" e token, a falha do `EditarEmpresa` ou do
   `AlterarCertificado` mantém a situação, sem trocar o ambiente, e guarda só a mensagem; só quem nunca
   ficou cadastrado fica "recusada". Na emissão, sem cadastro valendo (ou em outro ambiente) a resposta é
   "sem_chave" com o que falta (`recusaDeCadastroParaEmitir`), sem gastar número, e não mais 412.
4. **O dono fugia da regra apagando a configuração, e a Sefaz podia duplicar a nota.** Confirmado:
   `fiscal_config_write_admin` é FOR ALL e o gatilho não olhava o DELETE. Correção: o gatilho vale também
   no DELETE e recusa o authenticated quando o emissor não é "sefaz". A emitir-nfce com Sefaz direta
   concilia antes, pelo emissor, a venda que tem envio guardado (`conciliarNotaDoEmissorAntesDaSefaz`),
   e só segue pela Sefaz se a nota do emissor foi rejeitada ou cancelada; sem token para conciliar,
   responde "erro" e nunca emite por cima. A reenviar-nfce com Sefaz direta concilia a fila do emissor
   antes da fila da Sefaz e devolve o resumo em `emissorDeNotas`. Discordância registrada: o gatilho não
   recusa o DELETE de quem já está em "sefaz" com pendente do provedor (como a revisão sugeria), porque
   apagar e recriar deixa "sefaz" do mesmo jeito, e a conciliação por envio guardado já vale para qualquer
   emissor; recusar ali só tiraria do dono um uso legítimo.
5. **Estabelecimento preso sem token.** Confirmado: sem `BuscarTodasEmpresas`, o "CNPJ já cadastrado" da
   próxima tentativa deixava "recusada" para sempre. Correção: o `AdicionarEmpresa` que falha por
   transmissão ou volta recusa (que não seja de acesso) chama `BuscarTodasEmpresas` com o UserToken
   (nome e retorno `EmpresaEnvio[]` conferidos no SDK npm brasilnfe 3.7.0), acha a empresa
   (`escolherEmpresaDaConta`), guarda o Token no Vault e segue com `EditarEmpresa` e
   `AlterarCertificado`. Decisão mais estrita que a sugerida: só serve a empresa de mesmo CNPJ **e**
   `CodigoInterno` igual ao id do estabelecimento. Mesmo CNPJ com outro `CodigoInterno` (ou sem) é de
   outro cadastro da conta da Kora: recusa com mensagem para o suporte, e o token dele nunca é usado.
   Aceitar só pelo CNPJ deixaria um estabelecimento tomar o token de outro com o mesmo CNPJ.

### Menores
- **Cancelamento sem desfecho claro**: corrigido. Falha de transmissão, `Status` 2 do
  `EventoNotaFiscalRetorno` ou a duplicidade de evento 573 consultam a nota pela chave
  (`cancelamentoPrecisaConsulta`); se o emissor diz cancelada, ela fica cancelada aqui.
- **Cobrança do provedor depois de apagar ou trocar o emissor**: registrado em `docs/07_APIS/brasilnfe.md`
  ("Sair do provedor") e no bloco 7 do checklist; o descadastro pelo servidor fica como resíduo.
- **408, 425 e 429 viravam recusa**: corrigido no `pedir`; agora são transmissão (a nota fica pendente).
- **Arquivo fora do território e número 20270240**: sem mudança. A spec é a pedida pelo fluxo; a
  renumeração e o `supabase/schema.sql` (agora com `tenant_provedor_fiscal` e `nfce_envio_provedor`) são do
  integrador.

### Critérios de aceite novos
16. O envio que vai ao emissor só sai de `nfce_envio_provedor`: o caixa não lê, não grava, não altera, não
    apaga a tabela nem chama as três funções; `nfce_emitidas` não tem a coluna do envio; o que o caixa
    altera na linha da nota não muda o envio lido; o envio que não confere (número, ambiente) ou de nota de
    outro estabelecimento não é guardado; a loja B não lê o da A. Prova: bloco 8 do cenário 130; guarda
    "o envio guardado da nota pendente, só do servidor".
17. A linha "do emissor" inventada pelo caixa não trava a troca de emissor; o envio guardado trava, mesmo
    com a linha da tela alterada para autorizada; descartado, a troca passa. Prova: blocos 2 e 8 do
    cenário 130.
18. A `conciliarNotaPendente` não manda envio cujo identificador ou ambiente não seja o da nota; sem envio,
    o número da nota decide se a consulta achou a nossa. Prova: `provedorFiscal.test.js`.
19. Pendente no emissor volta ao caixa como "erro", sem chave e sem dados de cupom. Prova:
    `brasilNfe.test.js`, "a resposta ao caixa".
20. Sem cadastro valendo ou em outro ambiente, a emissão responde "sem_chave" com o que falta. Prova:
    `brasilNfe.test.js`, "emitir sem cadastro valendo"; leitura de `emitir-nfce/pelaBrasilNfe.ts`, passo 3b (passo 1 antes do ajuste 2).
21. Nova tentativa que falha mantém "cadastrada" (sem trocar o ambiente); quem nunca ficou cadastrado fica
    "recusada"; o Token é recuperado pelo `BuscarTodasEmpresas` só com mesmo CNPJ e `CodigoInterno`; o de
    outro cadastro nunca. Prova: `provedorFiscal.test.js`, "cadastrarNoProvedor".
22. O dono não apaga a configuração de quem emite pelo emissor; quem está na Sefaz continua apagando.
    Prova: bloco 8 do cenário 130; guarda "o gatilho recusa o DELETE".
23. Com Sefaz direta, a venda com envio guardado é conciliada pelo emissor antes e nunca sai outra nota
    pela Sefaz por cima; a reenviar-nfce concilia essa fila também. Prova: leitura de
    `emitir-nfce/index.ts` (3b), `emitir-nfce/pelaBrasilNfe.ts` (`conciliarNotaDoEmissorAntesDaSefaz`) e
    `reenviar-nfce/index.ts`.
24. Cancelamento sem desfecho claro consulta a nota e grava cancelada quando o emissor diz cancelada; 408,
    425 e 429 são transmissão. Prova: `brasilNfe.test.js`, "cancelamento que precisa de consulta";
    `provedorFiscal.test.js`.
25. Apagar o estabelecimento apaga também o envio guardado. Prova: bloco 7 do cenário 130.

### Resultado do ajuste 1 (2026-12-22)
Vistos falhando antes, pelo motivo certo: 27 testes da tradução e do adaptador (funções e comportamentos
ainda inexistentes), 9 da guarda contra a migration da primeira versão, e o cenário 130 parando em "a
linha do emissor inventada pelo caixa não trava a troca" com a migration da primeira versão. Testes novos:
31 (11 da tradução, 14 do adaptador, 6 da guarda), mais 5 existentes reescritos (2 da linha da nota, 3 da
guarda); o cenário 130 foi de 47 para 71 conferências. `npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 1882
conferências, 0 falhas, com a 20270240 aplicando duas vezes. `npm test`: 8465 passam e 3 falham, as
mesmas do build (número reservado e `supabase/schema.sql`, do integrador), agora com
`nfce_envio_provedor` também na lista do `schemaSqlGuard`.

## Ajuste 2 da revisão

A revisão independente do ajuste 1 pediu uma correção obrigatória e duas menores. Cada ponto foi conferido
no código antes de mexer; os três se confirmaram.

### Obrigatório
1. **O reenvio descartava o envio guardado mesmo quando a gravação da nota falhava.** Confirmado: no laço das
   notas com envio guardado, `reenviar-nfce/pelaBrasilNfe.ts` chamava `descartarEnvioDoProvedor` sempre que o
   desfecho não era "pendente", e o `atualizarLinha` da `reenviar-nfce/index.ts` só registrava o erro. A
   linha ficava pendente, com provedor "brasilnfe", sem XML e sem envio guardado; a
   `conciliarNotaDoEmissorAntesDaSefaz` devolvia null (não havia envio) e a idempotência da Sefaz ignora
   pendente sem XML assinado (`escolherNotaReaproveitavel([{status:'pendente',provedor:'brasilnfe',xml_tipo:null}])`
   devolve null). Com a Sefaz direta, a venda saía com uma segunda NFC-e. Correção em duas trancas:
   - `atualizarLinha` devolve se gravou, e o reenvio só descarta o envio quando gravou (como a emitir-nfce
     já fazia). A gravação que falha conta em `falhas` e o envio continua;
   - a `conciliarNotaDoEmissorAntesDaSefaz` trata também a linha pendente do emissor sem envio guardado da
     mesma venda: consulta pelo `IdentificadorInterno` e pelo número (envio null, só consulta, como o
     caminho sem envio já fazia). Autorizada lá volta como a nota da venda; em processamento, ou consulta
     que falha, volta "erro" com `pendenteNoEmissor`; não encontrada vira rejeitada (número para a
     inutilização) e a Sefaz segue. Sem emissor ligado no servidor, mas com token, recusa e não emite por
     cima. Estabelecimento que nunca teve token no emissor não pode ter nota lá: a linha não segura a venda
     (e uma linha inventada pelo caixa não trava a Sefaz de quem nunca usou o emissor). A reenviar-nfce com
     a Sefaz direta (`sefazDireta`, antes `soGuardadas`) passa a consultar também essas linhas, para elas
     não ficarem paradas.
   Discordância registrada: a `fiscal_definir_provedor` continua olhando só o envio guardado, sem a migration
   mudar. Contar a linha pendente com provedor "brasilnfe" desfaria o critério 17 (a linha que o caixa
   inventa travaria a troca de emissor), e a revisão aceitava a alternativa de tratar o caso ao menos na
   emissão pela Sefaz. Com a primeira tranca, a gravação que falha não perde mais o envio, e a troca continua
   travada; a linha sem envio que ainda aparecer (inventada, ou de antes do ajuste 1) é conciliada pela
   segunda tranca na emissão e no reenvio, qualquer que seja o emissor. A conferência do cenário 130 ("com o
   envio descartado pelo servidor, a troca volta a passar") continua certa: ela descreve o descarte feito
   pelo servidor depois de gravar.

### Menores
- **Envio guardado órfão travava a troca de emissor para sempre.** Confirmado: a `reivindicarLinha` exige
  "pendente", então o envio de uma nota já autorizada (descarte que falhou) caía em `travadas` a cada passada.
  Corrigido no reenvio, sem mudar a migration: a situação da nota de cada envio guardado é lida pelo id
  (a fila pendente é só um lote); a que não está pendente é conferida no emissor só consultando, sem
  reivindicar e sem mandar de novo (`conferirEnvioSemNotaPendente`). Autorizada ou cancelada no emissor: a
  linha que ainda não diz isso volta a ser a do emissor e o envio sai quando gravou; linha já fechada só
  descarta. Rejeitada ou não encontrada no emissor: descarta, a não ser que a linha diga que a nota vale
  (aí não mexe em nada e conta em `falhas`, caso para o suporte). Em processamento: continua esperando.
  Sobra como resíduo a linha apagada pelo app com a nota valendo no emissor (não há onde gravar).
- **A recusa por cadastro rodava antes da idempotência.** Confirmado. Corrigido: a emissão pelo emissor lê
  as notas da venda, devolve a autorizada e concilia as pendentes com o token antes da
  `recusaDeCadastroParaEmitir`, que agora só vale na hora de reservar número novo.
- Achado do próprio ajuste: com a Sefaz direta, a emissão e o reenvio passam a ler `nfce_emitidas` com a
  coluna `provedor` sempre. Função publicada antes da migration (a ordem segura publica as funções antes)
  receberia erro 42703 em toda venda; esse erro vale como "não há nota do emissor" e a Sefaz segue. Outra
  falha de leitura na emissão responde 500 (o caixa põe na fila), para a Sefaz nunca emitir às cegas.

### Critérios de aceite novos
26. O reenvio só descarta o envio guardado quando gravou o desfecho na nota; a gravação que falha mantém o
    envio. Prova: `conciliacaoNoServidor.test.js`, "o envio guardado só sai quando a nota foi gravada"; a
    emitir-nfce também ("a gravação da conciliação falha").
27. Com a Sefaz direta, a venda com linha pendente do emissor sem envio guardado é consultada antes (nunca
    mandada) e não sai outra nota pela Sefaz enquanto o emissor não disser que não a tem; sem token nenhum,
    a linha não segura a venda; sem emissor ligado mas com token, recusa. A reenviar-nfce com Sefaz direta
    consulta essas linhas. Prova: `conciliacaoNoServidor.test.js`, "emissão pela Sefaz direta" e "reenvio
    com a Sefaz direta".
28. Envio guardado de nota que não está mais pendente é conferido no emissor sem reivindicar e sem mandar
    de novo, e sai quando o emissor e a linha concordam; contradição não mexe em nada. Prova:
    `conciliacaoNoServidor.test.js`, "envio guardado cuja nota não está mais pendente".
29. A venda que já tem nota recebe a própria nota, e a pendente do emissor é conciliada, mesmo com o
    cadastro em outro ambiente; "sem_chave" só para nota nova, sem gastar número. Prova:
    `conciliacaoNoServidor.test.js`, "a recusa de cadastro vale só para reservar número novo".
30. Banco sem a coluna `provedor` não muda nada na Sefaz direta. Prova: `conciliacaoNoServidor.test.js`,
    "banco ainda sem a coluna provedor".

### Resultado do ajuste 2 (2026-12-22)
Vistos falhando antes, pelo motivo certo: 15 dos 22 testes de `conciliacaoNoServidor.test.js` com o
código do ajuste 1 (entre eles "a gravação do desfecho falha", com o envio descartado), e os 2 do banco sem
a coluna também ao desfazer só essa parte da correção (um deles já entre os 15). Os outros 6 guardam o que já funcionava (gravação que dá
certo descarta, venda sem nota do emissor não lê o cadastro, nota nova sem cadastro recebe "sem_chave").
Testes novos: 22, que exercitam as funções do servidor com o banco em memória, o emissor simulado e as funções do
service_role trocadas por dublês. `npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco`
1882 conferências, 0 falhas (a migration não mudou neste ajuste). `npm test`: 8487 passam e 3 falham, as
mesmas do ajuste 1 (número reservado e `supabase/schema.sql`, do integrador).

## Resíduos
- **Só RS**: a conferência de UF (`enderecosDaSefaz`) continua comum; outra UF pelo provedor pede tirar a
  conferência do caminho do provedor.
- **Segredos do certificado ao apagar o estabelecimento**: a `apagar_dados_estabelecimento` (desde antes
  desta rodada) não apaga o certificado, a senha e o CSC do Vault; esta rodada só acrescentou o Token.
- **Descadastro no provedor ao apagar ou trocar o emissor**: manual (painel ou `DeletarEmpresa`), documentado;
  um descadastro feito pelo servidor fica para quando houver cliente real.
- **Empresa criada à mão no painel do provedor** (sem o `CodigoInterno` do estabelecimento): a recuperação
  do token recusa como "outro cadastro"; o suporte acerta o `CodigoInterno` no painel.
- **Número sem registro se o INSERT da pendente falhar**: a função responde 500 sem chamar o provedor, mas
  o número reservado fica sem linha (como no caminho direto quando o banco cai no meio). Se o envio não
  for guardado depois do INSERT, a linha vira rejeitada ("não foi enviada ao emissor") e o número vai para
  a inutilização.
- **A troca direta pelo service_role não confere nota pendente**: só a `fiscal_definir_provedor` confere;
  a conciliação por envio guardado cobre o caso na emissão e no reenvio.
- **Linha da nota que o caixa sabota**: o caixa ainda grava `nfce_emitidas` (a tabela é do app, e a policy
  `nfce_emitidas_tenant_isolation` FOR ALL deixa qualquer usuário do estabelecimento mexer). Ele não muda o
  que vai ao emissor. Desde o ajuste 2, a linha de uma pendente marcada como rejeitada volta a ser a do
  emissor no reenvio; marcada como autorizada com a nota ainda sem desfecho, o envio continua segurando a
  troca até o emissor responder. Ficam para o suporte: a linha apagada com a nota valendo no emissor (o
  envio guardado segura a troca de emissor, e não há linha onde gravar) e a linha que diz autorizada com o
  emissor dizendo que não tem a nota. Também continua podendo marcar uma linha da Sefaz como pendente com
  XML assinado, o que segura a troca de emissor (o mesmo de antes desta rodada). Fechar a policy é mudança
  de outra tabela e de outras telas, fora desta rodada.
- **`IdentificadorInterno` repetido entre notas da mesma venda**: a confirmar com o fornecedor (docs).
- **A leitura do provedor nas funções**: com `sefaz`, a emitir-nfce faz três leituras a mais (o provedor,
  o envio guardado da venda e, desde o ajuste 2, as notas da venda) e a reenviar-nfce duas (os envios
  guardados e as pendentes do emissor); banco sem as funções novas vale como sem envio guardado, e sem a
  coluna `provedor` como sem nota do emissor. Outra falha na emitir-nfce responde 500 (o caixa põe na fila); na
  reenviar-nfce não segura a fila da Sefaz.

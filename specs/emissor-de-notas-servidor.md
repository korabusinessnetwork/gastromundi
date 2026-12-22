# Emissor de notas por provedor (Brasil NFe), lado do servidor

## 1. Escopo
O estabelecimento passa a poder emitir a NFC-e por um emissor de notas (a Brasil NFe), além do caminho
direto na Sefaz, que continua existindo e é o padrão. Esta rodada faz o lado do servidor: banco,
adaptador do provedor, cadastro de cada estabelecimento no provedor e a emissão. As telas são da rodada
241, que roda em paralelo e consome o contrato abaixo.

- **Banco** (`20270305_provedor_fiscal.sql`):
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
    mandar o mesmo número) fica em `nfce_envio_provedor`, só do servidor (ajuste 1, abaixo). Desde o
    ajuste 3, o gatilho `nfce_emitidas_identidade_protegida` (BEFORE UPDATE) recusa que o usuário do app
    troque o id ou o provedor de uma linha.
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
- Docs: `docs/07_APIS/brasilnfe.md`, bloco 7 do `docs/NFCE_CHECKLIST_GO_LIVE.md`, decisão 057.

## 2. Fora de escopo
- As telas (Console, Configuração fiscal, situação do emissor): rodada 241.
- Preço e o portão do adicional (o dono decide se a nota fica no pacote ou à parte).
- Emitir nota de verdade, nem em homologação (decisão 054), e qualquer chamada real ao provedor.
- Outra UF além do RS: a conferência de UF continua comum aos dois caminhos.
- `BuscarEmpresa`, webhook do provedor, NF-e modelo 55.
- O Jarvas.

## 3. Origem e decisões que este item honra
- Rodada 240. Decisão 057 (nova): emissor por estabelecimento, Sefaz direta como padrão.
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
- `supabase/migrations/20270305_provedor_fiscal.sql` (nova)
- `scripts/cenarios-banco/135-provedor-fiscal.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a migration
  na lista de reaplicar)
- `supabase/functions/_shared/provedorFiscal.ts` (novo)
- `supabase/functions/_shared/credenciaisFiscais.ts` (só exports novos: `carregarTokenDoProvedor`,
  `gravarSituacaoDoProvedor`, `lerProvedorDoEstabelecimento`, `provedorFiscalDoServidor` e, no ajuste 1,
  `guardarEnvioDoProvedor`, `lerEnviosDoProvedor`, `descartarEnvioDoProvedor`; no ajuste 3,
  `carregarCscDoEmitente` e os booleanos `temSenha` e `temCsc` no retorno recusado de
  `carregarCredenciaisDoEmitente`)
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
   de assinar não segura a troca. Prova: bloco 2 do cenário 135; guarda "fiscal_definir_provedor: só o
   super-admin (IS NOT TRUE)".
3. Só o service_role grava e lê o Token; o dono não lê nem grava a tabela nem as funções; cadastrada sem
   token é recusada; a mensagem sai sem o token; a recusa depois do cadastro mantém o token; o token novo
   substitui o antigo no mesmo segredo. Prova: bloco 3 do cenário 135; guarda "REVOKE de PUBLIC, anon e
   authenticated; EXECUTE só para o service_role" e "RLS ligada, sem policy".
4. A situação: admin e gerente do próprio estabelecimento veem, sem token nem id de segredo; caixa, garçom,
   dono desligado e login sem cadastro são recusados; a loja B vê só a própria situação e não mexe no
   emissor da A. Prova: bloco 4 do cenário 135.
5. A lista da plataforma é só do super-admin e não leva segredo. Prova: bloco 5 do cenário 135.
6. Visitante sem login não alcança nenhuma função nem a tabela. Prova: bloco 6 do cenário 135.
7. Apagar o estabelecimento apaga o segredo do Token e a linha do cadastro, e não toca no segredo de outro.
   Prova: bloco 7 do cenário 135; guarda "a nova contém a anterior linha a linha, na ordem" e "guarda o id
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
14. Com `brasilnfe` e sem cadastro, a emissão recusa ("sem_chave" desde o ajuste 1, não mais 412) antes de
    reservar número; a nota é registrada
    pendente antes de ir ao provedor; autorizada guarda o XML autorizado como `proc` (sem XML no retorno,
    ver o critério 34). Prova: leitura de
    `emitir-nfce/pelaBrasilNfe.ts` (ordem: cadastro, itens, idempotência, montagem conferida, número,
    registro, envio); `brasilNfe.test.js`, "linhaDaNotaPeloProvedor".
15. A migration termina com a conferência DO e com `vigia_aceitar`, e aplica duas vezes. Prova: guarda;
    `rodar.sh` reaplica a 20270305.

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
- Gravação do desfecho que falha depois da resposta, ou que não atinge linha nenhuma (ajuste 3): o envio
  guardado só sai quando a gravação deu certo em exatamente uma linha, e a consulta reconcilia.
- Pendente da Sefaz direta de antes da troca: a emissão pelo provedor devolve a mesma nota (não emite
  outra); a troca de emissor é recusada enquanto ela existir.
- Inutilização pelo provedor de outro ano: recusada (o envio do provedor não tem o ano).

## 7. Ordem segura de publicação
1. Migration `20270305_provedor_fiscal.sql` no SQL Editor (a conferência no fim aborta se faltar ponta).
2. Segredo `BRASILNFE_USER_TOKEN` (só quando a conta existir).
3. Deploy das funções `provedor-fiscal`, `emitir-nfce`, `reenviar-nfce`, `cancelar-nfce`,
   `inutilizar-nfce`. Publicadas antes da migration, as quatro de nota seguem na Sefaz direta.
4. Telas da rodada 241.
Todo estabelecimento continua `sefaz` até o super-admin escolher, então nada muda para quem já usa.

## Resultado do build (2026-12-22)
Vistos falhando antes, pelo motivo certo: a tradução (`brasilNfe.test.js`, 35 de 37 com o módulo ainda
sem implementação), o adaptador (`provedorFiscal.test.js`, 27 de 27, e depois 1 a mais para a nota antiga
da mesma venda) e a guarda do SQL (19 de 21 sem a migration). Testes novos: 86 (37 da tradução, 28 do
adaptador, 21 da guarda); 47 conferências no cenário 135. `npm run lint` sem erro; `npm run build` limpo;
`npm run cenarios-banco` 1858 conferências, 0 falhas, com a 20270305 aplicando duas vezes. `npm test`:
8434 passam e 3 falham, todas por arquivo do integrador ou pelo número reservado, e não por comportamento:
- `migrationsNomeGuard`: 20270305 não é data de calendário (fevereiro não tem dia 40). O número foi o
  reservado para a rodada; renumerar (por exemplo para a próxima data livre) é do integrador, junto com o
  `vigia_aceitar` da última linha, o `rodar.sh` e a guarda nova, que leem o nome.
- `schemaSqlGuard` (2): `supabase/schema.sql` não descreve `tenant_provedor_fiscal`. O schema é do
  integrador.
Migration nova: `20270305_provedor_fiscal.sql`, ainda não aplicada no Supabase.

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
- **Arquivo fora do território e número 20270305**: sem mudança. A spec é a pedida pelo fluxo; a
  renumeração e o `supabase/schema.sql` (agora com `tenant_provedor_fiscal` e `nfce_envio_provedor`) são do
  integrador.

### Critérios de aceite novos
16. O envio que vai ao emissor só sai de `nfce_envio_provedor`: o caixa não lê, não grava, não altera, não
    apaga a tabela nem chama as três funções; `nfce_emitidas` não tem a coluna do envio; o que o caixa
    altera na linha da nota não muda o envio lido; o envio que não confere (número, ambiente) ou de nota de
    outro estabelecimento não é guardado; a loja B não lê o da A. Prova: bloco 8 do cenário 135; guarda
    "o envio guardado da nota pendente, só do servidor".
17. A linha "do emissor" inventada pelo caixa não trava a troca de emissor; o envio guardado trava, mesmo
    com a linha da tela alterada para autorizada; descartado, a troca passa. Prova: blocos 2 e 8 do
    cenário 135.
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
    Prova: bloco 8 do cenário 135; guarda "o gatilho recusa o DELETE".
23. Com Sefaz direta, a venda com envio guardado é conciliada pelo emissor antes e nunca sai outra nota
    pela Sefaz por cima; a reenviar-nfce concilia essa fila também. Prova: leitura de
    `emitir-nfce/index.ts` (3b), `emitir-nfce/pelaBrasilNfe.ts` (`conciliarNotaDoEmissorAntesDaSefaz`) e
    `reenviar-nfce/index.ts`.
24. Cancelamento sem desfecho claro consulta a nota e grava cancelada quando o emissor diz cancelada; 408,
    425 e 429 são transmissão. Prova: `brasilNfe.test.js`, "cancelamento que precisa de consulta";
    `provedorFiscal.test.js`.
25. Apagar o estabelecimento apaga também o envio guardado. Prova: bloco 7 do cenário 135.

### Resultado do ajuste 1 (2026-12-22)
Vistos falhando antes, pelo motivo certo: 27 testes da tradução e do adaptador (funções e comportamentos
ainda inexistentes), 9 da guarda contra a migration da primeira versão, e o cenário 135 parando em "a
linha do emissor inventada pelo caixa não trava a troca" com a migration da primeira versão. Testes novos:
31 (11 da tradução, 14 do adaptador, 6 da guarda), mais 5 existentes reescritos (2 da linha da nota, 3 da
guarda); o cenário 135 foi de 47 para 71 conferências. `npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 1882
conferências, 0 falhas, com a 20270305 aplicando duas vezes. `npm test`: 8465 passam e 3 falham, as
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
   segunda tranca na emissão e no reenvio, qualquer que seja o emissor. A conferência do cenário 135 ("com o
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

## Ajuste 3 da revisão

Pontos confirmados por um verificador independente contra o commit 2cc8d024. Cada um foi conferido de
novo no código antes de mexer; os seis se confirmaram. Nenhuma discordância.

### O que mudou
1. **B-01, gravação que não atinge linha contava como gravada (risco de NFC-e em dobro).** Confirmado:
   `atualizarNota` (emitir) e `atualizarLinha` (reenviar) faziam `update().eq('id')` sem `.select()` e
   devolviam `!error`. Com RLS filtrando pelo papel de um JWT desatualizado, linha apagada ou id trocado
   pelo PATCH do PostgREST, o UPDATE não dá erro e não muda nada; o envio guardado saía e a próxima
   emissão podia sair com outra nota. Correção: as duas fazem `.update(patch).eq('id', id).select('id')` e
   só contam como gravada com exatamente uma linha. O `atualizarLinha` saiu da `reenviar-nfce/index.ts` para
   `atualizarLinhaDaNota` (exportada de `reenviar-nfce/pelaBrasilNfe.ts`), para o teste exercitar a função
   de verdade; o caminho direto da Sefaz usa a mesma e ignora o retorno, como antes. Na emissão, o envio
   guardado cuja linha não existe mais pelo id só é consultado, nunca mandado de novo nem descartado; no
   reenvio, a mesma linha conta em `falhas` e o envio fica (antes, com o emissor dizendo "não encontrada",
   o envio saía). No banco, o gatilho `nfce_emitidas_identidade_protegida` (BEFORE UPDATE, por
   `current_user` como o `tenant_fiscal_provedor_protegido`) recusa para `authenticated` e `anon` a troca
   do id (`NEW.id IS DISTINCT FROM OLD.id`) e a troca do provedor. As funções do servidor gravam com o JWT
   de quem chamou e mandam sempre o mesmo provedor da linha, então passam; o service_role passa. A coluna
   `envio_provedor` continua fora de `nfce_emitidas` (a conferência da migration e o cenário cobram).
2. **Linha que não estava pendente recebia reenvio na emissão (risco de NFC-e em dobro).** Confirmado: a
   `conciliarPendentesDaVenda` percorria os envios guardados sem ler a situação da linha e, com "não
   encontrada" ou outro número, mandava o envio de novo e gravava por cima de cancelada ou autorizada; e a
   `conciliarNotaDoEmissorAntesDaSefaz` conciliava antes de olhar se a venda já tinha nota autorizada.
   Correção: a situação de cada envio guardado é lida pelo id (`lerSituacaoPeloId`; falha de leitura lança
   e a emissão responde 500, o caixa põe na fila). Só a linha pendente pode receber o envio de novo; a que
   não está pendente passa pela `conferirEnvioDeLinhaFechada`: só consulta (envio null, pelo número),
   nada é gravado por cima de cancelada ou autorizada, a linha rejeitada pelo app volta a ser a do emissor
   quando ele diz autorizada ou cancelada (e o envio sai quando gravou), e em processamento a venda fica
   segura sem gravar. Com a Sefaz direta, a venda que já tem nota autorizada, por qualquer caminho, recebe
   essa nota antes de qualquer conciliação, sem falar com o emissor.
3. **S-1, senha do certificado e CSC na mensagem.** Confirmado: o `pedir` mascarava a resposta 4xx só com
   o Token, o UserToken e a conta; a senha só era mascarada no 200 com status falso, e o CSC em nenhum
   ramo. Correção: `pedir` recebe os segredos da chamada (`enviarCertificado` com a senha;
   `cadastrarEmpresa` e `editarEmpresa` com os dois CSC, por `segredosDaEmpresa`) e usa a lista em todos
   os ramos; o 200 com status falso e os avisos usam a mesma lista. A `cadastrarNoProvedor` mascara de novo
   (token, senha e CSC) antes de gravar e de responder.
4. **A-02, autorizada sem XML ficava sem QR para sempre.** Confirmado: `Base64Xml` é opcional no retorno
   do `EnviarNotaFiscal`, e a linha era gravada autorizada sem XML e sem `url_qrcode`. Correção:
   `completarArquivosDaAutorizada` (`_shared/provedorFiscal.ts`): sem XML ou sem QR legível, consulta a
   nota pela chave com `RetornarArquivos` e usa o XML e o QR da mesma nota autorizada; se o QR ainda
   falta, monta no servidor com `montarQrCodeNfce` e o CSC do cofre (`carregarCscDoEmitente`, sem abrir o
   certificado), como o caminho direto faz (`montadorDeQr`, só quando a nota é do ambiente da URL de
   consulta). Vale na emissão e em toda conciliação (emitir e reenviar, que agora lê o `csc_id` da
   configuração). Falha em qualquer passo não muda o desfecho. "`EnviarNotaFiscal` sempre devolve
   `Base64Xml`?" entrou nos pontos a confirmar de `docs/07_APIS/brasilnfe.md`.
5. **A-03, a lista do que falta pedia o que já estava no cofre.** Confirmado: `temSenha` e `temCsc`
   dependiam de `credenciais.ok`. Correção: `carregarCredenciaisDoEmitente` devolve `temSenha` e `temCsc`
   (só booleanos) também quando o certificado falta ou é recusado, e a `provedor-fiscal` monta a lista por
   `presencaDasCredenciais` (`brasilNfe.js`): com o certificado recusado e a senha e o CSC guardados, o 412
   pede só "certificado digital válido".
6. **A-04, mensagens de tela.** Confirmado. Correção: o código HTTP sai do texto (vai só para o log, sem
   segredo); "O emissor de notas recusou" não se repete (`motivoDaFalha` só prefixa o que não começa pela
   frase do emissor); o 401/403 com o UserToken vira "A conta da Kora no emissor de notas não foi aceita.
   Fale com o suporte da Kora." (`daContaDaKora`), e a `provedor-fiscal` responde 502 com a dica "Fale com
   o suporte da Kora."; o 500 responde a dica "Tente de novo em alguns minutos. Se continuar, fale com o
   suporte da Kora." (o detalhe técnico continua só no log). Os status do contrato não mudaram (200, 401,
   403, 412, 502, 503, e o 500 de falha inesperada). Sem travessão nem emoji.

### Critérios de aceite novos
31. Gravar a nota só conta com exatamente uma linha atingida, na emissão e no reenvio; o UPDATE sem erro e
    sem linha mantém o envio guardado; o envio de linha que não existe mais pelo id só é consultado, nunca
    mandado de novo nem descartado. Prova: `conciliacaoNoServidor.test.js`, "gravação que não atinge linha
    nenhuma conta como não gravada" (5 casos, entre eles "o id da linha do envio foi trocado no app").
32. O usuário do app não troca o id nem o provedor de uma linha de `nfce_emitidas`; a gravação com o mesmo
    provedor e a linha da Sefaz continuam passando; o service_role passa; a coluna do envio continua fora
    da tabela. Prova: bloco 9 do cenário 135 (9 conferências); guarda "o id e o provedor da linha da nota
    não mudam pelo app"; conferência DO da migration.
33. Na emissão, a linha que não está pendente só é consultada: cancelada não recebe reenvio nem gravação
    (P-B); com a Sefaz direta, a venda autorizada recebe a própria nota sem falar com o emissor (P-C);
    rejeitada pelo app com outra nota no emissor não recebe reenvio nem gravação, e com a nota autorizada
    no emissor volta a ser a do emissor (P-D). Prova: `conciliacaoNoServidor.test.js`, "na emissão, linha
    que não está pendente só é consultada".
34. A autorizada sem XML é consultada pela chave com os arquivos e grava o XML e o QR que vierem; sem XML
    na consulta, o QR é montado com o CSC do cofre, sem o CSC na URL; com XML e QR na resposta, nem
    consulta. Prova: `conciliacaoNoServidor.test.js`, "nota autorizada sem o XML no retorno";
    `provedorFiscal.test.js`, "a autorizada sem XML é completada antes de gravar".
35. A senha do certificado e os dois CSC nunca voltam na mensagem: 4xx e 200 com status falso no
    `AlterarCertificado`, no `AdicionarEmpresa` e no `EditarEmpresa`, e o que a `cadastrarNoProvedor` grava
    e responde, inclusive o aviso de sucesso. Prova: `provedorFiscal.test.js`, "a senha do certificado e
    o CSC nunca voltam na mensagem".
36. Com o certificado recusado e a senha e o CSC no cofre, a lista do que falta tem só o certificado
    válido; nenhum valor de segredo sai da conferência. Prova: `brasilNfe.test.js`, "ajuste 3 (A-03)".
37. Nenhuma mensagem de tela leva código HTTP nem repete "O emissor de notas recusou"; o 401 do
    `AdicionarEmpresa` diz que a conta da Kora não foi aceita e a dica é o suporte; o 500 da
    `provedor-fiscal` tem a dica de tentar de novo. Prova: `provedorFiscal.test.js`, "mensagens de tela sem
    código HTTP" (o último caso lê `provedor-fiscal/index.ts`).

### Resultado do ajuste 3 (2026-12-22)
Vistos falhando antes, pelo motivo certo: 10 de `conciliacaoNoServidor.test.js` com o código do ajuste 2
(o envio descartado com o UPDATE sem linha, o reenvio mandado para a linha cancelada, rejeitada ou de id
trocado, a conciliação antes da autorizada, a nota sem QR); 11 de `provedorFiscal.test.js` com o
adaptador do ajuste 2 (senha e CSC no texto, código HTTP, prefixo repetido, conta da Kora, funções
inexistentes); 2 de `brasilNfe.test.js` (`presencaDasCredenciais` inexistente); 3 da guarda contra a
migration do ajuste 2; e o cenário 135 parando em "o gatilho que protege o id e o provedor está em
nfce_emitidas" com a migration do ajuste 2. Testes novos: 28 (11 da conciliação, 12 do adaptador, 2 da
tradução, 3 da guarda); 2 dos novos guardam o que já funcionava (P-D com a nota autorizada no emissor e o
200 com status falso do certificado). O cenário 135 foi de 71 para 80 conferências. `npm run lint` sem
erro; `npm run build` limpo; `npm run cenarios-banco` 1891 conferências, 0 falhas, com a 20270305
aplicando duas vezes. `npm test`: 8515 passam e 3 falham, as mesmas de antes (número reservado e
`supabase/schema.sql`, do integrador).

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
  que vai ao emissor e, desde o ajuste 3, não troca o id nem o provedor da linha (gatilho
  `nfce_emitidas_identidade_protegida`); ainda pode inserir uma linha marcada como do emissor, que não trava
  nada (critério 17). Desde o ajuste 2, a linha de uma pendente marcada como rejeitada volta a ser a do
  emissor no reenvio; marcada como autorizada com a nota ainda sem desfecho, o envio continua segurando a
  troca até o emissor responder. Ficam para o suporte: a linha apagada com a nota valendo no emissor (o
  envio guardado segura a troca de emissor, e não há linha onde gravar) e a linha que diz autorizada com o
  emissor dizendo que não tem a nota. Também continua podendo marcar uma linha da Sefaz como pendente com
  XML assinado, o que segura a troca de emissor (o mesmo de antes desta rodada). Fechar a policy é mudança
  de outra tabela e de outras telas, fora desta rodada.
- **`IdentificadorInterno` repetido entre notas da mesma venda**: a confirmar com o fornecedor (docs).
- **A leitura do provedor nas funções**: com `sefaz`, a emitir-nfce faz três leituras a mais (o provedor,
  o envio guardado da venda e, desde o ajuste 2, as notas da venda; desde o ajuste 3, mais a situação das
  linhas pelo id, só quando há envio guardado) e a reenviar-nfce duas (os envios
  guardados e as pendentes do emissor); banco sem as funções novas vale como sem envio guardado, e sem a
  coluna `provedor` como sem nota do emissor. Outra falha na emitir-nfce responde 500 (o caixa põe na fila); na
  reenviar-nfce não segura a fila da Sefaz.

## Integração (junção das rodadas 240 e 241)

- A migration foi renumerada de 20270240 (número reservado, não é data) para `20270305_provedor_fiscal`, junto com o `vigia_aceitar`, o `rodar.sh`, a guarda, as docs e os specs. O `supabase/schema.sql` ganhou `nfce_envio_provedor`, `tenant_provedor_fiscal` e as colunas `provedor` de `tenant_fiscal_config` e `nfce_emitidas`.
- Corrigido na junção (revisão do ajuste 3): no reenvio, a linha cancelada com a nota autorizada no emissor mantinha só a emissão segura; o reenvio descartava o envio e a venda seguinte saía com outra nota. Agora o reenvio também guarda o envio e conta falha, como a emissão. Teste em `conciliacaoNoServidor.test.js`.
- Corrigido na junção: com a conta da Kora recusada, o 502 trazia a mesma frase em `erro` e `dica`, e a tela mostrava as duas. A dica agora diz que o problema é na conta da Kora, não nos dados do estabelecimento.

### Resíduos aceitos na junção (revisão do ajuste 3)

1. Se a consulta pela chave e a leitura do CSC falham juntas, a nota autorizada sem XML fica sem QR e o envio sai. Raro (duas falhas seguidas); o suporte reimprime depois de consultar a chave.
2. O QR montado no servidor é sempre o de emissão normal. O envio manda tpEmis 1, então só erraria se o emissor devolvesse chave de contingência.
3. Em `cancelar-nfce/pelaBrasilNfe.ts`, a gravação do cancelamento confirmado não confere que atingiu a linha. Não gera nota em dobro, mas a tela pode dizer cancelada com a linha ainda autorizada.
4. `carregarCscDoEmitente` lê as credenciais inteiras para pegar o CSC, a cada nota que precisa de QR montado no servidor.
5. Dois testes de P-D afirmam que a emissão não foi chamada, mas param antes por falta de numeração no banco simulado; o que provam é que o envio guardado não foi reenviado.

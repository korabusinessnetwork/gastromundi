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
  - `nfce_emitidas.provedor` e `nfce_emitidas.envio_provedor`: a nota que saiu pelo emissor e, enquanto
    pendente, o envio guardado para o reenvio mandar o mesmo número.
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
  - `nfce_emitidas` ganhou `provedor` e `envio_provedor` (fora da lista do pedido, necessárias para a
    conciliação sem duplicar);
  - o gatilho decide por `current_user` e não é SECURITY DEFINER (padrão da 20270130);
  - a troca de emissor é recusada com nota pendente da Sefaz (XML assinado) ou do provedor; a reserva que
    falhou antes de assinar não segura;
  - o Token é guardado logo depois do `AdicionarEmpresa`, antes do certificado, para a nova tentativa
    editar em vez de cadastrar o mesmo CNPJ de novo;
  - recusa do próprio provedor (HTTP 4xx, acesso) vira nota rejeitada; rede, tempo esgotado e 5xx viram
    pendente;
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
  `gravarSituacaoDoProvedor`, `lerProvedorDoEstabelecimento`, `provedorFiscalDoServidor`)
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
- Resposta do provedor perdida depois de autorizar: a linha fica pendente com o envio; o reenvio (ou a
  nova tentativa da mesma venda) consulta, acha autorizada e fecha a nota sem mandar de novo.
- Nota rejeitada e nova tentativa da mesma venda: número novo, mesmo `IdentificadorInterno`; o número
  rejeitado fica para a inutilização.
- Gravação do desfecho que falha depois da resposta: a linha continua pendente com o envio e a consulta
  reconcilia.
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

## Resíduos
- **Só RS**: a conferência de UF (`enderecosDaSefaz`) continua comum; outra UF pelo provedor pede tirar a
  conferência do caminho do provedor.
- **Segredos do certificado ao apagar o estabelecimento**: a `apagar_dados_estabelecimento` (desde antes
  desta rodada) não apaga o certificado, a senha e o CSC do Vault; esta rodada só acrescentou o Token.
- **Token perdido se a gravação falhar logo depois do `AdicionarEmpresa`**: a próxima tentativa recebe
  "CNPJ já cadastrado" do provedor; resolver pelo painel do provedor ou com `BuscarEmpresa`.
- **Número sem registro se o INSERT da pendente falhar**: a função responde 500 sem chamar o provedor, mas
  o número reservado fica sem linha (como no caminho direto quando o banco cai no meio).
- **A troca direta pelo service_role não confere nota pendente**: só a `fiscal_definir_provedor` confere.
- **`IdentificadorInterno` repetido entre notas da mesma venda**: a confirmar com o fornecedor (docs).
- **A leitura do provedor nas quatro funções**: com `sefaz`, a única diferença do caminho direto é uma
  consulta a mais; se ela falhar por outro motivo que não a coluna, a função responde 500.

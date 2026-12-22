# Emissor de notas por provedor: Brasil NFe

Rodada 240, decisão 055. O caminho direto na Sefaz continua existindo e é o padrão de todo
estabelecimento. Um estabelecimento passa a emitir pela Brasil NFe (www.brasilnfe.com.br) só quando a
plataforma escolhe, no Console. A Kora tem **uma** conta no provedor; cada estabelecimento é cadastrado
nela pela API e recebe um Token de empresa próprio, que fica no Vault.

Nada aqui foi chamado de verdade: os testes usam fetch simulado, e a decisão 054 continua valendo
(nenhuma NFC-e emitida, nem em homologação, até haver cliente real).

## Como ligar

1. **Contratar a conta da Kora** na Brasil NFe e pegar o **UserToken** da conta (painel do provedor).
2. **Guardar o UserToken como segredo das funções** (nunca no front, nunca no git):
   ```bash
   supabase secrets set BRASILNFE_USER_TOKEN=<UserToken da conta da Kora>
   # opcionais:
   supabase secrets set BRASILNFE_URL=https://api.brasilnfe.com.br/services/   # o padrão oficial; só https
   supabase secrets set BRASILNFE_TIMEOUT_MS=40000                              # entre 5000 e 120000
   ```
3. **Aplicar a migration** `supabase/migrations/20270240_provedor_fiscal.sql` no SQL Editor.
4. **Publicar as funções**:
   ```bash
   supabase functions deploy provedor-fiscal --no-verify-jwt
   supabase functions deploy emitir-nfce --no-verify-jwt
   supabase functions deploy reenviar-nfce --no-verify-jwt
   supabase functions deploy cancelar-nfce --no-verify-jwt
   supabase functions deploy inutilizar-nfce --no-verify-jwt
   ```
5. **Escolher o emissor no Console** (super-admin): a tela da rodada 241 chama
   `fiscal_definir_provedor(tenant, 'brasilnfe')`. Ela recusa enquanto o estabelecimento tiver nota
   esperando envio.
6. **Cadastrar no emissor** (o dono do estabelecimento, em Configuração fiscal, Emissor de notas): o botão
   chama a função `provedor-fiscal` com `{ "acao": "cadastrar" }`. Antes, a configuração fiscal precisa
   estar completa: certificado A1 válido e senha no cofre, senha e ID do CSC, Inscrição Estadual, CNPJ,
   razão social, regime tributário e endereço fiscal.
7. **Homologação primeiro**: com `ambiente = 2` na configuração fiscal, o cadastro vai com o CSC de
   homologação. Para produção, trocar o ambiente e o CSC e cadastrar de novo (a emissão recusa quando o
   ambiente da configuração não é o do cadastro).

## Como o sistema conversa com o provedor

Toda chamada é `POST {base}{Metodo}` com JSON. Header `Token` (empresa) em todas, e `UserToken` (conta da
Kora) só no `AdicionarEmpresa` e no `BuscarTodasEmpresas`. Rejeição da Sefaz **não** é erro HTTP: vem no corpo, com `ReturnNF.Ok`
falso.

| Método do provedor     | Quem chama                       | Para quê                                                 |
|------------------------|----------------------------------|----------------------------------------------------------|
| `AdicionarEmpresa`     | `provedor-fiscal`                | Primeiro cadastro; devolve o Token da empresa (vai ao Vault) |
| `EditarEmpresa`        | `provedor-fiscal`                | Cadastro de novo, com token já guardado                  |
| `AlterarCertificado`   | `provedor-fiscal`                | Envia o A1 e a senha do cofre                            |
| `EnviarNotaFiscal`     | `emitir-nfce`, `reenviar-nfce`   | Emissão síncrona da NFC-e                                |
| `ConsultarNotaFiscal`  | `emitir-nfce`, `reenviar-nfce`   | Conferir a pendente pelo `IdentificadorInterno` antes de reenviar |
| `CancelarNotaFiscal`   | `cancelar-nfce`                  | Cancelamento da nota que saiu pelo provedor              |
| `InutilizarNumeracao`  | `inutilizar-nfce`                | Inutilização de números pulados (ano corrente)           |
| `BuscarTodasEmpresas`  | `provedor-fiscal`                | Com o UserToken: recuperar o Token da empresa do próprio estabelecimento quando o `AdicionarEmpresa` criou a empresa mas a resposta se perdeu (ajuste 1) |
| `ConsultarNotaFiscal` (pela chave) | `cancelar-nfce`      | Cancelamento sem desfecho claro: confere se a nota já está cancelada (ajuste 1) |
| `BuscarEmpresa`, `DeletarEmpresa` | (não usados)          | `DeletarEmpresa` é o caminho para parar a cobrança (veja "Sair do provedor") |

Peças no código:

- `supabase/functions/_shared/provedorFiscal.ts`: interface `ProvedorFiscal`, o adaptador
  (`criarProvedorBrasilNfe`), a escolha (`escolherProvedorFiscal`), a conciliação da pendente
  (`conciliarNotaPendente`) e a limpeza de mensagem (`mensagemSegura`). Sem global de Deno, testado pelo
  Vitest em `src/features/fiscal/regras/provedores/provedorFiscal.test.js`.
- `src/features/fiscal/regras/provedores/brasilNfe.js`: tradução pura (configuração para `EmpresaEnvio`,
  venda para `NotaFiscalEnvio`, retornos para o desfecho de sempre, linha de `nfce_emitidas`).
- `supabase/functions/provedor-fiscal/` e o arquivo `pelaBrasilNfe.ts` de cada função de nota.
- `supabase/functions/_shared/credenciaisFiscais.ts`: `carregarTokenDoProvedor`, `gravarSituacaoDoProvedor`,
  `lerProvedorDoEstabelecimento`, `provedorFiscalDoServidor`, e o envio guardado da pendente
  (`guardarEnvioDoProvedor`, `lerEnviosDoProvedor`, `descartarEnvioDoProvedor`).
- `cadastrarNoProvedor` (em `provedorFiscal.ts`): o passo a passo do cadastro, com a recuperação do token.

## Mapa de campos

### Configuração fiscal para `EmpresaEnvio`

| `tenant_fiscal_config` / cofre | Brasil NFe                          |
|--------------------------------|-------------------------------------|
| `cnpj` (só dígitos)            | `CNPJ`                              |
| `tenant_id`                    | `CodigoInterno`                     |
| `razao_social`                 | `RzSocial`                          |
| `nome_fantasia`                | `NmFantasia`                        |
| `ie` (só dígitos)              | `IE`                                |
| `crt`                          | `CRT`                               |
| `cep`, `logradouro`, `complemento`, `numero_end` (ou "S/N"), `bairro`, `codigo_municipio`, `municipio`, `uf` | `Endereco.Cep`, `Logradouro`, `Complemento`, `Numero`, `Bairro`, `CodMunicipio`, `Municipio`, `Uf`, com `CodPais` 1058 e `Pais` "BRASIL" |
| `fone`                         | `Contato.Telefone`                  |
| `csc_id` e o CSC do cofre      | `Configuracao.NFCe.IdCSCHomologacao` e `CSCHomologacao` (ambiente 2) ou `IdCSCProducao` e `CSCProducao` (ambiente 1) |
| certificado e senha do cofre   | `AlterarCertificado`: `Base64CertificateFile`, `Senha` |

### Venda para `NotaFiscalEnvio`

| Sistema                                   | Brasil NFe                                           |
|-------------------------------------------|------------------------------------------------------|
| ambiente                                  | `TipoAmbiente`                                       |
| modelo 65                                 | `ModeloDocumento` 65, `Finalidade` 1, `IndicadorPresenca` 1, `ConsumidorFinal` true, `TipoDanfe` 4 |
| série e número reservado                  | `Serie`, `Numero`                                    |
| cNF sorteado (8 dígitos)                  | `Codigo` (a chave calculada aqui é a mesma do provedor) |
| data de emissão (fuso -03:00)             | `DataEmissao`                                        |
| estabelecimento + venda (uuid sem hífen)  | `IdentificadorInterno`                               |
| item: `cProd`, `xProd`, `ncm`, `cest`, `cfop`, `uCom`, `qCom`, `vUnCom`, `vProd`, `vDesc`, `vOutro`, `icms.orig` | `CodProdutoServico`, `NmProduto`, `NCM`, `CEST`, `CFOP`, `UnidadeComercial`, `Quantidade`, `ValorUnitario`, `ValorTotal`, `ValorDesconto`, `ValorOutrasDespesas`, `OrigemProduto` |
| ICMS do item (CSOSN ou CST)               | `Imposto.ICMS.CodSituacaoTributaria`; CSOSN 101 e 201 com `AliquotaCredito`; CST 00 com `modalidadeBcIcms`, `BaseCalculo`, `AliquotaICMS`, `ValorIcms` |
| PIS e COFINS do item                      | `Imposto.PIS` e `Imposto.COFINS`: `CodSituacaoTributaria`; CST 01 e 02 com `BaseCalculo` e `Aliquota` (o provedor calcula o valor) |
| pagamento: `tPag`, `vPag`, `vTroco`       | `Pagamentos[]`: `FormaPagamento`, `VlPago`, `VlTroco`, `IndicadorPagamento` 0 |
| CPF ou CNPJ na nota                       | `Cliente.CpfCnpj`, `NmCliente`, `IndicadorIe` 9      |
| total dos itens                           | `ValorTotal`                                         |

### Retornos

| Brasil NFe                                         | Sistema                                   |
|----------------------------------------------------|-------------------------------------------|
| `ReturnNF.Ok` true com `ChaveNF`                   | autorizada; `Base64Xml` vira o XML autorizado (`xml_tipo` 'proc'), o QR Code sai do XML. Sem `Base64Xml` ou sem QR legível, consulta pela chave com `RetornarArquivos`; se ainda faltar, o QR é montado no servidor com o CSC do cofre (ajuste 3) |
| `CodStatusRespostaSefaz` 105, 108, 109, 204, 539   | pendente (consulta antes de reenviar)     |
| outro `CodStatusRespostaSefaz`                     | rejeitada                                 |
| só `Error`                                          | rejeitada, com a mensagem do provedor     |
| rede, tempo esgotado, HTTP 5xx, 408, 425, 429       | pendente                                  |
| HTTP 401/403, outro 4xx                            | rejeitada, sem o corpo cru e sem o código HTTP na mensagem (o código vai só para o log) |
| Consulta `Status` 1, 2, 3, 4, 5; `Encontrada` false | autorizada, cancelada, rejeitada, rejeitada (denegada), pendente; não encontrada reenvia o MESMO envio |

## Ajuste 1 da revisão (o que mudou e por quê)

- **O envio da nota pendente mora só no servidor.** O que vai ao emissor (itens, valores, CPF, número,
  ambiente) fica em `nfce_envio_provedor`, com RLS e sem policy, gravado e lido só pelas funções do
  service_role (`fiscal_guardar_envio_provedor`, `fiscal_ler_envios_provedor`,
  `fiscal_descartar_envio_provedor`). Antes ficava em `nfce_emitidas.envio_provedor`, que o caixa grava pelo
  app: alterar ali faria sair uma NFC-e autorizada com o conteúdo que ele quisesse. A guarda confere
  número, série, ambiente e identificador com a nota; o reenvio confere de novo antes de mandar.
- **A pendente do provedor é a que tem envio guardado.** É ela que segura a troca de emissor e que faz a
  emissão e o reenvio conciliarem pelo emissor, mesmo com o estabelecimento de volta na Sefaz direta.
  Uma linha "do provedor" inventada em `nfce_emitidas` não trava nada nem vai ao emissor.
- **Pendente no emissor volta ao caixa como "erro".** A tela de hoje monta cupom para "pendente" (o caso da
  contingência do caminho direto, que o provedor não tem). Com "erro", a venda vai para a fila do caixa e
  a nova tentativa cai na conciliação pelo `IdentificadorInterno`, sem duplicar.
- **Sem cadastro valendo, "sem_chave", não 412.** O caixa lê 412 como "emissão desligada" (venda sem nota,
  sem aviso e sem fila). Agora o caixa vê que a configuração fiscal não está pronta.
- **Nova tentativa de cadastro que falha não derruba quem já emitia.** Com o cadastro "cadastrada", a falha
  do `EditarEmpresa` ou do `AlterarCertificado` mantém a situação e guarda só a mensagem.
- **Token recuperável.** `AdicionarEmpresa` sem resposta, ou com "CNPJ já cadastrado", procura a empresa na
  conta da Kora pelo `BuscarTodasEmpresas`: só serve a de mesmo CNPJ e `CodigoInterno` igual ao id do
  estabelecimento (o que o cadastro deste sistema manda). Mesmo CNPJ com outro `CodigoInterno` é de outro
  cadastro: recusa, e o token dele nunca é usado.
- **O dono não apaga a configuração fiscal de quem emite pelo emissor** (apagar e criar de novo voltaria ao
  padrão "sefaz" sem a plataforma).

## Ajuste 2 da revisão (o que mudou e por quê)

- **O envio guardado só sai quando o desfecho foi gravado na nota.** O reenvio descartava o envio mesmo
  quando a gravação em `nfce_emitidas` falhava (JWT vencendo no meio do lote, falha passageira do
  PostgREST). A linha ficava pendente, sem envio, e a Sefaz direta podia emitir uma segunda nota para a
  mesma venda. Agora a gravação diz se gravou, e o envio fica quando não gravou.
- **Segunda tranca na Sefaz direta.** A linha pendente do emissor sem envio guardado também segura a venda:
  a emissão pela Sefaz consulta antes pelo `IdentificadorInterno` e pelo número (só consulta, nunca manda),
  e o reenvio com a Sefaz direta concilia essas linhas. Estabelecimento que nunca teve token no emissor
  não tem nota lá: a linha não segura nada.
- **Envio guardado de nota que já saiu de pendente.** Se o descarte falha depois de gravar, ou a linha é
  mudada no app, o reenvio confere no emissor sem reivindicar e sem mandar de novo: autorizada ou cancelada
  lá volta para a linha e o envio sai; rejeitada ou não encontrada lá descarta o envio, a não ser que a
  linha diga que a nota vale (caso para o suporte). A troca de emissor não fica travada para sempre.
- **A recusa por cadastro vale só para número novo.** A venda que já tem nota recebe a própria nota, e a
  pendente do emissor é conciliada com o token, mesmo com o cadastro em outro ambiente.

## Ajuste 3 da revisão (o que mudou e por quê)

- **Gravar a nota só conta com uma linha atingida.** A gravação do desfecho pede a linha de volta
  (`.select('id')`) e só conta como gravada com exatamente uma linha. O UPDATE sem erro que não atinge nada
  (RLS filtrando pelo papel de um JWT desatualizado, linha apagada, id trocado pelo app) contava como
  gravado, o envio guardado saía e a próxima emissão podia sair com outra nota.
- **O app não troca o id nem o provedor da linha da nota.** Um gatilho em `nfce_emitidas` recusa as duas
  trocas para quem é `authenticated` ou `anon`. A gravação do servidor, que usa o JWT de quem chamou e
  manda sempre o mesmo provedor, passa.
- **Linha que não está pendente só é consultada na emissão.** O envio guardado de uma linha cancelada,
  autorizada ou rejeitada pelo app, ou de uma linha que não existe mais, nunca vai de novo ao emissor e
  nada é gravado por cima de cancelada ou autorizada. Com a Sefaz direta, a venda que já tem nota
  autorizada recebe essa nota antes de qualquer conciliação.
- **Segredo fora da mensagem em todos os ramos.** A senha do certificado (no `AlterarCertificado`) e os
  dois CSC (no `AdicionarEmpresa` e no `EditarEmpresa`) passam pela mesma troca por `***` que os tokens,
  no 4xx e no 200 com status falso, e o cadastro mascara de novo antes de gravar e de responder.
- **Autorizada sem XML ganha o QR.** `Base64Xml` é opcional no retorno do `EnviarNotaFiscal`: sem ele, o
  cupom e a reimpressão sairiam sem o QR Code obrigatório. Agora a nota é consultada pela chave com os
  arquivos e, se ainda faltar, o QR é montado no servidor com o CSC do cofre, como no caminho direto.
- **Mensagens de tela.** Sem código HTTP, sem "O emissor de notas recusou" repetido; o 401/403 da conta da
  Kora (só acontece com o UserToken errado) diz "A conta da Kora no emissor de notas não foi aceita. Fale
  com o suporte da Kora."; o 500 da `provedor-fiscal` diz para tentar de novo em alguns minutos.
- **O que falta no cadastro com o certificado recusado.** A lista pede só o certificado válido quando a
  senha e o CSC já estão no cofre (o cofre diz se existem, só como sim ou não).

## Sair do provedor (cobrança)

A Brasil NFe cobra por CNPJ cadastrado na conta da Kora. Voltar o estabelecimento para a Sefaz direta, ou
apagar o estabelecimento, **não** tira a empresa da conta do provedor, e a cobrança continua. Apagar o
estabelecimento apaga o Token do Vault, e sem ele a empresa não sai mais pela API. Então, antes de apagar o
estabelecimento ou ao deixar o provedor de vez: descadastrar a empresa no painel da Brasil NFe (ou pelo
`DeletarEmpresa`, com o Token, antes de apagar). Um descadastro feito pelo servidor fica para quando houver
cliente real.

## Segurança

- O UserToken é segredo das funções; o Token de empresa fica no Vault (`tenant_provedor_fiscal.token_secret_id`)
  e só o service_role lê (`fiscal_ler_token_provedor`). Nenhum dos dois entra em resposta, log ou mensagem:
  as mensagens do provedor passam por `mensagemSegura` (token trocado por `***`, até 300 caracteres) e o
  banco ainda troca o token por `***` antes de guardar a mensagem. Desde o ajuste 3, a senha do
  certificado e o CSC de cada chamada também passam por ela, em todos os ramos.
- A base só aceita https: com `BRASILNFE_URL` em http, o adaptador não existe e a função responde que o
  emissor não está ligado.
- O dono não troca o emissor: só a plataforma (`fiscal_definir_provedor`, guarda `IS NOT TRUE`) ou o
  service_role; um gatilho recusa o UPDATE e o INSERT do usuário comum, e o DELETE da configuração de quem
  não está na Sefaz direta.
- O envio que vai ao emissor só sai de `nfce_envio_provedor` (só o service_role), nunca de uma tabela que o
  app grava.
- A situação do cadastro (`fiscal_situacao_provedor`) só aparece para admin e gerente ativos do próprio
  estabelecimento, e não leva token nem id de segredo.

## Pontos a confirmar com o fornecedor

- **RS atendido** para NFC-e modelo 65, em homologação e produção (hoje o sistema só emite no RS, nos
  dois caminhos).
- **Contingência offline da NFC-e** (tpEmis 9): o sistema não usa no provedor (decisão 054); confirmar se
  o provedor faz alguma por conta própria, para não haver nota em duplicidade.
- **`IdentificadorInterno`**: se pode repetir entre notas da mesma venda (nota rejeitada e depois outra
  com número novo), e qual nota a consulta devolve quando há mais de uma. O sistema compara o número da
  nota consultada com o do envio guardado e trata número diferente como "não encontrada".
- **Webhook** de mudança de situação: não usado; a pendente é conferida pela consulta.
- **Homologação gratuita sem assinatura**, para testar sem pagar (decisão 054 continua valendo: nada de
  nota de teste até haver cliente real).
- **Desconto por volume** de estabelecimentos na mesma conta.
- **`AlterarCertificado` vencido**: o retorno `Expirado` vira recusa; confirmar se o provedor avisa antes
  do vencimento.
- **`EnviarNotaFiscal` sempre devolve `Base64Xml`?** No SDK o campo é opcional. O sistema não depende
  disso (ajuste 3: consulta pela chave com os arquivos e, se faltar, monta o QR com o CSC do cofre), mas
  confirmar evita uma consulta a mais por nota.
- **Inutilização em outro ano**: `InutilizarNumeracaoEnvio` não tem o ano; o sistema só inutiliza o ano
  corrente pelo provedor.

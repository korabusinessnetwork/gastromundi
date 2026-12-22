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
Kora) só no `AdicionarEmpresa`. Rejeição da Sefaz **não** é erro HTTP: vem no corpo, com `ReturnNF.Ok`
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
| `BuscarEmpresa`        | (não usado nesta rodada)         |                                                          |

Peças no código:

- `supabase/functions/_shared/provedorFiscal.ts`: interface `ProvedorFiscal`, o adaptador
  (`criarProvedorBrasilNfe`), a escolha (`escolherProvedorFiscal`), a conciliação da pendente
  (`conciliarNotaPendente`) e a limpeza de mensagem (`mensagemSegura`). Sem global de Deno, testado pelo
  Vitest em `src/features/fiscal/regras/provedores/provedorFiscal.test.js`.
- `src/features/fiscal/regras/provedores/brasilNfe.js`: tradução pura (configuração para `EmpresaEnvio`,
  venda para `NotaFiscalEnvio`, retornos para o desfecho de sempre, linha de `nfce_emitidas`).
- `supabase/functions/provedor-fiscal/` e o arquivo `pelaBrasilNfe.ts` de cada função de nota.
- `supabase/functions/_shared/credenciaisFiscais.ts`: `carregarTokenDoProvedor`, `gravarSituacaoDoProvedor`,
  `lerProvedorDoEstabelecimento`, `provedorFiscalDoServidor`.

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
| `ReturnNF.Ok` true com `ChaveNF`                   | autorizada; `Base64Xml` vira o XML autorizado (`xml_tipo` 'proc'), o QR Code sai do XML |
| `CodStatusRespostaSefaz` 105, 108, 109, 204, 539   | pendente (consulta antes de reenviar)     |
| outro `CodStatusRespostaSefaz`                     | rejeitada                                 |
| só `Error`                                          | rejeitada, com a mensagem do provedor     |
| rede, tempo esgotado, HTTP 5xx                     | pendente                                  |
| HTTP 401/403, outro 4xx                            | rejeitada, sem o corpo cru                |
| Consulta `Status` 1, 2, 3, 4, 5; `Encontrada` false | autorizada, cancelada, rejeitada, rejeitada (denegada), pendente; não encontrada reenvia o MESMO envio |

## Segurança

- O UserToken é segredo das funções; o Token de empresa fica no Vault (`tenant_provedor_fiscal.token_secret_id`)
  e só o service_role lê (`fiscal_ler_token_provedor`). Nenhum dos dois entra em resposta, log ou mensagem:
  as mensagens do provedor passam por `mensagemSegura` (token trocado por `***`, até 300 caracteres) e o
  banco ainda troca o token por `***` antes de guardar a mensagem.
- A base só aceita https: com `BRASILNFE_URL` em http, o adaptador não existe e a função responde que o
  emissor não está ligado.
- O dono não troca o emissor: só a plataforma (`fiscal_definir_provedor`, guarda `IS NOT TRUE`) ou o
  service_role; um gatilho recusa o UPDATE e o INSERT do usuário comum.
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
- **Inutilização em outro ano**: `InutilizarNumeracaoEnvio` não tem o ano; o sistema só inutiliza o ano
  corrente pelo provedor.

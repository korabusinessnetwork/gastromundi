# NFC-e (modelo 65) — Checklist de "Plugar a Chave" (go-live SEFAZ-RS)

> **Estado do código:** a esteira fiscal está pronta (Levas 8 a 14, incluindo
> **contingência offline acionável**: quando a SEFAZ cai, o cupom sai na hora e a nota
> é transmitida depois). Falta **enviar o certificado A1 e o CSC do estabelecimento** e
> **testar em homologação**. Este é o passo a passo do dia. Faça **na ordem** dos
> blocos; cada bloco depende do anterior.
>
> **Regra de ouro (fronteira de segredo):** o **certificado A1 (.pfx + senha)** e o
> **valor (senha) do CSC** são **segredos** e são **de cada estabelecimento**. Vivem
> **só** no cofre (Vault) do estabelecimento, lidos pelas funções de nota por
> `supabase/functions/_shared/credenciaisFiscais.ts`. **Não existe** segredo fiscal
> global em `Deno.env`/secrets da Edge. Nunca em tabela lida pelo app, no front, em
> `VITE_*`, em log ou no git. A tabela `tenant_fiscal_config` guarda só o **id** do
> CSC (`csc_id`), não o valor.

---

## 0. Pré-requisitos (antes de começar)

- [ ] **Certificado A1** do estabelecimento em mãos (arquivo `.pfx`/`.p12` + senha).
      Único item **pago** (~R$120–250/ano) — decisão do dono. e-CNPJ A1.
- [ ] **Credenciamento** do estabelecimento como emissor de NFC-e na **SEFAZ-RS**
      (grátis, feito no portal da SEFAZ-RS). Necessário para **homologação** e produção.
- [ ] **CSC (Código de Segurança do Contribuinte)** gerado no portal SEFAZ-RS
      (grátis) — anote o **`idToken`** (é o `csc_id`, público) e o **valor** (secreto).
      Gere um para **homologação** agora; o de **produção** é gerado e trocado na tela no bloco 6.
- [ ] Acesso de **admin** ao projeto **Supabase** (SQL Editor + Functions).
- [ ] O usuário que vai operar tem **`gastro_role='admin'`** no `app_metadata` (a RLS
      de escrita fiscal exige admin do próprio tenant).

---

## 1. Aplicar as migrations (Supabase → SQL Editor)

Rodar **na ordem**, uma por vez, no SQL Editor do projeto. São idempotentes.

- [ ] `supabase/migrations/20260731_tenant_fiscal_config.sql` — tabela de config (se ainda não aplicada)
- [ ] `supabase/migrations/20260733_nfce_emitidas.sql` — notas emitidas (se ainda não aplicada)
- [ ] `supabase/migrations/20260734_tenant_fiscal_config_evento.sql` — campos de cancelamento
- [ ] **`supabase/migrations/20260735_tenant_fiscal_config_default_tenant.sql`** — `DEFAULT tenant_atual_id()` no `tenant_id`
- [ ] **`supabase/migrations/20260736_nfce_inutilizacoes.sql`** — tabela de inutilização + coluna `url_inutilizacao`
- [ ] **`supabase/migrations/20260737_tenant_fiscal_config_contingencia.sql`** — estado de contingência (`contingencia_ativa`/`_desde`) + RPC `set_contingencia_fiscal`

**Verificar a RLS depois de aplicar** (a migration já cria as policies, mas confirme):
- [ ] `tenant_fiscal_config`, `nfce_emitidas`, `nfce_inutilizacoes` com **RLS habilitada**
- [ ] `set_contingencia_fiscal(boolean)` com `EXECUTE` só para `authenticated` (o corpo já restringe ao tenant do chamador)
- [ ] `public.tenant_atual_id()` e `public.is_super_admin()` **NÃO** foram revogadas de `PUBLIC`/`anon` (a RLS depende delas)

---

## 2. Deploy das Edge Functions

```bash
supabase functions deploy certificado-fiscal
supabase functions deploy emitir-nfce
supabase functions deploy reenviar-nfce
supabase functions deploy cancelar-nfce
supabase functions deploy inutilizar-nfce
```

- [ ] As 5 funções no ar (a `certificado-fiscal` é a que recebe o certificado e o CSC
      do bloco 3; as quatro de nota leem o cofre do estabelecimento).
- [ ] **Reenvio das pendências:** o app reenvia sozinho, a cada 10 minutos, no computador de caixa, gerente ou admin que estiver aberto com nota pendente, e a tela de Notas emitidas mostra quantas esperam a SEFAZ com o botão "Reenviar agora" (M-02). Cada estabelecimento reenvia as próprias notas. Não há reenvio no servidor: nota que ficar pendente com todos os caixas fechados sai na próxima vez que um deles abrir. Conferir no go-live: forçar uma pendência, ver o aviso na tela e o botão autorizar a nota.

**Teste rápido "sem fingir":** sem certificado no cofre do estabelecimento,
`emitir-nfce`, `cancelar-nfce` e `inutilizar-nfce` retornam `status: "sem_chave"` (não
simulam), e o `reenviar-nfce` varre a fila sem transmitir nada. Com o certificado
guardado, elas assinam e transmitem de verdade.

---

## 3. Enviar o certificado digital (por estabelecimento)

Cada estabelecimento tem o próprio certificado. **Não existe certificado global
no servidor**: as variáveis `NFCE_CERT_A1_BASE64`, `NFCE_CERT_A1_SENHA` e
`NFCE_CSC_VALOR` saíram das Edge Functions (migration
`20261222_certificado_fiscal_por_estabelecimento.sql`).

- [ ] Migration `20261222_certificado_fiscal_por_estabelecimento.sql` aplicada.
- [ ] Funções publicadas no bloco 2 (a `certificado-fiscal` é quem recebe o arquivo).
- [ ] Logado como **admin**, em `/app/fiscal`, área **Certificado digital**: escolher o
      `.pfx`, digitar a senha e enviar. Não é preciso preencher nada antes: sem
      configuração fiscal, o certificado cria a configuração com o CNPJ de dentro
      dele; com CNPJ já salvo, os dois têm de ser iguais.

Como funciona a trava: a função `certificado-fiscal` abre o `.pfx`, tira o CNPJ do
certificado (campo 2.16.76.1.3.3 da ICP-Brasil, ou o CN "RAZAO:CNPJ") e só guarda
se for o CNPJ do estabelecimento de quem está logado e se o certificado estiver na
validade. As funções de nota conferem de novo antes de cada assinatura. Um CNPJ só
pode estar em um estabelecimento. O arquivo, a senha e o CSC ficam no Vault e só o
`service_role` lê.

---

## 4. Conferir o que foi preenchido e informar IE e CSC (tela Config. Fiscal)

Ao guardar o certificado, o servidor preenche sozinho o que estiver vazio na
configuração (`src/features/fiscal/regras/preenchimentoFiscal.js`), sem passar por
cima do que o dono já digitou:

- do certificado: **CNPJ** e **razão social**;
- da consulta pública do CNPJ (BrasilAPI): **nome fantasia**, **endereço**, **código
  IBGE do município**, **telefone** e se a empresa é do **Simples**;
- da tabela `src/features/fiscal/regras/enderecosSefaz.js`: os **4 endereços da
  Sefaz-RS** (`url_autorizacao`, `url_qrcode`, `url_recepcao_evento`,
  `url_inutilizacao`) do ambiente escolhido. Hoje só o RS está na tabela; outra UF
  fica sem preenchimento e a tela manda falar com o suporte.

Na tela, logado como **admin**, em **`/app/fiscal`**, começando em **HOMOLOGAÇÃO**
(`ambiente = 2`):

- [ ] Conferir os dados da empresa. Se algum campo do endereço não veio da Receita,
      o quadro do topo avisa; completar à mão.
- [ ] Informar a **Inscrição Estadual** (IE), que nenhuma fonte pública traz.
- [ ] Informar o **CSC**: o `csc_id` (o **idToken**, público) no formulário, e a
      **senha do CSC** (o valor secreto) na área **Certificado digital**. A senha só é
      aceita depois do certificado.
- [ ] Conferir `série` e CRT (regime).
- [ ] Deixar **`ativo` DESLIGADO** até validar em homologação. Ligar só depois de emitir OK.

O quadro do topo da tela lista o que ainda falta para emitir
(`oQueFaltaParaEmitir`); com ele vazio, a configuração está completa.

---

## 5. Homologação (tpAmb = 2) — validar de ponta a ponta

Fazer **uma venda de teste** e acompanhar cada serviço:

- [ ] **Emissão:** emitir NFC-e de uma venda → esperar `autorizada` (cStat **100**), QR Code válido.
- [ ] **Reenvio:** forçar uma pendência e apertar "Reenviar agora" em Notas emitidas, confirmar que reprocessa.
- [ ] **Cancelamento:** cancelar a nota emitida dentro do prazo → `cancelada` (cStat **135/155**).
      ⚠️ Confirmar o **prazo legal** de cancelamento na legislação SEFAZ-RS
      (`LIMITE_CANCELAMENTO_MINUTOS_PADRAO` está em **30 min** — validar).
- [ ] **Inutilização:** inutilizar uma faixa de numeração não usada → `inutilizada` (cStat **102**).
      ⚠️ Confirmar o **leiaute** (Id do `infInut` = 41 díg; cStat 102 = homologada) na
      documentação SEFAZ-RS.
- [ ] **Contingência (SEFAZ fora):** apontar `url_autorizacao` para um endpoint morto (simula SEFAZ caída) →
      emitir uma venda → o cupom deve sair **na hora** em **contingência offline** (tpEmis=9, legenda
      "EMITIDA EM CONTINGÊNCIA OFFLINE" na DANFE, banner âmbar na tela), nota fica `pendente`. Restaurar a URL
      correta → o `reenviar-nfce` (ou nova venda autorizada) transmite a pendente e **desliga** a contingência
      sozinho. Confirmar o toggle em `tenant_fiscal_config.contingencia_ativa`.
      ⚠️ Confirmar os cStat de "serviço paralisado" (**108/109**, marcados `⟵ CONFIRMAR` em `nfceContingenciaDecisao.js`) na tabela oficial SEFAZ-RS.
- [ ] Conferir os XMLs guardados (`nfce_emitidas.xml`, `nfce_inutilizacoes.xml` = procInutNFe).

---

## 6. Virar a chave para PRODUÇÃO (só depois de 5 verde)

O estabelecimento tem **um único CSC guardado** (a função `certificado-fiscal` grava
um valor só, por cima do anterior). O CSC de homologação e o de produção são
diferentes na Sefaz, então a troca é feita na tela, junto com o ambiente.

- [ ] Gerar o CSC de **produção** no portal da Sefaz-RS.
- [ ] Na Config. Fiscal: `ambiente = Produção (1)` (a tela pede confirmação). Os 4
      endereços da Sefaz trocam sozinhos para os de produção, menos algum que tenha
      sido digitado à mão; conferir.
- [ ] Trocar o `csc_id` pelo idToken de produção e salvar.
- [ ] Na área **Certificado digital**, digitar a **senha do CSC de produção** no campo
      "Digite para trocar a senha do CSC" e salvar.
- [ ] Ligar **`ativo`**.
- [ ] Emitir **uma** NFC-e real de baixo valor e conferir na SEFAZ-RS e na Receita.
- [ ] Acompanhar as primeiras emissões reais (logs da Edge, sem segredo) por alguns dias.

---

## 7. Emissor por provedor (Brasil NFe), só quando a Kora escolher (rodada 240, decisão 055)

O caminho direto (blocos 0 a 6) continua o padrão. Um estabelecimento passa a emitir pela Brasil NFe só
quando a plataforma escolhe no Console. Passo a passo completo e mapa de campos em
`docs/07_APIS/brasilnfe.md`. A decisão 054 continua valendo: nenhuma nota, nem de teste, até haver
cliente real.

- [ ] Conta da Kora contratada na Brasil NFe e os pontos a confirmar com o fornecedor respondidos (RS
      atendido, contingência offline, `IdentificadorInterno` repetido, webhook, homologação gratuita,
      desconto por volume).
- [ ] Segredo `BRASILNFE_USER_TOKEN` guardado nas funções (`supabase secrets set`); `BRASILNFE_URL` só se
      for outra base, e sempre https.
- [ ] Migration `supabase/migrations/20270226_provedor_fiscal.sql` aplicada; a conferência no fim dela
      passou sem erro.
- [ ] Funções publicadas: `provedor-fiscal` (nova), `emitir-nfce`, `reenviar-nfce`, `cancelar-nfce` e
      `inutilizar-nfce`.
- [ ] Configuração fiscal do estabelecimento completa (blocos 3 e 4: certificado, senha, CSC e ID do CSC,
      IE, endereço, regime).
- [ ] No Console, o super-admin escolhe a Brasil NFe para o estabelecimento (recusa se houver nota
      esperando envio).
- [ ] O dono aperta **Cadastrar no emissor** (Configuração fiscal, Emissor de notas) e a situação fica
      "cadastrada". Recusa mostra o que falta, ou a mensagem do provedor.
- [ ] Homologação primeiro (`ambiente = 2`), com o CSC de homologação. Para produção, trocar ambiente e CSC
      e cadastrar de novo: a emissão recusa se o ambiente da configuração não for o do cadastro.
- [ ] Conferir: sem cadastro, a emissão responde "configuração fiscal não está pronta" sem gastar número
      (não some como emissão desligada); a nota autorizada reimprime e o cupom sai com o QR Code do XML
      autorizado; com a internet do provedor fora, o caixa vê "a nota ainda não foi emitida" (nenhum cupom
      sem autorização), a venda entra na fila e a nova tentativa consulta antes de mandar de novo.
- [ ] Conferir o QR Code de uma nota autorizada em homologação (só quando houver cliente real, decisão
      054): se o provedor não devolver o XML na emissão, o sistema consulta pela chave e, se ainda faltar,
      monta o QR com o CSC do cofre (ajuste 3); o cupom e a reimpressão nunca saem sem QR.
- [ ] Conferir as mensagens de recusa do cadastro: sem código HTTP e sem segredo (senha do certificado, CSC,
      tokens); a conta da Kora recusada pede o suporte da Kora, sem culpar o estabelecimento.
- [ ] Conferir que uma nova tentativa de cadastro que falha (provedor fora do ar) não derruba a emissão de
      quem já estava "cadastrada": a situação continua cadastrada, com a mensagem da tentativa.
- [ ] Para voltar para a Sefaz direta: o super-admin escolhe "sefaz" no Console, sem nota pendente.
- [ ] **Cobrança do provedor ao sair**: a empresa continua na conta da Kora no provedor (cobrança mensal por
      CNPJ) mesmo depois de voltar para a Sefaz direta ou de apagar o estabelecimento. Antes de apagar o
      estabelecimento (que apaga o Token do Vault) ou ao trocar de vez para a Sefaz, descadastrar a empresa
      no painel da Brasil NFe (ou pelo `DeletarEmpresa`, com o Token, antes de apagar). Sem o Token, ela não
      sai mais pela API.

---

## Referência rápida — cStat que importam

| Serviço         | Sucesso        | Observação                                  |
|-----------------|----------------|---------------------------------------------|
| Autorização     | **100**        | Nota autorizada                             |
| Cancelamento    | **135 / 155**  | Evento registrado (155 = fora do prazo homolog. em alguns casos) |
| Inutilização    | **102**        | Faixa homologada → guarda o procInutNFe     |

## Onde está cada peça no código

- **Núcleos puros:** `src/features/fiscal/regras/nfce*.js` (montagem/validação de XML, SOAP, assinatura, desfechos) — testáveis, sem segredo.
- **Assinatura/transmissão (Edge):** `supabase/functions/_shared/nfceTransmissao.ts` (único lugar com `node-forge` + chave privada).
- **Edge Functions:** `supabase/functions/{emitir,reenviar,cancelar,inutilizar}-nfce/` e `supabase/functions/certificado-fiscal/` (recebe certificado e CSC, preenche a configuração).
- **Cofre por estabelecimento:** `supabase/functions/_shared/credenciaisFiscais.ts` (`carregarCredenciaisDoEmitente`; e, para o emissor por provedor, `carregarTokenDoProvedor`).
- **Emissor por provedor:** `supabase/functions/_shared/provedorFiscal.ts` (adaptador da Brasil NFe), `src/features/fiscal/regras/provedores/brasilNfe.js` (tradução), `supabase/functions/provedor-fiscal/` e o `pelaBrasilNfe.ts` de cada função de nota.
- **Preenchimento automático:** `src/features/fiscal/regras/preenchimentoFiscal.js` e `src/features/fiscal/regras/enderecosSefaz.js`.
- **Front:** `src/features/fiscal/dados/fiscal.js` (chamadas às Edge), `src/features/fiscal/desktop/` (PainelFiscal, CancelarNfce, InutilizarNumeracao, histórico).
- **Config do tenant:** `src/features/fiscal/dados/fiscalConfigRepo.js` + `src/features/fiscal/regras/validarConfigFiscal.js` (allow-list de escrita, sem segredo).

---

**Lembrete final:** se algo falhar em homologação, o problema é quase sempre (1) URL do
endpoint errada, (2) CSC/`csc_id` trocados entre homolog./produção, (3) certificado
vencido/senha errada, ou (4) estabelecimento não credenciado como emissor NFC-e na
SEFAZ-RS. Nenhum desses exige mudança de código — são configuração.

# NFC-e (modelo 65), checklist de go-live na Sefaz-RS e roteiro de homologação

> **Antes de tudo (decisão 054, 2026-12-21):** nenhuma NFC-e é emitida, **nem de teste em
> homologação**, antes de haver um **cliente real** com **certificado A1, Inscrição
> Estadual, credenciamento de emissor de NFC-e e CSC próprios**. Não existe CNPJ de teste
> da Kora para isso. Este roteiro só começa quando esse cliente existir e os passos 1 a 9
> do "Caminho para a primeira nota" estiverem feitos (lista na seção "O que precisa existir
> antes do primeiro caso", logo abaixo).
>
> **Estado do código:** o miolo da emissão existe (Levas 8 a 14), mas o raio-x de
> 2026-12-20 (`docs/09_BACKLOG/raio-x-nota-fiscal-2026-12-20.md`) achou defeitos que fazem
> a Sefaz recusar toda nota, e os caminhos de falha nunca rodaram. As frentes 1 a 6 do
> raio-x precisam estar na main antes do bloco 5, e as frentes 7 a 10 antes do bloco 6.
> Faça os blocos **na ordem**: cada bloco depende do anterior.
>
> **Regra de ouro (fronteira de segredo):** o **certificado A1 (.pfx e senha)** e o
> **valor (senha) do CSC** são **segredos** e são **de cada estabelecimento**. Vivem
> **só** no cofre (Vault) do estabelecimento, lidos pelas funções de nota por
> `supabase/functions/_shared/credenciaisFiscais.ts`. **Não existe** segredo fiscal
> global em `Deno.env` ou nos secrets da Edge. Nunca em tabela lida pelo app, no front, em
> `VITE_*`, em log ou no git. A tabela `tenant_fiscal_config` guarda só o **id** do
> CSC (`csc_id`), não o valor. Sem internet no caixa, a nota sai depois, com a hora do
> envio, e o certificado continua só no cofre (decisão 054).

---

## O que precisa existir antes do primeiro caso

São os passos 1 a 9 do "Caminho para a primeira nota" do raio-x. Sem todos marcados, o
bloco 5 não começa.

- [ ] **1. Estabelecimento escolhido e portão da nota acertado** (dono). A NFC-e vem no
      pacote (decisão 054): o caixa olha só se a emissão está ligada e o certificado é
      válido. Enquanto essa mudança não estiver na main, o add-on `nfe` precisa estar
      ligado no estabelecimento escolhido e desligado onde a nota não vai ser usada.
- [ ] **2. Contador confirmou** a Inscrição Estadual ativa no RS, o regime (Simples,
      CRT 1), se o CNPJ já emitiu NFC-e por outro sistema (série e último número) e se o
      Simples precisa mandar IBS e CBS a partir de 04/01/2027.
- [ ] **3. Certificado A1 e-CNPJ comprado** pelo estabelecimento e enviado na tela
      Certificado digital (bloco 3); Inscrição Estadual preenchida na Configuração fiscal.
- [ ] **4. CNPJ credenciado** como emissor de NFC-e e **CSC de homologação** gerado no
      portal da Receita Estadual (gratuitos; o passo do credenciamento fica a confirmar),
      com o ID e o código do CSC informados (bloco 4).
- [ ] **5. Tabela de impostos do contador** por grupo de produto: NCM, CFOP, CSOSN, CEST
      nas bebidas com substituição tributária e CST de PIS e de COFINS.
- [ ] **6. Frentes 1 a 6 do raio-x na main**: XML que a Sefaz aceita, caixa lê o cadastro
      fiscal, impostos em lote e quadro do que falta, teste de conexão, motivo da recusa
      no caixa e este roteiro.
- [ ] **7. As cinco funções fiscais publicadas de uma vez** (emitir, reenviar, cancelar,
      inutilizar e certificado) e **depois** a migration da frente 2 (blocos 1 e 2).
- [ ] **8. Impostos de todos os produtos vendidos** cadastrados pela tela de Impostos,
      aplicando a tabela do contador por categoria; o quadro da Configuração fiscal não
      mostra produto faltando.
- [ ] **9. Testar conexão com a Sefaz** passou (caso 0 do bloco 5). Se falhar, nada segue.

---

## 0. Pré-requisitos (antes de começar)

- [ ] **Certificado A1** do estabelecimento em mãos (arquivo `.pfx` ou `.p12` e a senha).
      Único item **pago**, do estabelecimento, porque é do CNPJ dele: cerca de R$ 120 a
      R$ 250 por ano (outra estimativa deu R$ 150 a R$ 300; confirmar com a certificadora).
- [ ] **Credenciamento** do estabelecimento como emissor de NFC-e na **Sefaz-RS**
      (gratuito, no portal da Receita Estadual). Necessário para homologação e produção.
- [ ] **CSC (Código de Segurança do Contribuinte)** gerado no portal da Sefaz-RS
      (gratuito). Anote o **idToken** (é o `csc_id`, público) e o **valor** (secreto).
      Gere um para **homologação** agora; o de **produção** é gerado e trocado na tela no bloco 6.
- [ ] **Série de teste combinada com o contador** (F-18). O contador de número é um só por
      estabelecimento e trocar o ambiente não volta o número. Para a série de produção
      começar sem buraco, as notas de teste usam uma **série própria só para teste**, que o
      contador indicar, diferente da série de produção. Anote as duas: série de teste
      `____`, série de produção `____`, número inicial de produção `____`.
- [ ] Acesso de **admin** ao projeto **Supabase** (SQL Editor e Functions).
- [ ] O usuário que vai configurar tem **`gastro_role='admin'`** no `app_metadata` (a RLS
      de escrita fiscal exige admin do próprio tenant). Para os casos do bloco 5, ter
      também um usuário **caixa** (não admin), porque a nota tem de sair da venda do caixa.

---

## 1. Aplicar as migrations (Supabase, SQL Editor)

Rodar **na ordem**, uma por vez, no SQL Editor do projeto. São idempotentes. As seis
primeiras já devem estar aplicadas em produção; conferir.

- [ ] `supabase/migrations/20260731_tenant_fiscal_config.sql`, tabela de config
- [ ] `supabase/migrations/20260733_nfce_emitidas.sql`, notas emitidas
- [ ] `supabase/migrations/20260734_tenant_fiscal_config_evento.sql`, campos de cancelamento
- [ ] **`supabase/migrations/20260735_tenant_fiscal_config_default_tenant.sql`**, `DEFAULT tenant_atual_id()` no `tenant_id`
- [ ] **`supabase/migrations/20260736_nfce_inutilizacoes.sql`**, tabela de inutilização e coluna `url_inutilizacao`
- [ ] **`supabase/migrations/20260737_tenant_fiscal_config_contingencia.sql`**, estado de contingência (`contingencia_ativa` e `contingencia_desde`) e a RPC `set_contingencia_fiscal`
- [ ] **Migration da frente 2 do raio-x** (caixa lê o cadastro fiscal, banco fiscal fechado),
      aplicada **depois** do deploy do bloco 2 (passo 7 do caminho).

**Verificar a RLS depois de aplicar** (a migration já cria as policies, mas confirme):
- [ ] `tenant_fiscal_config`, `nfce_emitidas`, `nfce_inutilizacoes` com **RLS habilitada**
- [ ] `set_contingencia_fiscal(boolean)` com `EXECUTE` só para `authenticated` (o corpo já restringe ao tenant do chamador)
- [ ] `public.tenant_atual_id()` e `public.is_super_admin()` **NÃO** foram revogadas de `PUBLIC` nem de `anon` (a RLS depende delas)

---

## 2. Deploy das Edge Functions

As cinco de uma vez, já com as correções das frentes, no mesmo dia do teste em homologação.

```bash
supabase functions deploy certificado-fiscal
supabase functions deploy emitir-nfce
supabase functions deploy reenviar-nfce
supabase functions deploy cancelar-nfce
supabase functions deploy inutilizar-nfce
```

- [ ] As 5 funções no ar (a `certificado-fiscal` é a que recebe o certificado e o CSC
      do bloco 3; as quatro de nota leem o cofre do estabelecimento).
- [ ] **Reenvio das pendências:** o app reenvia sozinho, a cada 10 minutos, no computador de caixa, gerente ou admin que estiver aberto com nota pendente, e a tela de Notas emitidas mostra quantas esperam a Sefaz com o botão "Reenviar agora" (M-02). Cada estabelecimento reenvia as próprias notas. Não há reenvio no servidor: nota que ficar pendente com todos os caixas fechados sai na próxima vez que um deles abrir. Antes da Produção, o dono decide se o reenvio passa para o servidor (pergunta ao dono no raio-x), porque a nota de contingência tem prazo (ver "Prazos").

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
validade. Também confere que o certificado foi emitido por uma certificadora oficial:
a cadeia dele precisa chegar a uma AC Raiz da ICP-Brasil, da lista em
`src/features/fiscal/regras/icpBrasilRaizes.js` (certificados públicos do repositório
oficial da AC Raiz). Com a lista vazia, nenhum certificado é aceito, então ela tem de
estar preenchida antes do primeiro envio. Se o arquivo vier só com o certificado da
empresa, a tela pede para exportar de novo com o caminho de certificação. As funções
de nota conferem de novo antes de cada assinatura. Um CNPJ só pode estar em um
estabelecimento. O arquivo, a senha e o CSC ficam no Vault e só o
`service_role` lê.

---

## 4. Conferir o que foi preenchido e informar IE e CSC (tela Configuração fiscal)

Ao guardar o certificado, o servidor preenche sozinho o que estiver vazio na
configuração (`src/features/fiscal/regras/preenchimentoFiscal.js`), sem passar por
cima do que o dono já digitou:

- do certificado: **CNPJ** e **razão social**;
- da consulta pública do CNPJ (BrasilAPI): **nome fantasia**, **endereço**, **código
  IBGE do município**, **telefone** e se a empresa é do **Simples**;
- da tabela `src/features/fiscal/regras/enderecosSefaz.js`: os **endereços da
  Sefaz-RS** do ambiente escolhido. Hoje só o RS está na tabela; outra UF
  fica sem preenchimento e a tela manda falar com o suporte.

Na tela, logado como **admin**, em **`/app/fiscal`**, começando em **Homologação (teste)**
(`ambiente = 2`):

- [ ] Conferir os dados da empresa. Se algum campo do endereço não veio da Receita,
      o quadro do topo avisa; completar à mão.
- [ ] Informar a **Inscrição Estadual** (IE), que nenhuma fonte pública traz.
- [ ] Informar o **CSC**: o `csc_id` (o **idToken**, público) no formulário, e a
      **senha do CSC** (o valor secreto) na área **Certificado digital**. A senha só é
      aceita depois do certificado.
- [ ] Trocar a **Série** para a **série de teste** combinada com o contador (bloco 0).
- [ ] Conferir o **Regime tributário** (CRT) com o que o contador confirmou.
- [ ] Deixar **Emissão fiscal ativa DESLIGADA** até o caso 0 do bloco 5 passar. Ela só
      é ligada no caso 1, ainda em Homologação.

O quadro do topo da tela lista o que ainda falta para emitir
(`oQueFaltaParaEmitir`), inclusive os produtos sem imposto; com ele vazio, a configuração
está completa.

---

## 5. Homologação (tpAmb = 2), roteiro caso a caso

O dono segue os casos **em ordem**. Cada caso tem o preparo, os passos, o que a tela deve
mostrar, o que conferir na consulta pública da Sefaz-RS e onde anotar. Um caso só passa
quando a tela e a consulta batem com o esperado. A **Produção só é ligada quando todos os
casos passam** (bloco 6). Caso que falha: anotar, parar o que depende dele, corrigir
(código ou cadastro) e refazer o caso desde o preparo.

**Como conduzir:**

- Com a emissão ligada em Homologação, **toda venda do estabelecimento** sai com nota de
  teste, sem valor fiscal. Fazer o roteiro **com o estabelecimento fechado** e **desligar
  a emissão** ao terminar cada sessão.
- Vender logado como **caixa** (não admin), salvo onde o caso disser outra coisa.
- **Consulta pública da Sefaz-RS:** ler o QR Code do cupom com o celular, ou digitar a
  chave de acesso de 44 dígitos na consulta de NFC-e. A nota de teste aparece na consulta
  do **ambiente de homologação**, que é para onde o QR Code de homologação aponta; o
  endereço certo de consulta por chave se confirma no caso 1.
- **Onde anotar:** na **Folha de resultados**, no fim deste bloco, uma linha por caso.
  Preencher a folha numa cópia do estabelecimento (planilha ou documento dele), **não no
  repositório**, porque a chave de acesso traz o CNPJ do cliente. **Nunca anotar o CPF**
  usado no caso 9. Ao terminar, mandar a folha ao contador.
- **Notas emitidas** (lista das notas) é onde ficam Reimprimir cupom, Cancelar e
  Reenviar agora. **Inutilizar faixa de numeração** fica na Configuração fiscal.
- **Duas rodadas.** A primeira roda com as frentes 1 a 6 na main (passo 10 do caminho) e
  acha o que a Sefaz recusa. A segunda roda depois de as frentes 7 a 10 entrarem na main
  e serem publicadas (passo 11), antes da Produção. Algumas telas esperadas só existem
  com essas frentes: a contingência (caso 18) com a frente 7; o prazo de cancelamento
  visível e o caminho depois dele (caso 17) com as frentes 8 e 9; a lista de vendas sem
  nota vinda do servidor (caso 15) e a faixa a inutilizar sugerida (caso 19) com a frente 9;
  o cupom com a taxa (caso 8) e a segunda via com CPF e troco (caso 16) com a frente 10. Na
  primeira rodada, o que depende dessas frentes fica anotado como "espera a frente N", sem
  reprovar o caso. Na segunda rodada, **todos os casos rodam de novo**, numa série de teste
  que não tenha números pulados (ou depois de inutilizar os pulados), e só então a folha
  pode passar.

### Caso 0, passo zero: Testar conexão com a Sefaz

Achados F-12 e E-9. Depende da frente 4 na main e das funções publicadas.

- **Preparo:** certificado novo no cofre (bloco 3), ambiente Homologação, Emissão fiscal
  ativa desligada. Logado como admin.
- **Passos:** em `/app/fiscal`, área **Certificado digital**, apertar **Testar conexão com
  a Sefaz**.
- **Na tela:** a resposta de que o serviço da Sefaz-RS está em operação (status do serviço,
  cStat 107). Se falhar, a tela diz se foi conexão, certificado ou a cadeia de confiança.
- **Na consulta da Sefaz-RS:** nada; este teste só pergunta o status do serviço, não gera
  nota nem gasta número.
- **Se falhar:** **parar o roteiro.** Nada segue. Anotar a mensagem exata e levar ao dono o
  custo aproximado da alternativa (servidor intermediário ou provedor de emissão pago por
  nota) e as opções gratuitas, para ele decidir antes de construir qualquer coisa.
- **Anotar:** linha 0 da folha, com a data, a hora e a mensagem da tela.

### Caso 1, primeira nota: dinheiro sem troco, um item

Achados E-1, E-5 e F-10, E-13 e F-8, E-12 e F-5, S-1.

- **Preparo:** Emissão fiscal ativa **ligada em Homologação**, série de teste. Um produto
  com imposto completo do grupo "comida feita na casa".
- **Passos:** vender 1 unidade, pagar o valor exato em dinheiro, sem CPF.
- **Na tela:** nota **autorizada** e cupom com a tarja de homologação e o QR Code. Nenhum
  aviso de erro. Ter saído da venda do usuário caixa prova a frente 2 (S-1).
- **Na consulta da Sefaz-RS:** a nota aparece **Autorizada**, com o mesmo valor total, data
  e hora da venda e forma de pagamento Dinheiro. O QR Code abre a consulta sem erro (prova
  que o ID do CSC foi sem zeros à esquerda, E-1). Digitar a chave na consulta por chave e
  anotar qual endereço funcionou (E-12 e F-5).
- **Regras resolvidas aqui** (ver "Regras a confirmar na homologação"): se a Sefaz recusar
  pela descrição do primeiro item em homologação (rejeição 373) ou pelo responsável técnico
  (rejeição 972), anotar o código e o texto. A correção entra antes de seguir para o caso 2.
- **Anotar:** linha 1, com série, número, chave, cStat e o endereço de consulta que valeu.

### Caso 2, dinheiro com troco

- **Preparo:** o mesmo do caso 1.
- **Passos:** venda de R$ 32,50, cliente entrega R$ 50,00 em dinheiro, troco de R$ 17,50.
- **Na tela:** nota autorizada; o cupom mostra o valor pago e o troco.
- **Na consulta da Sefaz-RS:** valor da nota R$ 32,50, pagamento em Dinheiro de R$ 50,00 e
  troco de R$ 17,50. A Sefaz exige troco igual ao pago menos o valor da nota (rejeição 869
  se não fechar).
- **Anotar:** linha 2. **Guarde esta nota:** ela volta no caso 17.

### Caso 3, cartão de crédito

Achados F-4 e E-18.

- **Preparo:** pagamento de cartão lançado no caixa como de costume.
- **Passos:** venda paga inteira no cartão de crédito.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** forma de pagamento Cartão de Crédito, valor certo.
- **Regra resolvida aqui:** se a Sefaz recusar por falta do grupo do cartão (rejeição 391,
  tipo de integração do pagamento), anotar. A correção (grupo do cartão, com CNPJ da
  credenciadora e bandeira quando o RS exigir) entra antes de seguir.
- **Anotar:** linha 3.

### Caso 4, cartão de débito

- **Preparo e passos:** iguais ao caso 3, pagando no débito.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** forma de pagamento Cartão de Débito, valor certo.
- **Anotar:** linha 4. Se o caso 3 pediu o grupo do cartão, conferir que o débito também leva.

### Caso 5, Pix

Achado E-18.

- **Passos:** venda paga inteira no Pix.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** forma de pagamento Pix (o código usado hoje é 17), valor
  certo. Se a Sefaz recusar o código ou pedir dados do pagamento, anotar o código e o texto.
- **Anotar:** linha 5.

### Caso 6, pagamento misto

- **Passos:** venda de R$ 60,00 paga com R$ 20,00 em dinheiro, R$ 20,00 no cartão de crédito
  e R$ 20,00 no Pix.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** três formas de pagamento, cada uma com R$ 20,00, somando o
  valor da nota.
- **Anotar:** linha 6.

### Caso 7, venda com desconto

- **Passos:** venda com dois itens de valores diferentes e um desconto na conta (por exemplo,
  R$ 5,00), paga em dinheiro.
- **Na tela:** nota autorizada; o cupom mostra o desconto.
- **Na consulta da Sefaz-RS:** valor da nota igual à soma dos itens menos o desconto, e o
  desconto aparece repartido nos itens.
- **Anotar:** linha 7.

### Caso 8, venda com taxa de serviço de 10%

Achado E-21. Antes deste caso, **conferir com o contador** como a taxa entra na nota. Hoje
ela vai como **outras despesas** (vOutro), fora da base do ICMS, repartida nos itens
(decisão R-01 da onda 5, que já pedia para conferir com o contador). A alternativa é deixar
a taxa fora da nota. Anotar a resposta do contador antes de vender.

- **Passos:** venda com taxa de serviço de 10%, paga em cartão.
- **Na tela:** nota autorizada. O cupom pode mostrar o total sem a taxa até a frente 10
  estar na main (T-5); anotar se acontecer.
- **Na consulta da Sefaz-RS:** valor da nota igual à soma dos itens mais a taxa, com a taxa
  em outras despesas. Se o contador mandou a taxa ficar fora da nota, o resultado esperado
  passa a ser o valor sem a taxa, e o código precisa mudar antes de o caso passar.
- **Anotar:** linha 8, com a resposta do contador.

### Caso 9, CPF na nota

- **Preparo:** um CPF válido de alguém da equipe, com autorização dessa pessoa.
- **Passos:** na pergunta "CPF na nota fiscal", digitar o CPF; pagar em dinheiro.
- **Na tela:** nota autorizada; o cupom mostra o CPF do consumidor.
- **Na consulta da Sefaz-RS:** a nota traz o consumidor identificado pelo CPF.
- **Anotar:** linha 9, **sem o CPF**.

### Caso 10, bebida com substituição tributária (CEST)

Achados E-8 e F-6.

- **Preparo:** uma bebida (refrigerante, cerveja ou água) cadastrada com o CFOP, o CSOSN e o
  **CEST** da tabela do contador.
- **Passos:** vender a bebida sozinha, em dinheiro.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** o item mostra o CEST e a tributação de substituição tributária
  da tabela do contador.
- **Anotar:** linha 10.

### Caso 11, produto com CST de PIS e COFINS 49 ou 99

Achado F-3. Só se a tabela do contador usar esses códigos; se não usar, marcar "não se
aplica" na folha.

- **Passos:** vender um produto cadastrado com CST de PIS e de COFINS 49 ou 99.
- **Na tela:** nota autorizada.
- **Na consulta da Sefaz-RS:** o item com o CST do cadastro.
- **Anotar:** linha 11.

### Caso 12, cortesia (venda sem valor a pagar)

Achados C-13 e T-18. A regra é do contador (pergunta da cortesia no raio-x).

- **Passos:** fechar uma venda com total zero (cortesia).
- **Na tela:** **nenhuma nota** sai e nenhum número é gasto; a frase não afirma regra
  fiscal. Com a frente 5, a pergunta do CPF não aparece.
- **Na consulta da Sefaz-RS:** nada.
- **Anotar:** linha 12, com a resposta do contador sobre o documento da cortesia, se já houver.

### Caso 13, produto sem imposto bloqueia a nota

Achados T-1 (frente 5) e F-2.

- **Preparo:** um produto de teste **sem** NCM, CFOP ou CSOSN (criar só para o caso).
- **Passos:** vender esse produto.
- **Na tela:** a nota **não** é pedida à Sefaz; o caixa lê que falta o imposto, com o
  **nome do produto** e o que fazer. O pedido **não** entra na fila de reenvio.
- **Na consulta da Sefaz-RS:** nada; nenhum número gasto (conferir em Notas emitidas que
  nenhuma nota nova apareceu com número).
- **Depois:** completar o imposto do produto, ou apagá-lo.
- **Anotar:** linha 13.

### Caso 14, nota recusada mostra o motivo no caixa

Achados T-3 e T-11 (frente 5).

- **Preparo:** o produto de teste do caso 13 com um **NCM que não existe** (por exemplo,
  `99999999`), só em Homologação.
- **Passos:** vender esse produto.
- **Na tela:** o caixa mostra que a Sefaz **recusou**, com o motivo em português, o que fazer
  e o texto da Sefaz para repassar ao contador. Em Notas emitidas a nota aparece Rejeitada,
  com o motivo.
- **Na consulta da Sefaz-RS:** a chave **não** existe (nota recusada não vale).
- **Depois:** voltar o NCM certo ou apagar o produto. **Anote o número** desta nota: ele
  ficou sem uso e vai para o caso 19.
- **Anotar:** linha 14, com o código e o texto da recusa.

### Caso 15, caixa sem internet

Decisão 054 e achados C-6 e E-19. Também confere que a venda termina com **uma nota só**
(item 18 da bateria do F-17, dois pedidos da mesma venda).

- **Preparo:** desligar a internet do computador do caixa (cabo ou Wi-Fi), com o sistema
  aberto.
- **Passos:** fazer uma venda em dinheiro e anotar a hora. Esperar alguns minutos. Religar
  a internet e deixar o caixa aberto até o reenvio rodar.
- **Na tela:** sem internet, a venda fecha, o caixa avisa que a nota fica para quando a
  internet voltar, e a venda aparece **sem nota** até sair. Com a internet de volta, a nota
  sai sozinha e vira autorizada.
- **Na consulta da Sefaz-RS:** a nota está Autorizada com a **data e hora do envio**, não a
  da venda (é o comportamento decidido). Uma **única** nota para essa venda.
- **Anotar:** linha 15, com a hora da venda e a hora da nota. Mostrar ao contador (pergunta
  sobre o caixa sem internet no raio-x).

### Caso 16, reimpressão

Achado C-12.

- **Passos:** em Notas emitidas, abrir a nota do caso 1 e apertar **Reimprimir cupom**.
  Repetir com a nota do caso 9.
- **Na tela:** a segunda via igual à nota: mesmo número, série, chave, QR Code, valor e
  forma de pagamento; na do caso 9, com o CPF e, na do caso 2, com o troco (T-14, frente 10).
- **Na consulta da Sefaz-RS:** o QR Code da segunda via abre a mesma nota.
- **Anotar:** linha 16.

### Caso 17, cancelamento dentro do prazo

Achados C-9 e T-15.

- **Preparo:** uma venda nova em dinheiro, com nota autorizada há **menos de 30 minutos**
  (ver "Prazos").
- **Passos:** em Notas emitidas, abrir essa nota e cancelar com uma justificativa de pelo
  menos 15 caracteres. Logado como quem pode cancelar.
- **Na tela:** nota **Cancelada** (cStat 135, ou 155 em alguns casos). A tela mostra até que
  horas dava para cancelar.
- **Na consulta da Sefaz-RS:** a nota aparece **Cancelada**, com o evento de cancelamento.
- **Depois:** tentar cancelar a nota do **caso 2** (já passou o prazo): a tela **recusa** e
  diz o que fazer. Anotar a frase.
- **Anotar:** linha 17, com o horário da autorização, o do cancelamento e a frase do fora
  do prazo.

### Caso 18, contingência forçada (depende da frente 7)

Achados C-14, C-1, E-2, F-7, C-2 e C-4. **Não usar a URL gravada:** desde a S-11 a função
ignora `url_autorizacao` e usa a tabela pública por UF, então apontar a URL para um endereço
morto **não** simula a Sefaz fora. A contingência é testada por um **modo de teste que só vale
em homologação** e força o estouro do tempo, criado pela **frente 7**. Enquanto a frente 7
não estiver na main, este caso fica **pendente** e a Produção não liga.

- **Preparo:** frente 7 na main e funções publicadas de novo; ligar o modo de teste de
  contingência do jeito que a frente 7 documentar. Ele não pode funcionar em Produção.
- **Passos:**
  1. Fazer uma venda em dinheiro. O cupom sai **na hora**, em contingência offline, com a
     legenda de contingência e o aviso âmbar na tela. A nota fica Pendente.
  2. Fazer uma segunda venda e **cancelar a venda** antes de a nota ser transmitida. A tela
     avisa que a nota está esperando a Sefaz e o que fazer depois (C-4).
  3. Desligar o modo de teste. Esperar a nova tentativa online ou apertar "Reenviar agora"
     em Notas emitidas.
- **Na tela:** as pendentes viram **Autorizadas**; o estabelecimento **sai da
  contingência sozinho** (`tenant_fiscal_config.contingencia_ativa` volta a falso). A nota da
  venda cancelada fica marcada para cancelar, com o prazo visível.
- **Na consulta da Sefaz-RS:** cada nota de contingência Autorizada, com a data e o motivo da
  entrada em contingência; o QR Code de contingência abre a consulta. Cancelar a nota da
  venda cancelada dentro do prazo e conferir Cancelada.
- **Resposta perdida (C-2):** se a frente 7 oferecer no modo de teste o estouro **depois**
  de a Sefaz receber a nota, conferir que o sistema consulta a chave antes de refazer e que
  a venda termina com uma nota só. Sem esse modo, marcar como "não testado" e avisar o dono.
- **Anotar:** linha 18, com a hora de entrada e de saída da contingência.

### Caso 19, inutilização de número pulado

Achados C-5, C-10 e T-16.

- **Preparo:** o número que ficou sem uso no caso 14 (nota recusada). Em Notas emitidas,
  conferir que nenhum outro número da série de teste ficou pulado; se houver, anotar todos.
  Nunca incluir na faixa o número de uma nota Pendente de contingência.
- **Passos:** na Configuração fiscal, **Inutilizar faixa de numeração**: série de teste,
  número inicial e final iguais ao número do caso 14, justificativa de pelo menos 15
  caracteres.
- **Na tela:** faixa **inutilizada** (cStat 102), mostrando quais números.
- **Na consulta da Sefaz-RS:** a consulta por chave não mostra faixa inutilizada; o
  comprovante é o protocolo que a tela guarda (`nfce_inutilizacoes.xml`, o procInutNFe).
  Conferir com o contador se ele quer ver no portal do contribuinte.
- **Anotar:** linha 19, com a faixa e a data. Conferir o prazo em "Prazos".

### Caso 20, conferir os XMLs guardados

- **Passos:** no Supabase, conferir que cada nota do roteiro tem o XML guardado em
  `nfce_emitidas.xml` (com o protocolo de autorização) e a inutilização em
  `nfce_inutilizacoes.xml`.
- **Anotar:** linha 20.

### Regras a confirmar na homologação

Estas regras não têm fonte oficial aberta; a própria resposta da Sefaz-RS decide. O caso
indica onde cada uma aparece.

| Regra | Achados | Caso | O que muda conforme a resposta |
| --- | --- | --- | --- |
| Texto do primeiro item em homologação ("NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL", rejeição 373) | E-5, F-10 | 1 | A frente 1 manda o texto só com tpAmb 2. Anotar se o RS cobrou ou não |
| Grupo do cartão (tipo de integração, CNPJ da credenciadora, bandeira; rejeição 391) e código do Pix | F-4, E-18 | 3, 4, 5 | Se o RS cobrar, o grupo entra no XML antes da Produção |
| Responsável técnico pelo sistema (rejeição 972, a critério da UF) | E-13, F-8 | 1 | Se o RS cobrar, vai o CNPJ de quem desenvolve o sistema (pergunta ao dono sobre o CNPJ da Kora) |
| Endereço de consulta por chave (urlChave) | E-12, F-5 | 1 | Anotar o endereço que funcionou; a tabela da frente 4 e o cupom da frente 10 usam esse |
| Taxa de serviço no total | E-21 | 8 | Resposta do contador: em outras despesas (como hoje) ou fora da nota |

### Folha de resultados

Copiar para um documento do estabelecimento e preencher lá. Uma linha por caso, uma folha
por rodada (rodada 1 com as frentes 1 a 6, rodada 2 com as frentes 1 a 10). Rodada: `__`.

| Caso | Data e hora | Série e número | cStat e motivo | Consulta Sefaz-RS bateu? | Passou? | Observação |
| --- | --- | --- | --- | --- | --- | --- |
| 0, Testar conexão | | não se aplica | | não se aplica | | |
| 1, dinheiro sem troco | | | | | | endereço de consulta: |
| 2, dinheiro com troco | | | | | | |
| 3, cartão de crédito | | | | | | |
| 4, cartão de débito | | | | | | |
| 5, Pix | | | | | | |
| 6, pagamento misto | | | | | | |
| 7, desconto | | | | | | |
| 8, taxa de serviço | | | | | | resposta do contador: |
| 9, CPF na nota | | | | | | não anotar o CPF |
| 10, bebida com CEST | | | | | | |
| 11, PIS e COFINS 49 ou 99 | | | | | | |
| 12, cortesia | | não se aplica | não se aplica | não se aplica | | |
| 13, produto sem imposto | | não se aplica | não se aplica | não se aplica | | |
| 14, nota recusada | | | | | | número para o caso 19: |
| 15, caixa sem internet | | | | | | hora da venda e da nota: |
| 16, reimpressão | | | | | | |
| 17, cancelamento | | | | | | frase do fora do prazo: |
| 18, contingência | | | | | | rodada 1: espera a frente 7 |
| 19, inutilização | | | | | | faixa: |
| 20, XMLs guardados | | | | | | |

---

## 6. Virar a chave para PRODUÇÃO (só com a folha toda passando)

**Só depois de todos os casos do bloco 5 passarem na rodada 2** (o caso 11 pode ser "não
se aplica"; o caso 18 não pode ficar pendente), ou seja, com as frentes 7 a 10 do raio-x na
main e publicadas e o que a rodada 1 apontou corrigido (passo 11 do caminho). Se o contador
confirmar IBS e CBS para o Simples em 2027, a frente 11 também precisa estar na main.

O estabelecimento tem **um único CSC guardado** (a função `certificado-fiscal` grava
um valor só, por cima do anterior). O CSC de homologação e o de produção são
diferentes na Sefaz, então a troca é feita na tela, junto com o ambiente.

- [ ] O dono decidiu sobre o reenvio das pendências pelo servidor (bloco 2).
- [ ] Gerar o CSC de **produção** no portal da Sefaz-RS (gratuito).
- [ ] Na Configuração fiscal: **Ambiente de emissão** em **Produção** (a tela pede
      confirmação). Os endereços da Sefaz trocam sozinhos para os de produção, menos algum
      que tenha sido digitado à mão; conferir.
- [ ] Trocar a **Série** da série de teste para a **série de produção** combinada com o
      contador, e conferir com ele o **número inicial** (F-18). O contador de número não
      volta sozinho ao trocar de ambiente; se o número de produção não começar onde o
      contador mandou, parar e ajustar antes de ligar.
- [ ] Trocar o `csc_id` pelo idToken de produção e salvar.
- [ ] Na área **Certificado digital**, digitar a **senha do CSC de produção** no campo
      "Digite para trocar a senha do CSC" e salvar.
- [ ] Ligar **Emissão fiscal ativa**.
- [ ] Emitir **uma** NFC-e real de baixo valor, conferir na consulta pública da Sefaz-RS
      (ambiente de produção) e mandar ao contador.
- [ ] Acompanhar as primeiras emissões reais (logs da Edge, sem segredo) por alguns dias.

---

## 7. Emissor por provedor (Brasil NFe), só quando a Kora escolher (rodada 240, decisão 057)

O caminho direto (blocos 0 a 6) continua o padrão. Um estabelecimento passa a emitir pela Brasil NFe só
quando a plataforma escolhe no Console. Passo a passo completo e mapa de campos em
`docs/07_APIS/brasilnfe.md`. A decisão 054 continua valendo: nenhuma nota, nem de teste, até haver
cliente real.

- [ ] Conta da Kora contratada na Brasil NFe e os pontos a confirmar com o fornecedor respondidos (RS
      atendido, contingência offline, `IdentificadorInterno` repetido, webhook, homologação gratuita,
      desconto por volume).
- [ ] Segredo `BRASILNFE_USER_TOKEN` guardado nas funções (`supabase secrets set`); `BRASILNFE_URL` só se
      for outra base, e sempre https.
- [ ] Migration `supabase/migrations/20270305_provedor_fiscal.sql` aplicada; a conferência no fim dela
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

## Prazos (a confirmar com o contador)

Achado F-16. Nenhum destes prazos foi conferido em fonte oficial aberta. O contador
confirma cada um antes da Produção, e a fonte confirmada vai para o código, no lugar da
marca de confirmar.

| Prazo | Valor usado hoje | Fonte citada | Situação |
| --- | --- | --- | --- |
| Cancelar a nota | 30 minutos, contados do dhEmi (`LIMITE_CANCELAMENTO_MINUTOS_PADRAO`, `nfceEventoCancelamento.js`) | Legislação da Sefaz-RS, não aberta | A confirmar com o contador: o valor, se conta da autorização (C-9) e o caminho depois do prazo (cancelamento por substituição, nota de devolução ou outro) |
| Inutilizar número pulado | Nenhum aviso no sistema | Cláusula décima sexta do Ajuste SINIEF 19/16 (até o dia 10 do mês seguinte), via fonte secundária; Ajuste SINIEF 26/19 (quebra de sequência sem inutilização vira contingência não transmitida), via resumo de busca | A confirmar com o contador |
| Transmitir nota de contingência | Reenvio a cada 10 minutos, só com um caixa aberto | Manual de Contingência Offline (primeiro dia útil seguinte), via resultado de busca; outra fonte fala em 24 horas e outra diz que a restrição saiu | A confirmar com o contador |
| Códigos de Sefaz parada | cStat 108 e 109 (`nfceContingenciaDecisao.js`) | Tabela de códigos do MOC, não aberta | A confirmar na tabela oficial ou na própria homologação |

---

## Referência rápida, cStat que importam

| Serviço           | Sucesso        | Observação                                  |
|-------------------|----------------|---------------------------------------------|
| Status do serviço | **107**        | Serviço em operação (caso 0)                |
| Autorização       | **100**        | Nota autorizada                             |
| Cancelamento      | **135 / 155**  | Evento registrado (155 = fora do prazo em alguns casos) |
| Inutilização      | **102**        | Faixa homologada, guarda o procInutNFe      |

Recusas que este roteiro espera encontrar ou descartar: 373 (texto do primeiro item em
homologação), 391 (grupo do cartão), 972 (responsável técnico), 869 (troco que não fecha),
204 e 539 (duplicidade, a confirmar) e 108 e 109 (Sefaz parada, a confirmar).

## Onde está cada peça no código

- **Núcleos puros:** `src/features/fiscal/regras/nfce*.js` (montagem e validação de XML, SOAP, assinatura, desfechos), testáveis, sem segredo.
- **Assinatura e transmissão (Edge):** `supabase/functions/_shared/nfceTransmissao.ts` (único lugar com `node-forge` e a chave privada).
- **Edge Functions:** `supabase/functions/{emitir,reenviar,cancelar,inutilizar}-nfce/` e `supabase/functions/certificado-fiscal/` (recebe certificado e CSC, preenche a configuração).
- **Cofre por estabelecimento:** `supabase/functions/_shared/credenciaisFiscais.ts` (`carregarCredenciaisDoEmitente`; e, para o emissor por provedor, `carregarTokenDoProvedor`).
- **Emissor por provedor:** `supabase/functions/_shared/provedorFiscal.ts` (adaptador da Brasil NFe), `src/features/fiscal/regras/provedores/brasilNfe.js` (tradução), `supabase/functions/provedor-fiscal/` e o `pelaBrasilNfe.ts` de cada função de nota.
- **Preenchimento automático:** `src/features/fiscal/regras/preenchimentoFiscal.js` e `src/features/fiscal/regras/enderecosSefaz.js`.
- **Front:** `src/features/fiscal/dados/fiscal.js` (chamadas às Edge), `src/features/fiscal/desktop/` (PainelFiscal com InutilizarNumeracao, CertificadoDigital, HistoricoNfce com CancelarNfce, BotaoReimprimirNfce e ReenviarPendentesNfce).
- **Config do tenant:** `src/features/fiscal/dados/fiscalConfigRepo.js` e `src/features/fiscal/regras/validarConfigFiscal.js` (allow-list de escrita, sem segredo).

---

**Lembrete final:** se algo falhar em homologação, olhe primeiro a configuração: (1) CSC ou
`csc_id` trocados entre homologação e produção, (2) certificado vencido ou senha errada,
(3) estabelecimento não credenciado como emissor de NFC-e na Sefaz-RS, (4) produto sem
imposto ou com código fora da tabela do contador. Se a configuração estiver certa, a recusa
é defeito de código: anote o código e o texto na folha e leve para a frente do raio-x que
cuida daquele assunto.

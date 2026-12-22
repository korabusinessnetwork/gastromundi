# Rodada 241: emissor de notas por provedor (Brasil NFe), as telas

## 1. Escopo
Pedido do dono (2026-12-22): deixar o sistema pronto para emitir NFC-e pelo Brasil NFe (R$ 49,90 por mês
por CNPJ), com a conta do provedor sendo da Kora e cada estabelecimento cadastrado nela. O dono do
estabelecimento não abre conta nem entra no site do provedor: ele envia certificado, senha, Inscrição
Estadual e CSC na Configuração fiscal, como já faz, e um botão cadastra a empresa dele no emissor. Direto na
Sefaz continua sendo o padrão. Esta rodada é só a parte de tela; o servidor é a rodada 240, em paralelo.

- **Camada de dados** `src/features/fiscal/dados/provedorFiscal.js`: `situacaoDoProvedor()`,
  `cadastrarNoEmissor()`, `situacaoDosProvedoresPlataforma()` e `definirProvedor(tenantId, provedor)`, cada
  uma devolvendo `{ data, error }` com `error.message` em português do dia a dia, sem lançar. A função
  ausente do banco (migration 20270226 ainda não aplicada) vira Direto na Sefaz com `disponivel: false`,
  sem erro.
- **Configuração fiscal**: um quadro novo, **Emissor de notas** (`EmissorDeNotas.jsx` e `.css`), logo abaixo
  do quadro Certificado digital. Diz por onde as notas saem (Direto na Sefaz ou Brasil NFe). Com Brasil NFe:
  a situação num selo (Ainda não cadastrado, Cadastrado, Cadastro recusado), o motivo da recusa, a data do
  cadastro, e o botão **Cadastrar no emissor** (**Atualizar cadastro** quando já cadastrado). Só o admin usa
  o botão; ele fica desabilitado, com a lista do que falta, sem certificado válido, sem a senha do CSC ou sem
  a Inscrição Estadual. Carregando, erro com Tentar de novo, sucesso e recusa aparecem no próprio quadro.
  O estado mora no gancho `src/features/fiscal/hooks/useEmissorDeNotas.js`.
- **Quadro do que falta para emitir**: `oQueFaltaParaEmitir` em `validarConfigFiscal.js` acrescenta
  "Cadastrar o estabelecimento no emissor de notas." quando o emissor é o Brasil NFe e a situação não é
  cadastrada. Na tela, o quadro Situação da nota fiscal ganha o passo **Cadastro no emissor de notas**
  (antes do Emissão ligada), e o título deixa de dizer "Tudo pronto para emitir" enquanto falta o cadastro.
- **Console da plataforma**: na janela **Add-ons** do estabelecimento (a que já mostra os adicionais), o
  quadro **Como este estabelecimento emite nota** (`EmissorDoEstabelecimento.jsx` e `.css`), com Direto na
  Sefaz e Brasil NFe lado a lado, a confirmação antes de trocar e a situação do cadastro com o motivo da
  recusa. Na aba **Saúde da operação**, a lista **Cadastro no emissor de notas (Brasil NFe)**
  (`EmissoresDeNota.jsx` e `.css`): cada estabelecimento que emite pelo emissor, os recusados primeiro, com o
  motivo.

### Por que as telas são intuitivas
- **Configuração fiscal**: a primeira linha do quadro responde a pergunta do dono, "por onde as minhas notas
  saem?". Com Direto na Sefaz, o quadro diz que não há nada para fazer e não mostra botão. Com Brasil NFe, a
  situação é um selo de três palavras possíveis, colorido como o selo do certificado logo acima (verde,
  âmbar, vermelho), e a recusa vem com o motivo. Há um botão só, que diz o que faz, e o rótulo muda para
  Atualizar cadastro quando o cadastro já existe, com a dica de usar depois de trocar o certificado ou a
  senha do CSC. Prevenção de erro antes de mensagem de erro: sem o que o emissor exige, o botão fica
  desabilitado e a tela lista o que falta, com o nome do quadro onde resolver. Nada de conta, site, chave ou
  termo técnico: o dono lê "emissor de notas", "cadastro" e "motivo".
- **Console**: as duas opções aparecem lado a lado com a atual marcada; trocar não acontece no clique, abre
  uma confirmação que diz o que muda ("as próximas notas de X passam a sair pelo Brasil NFe") e o que o
  estabelecimento precisa fazer depois. A Saúde da operação começa por quem está com o cadastro recusado,
  que é quem não está emitindo nota, e some quando ninguém usa o emissor.

## 2. Fora de escopo
- O servidor (rodada 240): a migration 20270226, as RPCs, a Edge Function `provedor-fiscal`, os
  `regras/provedores/**`, a emissão pelo emissor, os cenários de banco, os guardas de SQL, a documentação da
  API e o checklist de produção. Esta rodada só consome o contrato e testa com o Supabase simulado.
- O portão do adicional de nota fiscal e o preço: o dono ainda decide se a nota fica no pacote ou à parte.
  O quadro do Console não liga nem desliga o add-on; ele só escolhe por onde as notas saem.
- A janela de pendências de configuração (`src/features/configuracoes/regras/pendencias.js`): continua com o
  `oQueFaltaParaEmitir` de `preenchimentoFiscal.js`, sem o item do emissor (resíduo 1).
- Notas de atualização, backlog, schema, `memory/decisions.md` e histórico do loop: da integração.
- O Jarvas.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-22, transcrito no escopo. Contrato com a rodada 240:
  `tenant_fiscal_config.provedor` (`sefaz` padrão, ou `brasilnfe`), trocado só pelo super-admin pela RPC
  `fiscal_definir_provedor(p_tenant, p_provedor)`; `fiscal_situacao_provedor()` para admin ou gerente do
  próprio estabelecimento, devolvendo `{provedor, situacao, mensagem, atualizado_em, ambiente}`;
  `fiscal_situacao_provedores_plataforma()` só para o super-admin; Edge Function `provedor-fiscal`
  `{acao: 'cadastrar'}` com 200, 412 (`{erro, dica, falta}`), 403 e 502 (`{erro, dica}`), e ainda 401 (sessão
  inválida) e 503 (conta da plataforma no emissor não configurada no servidor), tratados no ajuste 2.
- CLAUDE.md: intuitividade, sem travessão nem emoji em texto de tela, TDD, organização por domínio (só
  `dados/` fala com o Supabase), CSS separado com as variáveis `--gm-*`, segurança multi-estabelecimento.
- **Decisões tomadas aqui:**
  - **`oQueFaltaParaEmitir` mora em `preenchimentoFiscal.js`, não em `validarConfigFiscal.js` como o pedido
    supunha.** `preenchimentoFiscal.js` é importado pela Edge Function `certificado-fiscal` (Deno) e fica
    fora do território. Por isso `validarConfigFiscal.js` exporta um `oQueFaltaParaEmitir(config,
    certificado, emissor)` que chama o original e acrescenta o item do emissor; sem o terceiro argumento, a
    lista é a mesma de antes. O PainelFiscal passou a importar daqui.
  - **O que falta para o botão é uma função pura** (`oQueFaltaParaCadastrarNoEmissor` em
    `validarConfigFiscal.js`): certificado ausente ou vencido (pelo `situacaoDoCertificado` de sempre),
    senha do CSC e Inscrição Estadual salva. O ID do CSC não entra: o pedido nomeou as três coisas, e o
    servidor responde 412 se exigir mais.
  - **O passo do quadro Situação da nota fiscal** vem de `passoDoEmissor` (pura, em
    `validarConfigFiscal.js`) e é posto antes do Emissão ligada pelo PainelFiscal, sem mexer em
    `passosDaEmissao`.
  - **O quadro lê a situação sozinho e avisa o PainelFiscal** (`aoMudar`), no mesmo molde do
    CertificadoDigital com a ficha. O quadro do que falta usa o que o quadro do emissor leu.
  - **Quem vê o botão ativo**: o papel `admin`, o mesmo critério do certificado (`podeEditar`). A gerência vê
    a situação e o botão desabilitado com "Só o dono do estabelecimento pode cadastrar no emissor." Quem não
    é admin nem gerente recebe da RPC a recusa (42501), e o quadro mostra "Só o dono ou a gerência do
    estabelecimento veem o emissor de notas.", sem Tentar de novo. O PainelFiscal recebe
    `{ semPermissao: true }` e o quadro Situação da nota fiscal pede "Peça ao dono para conferir o emissor de
    notas.", sem falar em falha de leitura (ajuste 2 da revisão).
  - **Banco sem a migration**: `PGRST202` ou `42883` (o critério de `caixa.js` e do vigia do Console). Na
    Configuração fiscal, o quadro mostra só Direto na Sefaz. No Console, a janela diz que a escolha aparece
    depois que o banco for atualizado, sem botão, e a lista da Saúde não aparece.
  - **Leitura do corpo do erro da Edge Function**: o supabase-js põe o Response em `error.context`; a leitura
    segue `lerCorpoDoErro` de `iaCardapio.js`, mas é própria porque precisa do status e da lista `falta`. A
    frase do corpo (`erro` mais `dica`) aparece como veio no 412 e no 502; o 401, o 403, o 503 e qualquer
    outra falha usam frase fixa (o 401 e o 503 desde o ajuste 2 da revisão). Os códigos de `falta` conhecidos (`certificado`, `csc`, `senha_csc`, `csc_id`, `ie`, `cnpj`)
    viram rótulo; um código desconhecido aparece como veio.
  - **Normalização**: provedor fora da lista vira `sefaz` e situação fora da lista vira `nao_cadastrada`
    (o lado seguro: ninguém lê "cadastrado" sem o servidor dizer).
  - **No Console, o quadro fica na janela Add-ons**, a tela por estabelecimento dentro de
    `src/features/console`. A página do Console (`src/pages/console`) fica fora do território e não foi
    editada. A troca de emissor pede confirmação nos dois sentidos, porque nos dois muda por onde notas
    reais saem.
  - **A situação depois do cadastro** vem da resposta do servidor (`{situacao, mensagem}`), com a data de
    agora; o próximo carregamento lê a do banco. Depois de uma recusa (412, 403, 502 ou falha), o quadro relê
    a situação do banco sem passar por carregando (ajuste 1 da revisão).
  - **O nome Brasil NFe aparece na tela do estabelecimento**: o pedido nomeou o rótulo. A explicação diz
    "um emissor parceiro do sistema", sem falar de conta da Kora nem de termos técnicos.

## 4. Arquivos afetados
- Novos: `src/features/fiscal/dados/provedorFiscal.js` e `.test.js`;
  `src/features/fiscal/hooks/useEmissorDeNotas.js`;
  `src/features/fiscal/desktop/EmissorDeNotas.jsx`, `.css` e `.test.jsx`;
  `src/features/console/desktop/EmissorDoEstabelecimento.jsx`, `.css` e `.test.jsx`;
  `src/features/console/desktop/EmissoresDeNota.jsx`, `.css` e `.test.jsx`.
- Alterados: `src/features/fiscal/regras/validarConfigFiscal.js` e `.test.js`;
  `src/features/fiscal/desktop/PainelFiscal.jsx` e `.test.jsx`;
  `src/features/console/desktop/AddonsModal.jsx` e `.test.jsx`;
  `src/features/console/desktop/SaudeDashboard.jsx` e `.test.jsx`.
- Sem migration.

## 5. Critérios de aceite
1. A camada de dados chama `fiscal_situacao_provedor` e devolve a situação normalizada; provedor ou
   situação desconhecidos viram o padrão seguro. Prova: `provedorFiscal.test.js`, "chama a RPC do próprio
   estabelecimento..." e "provedor ou situação fora da lista...".
2. Banco sem a migration (PGRST202 e 42883): a leitura do estabelecimento vira Direto na Sefaz com
   `disponivel: false`, a da plataforma vira lista vazia, e a troca devolve erro humano marcado. Prova:
   "banco sem a migration..." nos três blocos de `provedorFiscal.test.js`.
3. Sem permissão (42501), cada função devolve frase humana marcada, nunca o texto do Postgres. Prova:
   "usuário sem permissão...", "quem não é da plataforma...", "sem permissão: só a plataforma troca".
4. `cadastrarNoEmissor` chama `provedor-fiscal` com `{acao: 'cadastrar'}`; 412 traz a frase e a lista
   `falta` do corpo; 403, a frase do dono; 502, o motivo do corpo; falha de rede ou exceção, frase genérica
   sem termo técnico. Prova: bloco `cadastrarNoEmissor` de `provedorFiscal.test.js` (6 casos; mais 2 do 503 e
   do 401 no ajuste 2).
5. `definirProvedor` não chega ao banco com provedor fora da lista nem sem estabelecimento. Prova: "provedor
   fora da lista nem chega ao banco" e "sem estabelecimento nem chega ao banco".
6. `oQueFaltaParaEmitir` com Brasil NFe não cadastrado ou recusado acrescenta o cadastro no emissor, depois
   dos itens da Sefaz; cadastrado, Direto na Sefaz ou sem emissor, nada muda. Prova: bloco "oQueFaltaParaEmitir
   com o emissor de notas" de `validarConfigFiscal.test.js` (5 casos).
7. O que falta para cadastrar lista certificado (ausente ou vencido), senha do CSC e Inscrição Estadual;
   ISENTO conta como informada. Prova: bloco `oQueFaltaParaCadastrarNoEmissor` (4 casos).
8. Configuração fiscal, sem provedor (Direto na Sefaz): o quadro diz por onde emite e não mostra cadastro.
   Prova: `EmissorDeNotas.test.jsx`, "sem provedor (Direto na Sefaz)..."; `PainelFiscal.test.jsx`, "Direto na
   Sefaz: o quadro diz por onde emite e a situação segue pronta".
9. Não cadastrado: selo Ainda não cadastrado, o admin cadastra, o botão vira Cadastrando... desabilitado (um
   segundo clique não chama de novo), e o sucesso aparece na hora com o selo Cadastrado e o botão Atualizar
   cadastro. Prova: "não cadastrado: diz que falta e o admin cadastra com retorno imediato".
10. Cadastrado: selo, data e o botão Atualizar cadastro ativo, com a dica de atualizar depois de trocar o
    certificado. Prova: "cadastrado: mostra a situação e oferece atualizar o cadastro".
11. Recusado: selo Cadastro recusado com o motivo, e o botão Cadastrar no emissor ativo. Prova: "recusado:
    mostra o motivo e deixa cadastrar de novo" e "cadastro devolvido como recusado...".
12. Faltando pré-requisito: botão desabilitado, "Para cadastrar, falta:" com a lista, e o clique não chama o
    servidor. Prova: "faltando pré-requisito: botão desabilitado com o que falta".
13. Banco sem a migration: só Direto na Sefaz, sem erro e sem botão. Prova: "banco sem a migration: trata
    como Direto na Sefaz, sem erro e sem cadastro".
14. Sem permissão: a gerência vê a situação com o botão desabilitado e o porquê; quem não pode ver lê a frase
    humana, sem botão. Prova: "usuário sem permissão de cadastrar (gerência)..." e "usuário que não pode ver
    o emissor...".
15. Carregando, falha de leitura com Tentar de novo, 412 com o que falta e 502 com o motivo. Prova: "mostra
    que está carregando...", "falha na leitura: avisa e deixa tentar de novo", "servidor diz que falta
    pré-requisito (412)..." e "emissor recusou na hora (502)...".
16. No PainelFiscal, Brasil NFe sem cadastro acrescenta o passo Cadastro no emissor de notas e tira o "Tudo
    pronto para emitir"; cadastrado, volta o "Tudo pronto". Prova: bloco "emissor de notas (rodada 241)" de
    `PainelFiscal.test.jsx`.
17. Console: o emissor atual aparece marcado; trocar pede confirmação que nomeia o estabelecimento e o que
    muda; cancelar não troca; confirmar chama `definirProvedor(id, provedor)` e mostra o retorno; erro mantém
    o emissor de antes; clicar no atual não pede nada. Prova: `EmissorDoEstabelecimento.test.jsx` (6 casos).
18. Console: situação do cadastro (cadastrado com data, recusado com motivo), banco sem a migration sem
    botões nem erro, leitura recusada sem botões de troca, falha com Tentar de novo. Prova: os outros 5 casos
    de `EmissorDoEstabelecimento.test.jsx`.
19. A janela Add-ons mostra o quadro com Direto na Sefaz marcado por padrão, e os 17 casos de antes seguem
    passando. Prova: `AddonsModal.test.jsx`, "mostra como o estabelecimento emite nota...".
20. Saúde da operação: só quem emite pelo Brasil NFe, recusados primeiro com o motivo; sem ninguém, ou sem a
    migration, não aparece; falha com Tentar de novo. Prova: `EmissoresDeNota.test.jsx` (4 casos) e
    `SaudeDashboard.test.jsx`, "lista o cadastro no emissor de notas de quem emite pelo Brasil NFe...".
21. Nenhum texto de tela com travessão ou emoji; lint, suíte completa e build verdes. Prova: `npm run lint`,
    `npm test` (555 arquivos, 8411 testes, com `travessaoGuard` e `emojiGuard`) e `npm run build`.

## 6. Edge cases
- **Ficha do certificado ainda carregando** (`undefined`): o botão fica desabilitado sem lista do que falta,
  para não piscar "falta o certificado" antes da leitura.
- **Certificado vencido**: conta como faltando, com "Trocar o certificado digital, o atual venceu."
- **Servidor devolve `situacao: 'recusada'` com 200**: o quadro mostra o selo e o motivo, e o retorno vem
  como alerta, não como sucesso.
- **Corpo do erro ilegível** ou função fora do ar: frase genérica, nunca "Edge Function" nem "Failed to
  fetch".
- **Estabelecimento fora da lista da plataforma**: a lista só traz quem tem Configuração fiscal, então o
  quadro diz que falta a Configuração fiscal e não oferece a troca (ajuste 1 da revisão).
- **Troca no Console em andamento**: as opções e os botões da confirmação ficam desabilitados, e a trava de
  clique repetido segura a segunda chamada.
- **Recusa sem motivo**: "O emissor não disse o motivo. Confira os dados e cadastre de novo." no quadro e
  "Cadastro recusado, sem motivo informado." no Console.
- **Leitura da situação falha**: o PainelFiscal recebe `{ erroLeitura: true }`, o quadro Situação da nota
  fiscal ganha o passo Emissor de notas como não conferido e o título fica "Situação da nota fiscal", nunca
  "Tudo pronto para emitir" (ajuste 1 da revisão).
- **Usuário que não pode ler o emissor** (tem a permissão Configurações, mas não é admin nem gerente): o
  PainelFiscal recebe `{ semPermissao: true }`, o passo Emissor de notas diz "Peça ao dono para conferir o
  emissor de notas." e o título fica "Situação da nota fiscal" (ajuste 2 da revisão).
- **Emissor ainda carregando**: o PainelFiscal começa com o emissor `undefined`; o título fica "Situação da
  nota fiscal" e não há passo do emissor até a leitura voltar (ajuste 2 da revisão).
- **Cadastro com 503 ou 401**: frase própria, sem mandar tentar de novo nem conferir a internet (ajuste 2 da
  revisão).

## 7. Ordem segura de publicação
1. **Esta rodada pode subir antes da 240.** Sem a migration 20270226, as RPCs não existem: a Configuração
   fiscal mostra Direto na Sefaz, o Console diz que a escolha aparece depois da atualização do banco e a
   Saúde não mostra a lista. Nada quebra e nada técnico aparece. A Edge Function `provedor-fiscal` só é
   chamada pelo botão, que só aparece com o Brasil NFe escolhido, o que só acontece depois da migration.
2. **Depois, a 240**: migration e a Edge Function `provedor-fiscal` publicada antes de alguém escolher o
   Brasil NFe no Console. Se a função não estiver publicada, o botão devolve a frase genérica ("Não deu para
   falar com o emissor de notas agora...").
   **Pré-requisito antes de qualquer troca no Console:** o segredo `BRASILNFE_USER_TOKEN` (o token da conta
   da Kora no Brasil NFe) guardado nas funções do Supabase. Sem ele, a função responde 503 e o dono lê "O
   emissor de notas ainda não foi ligado pela Kora. Fale com o suporte." (ajuste 2 da revisão).
3. **Por último, no Console**, trocar o emissor de um estabelecimento de teste para Brasil NFe e cadastrar
   pela Configuração fiscal dele, em homologação.

## Resultado do build (2026-12-22)
21 de 21 critérios em sim. Vistos falhando antes, pelo motivo certo: `provedorFiscal.test.js`,
`EmissorDeNotas.test.jsx`, `EmissorDoEstabelecimento.test.jsx` e `EmissoresDeNota.test.jsx` com o módulo
inexistente; os 11 casos novos de `validarConfigFiscal.test.js` com "não é função"; os 3 do PainelFiscal, o
do AddonsModal e o da Saúde sem o quadro na tela. Lint limpo, suíte completa (555 arquivos, 8411 testes) e
build verdes. Sem migration.

## Ajuste 1 da revisão (2026-12-22)
A revisão independente pediu um ponto obrigatório e três menores. Conferi cada um no código desta rodada e
na migration 20270226 da rodada 240 (`fiscal_definir_provedor` recusa com `object_in_use`, 55006, quando há
nota esperando envio, e com `no_data_found`, P0002, sem `tenant_fiscal_config`;
`fiscal_situacao_provedores_plataforma` só lista quem tem `tenant_fiscal_config`). Concordo com os quatro e
corrigi os quatro.

- **Obrigatório, a recusa da troca de emissor perdia o motivo.** `definirProvedor` devolvia "Não foi possível
  trocar o emissor de notas. Tente de novo." para as duas recusas que tentar de novo não resolve. Agora:
  55006 vira "Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair." com
  `notaEsperando: true`, e P0002 vira "Este estabelecimento ainda não tem a Configuração fiscal preenchida.
  A troca do emissor fica disponível depois que o dono preencher." com `semConfiguracao: true`. A frase é
  fixa no JS, não o texto do banco, como nas outras recusas desta camada.
- **Obrigatório, o Console oferecia a troca a quem não tem Configuração fiscal.** Com a lista disponível e o
  estabelecimento fora dela, `EmissorDoEstabelecimento` dizia Direto na Sefaz e deixava clicar em Brasil
  NFe, com uma troca que sempre falha. Agora o quadro diz "X ainda não preencheu a Configuração fiscal. A
  escolha do emissor aparece aqui depois que o dono preencher.", sem os botões.
- **Menor, a recusa do cadastro não relia a situação.** O gancho `useEmissorDeNotas` relê
  `fiscal_situacao_provedor` depois de qualquer erro do cadastro, sem passar por carregando (o quadro e o
  retorno continuam na tela). Assim, "Atualizar cadastro" recusado troca o selo para Cadastro recusado, o
  passo do PainelFiscal para Falta e o título deixa de dizer "Tudo pronto". Se a releitura falhar, fica o
  que já estava (resíduo 6). A Edge Function `provedor-fiscal` ainda não estava na worktree da 240 quando
  conferi; a gravação da recusa foi confirmada pela `fiscal_gravar_provedor_empresa` (`situacao` em
  `cadastrada` ou `recusada`). Reler é certo nos dois casos: o banco é a fonte.
- **Menor, sem ler o emissor a tela afirmava prontidão.** O quadro Emissor de notas manda
  `{ erroLeitura: true }` pelo `aoMudar`. `oQueFaltaParaEmitir` acrescenta "Conferir o emissor de notas, não
  deu para ler por onde as notas saem." e `passoDoEmissor` devolve o passo Emissor de notas, não feito, com
  "Não deu para conferir por onde as notas saem. Veja o quadro Emissor de notas, mais abaixo.". O título vira
  "Situação da nota fiscal".
- **Menor, a frase de sucesso prometia demais.** "Empresa cadastrada no emissor. As notas já podem sair por
  ele." virou "Empresa cadastrada no emissor de notas.", porque a emissão pode estar desligada ou faltar
  outro item do quadro.

### Critérios novos
22. `definirProvedor` com 55006 devolve a frase da nota esperando envio, marcada `notaEsperando`, sem "Tente
    de novo". Prova: `provedorFiscal.test.js`, "nota esperando envio (55006)...".
23. `definirProvedor` com P0002 devolve a frase da Configuração fiscal não preenchida, marcada
    `semConfiguracao`, sem "Tente de novo". Prova: "sem configuração fiscal (P0002)...".
24. Console, estabelecimento fora da lista disponível: diz que falta a Configuração fiscal, com o nome, sem os
    botões de troca e sem alerta; com nota esperando envio, a recusa aparece com o motivo e o emissor de
    antes segue marcado. Prova: `EmissorDoEstabelecimento.test.jsx`, "estabelecimento fora da lista..." e
    "nota esperando envio...". `AddonsModal.test.jsx` passou a trazer a linha do estabelecimento na lista.
25. Configuração fiscal, recusa do cadastro: o quadro relê a situação (502 de quem estava cadastrado vira
    Cadastro recusado com o motivo do banco e o `aoMudar` recebe `recusada`; 412 também relê); se a
    releitura falhar, o retorno e o selo de antes ficam, sem virar erro de leitura. Prova:
    `EmissorDeNotas.test.jsx`, "cadastrado, atualizar e o emissor recusa (502)...", "falta pré-requisito
    (412): também relê a situação" e "releitura depois da recusa falha...".
26. Leitura do emissor em erro: o `aoMudar` recebe `{ erroLeitura: true }`; o que falta e o passo pedem para
    conferir o emissor; o PainelFiscal não diz "Tudo pronto para emitir" nem "Nota fiscal ligada". Prova:
    `EmissorDeNotas.test.jsx`, "falha ao ler o emissor..."; `validarConfigFiscal.test.js`, bloco "emissor que
    não deu para conferir"; `PainelFiscal.test.jsx`, "leitura do emissor falhou...".
27. Sucesso do cadastro diz só "Empresa cadastrada no emissor de notas.". Prova: "não cadastrado: diz que
    falta e o admin cadastra com retorno imediato".
28. Lint, suíte completa (555 arquivos, 8421 testes) e build verdes. Sem migration.

### Resultado do ajuste
28 de 28 critérios em sim. Vistos falhando antes, pelo motivo certo, 11 casos: os dois de `definirProvedor`
(sem a marca, com a frase genérica), o do Console fora da lista (com os botões na tela), os quatro do
`EmissorDeNotas` (frase antiga, uma leitura só, `aoMudar` com `null`), os dois de `validarConfigFiscal` (lista
vazia, passo nulo) e o do PainelFiscal (sem o passo). O caso "nota esperando envio" do Console já passava
antes, porque o quadro mostra qualquer `error.message`; fica como prova de ponta a ponta da frase nova.

## Ajuste 2 da revisão (2026-12-22)
A revisão de segurança e a revisão independente pediram três pontos. Conferi cada um no código e na Edge
Function `provedor-fiscal` da rodada 240 (commit d49257e): ela responde 401 `{erro: 'Sessão inválida.',
dica: 'Entre de novo no sistema.'}` (e 401 "Não autorizado." sem cabeçalho) e 503 `{erro: 'O emissor de notas
ainda não está ligado no servidor da Kora.', dica: 'Fale com o suporte da Kora.'}` quando falta o
`BRASILNFE_USER_TOKEN` e o estabelecimento ainda não tem token guardado. Concordo com os três e corrigi os
três.

- **Segurança A-1, o 503 e o 401 viravam falha de internet.** `cadastrarNoEmissor` só lia o corpo no 412 e no
  502; os dois caíam em "Não deu para falar com o emissor de notas agora. Confira a internet e tente de novo
  em alguns minutos.", que manda o dono tentar sem fim. Agora o 503 vira `tipo: 'indisponivel'` com "O
  emissor de notas ainda não foi ligado pela Kora. Fale com o suporte." e o 401 vira `tipo: 'sessao'` com
  "Sua sessão terminou. Entre de novo no sistema.". Das duas correções propostas, escolhi a de tipo próprio
  com frase fixa, e não a de usar a frase do corpo em qualquer status: o 500 da função traz na dica "Erro
  interno. O detalhe técnico foi registrado no log da função.", termo técnico que não deve chegar ao dono, e
  frase fixa no JS é o padrão desta camada. O 500 segue com a frase genérica, que para ele é certa. O segredo
  `BRASILNFE_USER_TOKEN` entrou como pré-requisito na ordem segura de publicação, antes da troca no Console.
- **Segurança A-2, sem permissão de ver o emissor parecia falha técnica.** Quem tem a permissão Configurações
  mas não é admin nem gerente recebe 42501 de `fiscal_situacao_provedor`; o `EmissorDeNotas` mandava
  `{ erroLeitura: true }` e o quadro Situação da nota fiscal dizia "Não deu para conferir por onde as notas
  saem", para sempre. Agora manda `{ semPermissao: true }`; `oQueFaltaParaEmitir` acrescenta só "Peça ao
  dono para conferir o emissor de notas." e `passoDoEmissor` devolve o passo Emissor de notas, não feito, com
  a mesma frase. Como a lista do que falta não fica vazia, o título é "Situação da nota fiscal", nunca "Tudo
  pronto para emitir".
- **Menor, o emissor carregando valia como Direto na Sefaz.** O estado `emissor` do PainelFiscal começava em
  `null`, e um estabelecimento Brasil NFe não cadastrado via "Tudo pronto para emitir" por um instante. Agora
  começa em `undefined`; enquanto for `undefined`, o título é "Situação da nota fiscal" e `passoDoEmissor`
  não devolve passo.

### Critérios novos
29. `cadastrarNoEmissor` com 503 devolve `tipo: 'indisponivel'` e "O emissor de notas ainda não foi ligado
    pela Kora. Fale com o suporte.", sem "tente de novo" nem "internet"; com 401, `tipo: 'sessao'` e frase
    terminando em "Entre de novo no sistema.". Prova: `provedorFiscal.test.js`, "503: o emissor ainda não foi
    ligado pela Kora..." e "401: sessão vencida pede para entrar de novo". No quadro, o 503 aparece no
    alerta sem Tentar de novo: `EmissorDeNotas.test.jsx`, "503 no cadastro...".
30. Usuário que não pode ler o emissor: o `aoMudar` recebe `{ semPermissao: true }`, nunca
    `{ erroLeitura: true }`; o que falta e o passo pedem só "Peça ao dono para conferir o emissor de notas.";
    o PainelFiscal não mostra "Não deu para conferir..." nem "Tudo pronto para emitir". Prova:
    `EmissorDeNotas.test.jsx`, "usuário que não pode ver o emissor: avisa a tela de cima com a marca própria";
    `validarConfigFiscal.test.js`, bloco "emissor que o usuário não pode ver"; `PainelFiscal.test.jsx`,
    "usuário que não pode ver o emissor: pede ao dono para conferir, sem falar em falha".
31. Emissor ainda carregando, com a configuração e a ficha prontas: o título é "Situação da nota fiscal", sem
    passo do emissor e sem "Tudo pronto para emitir"; lido Direto na Sefaz, volta o "Tudo pronto". Prova:
    `PainelFiscal.test.jsx`, "emissor ainda carregando: não diz Tudo pronto..."; `validarConfigFiscal.test.js`,
    "emissor ainda carregando (undefined): sem passo e sem item".
32. Lint, suíte completa (555 arquivos, 8430 testes) e build verdes. Sem migration, sem banco.

### Resultado do ajuste 2
32 de 32 critérios em sim. Vistos falhando antes, pelo motivo certo, 7 casos: os dois de `cadastrarNoEmissor`
(`tipo` `falha` no lugar de `indisponivel` e `sessao`), o do `EmissorDeNotas` (`aoMudar` com
`{ erroLeitura: true }`), os dois de `validarConfigFiscal` (lista vazia e passo nulo) e os dois do
PainelFiscal (sem o pedido ao dono; "Tudo pronto para emitir" na tela com o emissor carregando). Dois casos
novos já passavam antes e ficam como prova: o "503 no cadastro" do `EmissorDeNotas`, porque o quadro mostra
qualquer `error.message` que a camada de dados der, e o "emissor ainda carregando (undefined)" de
`validarConfigFiscal`, porque o padrão do parâmetro já tratava `undefined` como sem emissor; a correção do
carregando está no título do PainelFiscal.

## Resíduos (registrados, fora deste item)
1. **Pendências de configuração** (`src/features/configuracoes/regras/pendencias.js`) ainda não cobram o
   cadastro no emissor: trocar o import para o `oQueFaltaParaEmitir` de `validarConfigFiscal.js` e passar a
   situação do emissor, com um título para a chave `emissor`. Fora do território desta rodada.
2. **O `ambiente` da situação** (homologação ou produção do cadastro) não aparece na tela. Se a 240 exigir
   novo cadastro ao trocar de ambiente, o quadro precisa avisar.
3. **Os códigos de `falta` do 412** foram supostos (`certificado`, `csc`, `senha_csc`, `csc_id`, `ie`,
   `cnpj`); conferir com a 240 na integração e completar o mapa em `EmissorDeNotas.jsx`.
4. **O código da recusa de permissão** das RPCs foi suposto `42501`; se a 240 usar outro, a frase vira a
   genérica de falha, com Tentar de novo, e o PainelFiscal volta a receber `{ erroLeitura: true }` no lugar de
   `{ semPermissao: true }`. Conferir na integração.
5. **Decisão do dono pendente**: se a nota pelo emissor entra no pacote ou é cobrada à parte (R$ 49,90 por
   CNPJ por mês). Esta rodada não mexe no add-on nem no preço.
6. **Releitura depois da recusa do cadastro que também falha**: o selo fica como estava até recarregar a
   página. O alerta da recusa continua na tela, então o dono sabe que não cadastrou.
7. **Troca no Console recusada com P0002** quando o estabelecimento estava na lista (só se a configuração
   sumir entre a leitura e a troca): a frase aparece, mas os botões seguem na tela até reabrir a janela.

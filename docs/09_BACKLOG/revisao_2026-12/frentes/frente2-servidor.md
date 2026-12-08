FRENTE 2, SERVIDOR (funções de borda), commit d3b56db6. Só leitura: nada foi editado. No banco usei apenas consultas read_only (definições de função, índices, policies), e para conferir o que está publicado usei GET na API de gestão (lista de funções e corpo publicado).

O achado mais grave fica na fronteira com o banco. A RPC de numeração fiscal que a emitir-nfce usa deixa uma conta sem estabelecimento avançar a numeração de qualquer outro (S-01). Logo depois vem a produção: quatro funções ainda rodam uma versão de julho, anterior às correções de segurança que estão no repositório (S-02).

**Achados**

- id: S-01
  camada: servidor (depende do banco)
  gravidade: crítico
  titulo: A numeração de NFC-e de qualquer estabelecimento pode ser queimada por uma conta sem estabelecimento
  prova: em produção, `proximo_numero_nfce` faz `IF NOT (p_tenant_id = public.tenant_atual_id() OR public.is_super_admin()) THEN RAISE`. Ela é chamada em supabase/functions/emitir-nfce/index.ts:328 e o papel `authenticated` tem EXECUTE. Quando `tenant_atual_id()` volta NULL, a conta fica `NOT (NULL OR false)`, que dá NULL, e o IF não dispara.
  impacto: uma conta logada sem estabelecimento consegue avançar o contador de notas de outro estabelecimento chamando a RPC direto. A conta criada pelo cadastro sozinho em /comecar, antes de pagar, é exatamente assim. Basta saber o id do outro estabelecimento. Ficam buracos na numeração fiscal de quem não fez nada.
  correcao: trocar a guarda por `IF p_tenant_id IS DISTINCT FROM tenant_atual_id() AND public.is_super_admin() IS NOT TRUE THEN RAISE`, no padrão do superAdminGuard. Revisar as outras RPCs com o mesmo `IF NOT (... = tenant_atual_id() ...)`.
  esforco: pequeno
  depende_de: frente do banco (migration)

- id: S-02
  camada: servidor
  gravidade: importante
  titulo: Produção roda uma versão antiga de manage-user, importar-dados, ler-cardapio-ia e provisionar-estabelecimento
  prova: a lista de funções da API de gestão mostra essas quatro publicadas em 2026-07-30 14:36 UTC. O repositório tem correções posteriores (commits f7000175 de 18/08 e c5c941cb de 14/09). O corpo publicado traz `"Access-Control-Allow-Origin": "*"` fixo e não lê ORIGENS_PERMITIDAS. A importar-dados publicada devolve `r.error.message` do Postgres ao cliente, onde o repositório já trata em supabase/functions/importar-dados/index.ts:274-280. A certificado-fiscal foi publicada em 03/12 às 17:52, antes da mudança em src/features/fiscal/regras/preenchimentoFiscal.js (e208e6e9, 18:04).
  impacto: as correções de segurança que constam como feitas não valem em produção. O CORS segue curinga e a importação mostra o texto do banco na tela.
  correcao: republicar as quatro funções e a certificado-fiscal, com autorização do dono. Incluir no pós-merge uma conferência da data de publicação contra o último commit de cada função.
  esforco: pequeno
  depende_de: dono (deploy)

- id: S-03
  camada: servidor
  gravidade: importante
  titulo: A nota fiscal é montada com itens, valores, pagamentos e CPF vindos do corpo, sem conferir com a venda gravada
  prova: supabase/functions/emitir-nfce/index.ts:141-146 (`venda` e `vendaId` crus), :800-802 (`dest`, `itens` e `pagamentos` direto no XML), :852-854 (`qCom`, `vUnCom` e `vProd` do corpo). O `vendaId` não passa por checagem de formato nem de existência no estabelecimento.
  impacto: qualquer caixa pode emitir uma NFC-e válida na Sefaz com valor diferente da venda registrada, ou sem venda nenhuma, por erro ou por má-fé. O que vai para o fisco pode não bater com o caixa.
  correcao: ler a venda pelo `vendaId` no banco, com a sessão do chamador, e montar itens e pagamentos a partir dela. Do corpo, aceitar só o CPF do consumidor, validado.
  esforco: médio
  depende_de: nenhum

- id: S-04
  camada: servidor
  gravidade: importante
  titulo: Duplo clique simultâneo em emitir gera duas NFC-e para a mesma venda
  prova: emitir-nfce/index.ts:284-299 (o próprio código diz que falta o índice). Em produção, `nfce_emitidas_venda_idx` é um índice comum (tenant_id, venda_id), não único.
  impacto: duas chamadas ao mesmo tempo passam as duas pela checagem e reservam dois números. Saem duas notas autorizadas para uma venda só, uma duplicidade fiscal que alguém terá de cancelar à mão.
  correcao: índice único parcial em (tenant_id, venda_id) WHERE venda_id IS NOT NULL AND status IN ('autorizada','pendente') AND xml_tipo IS NOT NULL, ou reservar a venda numa linha de trava antes de numerar.
  esforco: médio
  depende_de: frente do banco (migration)

- id: S-05
  camada: servidor
  gravidade: importante
  titulo: Clicar "pagar" duas vezes cria duas cobranças no Asaas, e a do cadastro fica órfã e viva
  prova: supabase/functions/cadastro-self-service/index.ts:238-273 (as duas chamadas veem `cobranca_id` vazio, as duas criam cliente e assinatura, e o segundo update sobrescreve o id). supabase/functions/assinatura-recarga/index.ts:221-257 (as duas veem "sem pendente" e as duas inserem e criam cobrança). Não há índice único de cobrança pendente por estabelecimento.
  impacto: no cadastro, a assinatura órfã continua gerando mensalidade no Asaas. Se a pessoa pagar o link órfão, o aviso não acha o cadastro e o dinheiro entra sem liberar nada. Na recarga ficam duas cobranças em aberto e o cliente pode pagar as duas.
  correcao: travar por estabelecimento ou conta antes de criar. Um caminho é um índice único parcial de pendente por tenant, com insert antes do gateway. Para o cadastro, reservar a criação com update condicional (`cobranca_id IS NULL` e marca "criando").
  esforco: médio
  depende_de: frente do banco (índice)

- id: S-06
  camada: servidor
  gravidade: importante
  titulo: O aviso do gateway responde 200 mesmo quando o crédito dos dias falha, e a mensalidade recorrente não tem outro caminho de reprocesso
  prova: cadastro-self-service/index.ts:122-125 (`.catch` só registra no log e a função segue para `json({ ok: true })`). O "Já paguei" (assinatura-recarga/index.ts:140-143) só olha a cobrança `pendente`, e a mensalidade do segundo mês em diante não tem linha pendente.
  impacto: se o banco falhar no momento do aviso, o Asaas não reenvia. O estabelecimento pagou, os dias não entram e ele pode ser bloqueado por vencimento.
  correcao: devolver 500 quando `creditarPagamento` falhar, para o Asaas tentar de novo. É seguro porque `creditar_assinatura` não credita o mesmo pagamento duas vezes.
  esforco: pequeno
  depende_de: nenhum

- id: S-07
  camada: servidor
  gravidade: importante
  titulo: Uma conta de funcionário existente consegue pagar um cadastro novo, e o estabelecimento nasce sem administrador
  prova: cadastro-self-service/index.ts:129-135 aceita qualquer JWT válido. Em supabase/functions/_shared/cadastroSelfService.ts:229-246, `usuarioDoPerfil` devolve o usuário que a pessoa já tem, pula `criarPerfil`, e mesmo assim conclui.
  impacto: alguém que já trabalha em outro estabelecimento e usa a mesma conta paga, o estabelecimento é criado e ninguém consegue entrar nele. Dinheiro recebido sem produto entregue.
  correcao: em `pagar`, recusar com frase clara quando já existe linha em `users` para esse `auth_id`, ou exigir conta nova.
  esforco: pequeno
  depende_de: nenhum

- id: S-08
  camada: servidor
  gravidade: importante
  titulo: A fila de reenvio trava atrás de notas "fantasma" sem XML
  prova: emitir-nfce/index.ts:695-719 grava `status: "pendente"` com `xml: null`. reenviar-nfce/index.ts:133-138 pega as 20 pendentes mais antigas sem filtrar por XML, e :158-165 só soma tentativa e segue.
  impacto: com 20 números reservados que falharam, essas notas ocupam o lote para sempre. As notas de contingência de verdade nunca são retransmitidas e passam do prazo de envio à Sefaz.
  correcao: filtrar a fila por `xml_tipo = 'assinado'` e dar às reservas com falha um status próprio, por exemplo "a_inutilizar".
  esforco: pequeno
  depende_de: nenhum

- id: S-09
  camada: servidor
  gravidade: importante
  titulo: Inutilizar aceita faixa sem teto e números ainda não usados
  prova: supabase/functions/inutilizar-nfce/index.ts:97-105 só confere que os números são inteiros, que a faixa está em ordem e que a série vai de 0 a 999. Não compara com `proximo_numero` nem limita o tamanho da faixa.
  impacto: um administrador que digitar errado (por exemplo 100 a 100000) inutiliza na Sefaz números futuros, de forma irreversível. As vendas seguintes passam a ser rejeitadas e o caixa para de emitir nota.
  correcao: recusar `nNFFin >= proximo_numero` da série atual e faixas acima de um teto (por exemplo 1000), com frase explicando o motivo.
  esforco: pequeno
  depende_de: nenhum

- id: S-10
  camada: servidor
  gravidade: importante
  titulo: O teto diário da leitura de cardápio por IA libera sem limite em qualquer erro da contagem
  prova: supabase/functions/ler-cardapio-ia/index.ts:181-195. Qualquer `usoErr` segue sem teto. Pela definição em produção, `registrar_uso_ia` levanta erro quando não há estabelecimento no token.
  impacto: se a contagem falhar por qualquer motivo, a leitura segue sem limite. Cada chamada leva até 10 imagens de 5 MB. É custo de IA sem teto, e cota grátis compartilhada esgotada para todos.
  correcao: liberar só quando a função não existe (PGRST202 ou 42883), como `decidirCotaJarvas` já faz, e recusar com 503 nos outros erros.
  esforco: pequeno
  depende_de: nenhum

- id: S-11
  camada: servidor
  gravidade: menor
  titulo: O estabelecimento pode apontar os endereços da Sefaz e do QR Code para qualquer URL
  prova: a policy `fiscal_config_write_admin` deixa o admin gravar toda a `tenant_fiscal_config`, que só tem CHECKs de ambiente, crt, série e número. supabase/functions/_shared/nfceTransmissao.ts (`postSoapSefaz`) faz POST no `url_autorizacao` da tabela, e emitir-nfce/index.ts:371-382 usa `url_qrcode` no cupom.
  impacto: o servidor faz requisições para qualquer endereço escolhido pelo estabelecimento, apresentando o certificado dele. O QR Code do cupom pode levar o consumidor a uma página falsa.
  correcao: derivar as URLs no servidor com `enderecosDaSefaz(uf, ambiente)` em vez de ler da coluna, ou usar CHECK com lista fechada de domínios da Sefaz.
  esforco: pequeno
  depende_de: frente do banco (se for por CHECK)

- id: S-12
  camada: servidor
  gravidade: menor
  titulo: Texto técnico do banco, do Auth e do Google aparece na tela
  prova: emitir-nfce/index.ts:296; supabase/functions/cancelar-nfce/index.ts:112 e :202; inutilizar-nfce/index.ts:209; supabase/functions/reenviar-nfce/index.ts:140; supabase/functions/manage-user/index.ts:144, :196 e :208 (mensagem do Auth, em inglês); supabase/functions/provisionar-estabelecimento/index.ts:128, :167 e :190; ler-cardapio-ia/index.ts:56-92 e :199 (mensagem crua do Google e nomes GEMINI_MODEL e GEMINI_API_KEY); supabase/functions/jarvas-assistente/index.ts:137 ("ANTHROPIC_API_KEY não configurada").
  impacto: o dono vê inglês, nome de constraint e nome de variável de servidor em vez de uma frase que diga o que fazer.
  correcao: passar esses pontos por `registrarFalhaInterna` ou por uma frase fixa por caso, e deixar o detalhe só no log.
  esforco: pequeno
  depende_de: nenhum

- id: S-13
  camada: servidor
  gravidade: menor
  titulo: O CORS volta a curinga quando falta a variável, e não há prova de que ela está configurada
  prova: supabase/functions/_shared/cors.ts:82 (sem ORIGENS_PERMITIDAS devolve "*"). É decisão registrada em docs/11_SEGURANCA/README.md:77-84. Não consegui ler os segredos para confirmar se a variável existe em produção.
  impacto: o token vazado de um caixa pode ser usado a partir de qualquer página aberta no navegador.
  correcao: confirmar no painel que ORIGENS_PERMITIDAS está configurada e registrar isso no runbook de deploy.
  esforco: pequeno
  depende_de: dono (painel)

- id: S-14
  camada: servidor
  gravidade: menor
  titulo: O contexto do Jarvas não tem teto de tamanho, a marca está fixa no prompt e a cota é gasta antes de saber se a IA responde
  prova: jarvas-assistente/index.ts:94, :97 e :114-130 mandam todos os produtos ativos e todo o estoque no prompt. :140 traz "GastroMundi" fixo (vai contra a decisão 017). :81 consome a pergunta antes da checagem da chave em :137 e da falha em :171.
  impacto: com catálogo grande, cada pergunta custa mais. Outro cliente vê a marca errada. Uma pergunta que falhou conta como usada.
  correcao: limitar o estoque aos itens abaixo do mínimo, mais um teto de linhas. Puxar o nome do estabelecimento. Devolver a pergunta à cota quando a IA falhar.
  esforco: pequeno
  depende_de: nenhum

- id: S-15
  camada: servidor
  gravidade: menor
  titulo: Validações de entrada soltas
  prova: manage-user/index.ts:189-195 (`update_password` sem os limites MIN_SENHA e MAX_SENHA que `create` aplica). Corpo JSON inválido vira 500 genérico em vez de 400 em manage-user/index.ts:88, jarvas-assistente/index.ts:75 e ler-cardapio-ia/index.ts:155. provisionar-estabelecimento/index.ts:199 dá `.trim()` em `endereco_origem` sem checar o tipo nem o tamanho. assinatura-recarga/index.ts:75 usa `active === false` em vez de `decidirAcesso`.
  impacto: senha fora da regra entra pelo caminho de troca. Corpo malformado aparece como "erro interno". As regras de acesso ficam diferentes entre funções.
  correcao: aplicar os mesmos limites na troca de senha, usar `.catch(() => null)` com 400 e usar `decidirAcesso` em todas.
  esforco: pequeno
  depende_de: nenhum

- id: S-16
  camada: servidor
  gravidade: menor
  titulo: Cancelar a assinatura duas vezes seguidas relata devolução que falhou
  prova: assinatura-recarga/index.ts:178-195. Na segunda chamada concorrente, o estorno é recusado pelo Asaas (o pagamento já foi estornado) e o valor entra em `naoDevolvido`.
  impacto: a tela diz ao dono que parte do dinheiro não foi devolvida, quando foi.
  correcao: antes de estornar, conferir com `detalharPagamento` se a situação já é "cancelada" e tratar como devolvido.
  esforco: pequeno
  depende_de: nenhum

**O que está bom e não precisa mexer**
- As 12 funções conferem o JWT com `auth.getUser()`, e o papel e a situação ativa vêm de `users` no servidor. O estabelecimento sai do perfil ou da RLS, nunca do corpo. A exceção é `tenant_id` na importação, aceito só para o papel plataforma.
- `manage-user` confere se a pessoa alvo é do mesmo estabelecimento antes de trocar senha ou apagar (IDOR fechado).
- Certificado, senha e CSC ficam no Vault por estabelecimento. O CNPJ de dentro do certificado é conferido antes do uso, e nenhum segredo vai para resposta ou log.
- No pagamento, a situação vem sempre do gateway. O token do aviso é comparado em tempo constante, e `creditar_assinatura` e `criar_estabelecimento_do_cadastro` são idempotentes, só executáveis pelo service role.
- A trava de reenvio por update condicional, o cNF sorteado por gerador criptográfico e o registro do número reservado quando a emissão falha estão corretos.
- O limite diário do Jarvas é atômico no banco e recusa quando não consegue contar. O histórico da conversa é limpo e tem teto.
- Os limites do certificado (64 KB), das imagens (10 imagens de 5 MB) e do CSV (5 MB), e as listas fechadas de ação, período e forma de pagamento estão bem colocados.
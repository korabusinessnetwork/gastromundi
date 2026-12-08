FRENTE 3, dados e estado do front (commit d3b56db6). Só li o código: não alterei nenhum arquivo, não rodei teste e não consultei o banco. As provas são todas arquivo e linha.

Resumo: a fronteira "a tela só fala com o banco pela camada dados" está respeitada. Os riscos reais estão em três lugares: na gravação da venda em três passos, no tempo real das vendas, que escuta uma tabela morta, e na fila offline (nota fiscal travando a fila, duas abas e reenvio que sobrescreve). São 5 críticos, 8 importantes e 8 menores.

- id: D-01
  camada: dados-front
  gravidade: crítico
  titulo: Venda gravada sem itens e sem pagamentos quando a rede cai no meio, em silêncio
  prova: src/features/caixa/regras/vendas.js:275-296 (três inserts separados, sem transação); src/context/CaixaProvider.jsx:66 (`if (isErroDeRede(error)) return;` no onFalha) e :82-101 (só o cabeçalho decide); src/features/caixa/regras/vendas.js:279-285 (no reenvio, a unicidade do cabeçalho vira `jaExistia` e as filhas não são inseridas); src/app/useDrenoFilaOffline.js:84 e :110-123
  impacto: Primeiro caso: o cabeçalho grava e a internet cai antes dos itens. A tela diz que vendeu, nada entra na fila e nada é reportado. Segundo caso: o cabeçalho grava, mas a resposta estoura os 20 segundos. A venda vai para a fila e o reenvio para no "já existia". Nos dois casos a venda fica no banco com o total e sem itens nem formas de pagamento, e o fechamento por forma de pagamento e os relatórios saem errados.
  correcao: Gravar venda, itens e pagamentos numa função do banco, numa transação só e idempotente pelo id da venda. Até lá, quando a falha nas filhas for de rede, a venda inteira deve ir para a fila, e o reenvio deve completar as filhas que faltam.
  esforco: médio
  depende_de:

- id: D-02
  camada: dados-front
  gravidade: crítico
  titulo: O tempo real das vendas escuta a tabela `sales`, que não recebe mais escrita
  prova: src/features/caixa/dados/vendas.js:47-48 (`assinarMudancas("sales-realtime", { table: "sales" })`); src/context/CaixaProvider.jsx:279-296; docs/09_BACKLOG/tech-debt.md:78 (TD009: "nenhum caminho do app grava em `sales`"); a busca por insert em `sales` em src, supabase/functions e migrations não acha nada; src/features/caixa/desktop/FechamentoModal.jsx:45 (o fechamento soma a lista local)
  impacto: Com dois caixas, ou com venda fechada pelo celular, cada aparelho só vê as próprias vendas até recarregar a página. O Saldo do Dia e o fechamento de caixa conferem contra um número errado, que é o bug TD010 de volta. O cancelamento feito em outro aparelho também não chega.
  correcao: Assinar `vendas` (e no Broadcast colocar o gatilho em `vendas`) e montar a venda pelo id, ou reler as vendas da sessão antes de abrir o fechamento.
  esforco: médio
  depende_de:

- id: D-03
  camada: dados-front
  gravidade: crítico
  titulo: Uma nota fiscal que não sai trava a fila offline inteira
  prova: src/app/useDrenoFilaOffline.js:63-71 (para "erro" e "sem_chave" devolve `{ message: "fetch failed" }` de propósito); src/lib/offline/fila.js:77 (`if (isErroDeRede(error)) break;`, a fila é FIFO)
  impacto: Se a configuração fiscal estiver incompleta ou o servidor fiscal devolver erro sempre, a nota fica na frente da fila. Todas as vendas, baixas de estoque e comandas offline que entraram depois dela nunca sobem, sem aviso de que estão presas.
  correcao: No dreno, pular a nota que falhou e seguir com o resto, ou tirar as notas para uma fila própria. O `break` fica só para falha de rede de verdade.
  esforco: pequeno
  depende_de:

- id: D-04
  camada: dados-front
  gravidade: crítico
  titulo: Duas abas no mesmo computador sobrescrevem a fila offline e drenam a mesma operação duas vezes
  prova: src/lib/offline/storageIdb.js:286-290 (o `setItem` grava o espelho inteiro da aba no IndexedDB); :228-270 (a hidratação só roda na subida, as abas não se avisam); src/app/useDrenoFilaOffline.js:21 (a trava `drenandoRef` vale só para a aba)
  impacto: A aba A enfileira uma venda e depois a aba B enfileira outra. B grava a lista dela, que não tem a venda de A. Se A for fechada ou recarregada antes de drenar, a venda some. Quando as duas abas sobem já com a mesma fila, as duas reenviam tudo. Isso duplica o lançamento financeiro (D-06) e sobrescreve comanda (D-05).
  correcao: Usar um registro por operação no IndexedDB, em vez de uma lista inteira numa chave só, e uma trava entre abas (Web Locks ou BroadcastChannel) para drenar uma aba por vez.
  esforco: médio
  depende_de:

- id: D-05
  camada: dados-front
  gravidade: crítico
  titulo: O reenvio offline de comanda sobrescreve os itens lançados por outros aparelhos
  prova: src/context/ComandasProvider.jsx:180-183 (a fila guarda `changes.items` com a lista inteira); src/app/useDrenoFilaOffline.js:33-36 (o reenvio faz um update comum, sem mesclar); src/features/comandas/dados/comandas.js:18-20 e ComandasProvider.jsx:61-64 (insert que estourou o tempo vira upsert completo no reenvio)
  impacto: O garçom fica sem internet e edita a mesa 5 enquanto o caixa lança bebidas nela. Quando a internet volta, a lista antiga do garçom apaga as bebidas da conta, e esse consumo deixa de ser cobrado.
  correcao: Reenviar mudança de itens pela `gravar_itens_comanda` com os uids da base guardados na fila. O insert reenviado deve usar `ignoreDuplicates`, para não regravar por cima.
  esforco: médio
  depende_de: D-04

- id: D-06
  camada: dados-front
  gravidade: importante
  titulo: O lançamento financeiro da venda (inclusive fiado) duplica no reenvio
  prova: src/features/financeiro/dados/financeiro.js:73 (insert sem id do cliente); src/features/pdv/hooks/useFinalizarPagamento.js:138 (enfileira em qualquer erro de rede, inclusive no estouro de tempo); supabase/schema.sql:592 (`venda_id` só tem índice comum, sem unicidade)
  impacto: Se o insert grava e a resposta se perde, ou se duas abas drenam, a receita entra em dobro no Financeiro. No fiado, o cliente fica devendo duas vezes.
  correcao: Gerar o id do lançamento no momento de enfileirar e reenviar com upsert por id, ou criar unicidade por venda e forma de pagamento.
  esforco: pequeno
  depende_de: D-04

- id: D-07
  camada: dados-front
  gravidade: importante
  titulo: A fila não sobe quando volta a internet do provedor sem o computador ter caído
  prova: src/app/useDrenoFilaOffline.js:168-171 (o dreno só reage a `redeOnline`, `loading` e `pendenciasOffline`); src/hooks/useStatusRede.js (usa só `navigator.onLine`); o próprio comentário em src/context/OfflineProvider.jsx:58-66 admite que esse é o caso comum
  impacto: Com o roteador ligado e o link do provedor caído, as vendas vão para a fila. Quando o link volta, a próxima venda sobe direto e as antigas continuam paradas até alguém recarregar a página. Nesse meio tempo os relatórios e os outros aparelhos não veem essas vendas.
  correcao: Tentar drenar de tempos em tempos (por exemplo a cada minuto) enquanto houver pendência, e também logo depois de qualquer escrita que dê certo.
  esforco: pequeno
  depende_de:

- id: D-08
  camada: dados-front
  gravidade: importante
  titulo: Abrir o app sem internet depois que o token venceu desliga o modo offline e confunde o carimbo de estabelecimento
  prova: node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:2547-2573 (sem rede e com token vencido, `getSession` devolve a sessão como null); src/context/SessaoProvider.jsx:158-162 (esse ramo segue com `tenantIdRef` nulo); src/lib/offline/snapshot.js:41 (a cópia carimbada é descartada); src/context/OfflineProvider.jsx:72 (as operações novas são carimbadas com `__tenant: null`); src/lib/offline/fila.js:68-70 (no dreno com estabelecimento nulo, as operações carimbadas antes são puladas)
  impacto: Uma hora depois do último uso, o caixa reabre sem internet e o PDV vem sem cardápio e sem comandas. O que foi enfileirado antes fica preso. O que for enfileirado agora sai sem estabelecimento e, numa origem compartilhada, seria reenviado na sessão de quem logar depois.
  correcao: Ler o estabelecimento do token guardado mesmo vencido (só para carimbar) e não enfileirar operação sem estabelecimento.
  esforco: pequeno
  depende_de:

- id: D-09
  camada: dados-front
  gravidade: importante
  titulo: Dois aparelhos podem abrir a mesma comanda e a tela mostra só uma delas
  prova: src/features/pdv/hooks/usePdv.js:516-531 (o espaço vazio vira comanda nova, com id novo, sem checar o número); src/features/pdv/desktop/ComandaGrid.jsx:26 (`mapa[String(o.comanda)] = o`, a última vence); não há unicidade de número de comanda aberta em supabase/schema.sql nem nas migrations
  impacto: O garçom no celular e o caixa no computador lançam na comanda 12 ao mesmo tempo, ou um deles está sem internet. Viram duas linhas, a grade esconde uma, e o consumo da comanda escondida pode nunca ser cobrado.
  correcao: Criar unicidade por estabelecimento e número entre as comandas abertas, e tratar a recusa juntando na comanda que já existe. Na grade, avisar quando houver número duplicado.
  esforco: médio
  depende_de:

- id: D-10
  camada: dados-front
  gravidade: importante
  titulo: A carga de 90 dias de vendas sem limite pode cortar o histórico ou cair na tabela antiga
  prova: src/features/caixa/dados/vendas.js:9-21 (sem `.range`; os itens e os pagamentos vão por `.in("venda_id", ids)` com todos os ids na URL); src/app/CoordenacaoDaCarga.jsx:126-160 (qualquer erro cai no `sales` legado, que não recebe venda nova, e um segundo erro devolve [] em silêncio)
  impacto: O Supabase corta cada leitura em 1000 linhas por padrão (conferir o max_rows no painel). Os itens de 90 dias passam disso fácil, e então vendas aparecem sem itens. Com algumas centenas de vendas, a URL com os ids pode passar do limite do servidor. Aí cai no `sales` antigo, e as vendas do dia somem do caixa e dos relatórios.
  correcao: Carregar só a sessão de caixa aberta (ou o dia) e buscar os relatórios sob demanda, em páginas, com itens e pagamentos juntos numa leitura só (embed ou RPC).
  esforco: médio
  depende_de:

- id: D-11
  camada: dados-front
  gravidade: importante
  titulo: Comandas e cozinha não releem depois de uma queda do tempo real
  prova: src/lib/aoVoltarParaOApp.js só é usado em src/context/CatalogoProvider.jsx:417; `listarComandas` só é chamado na carga (src/app/CoordenacaoDaCarga.jsx:201); src/features/cozinha/hooks/usePedidosCozinha.js:36-60 só assina
  impacto: O celular do garçom apaga a tela ou o wi-fi oscila. Os eventos perdidos nesse tempo não chegam, e o garçom ou a cozinha trabalham com uma comanda velha até recarregar.
  correcao: Reler comandas e pedidos da cozinha ao voltar para o app, ao reconectar o canal e ao voltar a internet.
  esforco: pequeno
  depende_de:

- id: D-12
  camada: dados-front
  gravidade: importante
  titulo: Caixa aberto e fundo de troco não sincronizam entre aparelhos e começam como "aberto"
  prova: src/context/CaixaProvider.jsx:48 (`useState(true)`); a tabela config não tem tempo real (só mesas, pending, delivery_pedidos, sales, estoque e jarvas_insights são assinadas); CaixaProvider.jsx:207-211 (a checagem de "outro dispositivo fechou" olha só o estado local)
  impacto: Um aparelho fecha o caixa e o outro continua vendendo e fazendo sangria numa sessão encerrada. Se a leitura da config falhar, o PDV abre achando que o caixa está aberto.
  correcao: Assinar `config` (ou reler antes de vender e de movimentar), e começar com o estado "desconhecido" em vez de aberto.
  esforco: pequeno
  depende_de:

- id: D-13
  camada: dados-front
  gravidade: importante
  titulo: Erros da carga inicial vão só para o console, sem estado de erro na tela
  prova: src/app/CoordenacaoDaCarga.jsx:288-297 (só `console.error`) e :154-158 (devolve [] sem aviso)
  impacto: Uma recusa ou falha que não é de rede (por exemplo uma migration faltando) abre o sistema com cardápio, vendas ou equipe vazios, como se fosse um estabelecimento novo. O operador não sabe que algo falhou.
  correcao: Expor um estado de "não deu para carregar X" pelo provider e mostrar um aviso com o botão Recarregar.
  esforco: pequeno
  depende_de:

- id: D-14
  camada: dados-front
  gravidade: menor
  titulo: Assinatura do tempo real sem tratar a falha de conexão
  prova: src/lib/dados/tempoReal.js:97 e :171-173 (`subscribe()` sem callback de status)
  impacto: Com o Broadcast ligado e a migration ou a policy recusando, ou com o canal caindo, nenhuma tela fica sabendo, e a sincronização para em silêncio.
  correcao: Tratar o status do canal: em CHANNEL_ERROR ou TIMED_OUT, avisar e reler a lista (liga com D-11).
  esforco: pequeno
  depende_de: D-11

- id: D-15
  camada: dados-front
  gravidade: menor
  titulo: No modo antigo, o DELETE chega de outros estabelecimentos
  prova: src/lib/dados/tempoReal.js:30-35 (DELETE sem filtro) e :41-46 (sem `tenant_id` no registro antigo, a checagem deixa passar)
  impacto: Cada aparelho recebe o id e a hora das comandas e vendas apagadas por outros estabelecimentos. Não há colisão de dado (os ids são uuid), mas é metadado que vaza. O Broadcast resolve, porque manda o registro inteiro.
  correcao: Ligar o Broadcast em produção, ou descartar o DELETE cujo id não está na lista local.
  esforco: pequeno
  depende_de:

- id: D-16
  camada: dados-front
  gravidade: menor
  titulo: A trava de edição não protege o mesmo login em dois aparelhos e se solta sem rede
  prova: src/features/comandas/dados/comandas.js:59 (`editando_por.eq.${usuario}`); src/context/ComandasProvider.jsx:226-229 (qualquer erro libera a trava)
  impacto: Com o login "caixa" compartilhado em dois terminais, os dois editam a mesma comanda. Hoje quem segura é a mescla atômica dos itens.
  correcao: Identificar a trava por aparelho (id de dispositivo) e não só por usuário.
  esforco: pequeno
  depende_de:

- id: D-17
  camada: dados-front
  gravidade: menor
  titulo: `select()` sem colunas em tabelas com dado pessoal e financeiro
  prova: src/features/clientes/dados/clientes.js:106 e :138; src/features/financeiro/dados/financeiro.js:73 e :104; src/features/cardapio/dados/produtos.js:14 e src/features/cardapio/dados/combos.js:78 (`select("*")`)
  impacto: As escritas devolvem todas as colunas do cliente (documento, telefone, endereço) e do lançamento, contra a regra do CLAUDE.md. Hoje só vai para quem já pode ler, mas qualquer coluna nova vaza junto.
  correcao: Nomear as colunas de retorno, como já é feito em `users` e `caixa_movimentos`.
  esforco: pequeno
  depende_de:

- id: D-18
  camada: dados-front
  gravidade: menor
  titulo: Listas que engolem o erro e mostram vazio
  prova: src/features/estoque/hooks/useNotasFiscais.js:57-59; src/features/delivery/desktop/CardPedido.jsx:87-88; src/features/jarvas/dados/jarvasEngine.js:55
  impacto: Uma falha de leitura aparece como "nenhuma nota" ou "pedido sem itens", e o usuário conclui errado.
  correcao: Checar o `.error` e mostrar o estado de erro com a opção de tentar de novo.
  esforco: pequeno
  depende_de:

- id: D-19
  camada: dados-front
  gravidade: menor
  titulo: Cópia offline com nome de cliente fica no navegador depois de sair
  prova: src/app/CoordenacaoDaCarga.jsx:407-411 (a cópia guarda as comandas com `cliente_nome`, o endereço da Ponte etc. no localStorage); src/context/SessaoProvider.jsx:384-398 (o logout não apaga a cópia); src/features/impressao/dados/impressao.js:133 (cache antigo sem carimbo de estabelecimento é aceito)
  impacto: Dados do estabelecimento continuam no computador depois do logout. O carimbo impede que outro estabelecimento leia a cópia, mas não protege quem senta na máquina.
  correcao: Apagar a cópia offline no logout quando a fila estiver vazia, e recusar o cache de impressão sem carimbo.
  esforco: pequeno
  depende_de:

- id: D-20
  camada: dados-front
  gravidade: menor
  titulo: A carga inicial lê todos os fechamentos da história
  prova: src/features/caixa/dados/caixa.js:6-8 (sem `.limit`, com o blob JSONB inteiro)
  impacto: A abertura do sistema fica mais lenta a cada mês. Depois de 1000 fechamentos, os mais antigos somem da lista em silêncio.
  correcao: Limitar aos fechamentos recentes e paginar o histórico na tela de relatórios.
  esforco: pequeno
  depende_de: D-10

- id: D-21
  camada: dados-front
  gravidade: menor
  titulo: O intervalo do Jarvas é por aparelho, não por estabelecimento
  prova: src/features/jarvas/dados/jarvasEngine.js:50-52 (a chave `jarvas_ultima_analise` não leva o estabelecimento)
  impacto: Um super-admin ou um aparelho que troca de estabelecimento deixa de rodar a análise do segundo por 6 horas.
  correcao: Incluir o id do estabelecimento na chave.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer:
- A fronteira da camada de dados vale de verdade. Fora de `dados/` nada importa o client do Supabase, nem por import dinâmico (eslint.config.js:96-133 mais a busca no código), e o tempo real também passa por `src/lib/dados/tempoReal.js`.
- A baixa e a entrada de estoque são idempotentes por opId, inclusive no reenvio (src/context/CatalogoProvider.jsx:188-210).
- A emissão de NFC-e no reenvio é idempotente pela venda, e o evento `venda.finalizada` não se repete (`jaExistia`).
- A fila e a cópia offline são carimbadas por estabelecimento e descartam o que é de outro (src/lib/offline/snapshot.js, src/lib/offline/fila.js).
- O prazo de 20 segundos em toda chamada (src/lib/redeTimeout.js) transforma requisição pendurada em erro tratável, sem cortar upload.
- A edição de itens da comanda é atômica no banco (`gravar_itens_comanda`), e o reenvio passa de novo pela lista de colunas permitidas.
- Os providers memorizam o valor e estabilizam as funções (`useFuncaoEstavel`), então não há re-render em cascata relevante.
- A cozinha e o delivery mantêm a lista na tela quando a leitura falha e mostram o erro.
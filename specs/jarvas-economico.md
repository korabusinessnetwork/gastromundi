# Jarvas econômico: perguntas prontas sem IA, IA só no que foge do roteiro

Desenho de 2026-12-20, feito em quatro frentes (catálogo de perguntas, reconhecimento sem IA, pergunta paga enxuta, custo e limites) e conferido por um crítico adversarial. Base para as rodadas 221 e 217. Pedido do dono: "Temos que moldar o Jarvas para que ele gaste o menos possível" e "criar mecanismos que montem as respostas conforme script e gatilho, e o Jarvas só é acionado quando a pergunta foge muito do script".

## Resposta ao dono

Com perguntas ilimitadas, cada cliente custaria de R$ 0,40 a R$ 9,21 por mês de API, entre 0,1% e 1,8% dos R$ 500, conforme o quanto ele usa. No pior caso possível, com o limite de 30 perguntas livres por dia e toda pergunta no tamanho máximo, são R$ 22,32 por cliente (4,5%), ou R$ 223 para os 10 juntos.

O gasto fica baixo porque as perguntas do dia a dia não chamam a IA. O Jarvas mostra um menu de perguntas prontas, como quanto vendi hoje, quanto tem na gaveta, o que está acabando, se tenho conta vencida e como abro o caixa. O próprio sistema monta a resposta com as mesmas contas do Painel e do Relatório, de graça e sem limite.

Quando a pessoa digita, o sistema procura primeiro a pergunta pronta parecida e mostra "Você quis dizer". Só o que não tem resposta pronta vai para a IA, depois que a pessoa confirma, e conta no limite do dia.

Os dois planos que você pensou saem mudando só esse limite:
- plano simples, com 10 perguntas livres por dia, custa no máximo R$ 7,44 por cliente;
- plano forte, com 30, custa no máximo R$ 22,32.

Em todos os casos, a infraestrutura paga que vem com o primeiro cliente (cerca de R$ 270 por mês) pesa mais que a IA.

Tudo isso é estimativa com o dólar a R$ 6. Os tokens ainda não foram medidos com a chave, e só houve 1 pergunta em produção. O primeiro passo é fazer essa medição, que não custa nada, antes de fechar o preço dos planos.

## Decisões do dono (2026-12-20)

- Dois planos de IA, mudando só o número de perguntas livres por dia (as que vão para a IA): simples com 10, forte com 50. Perguntas prontas, busca, guia das telas e avisos ilimitados nos dois. Os números finais se confirmam depois da medição real com a chave.
- O forte vai para o Avançado e o Completo; os outros planos ficam sem o Jarvas (0 perguntas, sem sino). O simples fica pronto para um plano ou adicional futuro.
- Contagem de uso por estabelecimento e por dia (menu, sugestão, recusa, IA, pergunta pronta tocada, tokens), nunca o texto da pergunta, apagada em 90 dias.
- Workspace e chave só do Jarvas no console da Anthropic, teto de US$ 50 por mês e alertas por e-mail em US$ 10 e US$ 25 (o dono faz no console).
- Seguem a recomendação: medição real de tokens na máquina do dono depois da rodada 221; o dono, um gerente e um caixa escrevem de 30 a 50 frases cada para testar o reconhecimento antes de ligar a resposta direta ao texto digitado; perguntas que precisam de dado novo ficam para depois; sem limite por pessoa por enquanto.

## Custo para 10 clientes

| Cenário | Perguntas por dia por cliente | Vão para a IA | Custo por mês, 10 clientes | Por cliente, dos R$ 500 |
| --- | --- | --- | --- | --- |
| Como está hoje, sem menu: toda pergunta vai para a IA (uso leve). Conta: 10 clientes vezes perguntas pagas por dia vezes 31 dias vezes o custo por pergunta vezes R$ 6. Custo típico de US$ 0,00107 por pergunta (pedido da rodada 216 com dados no teto, 7.192 tokens de entrada a 2,5 caracteres por token e 700 de saída, a US$ 0,10 e 0,50 por milhão; preço conferido na referência da API para o Haiku 5.5). Custo pessimista de US$ 0,00165 (25% mais tokens de entrada e 1.500 de saída). | 10 | 100% (10 pagas por dia) | R$ 19,90 a R$ 30,69 | R$ 1,99 a R$ 3,07 (0,40% a 0,61%) |
| Com o menu e a busca da rodada 217, uso leve. 20% para a IA é premissa: a prova do protótipo deu de 12,5% a 15%, mas com frases escritas pelo próprio autor. | 10 | 20% (2 pagas por dia) | R$ 3,98 a R$ 6,14 | R$ 0,40 a R$ 0,61 (0,08% a 0,12%) |
| Com o menu, uso médio | 30 | 20% (6 pagas por dia) | R$ 11,94 a R$ 18,41 | R$ 1,19 a R$ 1,84 (0,24% a 0,37%) |
| Com o menu, uso pesado | 100 | 20% (20 pagas por dia) | R$ 39,80 a R$ 61,38 | R$ 3,98 a R$ 6,14 (0,80% a 1,23%) |
| Com o menu, uso pesado e busca fraca: 40 pedidas por dia, mas o limite de 30 corta o excesso | 100 | 40% pedidas, 30 pagas por dia | R$ 59,71 a R$ 92,07 | R$ 5,97 a R$ 9,21 (1,19% a 1,84%) |
| O mesmo uso pesado depois do pedido enxuto da rodada 221: US$ 0,00076 típico (10.195 caracteres, 4.078 tokens, medido pela frente 3 com montarPedidoJarvas) e US$ 0,00126 pessimista | 100 | 30 pagas por dia | R$ 42,41 a R$ 70,31 | R$ 4,24 a R$ 7,03 (0,85% a 1,41%) |
| Pior caso garantido do plano forte: limite de 30 pagas por dia, toda pergunta no teto prudente de US$ 0,004. O teto soma histórico máximo (6 falas de 2.000 caracteres) e saída máxima (4.096 tokens), com folga para até 1,5 caractere por token. Mês de 31 dias. | qualquer número | 30 pagas por dia, todas no teto | R$ 223,20 (US$ 37,20) | R$ 22,32 (4,46%) |
| Pior caso garantido do plano simples: limite de 10 pagas por dia, todas no teto prudente, 31 dias | qualquer número | 10 pagas por dia, todas no teto | R$ 74,40 (US$ 12,40) | R$ 7,44 (1,49%) |
| O que não fazer: sem menu e sem limite, tudo pela IA. No teto chegaria a R$ 744 para os 10. | 100 | 100% (100 pagas por dia) | R$ 199,02 a R$ 306,90 | R$ 19,90 a R$ 30,69 (3,98% a 6,14%) |

Com o forte em 50 perguntas livres por dia, o pior caso garantido sobe para R$ 37,20 por cliente por mês (50 vezes 31 dias vezes US$ 0,004 vezes R$ 6).

## Como funciona para quem usa

A pessoa abre o Jarvas, e no topo da conversa aparecem botões de perguntas prontas, separados por assunto:
- Vendas;
- Caixa;
- Estoque;
- Contas;
- Como usar.

**Botões de período.** Hoje, Ontem, Esta semana e Este mês são os mesmos do Painel. Quem já usa o Painel não aprende nada novo.

**Como sai a resposta.** Tocou, a resposta aparece na hora em uma ou duas frases do dia a dia. Exemplo: "Hoje até agora: R$ 1.840,50 em 46 vendas, ticket médio de R$ 40,01. São 15% mais que a última sexta no mesmo horário." Embaixo vem o botão da tela de onde o número saiu, como "Ver no Painel" ou "Ver em Relatório, aba Fechamentos", para a pessoa conferir. Essas respostas não usam a IA, não gastam nada e não contam no limite.

**Quando não há dado.** Aparece uma frase humana no lugar de um zero seco. Exemplo: "A meta do mês ainda não foi definida, o administrador define no Painel."

**Quando a pessoa digita, o sistema tenta entender antes de chamar a IA.**
- Se reconhece com segurança, responde e mostra o que entendeu: "Entendi: Quanto vendi ontem (19/12)?", com o botão "Não era isso?".
- Se fica em dúvida, mostra "Você quis dizer" com até 3 perguntas prontas e, por último, "Nenhuma destas, perguntar ao Jarvas (usa 1 das 30 de hoje)".
- Se é outro assunto, recusa na hora sem gastar, com o link "Era sobre o seu negócio? Perguntar ao Jarvas".
- Nos outros casos, pede confirmação: "Perguntar ao Jarvas? Restam 27 perguntas livres hoje."

**Quando as perguntas livres do dia acabam.** Só o botão de perguntar ao Jarvas trava, com a frase "As 30 perguntas livres de hoje acabaram. As perguntas prontas continuam liberadas, e amanhã libera de novo." O menu e a busca seguem funcionando.

**Quem vê cada pergunta.** Cada pessoa só vê as perguntas das telas que ela pode abrir. Quem não tem a permissão de Relatório não vê as perguntas de faturamento, que somem do menu em vez de aparecer bloqueadas.

**Por que é intuitivo:**
- A próxima ação é sempre um botão visível, e o caminho feliz é um toque.
- Os rótulos são as perguntas como o dono fala.
- Os períodos e os destinos são os mesmos do Painel.
- A pessoa sempre vê o que o sistema entendeu.
- Ela sabe antes quando algo vai gastar uma pergunta do limite: o sistema confirma antes, e não avisa depois.
- O estado vazio é humano.
- Nada tem travessão nem emoji, e a suíte cobra isso pelos guardas travessaoGuard e emojiGuard.

## Catálogo inicial de perguntas prontas

| Assunto | Pergunta | De onde vem a resposta | Precisa de algo novo |
| --- | --- | --- | --- |
| Vendas (permissão Relatório, módulo relatorios) | Quanto vendi hoje? | relatorio_vendas (supabase/migrations/20261223_relatorio_vendas_sem_canceladas_e_por_hora.sql:19-72, sem canceladas na :27) chamada por buscarRelatorioVendas (src/features/relatorios/dados/relatorios.js:212-237), com janelasDoPeriodo('hoje'), variacao e ticketMedio (src/features/dashboard/regras/painel.js:27-69), como o Painel. A janela tem de sair no fuso do estabelecimento, porque painel.js:27-28 usa o relógio do aparelho. | não |
| Vendas | Quanto vendi ontem? | Mesma base, janelasDoPeriodo('ontem'), comparada com o mesmo dia da semana anterior (painel.js:27-69) | não |
| Vendas | Como foi a semana comparada com a passada? | Mesma base, janelasDoPeriodo('semana') e a comparação do Painel (painel.js:27-69; useDashboard.js:43-48) | não |
| Vendas | Quanto vendi no mês, qual o melhor dia e qual a média? | janelaDoMes, serieDoMes e resumoDoMes (src/features/dashboard/regras/painel.js:72-149), sobre o por_dia da relatorio_vendas (migration 20261223:32) | não |
| Vendas | Vou bater a meta do mês? | lerMetaMensal e andamentoDaMeta, as mesmas do Painel (src/features/dashboard/hooks/useDashboard.js:119-122). Sem meta: 'A meta do mês ainda não foi definida, o administrador define no Painel.' | não |
| Vendas | Qual o ticket médio? | ticketMedio sobre faturamento e número de vendas (painel.js), com a comparação do Painel | não |
| Vendas | Como os clientes pagaram (Pix, cartão, dinheiro)? | por_metodo da relatorio_vendas (migration 20261223:50) com rotuloMetodo (src/utils/pagamentos.js:31) e os nomes de método do estabelecimento | não |
| Vendas | Qual o horário de pico? | por_hora da relatorio_vendas (migration 20261223:38) e serieDeHoras (useDashboard.js:143) | não |
| Vendas | Qual dia da semana vende mais? | por_dia existe (migration 20261223:32), mas nenhuma regra agrupa por dia da semana. Regra pura nova sobre 8 semanas. | sim |
| Vendas | Quanto deu a taxa de serviço hoje? | valor_taxa já vem nas vendas carregadas (src/app/CoordenacaoDaCarga.jsx:156-157), mas nada soma esse campo. Regra pura nova, limitada aos 90 dias carregados (src/features/relatorios/regras/relatorio.js:7). | sim |
| Vendas | Quanto cada pessoa do caixa vendeu? | agruparVendasPorOperador pelo campo cashier (src/features/caixa/regras/vendas.js:11), sobre as vendas de 90 dias carregadas. 'Por garçom' é outra pergunta, que precisa de leitura nova em comandas_arquivadas.garcom. | não |
| Vendas | Quanto vendi de [produto]? | Corrigido pela crítica. top_produtos vem cortado em p_limite_produtos, 20 por padrão (migration 20261223:59-70; relatorios.js:212). Precisa chamar com limite alto e filtrar pelo produto, numa regra nova sem migration. Pergunta do reconhecedor que faltava no catálogo. | sim |
| Produtos (permissão Relatório) | Qual o produto mais vendido? | top_produtos, ordenado por receita (migration 20261223:67), o mesmo de 'Mais vendidos' no Painel (src/features/dashboard/desktop/DashboardView.jsx:113-114). A frase diz que o critério é em reais. | não |
| Produtos | O que não vende? | Corrigido pela crítica: o fim do top 20 não é 'menos vendido'. Regra pura nova: produtos ativos menos os que aparecem no top de 30 dias pedido com limite alto. | sim |
| Produtos | Qual produto dá mais lucro? | calcularMargemProdutos (src/features/relatorios/dados/relatorios.js:135) com as fichas técnicas (:247), como a aba Desempenho. Produto sem ficha sai como 'sem custo'. | não |
| Produtos | Quais pratos estão com o custo alto? | cmvAcimaDoEsperado com o limite do estabelecimento, padrão de 35% (src/features/dashboard/regras/painel.js:241-258) | não |
| Produtos | Que produto está em alta ou em queda? | A conta só existe dentro de regraTendenciaVendas (src/features/jarvas/dados/jarvasEngine.js:150-200), que grava o aviso e não devolve nada. Precisa extrair para regra pura depois da rodada 219, dona desse arquivo. | sim |
| Caixa (admin, gerente e caixa, módulo caixa) | O caixa está aberto? Desde quando? | estadoDoCaixaDaConfig e lerEstadoDoCaixa (src/features/caixa/regras/caixa.js:29-73; src/features/caixa/dados/caixa.js:12). 'Quem abriu' não tem dado: a abertura não grava quem abriu (migration 20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql:159-162). | não |
| Caixa | Quanto tem na gaveta? | dinheiroDisponivel (src/features/caixa/regras/caixaMovimentos.js), a mesma conta que o banco faz na retirada (migration 20270215:468-490) | não |
| Caixa | Quanto foi retirado hoje, por quem e por quê? | Os últimos 200 movimentos já carregados, com autor, quem autorizou e motivo, e totalPorTipo (caixaMovimentos.js; src/app/CoordenacaoDaCarga.jsx:323) | não |
| Caixa | Quanto ainda dá para retirar sem senha? | totalRetiradoSemSenha e fraseDoJaRetirado, que já devolve a frase pronta (caixaMovimentos.js) | não |
| Caixa | O caixa de ontem bateu? Quem fechou? | Os fechamentos já carregados, com esperadoEmCaixa, diferencaCaixa, situacaoCaixa e ROTULO_SITUACAO (src/features/caixa/regras/caixa.js:43-73) | não |
| Cancelamentos (permissão Relatório) | Quantos cancelamentos hoje e quem cancelou? | cancelamentosDoDia (src/features/dashboard/regras/painel.js:190-224). A frase usa uma função de plural ('1 item', '3 itens'), nunca 'item(ns)'. | não |
| Cancelamentos | Quem autorizou os cancelamentos? | linhasDeCancelamento com autorizadoPor (src/features/relatorios/regras/cancelamentos.js:47-104) para o item de venda fechada, o item de comanda aberta e a comanda inteira. A venda paga cancelada inteira não tem esse dado: grava só cancelada_por (migration 20270203_cancelar_venda_com_autorizacao.sql:136-140). | não |
| Cancelamentos | Alguém está cancelando demais? | Hoje a conta só existe dentro do motor (jarvasEngine.js:307-339). Regra pura nova: agrupar linhasDeCancelamento por quem cancelou e por quem autorizou. | sim |
| Cancelamentos | Quanto dei de desconto hoje e quem autorizou? | O valor está em valor_ajuste, nas vendas carregadas, e falta uma soma. Quem autorizou está em autorizacoes_desconto (migration 20270213_desconto_com_autorizacao.sql:123), que o app não lê. Até existir essa leitura, a resposta traz só o valor. | sim |
| Estoque (permissão Estoque, módulo estoque) | O que está acabando? | classificarEstoque e estoqueEmAlerta (src/features/estoque/regras/estoqueSituacao.js:17, :62) com os saldos carregados. Depois da rodada 219, usar a regra 'controla estoque' que o dono aprovou: produto sem entrada, contagem nem importação não entra. | não |
| Estoque | Quanto tem de [produto]? | Saldo já carregado (src/features/estoque/dados/saldos.js:9) e filtrarPorBusca (src/features/pdv/regras/buscaProduto.js:18). Produto ambíguo vira 'Você quis dizer'. | não |
| Estoque | O que vai faltar nos próximos dias? | regraPrevisaoRuptura (jarvasEngine.js:204-245) só grava o aviso. Precisa extrair a conta depois da rodada 219. | sim |
| Estoque | Tem produto vencendo? | produtosVencendo (src/features/estoque/regras/validade.js:37), a mesma regra do PDV. Em produção, 0 de 291 produtos têm validade (SELECT count agregado), então o estado vazio precisa ser claro. | não |
| Avisos do Jarvas (permissão Jarvas) | Tem algum alerta para mim? | buscarInsights (src/features/jarvas/dados/jarvas.js:83), o que o painel já lista. A frase resume: 'Você tem 86 avisos abertos. Os mais urgentes: ... e mais 83.' | não |
| Vendas | Quanto vou vender esta semana? | regraPrevisaoFaturamento (jarvasEngine.js:247-279) só grava o aviso. Precisa extrair a conta, e a resposta sempre diz que é estimativa. | sim |
| Financeiro (permissão Financeiro; a RLS de lancamentos só deixa gerente e admin) | Tenho conta vencida? O que vence esta semana? | listarLancamentos e resumirContasEmAberto (src/features/financeiro/dados/financeiro.js; src/features/financeiro/dados/lancamentos.js:7), que o celular já usa | não |
| Financeiro | Quanto tenho a pagar e a receber no mês? | calcularFluxoCaixa, com previsto e realizado (src/features/financeiro/dados/financeiro.js) | não |
| Financeiro | Quanto os clientes me devem no fiado? | listarFiadoEmAberto e calcularSaldoDevedor (financeiro.js). Em produção há 0 lançamentos de fiado. | não |
| Financeiro | Qual foi o lucro do mês? | Junta o faturamento, o custo pelas fichas (calcularCustoVendas, src/features/relatorios/dados/relatorios.js:171) e as despesas pagas (calcularFluxoCaixa). Sai sempre como estimativa, e como parcial quando falta ficha. | sim |
| Clientes (permissão Clientes, módulo clientes) | Quem faz aniversário este mês? | listarClientes e filtrarClientes pelo mês do aniversário (src/features/clientes/dados/clientes.js) | não |
| Clientes | Quem são meus melhores clientes? | Precisa de uma função nova no banco, agregada e SECURITY INVOKER, que some vendas.cliente_id. As vendas carregadas não trazem cliente_id (CoordenacaoDaCarga.jsx:157). Em produção há 0 vendas com cliente. Fica para decisão do dono. | sim |
| Ao vivo (permissão Relatório) | Quantas comandas estão abertas e quanto somam? | resumoComandasAbertas (src/features/dashboard/regras/painel.js:164) | não |
| Ao vivo | Qual comanda está aberta há mais tempo? | comandasMaisAntigas (painel.js:178) e tempoDaComanda (src/features/comandas/regras/tempoDaComanda.js:7, que devolve { label, tom }) | não |
| Conta (permissão Configurações, só admin por padrão) | Quando vence a mensalidade? | resumirPlanoDoTenant, que já devolve título e detalhe (src/features/assinatura/dados/assinatura.js:397) | não |
| Conta | O que falta configurar? | montarPendenciasDeConfiguracao e vePendencias, o 'Falta configurar' do Painel (src/features/configuracoes/regras/pendencias.js:16, :28) | não |
| Como usar (texto fixo, sem dado) | Como abro o caixa? | Linha do GUIA_DO_SISTEMA (supabase/functions/_shared/conversaJarvas.ts:85-106 na branch da 216, commit 82902453). Na 217 o guia vai para um arquivo compartilhado, para a tela e a IA lerem o mesmo texto. | não |
| Como usar | Como fecho o caixa? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como faço uma retirada ou ponho troco? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como cadastro um produto ou tiro do cardápio? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como dou desconto? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como cancelo um item, uma comanda ou uma venda paga? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como dou entrada no estoque? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216) | não |
| Como usar | Como crio um usuário e mudo o que ele acessa? | GUIA_DO_SISTEMA (conversaJarvas.ts:85-106 na 216). Os outros 9 itens do guia (relatórios, assinatura, gestão, vender e outros) aparecem pela busca, sem botão. | não |
| Conversa | Oi, bom dia / obrigado | Frase fixa no aparelho. Hoje gasta uma pergunta do limite e uma chamada paga (JarvasPanel.jsx:69 sempre chama perguntarAoJarvas). | não |
| Conversa | O que você sabe fazer? | Frase fixa que lista os assuntos do menu. Pergunta 'o_que_voce_faz' do reconhecedor, que faltava no catálogo. | não |

## Reconhecimento da pergunta sem IA

**O caminho principal é tocar no botão.** A pergunta tocada no menu não passa por reconhecimento e não erra. O texto livre é o caminho secundário.

**Como o texto livre é lido, sem IA.** Um reconhecedor de regras puras faz cinco passos:
1. normaliza o texto (acento, letra repetida, abreviação como hj, qto, cx);
2. acha o período (hoje, ontem, mês passado, 15/11);
3. acha o produto no cadastro do próprio estabelecimento, sem nome fixo no código;
4. troca cada palavra por um conceito do dia a dia (faturei e vendi viram VENDER, gaveta vira CAIXA);
5. dá uma nota a cada pergunta do catálogo.

São quatro saídas:
- responder, com nota de pelo menos 0,85 e folga de 0,2 sobre a segunda;
- "Você quis dizer", com nota de pelo menos 0,3 ou empate;
- recusar sem gastar, quando a frase é só de outro assunto;
- oferecer a IA, com confirmação.

O protótipo está em tools/prototipos/jarvas-economico/reconhecerPergunta.js: limiares nas linhas 32 a 34, recusa na 233, faixas de 239 a 258. Leva de 0,55 a 1 ms por pergunta com 30 produtos e 12 ms com 1.000, medido com node tempo.mjs neste servidor.

**O que foi medido, sem arredondar para o lado bom:**
- **Prova principal, primeira medição com tudo congelado** (medir.mjs prova, 160 frases): 121 respostas diretas certas, 0 erradas e 136 resolvidas sem IA (85%). Pela contagem refeita pela crítica com o próprio roteiro, 17 perguntas do negócio estavam fora do catálogo e 12 eram de outro assunto.
- **Armadilhas escritas antes da correção:** 4 de 32 respostas diretas erradas. A causa era um pedaço da frase sumindo ("de manhã", "2025", "de 10 a 15", "de bebida").
- **Teste da crítica, com 127 frases novas e o protótipo sem mudança** (tools/prototipos/jarvas-economico/critica/adv.mjs): 24 respostas diretas, 7 delas erradas. Alguns exemplos: "qual foi a maior venda de hoje" respondia os mais vendidos; "quem abriu o caixa hoje" respondia se o caixa está aberto; "o que está vencido" virava "quanto vendi hoje", porque a correção de digitação trocou vencido por vendido; "quanto vendi hoje sem os cancelamentos" respondia os cancelamentos; "qual a política de troca" foi recusada como outro assunto.
- **Conclusão:** o "0 erros" vale só para o conjunto em que o limiar foi ajustado. Não é segurança garantida. O desenho tira da IA a maior parte das perguntas, mas a resposta direta ao texto livre ainda não é segura.

**Correções obrigatórias na 217, antes de ligar a resposta direta:**
- (a) Uma lista de palavras que mudam o sentido impede a resposta direta e leva para "Você quis dizer": quem, sem, exceto, cada, maior venda, última hora, por garçom, por pessoa e receita no sentido de prato. Hoje sem, quem, cada e última estão entre as ignoradas (catalogoPerguntas.js:132-141 da cópia).
- (b) Palavra corrigida por digitação nunca dá resposta direta, só sugestão. A correção também não vale para palavra que já existe em português, conferida numa lista de palavras comuns.
- (c) Recusa local só quando todas as palavras da frase são conhecidas. Saem da lista de outro assunto as palavras com uso no negócio: política, história, conto, santos, presidente e governo.
- (d) Continuação ("e ontem?", "e de coca?") reaplica a última pergunta respondida com o período ou o produto novo. Hoje ela vai para a IA paga.
- (e) Um catálogo só, como dado: id, classe, permissão, módulo, rótulo, sinônimos e fonte. O reconhecedor lê desse catálogo. Hoje o protótipo cobre 37 perguntas, e o catálogo tem 40 da classe A. Meta, retiradas, validade, contas, fiado, aniversários, mensalidade e "falta configurar" iriam para a IA.
- (f) Teste de regressão com as 272 frases do protótipo, as 127 da crítica e as 7 erradas, que precisam dar "Você quis dizer" ou "oferecer a IA".
- (g) Antes de dizer ao dono qualquer taxa de acerto, medir com frases escritas por gente de fora (dono, gerente, caixa), guardadas e nunca usadas para ajustar.

**Rede de segurança na tela.** Toda resposta direta começa com "Entendi: <pergunta com as datas>" e tem "Não era isso?". Um engano aparece na hora e não custa nada.

**Dependência.** O protótipo usa palavrasDoNome e a semelhança palavra a palavra de semelhanca.js, que só existe nas branches da rodada 218 (LIMIAR_PARECIDO 0,65 na linha 33). O limiar de 0,65 não serve para casar a pergunta inteira com o nome do produto: "coca" contra "Coca-Cola lata 350ml" dá 0,625, e contra "Coca-Cola 600ml" dá 0,667. Por isso o produto citado é o grupo que explica mais palavras, e um grupo com mais de um produto vira "Você quis dizer".

## Pergunta paga enxuta

Este texto vale para a pergunta que vai para a IA. Os números de linha são da branch claude/rodada-216-jarvas-assunto, commit 82902453.

**Como está hoje.** A primeira pergunta, com dados no teto, tem 17.979 caracteres, cerca de 7.192 tokens e custa US$ 0,00107, com 700 tokens de saída. A medida é a soma do texto do system, do bloco de dados, da pergunta e do lembrete, montados por montarPedidoJarvas. É o método que a crítica validou: ela refez o roteiro e reproduziu 17.979, 19.642 e 29.979. O roteiro da frente 4 contava as barras de escape e subestimava os fechamentos.

O que pesa no pedido:
- **20 alertas inteiros, com descrição, status e data** (index.ts:130): 6.314 caracteres, 35% do pedido;
- **instruções e guia**: 6.495 caracteres fixos (conversaJarvas.ts:85-142);
- **5 fechamentos inteiros, com o nome de quem fechou** (index.ts:166): 1.273 caracteres. O nome é dado pessoal de terceiro que vai para a Anthropic sem necessidade.

Além disso, cada pergunta paga lê todos os produtos ativos e o estoque inteiro (index.ts:126 e :129), só para dar nome a até 30 itens. São cerca de 42 KB lidos do banco por pergunta no estabelecimento com 273 itens, medido por octet_length em produção.

**O que mudar, numa recomendação só (corrige as contradições entre as frentes 3 e 4):**

1. **Rodada 221, contexto enxuto, que não depende da pergunta:**
   - alertas viram contagem por gravidade mais os 5 mais graves, só com o título, como o raio-x já planejou. Ficam 335 caracteres em vez de 6.288;
   - fechamentos ficam com dia, vendas, conferido, diferença e o valor por forma de pagamento do último, sem id, nome e cargo;
   - estoque vira pares de quantidade e mínimo, lidos no banco já com o nome e cortados em 30;
   - mais vendidos vão em listas, sem chaves repetidas;
   - a data vai até o minuto.
   
   Medido com 8 títulos, o pedido cai para 10.195 caracteres, 4.078 tokens e US$ 0,00076, 29% menos. Com 5 títulos fica cerca de 190 caracteres menor. Instruções, lembrete e o bloco delimitado não mudam, então a proteção da regra de assunto continua igual.

2. **Rodada 221, corte de tamanho:** cada texto do bloco é cortado no servidor (60 caracteres por nome, 120 por título de alerta), e o bloco inteiro tem um teto. Hoje products.name não tem limite no banco (supabase/schema.sql), só na tela. Uma importação ou uma gravação direta pela API poderia inflar o pedido.

3. **Rodada 221, cache só no system:** cache de 5 minutos, com cache_control só no bloco do system (conversaJarvas.ts:287), nunca o automático de topo, que gravaria os dados do estabelecimento sem reuso.
   - O prefixo é igual para todos os estabelecimentos e tem cerca de 2.600 tokens, acima do mínimo de 512 do Haiku 5.5.
   - Ler do cache custa 0,1 vez e gravar custa 1,25 vez, conforme a referência da API.
   - Compensa quando mais de 22% das perguntas chegam a menos de 5 minutos de outra, conta 1,25W + 0,1(N menos W) < N. Com 10 clientes em uso pesado, há uma pergunta paga a cada 2 ou 3 minutos.
   - É preciso atualizar conversaJarvas.test.js:77.

4. **Rodada 221, contar os tokens de verdade:** lerRespostaClaude (conversaJarvas.ts:303) passa a devolver o usage, e o servidor soma por dia, sem conteúdo, os tokens de entrada, de saída e de cache. scripts/jarvas-avaliacao.mjs imprime o usage de cada caso e ganha 3 casos com dados no teto ("Quais alertas estão abertos?", "Quanto entrou de pix no último fechamento?", "Qual foi o melhor dia do mês?").

5. **Rodada 217, histórico curto:**
   - 4 falas, com a resposta antiga do Jarvas cortada em 800 caracteres (guardaEntrada.ts:101-102 e JarvasPanel.jsx:66). O teto cai de US$ 0,00155 para 0,00129 sem contar a saída.
   - As respostas do menu não entram no histórico mandado à IA: elas ocupariam as falas e mostrariam números que não estão no bloco de dados.

**O que não mudar antes de medir com a chave:**
- **max_tokens** fica em 4.096 (conversaJarvas.ts:72). O pensamento do Haiku 5.5 sai do mesmo limite, e o próprio código registra que 1.024 cortava resposta. Depois de ver o maior output_tokens das 22 perguntas da avaliação, usar cerca de 3 vezes esse valor (provavelmente 2.048, o que corta o teto de US$ 0,00265 para 0,00163).
- **Dados por assunto, guia só em pergunta de uso e instruções enxutas** também esperam. Juntos economizam cerca de US$ 0,00017 por pergunta, mas o reconhecimento de pergunta de uso escapa 3 em 30, e mudar as instruções arrisca o comportamento nos casos de burla. Reavaliar os dados por assunto depois da 217, que traz o reconhecedor.
- **O limite de perguntas** não sobe antes dessa medida.

**A medição** é feita uma vez, na máquina do dono, depois da 221: count_tokens sobre o pedido real, que não gasta tokens, mais a avaliação imprimindo o usage. Toda tabela de custo deste relatório é refeita com esse número. A conta de 2,5 caracteres por token é estimativa, e o Haiku 5.5 conta cerca de 30% mais tokens que o Haiku 4.5 no mesmo texto, segundo a referência da API.

## Política de limites

**O que fica ilimitado e de graça, em todos os planos que têm o Jarvas:**
- as perguntas prontas do menu, que fazem uma leitura do banco ou nenhuma;
- a busca do texto livre no menu e no guia das telas, que roda no navegador;
- a recusa de outro assunto feita no aparelho;
- os avisos do motor, que já são gerados por regra, sem IA.

Nada disso chega à função jarvas-assistente nem ao contador jarvas_consumir_pergunta (index.ts:112 na branch da 216).

**O que é pago e contado.** Só a pergunta livre que a pessoa confirma mandar ao Jarvas. O texto de ajuda de JarvasPanel.jsx:195, que hoje diz que a pergunta de outro assunto "conta no limite do dia", muda na 217.

**Limite por plano.** O limite vem de planos.jarvas_perguntas_dia, que já existe, é lido do plano e não fica fixo no código.
- Plano simples: 10 perguntas livres por dia, com pior caso de R$ 7,44 por cliente por mês.
- Plano forte: 30, com pior caso de R$ 22,32.
- Conta do pior caso: limite vezes 31 dias vezes US$ 0,004 vezes R$ 6.

**Fechar as portas na rodada 217:**
- planos sem o módulo jarvas ficam com 0 perguntas. Hoje os 6 planos têm 30, e só o avancado tem o módulo (SELECT em produção);
- jarvas_consumir_pergunta passa a recusar sem o módulo e sem a permissão Jarvas;
- um CHECK de jarvas_perguntas_dia até 200 protege contra erro de digitação num plano.

**Na tela.**
- Antes de confirmar, aparece "Restam N perguntas livres hoje". jarvas_consumir_pergunta já devolve as usadas e o limite (migration 20270120_jarvas_devolver_pergunta.sql:51-54), e a 221 passa esse número na resposta.
- Quando o limite acaba, só o botão de perguntar ao Jarvas trava. O menu e a busca continuam.
- Quando a IA recusa por crédito, chave ou teto, a frase da 216 (ERRO_IA_FORA_DO_AR, conversaJarvas.ts:62) ganha "As perguntas prontas continuam funcionando". A pergunta do dia é devolvida.

**Proteção na conta da Anthropic, ação do dono, gratuita:**
- um workspace só do Jarvas, com chave própria, separada da chave de avaliação;
- teto mensal de US$ 50 para os 10 clientes. O pior caso com limite 30 em 31 dias é US$ 37,20, então sobra cerca de 35% de folga. Corrige o teto de US$ 30 da frente 4, que cortaria todos os clientes no fim de um mês de 31 dias sem defeito nenhum;
- alertas por e-mail em US$ 10 e US$ 25;
- subir o teto cerca de US$ 5 a cada cliente novo do plano forte.

**Ficam para depois, só se fizer falta:**
- limite por pessoa, para um funcionário não gastar a cota da casa. A permissão Jarvas por usuário da 217 já controla quem pode perguntar;
- limite de perguntas pagas por minuto por estabelecimento, contra rajada na chave única;
- guardar a resposta do menu por alguns segundos. Se um dia entrar, a chave inclui o estabelecimento e a pessoa, e é limpa quando a pessoa muda.

**Carga no banco do menu ilimitado.** A resposta da relatorio_vendas é pequena porque agrega (de 65 bytes a 2,1 KB, medido em produção). O que cresce é o tempo, e esse não foi medido: a produção tem 70 vendas, nenhuma nos últimos 90 dias. A 217 mede o tempo com EXPLAIN ANALYZE num cenário de banco local com volume sintético (300 vendas por dia durante 1 ano), nunca em produção. Se o período de um ano passar de algumas centenas de milissegundos, o menu limita o período aceito.

## Rodadas

### Rodada 221 (frente 2 do raio-x, já planejada): assistente com números certos e pedido enxuto

- Depende de: Precisa da 216 na main, porque mexe nos mesmos index.ts, conversaJarvas.ts e limiteJarvas.ts.

A jarvas_resumo_vendas só é apagada numa migration depois do deploy da função nova.
- Migration: sim
- Território: **Pode mexer:**
- supabase/functions/jarvas-assistente/index.ts (montagem do contexto);
- supabase/functions/_shared/conversaJarvas.ts (montagem do pedido, cache e usage), com conversaJarvas.test.js;
- supabase/functions/_shared/limiteJarvas.ts e limiteJarvas.test.js;
- scripts/jarvas-avaliacao.mjs;
- docs/01_ARQUITETURA/capacidade-e-custos.md;
- os guardas de texto que leem o index.ts;
- migration 20270221 (retrato e soma de tokens, com função só do servidor);
- cenário 112.

**Não mexe:**
- guardaEntrada.ts, decidirAcesso e jarvas_consumir_pergunta (217);
- JarvasPanel e jarvasAssistente.js (217 e 223);
- jarvasEngine.js e jarvas.js (219).

Entrega duas frentes juntas.

**Frente já planejada:**
- a função do retrato do negócio, SECURITY INVOKER, com hoje, ontem, semana e mês, comparações, por forma de pagamento, por hora e por origem, caixa com o esperado na gaveta, contas vencidas e da semana, cancelamentos e descontos;
- tudo no fuso do estabelecimento, sem venda cancelada e agrupado por produto_id e nome. Isso corrige a jarvas_resumo_vendas, que soma venda cancelada e conta o dia em UTC (20260709_jarvas_resumo_vendas.sql:21-27, :36);
- o estoque crítico lido no banco já com o nome, cortado em 30, sem ler todos os produtos;
- conferência do erro de cada leitura;
- as perguntas que restam no dia, devolvidas na resposta.

**Acréscimos desta síntese:**
- o contexto enxuto da seção da pergunta paga (alertas em contagem mais 5 títulos, fechamentos sem nome nem cargo, listas sem chaves repetidas);
- o corte de tamanho por texto e o teto do bloco;
- o cache só no system;
- a soma diária de tokens de entrada, saída e cache, sem conteúdo;
- a avaliação imprimindo o usage, com 3 casos no teto;
- a atualização de docs/01_ARQUITETURA/capacidade-e-custos.md:120-126, que ainda fala em US$ 0,005 por conversa e US$ 300 por mês para 200 clientes.

### Medição com a chave (passo do dono, não é rodada de construção)

- Depende de: Precisa da rodada 221 na main, porque é ela que faz a avaliação imprimir o usage e ter os casos no teto.
- Migration: não
- Território: Nenhum arquivo do repositório. Só a máquina do dono, com a chave dele. Nada contra produção.

O número real de tokens, que fecha os limites dos planos, o max_tokens e o teto da conta na Anthropic. Toda tabela de custo deste relatório é refeita com ele.

**O que se roda, uma vez, na máquina do dono:**
- count_tokens sobre o pedido real montado por montarPedidoJarvas, que não gasta tokens;
- scripts/jarvas-avaliacao.mjs com o usage impresso: input_tokens, output_tokens, cache_read_input_tokens e respostas cortadas nas 22 perguntas.

### Rodada 217 (já planejada, com escopo ajustado): perguntas prontas sem IA e busca antes do Jarvas

- Depende de: Precisa na main:
- da 216;
- da 218, porque traz semelhanca.js, a permissão jarvas em roles.js e ImportarCardapio.jsx;
- da 221, porque usa a função do retrato e mexe nos mesmos index.ts e conversaJarvas.ts.

A migration recebe número depois das frentes 219, 220 e 221. É a ordem que o raio-x já fixou.
- Migration: sim
- Território: **Pode mexer:**
- src/features/jarvas/regras/, com arquivos novos (textoDaPergunta.js, periodoDaPergunta.js, catalogoPerguntas.js, reconhecerPergunta.js, respostasProntas.js e os testes);
- src/features/jarvas/dados/ (arquivo novo de leitura das respostas; jarvasAssistente.js);
- src/features/jarvas/hooks/ (gancho novo do painel, para o computador e depois o celular);
- src/components/shared/JarvasPanel.jsx, .css e .test.jsx (aba de conversa e visibilidade do sino);
- supabase/functions/_shared/guardaEntrada.ts (decidirAcesso e histórico);
- supabase/functions/_shared/guiaDoSistema.js (novo);
- conversaJarvas.ts, só para importar o guia;
- index.ts, só a conferência de acesso e o filtro de blocos por permissão;
- src/constants/roles.js (chave jarvas, depois da 218);
- migration 20270222 (jarvas_consumir_pergunta com módulo e permissão, planos sem módulo com 0, CHECK, e a contagem de uso sem texto se o dono aprovar);
- cenário 113.

**Não mexe:**
- jarvasEngine.js e jarvas.js (219);
- aba Avisos por dentro (223);
- a função do retrato (221);
- jarvas_eventos (220).

Os números são sugeridos, e o integrador confirma.

**Menu e reconhecimento:**
- o catálogo único como dado, com as 41 perguntas da classe A, cada uma com teste da frase, do estado vazio, de quem não tem permissão, sem travessão e sem emoji;
- as respostas montadas no aparelho com as funções do Painel e do Relatório e com o retrato da 221, nunca reescrevendo a conta;
- o menu com os botões de período do Painel e o botão da tela de origem;
- o reconhecedor de texto livre com as correções (a) a (g) e os testes de regressão;
- as quatro saídas, com "Entendi" e "Não era isso?";
- a continuação curta;
- as janelas de período no fuso do estabelecimento;
- uma função de plural.

**Permissões e portas:**
- a permissão efetiva da pessoa (cargo do estabelecimento mais a exceção por funcionário, SessaoProvider.jsx:233, :452, :524-543), nunca ROLES, conferida em cada pergunta do menu e também na função de borda. A função de borda só monta os blocos de dados que a pessoa pode ver: vendas e fechamentos com Relatório, estoque com Estoque. Sem isso, "Nenhuma destas, perguntar ao Jarvas" vira porta dos fundos para o que o menu escondeu, porque hoje index.ts:87 confere só o cargo;
- a permissão Jarvas por usuário;
- o portão do módulo jarvas no painel, na função de borda e em jarvas_consumir_pergunta;
- os planos sem o módulo com 0 perguntas, e o CHECK de até 200;
- o sino só para quem tem a permissão Jarvas (resposta do dono).

**Painel e conversa:**
- "Restam N perguntas livres hoje" e a trava só do botão de perguntar;
- Tentar de novo, e o erro fora do histórico;
- o histórico curto, sem as respostas do menu;
- a conversa limpa quando a pessoa muda, porque o computador é compartilhado e hoje a conversa fica no estado do componente (JarvasPanel.jsx:52);
- o texto novo da JarvasPanel.jsx:195;
- o GUIA_DO_SISTEMA num arquivo compartilhado (supabase/functions/_shared/guiaDoSistema.js, no padrão do pacoteKora.js);
- o botão da importação de cardápio da 218 ligado;
- a medição de tempo da relatorio_vendas com volume sintético no cenário de banco.

### Rodada de ajuste do pedido depois da medição (número a reservar)

- Depende de: Precisa da medição com a chave, da 221 e da 217 na main.
- Migration: não
- Território: Pode mexer em supabase/functions/_shared/conversaJarvas.ts (MAX_TOKENS_JARVAS e instruções) e no teste dele, e em index.ts (seleção dos blocos por assunto).

Não mexe no painel nem no banco.

- max_tokens com cerca de 3 vezes o maior output_tokens medido;
- uma instrução de tamanho da resposta, se a saída medida for alta;
- reavaliação dos dados por assunto com o reconhecedor da 217. Só entra se a avaliação de 22 perguntas continuar passando.

### Rodada 225 (sugerida): segunda leva de perguntas prontas (classe B)

- Depende de: Precisa da 217 (catálogo) e da 219 (dona do jarvasEngine.js) na main.
- Migration: não
- Território: Pode mexer:
- em src/features/jarvas/regras/ (arquivos novos de conta e testes);
- em src/features/jarvas/dados/jarvasEngine.js, só para trocar a conta pela regra extraída;
- no catálogo da 217, só acrescentando perguntas;
- num arquivo novo de leitura de autorizacoes_desconto em src/features/jarvas/dados/.

As 10 perguntas da classe B:
- dia da semana que vende mais;
- taxa de serviço;
- vendas de um produto;
- o que não vende;
- produto em alta ou em queda;
- quem cancela demais;
- desconto e quem autorizou, com a leitura nova de autorizacoes_desconto, que só a gerência lê;
- o que vai faltar;
- previsão da semana;
- lucro do mês.

Quatro contas saem de dentro do motor para regras puras, e o motor e o menu passam a usar a mesma conta: tendência (jarvasEngine.js:150-200), previsão de ruptura (:204-245), previsão de faturamento (:247-279) e cancelamentos por pessoa (:307-339).

### Depois, fora desta sessão ou por decisão do dono

- Depende de: Precisa da 217 na main e da decisão do dono.
- Migration: sim
- Território: A definir em cada rodada, quando o dono decidir.

- Classe C, só se o dono quiser, cada item com migration: melhores clientes, quem abriu o caixa e quem autorizou cancelar a venda paga inteira.
- O menu de perguntas no celular, junto da frente 6 (rodada 224), usando o mesmo gancho da 217. Hoje o painel só existe no computador (src/pages/desktop/DesktopLayout.jsx:10, :76).
- Perguntas de delivery com as funções que já existem (src/features/relatorios/regras/relatorioDelivery.js:85, :127, :153).

## Riscos e resíduos

- Os custos são estimativa. Os tokens usam 2,5 caracteres por token, e o '7.000 tokens' da rodada 216 também não saiu do usage: lerRespostaClaude descarta esse dado (conversaJarvas.ts:303). Os 700 tokens de saída não foram medidos. O pessimista (25% mais entrada e 1.500 de saída) e o teto prudente (US$ 0,004) cobrem a incerteza, mas só a medição com a chave confirma.
- A parte que vai para a IA, de 20% a 40%, é premissa. A prova do protótipo foi escrita pelo próprio autor, 82% das frases eram do catálogo, e a crítica achou 7 respostas diretas erradas em 24 com frases novas. A economia real depende de quantas perguntas reais caem no catálogo.
- Até a 217 entrar, a pergunta paga ignora a permissão efetiva. Um gerente com Relatório desligado recebe o faturamento pela IA, porque index.ts:87 confere só o cargo e o bloco vai inteiro.
- Até a 221 entrar, a IA recebe faturamento com venda cancelada e dia em UTC (20260709_jarvas_resumo_vendas.sql:21-27, :36). Hoje o efeito é zero porque há 0 vendas canceladas em produção, mas o menu não pode usar essa função.
- O nome do produto não tem limite de tamanho no banco. Só a tela limita, a 60 caracteres. Uma importação ou uma gravação direta podem inflar o pedido até a 221 cortar cada texto no servidor. Hoje o maior nome em produção tem 30 caracteres.
- O computador do restaurante é compartilhado, e a conversa do Jarvas fica no estado do componente (JarvasPanel.jsx:52), sem limpar quando a pessoa muda. Não foi conferido se o DesktopLayout é desmontado no logout. Até a 217, uma resposta de faturamento pode ficar na tela para quem entra depois.
- As janelas de hoje, ontem, semana e mês do Painel usam o relógio do aparelho (painel.js:27-28). Perto da meia-noite, ou num aparelho com fuso errado, o 'hoje' pode virar outro dia. O menu tem de montar as janelas no fuso do estabelecimento.
- O tempo da relatorio_vendas com volume real não foi medido: a produção tem 70 vendas, nenhuma nos últimos 90 dias. Pergunta de 'este ano' com menu ilimitado pode pesar no banco. A medição é feita na 217 num cenário de banco local, nunca em produção.
- As vendas carregadas no aparelho cobrem só 90 dias (relatorio.js:7). Operador, cancelamentos, descontos e taxa de serviço não podem prometer período maior.
- A produção tem pouco dado: nenhuma venda recente, nenhuma validade cadastrada e nenhum fiado. Numa demonstração, muitas respostas saem vazias, então cada uma precisa de um estado vazio claro e humano.
- Os avisos podem estar velhos. O motor só roda quando a gerência abre o app, no máximo a cada 6 horas por aparelho (jarvasEngine.js:40), e há 86 avisos abertos de 91. A resposta 'tem alerta?' resume a lista em vez de listar tudo.
- O vocabulário do reconhecedor precisa de manutenção. Palavra nova de tela ou gíria regional cai em 'Você quis dizer' ou na IA. Não gera resposta errada, mas reduz a economia.
- A 217 depende da semelhanca.js, que só existe nas branches da 218. Se a 218 atrasar, a função tem de ir para um lugar comum antes.
- O câmbio de R$ 6 é suposição, sem consulta. O documento do projeto usa R$ 5,80 já com IOF (capacidade-e-custos.md:9). Os preços da Anthropic e do Supabase mudam e precisam ser conferidos antes de fechar o preço do plano.
- O teto da conta na Anthropic corta as perguntas livres de todos os clientes ao mesmo tempo, então precisa crescer junto com a base de clientes. Quando ele bate, o menu continua funcionando, e a pergunta do dia é devolvida (index.ts e conversaJarvas.ts:62).

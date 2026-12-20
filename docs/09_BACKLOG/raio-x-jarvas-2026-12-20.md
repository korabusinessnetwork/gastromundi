# Raio-x do Jarvas, 2026-12-20

Diagnóstico do Jarvas que estava na main em 2026-12-20, feito só lendo o código e o banco de produção: cinco lentes em paralelo (motor de avisos, eventos, painel, assistente e spec), cada uma com um verificador adversarial independente. 53 problemas confirmados (8 altos, 20 médios, 25 baixos), nenhum descartado.

## Diagnóstico

Por dentro, o Jarvas está sólido. Cada estabelecimento só vê o que é dele, a chave da IA fica no servidor, o limite do dia não deixa passar pergunta a mais e uma falha do Jarvas nunca trava a venda. O problema é o que chega a quem usa.

O sino virou ruído. O motor trata produto que ninguém nunca contou como estoque zerado, avisa todo dia que o cardápio inteiro acabou e repete o mesmo aviso sem fechar o do dia anterior. Quando alguém resolve ou descarta, o aviso volta. Por isso há 86 avisos abertos e nenhum lido. O alerta de "acabou agora" se perde quando quem vende é o caixa, porque o banco recusa a gravação.

O assistente responde com toda a certeza números que podem estar errados: conta o dia em UTC, então a venda das 21h à meia-noite cai no dia seguinte; soma venda cancelada; e corta listas sem dizer o total. Ele também não recebe os dados das perguntas mais comuns, como gaveta, Pix, contas a pagar e horário fraco. E nenhum plano é conferido: os seis planos dão 30 perguntas por dia, inclusive o pacote do kora.codes, que não deveria ter o Jarvas.

Custo, que é o relatório pedido. Os preços foram conferidos na tabela da API: Haiku 4.5 custa US$ 1 de entrada e US$ 5 de saída por milhão de tokens, e o Haiku 5.5 custa US$ 0,10 e US$ 0,50.
- Hoje, com o Haiku 4.5: cerca de US$ 0,0055 por pergunta. Com 10 perguntas por dia, dá cerca de US$ 1,65 por mês por estabelecimento (cerca de R$ 9, com o dólar a R$ 5,50 e sem IOF). No pior caso, US$ 2,90.
- Com a 216 (Haiku 5.5): cerca de US$ 0,0009 por pergunta, ou US$ 0,26 por mês (cerca de R$ 1,40). Chega a US$ 0,35 se o modelo novo contar até 35% mais tokens, e o pior caso é US$ 0,87.
- No teto do plano, 30 perguntas por dia: US$ 4,95 por mês hoje e US$ 0,77 com a 216.
- Para 100 estabelecimentos com 10 perguntas por dia: US$ 165 por mês hoje e US$ 26 com a 216.
- Pergunta respondida pelo menu da 217, sem chamar a IA, custa zero.

É estimativa, sem chamar a API: 3 caracteres por token, saída média, e a suposição de que a produção usa o modelo padrão, porque o segredo do modelo não foi lido. O risco do Jarvas não está no gasto. Está no número errado e no aviso repetido.

## Decisões do dono (2026-12-20)

- O sino de avisos fica só para quem tem a permissão Jarvas (admin e gerente por padrão, liberável por usuário).
- Produto que nunca recebeu entrada, contagem nem importação de estoque conta como não controlado, automaticamente; sem nenhum produto controlado, o Jarvas convida a começar.
- Ficam no sino os avisos que pedem ação (ruptura, estoque baixo, previsão de ruptura, divergência de caixa, contas vencidas, cancelamentos); alta, queda e previsão de faturamento viram um resumo semanal.
- Eventos do Jarvas apagados depois de 90 dias, menos o registro de quem viu o CPF de um cliente, que fica 1 ano; o nome do cliente sai dos eventos na anonimização.
- Motor de avisos no servidor fica para quando houver estabelecimento vendendo de verdade; gerente continua vendo no Jarvas o mesmo que o admin.

## Frentes

| Prioridade | Frente | Tamanho | Migration | Depende de | Situação |
| --- | --- | --- | --- | --- | --- |
| 1 | Frente 1, avisos que valem a pena (motor e gravação dos avisos) | grande | sim | Nada: pode começar já, junto com a frente 4, porque não mexe em arquivo, função ou tabela da 216, da 217 nem da 218. Como o deploy vem antes da migration, o front novo segue o padrão isRpcAusente e funciona com o banco a | rodada 219 em construção |
| 2 | Frente 2, assistente com números certos e resposta para as perguntas de todo dia | grande | sim | A 216 entrar na main, porque mexe nos mesmos index.ts, limiteJarvas.ts e conversaJarvas.ts. A jarvas_resumo_vendas só é apagada numa migration depois do deploy da função nova, para a função publicada nunca chamar algo qu | rodada 221, depois da 216 na main |
| 3 | Frente 3, painel de avisos que dá para usar | medio | não | A 216 e a 217 entrarem na main, porque as duas mexem no JarvasPanel.jsx (a 216 também cria o JarvasPanel.test.jsx). A frente 1 entra antes, porque é ela que define o tipo e os parâmetros das ações que as telas de destino | a fazer |
| 4 | Frente 4, trilha de eventos honesta e sem nome de cliente | medio | sim | Nada: pode começar já, em paralelo com a frente 1. A frente 1 só mexe em jarvas.js e em jarvas_insights; esta mexe no schema de jarvas_eventos e não toca jarvas.js. Depende da resposta 7 do dono para o prazo da limpeza. | rodada 220 em construção |
| 5 | Frente 5, spec do Jarvas igual ao sistema | pequeno | não | A 216 e a 218 entrarem na main, porque as duas acrescentam seções ao JARVAS.md. As respostas 1, 3, 4, 5 e 6 do dono mudam o texto. | a fazer |
| 6 | Frente 6, avisos do Jarvas no celular | medio | não | A frente 3 entrar na main (gancho compartilhado) e a resposta 1. Se a 217 levar o menu de perguntas para o Palm, decidir junto. | a fazer |
| 7 | Frente 7, motor no servidor (só se o dono quiser agora) | grande | sim | A frente 1 entrar na main, porque as regras corrigidas e a gravação por chave estável são o que vai para o servidor. Depende também da resposta 5 do dono. | a fazer |
| 8 | Frente 8, quem fez o quê com cada aviso e cada pergunta | pequeno | sim | As frentes 1 e 3 e a 217 na main, porque usam jarvas.js, o marcar em lote do painel e a jarvas_consumir_pergunta. | a fazer |

O ajuste A-7 (aviso à equipe quando a IA cai por configuração) entrou na rodada 216. O escopo do S-1 (módulo jarvas do plano conferido no app e no banco), do A-5, do P-3 e da parte de tela do A-8 vai para a rodada 217.

## Achados confirmados

| Id | Gravidade | Título | Sobreposição |
| --- | --- | --- | --- |
| A-2 | alto | Os cortes de data são feitos em UTC: depois das 21h, a venda cai no dia seguinte | Nenhuma. A 216 mantém data_atual em UTC e a mesma função. |
| M-1 | alto | Todo produto conta como estoque controlado, e o alerta de ruptura lista o cardápio inteiro | Afeta a rodada 218: a migration dela insere em products sem linha de estoque, mas na primeira venda de cada prato import |
| M-2 | alto | O mesmo alerta volta todo dia e nunca se fecha; marcar como feito ou descartar não segura | Nenhuma. A 217 mexe no painel, mas não na deduplicação nem no motor. |
| M-3 | alto | O motor não roda de tempos em tempos, e os alertas imediatos de estoque são recusados quando quem vende é o caixa | Toca a 217 (permissão Jarvas por usuário, admin e gerente por padrão): se a permissão passar a valer para receber e grav |
| P-1 | alto | Caixa e garçom veem Lido, Descartar e a ação, mas o banco recusa; o aviso some e volta, e o contador nunca baixa | Parcial com a 217, que cria a permissão Jarvas por usuário (admin e gerente por padrão). Se essa permissão passar a esco |
| P-2 | alto | Com dezenas de avisos não há como entender nem limpar: sem agrupar, sem marcar todos, sem filtro | A causa das repetições (chave de dedupe por dia no motor) é da lente do motor do raio-x, não desta. Não cai em 216, 217  |
| S-1 | alto | O módulo jarvas do plano não é conferido em lugar nenhum: todo plano tem painel, motor e 30 perguntas pagas por dia | Parcial com a rodada 217 (planejada: 'só no plano com Jarvas' no painel) e com a 218 (confere tenant_tem_modulo e modulo |
| S-2 | alto | Os números do Jarvas contam venda cancelada e o resumo do assistente agrupa o dia em UTC, divergindo do Relatório | Nenhuma. A rodada 216 não mexe em jarvas_resumo_vendas nem no motor (git diff --stat da branch claude/rodada-216-jarvas- |
| A-1 | medio | O resumo de vendas do Jarvas soma as vendas canceladas | Nenhuma. A 216 mantém a mesma chamada a jarvas_resumo_vendas. A 217 vai precisar do mesmo número para as perguntas padrã |
| A-4 | medio | As listas vão cortadas sem o total, e o modelo conta errado | Nenhuma. A 216 não mexe no contexto. |
| A-6 | medio | As perguntas de todo dia ficam sem resposta porque o dado não vai junto | Parcial com a 217: as perguntas padrão respondidas sem API precisam exatamente dessas leituras. Vale construir a RPC uma |
| A-7 | medio | Quando a IA cai (chave vencida, sem crédito, modelo retirado), ninguém da equipe fica sabendo | A 216 mexe nesse caminho (consultarJarvas) e não resolve isso. Pode entrar como ajuste da 216 antes do merge ou numa rod |
| E-1 | medio | Qualquer pessoa logada grava evento com qualquer autor, e a gerência pode reescrever a trilha | Nenhuma rodada em curso mexe em jarvas_eventos: conferi com git diff das branches claude/rodada-216-jarvas-assunto e rod |
| E-2 | medio | O único leitor dos eventos repete o mesmo alerta de cancelamentos dia após dia | O defeito está no motor e pode coincidir com a lente do motor (jarvasEngine). Nenhuma rodada em curso mexe nele. |
| E-5 | medio | O nome do cliente fica nos eventos para sempre, e a anonimização não alcança | Nenhuma rodada em curso mexe em clientes. |
| M-4 | medio | A ação do alerta não leva ao produto e marca o aviso como feito só por clicar | A rodada 216 altera JarvasPanel.jsx (6 linhas, aviso no painel) e a 217 vai mexer no painel (menu de perguntas). Quem fi |
| M-5 | medio | Venda cancelada conta como venda na tendência, na previsão de ruptura e na previsão de faturamento | Nenhuma. |
| M-6 | medio | Custo no aparelho: cada deduplicação baixa o JSON inteiro de todos os avisos abertos, e isso cresce sem limite | A 216 e a 217 mexem no JarvasPanel, mas não na leitura dos avisos. Nenhuma trata o tamanho. |
| M-8 | medio | O alerta de cancelamentos por operador conta eventos que o navegador grava, que qualquer usuário pode forjar, e não conta a venda cancelada | Nenhuma nas rodadas 216, 217 e 218. |
| P-3 | medio | Erro ao buscar os avisos aparece como "Tudo em ordem por aqui" e zera o sino | Nenhuma. |
| P-4 | medio | A ação de um toque leva ao lugar errado, joga fora o filtro e apaga o aviso antes de a pessoa ler | Nenhuma com 216, 217 ou 218. |
| P-5 | medio | No celular ninguém vê o Jarvas: o Palm não monta o painel e todo cargo entra direto no Palm | Parcial com a 217: o menu de perguntas padrão vai morar no painel; se o painel chegar ao Palm, a 217 precisa decidir se  |
| P-7 | medio | Botões pequenos demais para toque e Descartar sem confirmação nem desfazer, colado em Lido | Nenhuma. |
| S-3 | medio | O painel oferece ao caixa botões que o banco recusa, e a ação de um toque leva a telas sem permissão e ignora os parâmetros | Vizinho do C14 da varredura de 2026-12-17 (aberto), que trata da inserção de aviso pelo caixa; este é sobre alteração e  |
| S-4 | medio | Chave de repetição por dia acumula avisos abertos e repete o mesmo aviso depois de executado | Nenhuma. |
| S-6 | medio | O Jarvas não é orientado a eventos como a spec e o CLAUDE.md dizem: os eventos são só gravados, e sem gerente logado nada é analisado | Parcial com o C14 da varredura de 2026-12-17 (aberto), que cobre só o alerta de estoque gravado pelo caixa. |
| S-7 | medio | Spec desatualizada: critérios de aceite, Estado da Implementação, eventos e futuro não batem com o código | A rodada 216 acrescenta uma seção sobre assunto e modelo do assistente (git diff da branch claude/rodada-216-jarvas-assu |
| S-9 | medio | Buracos na cobertura de testes do Jarvas | A rodada 216 cria JarvasPanel.test.jsx só para o texto da conversa vazia (2 casos); a 218 cria guardas e cenários só par |
| A-3 | baixo | Quando uma leitura falha, o Jarvas responde zero com toda a certeza | Nenhuma. A 216 não mexe nas leituras. |
| A-5 | baixo | Qualquer usuário logado do estabelecimento consegue gastar as perguntas do dia da gerência | Parcial com a 217 (permissão Jarvas por usuário, admin e gerente por padrão). Se a 217 tocar na jarvas_consumir_pergunta |
| A-8 | baixo | O erro vira fala do Jarvas, a pergunta digitada some e não há contador de perguntas restantes | Parcial com a 217, que muda a entrada de texto livre (busca antes e confirmação antes de usar a IA). O contador e o botã |
| A-9 | baixo | Custo por pergunta e por mês (o relatório pedido) e onde vão os tokens | A troca de modelo, que é a maior economia, é da 216. A busca por produto sem IA é da 217. O enxugamento dos alertas e da |
| E-3 | baixo | Cancelar uma comanda que nunca existiu vira cancelamento no alerta do operador | A rodada 215 (cancelamentos, já na main) não tratou este caminho antigo. Nenhuma rodada em curso mexe nele. |
| E-4 | baixo | Barramento só de escrita: 15 tipos gravados, 1 lido, e os sinais de fraude de caixa ficam de fora | Toca o motor e pode coincidir com a lente do motor. A rodada 217 (perguntas padrão respondidas por busca nos dados) pode |
| E-6 | baixo | Falha ao gravar um evento some sem deixar rastro | Nenhuma. rodar.sh é arquivo do integrador. |
| E-7 | baixo | A tabela cresce sem limite e carrega coluna e índice sem uso | Nenhuma. |
| E-8 | baixo | O que acontece sem internet não vira evento | Nenhuma. |
| E-9 | baixo | A spec da fase 2 descreve um barramento diferente do real | Pode coincidir com uma lente que revise a spec. |
| E-10 | baixo | O celular grava a atividade de abrir comanda e lançar itens com os argumentos trocados | Fica fora da lente de eventos; achei de passagem ao cruzar o horário com pedido.aberto. Pode cair na lente de auditoria  |
| M-7 | baixo | A previsão de faturamento ignora as semanas sem venda e infla o número | Nenhuma. |
| M-9 | baixo | Avisos 'da semana' são gravados todo dia, com o mesmo conteúdo | Nenhuma. Se o M-2 for feito com chave estável, este some junto. |
| M-10 | baixo | Contas vencidas só aparecem se alguém abriu o Financeiro antes | Nenhuma. |
| M-11 | baixo | O motor tem uma conta de estoque própria, diferente da regra única: saldo negativo, unidade de consumo e subprodutos | Nenhuma. Combina com o M-1. |
| M-12 | baixo | A divergência de caixa olha só o último fechamento e não procura recorrência | Nenhuma. |
| M-13 | baixo | Spec e comentários descrevem um motor que não é o de hoje | A rodada 218 altera o JARVAS.md (está na lista de arquivos da branch rodada-218-ajuste2). Quem corrigir isto precisa jun |
| P-6 | baixo | O contador do sino trava em 50 e os avisos mais antigos ficam inalcançáveis | Nenhuma. |
| P-8 | baixo | Jargão e códigos internos na tela: "INSIGHT", "pdv", "pedidos" e "154d" | Nenhuma. |
| P-9 | baixo | Avisos antigos ainda mostram travessão na tela | Depende do P-2. Nenhuma com 216, 217 ou 218. |
| P-10 | baixo | O painel não tem teste na main e não se comporta como janela (sem Esc, sem papel de diálogo) | A 216 cria o arquivo de teste do painel; os testes novos devem entrar nele depois do merge da 216, para não conflitar. |
| S-5 | baixo | A auditoria de 'ações tomadas' guarda só a última mudança, com nome e hora vindos do aparelho, e a pergunta ao assistente não fica registrada por pessoa | Ajuda a investigar o C50 da varredura de 2026-12-17 (aberto), mas não o corrige. |
| S-8 | baixo | Backlog F012 aponta caminho antigo e a migration de limite errada | Nenhuma. |
| S-10 | baixo | Matriz de permissões da spec não é a do código, e os limites das regras são fixos para todo estabelecimento | Parcial com a rodada 217 (permissão Jarvas por usuário, admin e gerente por padrão), que decide quem conversa, mas não o |
| S-11 | baixo | O assistente não enxerga financeiro, clientes, comandas nem cancelamentos, que a spec diz consumir | Parcial com a rodada 217 (perguntas padrão respondidas por busca nos dados, sem a API). |

Os detalhes de cada achado (descrição, evidência com arquivo e linha ou consulta de produção, correção sugerida e a verificação) foram passados às rodadas que os corrigem, no texto da tarefa de cada uma.

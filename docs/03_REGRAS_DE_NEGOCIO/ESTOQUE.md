# Regras de Negócio — Estoque

## Objetivo
Controlar insumos e produtos: saldo atual, baixa automática por venda, entradas (compras), ajustes e alertas de nível — evitando ruptura sem travar a operação.

## Contexto
O Estoque é alimentado automaticamente pela venda (decisão 009): ao finalizar a venda no PDV, a GastroMundi baixa os itens vendidos (e, quando há ficha técnica, os insumos correspondentes). "Dado único, verdade única": ninguém atualiza estoque em planilha à parte.

## Regras Gerais
- Cada produto/insumo tem **saldo atual**, **unidade de medida** e níveis de **estoque mínimo** e (opcional) **ponto de reposição**.
- **Baixa automática** ocorre em `venda.finalizada`. Produtos com **ficha técnica** baixam seus insumos (ex.: 1 hambúrguer = 1 pão + 1 carne).
- **Entradas** por compra/recebimento aumentam o saldo; **ajustes** (perda, quebra, inventário) corrigem o saldo com motivo.
- Níveis de status (ver `02_DESIGN_SYSTEM/CORES.md`): **ok** (≥ mínimo), **baixo** (≤ mínimo), **ruptura** (= 0).
- Estoque baixo/zerado **alerta**, mas por padrão **não bloqueia** a venda (configurável por estabelecimento) — o balcão não para.
- O **custo do ingrediente** na ficha técnica acompanha a **última compra** por nota, não a média (rodada 233). Ao importar a nota, a tela mostra o que mudou de preço e os pratos afetados, e o custo só muda com a confirmação da pessoa. O preço de venda nunca muda junto. Unidade que não converte com certeza (fatia na ficha, quilo no estoque) e custo que ficaria 5 vezes maior ou menor pedem conferência, nunca mudam sozinhos. Nota em outra unidade (caixa na nota, unidade no estoque) com o fator 1 também pede conferência, a não ser que o custo que já está na ficha e o preço da compra anterior confirmem o preço; enquanto não confirma, a tela pede para conferir o preço e não o afirma como sendo o da unidade do estoque. Ao escolher o ingrediente na ficha técnica, o custo da última compra só vem preenchido se a unidade e o fator daquela nota combinam com a unidade que o estoque usa hoje; senão o campo fica vazio, com o motivo e o preço da nota.
- **Preço de venda sugerido** (rodada 322): é o custo da porção pela ficha técnica dividido pelo custo máximo da loja (`cmv_maximo`, 35% de fábrica), arredondado para cima no primeiro preço terminado em ,00, ,50 ou ,90, nunca mais de 49 centavos acima. Aparece na Ficha Técnica, no cadastro do produto e na lista dos produtos com custo acima do máximo, no Dashboard, sempre em reais e dizendo que olha só os ingredientes: aluguel, salário, gás, imposto e taxa da maquininha não entram, nem o custo do que o cliente escolhe nas opções e nos complementos do cardápio online. **O custo e o preço são de uma porção**: a ficha que rende mais avisa quantas, e que o rendimento certo é 1 para quem vende a receita inteira, como uma pizza. Ficha com ingrediente sem custo, com custo zero ou sem quantidade, ou sem rendimento, não gera sugestão: a tela diz o que falta, e só manda para a Ficha Técnica quem a abre (permissão Configurações); os outros leem para pedir ao administrador. Produto desabilitado e item de uso interno também não. Preço que já cabe no máximo não recebe sugestão de mudança. **Nenhum preço muda sozinho, nem em lote**: muda um por um, com o de antes e o novo à vista, só por quem já podia mudar no cadastro (gerência com a permissão Cadastro de produtos), e pela lista do Dashboard só o preço é gravado, e só se ele ainda for o que a pessoa viu. Se a resposta do banco se perde, o app lê o preço e diz se mudou; enquanto não consegue ler, a dúvida fica guardada até a saída, e o registro de atividades diz que a resposta se perdeu, sem afirmar quem mudou. O custo é da gestão: o cadastro não o mostra a quem não é da gerência.
- **Ficha técnica, fornecedor e compra são gravados um item por vez** (rodada 236): incluir, editar ou excluir vale sobre a lista que está no banco agora, nunca sobre a cópia da tela. Lista que volta vazia só é aceita com a sessão deste estabelecimento conferida; sem certeza, a tela avisa, deixa tentar de novo e não grava nada. Duas mudanças na mesma lista, na mesma aba, entram uma de cada vez. O mesmo cadastro mudado em dois aparelhos não é sobrescrito: a tela diz o que aconteceu. O que outro aparelho excluiu pode ser cadastrado de novo sem redigitar. Fornecedor cadastrado de dentro da nota não entra duas vezes: vale o CNPJ (ou CPF) ou, faltando em um dos dois, o nome. "Isento", "não tem" e só zeros contam como CNPJ em branco. Quem já existia sem CNPJ ganha o da nota, e a nota fica com o fornecedor que foi cadastrado, mesmo que outro tenha o mesmo nome.

## Validações
- Saldo nunca fica negativo sem registro explícito (venda a descoberto configurada).
- Toda saída/entrada/ajuste referencia origem (venda, compra, inventário) e autor.
- Ficha técnica com insumos válidos antes de habilitar baixa composta.
- A **baixa da venda** (produto e subproduto) só aceita quantidade de número, igual ou maior que zero: a vazia, NaN, infinita ou negativa é recusada pelo banco antes de qualquer gravação (ajuste da revisão da rodada 214, `20270216`; antes, pela API, a baixa negativa somava no saldo e a vazia zerava). A baixa zero não muda nada: devolve o saldo de agora, sem gravar. A venda, o combo, as escolhas, a fila sem internet e o delivery não mandam quantidade negativa ou vazia; a recusa, se vier, vira o alerta de baixa que falhou. **O que continua aberto (TD037 e TD048 item 4):** a recusa fechou a forma vazia e negativa da baixa, não o zerar. Pela API, quem pode baixar (a caixa, mesmo sem a permissão Estoque) ainda zera ou reduz qualquer saldo, de produto ou de subproduto, com uma baixa positiva de qualquer tamanho, sem senha e sem trilha: o saldo para em zero, não fica negativo (no banco dos cenários, a baixa de 1e30 levou o Cheddar de 4 para 0). E a baixa não limita as casas decimais: a de 1e-20 gravou o saldo 6,5 como 6,49999999999999999999.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Ver estoque | ✓ | ✓ | ✓ | ✓ | ✓ |
| Registrar entrada/compra | ✓ | ✓ | — | — | — |
| Ajuste de inventário/perda | ✓ | ✓ | — | — | — |
| Definir mínimos/ficha técnica | ✓ | ✓ | — | — | — |

## Exceções
- Venda a descoberto (saldo negativo) só quando habilitada; gera alerta.
- Estorno de venda (`venda.estornada`) **devolve** os itens ao estoque.
- **Cancelar a venda fechada devolve só o que a venda de fato tirou do saldo** (rodada 295, `20270412`, defeito g2 do QA de 24/12/2026). A baixa trava o saldo em zero, então a venda feita com o saldo zero não tira nada, e o cancelamento dela não põe nada: antes, o app dava entrada da quantidade vendida e criava estoque sem origem. Cada baixa guarda o que saiu (`estoque_baixas_aplicadas.saiu`), e a devolução é do banco, na mesma transação do cancelamento (`cancelar_venda_devolvendo_estoque`), lendo as baixas da própria venda pelas chaves fixas da venda e do produto. Só volta sozinha a baixa que leva a chave da venda. A do **delivery** leva sempre (`delivery:<venda>:produto:<id>`, desde a `20270306`): o produto vendido, os produtos do combo e as escolhas. A do **balcão e do celular** também leva (`venda:<venda>:produto:<id>`): o PDV passa a venda para a baixa. Uma vez só: cancelar de novo é recusado, e cada baixa tem no máximo uma devolução em cada estabelecimento. Nada que outro estabelecimento grave, nem a caixa da própria loja com uma chave escolhida por ela, faz o cancelamento deixar de devolver ou dizer que o produto já tinha voltado; e a baixa que chega com uma chave que já é de outro estabelecimento é recusada, com aviso, em vez de passar como aplicada sem descontar. A baixa que ainda estava na fila sem internet quando a venda foi cancelada em outro aparelho não desconta quando chega, porque leva a chave da venda; o delivery não tem baixa atrasada (ela é da mesma transação da venda). Essa marca fica mesmo quando a devolução falha, e a devolução que cai por impasse com uma nota fiscal sendo lançada ao mesmo tempo tenta de novo, até três vezes (revisão da integração; a ordem das importações é a TD090). O **subproduto do combo não volta** (não há entrada de subproduto). Quando o banco não sabe quanto saiu (a baixa de antes da `20270412`, a venda sem baixa ligada, o banco ainda sem a função, a devolução que falhou lá), nada volta sozinho: a janela "Venda cancelada" lista os produtos para conferir, e a falha da devolução vai para o registro de erros da equipe, com o código do banco. O histórico (aba Logs) registra o que voltou, o que não tinha saído e o que conferir. Os cancelamentos de antes não foram corrigidos; a consulta que os acha está em `specs/cancelar-venda-devolve-o-que-saiu.md`.
- Estabelecimento **bloqueado pela mensalidade** não baixa nem dá entrada no estoque (rodada 214, `20270216`): a venda dele já é recusada antes da baixa, e a fila sem internet espera a mensalidade ser regularizada para subir as baixas guardadas.

## Auditoria
- Registrar todo movimento (entrada, saída, ajuste) com tipo, quantidade, origem, autor e data; trilha completa por item.

## Eventos Disparados
- `estoque.baixa` · `estoque.entrada` · `estoque.ajuste`
- `estoque.baixo` (atingiu o mínimo) · `estoque.ruptura` (zerou)

## Consome
- `venda.finalizada` → baixa · `venda.estornada` → devolução.

## Configurações Futuras
- Sugestão de compra pelo Jarvas, controle por lote/validade, múltiplos depósitos, transferência entre lojas, custo médio para margem.

## Casos de Uso
- Vender um combo baixa automaticamente os insumos da ficha técnica.
- Receber uma compra e dar entrada no estoque.
- Ser alertado quando um insumo atinge o mínimo.

## Critérios de Aceite
- [x] `venda.finalizada` baixa produtos vendidos (ficha técnica/subprodutos: roadmap — ver Estado da Implementação)
- [ ] Estorno devolve itens ao saldo (roadmap — TD009/venda.estornada ainda não implementados)
- [x] Alertas de baixo/ruptura disparados nos limites corretos
- [x] Venda não é bloqueada por falta de estoque (salvo config)

## Estado da Implementação

| Fase | Descrição | Status |
|------|-----------|--------|
| 1 | Baixa automática por venda: cada item vendido desconta o próprio `product_id` via RPC atômica `baixar_estoque` (`supabase/migrations/20260705_estoque_tabela.sql`, reforçada em `20260712_estoque_alerta_minimo.sql` para devolver quantidade/mínimo já atualizados na mesma transação). | ✅ 2026-06-?? |
| 2 | F008 — Alertas de mínimo: `baixar_estoque` agora devolve `{quantidade, minimo}`; `src/features/estoque/regras/estoque.js` decide se a baixa **cruzou** o mínimo (`verificarEstoqueMinimo`, estava OK e ficou baixo) e, se sim, registra um alerta imediato e específico do produto no Jarvas (`gerarAlertaEstoque`), com dedupe por produto contra alertas abertos (`estoque:minimo:produto:<id>`) — nunca duplica enquanto o alerta anterior não for lido/descartado. O Jarvas **nunca** repõe/ajusta estoque sozinho, só alerta (decisão 010). Complementar à regra periódica em lote já existente (`jarvasEngine.regraEstoque`, roda a cada 6h e agrega vários produtos num só insight). `EstoqueView` destaca visualmente (borda + fundo) linhas no ou abaixo do mínimo. | ✅ 2026-07-06 |
| 3 | Ficha técnica/subprodutos e combos com baixa composta (baixar insumos, não só o produto final); devolução de estoque em estorno de venda | Feito: baixa composta de combo, subproduto e opção escolhida; cancelar venda fechada devolve os produtos ao estoque (2026-12-13, R-07). Falta: devolver subproduto de combo (não há entrada de subproduto no banco) |
| 4 | Controle por lote/validade, múltiplos depósitos, transferência entre lojas, custo médio para margem | Roadmap |
| 5 | Saldo de subproduto com a senha (TD048 item 1, rodada 214, `supabase/migrations/20270216_estoque_de_subproduto_e_mensalidade.sql`): o saldo de subproduto só muda pelas funções do banco, como o de produto desde a rodada 209. Mudar a quantidade em estoque no cadastro do subproduto pede a senha de um gerente ou admin com a permissão Estoque (a mesma liberação da tela de Estoque, por 15 minutos renovados a cada gravação), e cada mudança fica na trilha `estoque_ajustes` com quem ajustou e quem liberou. Salvar o nome, o preço ou o mínimo não pede senha. A venda continua baixando o subproduto sem senha. A baixa da venda, a do subproduto e a entrada da devolução recusam o estabelecimento bloqueado pela mensalidade, e as duas baixas recusam a quantidade vazia, NaN, infinita ou negativa (a baixa zero não muda nada; a baixa positiva de qualquer tamanho ainda zera o saldo pela API, sem trilha, e não limita as casas decimais: TD037 e TD048 item 4). A tela de subprodutos liberada diz "Estoque liberado por" quem liberou e tem o Bloquear, como a tela de Estoque; depois de uma gravação sem internet, a lista volta do banco ao fechar a janela ou quando a rede voltar, para a pessoa conferir antes de criar de novo. Spec: `specs/estoque-de-subproduto-e-mensalidade.md` | Feito no código; migration a aplicar depois do deploy |
| 6 | Preço do ingrediente em dia (rodada 233): depois de importar a nota, pelo XML ou digitada, o quadro com o que mudou de preço em relação à última compra, os pratos que usam e o custo da porção antes e depois, com a atualização das fichas num toque; na ficha técnica, o ingrediente escolhido do estoque já traz o custo e a data da última compra, ou diz por que não dá para usar o preço dela. Preço da nota, sem frete, impostos e descontos. Sem migration. Falta (segunda etapa): a lista das últimas compras por fornecedor (o preço de venda sugerido é a fase 8). Spec: `specs/preco-do-ingrediente-em-dia.md` | Feito |
| 7 | Leitura vazia não apaga cadastro (rodada 236): fichas técnicas, fornecedores e compras relidos antes de cada gravação, com a sessão conferida quando a lista volta vazia, e aviso quando outro aparelho mudou o mesmo item. Sem migration. Falta: gravar um item por vez no próprio banco, para fechar a janela entre reler e gravar de aparelhos ou abas diferentes. Spec: `specs/leitura-vazia-nao-apaga-cadastros.md` | Feito |
| 8 | Preço de venda sugerido (rodada 322): quanto cobrar para o custo dos ingredientes caber no máximo da loja, na Ficha Técnica (muda enquanto a pessoa edita), no cadastro do produto (um toque põe o valor no campo) e na lista do Dashboard (muda o preço ali mesmo, um por um). Sem migration. Falta: combo, e gravar com a mesma conferência no cadastro do produto. Spec: `specs/preco-de-venda-sugerido.md` | Feito |

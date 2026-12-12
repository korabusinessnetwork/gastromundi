# Decisões, Onda 1

- **1.1, reserva da cobrança do cadastro:** o cobranca_id recebe "criando:<hora>" antes de chamar o gateway, e só reserva quem ainda vê o campo exatamente como leu. Reserva com mais de 2 minutos é de um pedido que caiu no meio e pode ser retomada. Não precisa de migration.
- **1.1, R-10:** pagamento sem valor informado pelo gateway também não credita, porque não dá para conferir.
- **1.3, cupom impresso:** também passou para vírgula (R$ 6,00). Era o mesmo formatador antigo e o cupom é lido pelo cliente.
- **1.3, R-05:** seguiu o CAIXA.md (contagem informada e justificativa acima do limite), que prevalece sobre o comportamento antigo de vir preenchido. Limite padrão de R$ 1,00; deixar configurável por estabelecimento fica anotado.
- **1.2, X-09 (garçom lê CPF dos clientes):** não mexi. O garçom tem a permissão "Clientes" por padrão (constants/roles.js), então fechar a leitura quebraria uma função do produto. Fica para o dono decidir.
- **1.2, bloqueio na desativação:** a tela não tem desativar funcionário, só excluir, e excluir agora apaga o acesso. Não há o que bloquear.
- **1.2, X-12 (autor falso no registro de atividade):** ficou anotado. Conferir o operador no banco pede mapear todos os pontos que gravam o registro; é menor.
- **1.3, D-12:** em vez de pôr a tabela config no tempo real (mudaria a publicação do Realtime e o custo), o caixa relê o próprio estado ao voltar para o app e antes de mexer em dinheiro. O valor inicial "aberto" ficou: a tela de carregamento cobre o momento antes da carga.
- **1.3, R-12:** a regra comum é a do computador (recebido em branco no dinheiro vale o valor exato), e o recebido gravado é sempre o que entrou de fato (no cartão e no Pix, o próprio valor), como o celular já fazia.
- **1.3, D-09 sem trava no banco:** uma trava única de número de comanda faria o reenvio de uma comanda aberta sem internet falhar e perder os itens. O PDV confere no banco na hora de gravar a comanda nova e, se o número já está aberto em outro aparelho, manda os itens para ela. Cobre o computador; o Palm segue como estava e fica anotado.
- **1.3, fechamento relendo a sessão:** com o tempo real na tabela certa (0.3) e a carga paginada, o fechamento vê as vendas dos outros aparelhos. Reler a sessão no banco ao abrir o fechamento fica anotado para a Onda 2.
- **1.3, D-08 (abrir sem internet com o login vencido):** passa para a Onda 2. Mexe no fluxo de sessão e de autenticação, que merece rodada própria com teste do caminho offline inteiro.

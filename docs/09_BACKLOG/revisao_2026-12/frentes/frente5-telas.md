FRENTE 5, telas e uso (commit d3b56db6). Nada no repositório foi alterado. Tudo o que gerei ficou em (rascunho da sessão) frente5:
- 82 fotos em fotos/ (computador e celular: login, PDV, Configurações, Dashboard, Produtos, Estoque, Relatório, Delivery, Palm, Console, kora.codes e cardápio público);
- a auditoria de layout em auditoria/relatorio.json (99 medições em 360x640, 390x844 e 412x915, nenhum problema acusado);
- os dois varredores de código em scripts/.

Achados

- id: T-01
  camada: telas
  gravidade: importante
  titulo: Dinheiro aparece com ponto ("R$ 6.00") no Palm e em 21 telas do computador, incluindo o fechamento de caixa
  prova: src/pages/mobile/fmt.js:15 (fmtDinheiro usa toFixed(2)); a foto celular--palm-pedido.png mostra "R$ 6.00" e "0 itens · R$ 0.00". No computador, src/features/caixa/desktop/FechamentoModal.jsx:15 (fmtR, usado 14 vezes no modal de fechar caixa), src/features/estoque/desktop/EstoqueView.jsx:204 (foto computador--app-estoque.png mostra "R$ 4.00", enquanto Produtos mostra "R$ 6,00"), ModalComandasFechadas.jsx:71/93/107/141, ConfirmarCancelamentoVenda.jsx:22, DesempenhoReport.jsx:31 e admin/desktop/apoio.jsx:7. São 94 ocorrências de toFixed(2) sem troca para vírgula, em 21 arquivos. Já existe o formatador certo em src/lib/dinheiro.js:40 (formatarReais).
  impacto: o garçom e o caixa leem o mesmo valor de dois jeitos, em telas diferentes. No fechamento de caixa, "R$ 1.250" lido no formato brasileiro parece mil duzentos e cinquenta.
  correcao: trocar fmtDinheiro, os fmtR locais e os "R$ {x.toFixed(2)}" por formatarReais, e criar um guarda que reprova toFixed(2) ao lado de "R$" no código de tela.
  esforco: médio
  depende_de:

- id: T-02
  camada: telas
  gravidade: importante
  titulo: No Palm, o número da comanda em uso some atrás de reticências
  prova: a foto celular--palm-comandas.png mostra o cartão da comanda 7 como "Co…  Em andamento" e as comandas 10 e 12 como "Comanda …". O texto é "Comanda N" em fonte mono tamanho xl (src/pages/mobile/tabs/comandas/ComandasTab.jsx:58), truncado em ComandasTab.css:153-159 para dar lugar à etiqueta "Em andamento". A auditoria de layout não acusa isso porque o corte é proposital no CSS.
  impacto: justamente as comandas abertas, que o garçom precisa achar, aparecem sem o número.
  correcao: mostrar só o número em destaque (a grade já se chama Comandas) e passar a etiqueta para uma linha de baixo, ou reduzi-la a um ponto colorido.
  esforco: pequeno
  depende_de:

- id: T-03
  camada: telas
  gravidade: importante
  titulo: Janelas abertas por portal aparecem em fonte serifada (Times), fora do design system
  prova: a foto computador--app-pdv-cancelar-comanda.png mostra "Cancelar Comanda", o texto do aviso, o campo de senha e o botão "Verificar Senha" em fonte serifada. A janela é montada com createPortal direto no body (src/features/pdv/desktop/pdv/ModalCancelarComanda.jsx:16), e o body não define font-family (src/styles/tema.css:146-154). A Inter só é aplicada dentro dos contêineres das telas. Há 47 arquivos com createPortal.
  impacto: a janela de cancelar comanda parece de outro sistema, ou quebrada, bem no momento de uma ação destrutiva. Também ignora a fonte que o estabelecimento escolheu no white-label.
  correcao: pôr font-family: var(--gm-font-texto) no body em tema.css, uma linha que cobre todos os portais.
  esforco: pequeno
  depende_de:

- id: T-04
  camada: telas
  gravidade: importante
  titulo: Área Admin deixa salvar depois de falhar a leitura e pode apagar fornecedores, compras e fichas
  prova: src/features/admin/desktop/AdminView.jsx:53-56. Quando a leitura falha, a tela mostra só um aviso ("Recarregue a página antes de salvar qualquer coisa") e as listas ficam vazias. As abas continuam abertas com os botões de salvar ativos (linhas 119-121), e handleSave (linha 70) não tem trava. Cada aba grava a lista inteira de uma vez (FornecedoresTab.jsx:28: "nova = [...fornecedores..., form]").
  impacto: quem cadastra um fornecedor depois de uma falha de rede grava uma lista só com o novo, e os outros somem. É uma mensagem de erro onde o Princípio nº 1 pede prevenção.
  correcao: quando erroTela vier da leitura, esconder as abas ou desabilitar Salvar e Excluir, e mostrar um botão "Tentar de novo".
  esforco: pequeno
  depende_de: (frente 3, se ela apontar a gravação por lista inteira em cadastros administrativos)

- id: T-05
  camada: telas
  gravidade: importante
  titulo: 83 botões só de ícone sem aria-label, cerca de 50 deles também sem title
  prova: varredura da árvore de sintaxe (scratchpad/frente5/scripts/icones.cjs). Exemplos no PDV: CartPanel.jsx:266 (X que remove uma observação), :284 (visto que confirma a observação), :367 e :396 (menos e mais), PainelPagamento.jsx:62/116 (dividir entre pessoas), PopupRemocao.jsx:32/46/59, ModalCancelarComanda.jsx:28, index.jsx:194 (limpar a busca). Exemplos em outras telas: Sidebar.jsx:75, ModalCombo.jsx:226-416, ClientesView.jsx:307, GrupoEditor.jsx:363 e JarvasPanel.jsx:162. O Palm (src/pages/mobile) não aparece na lista.
  impacto: leitor de tela anuncia só "botão". Sem title, nem o mouse mostra para que serve o ícone.
  correcao: dar aria-label em português a cada um, e colocar a varredura como guarda na suíte, nos moldes do emojiGuard.
  esforco: médio
  depende_de:

- id: T-06
  camada: telas
  gravidade: importante
  titulo: Na Frente de Caixa, a comanda livre fica quase ilegível e o "clique para abrir" só aparece com mouse
  prova: ComandaGrid.css:501-506 aplica opacity 0.45 ao cartão livre. Calculei o contraste do texto "Disponível" sobre o cartão, com os tokens de tema.css:40-59: 2,44:1 (o mínimo é 4,5:1). A foto computador--app-pdv.png mostra o "Disponível" quase apagado. A dica "Clique para abrir" (ComandaGrid.jsx:253) depende de hover, que não existe no tablet do PDV.
  impacto: no balcão, a distância, o operador não distingue número livre de cartão desativado, nem descobre que basta tocar.
  correcao: subir a opacidade ou usar --gm-muted sem opacidade, e deixar um "Toque para abrir" fixo quando o aparelho for de toque.
  esforco: pequeno
  depende_de:

- id: T-07
  camada: telas
  gravidade: menor
  titulo: O botão flutuante do Jarvas cobre conteúdo em 1366x768
  prova: JarvasPanel.css:120-126 (fixed, 52px, right 18px, bottom 18px). A foto computador--app-produtos.png mostra o botão por cima do "Excluir" da última linha. Em computador--app-pdv-comanda.png, ele fica colado no "Finalizar Comanda", que foi encolhido para lhe dar lugar.
  impacto: toque errado perto de ações importantes.
  correcao: reservar padding-bottom nas áreas de rolagem e no rodapé do carrinho, ou recolher o botão para o cabeçalho nas telas de operação.
  esforco: pequeno
  depende_de:

- id: T-08
  camada: telas
  gravidade: menor
  titulo: O X que remove uma observação no carrinho do PDV tem cerca de 16px
  prova: CartPanel.jsx:266 com LuX size 12, e CartPanel.css:230-238 (padding 1px 2px, sem min-height). Os vizinhos usam --tap-min de 44px (CartPanel.css:172).
  impacto: difícil de acertar com o dedo no tablet. Erra-se para a observação ao lado.
  correcao: aplicar min-width e min-height var(--tap-min) no botão, mantendo o ícone pequeno.
  esforco: pequeno
  depende_de: T-05

- id: T-09
  camada: telas
  gravidade: menor
  titulo: Plural errado no aviso de estoque da Frente de Caixa
  prova: src/features/pdv/desktop/index.jsx:85 fixa "produtos". A foto computador--app-pdv.png mostra "1 produto sem estoque · 1 produtos com estoque baixo". O Dashboard faz o certo (PrecisaAtencao.jsx:15).
  impacto: acabamento na tela mais vista do sistema.
  correcao: usar a mesma regra de plural da linha 83.
  esforco: pequeno
  depende_de:

- id: T-10
  camada: telas
  gravidade: menor
  titulo: Jargão técnico e inglês em rótulos de tela
  prova:
  - A aba "Logs" do Relatório (RelatorioView.jsx:130), além de "Credenciais" e "Admin" (foto computador--app-relatorio.png).
  - "Dashboard" (DashboardView.jsx:50) e "Área Admin" na barra lateral.
  - "insights · alertas · sugestões" e "Jarvas, insights e alertas" (JarvasPanel.jsx:134).
  - "CMV" e "markup" no card de atenção (PrecisaAtencao.jsx:11, CmvAcimaModal.jsx:38-57).
  - "removido permanentemente do banco de dados" (UsuariosTab.jsx:555).
  - "o banco de dados ainda não" (AbaEntrega.jsx:234, AbaPedidos.jsx:222).
  - "1 tipo de item no carrinho" no cabeçalho da comanda (foto computador--app-pdv-comanda.png).
  impacto: o dono e o caixa leem termos que não usam no dia a dia, contra o Princípio nº 1.
  correcao: trocar por "Painel", "Histórico de ações", "Acessos", "Gestão", "avisos e sugestões", "custo da mercadoria (%)", "excluído do sistema" e "itens no carrinho".
  esforco: pequeno
  depende_de:

- id: T-11
  camada: telas
  gravidade: menor
  titulo: Mensagens de erro das funções de borda trazem travessão e a palavra "tenant", fora do alcance dos guardas
  prova: supabase/functions/cancelar-nfce/index.ts:122 ("...autorização, não é possível cancelar."), importar-dados/index.ts:116 ("Arquivo maior que 5 MB, divida...") e :129 ("Usuário sem tenant, relogue..."). O travessaoGuard só varre src/ (src/lib/travessaoGuard.test.js:43).
  impacto: o usuário lê travessão e jargão quando o erro sobe para a tela.
  correcao: trocar por vírgula e "Sua conta não está ligada a um estabelecimento, entre de novo", e estender o guarda a supabase/functions.
  esforco: pequeno
  depende_de:

- id: T-12
  camada: telas
  gravidade: menor
  titulo: Ícones repetidos na aba Mais do Palm
  prova: src/pages/mobile/tabs/mais/MaisTab.jsx:26-36 não tem ícone para "cardapio" nem para "clientes", que caem no LuLayoutGrid. É o mesmo ícone da aba Comandas da barra de baixo (BottomNav.jsx:15). "Relatórios" usa LuChartBar, igual à aba Painel. A foto celular--palm-mais.png mostra Cardápio e Clientes com o mesmo desenho.
  impacto: o ícone deixa de ajudar a achar o módulo e confunde com a aba de baixo.
  correcao: ícones próprios, por exemplo LuBookOpen para o cardápio e LuUsers para clientes, iguais aos da barra lateral do computador.
  esforco: pequeno
  depende_de:

- id: T-13
  camada: telas
  gravidade: menor
  titulo: A busca de comanda ignora letras sem avisar
  prova: src/features/pdv/desktop/index.jsx:188 só aceita dígitos e descarta o resto. O placeholder diz só "Buscar comanda...".
  impacto: quem digita o nome do cliente ou "mesa" não vê nada acontecer e acha que a busca travou.
  correcao: placeholder "Número da comanda" e aria-label, ou aceitar texto e buscar também por cliente e mesa.
  esforco: pequeno
  depende_de:

- id: T-14
  camada: telas
  gravidade: menor
  titulo: A tela de finalizar tem dois botões para a mesma ação, com nomes diferentes
  prova: a foto computador--app-pdv-finalizar.png mostra "Remover item" no cabeçalho e "Remover produto" abaixo da lista, os dois abrindo a remoção (PopupRemocao.jsx:27 tem o título "Remover produto").
  impacto: o caixa não sabe se as duas ações são diferentes.
  correcao: deixar um só, com um só nome.
  esforco: pequeno
  depende_de:

- id: T-15
  camada: telas
  gravidade: menor
  titulo: O Estoque soma unidades diferentes num "Total em estoque"
  prova: a foto computador--app-estoque.png mostra o cartão "122, Total em estoque", que soma quantidades de produtos com unidades diferentes. A coluna "Entrada" é só um cadeado, e o botão do topo diz "Liberar Entrada", sem dizer o que libera.
  impacto: o número não significa nada para o dono, e o cadeado não explica a próxima ação.
  correcao: trocar o total por "produtos cadastrados" ou pelo valor em estoque, e escrever no botão "Registrar entrada (pede senha)".
  esforco: pequeno
  depende_de:

- id: T-16
  camada: telas
  gravidade: menor
  titulo: Cores fixas fora dos tokens --gm-* em telas do estabelecimento
  prova: PainelFiscal.css:59-65 (aviso de contingência com #f0c060, #b8860b e #8a6608), além de MesaMapView.css (3 cores), HistoricoNfce.css (3) e SubprodutosView.css (2). Comprovante, cupom e site da Kora ficam de fora, porque são impressão ou a marca da própria Kora.
  impacto: esses avisos não acompanham o tema do estabelecimento (white-label, decisão 017).
  correcao: usar --gm-warn e os demais tokens de estado.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer
- A auditoria de layout em celular (360, 390 e 412px) mediu 99 telas, entre Palm, Console, kora.codes, Pautas, login e cardápio público, e não acusou estouro, corte, rolagem presa nem alvo pequeno.
- style={{}} só é usado para passar variável CSS: os 7 casos de várias linhas (ProductGrid, ComandaGrid, EstoqueView, PainelPagamento etc.) só definem --*.
- Toda exclusão que grava no banco passa por confirmação: produto, categoria, combo, subproduto, usuário, unidade, mesa, certificado, logo, ponto de impressão, produto do delivery e cancelamento de venda. Cancelar a comanda pede motivo e senha de gerente.
- "Fechar Caixa" fica desabilitado enquanto há comanda aberta, e a contagem aparece visível logo acima.
- Os estados vazios são bons e humanos (Delivery: "Nenhum pedido por aqui ainda"), e Dashboard e Console têm "O que precisa de você" com a próxima ação clara.
- Sem emoji e sem travessão em texto de tela dentro de src/ (os guardas cobrem bem; o "–" que aparece em faixas de horário e de numeração é intervalo, não pontuação).
- Os campos de texto mantêm foco visível pela regra global de src/styles/inputs.css, mesmo onde o CSS do componente tira o outline.
- O Palm não tem botão só de ícone sem rótulo, e os passos de quantidade usam --tap-min de 44px.
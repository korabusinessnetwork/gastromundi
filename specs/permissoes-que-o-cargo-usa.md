# TD113: as permissões param de oferecer o que não funciona para o cargo (rodada 319)

## 1. Escopo
A rodada 318 tirou das telas de permissão o Cadastro de produtos para o Caixa e o Garçom. Esta continua com o resto que estava no mesmo
caso. O dono decidiu em 2026-12-30, "Parar de oferecer": **some da tela o que não funciona, Financeiro e Configurações para caixa e garçom;
Relatórios, Estoque e Frente de Caixa para garçom. Também sai "Transferir comandas", que hoje não muda nada para ninguém.** O Jarvas para
caixa e garçom é o mesmo caso e entra junto.

| Acesso | Garçom | Caixa | Gerente e administrador |
|---|---|---|---|
| Palm, Cozinha, Clientes | pode ter | pode ter | podem ter |
| Frente de Caixa, Estoque, Relatórios | **não é mais oferecido** | pode ter | podem ter |
| Financeiro, Configurações, Jarvas | **não é mais oferecido** | **não é mais oferecido** | podem ter |
| Cadastro de produtos | já não era (rodada 318) | já não era (rodada 318) | podem ter |

1. **Em Configurações, Usuários**, na tabela "Permissões por cargo", a célula de quem não pode ter o acesso fica sem quadrinho e diz quem pode
   ("Só caixa, gerente e administrador podem ter este acesso."). A descrição da linha termina em "Vale para...", e o texto do alto avisa: "Onde
   não há quadrinho, o acesso não serve ao cargo." No "Acesso deste funcionário" a opção não aparece, também ao trocar o cargo no formulário.
2. **A permissão efetiva diz não**, mesmo com o acesso ligado no banco, pelo cargo ou pela pessoa. Nada é gravado sozinho, e salvar não apaga
   as outras exceções.
3. **"Transferir comandas" deixou de existir** como permissão. Passar itens de uma comanda para outra continua com quem tem a Frente de Caixa.
4. **O guarda** confere cada linha da lista com o que o banco aceita.
5. **Os manuais** dizem o que cada cargo pode ter, e o rodapé deles não manda pedir o que ninguém consegue ligar.

**Medido em produção em 2026-12-30, só leitura, pelo integrador:** nenhum cargo e nenhuma pessoa ativa tem qualquer dessas permissões
ligada. Ninguém perde tela hoje.

## 2. Fora de escopo
- O banco, as migrations e as funções de borda. Só foram lidos.
- O código do delivery, do celular, da Frente de Caixa e da fila sem internet.
- Dar ao garçom ou ao caixa outro caminho para o que a seção 4 diz que fica sem caminho: é pergunta ao dono.
- Notas de atualização, `docs/`, backlog, `memory/` e o guia do Jarvas (textos prontos na seção 11).

## 3. Decisões
- **A mesma regra da rodada 318, com mais linhas.** `CARGOS_QUE_PODEM_TER`, em `src/constants/roles.js`: só da gerência (cardápio,
  Financeiro, Configurações, Jarvas) e do caixa para cima (Relatórios, Estoque, Frente de Caixa). Menu, rotas, "Mais" do celular, Gestão e
  tela inicial já liam a permissão efetiva e não precisaram mudar.
- **O texto sai da lista.** `quemPodeTer(permissão)` devolve "gerente e administrador" ou "caixa, gerente e administrador", e serve à célula e
  à descrição. A frase da célula passou de "têm este acesso" para "podem ter este acesso": o Caixa de fábrica não tem Estoque nem Relatórios,
  só pode ter. A do Cadastro de produtos muda junto.
- **"Transferir comandas" sai de todos os lugares**, e a descrição da Frente de Caixa diz "transferir itens", para quem procurar. O mapa
  gravado com a chave antiga continua valendo para o resto. A exceção guardada só nela não faz mais o quadro dizer "Personalizado".
- **O desligado continua guardado**, como na 318: o caixa sem Frente de Caixa por exceção que vira garçom e volta a caixa não a ganha no
  caminho. O ligado que não serve sai ao salvar, e quem for promovido depois recebe o acesso pela mão do administrador.
- **A sessão guardada na aba não precisou de código novo**: já passa pela regra na abertura desde a rodada 318.
- **O rodapé do manual olha também a seção da Gestão.** O Caixa com Relatórios abre a Gestão e lê todos os manuais. O da Ficha Técnica, que
  pede Configurações, mandava pedir a liberação, e ninguém consegue mais ligar isso para ele.
- **Um guarda só.** O da rodada 318 virou `permissoesQueOCargoUsaGuard.test.js`, com `git mv`, e o teste do app inteiro virou
  `permissoesQueOCargoUsa.test.jsx`, para não copiar a montagem.

## 4. O que cada um deixaria de fazer que hoje funciona, e por onde continua
Medido num banco descartável montado com todas as migrations, com uma pessoa ativa de cada cargo gravando e lendo de verdade, e com o app
inteiro aberto por ela (o app de antes desta rodada). Ninguém tem a opção ligada em produção: a tabela diz o que muda para quem ligasse.

### Garçom com Frente de Caixa
O computador tem caminho: **o Palm abre no computador também**, e é para onde ele vai ao entrar em `/app` (testado).

| O que funciona hoje | Por onde continua |
|---|---|
| Abrir comanda e lançar pedido, com escolhas e observação | Palm, no celular ou no computador |
| Cancelar item com a senha de um gerente | Palm, na comanda, na lixeira do item |
| Pedir a conta, atender a mesa que chamou, conferir o pedido da mesa | Palm |
| **Transferir itens de uma comanda para outra** (o banco aceita) | **Sem caminho para ele.** Quem tem a Frente de Caixa. **Desde a rodada 342:** Palm, na comanda, com a senha de um gerente ou administrador (`specs/transferir-itens-pelo-celular.md`) |
| **Mudar a mesa ou o apelido** de comanda que já tem mesa | **Sem caminho.** O Palm só preenche a mesa vazia. Quem tem a Frente de Caixa. **Desde a rodada 347:** Palm, em "Mudar mesa", no topo da comanda, sem senha (`specs/mudar-mesa-pelo-celular.md`) |
| **Vincular o cliente** à comanda (com a permissão Clientes) | **Sem caminho.** Quem tem a Frente de Caixa |
| **Reimprimir a via da cozinha e imprimir a conta** na impressora do computador | **Sem caminho.** O Palm avisa o caixa com "Pedir a conta"; a via, com quem tem a Frente de Caixa |
| Marcar "Conta entregue" | Quem tem a Frente de Caixa. Ele ainda cancela o pedido de conta |
| Ver o mapa das mesas | Palm, aba Comandas, com a mesa em cada uma (só desde a rodada 347: até ela a lista não mostrava a mesa, e esta linha estava errada) |
| Cobrar: o banco recusa, e a venda espera na fila alguém do caixa entrar no aparelho | Não funcionava de verdade. Quem cobra é o caixa |

O que ele via e nunca funcionou: abrir e fechar o caixa, retirar dinheiro, cancelar a comanda inteira (recusado até com a senha certa),
marcar mesa reservada, e ver as vendas no Saldo do dia ou no Relatório pela senha do gerente, que abriam sem nenhuma.

**A venda que um garçom deixou na fila não muda.** Quem decide se ela espera é o cargo do login, e não a permissão
(`src/features/caixa/regras/esperaDaFila.js`): ela continua guardada e sobe quando alguém do caixa entra no aparelho, com o mesmo aviso, que
aparece em qualquer tela. Os testes da rodada 212 seguem iguais e verdes (`AppContext.vendaDaFilaNuncaSome.test.jsx`, "as comandas sobem; a
venda...").

### Garçom com Relatórios
| O que funciona hoje | Por onde continua |
|---|---|
| **Consultar as Notas Emitidas e reimprimir o cupom** | **Sem caminho.** O Caixa, com Relatórios ou no fim da venda, e a gerência |
| **Ver as comandas canceladas** (aba Cancelamentos) | **Sem caminho.** A gerência, e o Caixa com Relatórios |
| Ler os Manuais (a Gestão abria com Relatórios) | **Sem caminho.** Os manuais ficam dentro da Gestão |
| O que ele lançou e o ticket médio | Palm, aba Painel, que já é dele |

O faturamento, as vendas, os fechamentos e o Painel do computador abriam zerados: o banco não entrega venda nem fechamento a ele.

### Garçom com Estoque
**Consultar o saldo funcionava**, no computador e no celular, e fica **sem caminho**: perguntar à gerência, ou ao Caixa com Estoque. O que ele
precisa para atender continua no Palm: o prato que acabou aparece marcado. Ajustar nunca funcionou, nem com a senha de um gerente.

### Caixa e garçom com Configurações
| O que funciona hoje | Por onde continua |
|---|---|
| O endereço da ponte, que o banco aceita do Caixa | **Não muda.** Quem grava é o aplicativo do computador do caixa, sozinho, com qualquer pessoa logada. Nunca foi pela tela, e não olha a permissão (o guarda confere) |
| A impressora do computador do caixa | **Não muda.** Ela se escolhe no Kora Printer. A aba Impressão, onde fica o "este computador imprime os pedidos dos outros aparelhos", já era só do administrador, mesmo com a permissão ligada |
| **Consultar a Ficha Técnica** (ingredientes e modo de preparo), os Fornecedores e as Compras, na Gestão | **Sem caminho.** Só a gerência. A lista abria e nada salvava. Impostos e Notas de Entrada já não abriam os dados |
| **Ler os Feedbacks** da equipe e dos clientes | **Sem caminho.** Reportar continua com todos, no "Reportar algo" do menu. Marcar como resolvido não gravava |
| Conferir a taxa de serviço, os meios de pagamento, as unidades e a configuração fiscal, sem mudar nada | A gerência. Na cobrança o Caixa vê a taxa e as formas ligadas |
| Ler os Manuais | O Caixa, com Relatórios. O Garçom, sem caminho |

### Caixa e garçom com Financeiro
Dos números, nada de verdadeiro se perde. Uma coisa funcionava: a Gestão abria com Financeiro, e por ela se liam os Manuais. O Caixa continua
lendo com Relatórios, e o Garçom fica sem caminho (pergunta D). O banco não entrega lançamento, conta nem taxa: Entradas, Saídas e Saldo apareciam em R$ 0,00. **O cartão Lucro
era pior que vazio para o Caixa**: somava as vendas, que ele lê, sem nenhuma despesa e sem as taxas. O fiado que o cliente deve já era só da
gerência. As vendas o Caixa vê com Relatórios.

### Caixa e garçom com o Jarvas
Nada: o banco recusa e o app já não mostrava.

### "Transferir comandas", para todos
Nada: ligar ou desligar não mudava o sistema (seção 5).

**Pergunta ao dono, que não segura a rodada** porque ninguém tem as opções ligadas:
- **A. Fica como está (recomendado).** Quem precisa disso troca de cargo: o garçom que também cobra vira Caixa.
- **B. Trazer para o Palm o que é do serviço do garçom**, transferir itens e mudar a mesa, que o banco já aceita dele. É uma rodada do celular,
  sem banco. **Respondida em 2026-12-30.** Transferir itens, "sim, com a senha" (rodada 342); mudar a mesa, "sim, sem senha" (rodada 347).
- **C. A Ficha Técnica para quem cozinha.** Hoje só a gerência lê a receita. Uma consulta, só de leitura, no painel da Cozinha resolveria.
  **Respondida em 2026-12-30: "Sim, sem os custos."** Feita na rodada 346: o item do pedido ganhou o botão Receita, para quem tem a permissão Cozinha,
  e o custo passou a ser só da gerência também no banco (`specs/ficha-tecnica-na-cozinha.md`).
- **D. Os Manuais para toda a equipe.** Eles ensinam o garçom e o caixa, e só abre quem tem a Gestão.

## 5. "Transferir comandas": ninguém lê a chave
- **App, funções de borda e programas do caixa:** `src`, `supabase/functions`, `bot` e `ponte` não têm a chave fora de `roles.js`. O botão
  "Transferir" da Frente de Caixa aparece com a comanda aberta e com item, sem perguntar permissão.
- **Banco:** nenhuma migration cita a chave. O guarda repete as duas conferências a cada rodada da suíte.
- **O formato do que é gravado:** `users.permissions` e `role_permissions.permissions` são `jsonb` livres, sem CHECK nem gatilho. A função
  `manage-user` não lê nem grava permissões: cuida só da conta de acesso. Medido no banco descartável: o administrador grava a matriz com a
  chave e depois sem ela, e as duas entram.
- **Cada leitor do banco olha só a própria chave** (`clientes`, `estoque`, `jarvas`, `produtos`, `cozinha`, `palm`, `pdv`, `relatorio`,
  `financeiro`), e a chave ausente vale o padrão do cargo. Tirar uma que ninguém lê não muda nenhum deles.

## 6. Arquivos
Novos:
- `specs/permissoes-que-o-cargo-usa.md`

Alterados:
- `src/constants/roles.js` e `roles.test.js`
- `src/features/configuracoes/desktop/UsuariosTab.jsx` e `UsuariosTab.test.jsx`
- `src/features/manuais/conteudo/equipe.js`, `configuracoes.js` e `conteudoParte2.test.js`
- `src/features/manuais/regras/telas.js` e `telas.test.js`, `src/features/manuais/desktop/ArtigoDoManual.jsx` e `Manuais.test.jsx`
- `specs/cadastro-de-produtos-so-da-gestao.md` (nota no fim)

Mudaram de nome e cresceram:
- `src/constants/cadastroDeProdutosSoDaGestaoGuard.test.js` para `permissoesQueOCargoUsaGuard.test.js`
- `src/app/cadastroDeProdutosSoDaGestao.test.jsx` para `permissoesQueOCargoUsa.test.jsx`

Testes que usavam uma dessas permissões do garçom ou do caixa como exemplo, com as mesmas conferências sobre outro exemplo:
`src/context/bancoDaTrocaDeLogin.js` (dados de teste), `AppContext.usuariosESessao.test.jsx`, `AppContext.trocaDeLogin.test.jsx`,
`AppContext.acessoMudado.test.jsx` e `src/features/sessao/regras/meuCadastroRelido.test.js`. O garçom que tinha Relatórios pela matriz passou a
ter Clientes. Onde o teste provava com o Financeiro que a matriz de um estabelecimento não vaza para o outro, ele prova agora com a Cozinha
desligada, que nos dois sentidos dá resultado diferente do padrão.

**Fora da lista do território** (aviso ao integrador): `src/features/manuais/desktop/ArtigoDoManual.jsx`, uma linha, que passa ao rodapé a
permissão da seção da Gestão. Sem ela o Caixa com Relatórios leria "Peça a quem cuida das permissões para liberar esta tela" na Ficha Técnica.
E os dois arquivos em `src/app/` e `src/context/`, só de teste. Nenhum deles está no território da rodada 340.

`SessaoProvider.jsx`, `navegacaoInicial.js`, `src/app/rotas/estabelecimento.jsx`, `useSidebar.js`, `src/features/admin/desktop/apoio.jsx`,
`SemAcesso.jsx` e `src/pages/mobile/` foram conferidos e não precisaram mudar.

## 7. Critérios de aceite
"Visto falhando" quer dizer rodado contra a regra de antes, com a falha pelo motivo do critério.

1. Cada cargo só pode ter as permissões da tabela da seção 1. Prova: `roles.test.js`, "cada cargo só pode ter...". Visto falhando.
2. Na tabela por cargo, cada linha tem quadrinho só para quem pode ter o acesso, e a célula vazia diz quem pode, com a frase certa para cada
   caso. Prova: `UsuariosTab.test.jsx`, "na tabela por cargo, cada linha...", as 40 células. Visto falhando.
3. A descrição da linha diz para quem vale, e o texto do alto diz o que é a célula sem quadrinho. Prova: "a descrição da linha...". Visto
   falhando.
4. No "Acesso deste funcionário" só aparecem os acessos do cargo, e trocar o cargo troca a lista na hora. Prova: "no cadastro do %s só
   aparecem...", nos quatro cargos, e "trocar o cargo...". Visto falhando.
5. Salvar tira só o que não vale e guarda as outras exceções; quem só tinha essas volta a seguir o cargo; abrir a tela não grava nada. Prova:
   "quem tinha ligado...", "o garçom que só tinha..." e "marcar uma permissão...". Visto falhando.
6. "Transferir comandas" não está na lista, nos rótulos, nas descrições, nos cargos de fábrica nem no guia do cargo, e ninguém lê a chave.
   Prova: `roles.test.js`, "saiu da lista...", e o guarda, "a chave transferir não é lida por ninguém". Visto falhando.
7. O mapa gravado com a chave antiga vale para o resto, salvar não falha, e a exceção guardada só nela não aparece como diferença. Prova:
   `roles.test.js`, "o mapa gravado...", e `UsuariosTab.test.jsx`, "a exceção guardada só em Transferir comandas...". Visto falhando.
8. Caixa, gerente e administrador transferem itens com a chave antiga ligada, desligada ou ausente. Prova: `permissoesQueOCargoUsa.test.jsx`,
   "transferir itens continua sendo da Frente de Caixa". Já passava: segura o que não pode mudar.
9. Com tudo ligado no banco, o garçom que abre cada uma das dez telas vai para o Palm, no computador, sem gravar nada, e o menu dele só tem
   Clientes. Prova: a mesma, "o garçom que abre %s...". Visto falhando.
10. O caixa não abre Financeiro, Configurações, Feedbacks nem Configuração Fiscal, e continua abrindo Painel, Frente de Caixa, Estoque,
    Relatório, Gestão, Notas Emitidas e Clientes. A Gestão dele tem só Notas Emitidas e Manuais. Prova: a mesma. Visto falhando no que muda.
11. O cadeado do Relatório do Caixa de fábrica continua, com a senha de um gerente. Prova: a mesma, "o caixa de fábrica continua com o
    cadeado...", e os testes das rodadas 280 e 312, sem mudança. Já passava.
12. Gerente e administrador abrem todas as telas. Prova: a mesma. Já passava.
13. Quem ficou sem nenhuma tela lê "Você ainda não tem acesso a nenhuma tela", no endereço em que está, sem voltas: o garçom com só uma das
    cinco, em cinco entradas, no computador e no celular. O caixa nesse caso entra pelo Delivery. Prova: "quem só tinha uma dessas telas".
    Visto falhando.
14. A sessão guardada por uma versão anterior não mostra a tela no F5 nem sem internet, e ninguém lê que "o administrador mudou o seu acesso".
    Prova: "a sessão guardada por uma versão anterior...". Visto falhando nos dois primeiros.
15. No celular, o "Mais" tem só os cartões do cargo, e o botão Configurações é da gerência. Prova: "o Mais do celular...". Visto falhando para
    garçom e caixa.
16. Ninguém ganha permissão, e caixa, gerente e administrador não perdem nenhuma além de Financeiro, Configurações e Jarvas do caixa. Prova: a
    comparação da seção 12 e o teste "em todas as combinações...".
17. A lista é a do banco: os cargos oferecidos são exatamente os que ele aceita nas tabelas e funções principais de cada tela. Prova: o guarda.
    Visto falhando nas seis permissões. O que ele lê das migrations foi conferido com o banco montado, nas 19 combinações de tabela e comando.
18. O rodapé de cada manual, para o Caixa com Relatórios, é o botão ou "não é do seu cargo", e nunca manda pedir o que não dá para ligar; e
    "não é do seu cargo" só aparece para quem não abriria a tela nem com tudo ligado. Prova: `Manuais.test.jsx`, "o Caixa com Relatórios
    lê...", com todos os manuais de verdade, e `telas.test.js`, com toda tela e todo cargo. Visto falhando na seção da Gestão.
19. Os manuais dizem, para cada acesso, quem tem e quem não tem quadrinho, e o que fazer com quem precisa. Prova: `conteudoParte2.test.js`,
    quatro testes. Visto falhando.
20. A venda que um garçom deixou na fila continua esperando e sobe como hoje. Prova: `AppContext.vendaDaFilaNuncaSome.test.jsx` e
    `esperaDaFila.test.js`, sem mudança.
21. Os testes reprovam uma regressão. Prova: 21 versões estragadas (11 na regra, 3 na tela, 2 no rodapé e 5 migrations de mentira que mudam os
    cargos ou passam a ler a chave), e as 21 reprovadas.
22. A seção 4 diz o que cada um deixaria de fazer e por onde continua. Prova: a leitura da seção.

## 8. Casos-limite
- **Tela aberta na hora da publicação:** a versão antiga segue até recarregar, e o banco recusa o que sempre recusou.
- **Outro aparelho com a versão antiga liga a opção:** a versão nova ignora.
- **O garçom promovido a caixa:** abre com o padrão do caixa. O Estoque ou o Relatório que ele tinha por exceção sai quando alguém salva o
  cadastro dele como garçom; se ninguém salvou, aparece ligado no formulário da promoção, à vista de quem promove.
- **Salvar a matriz do garçom** grava as sete como "não". No banco isso já era o padrão dele. Quem tinha o Palm desligado e a Frente de Caixa
  ligada deixa de pedir a conta também no banco (`conta_quem_pede`), e o app já não mostrava o botão.
- **Cargo que o sistema não conhece:** só pode ter o que serve a todos, como na 318. De fábrica ele não tem nada.
- **O Caixa com Relatórios e a Gestão:** a rota abre por uma de três permissões, e a dele continua valendo.
- **O filtro antigo do Delivery no celular** (`perm: "pdv"`) é só reserva: quem decide é o cargo.
- **Testes que entregam à tela a pessoa pronta**, como o garçom com Frente de Caixa em `Sidebar.test.jsx`, seguem valendo para a regra daquela
  tela e descrevem uma pessoa que o app não produz mais.

## 9. Ordem segura de publicação
Sem migration e sem ordem com o banco. É só o app.
1. A consulta em produção já foi feita: ninguém tem as opções ligadas.
2. Mesclar e publicar.
3. Conferir com o login do administrador: em Configurações, Usuários, dez linhas, e o Garçom com três quadrinhos (Palm, Cozinha, Clientes).

**Para voltar atrás**, desfazer o commit. O que estiver ligado no banco continua lá, menos no cargo ou na pessoa que alguém salvou de novo.

## 10. Resíduos
- **A pergunta da seção 4**, opções A a D. Recomendada a A.
- **Manuais de outros assuntos** dizem "por padrão o gerente e o administrador" para Estoque, Financeiro e Relatórios (`estoque.js`,
  `financeiro.js`, `relatorios.js`). Continua verdade, e não dizem quem não pode ter. Fora da lista desta rodada.
- **`acessoAoJarvas.js` e o banco** conferem cargo e permissão. Continuam assim, e a tela agora concorda com os dois.

## 11. Textos para o integrador
**Guia do Jarvas** (`supabase/functions/_shared/guiaDoSistema.js`): conferido, não diz o contrário. Não precisa mudar nem publicar.

**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`**, tabela Permissões: em "Registrar venda", o garçom passa de "✓" para "não (lança o pedido pelo Palm;
quem cobra é o caixa)". E, depois do parágrafo do Cadastro de Produtos: "Desde a rodada 319, Configurações, Usuários só oferece o que funciona
para o cargo: Frente de Caixa, Estoque e Relatórios do caixa para cima; Financeiro, Configurações, Jarvas e Cadastro de Produtos só para gerente
e administrador. O garçom pode ter Palm, Cozinha e Clientes. Transferir itens vem com a Frente de Caixa, e não é uma permissão à parte."

**`docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`**, tabela Permissões: em "Ver estoque", o caixa passa a "com a permissão Estoque", e o garçom a "não
(rodada 319)".

**`docs/03_REGRAS_DE_NEGOCIO/PONTE.md`**, Permissões: trocar "o tenant pode conceder `configuracoes` a outro cargo" por "o tenant pode conceder
`configuracoes` ao gerente, e a mais ninguém (rodada 319)".

**Notas de atualização:** "Em Configurações, Usuários, cada cargo mostra só os acessos que funcionam para ele. Financeiro, Configurações e
Jarvas aparecem só para o Gerente e o Administrador; Frente de Caixa, Estoque e Relatórios, também para o Caixa. Onde não há quadrinho, a linha
diz para quem o acesso vale. Transferir comandas saiu da lista porque não mudava nada: quem tem a Frente de Caixa transfere itens, como antes."

**Backlog e pendências:** fechar a TD113 e abrir a pergunta da seção 4 (opções B, C e D).

## 12. Segurança
Revisão com as skills `security-review` e `security-audit` (modo guia), sobre o diff desta rodada. Nenhum achado.
- **Ninguém ganha permissão, e ninguém perde o que funciona.** A regra nova foi comparada com a da `main` em 1.684.480 conferências: 12 cargos
  (os quatro, a plataforma, desconhecidos, vazio e nomes como `constructor` e `__proto__`), as dez permissões com oito valores na matriz e na
  pessoa, e as 1.024 combinações da matriz com quatro exceções, no cálculo direto, na matriz, na tela, na sessão da aba e em salvar e depois
  promover a caixa ou a gerente. Ganhou: ninguém. Gerente e administrador: nenhuma diferença. Caixa: perdeu só Financeiro, Configurações e
  Jarvas. Garçom: as seis da decisão.
- **A tela não é a barreira.** Quem barra é o banco, que não mudou. Forjar a sessão da aba mostra uma tela, e não lê nem grava.
- **O que a tela grava só fica mais fechado.** Salvar um cargo grava "não" no que não serve a ele. Nenhum leitor do banco dá mais por isso: a
  chave ausente valia o padrão do cargo, que já era "não".
- **O administrador não se tranca para fora:** Configurações continua fixa para ele, conferida antes da regra nova.
- Não toca em RLS, credencial, arquivo, log nem dado de outro estabelecimento.

## 13. Por que é intuitivo
A tela de permissões passa a dizer a verdade: todo quadrinho que aparece funciona. Onde ele falta, a própria linha diz para quem o acesso vale, e
o texto do alto explica o que a falta quer dizer, sem precisar passar o mouse. No cadastro do garçom ficam três opções em vez de dez, e não há
mais uma que se liga e não muda nada. Ninguém mais recebe no menu uma tela vazia: a pessoa entra direto onde trabalha. O manual diz o único passo
para quem precisa de mais: mudar o cargo da pessoa.

**Resultado:** 22 de 22 critérios em sim. 92 testes novos (93 escritos, e um da rodada 318 que dizia "só o Cadastro de produtos tem dono" saiu,
trocado pela tabela inteira). Lint sem erro, suíte inteira verde com 14.938 testes, build limpo, sem migration e sem cenário de banco.

## 14. Integração (2026-12-30)
Revisão aprovada de primeira, com cinco menores, e três pontos baixos de segurança (um deles refutado pelo verificador, por já ser assim na `main`,
e corrigido mesmo assim). Todos fechados aqui, com testes vistos falhando antes.

1. **O quadro "Acesso deste funcionário" diz por que faltam acessos:** "Os outros acessos não servem ao cargo Garçom. Para liberar um deles, mude o
   cargo da pessoa.". Aparece para garçom e caixa, e some ao trocar o cargo para gerente ou administrador.
2. **O desligado que a tela não mostra não se perde mais ao mexer noutro acesso.** A frase da seção 3 passa a valer sempre. "Seguir o cargo" limpa tudo.
3. **A tela "Você ainda não tem acesso a nenhuma tela" tem o botão Sair.** Em `/palm`, sem menu em volta, a pessoa ficava presa, e outra não
   conseguia entrar no aparelho.
4. **O guarda lê também as policies RESTRICTIVE**, que é como o projeto tira um cargo de uma tabela. A que ele não souber ler reprova. **Resíduo:** as
   policies criadas por laço dentro de um `DO`, com `EXECUTE format`, continuam fora da leitura dele, porque o nome da tabela não está escrito no
   comando. Hoje as tabelas conferidas têm a regra de cargo escrita por extenso.
5. O manual do cardápio não fala mais de "outros cargos que abrem o cadastro", a perda dos Manuais entrou na seção 4, em Financeiro, e o comentário
   com o nome antigo do teste foi corrigido.

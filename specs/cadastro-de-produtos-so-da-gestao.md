# TD081: as permissões param de oferecer o Cadastro de Produtos ao caixa e ao garçom (rodada 318)

## 1. Escopo
A tela de permissões deixava o administrador ligar o Cadastro de Produtos para o Caixa e o Garçom. A tela abria para eles, e
nada gravava: o banco só aceita gerente e administrador mudando preço e cardápio (`products_write_gerente_admin`, 20240108, e
as travas da 20270331). O dono decidiu em 2026-12-29: **"Parar de oferecer"**. Preço e cardápio ficam só com gerente e
administrador, como já era na prática.

1. **A opção não aparece mais** para o Caixa nem para o Garçom, em Configurações, Usuários:
   - em "Permissões por cargo", a linha Cadastro de produtos tem quadrinho só para Gerente e Administrador. Nas colunas do
     Garçom e do Caixa fica o marcador de célula vazia, que diz "Só gerente e administrador têm este acesso.", e a descrição
     da linha passou a "Criar e editar produtos do cardápio. Vale para gerente e administrador.";
   - em "Acesso deste funcionário", o botão some para os dois cargos, também ao trocar o cargo no formulário.
2. **Quem já tinha ligado deixa de ter o efeito**, pela matriz do cargo ou pela exceção da pessoa: o item sai do menu, o cartão
   Cardápio sai do "Mais" do celular, e o endereço da tela leva à primeira tela que a pessoa abre. Nada é gravado no banco
   sozinho.
3. **Gerente e administrador continuam como eram**, inclusive o gerente de quem o administrador tirou a permissão.
4. **Um guarda** confere a lista com o banco e impede a opção de voltar.

No celular não há tela de permissões: em Configurações do Palm, "Usuários" é um cartão "Melhor no computador"
(`ConfiguracoesModulo.jsx`, `Tela: null`), que leva à mesma tela do computador. O que o celular tinha era o cartão Cardápio.

## 2. Fora de escopo
- O banco, as migrations e a consulta de quem lê o cardápio: ninguém perde leitura no banco.
- As outras permissões que o banco não aceita de um cargo: só listadas (seção 5).
- Os arquivos do Delivery. A regra dele lê a mesma permissão, e muda por consequência (seção 4).
- As notas de atualização, `docs/`, o backlog, `memory/` e o guia do Jarvas (textos prontos na seção 11).

## 3. Decisões
- **A regra mora num lugar só, `src/constants/roles.js`.** `CARGOS_QUE_PODEM_TER = { produtos: ["gerente", "admin"] }` e
  `permissaoServeAoCargo(cargo, permissão)`. Quem calcula a permissão efetiva é `mesclarPermissoes`, por onde passam o login, o
  F5, a releitura do cadastro, a carga do estabelecimento e a tela de Usuários. Ela agora responde não para a permissão que não
  serve ao cargo. Menu, rotas, "Mais" e Delivery já liam a permissão efetiva e não precisaram mudar.
- **Lista de quem pode, e não de quem não pode.** Cargo desconhecido, ou chamada que esqueça o cargo, fica sem a permissão.
- **Salvar de novo limpa só o que não vale.** `ajusteQueVale` (era `ajusteSemPermissaoFixa`, da rodada 297) tira do ajuste da
  pessoa o Cadastro de produtos **ligado** que não serve ao cargo. As outras exceções ficam, e sem nenhuma a pessoa volta a
  "Segue o cargo".
- **O desligado fica guardado.** O gerente sem Cadastro de produtos que vira Caixa e depois volta a Gerente continuaria sem ele,
  como hoje. Apagar o "não" no caminho daria a permissão a ele sem ninguém escolher. Na tela do Caixa essa exceção não aparece,
  e o quadro diz "Segue o cargo Caixa".
- **A sessão guardada na aba passa pela regra na abertura** (`comPermissoesDoCargo`, uma linha em `SessaoProvider.jsx`). Ela traz
  as permissões já calculadas, e a de uma versão anterior ainda dizia sim: a tela de produtos aparecia por um instante no F5, e
  sem internet ficava. Sem isso, a primeira releitura também mostraria "O administrador mudou o seu acesso", e ninguém mudou.
- **Célula vazia em vez de quadrinho travado.** O quadrinho apagado e travado parece uma opção que falta liberar.

## 4. O que o caixa e o garçom faziam por ali, e por onde continuam
Conferido no código, com a permissão ligada, em cada tela que ela abria. Gravar não funcionava em nenhuma. O que eles usam para
atender, ver o preço e avisar que o prato voltou, tem outro caminho, e por isso a tela fechou. **No Delivery, o Caixa perde duas
coisas que não têm outro caminho igual**, e isso é pergunta ao dono antes do merge (logo abaixo).

| O que funcionava | Por onde continua |
|---|---|
| Consultar o preço (lista do computador e Cardápio do celular) | Caixa: Frente de Caixa e aba "Pedido" do celular. Garçom: aba "Pedido" do celular. Nos dois o preço aparece na busca, sem escolher comanda |
| Tocar em "Voltou" no prato que acabou (com a permissão Cozinha) | Na Cozinha: no celular, "Mais", "Cozinha"; no computador, só pelo endereço `/app/cozinha`, porque o dono tirou a Cozinha do menu do computador, ou pelo atalho do manual do painel da cozinha, para quem abre a Gestão. É como todo caixa de fábrica já faz. Quem só usa o computador depende da gerência ou de quem está na Cozinha, e o manual do cardápio agora diz isso |
| Avisar que acabou | Nunca foi por esta tela: é tocando no item, na Cozinha |
| Pausar, reativar, ligar e desligar | Já era só da gerência: os botões não apareciam para eles |
| Ver produto desabilitado, insumo, ingredientes de subproduto e o que vem no combo | Só a gerência. O produto desabilitado não está à venda, e o resto é da cozinha e do estoque |

**O Delivery do Caixa que tinha a opção ligada (pergunta ao dono).** A mesma permissão abria para ele, além da aba Pedidos, as
abas Cardápio, Complementos, Entregadores e Entrega e taxas, só para ver, e a aba **Fechamento**, que mostrava números de verdade.
- **A aba Pedidos não muda**: aceitar, escolher o entregador, mandar sair e confirmar dependem do cargo, e não desta permissão.
- O cardápio online ele vê pelo botão "Ver cardápio do cliente".

O que ele **perde**:
1. **Os dois avisos do Fechamento, que não existem em nenhuma outra tela.** O vermelho, com o dinheiro recebido na entrega ("as notas
   só chegam na gaveta quando o entregador volta. Confira com a equipe antes de fechar o caixa, senão o sistema vai acusar falta"), e
   o dos pedidos ainda na rua, com o valor. É para esse aviso que a tela existe (`fechamentoDelivery.js`). A janela de fechar o caixa
   não fala de delivery, e o Relatório não tem o aviso. Quem perde é quem fecha o caixa.
2. **A soma a pagar a cada entregador** (Entregadores, Pagamento). Ele via e não pagava, porque o pagamento já era só da gerência. O que
   ele ainda vê é o entregador e o valor da corrida em cada cartão da aba Pedidos, dos pedidos em andamento e dos
   encerrados que chegaram nas últimas 24 horas. Não vê a soma por entregador, nem o que já foi pago.

Onde estão os números do Fechamento, com a permissão Relatórios (que abre todas as vendas e o Painel) ou a senha de um gerente a cada
visita, e o plano com Relatórios. Medido com as funções das telas, e a aba Vendas na tela aberta, com um pedido entregue de R$ 50 em dinheiro, um na rua de R$ 80 em
dinheiro e um entregue de R$ 40 em Pix:

| Tela | Dinheiro | Total | Na rua |
|---|---|---|---|
| Delivery, Fechamento (o que ele perde) | R$ 50, com o aviso | R$ 90 | R$ 80, com o aviso |
| Relatório, **Vendas**, filtros "Delivery" e "Dinheiro" | R$ 50 | R$ 90, só com o filtro "Delivery" | não mostra |
| Relatório, **Delivery**, operação e formas de pagamento | **R$ 130** | **R$ 170** | "Em andamento: 1", sem o valor |

A aba Delivery do Relatório soma o que ainda está na rua, e por isso dá outro número justamente na hora de fechar o caixa. O número
certo do que já entrou é o da aba Vendas. Sem a permissão nem a senha, ele só tem os cartões da aba Pedidos, um por um.

**A pergunta.** Só é atingido o Caixa de quem ligou a opção; o Caixa de fábrica nunca teve o Fechamento. Antes da rodada 291 o Delivery
inteiro pedia esta permissão, então é provável que quem ligou seja quem faz delivery com o Caixa. A consulta da seção 9 diz quem é.
- **A. O Caixa fica sem o Fechamento**, e a gerência confere o dinheiro do entregador.
- **B. O Fechamento passa a depender do cargo, como a aba Pedidos**, e todo Caixa vê o aviso antes de fechar o caixa. É uma mudança pequena
  em `src/features/delivery/regras/acessoAoDelivery.js`, com os testes e o manual, em rodada do delivery e sem banco, que já deixa o
  caixa ler os pedidos e as vendas. A soma por entregador continua com a gerência. **É a recomendada**: o aviso foi feito para quem
  fecha o caixa. Se a consulta achar alguém, o melhor é a opção B subir antes desta rodada ou junto.

**O Garçom que tinha a opção ligada** via no computador o Delivery só com as abas de configuração, só para ver. O item sai do menu
dele.

## 5. Outras permissões oferecidas a um cargo que o banco nunca aceita (só a lista)
Medido num banco descartável montado com todas as migrations, com uma pessoa ativa de cada cargo. Nada foi mexido.

| Permissão | Cargo | O que o banco faz | O que a pessoa vê |
|---|---|---|---|
| Financeiro | Caixa e Garçom | Não entrega nenhum lançamento nem taxa e recusa criar conta (`lancamentos_all_gerencia`) | O Financeiro vazio, como se não houvesse conta |
| Relatórios | Garçom | Não entrega vendas nem fechamentos (`vendas_all_caixa_up`, `fechamentos_all_caixa_up`). Notas emitidas e comandas canceladas ele lê | Relatório e Painel zerados |
| Estoque | Garçom | Entrega o saldo, e recusa qualquer ajuste, mesmo com a senha de um gerente ("Seu usuário não pode mexer no estoque.") | Vê o estoque e não consegue mexer |
| Frente de Caixa | Garçom | Recusa abrir e fechar o caixa, retirar dinheiro e gravar a venda. Abrir comanda, lançar e transferir funcionam | A venda dele espera alguém do caixa entrar (rodada 212) |
| Configurações | Caixa e Garçom | Recusa toda configuração, menos o endereço da ponte, que o Caixa grava | A tela abre e quase nada salva |
| Configurações | Gerente | Aceita quase tudo. Unidades de medida, usuários, permissões, identidade e configuração fiscal são só do administrador | Já dito na aba Usuários (rodada 280) |
| Jarvas | Caixa e Garçom | Recusa (`jarvas_acesso_cardapio`), e o app não mostra | Nada. A descrição já diz "Vale para gerente e administrador." |

E uma que não faz nada para ninguém: **Transferir comandas** não é lida por nenhuma tela. Ligar ou desligar não muda o sistema.

O conserto de cada uma, se o dono decidir como nesta, é uma linha em `CARGOS_QUE_PODEM_TER`, com o texto da célula conferido
(`SO_DA_GERENCIA` diz "gerente e administrador") e a mesma pergunta da seção 4: o que a pessoa perde.

## 6. Arquivos
Novos:
- `src/constants/cadastroDeProdutosSoDaGestaoGuard.test.js` (o guarda)
- `src/app/cadastroDeProdutosSoDaGestao.test.jsx` (o app inteiro, com as rotas e o menu de verdade)
- `specs/cadastro-de-produtos-so-da-gestao.md`

Alterados:
- `src/constants/roles.js` e `roles.test.js`
- `src/features/configuracoes/desktop/UsuariosTab.jsx`, `UsuariosTab.css` e `UsuariosTab.test.jsx`
- `src/context/SessaoProvider.jsx` (só a abertura da sessão guardada na aba)
- `src/features/manuais/conteudo/equipe.js`, `cardapio.js`, `conteudoParte1.test.js` e `conteudoParte2.test.js`
- `src/context/AppContext.acessoMudado.test.jsx` (seção 8, últimos pontos)

**Fora da lista do território** (aviso ao integrador): `src/context/SessaoProvider.jsx` e `src/context/AppContext.acessoMudado.test.jsx`.
Sem a linha no provedor, sem internet, a tela de produtos continuaria aberta para o Caixa; o teste usava o Cadastro de Produtos do caixa
como exemplo. As rodadas 316 e 317 não mexem nos dois. `conteudoParte1.test.js` muda aqui e na 317, em partes diferentes: a junção com
as duas branches, conferida em 2026-12-29, sai sem conflito.

`src/app/hooks/useSidebar.js`, `src/app/rotas/estabelecimento.jsx`, `src/features/admin/desktop/apoio.jsx` e
`src/pages/mobile/modulos/` foram conferidos e não precisaram mudar. `configuracoes.js` não cita este assunto.

## 7. Critérios de aceite
"Visto falhando" quer dizer rodado antes do código, com a falha pelo motivo do critério.

1. Na tabela por cargo, a linha tem quadrinho só para gerente e administrador; as outras linhas seguem com os quatro. Prova:
   `UsuariosTab.test.jsx`, "na tabela por cargo...". Visto falhando.
2. No "Acesso deste funcionário" do caixa e do garçom a opção não aparece, e as outras dez continuam. No do gerente e do
   administrador aparece e pode ser tirada. Prova: "no cadastro do %s...". Visto falhando para os dois cargos.
3. O caixa com a permissão ligada na matriz e na exceção não vê o item, e `/app/produtos` leva à Frente de Caixa, sem erro e sem
   gravar nada em `users` nem em `role_permissions`; Estoque, Painel e Delivery dele continuam. O garçom vai para o Palm. Prova:
   `cadastroDeProdutosSoDaGestao.test.jsx`. Visto falhando.
4. Quem só tinha essa tela lê "Você ainda não tem acesso a nenhuma tela", e não uma tela em branco. Prova: a mesma. Visto falhando.
5. No celular, o "Mais" do caixa e do garçom não tem o Cardápio, e tem os outros cartões. Prova: a mesma. Visto falhando.
6. Salvar de novo a pessoa que tinha a opção guarda as outras exceções; quem só tinha essa volta a seguir o cargo; mudar outra
   permissão do cargo mantém as demais. Prova: `UsuariosTab.test.jsx`, três testes. Visto falhando.
7. Trocar de gerente para caixa tira a opção, e salvar não leva o ligado. Voltar para gerente antes de salvar devolve. Prova:
   "trocar de gerente para caixa...". Visto falhando.
8. O gerente sem a permissão que vira caixa não a ganha se voltar a gerente. Prova: `roles.test.js` e `UsuariosTab.test.jsx`.
9. Gerente e administrador têm a mesma permissão de antes em todos os casos, e ninguém ganha nenhuma. Prova: a comparação da
   seção 12 e os testes "continua como é".
10. A sessão guardada por uma versão anterior não mostra a tela no F5 nem sem internet, e a do gerente continua mostrando.
    Prova: `cadastroDeProdutosSoDaGestao.test.jsx`. Visto falhando.
11. O caixa e o garçom veem o preço na aba Pedido sem escolher comanda, e têm o "Voltou" na Cozinha do computador. Prova: a mesma.
    Estes já passavam: provam que o outro caminho existe.
12. Quem pode ter a permissão é exatamente quem o banco deixa gravar em `products`, toda tela que oferece permissões pergunta se
    ela serve ao cargo, e todo cálculo da efetiva diz o cargo. Prova: o guarda, visto falhando. Dez versões estragadas do código,
    e os testes reprovaram as dez.
13. Os manuais dizem de quem é o cadastro, o que fazer para a pessoa cuidar do cardápio e por onde o caixa e o garçom veem o preço
    e avisam que voltou. Prova: `conteudoParte1.test.js` e `conteudoParte2.test.js`. Visto falhando.

Do ajuste 1 da revisão:

14. O Caixa que tinha a opção abre o Delivery só com a aba Pedidos, e cada cartão mostra a forma de pagamento, o total, o entregador e o
    valor da corrida. Prova: `cadastroDeProdutosSoDaGestao.test.jsx`, "o Delivery abre só com a aba Pedidos...". Já passava: prova o que a
    seção 4 diz que ele ainda vê. Devolvendo a permissão ao caixa no código, reprova.
15. Com Relatórios, a aba Vendas filtrada por Delivery e Dinheiro soma só o que já foi entregue. Prova: a mesma, "com Relatórios, a aba
    Vendas...". Já passava, pelo mesmo motivo.
16. O manual do cardápio diz que no computador a Cozinha não fica no menu, quem toca em "Voltou" e onde está o atalho. Prova:
    `conteudoParte1.test.js`, "no computador, o manual diz...". Visto falhando.
17. A Cozinha não está no menu do computador, que é o que o manual afirma. Prova: `cadastroDeProdutosSoDaGestao.test.jsx`, no teste do
    "Voltou". Pondo o item de volta no menu, reprova.
18. A seção 4 diz o que o Caixa perde no Delivery, com os números medidos, e leva a pergunta ao dono. Prova: a leitura da seção.

## 8. Casos-limite
- **Tela aberta na hora da publicação:** a versão antiga segue até recarregar, e o banco recusa a gravação como sempre recusou.
- **Outro aparelho com a versão antiga liga a opção:** a versão nova ignora.
- **Caixa promovido a gerente que tinha a exceção guardada:** aparece ligada no formulário, à vista de quem promove, como hoje.
- **Marcar outro acesso com o cargo Caixa no formulário** recalcula a exceção a partir do cargo, e o "não" guardado do gerente sai.
  Já era assim com toda permissão.
- **Matriz não lida:** os quadros continuam travados e o que está salvo continua guardado (rodada 297).
- **Testes que usavam o Cadastro de Produtos do caixa como exemplo:** `montarMapaCargos`, a célula que grava a partir da matriz e o
  aviso de telas mudadas passaram a usar Relatórios ou Estoque, com a mesma conferência. A sonda R1 da rodada 300, que dá todas as
  telas ao caixa, agora espera todas menos esta.
- **Os testes do Delivery com o caixa e a permissão ligada** passam a pessoa pronta à tela, sem o cálculo. Seguem valendo para a
  regra dele, e descrevem uma pessoa que o app não produz mais.

## 9. Ordem segura de publicação
Sem migration e sem ordem com o banco. É só o app.

1. **Antes do merge**, só leitura, em produção. Ela diz se alguém é atingido e a quem fazer a pergunta da seção 4. Vazia quer dizer que
   nada muda para ninguém, e a pergunta não segura o merge. **Ainda não foi rodada**: as frentes não tocam em produção.

```sql
SELECT t.nome AS restaurante, 'cargo inteiro' AS ligada_para, r.role AS quem
  FROM public.role_permissions r
  JOIN public.tenants t ON t.id = r.tenant_id
 WHERE r.role IN ('caixa', 'garcom') AND r.permissions ->> 'produtos' = 'true'
UNION ALL
SELECT t.nome, 'uma pessoa', u.name || ' (' || u.role || ')'
  FROM public.users u
  JOIN public.tenants t ON t.id = u.tenant_id
 WHERE u.active AND u.role IN ('caixa', 'garcom') AND u.permissions ->> 'produtos' = 'true'
 ORDER BY 1, 2, 3;
```

   Conferida num banco descartável: achou o cargo e a pessoa ligados, e deixou de fora o gerente e os desligados.
2. Se achou alguém, a resposta do dono à pergunta da seção 4.
3. Mesclar e publicar.
4. Conferir com um login de Caixa: sem "Cadastro Produtos" no menu, e o Delivery abrindo em Pedidos.

**Para voltar atrás**, desfazer o commit. O que estava ligado no banco continua lá, menos no cargo ou na pessoa que alguém salvou de
novo nesse meio-tempo.

## 10. Resíduos
- **O Fechamento do Delivery para o Caixa** (seção 4): decisão do dono antes do merge, em rodada do delivery.
- **O rodapé do manual do Delivery mente para o Caixa.** `src/features/manuais/regras/telas.js` diz que `/app/delivery` pede a permissão
  de produtos, e a rota abre pelo cargo desde a rodada 291. Medido com `ArtigoDoManual` e um Caixa com Relatórios e a opção ligada: antes,
  "Agora é só abrir a tela e seguir os passos. Ir para Delivery"; agora, "Você ainda não tem acesso à tela Delivery. Peça a quem cuida das
  permissões para liberar esta tela." O Delivery está no menu dele e abre, e não há mais o que liberar. Para o Caixa sem a opção o erro já
  existia; esta rodada o estende a quem tinha. Fora do território. Conserto: `podeAbrirTela("/app/delivery")` responder por
  `acessoAoDelivery(usuario, true).abrirTela`, com `manuaisRotulosGuard.test.js` ajustado, junto da rodada do delivery.
- **O artigo do manual para quem não abre a tela** diz "Peça a quem cuida das permissões para liberar esta tela."
  (`ArtigoDoManual.jsx`, fora do território). Para um Caixa com Relatórios lendo o manual do cardápio, não há mais o que liberar.
  Frase sugerida quando a permissão da tela não serve ao cargo: "A tela Cadastro Produtos é do gerente e do administrador."
- **O manual do Delivery** (`delivery.js`, fora do território) diz que o "Fechamento" pede a permissão e "um desses três cargos".
  Texto na seção 11.
- **As permissões da seção 5.** Financeiro é a pior: mostra ao caixa um financeiro vazio.
- **Comentários de `acessoAoDelivery.js` e `PrivateRoute.jsx`** ainda usam como exemplo o caixa com a permissão de produtos.

## 11. Textos para o integrador
**Guia do Jarvas** (`supabase/functions/_shared/guiaDoSistema.js`): conferido, não diz o contrário. Não precisa mudar nem publicar.

**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`**, Permissões: trocar "Liberar o Cadastro de Produtos para o caixa ou o garçom em
Configurações, Usuários, mostra a tela, mas o banco já não aceitava a mudança e continua não aceitando." por "O Cadastro de Produtos
não é oferecido ao caixa nem ao garçom em Configurações, Usuários (rodada 318), e quem tinha ligado antes deixa de ver a tela. Eles
veem o preço na Frente de Caixa e na aba Pedido do celular." E em "Quem não é da gerência só olha": "Desde a rodada 318 só chega aí
quem perde a gerência com a tela aberta e ainda não foi tirado dela."

**`docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`**: nas duas linhas da tabela de Permissões que dizem "com a permissão de produtos, o caixa
abre...", trocar por "não, e desde a rodada 318 o caixa e o garçom não têm mais a permissão de produtos". Na lista da rodada 291, o
Fechamento passa a ser do gerente e do administrador com a permissão de produtos.

**`src/features/manuais/conteudo/delivery.js`**, dica das abas: "No plano que inclui o delivery, a aba “Pedidos” é do Caixa, do
Gerente e do Administrador. As outras abas são do Gerente e do Administrador que têm a permissão de cadastro de produtos, e abrir e
fechar o delivery também. O Caixa vê quanto do delivery já entrou em “Relatório”, aba “Vendas”, com os filtros “Delivery” e “Dinheiro”.
Pede a permissão “Relatórios” ou a senha de um gerente." Se o dono escolher a opção B da seção 4, o “Fechamento” fica ao lado de
“Pedidos”, do Caixa, do Gerente e do Administrador, e a frase do Relatório sai.

**Notas de atualização:** "Em Configurações, Usuários, o Cadastro de produtos aparece só para o Gerente e o Administrador, que são
quem muda preço e cardápio. O Caixa e o Garçom que tinham essa opção ligada deixam de ver a tela, que não gravava nada para eles.
O preço continua na Frente de Caixa e no celular. O Caixa que tinha a opção deixa de ver também o Fechamento do Delivery: quem confere o
dinheiro que está com o entregador, antes de fechar o caixa, é a gerência." Com a opção B da seção 4 já no ar, a última frase sai.

**Backlog e pendências:** fechar a TD081 e o item 4 de `.full-auto/PENDENCIAS-DO-MATHEUS.md`.

## 12. Segurança
Revisão com as skills `security-review` e `security-audit` (modo guia), sobre o diff desta rodada. Nenhum achado.
- **Ninguém ganha permissão, e gerente e administrador não perdem nenhuma.** A regra nova foi comparada com a da `main` em 441.408
  casos: 12 cargos (os quatro, a plataforma, desconhecidos, vazio e nomes como `constructor` e `__proto__`), as 11 permissões, a
  matriz e a exceção com 8 valores cada, no cálculo direto, na matriz, na tela, na sessão da aba e em salvar e depois promover a
  gerente. Ganhou: ninguém. Perdeu: só o Cadastro de produtos, e só quem não é gerente nem administrador.
- **A tela não é a barreira.** Quem barra é o banco, que não mudou: preço gravado por caixa e garçom ativos deu zero linhas no
  banco descartável. Forjar a sessão da aba mostra uma tela, e não grava.
- **Nenhuma gravação nova.** A tela grava nos mesmos momentos, com um conteúdo menor. O Jarvas confere cargo e permissão no banco
  (20270218) e não muda.
- Não toca em RLS, credencial, arquivo nem dado de outro estabelecimento.

## 13. Por que é intuitivo
A tela de permissões só oferece o que funciona. Onde o quadrinho falta, a linha diz de quem é o acesso, sem precisar passar o
mouse, e no cadastro da pessoa a opção nem aparece. O Caixa e o Garçom deixam de ter no menu uma tela em que nada salvava, e
continuam vendo o preço onde lançam o pedido. Para a pessoa cuidar do cardápio, o manual diz o único passo: mudar o cargo dela.

## 14. Ajuste 1 da revisão
O revisor independente pediu um ponto obrigatório e três menores. Os quatro foram conferidos no código, e os quatro estavam certos.

1. **Obrigatório: o que o Caixa perde no Delivery não estava dito.** Certo. A seção 4 mandava ver o Fechamento na aba Delivery do Relatório,
   que dá outro número com pedido na rua, e não dizia que o aviso some. Medido de novo, com o mesmo resultado (R$ 50 contra R$ 130, R$ 90
   contra R$ 170). A seção 4 diz as duas perdas, corrige o caminho para a aba Vendas, que dá o número certo, troca "Não há outro caminho"
   pelo que ele ainda vê nos cartões, e leva a pergunta ao dono. O código do delivery não mudou: está fora do território e é decisão dele.
   A consulta da seção 9 não foi rodada em produção, que esta frente não toca: fica com o integrador, antes do merge.
2. **Menor: o rodapé do manual do Delivery.** Certo, e fora do território. Registrado na seção 10, com o conserto.
3. **Menor: o "Voltou" de quem só usa o computador.** Certo. O manual do cardápio diz agora que a Cozinha não fica no menu do computador,
   quem toca em "Voltou" e onde está o atalho.
4. **Menor: dois arquivos fora da lista do território.** Certo. Avisado na seção 6, com a junção com as rodadas 316 e 317 conferida.

**Resultado:** 18 de 18 critérios em sim. 50 testes novos, 3 deles deste ajuste. Lint sem erro, build limpo, sem migration.

# C12, a vitrine do estabelecimento bloqueado mostra o cardápio mas não aceita pedido

## 1. Escopo
O estabelecimento com a assinatura inativa (mensalidade vencida além da carência, ou cancelado) deixa de
receber pedido pelo cardápio online. O cardápio continua no ar. O servidor recusa o pedido antes de gravar
qualquer coisa, com um código que a vitrine reconhece (`GMV01`) e um recado neutro, que não fala de
pagamento: "Este estabelecimento não está recebendo pedidos pelo cardápio online agora." O cardápio
público passa a devolver o campo `recebe_pedidos`; com ele falso, a vitrine mostra o recado no topo, troca
o "Aberto agora" por "Pedidos indisponíveis", esconde a barra da sacola e trava o botão do produto, antes
de o cliente montar a sacola. Se o bloqueio cair no meio da compra, a recusa do servidor mostra o mesmo
recado e a vitrine passa a travar o pedido do mesmo jeito.

## 2. Fora de escopo
- Mudar `delivery_tenant_por_slug`, como a varredura sugeria. Pôr a assinatura nele esconderia o cardápio
  inteiro (o slug passaria a não existir), o contrário da decisão do dono, e ele é o ponto único do gate do
  plano (DL30).
- `calcular_taxa_entrega` e `meus_pedidos_delivery` continuam respondendo: só leem, não criam pedido. O
  cliente que já pediu antes do bloqueio continua acompanhando o pedido dele.
- `registrar_feedback_cliente` (a avaliação de um pedido já feito) continua aceitando: não cria pedido nem
  reserva.
- Fechar o pedido já gravado antes do bloqueio. Ele continua onde estava; quando o estabelecimento voltar a
  pagar, aparece para ele.
- Desabilitar o botão "Confirmar pedido" na tela de pagamento depois da recusa. Um segundo toque só mostra
  o mesmo recado; fechar a tela leva ao cardápio já travado.

## 3. Origem e decisões que este item honra
- Rodada 198. Achado C12 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`),
  frente Vitrine, delivery e Console. Confirmado no código antes da correção: `delivery_tenant_por_slug`
  (20260906) só confere `tenant_tem_modulo`, nenhuma migration do delivery chama `assinatura_ativa`, e
  `criar_pedido_delivery` (20270117) é SECURITY DEFINER, então grava sem passar pelas policies RESTRICTIVE
  da 20260720, que é onde mora o bloqueio. Reproduzido no Postgres local: com `assinatura_ativa = false`, o
  visitante recebeu `{"ok": true, "numero": "261217-001", ...}` e ficaram gravados pedido, comanda e
  cliente que ninguém via.
- Decisão do dono (passada nesta rodada): o cardápio online continua visível, mas não aceita pedido, e o
  cliente lê uma mensagem neutra, sem falar de pagamento.
- Decisão 024 e ADR-006: o bloqueio é total. A vitrine era a porta que ficou aberta.
- B-15 (20270118): `assinatura_ativa` continua fechada para visitante e usuário. As duas funções da
  vitrine a chamam como dono.
- Decisão tomada aqui: a migration se chama `20270201_vitrine_respeita_assinatura.sql`, e não 20270132
  como foi pedido. A guarda de nomes (`src/lib/migrationsNomeGuard.test.js`) recusa prefixo que não é data
  de calendário, e a 20270131 é da frente TD030. 20270201 é o próximo prefixo válido.
- Decisão tomada aqui: a recusa vem antes da do horário. O cliente do estabelecimento bloqueado e fechado
  lê o recado de que ele não recebe pedidos, e não a promessa de que os pedidos abrem no horário.
- Decisão tomada aqui: `aberto` continua sendo só o horário, porque a guarda do horário
  (`deliveryHorarioSqlGuard`) cobra `'aberto'` igual a `delivery_aberto_agora`. O sinal da assinatura é o
  campo novo `recebe_pedidos`, e a vitrine combina os dois.
- Decisão tomada aqui: a vitrine reconhece a recusa pelo código `GMV01`, nunca pelo texto, e mostra a sua
  própria cópia do recado. A guarda de SQL cobra que o texto do banco e o da vitrine sejam o mesmo, no molde
  da frase duplicada de `src/features/assinatura/dados/assinatura.js`.
- Decisão tomada aqui: cardápio sem o campo `recebe_pedidos` (frontend novo no ar antes de a migration ser
  aplicada, já que a Vercel publica a cada push na `main`) recebe pedidos como sempre recebeu.
- Decisão tomada aqui: a sacola guardada não é apagada quando o pedido é travado. Se o estabelecimento
  voltar a receber, o cliente não monta tudo de novo.
- `scripts/cenarios-banco/rodar.sh` passa a reaplicar a migration nova no fim, para provar que ela é
  idempotente.

## 4. Arquivos afetados
- `supabase/migrations/20270201_vitrine_respeita_assinatura.sql` (novo): `cardapio_publico` com
  `recebe_pedidos`, `criar_pedido_delivery` com a recusa, as duas com nome, argumentos, retorno, SECURITY
  DEFINER, `search_path` e permissões iguais às últimas definições (20261219 e 20270117), conferência ao
  vivo no banco e aviso ao vigia.
- `src/lib/vitrineRespeitaAssinaturaSqlGuard.test.js` (novo)
- `scripts/cenarios-banco/92-vitrine-estabelecimento-bloqueado.sql` (novo)
- `scripts/cenarios-banco/rodar.sh` (reaplica a 20270201)
- `src/features/delivery/dados/pedido.js` (código e recado da recusa, `recusaSemPedidosOnline`, e
  `mensagemDeErroDoPedido` mostra o recado neutro para o `GMV01`)
- `src/features/delivery/dados/pedido.test.js` (novo)
- `src/features/delivery/delivery.js` (reexporta as duas peças novas)
- `src/pages/delivery/CardapioPage.jsx` (aviso, status "Pedidos indisponíveis", sacola e produto travados,
  e trava depois da recusa do servidor)
- `src/pages/delivery/ProdutoModal.jsx` (rótulo do botão travado vem de quem abre o modal)
- `src/pages/delivery/CardapioPage.semPedidos.test.jsx` (novo)
- `docs/03_REGRAS_DE_NEGOCIO/ASSINATURA.md` e `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (a regra nova)

## 5. Critérios de aceite
1. Com a mensalidade em dia, dentro da carência ou com isenção em dia, o pedido da vitrine entra e grava
   pedido, comanda e cliente como antes. Prova: cenário de banco 92, blocos 1 e 5.
2. Com a mensalidade vencida além da carência, o pedido é recusado com `GMV01` e o recado neutro, e nada é
   gravado. Prova: cenário de banco 92, bloco 2, visto falhando no banco antigo (o pedido entrava).
3. O estabelecimento cancelado também é recusado, mesmo com o vencimento no futuro. Prova: cenário 92,
   bloco 4, visto falhando no banco antigo.
4. O cardápio do estabelecimento bloqueado continua mostrando os produtos, com `recebe_pedidos` falso, e
   `aberto` continua respondendo só pelo horário. Prova: cenário 92, bloco 3, visto falhando no banco
   antigo (sem o campo).
5. A trava é por estabelecimento: com A bloqueado, B continua recebendo. Prova: cenário 92, bloco 6.
6. Bloqueado e fora do horário, o cliente lê o recado de que não recebe pedidos, e o recado não fala de
   pagamento, mensalidade, vencimento, bloqueio nem plano. Prova: cenário 92, bloco 7, e as guardas
   "o recado do banco é o mesmo da vitrine e não fala de pagamento" e o teste de `pedido.test.js`.
7. As duas funções seguem SECURITY DEFINER, com `search_path` fixo, chamáveis pela vitrine sem login, e
   `assinatura_ativa` continua fechada para quem é de fora. Prova: cenário 92, bloco 8, e a guarda "as
   funções mantêm assinatura, dono, search_path e permissões".
8. Toda versão futura de `criar_pedido_delivery` recusa antes de gravar e antes da recusa do horário, com
   `IS NOT TRUE` e o código `GMV01`; toda versão futura de `cardapio_publico` mostra o cardápio com o sinal.
   Prova: guarda de SQL, com as regex provadas nos dois lados (pega a falta da recusa, o `IF NOT`, o código
   trocado, a recusa depois de gravar, a recusa depois da do horário, o sinal fixo em `true` e o cardápio
   escondido).
9. A migration aplica duas vezes sem erro, confere a trava no banco ao vivo e avisa o vigia. Prova:
   reaplicação no fim de `rodar.sh` e a guarda "confere no banco ao vivo e avisa o vigia".
10. Na vitrine com `recebe_pedidos` falso: o cardápio aparece, o recado aparece no topo, o status diz
    "Pedidos indisponíveis", não há "Aberto agora" nem o aviso de horário, a barra da sacola não aparece e o
    botão do produto diz "Pedidos indisponíveis" e não põe nada na sacola. Prova:
    `CardapioPage.semPedidos.test.jsx`, vista falhando antes da correção.
11. Recusa `GMV01` no meio da compra: o cliente lê o mesmo recado, a vitrine passa a travar o pedido e a
    sacola guardada não se perde. Prova: `CardapioPage.semPedidos.test.jsx`, visto falhando antes (o
    cliente lia "Não foi possível enviar o pedido. Tente novamente.").
12. Cardápio sem o campo novo continua recebendo pedidos. Prova: `CardapioPage.semPedidos.test.jsx`.

## 6. Edge cases
- Estabelecimento sem linha em `assinaturas`: `assinatura_ativa` responde verdadeiro (falta de
  configuração não é inadimplência), e a vitrine segue recebendo.
- `assinatura_ativa` que responda nulo: a recusa compara com `IS NOT TRUE` e o sinal com `IS TRUE`, então
  o nulo trava, nos dois lados.
- Bloqueio que cai com o cliente na tela de pagamento: o servidor recusa, o recado aparece no alerta da
  tela, e ao fechar ele encontra o cardápio já travado, com a sacola preservada.
- Estabelecimento que volta a pagar: o próximo carregamento do cardápio traz `recebe_pedidos` verdadeiro e
  a sacola guardada reaparece com a barra.
- Prévia da vitrine aberta pelo dono pelo endereço com `?loja=`: mesma regra, porque lê o mesmo cardápio.
- Pedido que já estava gravado antes do bloqueio: continua visível no "Meus pedidos" do aparelho, porque
  `meus_pedidos_delivery` não mudou.

## Por que a tela é intuitiva
O cliente não chega a montar uma sacola que não vai poder enviar: o recado está no topo do cardápio, o
selo no lugar do "Aberto agora" diz "Pedidos indisponíveis", e o botão do produto diz o mesmo e não reage.
O cardápio continua à vista para quem quer só consultar. O recado é uma frase só, sem jargão e sem expor o
motivo.

## 7. Aprovado sem ressalvas
Os 12 critérios em sim, lint sem erro, suíte verde e cenários de banco verdes.

## Resultado da review (2026-12-17)
12 de 12 critérios em sim. Vistos falhando antes da correção, com os arquivos de produção de volta ao estado
da `main` e a migration fora da pasta: os 19 testes novos, 16 falhando pelo motivo certo (os 3 que passaram
são o de cardápio sem o campo novo e o das recusas que já existiam, que protegem o que não pode mudar, e o
autoteste da regex do sinal, que não depende da migration); no
banco antigo, o cenário 92 falhou nos blocos 1 (sem o sinal), 2, 3, 4, 6 e 7, e a reprodução direta mostrou o
pedido aceito e gravado com `assinatura_ativa = false`. Depois: cenários de banco 179 conferências, 0 falhas
(Postgres 16 local, pasta e porta próprias), com os 18 do cenário 92 e a reaplicação da 20270201;
`npm run lint` sem erro; `npm test` 452 arquivos e 6254 testes, verde.

Para aplicar em produção: a 20270201 é migration nova, aplicada pelo dono. Sem ela, o frontend novo continua
recebendo pedido como hoje (critério 12); a trava só vale com a migration aplicada.

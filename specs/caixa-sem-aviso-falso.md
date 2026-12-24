# Rodada 293: o caixa sem aviso falso

## 1. Escopo
Sete defeitos do QA de 24/12/2026 na Frente de Caixa do computador, na barra lateral e no celular do garçom.
O que muda:

- **g5, comanda em aberto é só do salão.** A barra lateral contava as comandas espelho do delivery
  (`created_by === "delivery"`) junto com as do salão. Um pedido de delivery em andamento aparecia como "1
  comanda em aberto", contava no número ao lado de "Frente de Caixa" e travava o "Fechar Caixa". Agora as três
  coisas usam `comandasDoSalao(pending)`, a mesma regra que a Frente de Caixa já usa.
- **g6, a tela de "Pagamento confirmado!" fica.** Ao receber, a comanda saía da lista de abertas (a venda
  remove a comanda), e o reflexo de "comanda encerrada em outro dispositivo" do `usePdv` lia isso como fechamento
  alheio: voltava para a grade com o aviso "Comanda N foi encerrada em outro dispositivo.", e o troco e o
  "Imprimir comprovante" sumiam. Agora a comanda que este aparelho acabou de cobrar, com sucesso, fica de fora do
  reflexo até a pessoa concluir. A comanda encerrada de fato em outro aparelho continua com o aviso.
- **g18, Sair com itens não lançados pergunta antes.** O Voltar já perguntava ("N itens ainda não foram
  lançados", com "Lançar e sair", "Sair sem lançar" e "Continuar no pedido"), mas o Sair do menu ia direto para o
  login e o carrinho sumia. Agora o Sair faz a mesma pergunta, no computador (o menu ao lado e a gaveta da tela
  estreita) e no celular (aba Pedido).
- **g19, o indicador de internet não promete número.** Sem internet, uma venda só virou "6 pedidos guardados
  para enviar", porque o número que chega ao indicador conta as operações da fila (a comanda nova, os itens, a
  venda, a receita, a baixa de estoque e a comanda apagada). Agora as frases dizem "Sem internet, há pedidos
  guardados para enviar" e "Enviando os pedidos guardados...", sem número.
- **g22 (só a mesa), as chaves 123 e ABC do teclado da mesa** no Lançar pedido do celular tinham 32x24 e
  38x24 px. Agora recebem o toque em 44x44 px, e a pílula continua com a mesma altura.
- **g23, cancelar uma venda fechada termina com "Venda cancelada".** Sem pendência, a janela só voltava para a
  lista, calada. Agora ela diz qual venda saiu, o valor e o que mudou, até o "Entendi". Vale para toda venda,
  inclusive a do delivery, e usa o retorno de `cancelarVenda` como ele é hoje.
- **g25, a venda guarda a mesa da comanda** em `vendas.mesa`. A venda rápida do celular continua sem mesa, de
  propósito.

## 2. Fora de escopo
- O delivery que não tira a comanda espelho da lista local quando termina (`src/features/delivery/**`, da rodada
  291). Com esta rodada, o espelho não conta mais na barra lateral, mas continua na lista do aparelho até a
  próxima leitura.
- A senha com olho do login (rodada 290) e as outras telas da g22.
- Mudar o que `pendenciasDaSessao` e `resumoDaEspera.quantidade` contam: a coordenação da carga
  (`src/app/CoordenacaoDaCarga.jsx`, que não é desta rodada) subtrai um do outro, os testes do contexto cobram "N
  registros guardados esperando...", e o guia de primeiros passos usa `pendenciasDaSessao > 0`.
- Sair da Frente de Caixa por outro item do menu (Relatório, Configurações), que também perde o carrinho. A g18
  é o Sair.
- A saída sozinha por inatividade ou fim de sessão, que não passa pelo Sair.
- O manual do caixa (`src/features/manuais/conteudo/caixa.js`, da rodada 291), que ainda diz que o aviso de
  internet mostra quantos pedidos estão guardados (resíduo para a integração).
- Sem migration: `vendas.mesa` já existe, e `registrar_venda_completa` já grava `p_venda ->> 'mesa'`.
- Backlog, notas de atualização e histórico do loop ficam com a integração.

## 3. Origem e decisões
- Rodada 293. Itens g5, g6, g18, g19, g22, g23 e g25 do QA de 24/12/2026 (frente caixa). Modelos de spec:
  `specs/desconto-com-autorizacao.md`, `specs/sangria-com-autorizacao.md` e `specs/venda-da-fila-nunca-some.md`.
- **g5:** a regra é a que a Frente de Caixa já usa (`comandasDoSalao`, em
  `src/features/delivery/dados/deliveryPedidos.js`), só lida, sem mudar o delivery.
- **g6:** um marcador (`cobradaAqui`, um ref no `usePdv`) guarda o id da comanda cobrada com sucesso, e o reflexo
  de "encerrada em outro dispositivo" não vale para ela. O marcador só nasce no sucesso: quando o pagamento
  daqui falha e a comanda some por outro aparelho, o aviso continua (é ele que evita cobrar duas vezes). O
  `handleBack` (o "Concluir" e toda saída da comanda) limpa o marcador, e a próxima comanda volta a ter o aviso.
  O teste do checkout passou a simular o `removePending` de verdade (tira a comanda da lista), que era o que
  escondia o defeito.
- **g18 no computador:** o layout (`DesktopLayout.jsx`) guarda uma "guarda de saída" que a tela aberta registra
  pelo contexto do `Outlet`. A Frente de Caixa registra a dela enquanto está na tela; com itens no carrinho, ela
  abre a mesma pergunta do Voltar e fica com a saída. As respostas vêm do `usePdv`: "Lançar e sair" espera o
  `handleLancar`, que agora devolve se lançou, e só sai quando gravou; "Sair sem lançar" descarta e sai;
  "Continuar no pedido" fica. Sem carrinho, a guarda devolve falso e o Sair sai como antes. Fora do layout (a
  tela sozinha nos testes), não há guarda e nada muda.
- **g18 no celular:** o carrinho do celular ainda não tem comanda (ela é escolhida no Lançar pedido), então
  "Lançar e sair" abre o lançamento, e o lançamento que dá certo conclui a saída, com o aviso "1 pedido
  enviado. Saindo do sistema." e a saída 2 segundos depois, como no envio das esperas. Sem internet, a regra da
  rodada 281 vale: o pedido foi para a fila do aparelho, que só sobe com alguém no sistema, então o celular não
  sai e diz onde o pedido está. Com pedido em espera, o lançamento entra na lista de esperas (o comportamento de
  sempre) e o "Enviar todos" sem erro conclui a saída. "Sair sem lançar" apaga o carrinho e, com espera, ainda
  faz a pergunta da espera. Fechar o lançamento desiste da saída. A pergunta é um componente novo
  (`SairComCarrinho`), no desenho da pergunta de sair com esperas.
- **g19:** decidido pela frase sem número, uma das duas saídas que o QA deixou. Contar o que a pessoa reconhece
  pediria mudar a contagem que a coordenação da carga e os testes do contexto usam (seção 2).
- **g22:** a chave ganha a largura do alvo (`min-width: var(--tap-min)`) e uma camada invisível (`::before`) de
  44 px de altura, centrada nela. A linha do rótulo passa a ter 44 px, nas duas colunas, para a camada caber sem
  ser cortada pelo corpo da folha (que rola) e sem cobrir a borda de cima da telinha da mesa. A pílula continua
  com 30 px de altura e o mesmo desenho; ficou mais larga (de 76 para 94 px), e as telinhas desceram 4 px.
- **g23:** uma janela, não um aviso passageiro. O aviso passageiro do layout fica atrás das janelas da barra
  lateral (a lista de comandas fechadas está por cima dele), e a janela "Venda cancelada" já existia para o caso
  com pendência. A frase usa o nome que a lista mostra (`fmtComanda`: "Comanda 12", ou o número do pedido na
  venda do delivery) sem "da" nem "do" na frente, porque o nome pode ser qualquer um: "Comanda 12, R$ 6,00. A
  venda saiu do saldo do dia, dos relatórios e do financeiro." É a promessa que a janela de confirmar já fazia.
  Com pendência (a nota a cancelar, o estorno), a janela continua como era.
- **g25:** `mesa: selected.mesa || null` no objeto da venda, em `useFinalizarPagamento`. Texto vazio vira nulo.
- **Vistos falhando antes da correção, pelo motivo certo:**
  - g6: 4 testes do checkout, com "Unable to find an element with the text: Pagamento confirmado!" (inclusive o
    do desconto, que já existia). O da comanda encerrada em outro aparelho passou antes e depois, como controle.
  - g25: os 3 testes, com "expected undefined to be '5'" e "expected undefined to be null" (conferido de novo
    tirando a linha da correção).
  - g5: 3 dos 4 testes (contavam o espelho); o das duas comandas do salão é o controle.
  - g23: os 2 testes, com "Unable to find role=dialog and name Venda cancelada".
  - g19: 4 dos 7 testes do indicador ("Sem internet, 6 pedidos guardados par..." e "Enviando 6 pedidos
    guardados...").
  - g22: 3 dos 4 testes do CSS ("expected '30px' to match" e a camada que não existia); o da altura da pílula é o
    controle. Medido no Chrome, com o `LancarSheet` de verdade e o CSS do projeto, numa tela de 390x844 com
    toque: antes 123 tinha 32x24 (toque 31x23) e ABC 38x24 (toque 37x23), os mesmos números do QA.
  - g18 no computador: 5 dos 7 testes (o Sair chamava o `logout` com o item no carrinho); o "sem nada no
    carrinho" e o "depois de lançar" são controles.
  - g18 no celular: 9 dos 10 testes (o mesmo motivo); o "sem nada no carrinho e sem espera" é o controle.

## 4. Arquivos afetados
- `src/app/hooks/useSidebar.js` (g5: `comandasDoSalao`; g23: `vendaCanceladaOk` e `fraseDaVendaCancelada`)
- `src/components/desktop/sidebar/ConfirmarCancelamentoVenda.jsx` e `.css` (novo) (g23: a janela de sucesso)
- `src/features/pdv/hooks/usePdv.js` (g6: `cobradaAqui`; g18: a guarda de saída, `continuarNoPedido`,
  `sairSemLancar`, `lancarESair`, e o `handleLancar` que devolve se lançou)
- `src/features/pdv/desktop/index.jsx` (g18: lê a guarda do contexto do layout)
- `src/features/pdv/desktop/pdv/ConfirmarVoltar.jsx` (g18: as respostas vêm do `usePdv`)
- `src/pages/desktop/DesktopLayout.jsx` (g18: `registrarGuardaDeSaida` e o `sair`)
- `src/features/pdv/hooks/useFinalizarPagamento.js` (g25)
- `src/components/shared/IndicadorRede.jsx` (g19)
- `src/pages/mobile/sheets/lancamento/lancamento.css` (g22)
- `src/pages/mobile/hooks/useMobilePage.js` (g18 no celular)
- `src/pages/mobile/sheets/lancamento/SairComCarrinho.jsx` e `.css` (novos, g18 no celular)
- `src/pages/MobilePage.jsx` (g18 no celular: um import e o componente na tela; fora da lista do território,
  declarado na entrega)
- Manuais: `src/features/manuais/conteudo/vendas.js` (o Sair pergunta como o Voltar; a janela "Venda
  cancelada" confirma) e `src/features/manuais/conteudo/celular.js` (o Sair com carrinho)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (seção "O caixa sem aviso falso")
- Testes novos: `src/components/desktop/Sidebar.comandasDoSalao.test.jsx`,
  `src/pages/desktop/DesktopLayout.sairComCarrinho.test.jsx`, `src/pages/MobilePage.sairComCarrinho.test.jsx`,
  `src/pages/mobile/sheets/lancamento/lancamento.toque.test.js`. Acrescentados:
  `src/features/pdv/desktop/PDVView.checkout.test.jsx`, `src/features/pdv/hooks/useFinalizarPagamento.test.jsx`,
  `src/components/desktop/Sidebar.test.jsx`, `src/components/shared/IndicadorRede.test.jsx`.

## 5. Critérios de aceite
1. Com só pedidos de delivery em andamento, a barra lateral não mostra "comanda em aberto", não põe número ao
   lado de "Frente de Caixa" e deixa "Fechar Caixa" livre. Prova: `Sidebar.comandasDoSalao.test.jsx`, "só
   pedidos de delivery em andamento".
2. Com uma comanda do salão e dois pedidos de delivery, a barra diz "1 comanda em aberto", o número é 1 e o
   "Fechar Caixa" fica travado pedindo para fechar 1 comanda. Prova: o mesmo arquivo, o teste de 1 do salão e 2
   do delivery.
3. A comanda já fechada não conta no número. Prova: o mesmo arquivo, o teste da comanda fechada.
4. Depois de receber, a tela "Pagamento confirmado!" fica, com o troco e o "Imprimir comprovante", e o aviso de
   outro dispositivo não aparece, com o `removePending` tirando a comanda da lista como no app. Prova:
   `PDVView.checkout.test.jsx`, "dinheiro com troco: a tela de sucesso fica com o troco e o comprovante, sem o
   aviso de outro dispositivo" (R$ 100,00 sobre R$ 68,30 dá R$ 31,70) e o teste de sucesso que já existia.
5. A comanda encerrada de fato em outro aparelho continua com o aviso e a tela volta para a grade. Prova: o
   mesmo arquivo, "a comanda encerrada de fato em outro aparelho continua com o aviso".
6. Depois de cobrar e concluir, a próxima comanda encerrada em outro aparelho também avisa. Prova: o mesmo
   arquivo, "depois de cobrar e concluir, a próxima comanda encerrada em outro aparelho também avisa".
7. No computador, o Sair com item no carrinho não sai e pergunta "1 item ainda não foi lançado", com a comanda
   e as três escolhas. Prova: `DesktopLayout.sairComCarrinho.test.jsx`, "com item no carrinho, pergunta antes".
8. "Continuar no pedido" fica, com o item; o Voltar depois volta para a lista sem tirar do sistema. Prova: o
   mesmo arquivo, "Continuar no pedido não sai e o item continua no carrinho".
9. "Sair sem lançar" sai sem gravar; "Lançar e sair" grava e depois sai; o lançamento que falha não sai e diz
   que nada foi salvo. Prova: o mesmo arquivo, os três testes com esses nomes.
10. Sem carrinho, o Sair sai direto, também depois de lançar e voltar para a lista. Prova: o mesmo arquivo,
    "sem nada no carrinho" e "depois de lançar e voltar para a lista".
11. No celular, o Sair com item no carrinho pergunta antes, com as três escolhas, e "Continuar no pedido" fica
    com o item. Prova: `MobilePage.sairComCarrinho.test.jsx`, os dois primeiros testes.
12. No celular, "Sair sem lançar" sai sem gravar, e com espera ainda faz a pergunta da espera. Prova: o mesmo
    arquivo, os dois testes de "Sair sem lançar".
13. No celular, "Lançar e sair" abre o lançamento, grava (a comanda e os itens) e sai com "1 pedido enviado.
    Saindo do sistema."; fechado o lançamento, não sai, e lançar depois não tira do sistema; com erro, não sai.
    Prova: o mesmo arquivo, os três testes de "Lançar e sair".
14. No celular, sem internet, "Lançar e sair" não sai e diz que o pedido ficou guardado para enviar. Prova: o
    mesmo arquivo, "sem internet, Lançar e sair não sai".
15. No celular, com espera, "Lançar e sair" junta o carrinho às esperas e sai quando todos forem enviados. Prova:
    o mesmo arquivo, o teste com "junta o carrinho às esperas".
16. O indicador de internet não mostra número, sem internet nem enviando. Prova: `IndicadorRede.test.jsx`, "a
    frase não mostra o número de operações da fila" (os dois casos) e os dois testes de frase.
17. As chaves 123 e ABC recebem o toque em 44x44 px sem mudar a altura da pílula. Prova:
    `lancamento.toque.test.js` (as regras do CSS) e a medida no Chrome (seção 3): depois, 123 e ABC com caixa de
    44x24, toque de 44x44 (43x43 pela conta simétrica do QA, que só dá números ímpares), pílula de 94x30, e a
    borda de cima da telinha da mesa recebendo o toque nos mesmos 78 de 82 pontos de antes.
18. Cancelar uma venda sem pendência termina na janela "Venda cancelada", com "Comanda 12, R$ 6,00. A venda saiu
    do saldo do dia, dos relatórios e do financeiro.", sem alerta, e o "Entendi" volta para a lista. Prova:
    `Sidebar.test.jsx`, "sem pendência nenhuma, a janela diz Venda cancelada e o Entendi volta para a lista".
19. A venda do delivery também termina com "Venda cancelada", pelo número do pedido. Prova: o mesmo arquivo, "a
    venda do delivery também termina com Venda cancelada".
20. A venda da comanda com mesa grava a mesa; sem mesa, nula; a venda rápida do celular, nula. Prova:
    `useFinalizarPagamento.test.jsx`, "a venda guarda a mesa da comanda" (até `mapearVendaParaLinhas`).

## 6. Edge cases
- **g6, o pagamento daqui falha e a comanda some por outro aparelho:** o marcador não nasce, e o aviso de outro
  dispositivo aparece, como antes. É o que evita cobrar duas vezes.
- **g6, cobrar e sair por outro caminho** (Voltar, cancelar, trocar de comanda): todo caminho passa pelo
  `handleBack`, que limpa o marcador.
- **g5, espelho do delivery fechado:** já não contava (`status !== "closed"`), e continua não contando.
- **g18 no computador, a comanda em uso por outra pessoa:** "Lançar e sair" não grava (o aviso diz quem está
  usando) e não sai.
- **g18 no computador, Sair no meio de um lançamento:** o carrinho ainda tem os itens, a pergunta aparece e o
  "Lançar e sair" fica travado até o lançamento terminar.
- **g18 no computador, a gaveta do menu na tela estreita:** o Sair fecha a gaveta e pergunta.
- **g18 no computador, outra tela aberta** (Relatório, Clientes): não registra guarda, e o Sair sai direto.
- **g18 no celular, o aviso de caixa fechado:** lá não há como lançar, e o Sair não pergunta pelo carrinho (a
  pergunta da espera continua).
- **g18 no celular, Sair no meio de um envio:** vale a regra de antes, "Os pedidos estão sendo enviados. Espere
  terminar para sair.".
- **g18 no celular, "Lançar e sair" e depois "Deixar em espera" no lançamento:** o pedido vai para a espera, a
  folha fecha e a saída desiste; o próximo Sair faz a pergunta da espera.
- **g19, o aviso da espera da rodada 212** ("N registros guardados esperando a mensalidade...") continua com o
  número, porque diz "registros" e não "pedidos".
- **g22, tela estreita:** a pílula ficou 18 px mais larga, e o rótulo "Mesa" continua numa linha só (`nowrap` e
  reticências), sem empurrar a telinha.
- **g23, venda sem comanda:** a frase usa o código curto da venda (`#` e os 6 últimos caracteres do id), como a
  lista.
- **g23, venda com pendência:** a janela de antes, com os alertas, sem a frase de sucesso.
- **g25, mesa vazia ou só com espaço do lado da comanda:** texto vazio vira nulo; o espaço já sai na abertura da
  comanda.

## 7. Ordem segura de publicação
Sem migration: é só o deploy do app. `vendas.mesa` já existe e `registrar_venda_completa` já grava a mesa que
chega em `p_venda`. A venda que estava na fila do aparelho antes do deploy sobe sem a mesa, como antes. Nada no
banco depende da ordem.

## Resultado do build (2026-12-24)
20 de 20 critérios em sim. Vistos falhando antes da correção, pelo motivo certo (seção 3). No meio do build, o
teste do celular "Lançar e sair" esperava a comanda e os itens numa gravação só; o celular abre a comanda e
grava os itens nela em dois passos, e o teste passou a conferir os dois (o código não mudou por isso). Na
releitura, o aviso de sucesso de sempre marcava o próprio apagar para 3 segundos e apagava antes da hora o aviso
de sem internet do "Lançar e sair", que tem 6; com a saída pedida, o de sucesso não é mais mostrado. O teste do
sem internet confere que o aviso segue na tela aos 4,5 segundos, e falhou com o código de antes.

Testes novos: 35 (4 na barra lateral do delivery, 1 na janela de cancelar, 3 no checkout, 3 na mesa da venda, 3
no indicador, 4 no CSS do teclado da mesa, 7 no Sair do computador e 10 no Sair do celular); 4 testes mudados (o
da janela que fechava sozinha, que descrevia o defeito, os dois de frase do indicador, e o de sucesso do
checkout, que ganhou a conferência do aviso). `npm run lint` sem erro; `npm run build` limpo; sem migration, sem
cenário de banco novo. Nada do delivery foi editado.

`npm test`: na primeira volta, 11333 de 11339, com 6 testes estourando o limite de 5 segundos (o renomear de mil
produtos, as quantidades grandes do delivery, os dois guardas dos manuais e o da fachada do contexto), com a
máquina em carga 35 em 4 núcleos, porque outras rodadas rodavam a suíte ao mesmo tempo. Sozinhos e com mais
tempo, os 6 passam. A suíte inteira de novo, com 30 segundos por teste (`npx vitest run --testTimeout=30000`):
699 de 699 arquivos e 11339 de 11339 testes.

## Resíduos
- **O manual do caixa** (`src/features/manuais/conteudo/caixa.js`, linha 160, da rodada 291) ainda diz "o aviso
  diz quantos estão guardados para enviar". Texto novo sugerido: "Quando já há pedidos esperando, o aviso diz
  “Sem internet, há pedidos guardados para enviar”." Fica com a integração.
- **O delivery não tira a comanda espelho da lista local** quando o pedido termina (rodada 291). A barra lateral
  já não conta o espelho, mas ele fica no aparelho até a próxima leitura.
- **Sair da Frente de Caixa por outro item do menu** também perde o carrinho sem perguntar. A mesma guarda do
  layout pode servir à navegação, se o dono quiser.
- **O aviso passageiro do layout fica atrás das janelas da barra lateral** (camada 300 contra 9000 e 9100). A
  g23 usou janela por isso; outro aviso que precise aparecer por cima delas esbarra no mesmo.
- **O "Pedido enviado com sucesso!" do celular** também aparece quando o pedido foi para a fila sem internet
  (de antes desta rodada; o "Lançar e sair" já diz a frase certa).
- **MobilePage.jsx** recebeu um import e o componente da pergunta. Não está na lista do território desta rodada
  nem na de outra; declarado na entrega.

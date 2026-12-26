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
  38x24 px. Agora recebem o toque em 44x44 px; a pílula continua com a mesma altura, um pouco mais larga, e as
  telinhas da comanda e da mesa descem 14 px.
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
  (`src/app/CoordenacaoDaCarga.jsx`, que não é desta rodada) subtrai um do outro, e o guia de primeiros passos
  usa `pendenciasDaSessao > 0`. O ajuste da revisão tirou o número só da frase (`textoDaEspera`); a contagem
  ficou como era.
- Sair da Frente de Caixa por outro item do menu (Relatório, Configurações), que também perde o carrinho. A g18
  é o Sair.
- A saída sozinha por inatividade ou fim de sessão, que não passa pelo Sair.
- O manual do caixa (`src/features/manuais/conteudo/caixa.js`, da rodada 291), que ainda diz que o aviso de
  internet mostra quantos pedidos estão guardados. Fica fora do território também no ajuste da revisão: a
  integração troca a linha (seção Resíduos).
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
  pelo contexto do `Outlet`. A Frente de Caixa registra a dela enquanto a tela de vender está desenhada (desde o
  ajuste da revisão; com o caixa fechado ou conectando, não registra, e o Sair sai direto); com itens no
  carrinho, ela abre a mesma pergunta do Voltar e fica com a saída. As respostas vêm do `usePdv`: "Lançar e
  sair" espera o lançamento e só sai quando ele foi gravado no banco (sem internet, não sai e avisa, como o
  celular); "Sair sem lançar" descarta e sai; "Continuar no pedido" fica. Sem carrinho, a guarda devolve falso e
  o Sair sai como antes. Fora do layout (a tela sozinha nos testes), não há guarda e nada muda.
- **g18 no celular:** o carrinho do celular ainda não tem comanda (ela é escolhida no Lançar pedido), então
  "Lançar e sair" abre o lançamento, e o lançamento que dá certo conclui a saída, com o aviso "1 pedido
  enviado. Saindo do sistema." e a saída 2 segundos depois, como no envio das esperas. Sem internet, a regra da
  rodada 281 vale: o pedido foi para a fila do aparelho, que só sobe com alguém no sistema, então o celular não
  sai e diz onde o pedido está. Com pedido em espera, o lançamento entra na lista de esperas (o comportamento de
  sempre) e o "Enviar todos" sem erro conclui a saída. "Sair sem lançar" apaga o carrinho e, com espera, ainda
  faz a pergunta da espera. Fechar o lançamento desiste da saída. A pergunta é um componente novo
  (`SairComCarrinho`), no desenho da pergunta de sair com esperas.
- **g19:** decidido pela frase sem número, uma das duas saídas que o QA deixou. Contar o que a pessoa reconhece
  pediria mudar a contagem que a coordenação da carga usa (seção 2). O ajuste da revisão estendeu a decisão ao
  aviso do que espera na fila (`textoDaEspera`).
- **g22:** a chave ganha a largura do alvo (`min-width: var(--tap-min)`) e uma camada invisível (`::before`) de
  44 px de altura, centrada nela. A linha do rótulo passa a ter 44 px, nas duas colunas, para a camada caber sem
  ser cortada pelo corpo da folha (que rola) e sem cobrir a borda de cima da telinha da mesa. A pílula continua
  com 30 px de altura; ficou mais larga (de 76 para 94 px nesta medida, de 71 para 92 na da revisão, com outra
  fonte), e as telinhas desceram 14 px, a diferença da linha do rótulo (de 30 para 44 px). O texto da entrega
  dizia 4 px; o ajuste da revisão corrigiu com a medida (seção "Ajuste da revisão").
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
  `sairSemLancar`, `lancarESair`, e o `handleLancar` que devolve se lançou; no ajuste da revisão,
  `ligarGuardaDeSaida`, `lancar`, `depoisDeLancar` e `gravarComandaVirtual`; no segundo ajuste,
  `lancamentoEmAndamento`, `saidaAoLancar` e o aviso `ESPERE_O_LANCAMENTO`; no ajuste da revisão do segundo
  ajuste, o aviso `ESPERE_PARA_VOLTAR` no `pedirVoltar`, `sairRecusadoNoLancamento` e o `handleLancar` que
  fecha a pergunta ao começar)
- `src/features/pdv/desktop/index.jsx` (g18: lê a guarda do contexto do layout; no ajuste, liga a guarda só com
  a tela de vender desenhada)
- `src/features/pdv/desktop/pdv/ConfirmarVoltar.jsx` (g18: as respostas vêm do `usePdv`; no segundo ajuste, o
  "Sair sem lançar" também travado no meio de um lançamento; no ajuste da revisão do segundo ajuste, só o
  comentário, porque a pergunta não aparece mais no meio de um lançamento e a trava ficou como garantia)
- `src/pages/desktop/DesktopLayout.jsx` (g18: `registrarGuardaDeSaida` e o `sair`)
- `src/features/pdv/hooks/useFinalizarPagamento.js` (g25)
- `src/components/shared/IndicadorRede.jsx` (g19) e, no ajuste, `src/features/caixa/regras/esperaDaFila.js`
  (`textoDaEspera` sem número)
- `src/pages/mobile/sheets/lancamento/lancamento.css` (g22)
- `src/pages/mobile/hooks/useMobilePage.js` (g18 no celular)
- `src/pages/mobile/sheets/lancamento/SairComCarrinho.jsx` e `.css` (novos, g18 no celular)
- `src/pages/MobilePage.jsx` (g18 no celular: um import e o componente na tela). Fora da lista do território
  da construção, declarado na entrega; o território do ajuste o inclui (só a pergunta de sair com carrinho), e
  nenhuma das branches das rodadas 290 a 296 mexe nele (conferido com `git diff --name-only`).
- Manuais: `src/features/manuais/conteudo/vendas.js` (o Sair pergunta como o Voltar; a janela "Venda
  cancelada" confirma) e `src/features/manuais/conteudo/celular.js` (o Sair com carrinho)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (seção "O caixa sem aviso falso")
- Testes novos: `src/components/desktop/Sidebar.comandasDoSalao.test.jsx`,
  `src/pages/desktop/DesktopLayout.sairComCarrinho.test.jsx`, `src/pages/MobilePage.sairComCarrinho.test.jsx`,
  `src/pages/mobile/sheets/lancamento/lancamento.toque.test.js`. Acrescentados:
  `src/features/pdv/desktop/PDVView.checkout.test.jsx`, `src/features/pdv/hooks/useFinalizarPagamento.test.jsx`,
  `src/components/desktop/Sidebar.test.jsx`, `src/components/shared/IndicadorRede.test.jsx`. No ajuste:
  `src/features/caixa/regras/esperaDaFila.test.js`, `src/features/pdv/desktop/PDVView.janelas.test.jsx` e
  `src/context/AppContext.vendaDaFilaNuncaSome.test.jsx` (só as frases do aviso da espera, que agora também
  conferem a quantidade em `esperaDaFila`; nenhuma outra rodada em curso mexe nesse arquivo).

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
17. As chaves 123 e ABC recebem o toque em 44x44 px sem mudar a altura da pílula, que fica um pouco mais larga,
    e as telinhas descem 14 px (corrigido no ajuste da revisão; a entrega dizia 4). Prova:
    `lancamento.toque.test.js` (as regras do CSS) e a medida no Chrome (seção 3): depois, 123 e ABC com caixa de
    44x24, toque de 44x44 (43x43 pela conta simétrica do QA, que só dá números ímpares), pílula de 94x30, e a
    borda de cima da telinha da mesa recebendo o toque nos mesmos 78 de 82 pontos de antes. A descida de 14 px
    está medida no critério 29.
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
- **g18 no computador, Sair no meio de um lançamento** (o botão "Lançar pedido" ou o "Lançar e sair"): desde o
  segundo ajuste da revisão, o Sair não sai nem pergunta, e o aviso diz "O pedido está sendo lançado. Espere
  terminar para sair.", a regra do celular no meio de um envio (rodada 281). Na tela de vender, nenhuma
  escolha tira do sistema antes de o lançamento voltar (fora dela, o Sair sai na hora: ver o caso da tela de
  vender que sai no meio do "Lançar e sair" e os Resíduos). Do "Lançar pedido", a saída não fica guardada:
  terminado o lançamento, o Sair seguinte decide com o carrinho de então (vazio, sai; com o item, porque
  falhou, pergunta com as escolhas liberadas). Sem internet, se o pedido desse lançamento foi para a fila, o
  fim dele mostra o aviso fixo do pedido guardado, e não "Pedido lançado!" (ajuste da revisão do segundo
  ajuste). Do "Lançar e sair", a saída já pedida segue o caminho dele: gravado no banco, sai, uma vez só; na
  fila, não sai e avisa; falhou, não sai. (No ajuste anterior, o Sair abria a pergunta com o "Lançar e sair"
  travado e o "Sair sem lançar" ativo, que tirava do sistema com o envio ainda em andamento.)
- **g18 no computador, Voltar no meio de um lançamento** (do "Lançar pedido" ou do "Lançar e sair"): desde o
  ajuste da revisão do segundo ajuste, a regra do Sair. A pergunta não abre, e o aviso diz "O pedido está
  sendo lançado. Espere terminar para voltar.". Gravado o pedido, a tela volta para a lista sozinha (com
  "Pedido lançado!", ou, do "Lançar e sair" do Sair, com a saída pedida, uma vez só); falhou, o item fica e o
  aviso diz que nada foi salvo. (No segundo ajuste, a pergunta abria com "1 item ainda não foi lançado" e "Se
  você sair agora sem lançar, eles somem do pedido.", com as duas saídas travadas: uma frase falsa.)
- **g18 no computador, a pergunta aberta e o "Lançar pedido" alcançado por trás dela** (o teclado chega no
  botão atrás da janela): a pergunta fecha quando o lançamento começa, e ninguém sai do sistema; a saída do
  Sair que a tinha aberto desiste, porque o "Lançar pedido" nunca tira do sistema.
- **g18 no computador, o caixa fechado ou a tela conectando ao caixa** (ajuste da revisão, A-1): não há como
  lançar, e o Sair sai direto, como no celular. A pergunta que estava aberta quando o caixa fechou sai junto e
  não volta sozinha quando ele reabre; o item continua no carrinho, e o Sair seguinte pergunta de novo.
- **g18 no computador, o carrinho esvazia com a pergunta aberta** (a comanda encerrada em outro aparelho, ou a
  trava pega por outro): a pergunta fecha, o aviso da tela diz o que houve, e ninguém sai do sistema.
- **g18 no computador, o Sair tocado de novo enquanto o "Lançar e sair" grava:** a pergunta não reabre; o
  aviso pede para esperar, e a saída acontece uma vez só, quando o lançamento volta gravado (corrigido no
  segundo ajuste da revisão: antes a pergunta reabria com o "Sair sem lançar" ativo, que saía na hora, e o
  "Lançar e sair" saía de novo na volta).
- **g18 no computador, a tela de vender sai no meio do "Lançar e sair"** (o caixa fecha, a tela volta a conectar
  ao caixa, ou outra tela do menu): a saída pedida desiste, como a pergunta aberta no A-1. Se a pessoa toca o
  Sair ali, sai na hora, e o lançamento que volta depois não tira do sistema de novo (nem quem entrou depois
  neste computador). Se não toca, o lançamento volta e ninguém sai: ela continua no sistema e toca o Sair de
  novo. O lançamento em si continua e grava (ver Resíduos).
- **g18 no computador, a gaveta do menu na tela estreita:** o Sair fecha a gaveta e pergunta.
- **g18 no computador, outra tela aberta** (Relatório, Clientes): não registra guarda, e o Sair sai direto.
- **g18 no celular, o aviso de caixa fechado:** lá não há como lançar, e o Sair não pergunta pelo carrinho (a
  pergunta da espera continua).
- **g18 no celular, Sair no meio de um envio:** vale a regra de antes, "Os pedidos estão sendo enviados. Espere
  terminar para sair.".
- **g18 no celular, "Lançar e sair" e depois "Deixar em espera" no lançamento:** o pedido vai para a espera, a
  folha fecha e a saída desiste; o próximo Sair faz a pergunta da espera.
- **g19, o aviso da espera da rodada 212:** desde o ajuste da revisão, também sem número ("Há registros
  guardados esperando a mensalidade ser regularizada"). Antes dizia "N registros guardados", e N contava
  operações da fila, não o que a pessoa fez.
- **g22, tela estreita:** a pílula ficou 18 px mais larga (21 na medida da revisão, com outra fonte), e o rótulo
  "Mesa" continua numa linha só (`nowrap` e reticências), sem empurrar a telinha. Num celular de 360x640, o
  "Lançar pedido" já ficava abaixo da dobra antes desta rodada (o corpo da folha rola) e agora fica 14 px mais
  abaixo (critério 29 e Resíduos).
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

## Ajuste da revisão (2026-12-24)
A revisão adversarial deixou 6 pontos menores, e a de segurança confirmou 2 (A-1, média, e A-2, baixa). Cada um
foi conferido no código antes de mexer. Os 8 foram tratados; o 4 (o manual do caixa) é de outra rodada e fica
com a integração.

1. **A pergunta do Sair ficava aberta com 0 itens depois de um lançamento em andamento** (`usePdv.js`).
   Confirmado: o `handleLancar` esvaziava o carrinho e não fechava a pergunta, e o "Lançar e sair" com o carrinho
   vazio fechava a janela sem sair. Agora o lançamento (`lancar`) devolve se gravou e se foi para a fila, e quem
   chama decide o depois (`depoisDeLancar`): o botão "Lançar pedido" fecha a pergunta aberta no meio dele e segue
   com a saída pedida; o "Lançar e sair" também. E a pergunta nunca fica aberta com o carrinho vazio: um efeito a
   fecha quando o carrinho esvazia por outro motivo (a comanda encerrada em outro aparelho), sem sair. (Mudou
   depois: no segundo ajuste, o "Lançar pedido" deixou de sair do sistema; no ajuste da revisão do segundo
   ajuste, a pergunta não abre mais no meio de um lançamento, e a que estava aberta fecha quando ele começa.)
2. **O spec dizia que as telinhas desceram 4 px** (g22). Confirmado: a linha do rótulo foi de 30 para 44 px, e
   as telinhas descem 14 px. Medido de novo no Chrome sem tela (`google-chrome --headless=new`, o `LancarSheet`
   de verdade desenhado com `renderToStaticMarkup`, o CSS do projeto antes e depois, numa moldura do tamanho do
   celular): em 390x844 e em 360x640, a telinha fica 113 px abaixo do topo da folha antes e 127 depois; a pílula
   vai de 76x30 para 94x30, as chaves de 32x24 e 38x24 para 44x24. O PDV.md trocou "sem mudar o desenho da
   pílula" por "com a mesma altura da pílula, um pouco mais larga".
3. **O aviso do que espera na fila ainda mostrava o número de operações** (`esperaDaFila.js`, `textoDaEspera`).
   Confirmado. Agora: "Há registros guardados esperando a mensalidade ser regularizada", "... esperando o caixa,
   o gerente ou o admin entrar neste aparelho" e "... esperando alguém deste estabelecimento entrar de novo neste
   aparelho". A contagem (`resumoDaEspera.quantidade`) ficou, porque a coordenação da carga a usa; os testes do
   contexto passaram a conferir a quantidade direto em `esperaDaFila`, para não perder a prova de quantas
   operações esperam.
4. **O manual do caixa contradiz a tela** (`src/features/manuais/conteudo/caixa.js`, linha 160). Confirmado, e
   fora do território (rodada 291). Fica com a integração, com o texto sugerido nos Resíduos.
5. **"Lançar e sair" sem internet diferente no computador e no celular.** Confirmado. Decidido pela regra da
   rodada 281 nos dois: o pedido na fila do aparelho só sobe com alguém no sistema (`useDrenoFilaOffline` exige
   `currentUser`), e o login sem internet não passa, então o computador que sai deixaria a cozinha e o garçom
   sem o pedido até alguém entrar de novo nele. Igual ao ponto 8.
6. **MobilePage.jsx fora da lista do território, e o "também quando o pagamento daqui falha" sem teste.** O
   território deste ajuste inclui o `MobilePage.jsx` (só a pergunta de sair com carrinho), e nenhuma das branches
   das rodadas 290 a 296 mexe nele: a exceção fica registrada para a integração (seção 4). O caso ganhou teste no
   `PDVView.checkout.test.jsx`.
7. **A-1: com o caixa fechado e item no carrinho, o Sair do computador não fazia nada, e a pergunta aparecia
   sozinha quando o caixa reabria.** Confirmado: a guarda ficava registrada desde a montagem da tela, mas a
   pergunta só é desenhada na tela de vender. Agora a `PDVView` liga a guarda (`ligarGuardaDeSaida`) só com a
   tela de vender desenhada, com a mesma conta que escolhe o que desenhar (`!esperandoCaixa && !caixaFechado`).
   Fora dela o Sair sai direto, como o celular no aviso de caixa fechado, e ao soltar a guarda a pergunta aberta
   fecha. Não foi pelo outro caminho da revisão (desenhar a pergunta também com o caixa fechado), porque aí o
   "Lançar e sair" gravaria com o caixa fechado.
8. **A-2: no computador, sem internet, o "Lançar e sair" saía com o pedido só na fila do aparelho.** Confirmado:
   o `updatePending` devolve `{ error: null, offline: true }` e o lançamento contava como gravado. Agora o
   `lancar` olha o `offline` do `updatePending` e do `addPending` da comanda aberta agora
   (`gravarComandaVirtual`). Na fila, a tela não sai, e o aviso fixo (até o "Entendi") é o mesmo do celular:
   "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no
   sistema até lá." O "Pedido lançado!" não aparece junto. O Sair seguinte, com o carrinho já vazio, sai como
   antes (seção Resíduos).

Na releitura, a primeira versão do `lancarESair` tirava o "Pedido lançado!" do "Lançar e sair" do Voltar (que
só volta para a lista). O teste do Voltar em `PDVView.janelas.test.jsx` ganhou a conferência do aviso, falhou com
essa versão ("Unable to find an element with the text: /Pedido lançado!/") e passou com o `depoisDeLancar`, que
mostra o aviso quando não há saída do sistema pedida.

### Critérios novos
21. Com o caixa fechado, ou a tela conectando ao caixa, e item no carrinho, o Sair do computador sai direto, sem
    pergunta. Prova: `DesktopLayout.sairComCarrinho.test.jsx`, "o caixa fecha com item no carrinho: o Sair sai
    direto, sem pergunta" e "a tela volta a conectar ao caixa com item no carrinho: ...".
22. A pergunta não aparece sozinha quando o caixa reabre: nem a do Sair tocado com o caixa fechado, nem a que
    estava aberta quando ele fechou; de volta à venda, o item continua e o Sair pergunta de novo. Prova: o mesmo
    arquivo, "o Sair tocado com o caixa fechado não deixa pergunta para quando o caixa reabrir" e "a pergunta
    aberta sai quando o caixa fecha e não volta sozinha quando ele reabre".
23. (Corrigido no segundo ajuste e no ajuste da revisão do segundo ajuste.) O Sair no meio de um lançamento
    não sai nem pergunta, e o aviso pede para esperar; terminado, o Sair seguinte sai direto, ou, com falha,
    pergunta com o item e as escolhas liberadas. O Voltar no meio de um lançamento segue a mesma regra
    (critério 35). Prova: o mesmo arquivo, "o Sair no meio do Lançar pedido não pergunta nem sai: ..." e "o
    lançamento que falha: o item fica, e o Sair seguinte pergunta com as escolhas liberadas".
24. (Corrigido no segundo ajuste.) O Sair tocado de novo enquanto o "Lançar e sair" grava não reabre a pergunta
    nem oferece saída, e a saída acontece uma vez só, na volta do lançamento. Prova: o mesmo arquivo, "Lançar e
    sair e depois o Sair: nenhuma escolha de sair aparece, e a saída acontece uma vez só quando o lançamento
    volta".
25. A pergunta aberta fecha quando o carrinho esvazia por outro aparelho, com o aviso, sem sair. Prova: o mesmo
    arquivo, "a comanda encerrada em outro aparelho com a pergunta aberta: ...".
26. No computador, sem internet, o "Lançar e sair" não sai e o aviso diz que o pedido ficou guardado e para
    continuar no sistema, sem o "Pedido lançado!"; vale para a comanda aberta agora, que foi para a fila, e para o
    "Lançar e sair" com o Sair tocado no meio (corrigido no segundo ajuste: o Sair no meio do "Lançar pedido" não
    guarda mais saída nenhuma; o aviso do pedido guardado nesse caso é o critério 37). Prova: o mesmo arquivo,
    "o pedido foi para a fila do computador: ...", "a comanda aberta agora, que foi para a fila, também segura a
    saída" e "sem internet, o Lançar e sair com o Sair tocado no meio: ...".
27. O aviso do que espera na fila não mostra número, nos três motivos. Prova: `esperaDaFila.test.js`, "o texto do
    aviso diz o que espera e por quê, sem o número de operações da fila", e os 6 testes de
    `AppContext.vendaDaFilaNuncaSome.test.jsx` que leem o indicador (com a quantidade conferida em
    `esperaDaFila`).
28. O pagamento daqui que falha, com a comanda encerrada em outro aparelho, avisa e volta para a grade. Prova:
    `PDVView.checkout.test.jsx`, "o pagamento daqui falha e outro aparelho encerra a comanda: ...".
29. As telinhas do Lançar pedido descem 14 px com o g22, e a pílula fica com 94x30. Prova: a medida no Chrome
    (ponto 2 acima). Em 390x844 o "Lançar pedido" segue à vista (fundo em 771 de 844, antes 766); em 360x640 ele já
    ficava abaixo da dobra antes desta rodada (topo em 680 de 640) e agora fica em 694, com o corpo da folha
    rolando nos dois casos.
30. O "Lançar e sair" do Voltar continua com o "Pedido lançado!". Prova: `PDVView.janelas.test.jsx`, "Lançar e
    sair grava os itens antes de voltar".

### Vistos falhando antes da correção, pelo motivo certo
- Sair do computador: 11 dos 12 testes novos de `DesktopLayout.sairComCarrinho.test.jsx`, com o código da
  rodada de volta (o `usePdv.js` e o `index.jsx` guardados à parte): os do caixa fechado com "expected vi.fn() to
  be called 1 times, but got 0 times" (o Sair mudo) e a pergunta que reaparecia ("expected <div> to be null"); os
  do lançamento em andamento e da comanda encerrada, com a pergunta que ficava aberta; os de sem internet com
  "expected vi.fn() to not be called at all, but actually been called 1 times" (o logout). O "lançamento que
  falha" passou antes e depois, como controle.
- Aviso da espera: os 2 testes de `esperaDaFila.test.js` (Received: "2 registros guardados esperando...") e os
  6 de `AppContext.vendaDaFilaNuncaSome.test.jsx` (o texto com número).
- Pagamento que falha (critério 28): é cobertura do que o código já fazia; passou antes e depois, e falhou ao
  mudar a marca `cobradaAqui` para antes do pagamento ("expected vi.fn() to be called with arguments"), o que
  mostra que o teste segura a regra.
- "Pedido lançado!" do Voltar (critério 30): falhou com a primeira versão do ajuste, como dito acima.

### Resultado do ajuste
30 de 30 critérios em sim. Testes novos: 13 (12 no Sair do computador e 1 no checkout); mudados: 2 em
`esperaDaFila.test.js`, 6 em `AppContext.vendaDaFilaNuncaSome.test.jsx`, 1 em `PDVView.janelas.test.jsx`, e a
frase de exemplo do `IndicadorRede.test.jsx`. `npm run lint` sem erro; `npm test` com 699 de 699 arquivos e 11352
de 11352 testes, na primeira volta; `npm run build` limpo. Sem migration e sem banco.

## Segundo ajuste da revisão (2026-12-24)
A revisão independente do ajuste deixou 1 ponto obrigatório (importante) e 1 menor. Os dois foram conferidos no
código e reproduzidos em teste antes de mexer, e os dois foram corrigidos.

1. **O logout do "Lançar e sair" ficava guardado e rodava de novo depois que a pessoa já tinha saído**
   (`usePdv.js`, importante). Confirmado. O `lancarESair` guardava a saída numa variável antes de esperar o
   lançamento e, na volta, chamava `depoisDeLancar(fecharPerguntaDeSair() ?? sair, naFila)`. A saída que o
   layout passa é o `logout` estável da sessão (`useFuncaoEstavel`), que sempre tira quem está no sistema
   agora. Reproduzido com o `updatePending` segurado nos três caminhos da revisão: "Lançar e sair", Sair e
   "Sair sem lançar" (S2); "Lançar e sair", outra tela do menu e Sair (S8); "Lançar e sair", a tela conectando
   ao caixa e Sair (S5, aberto pelo A-1). Nos dois últimos, o teste novo deu "expected vi.fn() to be called 1
   times, but got 2 times". Correção, pelo caminho que a revisão sugeriu: a saída pedida vai para um ref
   (`saidaAoLancar`), marcado com o pedido daquele toque. A limpeza do `ligarGuardaDeSaida` (a tela de vender
   saiu, ou a Frente de Caixa desmontou) e o `sairSemLancar` o apagam; na volta do lançamento, a saída só
   acontece se o ref ainda guarda aquele mesmo pedido, e quem a usa o apaga. Conferir o usuário de agora não
   bastaria: a mesma pessoa que entra de novo seria tirada outra vez, e o `logout` é a mesma função para todo
   Sair, então comparar a função também não separa um pedido do outro. Com a tela de vender fora, a saída
   pedida desiste, como a pergunta aberta no A-1: o lançamento que volta não tira ninguém do sistema, e a
   pessoa que não tocou o Sair continua no sistema e toca de novo.
2. **O "Sair sem lançar" ativo no meio de um lançamento** (`ConfirmarVoltar.jsx`, menor). Confirmado: o Sair
   tocado durante o "Lançar pedido" abria a pergunta com só o "Lançar e sair" travado, e o "Sair sem lançar"
   tirava do sistema com o envio ainda em andamento; sem internet, o pedido caía na fila do aparelho sem
   ninguém no sistema e sem aviso. Dos dois caminhos da revisão, foi o do celular (rodada 281, ajuste 2 da
   revisão, `useMobilePage.pedirSair`): no meio de um lançamento, a guarda do Sair não abre a pergunta e avisa
   "O pedido está sendo lançado. Espere terminar para sair." O lançamento em andamento é lido num ref
   (`lancamentoEmAndamento`), ligado e desligado pelo próprio `lancar`, porque o estado `salvando` só chega à
   guarda no próximo desenho. Isso também fecha o S2 do ponto 1: o Sair de novo no meio do "Lançar e sair" não
   oferece mais saída nenhuma. E a pergunta do Voltar, aberta no meio de um lançamento, trava também o "Sair
   sem lançar" (a frase "eles somem do pedido" não é verdade com o pedido já indo para a cozinha, que o
   imprimiria mesmo assim); só o "Continuar no pedido" fica livre, e a pergunta fecha quando o lançamento
   termina. Por que não o outro caminho (só travar o botão e manter a pergunta aberta): a pergunta mostraria
   "Se você sair agora sem lançar, eles somem do pedido" com as duas saídas travadas, uma frase falsa na tela,
   e o computador ficaria diferente do celular para a mesma situação. (O Voltar ficou com essa frase falsa;
   corrigido no ajuste da revisão do segundo ajuste, ponto 1: o Voltar também não abre a pergunta.)

Com isso, o botão "Lançar pedido" não sai mais do sistema em caso nenhum (`handleLancar`): quem sai depois de
lançar é só o "Lançar e sair". O critério 23, o 24, o 26 e os casos de borda do Sair no meio de um lançamento
foram corrigidos acima (o 24 e o caso "a pergunta reabre, travada" descreviam o defeito).

### Critérios novos
31. "Lançar e sair", depois outra tela do menu e o Sair: a pessoa sai uma vez, e o lançamento que volta não tira
    do sistema de novo. Prova: `DesktopLayout.sairComCarrinho.test.jsx`, "Lançar e sair, depois outra tela do menu
    e o Sair: a saída acontece uma vez só".
32. "Lançar e sair", depois a tela conectando ao caixa e o Sair: a pessoa sai uma vez, e o lançamento que volta
    não tira do sistema de novo. Prova: o mesmo arquivo, "Lançar e sair, depois a tela conectando ao caixa e o
    Sair: ...".
33. A tela de vender sai no meio do "Lançar e sair" (o caixa fecha) e ninguém toca o Sair: o lançamento volta e
    ninguém sai do sistema. Prova: o mesmo arquivo, "a tela de vender sai no meio do Lançar e sair: ...".
34. (Corrigido no ajuste da revisão do segundo ajuste.) Na tela de vender, nenhuma escolha tira do sistema
    antes de o lançamento voltar: o Sair e o Voltar no meio do "Lançar pedido" e no meio do "Lançar e sair"
    mostram o aviso de esperar e não abrem a pergunta. Fora da tela de vender, o Sair sai na hora (critério 38 e
    Resíduos). Prova: os critérios 23, 24, 26 e 35.

### Vistos falhando antes da correção, pelo motivo certo
Com o `usePdv.js` e o `ConfirmarVoltar.jsx` do ajuste anterior (2e70c099), 7 dos testes novos ou reescritos de
`DesktopLayout.sairComCarrinho.test.jsx` falharam:
- "Lançar e sair, depois outra tela do menu e o Sair" e "Lançar e sair, depois a tela conectando ao caixa e o
  Sair": "expected vi.fn() to be called 1 times, but got 2 times" (o logout duplicado, ponto 1).
- "a tela de vender sai no meio do Lançar e sair": "expected vi.fn() to not be called at all, but actually been
  called 1 times" (a saída guardada que rodava sem a tela de vender).
- "o Sair no meio do Lançar pedido não pergunta nem sai", "Lançar e sair e depois o Sair" e "sem internet, o
  Lançar e sair com o Sair tocado no meio": "expected <div> to be null" (a pergunta reaberta no meio do
  lançamento, com a saída oferecida).
- "o Voltar no meio do lançamento": "Received element is not disabled" (o "Sair sem lançar").
O "lançamento que falha: o item fica, e o Sair seguinte pergunta com as escolhas liberadas" passou antes e
depois, como controle (com o código anterior, a pergunta já estava aberta quando o Sair foi tocado de novo).

### Resultado do segundo ajuste
34 de 34 critérios em sim (o 23, o 24 e o 26 corrigidos). Testes novos: 4 (o S8, o S5, a saída que desiste e o
Lançar e sair com o Sair no meio, este no lugar do teste do Sair no meio do lançamento sem internet, que saiu);
reescritos: 4 (o Sair no meio do "Lançar pedido", o lançamento que falha, o Voltar no meio do lançamento e o Sair
de novo no meio do "Lançar e sair", que descrevia o defeito). O arquivo vai de 19 para 22 testes. `npm run lint`
sem erro; `npm run build` limpo; sem migration e sem banco. `npm test`: na primeira volta, 698 de 699 arquivos e
11354 de 11355 testes, com o guarda dos rótulos dos manuais (`manuaisRotulosGuard.test.js`, que este ajuste não
toca) estourando o limite de 5 segundos, com a máquina em carga 11 a 14 por outras rodadas; sozinho, ele passa,
9 de 9.

## Ajuste da revisão do segundo ajuste (2026-12-24)
A revisão independente do segundo ajuste deixou 3 pontos menores. Os três foram conferidos no código e
reproduzidos em teste antes de mexer, e os três foram corrigidos, pela orientação do integrador. O manual do
caixa (`src/features/manuais/conteudo/caixa.js`, linha 160) continua com a integração.

1. **O Voltar no meio de um lançamento abria a pergunta com uma frase falsa** (`usePdv.js`, `pedirVoltar`).
   Confirmado: o `pedirVoltar` só olhava o carrinho, que ainda tem o item enquanto o lançamento grava. A pergunta
   abria com "1 item ainda não foi lançado" e "Se você sair agora sem lançar, eles somem do pedido.", com as duas
   saídas travadas, do "Lançar pedido" e também do "Lançar e sair" (a sonda S1 da revisão). Era a frase que o
   item 2 do segundo ajuste descartou para o Sair. Agora o Voltar segue a regra do Sair: com
   `lancamentoEmAndamento` ligado, a pergunta não abre, e o aviso diz "O pedido está sendo lançado. Espere
   terminar para voltar.". A frase termina em "voltar", e não em "sair", porque é o que a pessoa pediu; gravado o
   pedido, a tela volta para a lista sozinha (o `lancar` chama o `handleBack`), e, com falha, o item fica e o
   aviso de erro diz que nada foi salvo. A saída já pedida pelo "Lançar e sair" do Sair não muda com o Voltar
   recusado: acontece uma vez só, na volta do lançamento gravado.
   Sobrava um caminho para a pergunta aparecer no meio de um lançamento: ela já aberta e o "Lançar pedido"
   alcançado por trás dela (a janela não prende o foco, e o teclado chega no botão). Agora o `handleLancar` fecha
   a pergunta ao começar o lançamento, e não ao terminar; a saída do Sair que a tinha aberto desiste, porque o
   "Lançar pedido" nunca tira do sistema. Com isso, a pergunta nunca aparece no meio de um lançamento, e a trava
   das duas saídas com `salvando`, no `ConfirmarVoltar.jsx`, ficou só como garantia.
2. **Sem internet, o Sair recusado no meio do "Lançar pedido" terminava em "Pedido lançado!"** (`usePdv.js`).
   Confirmado com a sonda S6 da revisão: o aviso "Espere terminar para sair" e depois o "Pedido lançado!", sem
   aviso fixo, com o pedido só na fila deste computador. A frase de esperar dava a entender que, terminado o
   lançamento, sair era seguro. Agora a guarda do Sair marca a recusa num ref (`sairRecusadoNoLancamento`,
   zerado no começo de cada lançamento), e o `depoisDeLancar` trata quem quis sair do mesmo jeito, tenha sido
   pelo "Lançar e sair" do Sair ou pelo Sair recusado: na fila, o aviso fixo do pedido guardado
   (`textoDeGuardadosSemInternet(1)`, "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha
   quando ela voltar. Continue no sistema até lá."), sem o "Pedido lançado!". Vale também para o "Lançar e sair"
   da pergunta do Voltar (que não pede saída do sistema) com o Sair tocado no meio, porque a regra está no
   `depoisDeLancar`, que os dois usam. Com internet, o fim continua o "Pedido lançado!", sem aviso fixo. O Sair
   seguinte, com o carrinho já vazio, sai como antes, a mesma decisão do "Lançar e sair" na fila (critério 26 e o
   resíduo "O Sair comum sem internet"): o aviso fixo fica na tela até o "Entendi" e pede para continuar no
   sistema.
3. **O PDV.md prometia mais do que o código entrega** (`docs/03_REGRAS_DE_NEGOCIO/PDV.md`). Confirmado: o item
   "O Sair no meio de um lançamento" dizia, sem ressalva, que "Nenhuma escolha tira do sistema antes de o
   lançamento voltar", e o Sair fora da tela de vender (outra tela do menu, caixa fechado, tela conectando) sai
   na hora, com o lançamento correndo sozinho (o teste "Lançar e sair, depois outra tela do menu e o Sair" cobra
   esse logout antes da volta). O PDV.md agora diz que a regra vale para o Sair tocado na tela de vender, e um
   item novo, "Fora da tela de vender, o Sair não espera o lançamento", explica o caminho, o limite de 20
   segundos e que é o único em que o computador ainda não segue a regra da rodada 281. O critério 34 e o caso de
   borda do Sair no meio de um lançamento ganharam a mesma ressalva. A guarda de envio no layout fica nos
   Resíduos para a integração registrar no backlog (que esta frente não edita), junto com o resíduo da
   navegação.

### Critérios novos
35. O Voltar no meio de um lançamento não abre a pergunta: o aviso diz "O pedido está sendo lançado. Espere
    terminar para voltar.", e a frase "eles somem do pedido" não aparece. Do "Lançar pedido", gravado o pedido,
    a tela fica na lista com "Pedido lançado!" e ninguém sai; do "Lançar e sair" do Sair, a saída acontece uma
    vez só, na volta do lançamento. Prova: `DesktopLayout.sairComCarrinho.test.jsx`, "o Voltar no meio do Lançar
    pedido não abre a pergunta: ..." e "Lançar e sair e depois o Voltar: a pergunta não abre, ...".
36. A pergunta já aberta fecha quando o "Lançar pedido" começa (o botão alcançado por trás dela), e ninguém sai
    do sistema. Prova: o mesmo arquivo, "a pergunta aberta e o Lançar pedido tocado por trás dela: ...".
37. Sem internet, com o Sair recusado no meio do "Lançar pedido" ou do "Lançar e sair" da pergunta do Voltar, o
    pedido que foi para a fila termina com o aviso fixo do pedido guardado, sem o "Pedido lançado!", e ninguém
    sai; com internet, o mesmo caminho termina com o "Pedido lançado!" e sem aviso fixo. Prova: o mesmo arquivo,
    os dois casos de "sem internet, o Sair recusado no meio do ...: o pedido foi para a fila, e o aviso fixo diz
    que ficou guardado, sem o Pedido lançado!" e "com internet, o Sair recusado no meio do Lançar pedido não muda
    o fim: ...".
38. O PDV.md diz que a regra do Sair no meio de um lançamento vale para o Sair tocado na tela de vender, e que
    fora dela o Sair sai na hora e o lançamento continua. Prova: os itens "O Sair no meio de um lançamento" e
    "Fora da tela de vender, o Sair não espera o lançamento" do PDV.md, conferidos com os testes "Lançar e sair,
    depois outra tela do menu e o Sair" e "Lançar e sair, depois a tela conectando ao caixa e o Sair" (o logout
    antes de o lançamento voltar).

### Vistos falhando antes da correção, pelo motivo certo
Com o `usePdv.js` do segundo ajuste (32f38f60) e os testes novos, 5 dos 6 falharam:
- "o Voltar no meio do Lançar pedido não abre a pergunta", "Lançar e sair e depois o Voltar" e "a pergunta
  aberta e o Lançar pedido tocado por trás dela": "expected <div …(4)>…(3)</div> to be null" (a pergunta aberta,
  com a frase falsa, no meio do lançamento).
- Os dois casos de "sem internet, o Sair recusado no meio do ...": "Unable to find an accessible element with the
  role "alert"" (o fim em "Pedido lançado!", sem o aviso fixo).
O "com internet, o Sair recusado no meio do Lançar pedido não muda o fim" passou antes e depois, como controle.

### Resultado do ajuste da revisão do segundo ajuste
38 de 38 critérios em sim (o 23, o 26 e o 34 corrigidos). Testes: 5 novos e 1 reescrito (o do Voltar no meio do
lançamento, que descrevia a pergunta com a frase falsa) em `DesktopLayout.sairComCarrinho.test.jsx`, que vai de
22 para 27 testes. `npm run lint` sem erro; `npm test` com 699 de 699 arquivos e 11360 de 11360 testes, na
primeira volta; `npm run build` limpo. Sem migration e sem banco.

## Resíduos
- **O manual do caixa** (`src/features/manuais/conteudo/caixa.js`, linha 160, da rodada 291) ainda diz "o aviso
  diz quantos estão guardados para enviar". Texto novo sugerido: "Quando já há pedidos esperando, o aviso diz
  “Sem internet, há pedidos guardados para enviar”." Fica com a integração, conferindo com o guarda dos
  manuais (as aspas curvas precisam existir no código das telas, e a frase existe no `IndicadorRede.jsx`).
- **O delivery não tira a comanda espelho da lista local** quando o pedido termina (rodada 291). A barra lateral
  já não conta o espelho, mas ele fica no aparelho até a próxima leitura.
- **Sair da Frente de Caixa por outro item do menu** também perde o carrinho sem perguntar. A mesma guarda do
  layout pode servir à navegação, se o dono quiser.
- **O aviso passageiro do layout fica atrás das janelas da barra lateral** (camada 300 contra 9000 e 9100). A
  g23 usou janela por isso; outro aviso que precise aparecer por cima delas esbarra no mesmo.
- **O "Pedido enviado com sucesso!" do celular** também aparece quando o pedido foi para a fila sem internet
  (de antes desta rodada; o "Lançar e sair" já diz a frase certa).
- **MobilePage.jsx** recebeu um import e o componente da pergunta. Não estava na lista do território da
  construção; o território do ajuste o inclui, e nenhuma das rodadas 290 a 296 mexe nele. A integração registra
  a exceção.
- **O "Pedido lançado!" do computador** também aparece quando o lançamento comum (o botão "Lançar pedido") foi
  para a fila sem internet e ninguém tocou o Sair no meio dele, como o "Pedido enviado com sucesso!" do celular
  (de antes desta rodada). O "Lançar e sair" e o lançamento em que o Sair foi recusado (desde o ajuste da
  revisão do segundo ajuste) já dizem a frase certa.
- **O Sair comum sem internet**, com o carrinho já vazio e o pedido na fila do aparelho, sai como antes desta
  rodada, no computador e no celular. A regra da rodada 281 vale para quem pede para lançar e sair; avisar no Sair
  comum seria outra decisão.
- **Num celular de 360x640, o "Lançar pedido" do teclado da comanda fica abaixo da dobra** (o corpo da folha
  rola). Já ficava antes desta rodada; com a g22, fica 14 px mais abaixo.
- **O Sair fora da tela de vender, com um lançamento ainda em andamento** (o caixa fechou ou a tela voltou a
  conectar ao caixa no meio dele, ou a pessoa foi para outra tela do menu), sai na hora, pela regra do A-1, e o
  lançamento continua e grava depois da saída; sem internet, ele fica na fila do aparelho até alguém entrar. Só
  a tela de vender sabe que há um lançamento correndo, e a outra tela do menu já não tem a Frente de Caixa
  desenhada. Segurar a saída nesses casos pede uma guarda de envio no layout, que valha fora da Frente de
  Caixa; é a mesma frente do resíduo da navegação acima. O segundo ajuste garante só que a volta desse
  lançamento não tira ninguém do sistema. Desde o ajuste da revisão do segundo ajuste, o PDV.md diz isso (o
  item "Fora da tela de vender, o Sair não espera o lançamento"). É o único caminho em que o computador ainda
  não segue a regra da rodada 281; é raro (cada chamada de rede do lançamento tem limite de 20 segundos, `redeTimeout.js`, e o lançamento de uma comanda nova faz até três) e nada se
  perde. A integração registra no backlog uma TD da guarda de envio no layout, junto com o resíduo da
  navegação (o backlog é do integrador).

## Ajuste da integração (2026-12-24)
A revisão do terceiro ajuste aprovou com três pontos menores, fechados na integração:
1. **O "Finalizar comanda" no meio da gravação.** Ele grava o carrinho na comanda antes de abrir a conta, e essa
   gravação não contava como lançamento: o Sair abria a pergunta "eles somem do pedido" com o "Sair sem lançar"
   livre (a pessoa saía do sistema antes de a gravação voltar), e o Voltar seguido do "Sair sem lançar" fazia a
   tela dizer "undefined foi encerrada em outro dispositivo." na volta. O problema era anterior à rodada. Agora o
   `handleFinalizar` liga `lancamentoEmAndamento` enquanto grava, e o Sair e o Voltar pedem para esperar, com as
   mesmas frases do "Lançar pedido"; um segundo toque no Finalizar no meio da gravação não grava de novo. Testes
   em `DesktopLayout.sairComCarrinho.test.jsx` ("o Sair e o Voltar no meio do Finalizar comanda"), os dois
   primeiros vistos falhando antes; o terceiro (a gravação que falha) é controle.
2. **O limite de 20 segundos** vale para cada chamada de rede, não para o lançamento inteiro: o PDV.md e o
   resíduo acima dizem isso agora.
3. **A pergunta aberta fecha quando o "Lançar pedido" é tocado**, e não quando o lançamento começa: o
   `handleLancar` fecha antes de saber se o lançamento vai começar (comanda em uso em outro aparelho, por
   exemplo). O efeito é pequeno (o aviso de comanda em uso aparece, o item fica, e o Sair seguinte pergunta de
   novo) e o caminho só é alcançado pelo teclado por trás da janela; o PDV.md diz o que o código faz.

## Revisão da integração (2026-12-24)
A revisão do que entrou só na integração achou um ponto importante no item 1 acima, e ele é do integrador:
- **O Finalizar e o Lançar dividiam a mesma trava sem se enxergar.** O `handleFinalizar` ligava
  `lancamentoEmAndamento`, mas não o `salvando`, que é o que o botão "Lançar pedido" olha. No meio da gravação do
  Finalizar, o Lançar continuava tocável e gravava o mesmo carrinho de novo (o item dobrava na comanda, porque cada
  envio leva `uid` novo); e o primeiro dos dois a voltar soltava a trava do outro, deixando o Sair tirar do sistema
  no meio do lançamento (regressão do item 1, provada pela revisão com o item 1 desfeito). No sentido contrário, o
  "Sim, finalizar" confirmado com o Lançar no ar voltava calado.
- **Agora:** o Finalizar liga o `salvando` enquanto grava, e o Lançar pedido fica travado em "Salvando..."; o
  botão "Finalizar comanda" (e o F9) fica travado enquanto o `salvando` está ligado; o `lancar` também recusa com
  `lancamentoEmAndamento` ligado; e o "Sim, finalizar" que chega com um lançamento no ar diz "O pedido está sendo
  lançado. Espere terminar para fechar a conta.", sem gravar nada. Os dois nunca gravam juntos, então um não solta
  a trava do outro.
- Testes em `DesktopLayout.sairComCarrinho.test.jsx`, no bloco "o Sair e o Voltar no meio do Finalizar comanda":
  "no meio da gravação do Finalizar, o Lançar pedido fica travado com Salvando, e o carrinho é gravado uma vez
  só", "no meio do Lançar pedido, o Finalizar comanda fica travado" e "o Sim, finalizar confirmado com o
  lançamento no ar não some calado", os três vistos falhando antes da correção.

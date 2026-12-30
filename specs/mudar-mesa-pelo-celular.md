# Rodada 347, o garçom muda a mesa da comanda pelo celular, e os Manuais abrem com o caixa fechado

## 1. Escopo
Decisões do dono de 2026-12-30 (decisão 072): "O garçom pode trocar a mesa da comanda pelo celular?", "Sim, sem senha"; "Os Manuais abrem também no aviso Caixa fechado?", "Sim".

Até aqui, no celular a comanda que já tinha mesa não mudava de mesa: o lançamento só preenchia a mesa vazia, e quem mudava era a Frente de Caixa, que o garçom não abre. E o aviso Caixa fechado do celular, que toma a
tela inteira, só tinha Abrir caixa, Verificar de novo e Sair.

Os dez pontos do pedido, que o revisor confere:

1. **Mudar a mesa e o apelido na folha da comanda do celular**, sem senha, com as palavras do computador. No lugar mais óbvio, perto da mesa escrita no topo, sem empurrar as ações de hoje para fora da tela em 360x640. A janela abre com a
   mesa e o apelido de agora escritos; mesa obrigatória, apelido não, 40 letras cada, alvo de 44 px, letra de 16 px, e o teclado não tapa o campo nem o salvar. Botão desligado quando nada mudou. Lista de mesas cadastradas só se já estiver
   carregada no celular.
2. **Nunca calado**: sucesso diz a mesa nova; falha diz que nada mudou, com a janela aberta e o que foi escrito; toque duplo não grava duas vezes. Comanda em uso, o que o celular já faz. A recusa com frase própria
   (`espera_a_transferencia`, `comanda_fechada`) sai com ela, e na comanda fechada a folha fecha. Troca de pessoa no meio da gravação.
3. **Sem internet**: a mudança vai para a fila, a tela mostra a mesa nova e diz que ainda não subiu. A ordem com um pedido antes e outro depois; o patch leva só mesa e apelido. Duas pessoas: vale a última.
4. **A mesa nova chega a todo lugar**: lista do celular, Frente de Caixa, mapa, cozinha, próximo papel, conta e comprovante, Pedir a conta e chamado da mesa. O papel que já saiu continua com a de antes, e a equipe é avisada sem alarme.
5. **O pedido da mesa pelo QR Code**: conferir, sem inventar regra.
6. **A mesa digitada no lançamento** não é engolida calada.
7. **Histórico de ações** com a comanda, a mesa de antes, a nova e quem mudou, sem o apelido.
8. **Manuais no aviso Caixa fechado**: botão discreto entre a ação principal e o Sair, a mesma tela da aba Mais, com volta e sem beco sem saída. O caixa que abre em outro aparelho não tira a pessoa do manual. O fim do artigo não leva a uma tela
   coberta. Vale sem internet e com o celular deitado.
9. **Textos dos manuais** e os testes deles.
10. **Este spec**, com as medidas no Chrome.

## 2. Fora de escopo
- A Frente de Caixa: a janela dela não muda (só o limite de 40 letras passou a vir da mesma constante). O histórico da mudança feita lá é o resíduo 1.
- O banco, o provedor (`ComandasProvider`), a fila, a cozinha, a impressão, o cadastro de mesas e o QR Code: só lidos.
- O delivery. Trocar o cliente vinculado à comanda. Mudar a mesa de um pedido que ainda está em espera.
- Sem migration, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/` e registros do loop são do integrador (seção 10).

## 3. Decisões
- **A mesa escrita no topo da folha é o próprio botão.** "Mesa 5 · João, Mudar mesa": quem vai trocar já está olhando para ela. O apelido passou a aparecer ali, porque sem isso a pessoa mudaria algo que não vê. Na comanda sem mesa o botão diz
  "Sem mesa, Informar mesa". Com a comanda em uso por outro aparelho, a mesa vira só texto, como antes.
- **A resposta sai dentro da folha**, embaixo do cabeçalho, por 10 segundos, e não no aviso verde do alto: com a folha aberta ele fica atrás do fundo escurecido, e não se lê (visto no Chrome). Com a folha já fechada, ou em outra comanda, sai no aviso verde.
- **A janela fica no alto da tela**, e não embaixo como as outras folhas. No Android a tela encolhe com o teclado (`interactive-widget`, no `index.html`), mas no iPhone ele sobe por cima da página e cobriria o Salvar. No alto, os dois campos e o
  botão terminam em 280 px. É a saída para o que a rodada 343 deixou como resíduo no carrinho.
- **Vai para o banco só o que a pessoa mudou**, comparado com a comanda de quando a janela abriu. Quem corrige só o apelido não leva de volta a mesa que outra pessoa trocou nesse meio tempo. Se as duas mudaram a mesa, vale a última que chega ao banco; sem
  internet, a hora que conta é a de subir.
- **A comanda em uso por outro aparelho não muda**, como no lançamento e na transferência. Se alguém entra com a janela aberta, ela fecha e a folha diz quem foi. Com a gravação já a caminho, espera a resposta.
- **A janela não segura a comanda que já pediu a conta.** As de excluir e de transferir seguram porque mudam o total. A mesa não muda, e o caixa não pode esperar o garçom terminar de escrever.
- **A comanda que ainda deve a resposta de uma transferência espera**, como no lançamento: ela pode já ter saído das abertas.
- **A janela fecha a qualquer hora, também com a rede lenta.** A gravação continua, o botão da folha diz "Salvando…" e a resposta aparece ali. Só aquela comanda espera, e não as outras.
- **A fila que ainda não subiu recebe a mesa nova.** Mudar sem internet, a internet voltar, e mudar de novo antes de a fila subir (até um minuto): a segunda mudança chega ao banco na hora, e a primeira, que esperava, traria a mesa velha de volta. Agora
  a que espera leva a mesa nova (`mesaNovaNaFila`). Vale também para a comanda que nasceu sem internet. O teste falhava com a mesa 7 no lugar da 8.
- **A lista de comandas do celular passou a mostrar a mesa.** Ela nunca mostrou, embora `specs/permissoes-que-o-cargo-usa.md` dissesse que sim. O garçom conhece a mesa, e é ali que confere a que acabou de mudar.
- **Na folha de lançar, a comanda que já tem mesa mostra a dela, sem campo**, com a frase "A Comanda 7 já está na Mesa 5. Para trocar, abra a comanda e toque em Mudar mesa." É a mais simples das duas saídas do pedido: mudar de fato por ali poria duas
  perguntas no caminho mais rápido do garçom. O apelido segue a mesma regra. O que a pessoa tinha escrito não se perde, e volta se o número mudar.
  - Sobra um caso: o número que o celular ainda não conhece, e que outro aparelho abriu em outra mesa. Só o banco sabe, então quem diz é o aviso do lançamento: "A Comanda 7 já estava na Mesa 5." Na lista de espera também.
- **O papel que já saiu**: a frase de sucesso diz "Se já saiu papel na cozinha, ele continua com a Mesa 5.", só quando a comanda tem item valendo e tinha outra mesa. O manual pede para avisar quem leva os pratos.
- **Sem lista de mesas para tocar.** As mesas cadastradas não são carregadas no celular do garçom (só em Configurações), e o pedido proíbe consulta nova a cada abertura. O texto livre é o do computador.
- **O histórico registra a mesa, e nunca o apelido.** Só o apelido mudado não gera registro. A mesa de antes é a que valia na hora de salvar, e não a de quando a janela abriu.
- **Os Manuais no aviso Caixa fechado são a mesma tela do cartão da aba Mais** (`TelaModulo`, `ManuaisModulo`), com o mesmo filtro por cargo. O botão só aparece para quem abre os Manuais (`abreOsManuais`).
- **No lugar das abas, que o caixa fechado cobre, fica um botão fixo, "Fechar os manuais".** A seta do alto some quando a pessoa desce no artigo, e sem abas não haveria saída à vista. Se o caixa abrir enquanto ela lê, o botão passa a dizer "O caixa abriu. Fechar
  os manuais": quem está esperando para atender está ali. Ela continua no artigo até tocar.
- **O fim do artigo com o caixa fechado**, destino por destino:

| Destino do fim do artigo | O caixa fechado cobre? | O que a tela faz |
|---|---|---|
| Tela do celular (Cozinha, Estoque, Delivery, PDV rápido, Clientes, Configurações) | Sim, todas abrem dentro do Palm | Diz "A tela Cozinha do celular abre quando o caixa abrir.", sem botão. O botão aparece sozinho se ele abrir |
| Tela do computador (Frente de Caixa, Financeiro, Usuários, Gestão e as outras) | Não: têm endereço próprio | Continua com o botão e o "melhor no computador". É por ela que se abre o caixa. Voltar no navegador leva ao aviso |
| Artigo sem tela no fim | Não há destino | Nada muda |

## 4. Arquivos
- Novos: `src/features/comandas/regras/mesaDaComanda.js`; `src/pages/mobile/hooks/useMudarMesa.js`; `src/pages/mobile/sheets/comanda/MudarMesaSheet.jsx` e `.css`.
- Celular: `MobilePage.jsx`, `MobilePage.css`, `useMobilePage.js`, `DetalheComandaSheet.jsx` e `.css`, `LancarSheet.jsx`, `lancamento.css`, `ComandasTab.jsx` e `.css`, `Guarda.jsx` e `.css`, `TelaModulo.jsx`, `ManuaisModulo.jsx`.
- Manuais: `ArtigoDoManual.jsx`, `fimNoCelular.js`, `celular.js`, `equipe.js`.
- Computador: `ModalEscolherMesa.jsx`, só o limite de letras.
- Testes novos: `mesaDaComanda.test.js`, `MobilePage.mudarMesa.test.jsx`, `MobilePage.mudarMesaNaFila.test.jsx`, `MobilePage.mesaEmTodoLugar.test.jsx`, `MobilePage.mesaNoLancamento.test.jsx`, `MobilePage.manuaisComCaixaFechado.test.jsx`,
  `MudarMesaSheet.test.js`, `mudarMesa.test.js` dos manuais.
- Este spec, e a nota em `specs/permissoes-que-o-cargo-usa.md`.

### Testes de antes que mudaram
- "o número que a pessoa digitou não é do pedido, e fica" (`MobilePage.pedidoDaMesa.test.jsx`): a comanda digitada ali já tem mesa, e o campo dela agora mostra a da comanda. A cobrança é a mesma (a mesa do pedido saiu com ele), feita depois de limpar o número.
- `cargosDoManual.test.js`: a lista de seções que o garçom lê ganhou "Mudar a mesa ou o apelido", como o próprio teste pede a cada seção nova.

## 5. Critérios de aceite
"Mesa" é `MobilePage.mudarMesa.test.jsx`; "fila", `MobilePage.mudarMesaNaFila.test.jsx`; "lugares", `MobilePage.mesaEmTodoLugar.test.jsx`; "lançar", `MobilePage.mesaNoLancamento.test.jsx`; "caixa", `MobilePage.manuaisComCaixaFechado.test.jsx`;
"regra", `mesaDaComanda.test.js`; "CSS", `MudarMesaSheet.test.js`; "Chrome", a seção 7.

1. O topo da folha mostra a mesa e o apelido com "Mudar mesa", e a janela abre com os dois escritos, sem senha, a mesa com o foco. Prova: "a folha mostra a mesa e o apelido..." (mesa).
2. Mesa obrigatória, apelido não, 40 letras cada; sem mudança, ou sem mesa, o botão fica desligado, e sem mesa diz o que falta. Prova: a de cima e "a mesa é obrigatória, e o apelido não" (mesa); "nada mudou..." (regra).
3. Salva só o que mudou, pelo botão ou pela tecla do teclado, e a folha mostra a mesa nova com a frase. Prova: "salva só o que mudou..." e "a tecla do teclado também salva..." (mesa).
4. A comanda sem mesa ganha uma por ali. Prova: "a comanda sem mesa também..." (mesa).
5. Alvos de 44 px, letra de 16 px, e os campos e o Salvar acima do teclado, de pé, no Android e no iPhone. As ações de hoje continuam na tela em 360x640. Prova: "fica presa no alto..." e "os alvos têm 44 px..." (CSS); Chrome.
6. A falha diz que nada mudou, a janela continua com o que foi escrito, a comanda fica como era, e dá para tentar de novo. Nenhum texto técnico aparece. Prova: os 2 casos de "a janela continua com o que foi escrito..." (mesa).
7. A recusa com frase própria sai com ela, e na comanda fechada a folha fecha. Prova: "a recusa com frase própria..." e "outro aparelho já fechou a comanda..." (mesa).
8. Toque duplo grava uma vez. Prova: "toque duplo não grava duas vezes..." (mesa).
9. Com a rede lenta dá para sair da janela; a resposta aparece na folha, ou no aviso verde se ela já fechou, e nunca na folha de outra comanda. Prova: "a rede demora...", "com a folha já fechada..." e "a gravação de uma comanda que demora..." (mesa).
10. A comanda em uso não oferece mudar; quem entra com a janela aberta a fecha, com o motivo; a que saiu das abertas fecha tudo. Prova: os casos de "a comanda em uso por outro aparelho" (mesa).
11. A janela aberta não segura a comanda que já pediu a conta. Prova: "na comanda que já pediu a conta..." (mesa).
12. Sem internet, a mudança espera na fila entre o pedido de antes e o de depois, com só a mesa, a tela mostra a nova e avisa, e o que outro aparelho lançou não se perde. Prova: "espera na ordem..." (fila), na tela, no provedor e na fila de verdade.
13. Com internet, a mudança não leva itens junto. Prova: "com internet, vai só a mesa..." (fila).
14. Duas pessoas: vale a última que chega ao banco, e quem muda só o apelido não desfaz a mesa. Prova: "duas pessoas na mesma comanda..." (fila); "quem muda só o apelido..." (mesa).
15. A mudança velha que ainda esperava na fila não traz a mesa de antes de volta. Prova: "mudou sem internet, ela voltou, e mudou de novo..." (fila); "a fila deste aparelho..." (regra).
16. A mesa nova aparece na lista do celular, no mapa (e a antiga volta a livre), na cozinha com o prato que já estava em preparo, no próximo papel e na conta pedida pelo QR Code. Prova: `MobilePage.mesaEmTodoLugar.test.jsx`.
17. O pedido do cliente que já senta na mesa nova cai na comanda dele. Prova: "ao pedido do cliente que já senta na mesa nova..." (lugares).
18. Com o pedido da mesa na mão, a folha de lançar mostra a mesa de agora. Prova: "a comanda muda de mesa com o pedido na mão..." (`MobilePage.pedidoDaMesa.test.jsx`).
19. Na folha de lançar, a comanda que já tem mesa mostra a dela e diz por onde trocar; o que foi escrito antes não se perde. Prova: "a comanda que já tem mesa mostra a dela..." e "a mesa escrita antes do número não some..." (lançar).
20. O número que outro aparelho abriu em outra mesa: o aviso diz em qual ele está, no lançamento e na espera. Prova: "o pedido vai para ela..." e "na espera também" (lançar).
21. O histórico guarda a comanda, as duas mesas e quem mudou, nunca o apelido, e nada quando outra pessoa entrou no aparelho no meio, quando a gravação falhou ou quando a comanda já tinha sido paga. Prova: os casos de "o histórico de ações" (mesa); "o registro leva..." (regra).
22. O aviso Caixa fechado tem Manuais entre a ação principal e o Sair, discreto, com ou sem internet; deitado, o Sair continua à vista. Prova: "Manuais vem entre a ação principal e o Sair..." (`Guarda.test.jsx`); CSS; Chrome.
23. Cada cargo vê os mesmos manuais da aba Mais, e Voltar leva ao aviso. Prova: os 4 casos de "abre os do cargo dele..." (caixa).
24. A saída fica à vista também dentro do artigo. Prova: "sem as abas, que o caixa fechado cobre..." (caixa).
25. O caixa que abre em outro aparelho não tira a pessoa do artigo, o botão conta que ele abriu, e fechar mostra a tela normal. Prova: "o caixa que abre em outro aparelho..." (caixa).
26. O fim do artigo não tem botão que não funciona, e o da tela do computador funciona e volta ao aviso. Prova: "o fim do artigo...", "a tela do computador abre..." e os 2 casos seguintes (caixa); "com o caixa fechado" (`fimNoCelular.test.js`).
27. Os manuais dizem o passo novo, o papel, o QR Code, a internet, e onde ficam os Manuais no celular. Prova: `mudarMesa.test.js` dos manuais; `conteudoParte2.test.js`; `manuaisRotulosGuard`.
28. A comanda do delivery não ganha mesa por aqui. Prova: "a comanda do delivery não aparece na lista..." (mesa).
29. Texto malicioso continua texto, e o código de impressora e o invisível não vão. Prova: "o que parece código continua texto..." (mesa); "vai sem espaço sobrando..." (regra).
30. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.

## 6. Edge cases
- **Mesa e apelido de 40 letras**: no botão da folha a mesa é cortada com reticências e o "Mudar mesa" continua inteiro; na janela e na frase aparece tudo.
- **"Mesa 5" escrito na mesa**: a folha, a lista e as frases dizem "Mesa 5", e não "Mesa Mesa 5". O papel e a cozinha do celular continuam pondo "Mesa" na frente, como sempre.
- **A mesma mesa que outra pessoa acabou de pôr**: grava, a tela diz a mesa, e não há registro nem aviso de papel, porque nada mudou.
- **A comanda paga em outro aparelho no meio da gravação**: a tela diz que ela saiu da lista, e não que está na mesa nova.
- **O pedido em espera guardado com a mesa de antes**: ao ser enviado não muda a comanda, porque a espera só preenche a mesa vazia.
- **Outra pessoa entra no mesmo aparelho no meio da gravação**: o provedor já manda a mudança para a fila do estabelecimento de quem pediu (rodada 235), e nada é registrado com o login de quem entrou.
- **A mensagem comprida em 360x640 com a conta pedida**: a frase ocupa até 78 px por 10 segundos e a lista de itens encolhe; os botões não saem do lugar.
- **O caixa que abre em outro aparelho** só chega ao celular quando a pessoa volta para o app ou quando o tempo real volta (rodada 1.3). É como o aviso sempre funcionou, e por isso existe o Verificar de novo.
- **O aviso do pedido guardado que voltou** ("O pedido que você estava montando voltou") espera a pessoa sair do manual, como já esperava o caixa abrir.
- **O cargo muda com o manual aberto**: a lista passa a ser a do cargo novo; quem não abre os Manuais volta ao aviso.

## 7. Medidas no Chrome
Com a `MobilePage` e o CSS reais e toque de verdade. O teclado do Android foi simulado encolhendo a janela, que é o que ele faz com o `interactive-widget`. O do iPhone sobe por cima da página: a conta é a posição do Salvar contra o que sobra da tela. Nada foi medido num aparelho.

**A folha da comanda**, com quatro itens, Pedir a conta e Transferir itens:

| Tela | Botão da mesa | Lista de itens, antes | Lista de itens, agora | Pedir a conta, Transferir, Adicionar |
|---|---|---|---|---|
| 360x640 | 144 a 188 (236x44) | 175 a 428 | 229 a 428 | iguais, o último de 582 a 626 |
| 390x844 | 219 a 263 (236x44) | 304 a 632 | 304 a 632 (a folha cresceu para cima) | iguais, o último de 786 a 830 |
| 412x915 | 290 a 334 (236x44) | 375 a 703 | 375 a 703 (idem) | iguais, o último de 857 a 901 |

Os três botões de baixo não saíram do lugar. Em 360x640 a lista mostra dois itens inteiros e o começo do terceiro, que diz que há mais para baixo. Com a conta pedida e a mesa de 40 letras, a lista fica com 123 px, e os botões no mesmo lugar.

**A janela Mudar mesa**, igual nas três larguras: até 293 px, com a mesa de 93 a 141, o apelido de 172 a 220 e o Salvar de 232 a 280. Campos e Salvar com 48 px de altura, X de 44x44, letra de 16 px, a mesa já selecionada.

| Tela | Teclado | Sobram | Salvar termina em | Com a frase da falha |
|---|---|---|---|---|
| 360x640 | 280 px | 360 | 280 | 327 |
| 390x844 | 336 px | 508 | 280 | 308 |
| 412x915 | 330 px | 585 | 280 | 308 |
| 640x360, deitado | 200 px | 160 | 57 (na linha do título); os campos, em 125 | |
| 844x390, deitado | 209 px | 181 | 57; os campos, em 125 | |
| 568x320, deitado | 190 px | 130 | 57; os campos, em 125 (a borda de baixo corta 3 px) | |

Num iPhone pequeno (375x667), com a barra do Safari e o teclado, a conta dá menos de 300 px à vista: o Salvar termina em 280. É conta, e não medida.

**O aviso Caixa fechado**, com o Caixa (que tem os quatro botões) e, entre parênteses, sem internet:

| Tela | Manuais | Sair | Rola |
|---|---|---|---|
| 360x640 | 440 a 484 (431 a 475) | 488 a 532 (479 a 523) | não |
| 390x844 | 542 a 586 (533 a 577) | 590 a 634 (581 a 625) | não |
| 412x915 | 578 a 622 (558 a 602) | 626 a 670 (606 a 650) | não |
| 640x360, deitado | 276 a 320 (229 a 273) | ao lado, 16 px depois | não |
| 640x320, deitado | 256 a 300 (213 a 257) | ao lado | não (9 px, como antes, com o Sair à vista acima da faixa) |
| 844x390, deitado | 292 a 336 (244 a 288) | ao lado | não |
| 915x412, deitado | 303 a 347 (256 a 300) | ao lado | não |
| 568x320, deitado | 256 a 300 (213 a 257) | ao lado | não (9 px, como antes) |

Deitado, o Sair ficou na mesma altura de antes em todas. Os dois têm 44 px de altura, 118 e 90 de largura.

**Os Manuais com o caixa fechado**: sem abas, a seta do alto com 44x44, e o "Fechar os manuais" fixo embaixo, de 588 a 640 em 360x640. Simulado o caixa que abre com a pessoa no fim do artigo da Cozinha, a frase virou o botão "Ir para Cozinha" sem sair do artigo, e fechar mostrou as abas.

**A folha de lançar** com a comanda que já tem mesa: a frase ocupa duas linhas, e o corpo da folha, que já rolava em 360x640 (669 px em 486), passou a 716.

## 8. Segurança
Lido o diff com as skills `security-review` e `security-audit` (modo guia, só do que mudou).

- **Comanda de outro estabelecimento**: a mudança vai por `updatePending`, sem estabelecimento nenhum mandado pelo app. Quem isola é a regra do banco em `pending` (`tenant_atual_id()`, RESTRICTIVE). A lista branca de colunas continua valendo na entrada e na saída da fila. O que
  é reescrito na fila é só da comanda e do estabelecimento de quem mudou (`porSubirDaComanda`), testado com a operação de outro.
- **O banco já aceitava isto do garçom**: a trava dele (`comanda_garcom_nao_tira_item`, 20270521) olha itens, situação e exclusão. A tela não abre nada que a API não aceitasse, e não há senha a contornar: é a decisão do dono.
- **Comanda do delivery**: não aparece na lista nem abre a folha (`comandasDoSalao`), e o botão confere de novo. Pela API, o banco aceita `mesa` e `apelido` no espelho do delivery de quem tem login do estabelecimento, porque o gatilho da 20270513 só olha o id, o garçom, o autor e
  os itens. Já era assim, e é o resíduo 4.
- **Texto malicioso no nome da mesa**: a tela da cozinha, a lista, o mapa e a folha escrevem como texto (React); o papel do navegador passa por `esc`; o da impressora térmica, pela Ponte, que corta o código de controle nas duas pontas. A janela tira o código de controle e o
  invisível já na entrada, com a limpeza da observação (rodada 343).
- **O apelido** é nome de cliente e não vai para o histórico, para o relatório de erros nem para o console.
- **O histórico**: o app manda o nome e o cargo, mas quem vale é o autor que o banco carimba (20270511). Quem mudar pela API pode não deixar registro, como em todas as ações que não passam por função do banco.
- **Manual que o cargo não deveria ver**: o filtro é o mesmo (`manuaisDaPessoa`), no mesmo componente, e os quatro cargos foram conferidos pelo aviso Caixa fechado contra a regra. O texto dos manuais vem no pacote do app e não é segredo.
- Nenhuma tabela, função do banco, permissão ou chamada de rede nova.

## 9. Ordem de publicação, por que é intuitivo e resíduos

### Ordem segura
Só tela: sem migration. Pode ir para a `main` quando a rodada fechar, antes ou depois da rodada 348. Se a 348 vier depois, a mudança de mesa numa comanda que já fechou continua, até ela chegar, dizendo que deu certo quando nenhuma linha mudou (era assim no computador também); com ela, a
recusa `comanda_fechada` já é tratada aqui. Voltar para a versão anterior não quebra nada: o que vai para a fila tem o mesmo formato.

### Por que é intuitivo
- **O botão é a própria mesa**, no topo da comanda, com a palavra do que ele faz.
- **Dois passos**: escrever a mesa nova, que entra por cima da velha já selecionada, e Salvar. As palavras são as da Frente de Caixa.
- **O botão diz o que falta** ("Escreva a mesa") e só acende quando há o que salvar.
- **A resposta aparece onde a pessoa está olhando**, com a mesa nova já trocada no topo.
- **Na folha de lançar ninguém escreve à toa**: a mesa que não muda não tem campo, e a frase diz onde muda.
- **No caixa fechado, quem espera tem o que ler**, a um toque, e o botão conta quando dá para começar.

### Resíduos
1. **A Frente de Caixa não registra a mudança de mesa no histórico.** É uma linha em `handleConfirmarMesa` (`src/features/pdv/hooks/usePdv.js`), arquivo da rodada 348 enquanto ela corre. **Correção proposta**, depois do `updatePending` sem erro:
   `const registro = registroDaMesa(mesaPendingOrder, { mesa }); if (registro) logAction(currentUser?.username, "comanda:mudar_mesa", { ...registro, name: currentUser?.name, role: currentUser?.role });`
2. **O pedido que o cliente mandou pelo QR Code antes de mudar de lugar.** Conferido: ele continua na lista com a mesa antiga, que é a verdade de quando foi mandado. Ao tocar em "Pôr na comanda", a mesa antiga não tem mais comanda, e a tela pergunta em qual, dizendo "A Mesa 5 ainda não tem comanda aberta" e
   sugerindo abrir a 5. Quem não souber da mudança abre uma segunda comanda para o mesmo cliente. O manual manda lançar antes de mudar. **Recomendação**: a janela Mudar mesa avisar "A Mesa 5 tem um pedido do cliente por lançar. Lance antes de mudar." quando houver um; a lista dos chamados já está na tela. É decisão do dono, porque é
   uma regra nova.
   - A conta que o cliente pediu pelo QR Code segue a comanda sozinha para a mesa nova. O chamado "Chama o garçom" fica na mesa em que foi tocado, porque o banco não sabe de qual comanda ele é.
   - A mesa que ficou vazia volta a livre no mapa, e a página do QR Code dela deixa de mostrar a conta de quem saiu.
3. **A mesa nova que já tem outra comanda aberta não avisa**, como no computador. As duas ficam na mesma mesa, e o mapa mostra só uma. **Recomendação**: dizer na janela "A Mesa 8 já tem a Comanda 20", sem impedir, nas duas telas.
4. **O banco aceita, pela API, mesa e apelido no espelho do delivery.** Nenhuma tela faz isso, e o efeito é um texto errado no cartão da cozinha do próprio estabelecimento. **Correção proposta**: incluir `mesa` e `apelido` na comparação do ramo `dlv_` da `comanda_do_delivery_so_pelo_servidor`, numa migration.
5. **Sem internet, o histórico não guarda a mudança**, como não guarda o lançamento feito sem ela: o registro é mandado uma vez e não vai para a fila.
6. **O mapa compara a mesa letra por letra**: "08" ou "Mesa 8" não acendem a mesa 8, também pela Frente de Caixa. O QR Code já compara do outro jeito (`mesmaMesa`), e o mapa podia usar a mesma regra.
7. **O reenvio da fila que já está no meio** quando a segunda mudança chega ainda pode levar a mesa velha por último: são milésimos de segundo, e só com duas mudanças da mesma comanda em menos de um minuto, em volta da queda da internet. A saída é o banco comparar a hora, que é migration.
8. **A conta e o comprovante impressos não trazem a mesa**, nem antes nem agora: a venda é que guarda a mesa, e guarda a de quando foi cobrada.
9. **Manual da Frente de Caixa** (`vendas.js`, "Trocar a mesa"): não diz que é só ali, então não ficou errado. Vale acrescentar "O garçom também troca, pelo celular." O arquivo não é desta rodada.

## 10. Para o integrador
Em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`:

> - **O garçom muda a mesa e o apelido da comanda pelo celular, sem senha** (decisão do dono de 2026-12-30, rodada 347), em "Mudar mesa", no topo da folha da comanda, com as regras da Frente de Caixa: mesa obrigatória, apelido opcional, 40 letras cada. A comanda em uso por outro
>   aparelho não muda. Sem internet a mudança espera na fila; se duas pessoas mudam a mesma mesa, vale a última que chega ao banco.
> - **A mesa mora só na comanda.** O mapa, a cozinha, os próximos papéis e a conta pedida pelo QR Code leem dela, e mudam juntos. O papel que já saiu na cozinha continua com a mesa de antes. O pedido que o cliente mandou pelo QR Code e ainda não foi lançado continua com a mesa de quando foi mandado: lance antes de mudar.
> - **O lançamento não troca a mesa** de uma comanda que já tem uma: a folha de lançar mostra a mesa dela e aponta para o Mudar mesa. Só preenche a que está vazia.
> - **A mudança feita pelo celular fica no histórico de ações** (`comanda:mudar_mesa`), com a mesa de antes e a nova, sem o apelido, que é nome de cliente.
> - **Os Manuais abrem também no aviso Caixa fechado do celular**, com o mesmo filtro por cargo. Com o caixa fechado, o fim do artigo não oferece a tela do celular, que o aviso cobre; a do computador continua abrindo.

Também: as notas de atualização (o garçom muda a mesa pelo celular, a lista de comandas do celular mostra a mesa, e os Manuais no aviso Caixa fechado), os resíduos 1 a 4 no backlog, e a pergunta do resíduo 2 ao dono.

## 11. Resultado da verificação (2026-12-30)
30 de 30 critérios em sim, o 5 com o iPhone por conta, e não por medida.

- **94 testes novos**, em 8 arquivos novos e 3 de antes. Os dois de antes que mudaram estão na seção 4.
- **Vistos falhando antes**, contra o código da `main`: 88 dos 94. Dos 88, 18 porque a regra não existia e 5 porque o CSS da janela não existia; os outros pelo defeito: não há botão de mudar a mesa, a lista não mostra a mesa, a mesa digitada some, o aviso não tem Manuais, o manual não diz. Os 6 que já passavam ficam como guarda:
  a comanda do delivery fora da lista, o fim do artigo com o caixa aberto e 4 da folha de lançar.
- **32 mutações** do código novo, uma por vez, com o código restaurado e conferido. Cinco passaram na primeira vez e ganharam teste (a mesa na grade sem busca, a espera com a mesa que a tela mostrava, o aviso que espera o manual fechar, a operação da fila sem o campo, a mesa selecionada); duas mostraram código sobrando, que saiu. As outras 25 foram pegas de
  primeira.
- `npm run lint` sem erro e sem aviso; `npm test` com 928 arquivos e 15934 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

# TD069, o pedido em espera do celular fica guardado no aparelho e não some mais ao recarregar

## 1. Escopo
No celular (o app do garçom e do caixa em `/palm`), o pedido em espera vivia só na memória da tela
(`useMobilePage`, `useState`). Ele sumia ao recarregar a página, sair do sistema, fechar o navegador, tocar em
"Verificar de novo" (que recarrega a página no aviso de caixa fechado) ou no botão "Sem internet, lançar pelo
Wi-Fi do caixa". O garçom perdia o pedido do cliente sem aviso. O que muda:

- **A espera é guardada no aparelho a cada mudança** (pôr em espera, juntar itens, tirar da lista, enviar), na
  hora, sem esperar a página fechar. Cada pessoa de cada estabelecimento tem a sua chave: o estabelecimento do
  token da sessão (o mesmo da cópia offline) e a conta do token, que tem de ser a de quem está na tela.
- **Ela volta quando a mesma pessoa abre o celular de novo no mesmo estabelecimento**, e a tela diz quantas
  voltaram ("2 pedidos em espera voltaram. Revise e envie."). Outra pessoa, ou outro estabelecimento, no mesmo
  aparelho, nunca vê as esperas de quem saiu.
- **Validade de 2 horas da última mudança.** A espera mais velha que isso não volta, sai do aparelho, e a tela
  diz quantas foram descartadas. A cada leitura, as esperas vencidas de qualquer pessoa saem do aparelho.
- **Sair com espera pergunta antes**, no ícone de sair da aba Pedido e no "Sair" do aviso de caixa fechado. A
  pergunta diz quantas esperas há, que elas ainda não foram para a cozinha e que ficam guardadas neste celular
  só para quem saiu, por até 2 horas. "Revisar e enviar" (a ação mais visível) abre a lista de esperas, e o
  "Enviar todos" dali termina a saída quando tudo foi enviado, com o aviso "2 pedidos enviados. Saindo do
  sistema."; se algum não vai, a lista fica aberta com o erro e a pessoa continua no sistema (ajuste 2). Sem
  internet, os pedidos vão para a fila do aparelho, que só sobe com alguém no sistema: o celular não sai, e o
  aviso diz "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no
  sistema até lá." (segundo ajuste da revisão, seção 13).
  "Cancelar" fica; "Sair mesmo assim" sai. No aviso de caixa fechado a lista de esperas não abre, e a pergunta
  não oferece revisar.
- **Durante o envio, sair não é possível** (ajuste 2): o Sair, na aba Pedido ou no aviso de caixa fechado, não
  pergunta nem sai, e o aviso diz "Os pedidos estão sendo enviados. Espere terminar para sair." No aviso de caixa
  fechado, o aviso passageiro ficava atrás dele (a pessoa tocava em Sair e nada aparecia) até o segundo ajuste da
  revisão (seção 13), que o pôs por cima e o fez quebrar a linha dentro da largura da tela.
- **Só o necessário vai para o aparelho**: comanda, mesa, nome da comanda e, de cada item, o código do produto,
  nome, preço, quantidade, categoria, se vai para a produção, as escolhas e a observação. Nada do resto do
  produto, nada do aviso de erro da tela, nada de senha, token ou documento de cliente.
- **Dado estragado não derruba a tela**: o que não dá para usar fica de fora, e o que está todo estragado volta
  como lista vazia.
- **Sem conseguir guardar** (aparelho sem espaço ou armazenamento bloqueado), a tela avisa uma vez, a folha de
  esperas mostra a linha de aviso no lugar de "Guardados neste celular por até 2 horas.", e a pergunta de sair
  diz que o pedido pode se perder, em vez de prometer que fica. No aparelho ficam as esperas que continuam
  iguais na tela (ajuste 2). Com o login do navegador passado para outra conta em outra aba, o aviso só aparece
  quando a lista muda nesse meio tempo e alguma espera da tela não está no aparelho (como na seção 6): sem
  mudança, a cópia do aparelho continua certa e a tela continua dizendo que guardou.
- **Enviar tira do aparelho cada espera assim que ela chega ao banco** (ou à fila sem internet). Quem recarrega no
  meio do envio (internet lenta) não manda de novo para a cozinha a que já foi. Desde o ajuste 2 isso é feito
  pela camada de dados, na chave do dono pego no início do envio, e não depende da tela continuar montada.
- **Manual do celular** (`src/features/manuais/conteudo/celular.js`) atualizado: sai o aviso de que a espera some
  ao recarregar, entra quanto tempo ela fica guardada, para quem, a pergunta de sair e o cuidado com o pedido
  lançado de novo pela página do caixa.

## 2. Fora de escopo
- **O carrinho montado** (o pedido ainda sem comanda) continua só na tela. O achado C27 da varredura de
  2026-12-17 cita o carrinho junto, mas o TD069 e o pedido desta rodada são das esperas. Fica nos resíduos.
- **A espera não passa para a página do caixa** (a ponte no Wi-Fi do estabelecimento): é outro endereço, com
  outro armazenamento. O manual diz para lançar lá o que precisa sair agora e, ao voltar, tirar da espera o que
  já foi lançado.
- **O botão de sem internet não ganhou pergunta.** A espera fica guardada e volta; perguntar ali atrasaria o
  garçom justo quando a internet caiu.
- **A saída automática** (30 minutos sem uso, teto de 8 horas) não pergunta nada: não há ninguém para responder.
  As esperas ficam guardadas, como no "Sair mesmo assim".
- **Duas abas da mesma pessoa no mesmo aparelho**: cada uma tem a sua lista na tela, e a última gravação vence no
  aparelho. Num celular de garçom isso não acontece no uso normal. Fica nos resíduos.
- `SessaoProvider`, a cópia offline (`useCopiaOffline`, `CoordenacaoDaCarga.jsx`) e o delivery não mudam. A
  sessão e a cópia só foram lidas, para reaproveitar a chave do estabelecimento.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo.
- Notas de atualização, backlog (TD069) e registros do loop ficam com a integração.

## 3. Origem e decisões que este item honra
- TD069 (`docs/09_BACKLOG/tech-debt.md`), achado dos manuais na rodada 228, e C27 da varredura de 2026-12-17.
  Pedido do dono: "Sim" a rodar a TD068 e a TD069 juntas (rodada 281, em paralelo com a 280).
- **Reproduzido antes de corrigir**: com esqueletos vazios das peças novas (para a falha ser de comportamento, e
  não de import), 41 dos testes novos falharam pelo motivo certo: nada voltava depois de remontar a tela, nada era
  gravado no aparelho, Sair saía direto com espera na tela, e o manual ainda dizia que a espera some.
- CLAUDE.md, Segurança: um estabelecimento nunca vê nada de outro, e nada sensível sai sem precisar. ADR-013 e
  `src/lib/offline/snapshot.js`: o cache do aparelho é carimbado com o estabelecimento e descartado quando o
  carimbo não bate.
- **Decisão: localStorage**, como a cópia offline, a cópia dos grupos de escolha e a da chave Pix. O volume é
  pequeno (alguns pedidos), e a leitura é na hora: a tela volta já com as esperas no primeiro desenho. O
  IndexedDB responde depois da subida da página, o mesmo problema que a rodada 196 teve de contornar com prazo.
- **Decisão: a chave é o estabelecimento e a pessoa.** O estabelecimento é o do token da sessão, a mesma origem da
  cópia offline (`estabelecimentoDoToken(lerTokenAuthLocal())`). A pessoa é a conta do token (`sub`), e só vale
  quando é a mesma do `auth_id` de quem está na tela; senão não há dono e nada é lido nem gravado (outra aba
  entrou com outra conta). Uma chave por pessoa, e não um carimbo só como o da cópia offline: com um carimbo só, a
  segunda pessoa no aparelho apagaria as esperas da primeira, e o pedido é que elas fiquem para quem saiu. O
  conteúdo também é carimbado (`__tenant`, `__conta`), e a cópia movida para a chave de outro não é lida.
- **Decisão: as esperas expiram 2 horas depois da última mudança em cada uma.** A espera é para mandar em minutos,
  no meio do movimento. Duas horas cobrem o recarregar, a bateria que acabou, o navegador fechado, o "Verificar de
  novo" e a internet que caiu e voltou. Mais que isso, a mesa provavelmente já pediu de novo ou foi embora, e o
  número da comanda pode ter sido reaproveitado para outro cliente (comanda paga e reaberta no mesmo dia): mandar
  um pedido velho para a cozinha é pior do que pedir para lançar de novo. "Fim do dia" não serve: dentro do dia a
  comanda é reaproveitada, e o bar que vira a meia-noite perderia o pedido das 23h50. A validade é por espera, e
  juntar mais itens numa espera renova a hora dela. Na tela aberta nada vence: a espera só é conferida quando
  volta do aparelho, porque sumir da frente do garçom seria pior. A descartada é avisada, para ninguém procurar
  um pedido que sumiu sem explicação.
- **Decisão: sair não apaga as esperas** (o pedido do dono: elas ficam para a mesma pessoa). Diferente da cópia
  offline, que o sair apaga (D-19), aqui o dado é o trabalho de quem saiu e não tem outra cópia. A validade e a
  limpeza das vencidas de todo mundo a cada leitura impedem que fiquem no aparelho.
- **Decisão: gravar na hora a cada mudança**, sem a espera de 800 ms nem o `pagehide` da cópia offline. O
  `window.location` do botão de sem internet e o navegador fechado no celular nem sempre avisam a página, e aqui
  cada gravação é pequena; a cópia offline espera porque reescreve o cardápio inteiro.
- **Decisão: nada é gravado antes de ler.** A lista vazia do começo apagaria a guardada. A gravação confere o dono
  de novo na hora, porque o token do navegador é um só para todas as abas. O dono que some por um instante (token
  ilegível) não apaga a lista da tela: ela só deixa de ser gravada até ele voltar; se a lista muda nesse meio
  tempo, o aviso de que não guardou aparece.
- **Decisão: o envio tira do aparelho cada espera que chegou ao banco**, e não só no fim. A espera que falhou
  continua guardada com o aviso de erro na tela (o aviso não vai para o aparelho: é da tentativa que passou).
  Desde o ajuste 2 a retirada é feita direto na chave do dono, pela camada de dados (ver a seção 12).
- **Decisão: o nome da comanda vai junto.** É o que o garçom digita no campo Nome (por exemplo "Mesa VIP" ou
  "João"), sai no papel da cozinha e não é documento. A cópia offline já guarda o nome das comandas abertas.
- **Decisão: organização por domínio** (ADR-015). A regra pura mora em
  `src/features/comandas/regras/esperasGuardadas.js`, ao lado de `pedidosEmEspera.js`; a leitura e a gravação em
  `src/features/comandas/dados/esperasGuardadas.js`, como a cópia dos grupos de escolha em `cardapio/dados`; o
  gancho em `src/pages/mobile/hooks/useEsperasGuardadas.js`; a pergunta em
  `src/pages/mobile/sheets/comanda/SairComEsperas.jsx`, com o seu `.css` só com os tokens do tema.
- **Decisão: o teste dos manuais que cobrava o comportamento antigo foi reescrito.** O caso "o pedido em espera
  vive só na tela" de `conteudoParte2.test.js` exigia o `useState` e proibia o armazenamento; agora ele exige o
  gancho novo e que nenhum artigo do celular diga que a espera some.

## 4. Arquivos afetados
- `src/features/comandas/regras/esperasGuardadas.js` (novo: validade, o que vai, o que volta, os textos)
- `src/features/comandas/regras/esperasGuardadas.test.js` (novo)
- `src/features/comandas/dados/esperasGuardadas.js` (novo: dono, chave, ler, guardar, limpar vencidas)
- `src/features/comandas/dados/esperasGuardadas.test.js` (novo)
- `src/features/comandas/regras/pedidosEmEspera.js` (só o comentário que dizia que a fila vive só na memória)
- `src/pages/mobile/hooks/useEsperasGuardadas.js` (novo)
- `src/pages/mobile/hooks/useMobilePage.js` (esperas pelo gancho, hora da última mudança, avisos, envio que tira do
  aparelho, a pergunta de sair)
- `src/pages/mobile/hooks/useMobilePage.esperasGuardadas.test.jsx` (novo)
- `src/pages/MobilePage.jsx` (Sair pela pergunta na aba Pedido e no aviso de caixa fechado, a linha da folha)
- `src/pages/MobilePage.esperasGuardadas.test.jsx` (novo)
- `src/pages/mobile/sheets/comanda/SairComEsperas.jsx` e `SairComEsperas.css` (novos)
- `src/pages/mobile/sheets/comanda/EsperasSheet.jsx` e `EsperasSheet.css` (a linha "Guardados neste celular")
- `src/features/manuais/conteudo/celular.js`
- `src/features/manuais/conteudo/conteudoParte2.test.js` (um caso reescrito, ver a seção 3)

## 5. Critérios de aceite
1. A espera é guardada no aparelho a cada mudança, sem esperar a página fechar. Prova: "é guardado no aparelho a
   cada mudança, sem esperar a página fechar" e "tirar uma espera da lista também tira do aparelho" (gancho); "o
   botão de sem internet sai da página com a espera já guardada" (tela); "o que é guardado volta para o mesmo
   dono" e "lista vazia apaga a chave, em vez de deixar sobra no aparelho" (dados). Vistos falhando antes.
2. Recarregar, o "Verificar de novo", fechar e abrir o navegador: as esperas voltam, e a tela diz quantas. Prova:
   "recarregar a página (ou fechar e abrir) traz as esperas de volta, e a tela diz" (gancho) e "a espera continua
   na barra depois de recarregar a página" (tela, com o aviso e o item na folha). Vistos falhando antes.
3. Outra pessoa no mesmo aparelho não vê as esperas de quem saiu, e elas voltam para quem as guardou. Prova:
   "outra pessoa no mesmo aparelho não vê as esperas de quem saiu, e elas voltam para quem as guardou" (gancho);
   "outra pessoa, ou outro estabelecimento, não lê as esperas de quem guardou", "cada pessoa tem a sua chave:
   guardar as de uma não apaga as da outra" e "o carimbo de dentro também é conferido" (dados).
4. Outro estabelecimento no mesmo aparelho não vê as esperas. Prova: "outro estabelecimento no mesmo aparelho não
   vê as esperas" (gancho) e o par de dados do critério 3.
5. Com o login do navegador de outra conta ao abrir, ou sem estabelecimento, nada é lido nem gravado, e a tela não
   promete guardar (com a troca de login no meio do trabalho, ver o critério 26). Prova: "com o token de outra conta no navegador (outra aba entrou), não lê nem grava as esperas de
   ninguém" (gancho); "é o estabelecimento e a conta do token, quando a conta é a de quem está na tela", "sem
   ninguém na tela, sem token, ou com o token de outra conta, não há dono", "token sem estabelecimento (Console)
   não tem dono" e "sem dono, nem guarda nem lê" (dados).
6. Sair com espera pergunta antes, diz quantas são e que ficam guardadas para a mesma pessoa; Cancelar fica, Sair
   mesmo assim sai, e as esperas continuam no aparelho. Sem espera, sai direto. Prova: "sair com espera pergunta
   antes, diz quantas são e que ficam guardadas para a mesma pessoa" e "sem espera, Sair sai direto, sem pergunta"
   (tela); "com espera, pergunta antes; desistir não sai, confirmar sai e as esperas ficam guardadas" e "sem
   espera, sai direto" (gancho); "a pergunta de sair diz quantas esperas há" e "a explicação de sair só promete
   guardar quando o celular guardou" (regra).
7. Na pergunta, "Revisar e enviar" fecha a pergunta e abre a lista de esperas. Prova: "na pergunta de sair,
   Revisar e enviar abre a lista de esperas" (tela) e "revisar antes de sair fecha a pergunta e abre a lista de
   esperas" (gancho).
8. No aviso de caixa fechado, Sair com espera guardada também pergunta, sem oferecer revisar. Prova: "no aviso de
   caixa fechado, Sair com espera guardada também pergunta" (tela).
9. A espera vence 2 horas depois da última mudança: não volta, sai do aparelho, e a tela diz quantas foram
   descartadas; juntar itens renova a hora; as vencidas de outras pessoas saem do aparelho a cada leitura. Prova:
   "é de duas horas", "a espera de mais de duas horas não volta, e a conta diz quantas venceram", "hora no futuro
   além da validade (relógio do aparelho mexido) não volta", "marca só a espera da comanda que mudou, e não mexe na
   lista de entrada" e "quando as esperas voltam" (regra); "a espera guardada há mais de duas horas não volta, e a tela diz que foi descartada" e "juntar
   mais itens numa espera renova a hora dela" (gancho); "a espera vencida não volta, a conta diz quantas, e a
   chave sem nada válido sai do aparelho" e "ler apaga do aparelho as esperas vencidas de outras pessoas, e deixa
   as válidas" (dados).
10. Só o necessário vai para o aparelho. Prova: "guarda só comanda, mesa, nome, a hora e, de cada item, o que a
    comanda usa", "a espera sem hora recebe a de agora" e "a observação do item vai junto quando existe" (regra);
    "guarda só o necessário: nada do produto que a comanda não usa, nada de erro da tela" (dados, confere o texto
    gravado).
11. Dado estragado ou leitura que falha não derrubam a tela: as esperas começam vazias e voltam a ser guardadas.
    Prova: "dado corrompido não lança e volta vazio", "descarta o item inválido e a espera que fica sem item, e
    mantém o resto", "campos de tipo errado saem do item, sem derrubar o item", "mesa e nome de tipo errado viram
    vazios", "a mesma comanda duas vezes volta uma só, a primeira" e "entrada estranha não lança" (regra); "dado
    corrompido no aparelho não lança e volta vazio" (dados); "dado corrompido no aparelho não derruba a tela"
    (gancho).
12. Sem conseguir guardar (cota cheia ou armazenamento bloqueado), nada lança, a tela avisa, a folha mostra o
    aviso e a pergunta de sair não promete. Prova: "aparelho sem espaço (cota cheia) ou bloqueado: guardar diz que
    não guardou e não lança" (dados); "aparelho sem espaço: a tela avisa que não deu para guardar" (gancho); "sem
    conseguir guardar no celular, a pergunta de sair não promete que a espera fica" (tela); "a linha da folha de
    esperas diz se elas estão guardadas" (regra).
13. O envio tira do aparelho cada espera que chegou ao banco, e a que falhou continua guardada. Prova: "enviar
    tira do aparelho cada espera que chegou ao banco: recarregar no meio do envio não manda de novo a que já foi",
    visto falhando antes e de novo com a remoção tirada do código; "a espera que falha ao enviar continua
    guardada" (gancho); e os testes que já existiam da espera que falha
    (`MobilePage.lancamento.test.jsx`) e das escolhas (`MobilePage.escolhas.test.jsx`), verdes.
14. O manual do celular não diz mais que a espera some, e diz por quanto tempo ela fica guardada, para quem, e a
    pergunta de sair. Prova: "o pedido em espera fica guardado no celular: o manual diz por quanto tempo, e nenhum
    artigo diz que ele some" (`conteudoParte2.test.js`), visto falhando antes; as conferências das aspas de
    `conteudoParte2.test.js` e `src/lib/manuaisRotulosGuard.test.js` verdes.
15. Texto de tela sem travessão e sem emoji, botão com nome, sem cor fora do tema. Prova:
    `travessaoGuard.test.js`, `emojiGuard.test.js`, `botaoSoIconeGuard.test.js` e `inlineStyleGuard.test.js`
    verdes.

## 6. Edge cases
- **O dono só aparece depois do primeiro desenho** (token lido depois): as esperas feitas na tela até ali se
  juntam às guardadas, e nada é gravado antes da leitura.
- **O dono muda sem a tela remontar** (não acontece hoje: toda saída remonta os provedores e a tela): a lista do
  anterior não passa para o novo; vale a guardada do novo.
- **Token ilegível por um instante, ou de outra conta**: a lista da tela fica e a gravação para. Sem mudança na
  lista, a cópia do aparelho continua certa e fica. Se a lista muda nesse meio tempo, a cópia do aparelho fica só
  com as esperas que continuam iguais na tela: a enviada (ou tirada da lista) sai, a que não mudou fica (ajuste
  2; no ajuste 1 a cópia inteira saía). O aviso de que não guardou aparece quando alguma espera da tela ficou fora
  do aparelho. Quando o dono volta, a lista da tela é gravada de novo, mesmo sem mudança (ajuste 1 da revisão).
- **Duas esperas da mesma comanda no aparelho** (dado estragado): volta a primeira.
- **Item com preço em texto, quantidade zero, sem código ou sem nome**: fica de fora; a espera sem nenhum item bom
  fica de fora.
- **Relógio do aparelho mexido**: hora no futuro além da validade não volta.
- **Recarregar com a espera vencida e outra válida**: volta a válida, e o aviso diz as duas coisas numa frase.
- **Recarregar no meio do envio**: volta só o que ainda não chegou ao banco. A espera que estava no caminho
  quando a página recarregou pode ter chegado ao banco sem a resposta voltar; ela volta e o garçom confere na
  folha antes de mandar de novo (o mesmo que acontecia antes com a tela aberta).
- **Sair no meio do envio** (ajuste 2): o Sair não pergunta nem sai, e diz para esperar o envio terminar, também
  no aviso de caixa fechado (o caixa pode fechar em outro aparelho no meio do envio). No aviso de caixa fechado, o
  aviso só aparece por cima dele desde o segundo ajuste da revisão (seção 13). Se a tela sai assim mesmo por outro
  caminho (a saída automática, por exemplo), o envio continua e tira do aparelho cada espera que chega, sem
  depender da tela: nada volta para ser enviado de novo, desde que nenhuma tela nova abra antes de o envio
  terminar (se abrir, ver o resíduo "Entrar de novo antes de o envio antigo terminar", na seção 12).
- **Revisar e enviar sem internet** (segundo ajuste da revisão): os pedidos vão para a fila do aparelho, a lista
  fecha, o celular não sai e o aviso diz quantos ficaram guardados para enviar e que a pessoa continue no sistema.
  Se a internet cai no meio e só parte vai para a fila, vale o mesmo, com a quantidade dos que ficaram. O Sair
  continua a um toque, agora sem pergunta, porque a lista de esperas ficou vazia.
- **Pedido lançado de novo pela página do caixa** (sem internet): ao voltar, a espera volta também; o manual diz
  para tirá-la da lista antes de enviar.
- **Caixa fechado com espera guardada**: "Verificar de novo" recarrega, a espera continua guardada e aparece
  quando o caixa abrir; "Sair" pergunta sem oferecer revisar.
- **Saída automática por inatividade ou pelo teto de 8 horas**: sem pergunta, as esperas ficam guardadas.
- **Aparelho sem espaço depois de ter guardado**: o aviso aparece uma vez, e a lista que estava no aparelho fica
  só com as esperas que continuam iguais na tela (ajuste 2; no ajuste 1 ela saía inteira). Só se nem essa lista
  menor couber, a chave sai. Quando volta a guardar, o próximo problema avisa de novo.

## 7. Ordem segura de publicação
Sem migration e sem mudança no banco: é só a tela. A publicação é a de sempre, e pode ir para a `main` quando a
rodada fechar. Não há dado antigo a migrar (a chave `kora.esperas.v1:` nasce nesta versão). Voltar para a versão
anterior não quebra nada: ela não lê a chave, e as esperas guardadas ficam no aparelho sem uso até a próxima
versão com esta rodada ler e limpar as vencidas (ver resíduos).

## 8. Resíduos
- **O carrinho montado continua só na tela** (C27 da varredura de 2026-12-17): recarregar ou sair com o carrinho
  cheio ainda o perde sem pergunta. Candidato a rodada própria, com o mesmo gancho.
- **Duas abas da mesma pessoa no mesmo aparelho**: a última gravação vence no aparelho. Resolver pede ouvir o
  evento `storage` e juntar as listas; não é o uso do celular do garçom.
- **Volta para a versão anterior**: as chaves ficam no aparelho até alguém abrir uma versão com esta rodada.
- **Quem tem o celular desbloqueado e abre as ferramentas do navegador lê as esperas guardadas** (comanda, mesa,
  nome da comanda e itens, por até 2 horas), como já lê a cópia offline. Nada de senha, token ou documento vai
  para lá.
- **A barra de esperas da aba Comandas diz sempre "pedidos em espera"**, no plural, mesmo com um só. É anterior a
  esta rodada e não muda o que ela entrega.
- **Para a integração**: o TD069 no backlog, as notas de atualização e a documentação de regras de negócio do
  celular, se houver trecho sobre a espera.

## 9. Por que a tela é intuitiva
- **O caminho feliz não ganhou passo nenhum.** Pôr em espera e enviar são os mesmos toques de antes; guardar
  acontece sozinho, sem botão de salvar.
- **O que antes sumia calado agora volta com aviso**: "2 pedidos em espera voltaram. Revise e envie." O garçom
  entende na hora que nada se perdeu e sabe o que fazer. O descarte também é dito, para ninguém procurar o pedido.
- **A pergunta de sair só aparece quando há o que perder de vista**, diz quantos pedidos são e que eles ainda não
  foram para a cozinha, e deixa a ação segura como a mais visível ("Revisar e enviar", grande e na cor da marca).
  Sair continua a um toque, e tocar fora cancela, como nas outras folhas do celular.
- **Quem escolheu "Revisar e enviar" para sair, sai** (ajuste 2): enviado tudo, o aviso diz quantos pedidos foram
  e o celular sai sozinho, sem a pessoa ter de procurar o botão de sair, que fica só na aba Pedido. Se algum não
  vai, ela fica na lista, vendo o erro, e decide o próximo passo. Sem internet, ele não sai: o aviso diz onde o
  pedido está e o que fazer, em vez de afirmar um envio que não aconteceu (segundo ajuste da revisão).
- **Durante o envio, o Sair explica em vez de obedecer**: "Os pedidos estão sendo enviados. Espere terminar para
  sair." A pessoa entende por que não saiu e sabe quando pode.
- **A tela não promete o que não fez**: sem conseguir guardar, a pergunta diz que o pedido pode se perder, em
  vermelho, e a folha de esperas troca "Guardados neste celular por até 2 horas." pelo aviso.
- **Mesmo desenho das outras folhas do `/palm`**: folha inferior, botões com a altura mínima de toque, cores do
  tema do estabelecimento, ícones de `react-icons/lu`.

## 10. Resultado da verificação (2026-12-23)
15 de 15 critérios em sim.

- **Vistos falhando antes**, com esqueletos vazios de `esperasGuardadas` (regra e dados) e de
  `useEsperasGuardadas` para a falha ser de comportamento: 41 testes, sendo 12 da regra, 8 dos dados, 14 do
  gancho, 6 da tela e o do manual. Passavam já com os esqueletos, e ficam como guarda contra vazamento ou
  queda: os que proíbem ler e gravar sem dono, com o carimbo de outro, com dado estragado ou com o aparelho cheio,
  o de outro estabelecimento no gancho e o de Sair sem espera.
- Os dois testes dos textos da pergunta e da folha ("a explicação de sair só promete guardar quando o celular
  guardou" e "a linha da folha de esperas diz se elas estão guardadas") nasceram junto com as funções, durante a
  tela; os textos já eram cobrados pelos testes da tela, vistos falhando antes.
- **Prova extra**: com a linha que tira a espera do aparelho ao chegar ao banco removida, "enviar tira do aparelho
  cada espera que chegou ao banco" falhou; código restaurado.
- Depois: 56 testes novos ou reescritos verdes (19 da regra, 14 dos dados, 15 do gancho, 7 da tela e o do
  manual). `npm run lint` sem erro e sem aviso; `npm test` com 690 arquivos e 11200 testes, verde;
  `npm run build` limpo. Sem migration, sem função de borda e sem regra de acesso no banco, então sem cenário de
  banco.

## 11. Ajuste 1 da revisão (2026-12-23)
A revisão independente pediu um ponto obrigatório e cinco menores. Todos foram confirmados no código, e todos
foram corrigidos, menos o aviso de junção, que fica para a integração.

### O que mudou
- **Obrigatório: a gravação que falha tira do aparelho a lista velha.** Antes, com o aparelho sem espaço,
  `guardarEsperas` devolvia falso e deixava a lista anterior. A espera que já tinha chegado ao banco voltava depois
  de recarregar, com o aviso "1 pedido em espera voltou. Revise e envie.", e o garçom podia mandar de novo para a
  cozinha. Isso contradizia o critério 13 e a pergunta de sair ("se você sair, ele se perde"). Agora a falha apaga a
  chave. Decisão: apagar, e não tentar gravar de novo depois de apagar, porque o que a tela promete sem guardar
  é que o pedido se perde, e a promessa fica verdadeira com uma regra só. (O ajuste 2 trocou o apagar pela lista
  filtrada, e a frase da pergunta passou a dizer "pode se perder"; ver a seção 12.)
- **O mesmo caminho pelo login de outra conta** (achado no ajuste, mesmo problema): com o login do navegador de
  outra conta, a gravação é pulada; se a lista muda nesse meio tempo (por exemplo, uma espera enviada), a cópia do
  aparelho ficava velha e trazia a espera de volta quando a pessoa entrava de novo. Agora a cópia sai
  (`esquecerEsperasGuardadas`, que só apaga chave de espera e nunca lê). Sem mudança na lista, a cópia continua
  certa e fica, para quem sai e volta não perder nada. (O ajuste 2 trocou o apagar por deixar só as esperas que
  continuam iguais na tela, e `esquecerEsperasGuardadas` saiu; ver a seção 12.)
- **Menor: a lista é gravada de novo quando o dono volta.** O efeito de gravar dependia só da lista; com o dono
  saindo e voltando para a mesma chave sem mudança, nada era regravado e `guardadas` ficava falso. A chave entrou
  nas dependências.
- **Menor: o aviso das esperas que voltaram aparece quando a tela principal aparece.** Ele saía na montagem, com a
  tela ainda no carregando ou no aviso de caixa fechado, que não desenham o aviso, e apagava em 5 segundos sem
  ninguém ver. Agora a volta fica guardada até a tela principal abrir (sem carregar e com o caixa aberto), e o
  aviso sai uma vez.
- **Menor: o combo estragado tira o item.** Escolha, produto e subproduto do combo têm de ser objetos com código, e
  o código do combo, quando existe, tem de ser número ou texto. Antes qualquer objeto passava, e uma escolha null
  derrubava a tela no primeiro "juntar itens" da mesma comanda. Decisão: tirar o item inteiro, e não só a escolha
  estragada, porque o preço do item conta as escolhas e a cozinha faria o lanche errado. O combo que não é objeto
  (antes caía só o combo e o item ficava) também tira o item, pelo mesmo motivo.
- **Menor: o manual diz por quanto tempo e onde a espera volta.** O passo de "Sair mesmo assim" agora diz "no
  mesmo estabelecimento, por até 2 horas", como a pergunta da tela.
- **Menor, para a integração: arquivos fora da lista do território.** `pedidosEmEspera.js` teve só o comentário
  mudado, e ele fica: voltar o comentário antigo deixaria escrito que a fila vive só na memória, o que não é mais
  verdade. O caso reescrito em `conteudoParte2.test.js` é necessário (cobrava o comportamento antigo), mas o
  arquivo também cobre os manuais equipe, relatórios e financeiro, da rodada 280: quem integrar confere a junção.
  O teste novo do manual deste ajuste foi para um arquivo próprio (`celular.esperas.test.js`), para não aumentar a
  junção.

### Arquivos do ajuste
- `src/features/comandas/dados/esperasGuardadas.js` e o teste (a falha apaga, `esquecerEsperasGuardadas`)
- `src/features/comandas/regras/esperasGuardadas.js` e o teste (o combo conferido)
- `src/pages/mobile/hooks/useEsperasGuardadas.js` (regrava quando o dono volta, tira a cópia velha)
- `src/pages/mobile/hooks/useMobilePage.js` e `useMobilePage.esperasGuardadas.test.jsx` (o aviso na tela
  principal)
- `src/pages/MobilePage.esperasGuardadas.test.jsx`
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js` (novo)

### Critérios novos
16. A gravação que falha não deixa no aparelho a espera que chegou ao banco: ela não volta depois de recarregar
    (desde o ajuste 2, o aparelho fica com as esperas que continuam iguais na tela; critério 25). Prova: "a gravação que falha tira do aparelho a lista velha, para ela não trazer de volta o que já
    foi enviado" (dados) e "aparelho sem espaço no meio do trabalho: a espera que chegou ao banco não volta depois
    de recarregar" (gancho, o cenário da revisão: a 7 guardada, a gravação seguinte falha, a 7 chega ao banco, a 9
    falha, e ao remontar nada volta). Vistos falhando antes.
17. Com o login do navegador de outra conta, a espera enviada sai do aparelho, e a lista que não muda fica. Prova:
    "com o login do navegador de outra conta, a lista que muda sai do aparelho: a espera enviada não volta"
    (gancho), visto falhando antes. O teste de dados do ajuste 1 ("esquecer as esperas de uma chave") saiu com a
    função; o ajuste 2 cobre a cópia que fica com o critério 26.
18. Quando o login do navegador volta a ser da pessoa, a lista da tela é gravada de novo, e a tela volta a dizer
    que está guardada. Prova: "quando o login do navegador volta a ser da pessoa, a lista da tela é gravada de
    novo" (gancho). Visto falhando antes.
19. O aviso das esperas que voltaram ou foram descartadas aparece quando a tela principal aparece, e não se perde
    no carregando nem no aviso de caixa fechado. Prova: "o aviso das esperas que voltaram aparece quando a tela
    termina de carregar" (tela, com o carregando na montagem e 6 segundos passados) e "com o caixa fechado ao
    abrir, o aviso das esperas que voltaram espera o caixa abrir" (gancho). Vistos falhando antes.
20. O combo estragado tira o item, e juntar itens na mesma comanda não lança. Prova: "combo estragado tira o item, e
    juntar itens na mesma comanda não lança" (regra, com escolha null, escolha sem código, lista que não é lista,
    produto e subproduto estragados e código do combo de tipo errado), visto falhando antes; "o combo inteiro volta
    igual" (regra), guarda de que a conferência não tira o combo bom.
21. O manual diz que a espera volta no mesmo estabelecimento, por até 2 horas, no passo de "Sair mesmo assim".
    Prova: "o passo de sair mesmo assim diz por quanto tempo e onde o pedido volta, como a pergunta da tela"
    (`celular.esperas.test.js`), visto falhando antes.

### Resíduo novo
- **O aviso de que não deu para guardar ainda pode se perder na montagem**: se a primeira gravação, logo ao abrir,
  falha com a tela no carregando ou no aviso de caixa fechado, o aviso passageiro sai sem ninguém ver (o aviso de
  caixa fechado desenha o aviso passageiro desde o ajuste 2, mas ele só aparece por cima dele desde o segundo
  ajuste da revisão, seção 13; fica só o carregando, que não desenha o aviso passageiro). A folha de
  esperas e a pergunta de sair continuam dizendo que não guardou. Esperar a tela principal, como o aviso da volta,
  faria os dois avisos disputarem o mesmo lugar no mesmo instante; fica para quando houver mais de um aviso por
  vez.

### Resultado da verificação do ajuste
21 de 21 critérios em sim. 10 testes novos: 9 vistos falhando antes pelo motivo certo (com um esqueleto vazio de
`esquecerEsperasGuardadas`, para a falha ser de comportamento e não de import) e o guarda do combo bom, que
passava antes de propósito. O caso "campos de tipo errado saem do item" deixou de levar o combo, que agora tem
teste próprio. `npm run lint` sem erro e sem aviso; `npm test` com 691 arquivos e 11210 testes, verde;
`npm run build` limpo. Sem migration e sem cenário de banco.

## 12. Ajuste da revisão (ajuste 2, 2026-12-24)
A revisão de segurança (verificada com sonda) achou um ponto médio e dois de robustez, e a segunda revisão achou
três menores, sobre o commit `4d45d96b`. Todos foram confirmados no código e corrigidos. Nenhuma discordância.

### O que mudou
- **Médio (B-1): sair durante o "Enviar todos" deixava pedido em dobro.** `pedirSair` não olhava o envio, a folha
  de esperas fecha pelo fundo durante o envio, e a espera enviada só saía do aparelho pelo estado da tela, que
  morre quando a saída remonta o app; o laço de envio continuava. A sonda (7 e 9 em espera, Enviar todos com a 7
  segurada, fechar a folha, Sair, Sair mesmo assim, liberar a 7) terminava com as duas no banco e as duas no
  aparelho, e reenviar dava 7, 9, 7, 9. Duas correções:
  - (a) **Durante o envio, sair não é possível.** O Sair não abre a pergunta nem sai, e o aviso diz "Os pedidos
    estão sendo enviados. Espere terminar para sair." O aviso de caixa fechado usa o mesmo Sair, e o caixa pode
    fechar em outro aparelho no meio do envio, então ele passou a desenhar o aviso passageiro também (que ficava
    atrás dele até o segundo ajuste da revisão, seção 13). Decisão: o
    aviso, e não o botão travado, porque o botão de sair fica na aba Pedido e no aviso de caixa fechado (o
    segundo é de outra parte da tela), e o aviso explica na hora do toque.
  - (b) **A espera enviada sai do aparelho sem depender da tela.** O envio pega o dono da lista no início
    (`dono`, do gancho) e, quando a espera chega ao banco ou à fila, tira ela da chave desse dono pela camada de
    dados (`tirarEsperaDoAparelho`), além de atualizar o estado. Só sai a mesma versão (mesma comanda e mesma hora
    da última mudança); a última leva a chave junto.
- **Baixo (A-2): "Revisar e enviar" terminava longe do botão de sair.** A lista que abre pela pergunta de sair
  guarda que veio dela. O envio que termina sem erro conclui a saída: a lista fecha, o aviso diz "2 pedidos
  enviados. Saindo do sistema." e o celular sai 2 segundos depois, o tempo de ler. Se algum falha, a lista fica
  aberta com o erro e a pessoa continua no sistema. Decisões: a falha desfaz o pedido de sair (tentar de novo
  depois não tira a pessoa do sistema de surpresa: o próximo passo é dela, e o Sair continua a um toque); fechar a
  lista também desiste da saída, porque é o gesto de quem mudou de ideia.
- **Menor: a falha por cota perdia as esperas antigas não enviadas.** `guardarEsperas` apagava a chave. Agora,
  quando a gravação falha, a lista que já estava no aparelho é regravada só com as esperas que continuam iguais na
  tela (mesma comanda e mesma hora da última mudança). Ela é sempre menor ou igual à que estava, e cabe onde ela
  cabia. A chave só sai se nem essa lista couber (armazenamento bloqueado), ou se o carimbo de dentro não for do
  dono. A espera que mudou na tela fica de fora na versão velha: ela traria de volta só parte do pedido, e a parte
  que já foi enviada iria de novo.
- **Menor: com o login de outra conta, a mudança apagava a cópia inteira.** O mesmo filtro vale na chave do dono da
  lista (`deixarSoAsIguais`): sai a enviada, fica a não enviada. A leitura confere `__tenant` e `__conta`, então a
  outra pessoa não vê nada. A tela diz que guardou quando a lista da tela inteira está no aparelho (por exemplo,
  só saiu uma espera), e avisa quando uma espera nova ficou fora. Decisão: o dono vem do estado do gancho (o dono
  da lista, guardado com ela), e não de uma ref à parte do último que gravou: o gancho só grava na chave desse
  dono, então os dois são o mesmo, e o do estado existe também quando a primeira gravação já falhou.
- **Menor: o spec dizia que o login de outra conta sempre avisava.** A seção 1 agora diz que, nesse caso, o aviso
  só aparece quando a lista muda e alguma espera fica fora do aparelho, como a seção 6. Também foram corrigidos o
  que este ajuste tornou falso: a seção 1 (sair, sem conseguir guardar, enviar), as decisões da seção 3, as
  bordas da seção 6, a seção 9 e os critérios 5, 16 e 17, com nota nas decisões históricas da seção 11.
- **Robustez (A-1): pôr em espera com um envio em andamento.** Só o botão travado impedia; `porEmEspera` agora não
  faz nada durante o envio, para um chamador futuro não abrir o pedido em dobro.
- **Consequência do ponto de cota: a pergunta de sair diz "pode se perder".** Sem conseguir guardar a lista
  inteira, as esperas que não mudaram continuam no aparelho; afirmar que todas se perdem faria a pessoa lançar de
  novo por outro caminho o que ainda vai voltar. Com uma espera: "Não deu para guardar neste celular: se você sair,
  ele pode se perder." Com mais: "Não deu para guardar todos neste celular: se você sair, eles podem se perder." O
  manual diz o mesmo.
- **Achado no ajuste: o aviso que troca outro ainda visível mostrava o texto do anterior.** O aviso passageiro do
  celular (`Toast`) desenhava o texto de um ref atualizado depois do desenho; com um aviso já na tela, nada
  redesenhava, e "Espere terminar para sair" aparecia como "Comanda 7 em espera, siga com a próxima". Ele passou
  a mostrar a mensagem que recebe, e o texto antigo só durante a saída do aviso. Os dois avisos novos dependem
  disso.
- **Manual do celular**: o passo de "Revisar e enviar" diz que, com tudo enviado, o celular sai sozinho, e que o
  pedido que não vai fica na lista com o aviso; a dica diz para esperar o envio terminar e que o pedido pode se
  perder.

### Arquivos do ajuste
- `src/features/comandas/dados/esperasGuardadas.js` e o teste (lista filtrada na falha, `deixarSoAsIguais`,
  `tirarEsperaDoAparelho`; sai `esquecerEsperasGuardadas`)
- `src/features/comandas/regras/esperasGuardadas.js` e o teste ("pode se perder", `textoDeEnviadosAoSair`)
- `src/pages/mobile/hooks/useEsperasGuardadas.js` (o dono da lista no estado, o filtro com o login de outra conta)
- `src/pages/mobile/hooks/useMobilePage.js` e `useMobilePage.esperasGuardadas.test.jsx` (sair durante o envio, a
  retirada pela camada de dados, a saída depois de revisar, a guarda de `porEmEspera`)
- `src/pages/MobilePage.jsx` e `MobilePage.esperasGuardadas.test.jsx` (o aviso passageiro no caixa fechado)
- `src/pages/mobile/chrome/Toast.jsx` e `Toast.test.jsx` (novo)
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js`

### Critérios novos
22. Durante o envio, o Sair não pergunta e não sai, e o aviso diz para esperar o envio terminar, também no aviso de
    caixa fechado. Prova: "durante o envio, sair não pergunta nem sai: a tela pede para esperar o envio terminar"
    (gancho) e "com o envio em andamento, Sair pede para esperar, sem pergunta e sem sair, também no aviso de caixa
    fechado" (tela). Vistos falhando antes. O teste de tela só confere que o aviso está na página (o jsdom não
    calcula empilhamento), e o aviso ficava atrás da Guarda; desde o segundo ajuste da revisão vale também o
    critério 32, que cobra o empilhamento no CSS.
23. A espera que chega ao banco ou à fila sai do aparelho pela camada de dados, mesmo com a tela desmontada no meio
    do envio: a sonda termina sem nada no aparelho e sem reenvio. Prova: "a tela que sai no meio do envio não deixa
    no aparelho o que o envio continua mandando" (gancho, a sonda: 7 e 9, a 7 segurada, folha fechada, Sair
    recusado, a tela sai, a 7 liberada; o aparelho fica vazio, a tela nova volta sem nada e o banco recebeu 7 e 9
    uma vez), visto falhando antes e de novo com a linha da retirada tirada do código; "tirar a espera enviada tira
    só ela (mesma comanda e mesma hora), e a última leva a chave junto" (dados), visto falhando antes; "tirar a
    espera enviada não lança e não mexe em outra pessoa nem sem dono" (dados), guarda.
24. "Revisar e enviar", da pergunta de sair: enviado tudo (com internet; sem ela, critério 33), o aviso diz quantos e o celular sai; se algum falha, a
    lista fica aberta com o erro e não sai; fechar a lista desiste da saída. Prova: "revisar e enviar, vindo da
    pergunta de sair, termina a saída quando tudo foi enviado" (gancho) e "na pergunta de sair, Revisar e enviar
    manda os pedidos e termina a saída, com o aviso de que foram enviados" (tela), vistos falhando antes; "o aviso
    de quando os pedidos foram enviados e o celular vai sair" (regra), visto falhando antes; "se algum falha, fica
    na lista com o erro e não sai" e "fechar a lista depois de vir da pergunta de sair desiste da saída" (gancho) e
    "se algum pedido não vai, a lista fica aberta com o aviso e o celular não sai" (tela), guardas.
25. Quando a gravação falha, o aparelho fica com as esperas que continuam iguais na tela, e a chave só sai se nem
    essa lista couber. Prova: "com a cota cheia, a gravação que falha deixa no aparelho só as esperas que continuam
    iguais na tela: a 7 guardada volta, a enviada não" e "a espera que mudou na tela (mesma comanda, outra hora) não
    fica na versão velha" (dados, com cota realista: trocar por um texto maior falha, por um menor ou igual passa),
    e "aparelho com a cota cheia: a espera guardada que não mudou continua no aparelho, e a enviada não volta"
    (gancho, com a mesma cota), vistos falhando antes; "se nem a lista menor cabe (armazenamento bloqueado), a
    chave sai do aparelho", "a cópia com o carimbo de outro dono não é regravada na falha: sai do aparelho" e "a
    gravação que falha tira do aparelho a lista velha" (dados), guardas.
26. Com o login do navegador de outra conta, a lista que muda deixa no aparelho só as esperas que continuam iguais;
    a outra pessoa não vê nada, e a dona encontra a que não foi enviada. Prova: "com o login do navegador de outra
    conta, a espera que sai da lista sai do aparelho e a que continua igual fica" (gancho), "deixar só as iguais:
    sai a que saiu da tela, fica a que continua igual, e diz se a tela inteira está no aparelho" e "deixar só as
    iguais não lança, sem dono não mexe em nada, e com o aparelho bloqueado tira a chave" (dados). Vistos falhando
    antes.
27. Com um envio em andamento, pôr em espera não faz nada. Prova: "com um envio em andamento, pôr em espera não faz
    nada" (gancho). Visto falhando antes.
28. Sem conseguir guardar, a pergunta de sair diz que o pedido pode se perder, sem afirmar que todos se perdem.
    Prova: "a explicação de sair só promete guardar quando o celular guardou" (regra) e "sem conseguir guardar no
    celular, a pergunta de sair não promete que a espera fica" (tela), reescritos e vistos falhando antes.
29. O aviso passageiro que troca outro ainda visível mostra o texto novo na hora. Prova: "o aviso que troca outro
    ainda visível aparece na hora" (`Toast.test.jsx`), visto falhando antes; "ao apagar, o último texto fica durante
    a saída do aviso", guarda.
30. O manual diz que "Revisar e enviar" termina a saída, que durante o envio é preciso esperar, e que o pedido pode
    se perder. Prova: "o passo de revisar e enviar diz que o celular sai sozinho, e a dica diz para esperar o envio
    e que o pedido pode se perder" (`celular.esperas.test.js`), visto falhando antes; as conferências dos rótulos
    entre aspas dos manuais, verdes.
31. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` verdes.

### Resíduos
- **Entrar de novo antes de o envio antigo terminar** (texto corrigido no segundo ajuste da revisão, seção 13; o
  anterior dizia que só voltava a espera que estava no caminho, e que conferir resolvia). Acontece quando a tela
  sai no meio do envio sem que o envio morra, e uma tela nova abre antes de ele terminar: o "Abrir caixa" do aviso
  de caixa fechado (o caixa fechou em outro aparelho no meio do envio), um módulo que abre no computador (pela aba
  Mais ou pelo "Melhor no computador" de Configurações), ou a saída por outra aba seguida de uma entrada rápida.
  Voltam para a tela nova **todas** as esperas que o envio antigo ainda não tinha mandado, e não só a que estava no
  caminho. A sonda da revisão: 7 e 9 em espera, Enviar todos com a 7 segurada, a tela sai sem sair do sistema, a
  tela nova abre e mostra 7 e 9, e então a 7 é liberada. O envio antigo manda 7 e 9 e esvazia o aparelho, mas a
  tela nova continua mostrando as duas, com o aviso "Revise e envie", e o "Enviar todos" dela manda 7 e 9 de novo.
  Conferir na folha não evita o dobro: quando a tela nova as mostra, elas ainda não foram, e o envio antigo as
  manda logo depois. Se a lista da tela nova mudar, ela também as grava de volta no aparelho. É diferente do
  recarregar, em que o envio antigo morre junto com a página. O caminho é estreito: o envio dura segundos, e abrir
  o caixa ou um módulo no computador e voltar leva mais que isso. Por que não foi fechado, ver a seção 13.
- **Duas mudanças na mesma espera no mesmo milissegundo** teriam a mesma hora, e a falha de gravação acharia a
  versão velha igual. Mudança é toque de pessoa; não acontece.

### Resultado da verificação do ajuste
31 de 31 critérios em sim. Vinte e três testes novos e três reescritos. Com esqueletos vazios de
`deixarSoAsIguais`, `tirarEsperaDoAparelho` e `textoDeEnviadosAoSair` (para a falha ser de comportamento e não de
import), 16 dos novos e os 2 reescritos de texto falharam pelo motivo certo (a chave apagada, a pergunta abrindo
durante o envio, a espera no aparelho depois de a tela sair, o aviso antigo e o texto antigo); o do aviso
passageiro falhou depois, mostrando o texto do aviso anterior, o que levou ao achado do `Toast`. Os 7 que passavam
antes são guardas. Prova extra: com a linha da retirada pela camada de dados tirada do envio, a sonda falhou;
código restaurado. O teste de dados de `esquecerEsperasGuardadas` saiu com a função. `npm run lint` sem erro e
sem aviso; `npm test` com 692 arquivos e 11232 testes, verde; `npm run build` limpo. Sem migration, sem banco e
sem cenário de banco.


## 13. Segundo ajuste da revisão (2026-12-24)
A revisão independente do ajuste 2 (seção 12, commit `d2ac1de7`) pediu um ponto obrigatório e dois menores. Os três
foram confirmados no código, e o obrigatório também no Chrome sem janela. Nenhuma discordância. O obrigatório e o
menor da saída sem internet foram corrigidos; o menor da tela nova durante o envio teve o texto do resíduo
corrigido, e o motivo de não ter sido fechado está abaixo. Nas outras seções, este ajuste aparece como "segundo
ajuste da revisão".

### O que mudou
- **Obrigatório: o aviso passageiro ficava atrás do aviso de caixa fechado.** O ajuste 2 pôs o `Toast` ao lado da
  `Guarda`, mas os dois são fixos e irmãos, e a Guarda (tela inteira, fundo opaco) tinha z-index 1000 contra 500
  do aviso. O caixa fecha em outro aparelho no meio do envio, a pessoa toca em Sair e nada aparece; o único outro
  botão ali, "Verificar de novo", recarrega e mata o envio. Reproduzido com os CSS reais numa página de 360px:
  `elementFromPoint` no centro do aviso devolvia a Guarda. O teste de tela passava porque o jsdom não calcula
  empilhamento. Agora o aviso tem z-index 1100: acima da Guarda, e ainda abaixo das folhas (9000) e da pergunta
  de sair (9500), como antes em relação a elas. Com isso ficam verdadeiras as quatro afirmações que a revisão
  apontou (seção 1, seção 6, critério 22 e o resíduo do carregando na seção 11), agora com a nota de desde
  quando; o aviso de que não deu para guardar também passa a aparecer no caixa fechado, e só o carregando fica
  sem aviso passageiro.
- **Achado no ajuste: o aviso longo saía cortado dos dois lados.** O `.toast` tinha `white-space: nowrap`. Na
  mesma página de 360px, "Não deu para guardar os pedidos em espera neste celular. Envie antes de sair ou
  recarregar." ia de -81px a 441px. Agora o aviso quebra a linha dentro da tela (`max-width: calc(100vw - 32px)`,
  largura do próprio texto, centralizado): o mesmo aviso fica entre 16px e 344px, em duas linhas, e o aviso curto
  continua do tamanho do texto. É o mesmo princípio do ponto obrigatório (estado sempre visível), e os avisos
  desta rodada são os mais longos do celular.
- **Menor: sem internet, "Revisar e enviar" afirmava um envio que não aconteceu e tirava a pessoa do sistema.** A
  sonda da revisão (sem internet, pergunta de sair, Revisar e enviar, Enviar todos) mostrava "1 pedido enviado.
  Saindo do sistema." e saía 2 segundos depois, mas o pedido só tinha entrado na fila do aparelho, que só sobe com
  alguém no sistema (`useDrenoFilaOffline`): a cozinha ficava sem ele até alguém entrar de novo neste celular com
  internet. Agora, quando algum pedido vai para a fila, a lista fecha, o celular não sai e o aviso diz "Sem
  internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até
  lá." (com mais de um, "2 pedidos ficaram guardados para enviar e vão"). O manual diz o mesmo no passo de
  "Revisar e enviar".
- **Menor: o resíduo "Entrar de novo antes de o envio antigo terminar" dizia menos do que acontece.** Corrigido na
  seção 12: voltam todas as esperas que o envio antigo ainda não mandou, ele as manda logo depois, e conferir na
  folha não evita o dobro.

### Decisões
- **Aviso por cima da Guarda, e não a frase dentro dela.** Uma linha de CSS conserta todos os avisos passageiros
  do caixa fechado (o de esperar o envio e o de que não deu para guardar), no mesmo lugar e com o mesmo desenho
  da tela principal. O valor fica abaixo das folhas, como era, para nenhum aviso passar a cobrir o topo de uma
  folha alta; quem precisa de aviso com folha aberta continua como antes.
- **A guarda do empilhamento lê o CSS** (`Toast.test.jsx`): o z-index do `.toast` tem de ser maior que o do
  `.guarda` e menor que o do `.sair-com-esperas`, e o `.toast` não pode ter `nowrap` e tem de ter a largura
  máxima. É o que o jsdom não vê; a conferência no Chrome fica registrada aqui como prova da tela de verdade.
- **Sem internet, não sair, em vez de sair com uma frase verdadeira.** Sair deixaria o pedido parado no aparelho
  até a próxima entrada; a frase verdadeira só avisaria o problema, e a regra é prevenir antes de avisar. Quem
  precisa sair mesmo assim toca em Sair de novo: a lista de esperas ficou vazia, então sai sem pergunta.
- **"Foi para a fila" vem do retorno das gravações, e não de `redeOnline`.** `addPending` e `updatePending`
  devolvem `offline: true` quando guardam na fila, o que também acontece com o aparelho se achando online (a rede
  cai no meio da gravação) e com o login do navegador trocado em outra aba. `gravarLancamento` devolve a order e
  se alguma gravação foi para a fila; `persistirLancamento` continua devolvendo só a order, então o lançamento
  direto e os testes que o chamam não mudam. Se só parte foi para a fila, o celular também não sai, e o aviso
  conta só os que ficaram.
- **Por que a tela nova durante o envio não foi fechada neste ajuste.** As duas saídas que a revisão sugeriu têm
  custo que ela não pediu: (1) travar as navegações de dentro da tela durante o envio fecha o "Abrir caixa" e os
  módulos que abrem no computador, mas não a saída por outra aba, e prende quem precisa abrir o caixa enquanto o
  envio não termina; (2) um registro, no escopo do módulo, das esperas em envio, que a tela nova pularia ao ler,
  perde pedido: a espera que falha no envio antigo fica no aparelho, a tela nova não a leu, e a primeira mudança
  na lista da tela nova regrava a chave sem ela (`guardarEsperas` troca a lista inteira). Fechar direito pede a
  tela nova esperar o fim do envio antigo antes de ler o aparelho, da mesma família do resíduo das duas abas.

### Arquivos do ajuste
- `src/pages/mobile/chrome/Toast.css` e `Toast.test.jsx` (empilhamento e largura, com a guarda que lê os CSS)
- `src/pages/mobile/hooks/useMobilePage.js` e `useMobilePage.esperasGuardadas.test.jsx` (`gravarLancamento`, a
  saída que não acontece sem internet)
- `src/features/comandas/regras/esperasGuardadas.js` e o teste (`textoDeGuardadosSemInternet`)
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js`
- este spec (seções 1, 6, 9, 11, 12 e esta)

### Critérios novos
32. O aviso passageiro aparece por cima do aviso de caixa fechado e abaixo da pergunta de sair, e quebra a linha
    dentro da largura da tela. Prova: "fica acima da Guarda e abaixo da pergunta de sair" e "quebra a linha dentro
    da largura da tela, em vez de passar dela" (`Toast.test.jsx`, lendo `Toast.css`, `Guarda.css` e
    `SairComEsperas.css`), vistos falhando antes (500 contra 1000, e o `nowrap`). Conferência no Chrome sem janela,
    com os CSS reais numa moldura de 360px: antes, o ponto central do aviso era a Guarda e o aviso longo ia de -81 a
    441px; depois, o ponto é o aviso, os avisos longos ficam entre 16 e 344px em duas ou três linhas, o curto fica
    do tamanho do texto, e com a pergunta de sair aberta o ponto é a pergunta.
33. Sem internet, "Revisar e enviar", da pergunta de sair, não sai: a lista fecha e o aviso diz quantos pedidos
    ficaram guardados para enviar e que a pessoa continue no sistema; o mesmo quando só parte foi para a fila.
    Prova: "sem internet, revisar e enviar, vindo da pergunta de sair, não sai: a tela diz que os pedidos ficaram
    para enviar" e "a internet cai no meio: com algum pedido na fila do aparelho, revisar e enviar também não sai"
    (gancho, 10 segundos passados sem `logout`), e "o aviso de quando, sem internet, os pedidos ficaram para enviar
    e o celular não sai" (regra). Vistos falhando antes.
34. O manual diz que, sem internet, quem revisa e envia continua no sistema até os pedidos irem. Prova: "o passo de
    revisar e enviar diz que, sem internet, a pessoa continua no sistema até os pedidos irem"
    (`celular.esperas.test.js`), visto falhando antes; as conferências dos rótulos entre aspas dos manuais, verdes.
35. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` verdes.

### Resíduos
- **Sair depois do aviso sem internet** sai direto (a lista de esperas está vazia), e os pedidos na fila do
  aparelho só sobem quando alguém entrar de novo neste celular com internet. É o mesmo de qualquer pedido lançado
  sem internet antes desta rodada; enquanto a pessoa está no sistema, o indicador de rede diz "Sem internet, 1
  pedido guardado para enviar". Avisar no Sair que a fila do aparelho tem pedido é assunto da fila offline, não da
  espera.
- **"Enviar todos" fora da pergunta de sair, sem internet,** ainda diz "✓ 1 comanda(s) enviada(s)!", como o
  lançamento direto diz "Pedido enviado com sucesso". É anterior a esta rodada (a revisão também registrou), e o
  indicador de rede mostra que eles estão guardados para enviar.
- **Entrar de novo antes de o envio antigo terminar**: continua, com o texto corrigido na seção 12.
- **Login trocado em outra aba, com internet** (menor da revisão do segundo ajuste): `gravarLancamento` conta como
  "foi para a fila" todo `offline: true`, e esse sinal também vem de quando o login do navegador passou para outro
  estabelecimento em outra aba. Nesse caso o "Revisar e enviar" da pergunta de sair diz "Sem internet, 1 pedido
  ficou guardado...", e as duas metades da frase ficam falsas: há internet, e o pedido só sobe quando o login
  voltar a ser deste estabelecimento. O celular não sai, que é o certo. É raro no celular do garçom (duas abas não
  são o uso normal). Uma frase que não afirme a causa quando `redeOnline` é verdadeiro fecha o caso.

### Resultado da verificação do ajuste
35 de 35 critérios em sim. Seis testes novos (dois da guarda do CSS, dois do gancho, um da regra e um do manual),
todos vistos falhando antes pelo motivo certo: o z-index 500 contra 1000 e o `nowrap` no CSS, "1 pedido enviado.
Saindo do sistema." e "2 pedidos enviados. Saindo do sistema." no gancho, o texto vazio de um esqueleto de
`textoDeGuardadosSemInternet` na regra, e o passo do manual sem a frase. Depois da correção, os seis verdes, e a
conferência no Chrome do critério 32 com o resultado de depois. `npm run lint` sem erro e sem aviso; `npm test`
com 692 arquivos e 11238 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário de banco.

## 14. Integração (rodadas 280 e 281, 2026-12-24)
- Menor da revisão do segundo ajuste: o aviso passageiro visível recebia o toque (`pointer-events: auto`) sem ter
  ação, e com as frases longas ficava em cima do Sair da aba Pedido, que não respondia por 6 segundos. Agora o toque
  passa para o que está embaixo; a guarda em `Toast.test.jsx` lê o CSS e foi vista falhando antes.
- O outro menor (login trocado em outra aba) ficou nos resíduos da seção 13.
- Junção com a rodada 280 sem conflito.

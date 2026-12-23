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
  só para quem saiu, por até 2 horas. "Revisar e enviar" (a ação mais visível) abre a lista de esperas;
  "Cancelar" fica; "Sair mesmo assim" sai. No aviso de caixa fechado a lista de esperas não abre, e a pergunta
  não oferece revisar.
- **Só o necessário vai para o aparelho**: comanda, mesa, nome da comanda e, de cada item, o código do produto,
  nome, preço, quantidade, categoria, se vai para a produção, as escolhas e a observação. Nada do resto do
  produto, nada do aviso de erro da tela, nada de senha, token ou documento de cliente.
- **Dado estragado não derruba a tela**: o que não dá para usar fica de fora, e o que está todo estragado volta
  como lista vazia.
- **Sem conseguir guardar** (aparelho sem espaço, armazenamento bloqueado, ou o login do navegador passou a ser de
  outra conta em outra aba), a tela avisa uma vez, a folha de esperas mostra a linha de aviso no lugar de
  "Guardados neste celular por até 2 horas.", e a pergunta de sair diz que o pedido se perde, em vez de
  prometer que fica.
- **Enviar tira do aparelho cada espera assim que ela chega ao banco.** Quem recarrega no meio do envio (internet
  lenta) não manda de novo para a cozinha a que já foi.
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
  ilegível) não apaga a lista da tela: ela só deixa de ser gravada até ele voltar, e o aviso de que não guardou
  aparece.
- **Decisão: o envio tira do aparelho cada espera que chegou ao banco**, e não só no fim. A espera que falhou
  continua guardada com o aviso de erro na tela (o aviso não vai para o aparelho: é da tentativa que passou).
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
5. Com o login do navegador de outra conta, ou sem estabelecimento, nada é lido nem gravado, e a tela não promete
   guardar. Prova: "com o token de outra conta no navegador (outra aba entrou), não lê nem grava as esperas de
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
  lista, a cópia do aparelho continua certa e fica. Se a lista muda nesse meio tempo, a cópia do aparelho sai e o
  aviso de que não guardou aparece. Quando o dono volta, a lista da tela é gravada de novo, mesmo sem mudança
  (ajuste 1 da revisão).
- **Duas esperas da mesma comanda no aparelho** (dado estragado): volta a primeira.
- **Item com preço em texto, quantidade zero, sem código ou sem nome**: fica de fora; a espera sem nenhum item bom
  fica de fora.
- **Relógio do aparelho mexido**: hora no futuro além da validade não volta.
- **Recarregar com a espera vencida e outra válida**: volta a válida, e o aviso diz as duas coisas numa frase.
- **Recarregar no meio do envio**: volta só o que ainda não chegou ao banco. A espera que estava no caminho
  quando a página recarregou pode ter chegado ao banco sem a resposta voltar; ela volta e o garçom confere na
  folha antes de mandar de novo (o mesmo que acontecia antes com a tela aberta).
- **Pedido lançado de novo pela página do caixa** (sem internet): ao voltar, a espera volta também; o manual diz
  para tirá-la da lista antes de enviar.
- **Caixa fechado com espera guardada**: "Verificar de novo" recarrega, a espera continua guardada e aparece
  quando o caixa abrir; "Sair" pergunta sem oferecer revisar.
- **Saída automática por inatividade ou pelo teto de 8 horas**: sem pergunta, as esperas ficam guardadas.
- **Aparelho sem espaço depois de ter guardado**: o aviso aparece uma vez, e a lista que estava no aparelho sai
  dele (ajuste 1 da revisão); quando volta a guardar, o próximo problema avisa de novo.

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
- **A tela não promete o que não fez**: sem conseguir guardar, a pergunta diz que o pedido se perde, em vermelho,
  e a folha de esperas troca "Guardados neste celular por até 2 horas." pelo aviso.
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
  é que o pedido se perde, e a promessa fica verdadeira com uma regra só.
- **O mesmo caminho pelo login de outra conta** (achado no ajuste, mesmo problema): com o login do navegador de
  outra conta, a gravação é pulada; se a lista muda nesse meio tempo (por exemplo, uma espera enviada), a cópia do
  aparelho ficava velha e trazia a espera de volta quando a pessoa entrava de novo. Agora a cópia sai
  (`esquecerEsperasGuardadas`, que só apaga chave de espera e nunca lê). Sem mudança na lista, a cópia continua
  certa e fica, para quem sai e volta não perder nada.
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
16. A gravação que falha tira do aparelho a lista que estava: a espera que chegou ao banco não volta depois de
    recarregar. Prova: "a gravação que falha tira do aparelho a lista velha, para ela não trazer de volta o que já
    foi enviado" (dados) e "aparelho sem espaço no meio do trabalho: a espera que chegou ao banco não volta depois
    de recarregar" (gancho, o cenário da revisão: a 7 guardada, a gravação seguinte falha, a 7 chega ao banco, a 9
    falha, e ao remontar nada volta). Vistos falhando antes.
17. Com o login do navegador de outra conta, a lista que muda sai do aparelho, e a que não muda fica. Prova: "com o
    login do navegador de outra conta, a lista que muda sai do aparelho: a espera enviada não volta" (gancho) e
    "esquecer as esperas de uma chave tira só ela do aparelho, e só chave de espera" (dados). Vistos falhando
    antes.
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
  falha com a tela no carregando ou no aviso de caixa fechado, o aviso passageiro sai sem ninguém ver. A folha de
  esperas e a pergunta de sair continuam dizendo que não guardou. Esperar a tela principal, como o aviso da volta,
  faria os dois avisos disputarem o mesmo lugar no mesmo instante; fica para quando houver mais de um aviso por
  vez.

### Resultado da verificação do ajuste
21 de 21 critérios em sim. 10 testes novos: 9 vistos falhando antes pelo motivo certo (com um esqueleto vazio de
`esquecerEsperasGuardadas`, para a falha ser de comportamento e não de import) e o guarda do combo bom, que
passava antes de propósito. O caso "campos de tipo errado saem do item" deixou de levar o combo, que agora tem
teste próprio. `npm run lint` sem erro e sem aviso; `npm test` com 691 arquivos e 11210 testes, verde;
`npm run build` limpo. Sem migration e sem cenário de banco.

# Rodada 301: QR Code na mesa, com cardápio, chamar o garçom e pedir a conta

## 1. Escopo
O cliente sentado chama o garçom com a mão e espera o cardápio de papel. O que muda:

- **A página do cliente**, `/mesa/<código>`, aberta pela câmera do celular, sem baixar nada e sem cadastro: o nome, o logo e
  as cores do estabelecimento, a mesa bem à vista, o cardápio do salão por categoria com preço, foto e descrição, busca, e
  dois botões grandes presos embaixo, **Chamar o garçom** e **Pedir a conta**. Depois do toque a página diz o que aconteceu,
  a hora e o que esperar ("O garçom foi avisado às 20:14", "Já vamos até a sua mesa. Não precisa chamar de novo."), mostra
  sozinha quando alguém viu, e trava o botão enquanto o pedido está aberto, até cinco minutos sem resposta (ajuste 1), e por
  dois minutos depois de atendido.
- **A equipe vê** a mesa que chamou numa faixa em destaque no alto da Frente de Caixa (Lista, Mapa e Comandas abertas) e da
  aba Comandas do celular, com há quanto tempo, quem espera há mais tempo primeiro. No Mapa a mesa acende. O aviso e o som
  são os da conta pedida. **Já vou** tira o destaque de todos os aparelhos e a mesa fica sabendo. A conta pedida pelo cliente
  entra na lista de quem pediu a conta, e o cartão diz "O cliente pediu pelo celular".
- **O dono configura** em Configurações, Mesas, botão QR Code na mesa: marca as categorias com a prévia ao lado, liga, e
  imprime os QR Codes de todas as mesas ou de uma, seis por folha A4, para recortar. Troca o código de uma mesa com
  confirmação. No celular, liga e desliga.
- **No banco**, migration `20270421_qr_code_na_mesa.sql`: quatro tabelas, três funções abertas para visitante e cinco da
  equipe.

## 2. Fora de escopo
- O cliente fazer pedido, e ver os itens ou o total da conta (decisão tomada antes da rodada).
- Quantas pessoas dividem, forma de pagamento, Pix na mesa.
- Mostrar as opções de um produto (sabor, tamanho) e os adicionais.
- Notas de atualização, backlog, manual do sistema, histórico do loop e a aplicação da migration: integração e dono.

## 3. Decisões
- **Só o código identifica a página.** São 128 bits aleatórios em 22 letras, não é o número da mesa e não diz de que loja é.
  Mora em tabela própria que ninguém lê pelo app: em `mesas` ele iria no tempo real para todos os aparelhos. A gestão o
  recebe pela função `codigos_das_mesas`.
- **O QR Code que não vale responde sempre igual** (nada), seja antigo, de mesa excluída, desligado, sem o módulo Mesas e
  comandas no plano, com a mensalidade bloqueada ou inventado. A página mostra uma frase só.
- **A resposta ao visitante tem uma lista fechada de campos**: identidade, mesa, cardápio (nome, preço, categoria, foto,
  descrição, se acabou, o que vem no combo) e a situação dos dois botões (estado, hora, segundos que faltam). Nenhum id,
  custo, estoque, comanda, total, nome de cliente ou de funcionário. A guarda SQL trava essa lista.
- **O chamado é uma linha por mesa e motivo, regravada a cada vez** (a coluna `vez` sobe). A tabela não cresce com os
  chamados, então abuso não a enche e não é preciso faxina. O preço é não guardar o histórico dos chamados (resíduo 3).
- **Um botão só, "Já vou".** O pedido aceitava "Já vou" ou "Atendido"; com os dois a pessoa teria de escolher, e a mesa só
  precisa saber que alguém viu.
- **Com o caixa fechado o chamado não entra.** Ninguém da equipe vê a tela de comandas nessa hora, então dizer "o garçom foi
  avisado" seria mentira. Também tira o efeito de quem chama de casa de madrugada. O cardápio continua abrindo.
- **O limite por origem cresce com o número de mesas** (30 em dez minutos, ou uma por mesa quando há mais de 30), porque o
  salão inteiro costuma sair pelo mesmo Wi-Fi. O freio que segura o abuso é o de um chamado aberto por mesa; o da origem
  segura quem tem vários códigos. Só o chamado que entra conta.
- **Pedir a conta pergunta antes; chamar o garçom, não.** A conta trazida por um toque sem querer interrompe o jantar, e o
  cliente não tem como desfazer.
- **Mais de uma comanda na mesa vira chamado.** Comanda sem item não conta. "5", "05", "Mesa 5" e "mesa nº 5" são a mesma
  mesa. Com as mesas 5 e 05 cadastradas, a comanda "05" é da 05, e a "Mesa 5", que serve para as duas, vira chamado.
- **`pedir_conta` foi dividida, sem mudar nenhuma recusa.** O corpo comum é `registrar_pedido_de_conta`, só do servidor. A
  porta da equipe continua conferindo quem pede antes de tudo. `pedido_de_conta_json` ganhou `origem`.
- **`pedido_por` do cliente é "O cliente"**, para a aba aberta na versão antiga escrever "O cliente avisou" e a folha do
  celular "O cliente avisou o caixa": continua verdade e continua português.
- **A conta pedida pelo cliente avisa também o garçom sem Frente de Caixa.** Na rodada 252 ele não era avisado porque era ele
  quem pedia.
- **O cardápio inclui os combos**, na arrumação da Frente de Caixa: na categoria do produto principal, e o que substitui o
  produto no lugar dele. Sem isso, onde o combo substitui o produto a mesa mostraria um preço que o salão não pratica.
- **Nenhuma categoria vem marcada**, e a chave de ligar só acende com pelo menos uma: o dono vê a prévia antes de o cliente
  ver qualquer coisa. Categoria nova ou renomeada fica de fora até ser marcada, que é o lado seguro do erro.
- **A folha impressa é preto no branco e sem logo**: logo claro, feito para fundo escuro, sumiria no papel.
- **O cliente não abre canal ao vivo**: consulta a cada 15 segundos com alguém esperando, a cada minuto parado, e nada com a
  tela escondida.

**Por que é intuitivo.** O cliente chega vendo o que foi buscar, o cardápio, e tem embaixo do polegar só dois botões, com o
nome do que ele diria em voz alta. Não há menu, passo, conta nem palavra do sistema. A resposta aparece colada no botão que
ele tocou, com a hora e o que esperar, e nunca diz que avisou quando não avisou. Para a equipe, a frase é a da mesa ("Mesa 5,
Chama o garçom há 3 min") e o único botão é a resposta que o garçom daria. Para o dono, três passos numerados na ordem em que
ele precisa deles, com o celular do cliente desenhado ao lado e mudando a cada marca; imprimir só aparece quando o papel já
vai funcionar.

## 4. Arquivos
- Banco: `supabase/migrations/20270421_qr_code_na_mesa.sql` (nova), `supabase/schema.sql` (os trechos das mesas, das funções,
  da RLS e do tempo real), `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql` (a tabela nova nas duas listas),
  `scripts/cenarios-banco/181-qr-code-na-mesa.sql` (novo) e a lista de `rodar.sh`.
- `src/features/qrNaMesa/` (nova): `dados/` (a página, os chamados, a configuração), `regras/`, `hooks/useChamadosDaMesa.js`
  e `useQrNaMesa.js`, `componentes/CardapioDaMesa.jsx` e `MesasChamando.jsx`, `desktop/QrNaMesaPainel.jsx` e
  `FolhaDeQrCodes.jsx`.
- `src/pages/mesa/` (nova): `MesaPage.jsx`, `BotoesDaMesa.jsx`, `useMesaPublica.js`. Rota em `src/app/rotas/mesaPublica.jsx`.
- `src/features/contaPedida/`: a origem do pedido na leitura, na regra e no selo.
- `src/features/pdv/desktop/`: `index.jsx`, `pdv/CabecalhoPdv.jsx`, `MesaMapView.jsx`, `PDVView.css`.
- `src/pages/MobilePage.jsx` e `src/pages/mobile/`: `useMobilePage.js`, `BottomNav.jsx`, `ComandasTab.jsx`,
  `ContaDaComanda.jsx`, `SecaoMesas.jsx` e `CartaoQrNaMesa.jsx` (novo).
- `src/features/mesas/desktop/`: o botão em `MesasAdmin.jsx` e o aviso em `ConfirmarExclusaoMesa.jsx`.
- Fora do território escrito, por necessidade: `src/features/sessao/regras/paginaSemLogin.js` (a página não usa o login de
  quem está no mesmo aparelho) e `src/main.jsx` (não registra o service worker nesta página).
- Guardas: `src/lib/qrCodeNaMesaSqlGuard.test.js` (nova), `src/lib/paginaDeImpressaoGuard.test.js` (nova, ajuste 1) e
  `src/lib/pedirAContaSqlGuard.test.js` (acompanha o corpo extraído).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md`: a seção QR Code na mesa e duas linhas de permissões.

## 5. Critérios de aceite
1. Nasce desligado, só a gestão ativa no cadastro configura, com a mensalidade em dia, e ligar exige o módulo no plano e uma
   categoria com produto. A gerente rebaixada com o token antigo não configura nem pega os códigos. Prova: bloco 1 do
   cenário 181; "configurar, ver os códigos..." na guarda.
2. Um código por mesa, com 128 bits, que ninguém lê direto da tabela. Trocar ou excluir a mesa mata o antigo na hora, e a mesa
   recriada com o mesmo número não o ressuscita. Prova: bloco 2.
3. O cardápio é o do salão, só nas categorias escolhidas, sem insumo, desligado, sem preço nem produto de outra loja, com o que
   acabou marcado; a prévia do dono é igual ao que o cliente recebe. Prova: bloco 3; "a prévia acompanha a escolha..." em
   `QrNaMesaPainel.test.jsx`.
4. A resposta tem só os campos da seção 3, e todo QR Code que não vale responde igual. Prova: bloco 3; "a resposta tem só estas
   chaves" na guarda.
5. O visitante alcança três funções e nenhuma tabela. Prova: bloco 8; "são só as três funções da página..." na guarda.
6. Um toque chama; repetir devolve o mesmo sem gravar; cinco minutos sem resposta e a mesa insiste (critério 21); dois minutos depois de atendido; duas horas para vencer; caixa fechado
   não aceita; limite por origem que cresce com o salão. Prova: bloco 4; dois visitantes na mesma mesa e quarenta chamados ao
   mesmo tempo (seção Resultado).
7. Pedir a conta: com uma comanda, pedido de conta com origem cliente; com mais de uma ou com dúvida, chamado; sem pedido, frase.
   "5", "05" e "Mesa 5" são a mesma. Prova: bloco 5.
8. A equipe pede a conta como antes, com as mesmas recusas. Prova: o cenário 142 inteiro, sem mudança, e o bloco 6.
9. Atende quem tira pedidos ou tem a Frente de Caixa; a tela atrasada não encerra o chamado novo; outra loja não vê nem atende.
   Prova: bloco 7.
10. Nada roda na venda: sem gatilho nem chave estrangeira para `pending`, e gravar na comanda não espera um pedido de conta
    aberto em outra conexão. Prova: bloco 9; "nada daqui grava, trava ou se pendura..." na guarda; seção Resultado.
11. A página diz o que aconteceu, com a hora, mostra quando alguém viu, e não deixa repetir. Prova: "chamar o garçom" e "pedir a
    conta" em `MesaPage.test.jsx`.
12. Sem internet, falha do servidor e QR Code antigo têm frase própria, e ela nunca diz que avisou sem ter avisado. Prova:
    "quando não abre" e "sem internet não diz que avisou..." em `MesaPage.test.jsx`.
13. A mesa que chamou aparece na Lista, em Comandas abertas, no Mapa e no celular, com o tempo; o aviso é o de sempre; quem está
    cobrando não é interrompido; Já vou tira de todos. Prova: `PDVView.mesasChamando.test.jsx`,
    `MobilePage.mesasChamando.test.jsx`, `MesaMapView.test.jsx`, `MesasChamando.test.jsx`.
14. A conta do cliente entra no lugar da conta pedida e diz que foi o cliente, também para o garçom. Prova: "a conta que o
    cliente pediu..." no computador e no celular; "quem pediu a conta" nas regras.
15. O dono marca, vê a prévia, liga, imprime todos ou um, e troca com confirmação. Prova: `QrNaMesaPainel.test.jsx`.
16. Só a folha sai no papel, seis por página, e a câmera lê. Prova: o PDF gerado pelo Chrome (seção Resultado).
17. Quem está logado no mesmo aparelho não perde a sessão ao abrir a página, e a marca dela não fica guardada. Prova:
    `paginaSemLogin.test.js`; "não grava a marca no aparelho..."; a prova de ponta a ponta (seção Resultado).
18. Sem a migration, a Frente de Caixa e o celular são os de sempre e nenhum canal abre. Prova: "banco sem a migration" no
    gancho; "sem a migration a tela é a de sempre".
19. A migration aplica duas vezes e o chamado chega nos dois modos do tempo real; o código e a configuração, nunca. Prova: bloco
    9 e o fim do `rodar.sh`.

## 6. Edge cases
- **Cliente que saiu e continua com a página aberta**: pode chamar o garçom para a mesa. O pedido de conta só existe com comanda
  aberta, e a resposta não conta nada da conta. Se incomodar, o dono troca o código.
- **Duas pessoas da mesma mesa**: as duas veem o mesmo chamado, com a mesma hora.
- **Mesa excluída com chamado aberto**: o chamado sai dos aparelhos junto.
- **Resposta que se perdeu depois de o banco receber**: a página diz que não conseguiu e confere em seguida; se o aviso chegou,
  ela se corrige sozinha.
- **Relógio do celular do cliente errado**: a hora vem pronta do banco, no fuso do estabelecimento, e o intervalo vem em
  segundos.
- **Todas as comandas pagas**: a situação da conta volta ao começo, e o cliente seguinte não vê o pedido do anterior, nem
  depois de ter a comanda dele (ajuste 1).
- **Cliente que senta depois de um chamado sem "Já vou"**: lê a hora do chamado do anterior por até duas horas, com o botão
  solto e "Se ninguém veio ainda, toque em Chamar de novo.".
- **Conta pedida pelo cliente e item lançado depois**: "+2 itens depois do pedido", como na rodada 252.
- **Conta que a equipe pediu e ela mesma cancelou**: a página não mostra, porque o cliente não pediu nada. A que o cliente pediu e
  a equipe cancelou aparece como cancelada por dez minutos.
- **Comanda paga no instante do pedido**: "Ainda não há nenhum pedido nesta mesa", e nada fica marcado.
- **Cardápio com a categoria escolhida esvaziada**: "O cardápio ainda está sendo preparado. Peça ao garçom.", com os botões.
- **Estabelecimento sem endereço válido na internet**: a tela não imprime QR Code que não abriria, e diz por quê.
- **App instalado na versão antiga, no aparelho da equipe**: até atualizar, abrir o QR Code cai na tela de login. O celular do
  cliente não tem o app, e recebe sempre a versão nova.

## 7. Ordem segura de publicação
1. Deploy do app. Sem a migration nada muda para ninguém; o botão QR Code na mesa abre e diz que ainda não está disponível.
2. Aplicar `20270421_qr_code_na_mesa.sql` no SQL Editor. Ela troca `pedir_conta` por uma versão com as mesmas recusas, e a tela
   antiga continua servindo.
3. Conferir só lendo: `SELECT count(*) FROM public.mesa_qr_config;` (zero) e
   `SELECT has_table_privilege('anon', 'public.mesa_qr_codigos', 'SELECT');` (falso). E se a loja já abriu o caixa alguma vez:
   `SELECT tenant_id, value FROM public.config WHERE key = 'caixa_aberto';`. A que não aparece precisa abrir uma vez.
4. Atualizar os aparelhos do salão **antes** de o dono ligar: a aba antiga mostra a conta pedida pelo cliente, mas não mostra a
   mesa que chamou.
5. Só então ligar, imprimir e colocar nas mesas.

Para parar tudo sem mexer em código: desligar em Configurações, Mesas (ou `UPDATE public.mesa_qr_config SET ligado = false`).
Para voltar atrás no banco: apagar as funções e tabelas novas; `pedir_conta` pode ficar como está.

## 8. Resíduos e próximos passos
1. **O cliente fazer o pedido pela mesa** é o próximo passo, e pede decidir quem confirma antes de ir para a cozinha.
2. **O peso da página.** O código próprio dela é pequeno (cerca de 11 kB, mais 7 kB de estilo), mas o app ainda carrega junto o pacote
   principal, com as telas da equipe (cerca de 680 kB de código e 800 kB de estilo, antes de comprimir), como já acontece no
   cardápio do delivery. Separar as telas da equipe em pacotes sob demanda melhora as duas páginas, e é rodada própria. O
   service worker, que baixaria mais 2,7 MB, já não é registrado aqui.
3. **Histórico dos chamados** (quantos por noite, tempo até atender) não é guardado. Se o dono quiser o número, é uma tabela à
   parte com limpeza.
4. **O botão do navegador de imprimir** depende da impressora ligada ao computador; no celular a impressão não é oferecida.
5. **As opções do produto** (sabor, tamanho) não aparecem: o preço é o de base, como no cartão do delivery.
6. **O caixa em outra tela do sistema não é avisado**, como na rodada 252.
7. **O Palm do Wi-Fi do caixa** (página da Ponte) não mostra os chamados, pelo mesmo motivo do resíduo 2 da rodada 252.
8. **O endereço aberto vai no registro de erros** (Sentry) se a página falhar, com o código da mesa. É registro nosso, e o código
   só chama o garçom; mascarar mexe em `src/lib/observabilidade.js`, fora desta rodada.
9. **O manual do sistema** ainda não fala do QR Code: fica com a integração. O texto precisa dizer que a mesa pode chamar de
   novo depois de cinco minutos sem "Já vou".
10. **Computador com o relógio adiantado menos de duas horas** mostra a espera maior do que ela é ("há 1h" num chamado de
    agora) e tira o chamado mais cedo, como já acontece com o tempo da comanda e da conta pedida. O chamado sempre aparece.
11. **Quem insiste volta para o fim da fila** da equipe, porque o tempo conta do último toque. Guardar também a hora do
    primeiro diria "há 1h50" de uma mesa que talvez já tenha sido atendida, que era o defeito.

## Resultado do build (2026-12-24)
19 de 19 critérios em sim. Vistos falhando antes, pelo motivo certo: no cenário 181, sem a migration, "relation
public.mesa_qr_codigos does not exist"; no app, os módulos novos não carregavam, treze testes da Frente de Caixa e do celular
caíram porque não havia faixa, marca, aviso nem canal, as rotas não tinham `/mesa/:codigo`, e a página da mesa contava como
página com login. O caso da conta cancelada pela equipe foi achado na releitura do código, e o cenário falhou antes de a
migration mudar. As guardas acusam onze mutantes da migration, entre eles: tabela aberta ao visitante, QR Code desligado
valendo, custo ou nome de gente na resposta, atender sem o recorte da loja, códigos sem a conferência da gestão, função da
gestão aberta ao visitante, código curto, escolher uma comanda entre várias e travar a linha da comanda.

Testes novos: 148, e 120 conferências no cenário 181. `npm run lint` sem erro; `npm test` 712 arquivos e 11761 testes, verde;
`npm run build` limpo; `npm run cenarios-banco` 3082 conferências, 0 falhas, com a migration aplicando duas vezes. O cenário 142,
da conta pedida pela equipe, passa sem nenhuma mudança.

Conferido também à mão, fora dos testes:
- **Concorrência no banco**: com um pedido de conta do cliente ainda sem terminar em outra conexão, gravar na comanda não esperou
  (30 ms, com limite de 500 ms); o segundo celular da mesma mesa esperou o primeiro e recebeu "já avisado"; quarenta chamados ao
  mesmo tempo em vinte mesas deram vinte chamados e vinte repetições, e uma linha por mesa.
- **Ponta a ponta**, o build de produção no Chrome contra o banco dos cenários, com o papel de visitante: a página abriu, chamou o
  garçom e pediu a conta com três chamadas ao banco, sem ler tabela, sem registrar o service worker, e o login guardado no
  mesmo navegador continuou lá.
- **Impressão**: o PDF de 14 mesas saiu em 3 folhas A4, seis por folha, sem nada da tela do sistema (a regra de impressão do cupom
  fiscal, que esconde tudo, estava carregada junto). Um leitor de QR Code leu os seis da primeira folha, também com a imagem
  reduzida a 45 pontos por polegada.
- **Telas**, por imagem, em 1280 px e em 500 px, nos temas escuro e claro. Isso corrigiu a largura da faixa das mesas, que quebrava
  a frase em três linhas, e juntou os passos 1 e 2 ao lado da prévia.
- **Peso no banco**, com 400 produtos e 80 comandas abertas: a página em 25 ms, a consulta de tempos em tempos em menos de 20 ms.

Migration ainda não aplicada no Supabase.

## Ajuste 1 da revisão (2026-12-24)
O revisor independente apontou dois pontos obrigatórios e três menores. Os cinco se confirmaram no código e entraram. Na
conferência apareceram mais dois, da mesma área, que também entraram. A migration ainda não foi aplicada em lugar nenhum, então
mudou no próprio arquivo.

**Obrigatórios**
1. **A tela do QR Code mudava o papel do cupom fiscal.** O `@page` estava solto, e vale para o documento inteiro até recarregar.
   Agora a página tem nome (`@page folha-qr`) e só a folha a pede (`page: folha-qr`). Preferi isso ao `<style>` posto e tirado na
   hora: se o navegador não conhece página com nome, a folha sai no papel escolhido e o cupom continua certo. Refeito no Chrome
   159, com o CSS do build e papel pedido de 80 x 200 mm: o cupom sai em 80 x 200 mm sozinho, em 210 x 297 mm com o CSS antigo,
   e de novo em 80 x 200 mm com o novo. As 14 mesas saem em 3 folhas A4 (6, 6 e 2), com o papel padrão em A4, em Carta e na
   bobina. A guarda `paginaDeImpressaoGuard` recusa `@page` sem nome em qualquer CSS do app, e nome que ninguém usa.
2. **A mesa ficava até duas horas sem conseguir chamar.** Sem resposta em **cinco minutos**, o botão se solta ("Chamar de novo")
   e a frase deixa de prometer: "Se ninguém veio ainda, toque em Chamar de novo.". Insistir renova a mesma linha (`vez` mais um,
   hora de agora), passa pelo limite por origem, e a equipe recebe o aviso e o som outra vez. A tela atrasada que tocar em "Já
   vou" no chamado de antes não encerra o renovado. `de_novo_em` passa a vir também em `esperando`.
   - A conta com mais de uma comanda, que é um chamado, segue a mesma regra. Insistir renova o chamado aberto, mesmo que tenha
     sobrado uma comanda só: abrir um pedido ao lado dele deixaria a mesa duas vezes na tela.
   - A conta de **uma** comanda não se repete (`de_novo_em` nulo). Ela já está na lista do caixa, primeiro quem espera há mais
     tempo, até alguém entregar ou a comanda ser paga, então não se perde. O que faltava era dizer o que fazer: a página agora
     diz "Se demorar, chame o garçom.", e esse botão está livre.

**Menores**
3. **A conta já paga saía da página do cliente, e não da tela da equipe.** O chamado de conta passa a guardar de quais comandas é
   (coluna `comandas`, sem chave estrangeira) e vale enquanto uma delas está aberta, dos dois lados. É melhor do que comparar a
   mesa de novo no app: não repete a leitura tolerante em dois lugares e resolve o ponto 6.
4. **O relógio do computador da equipe escondia o chamado.** O vencido agora não sai do banco (regra de leitura da tabela), e o
   aparelho não precisa julgar: se a hora parece vencida ou no futuro, errado é o relógio dele, e a espera conta da chegada.
5. **Loja que vende sem nunca ter aberto o caixa.** O comentário da migration foi corrigido, e o passo 2 da configuração avisa: "O
   caixa ainda não foi aberto. Até lá o cliente vê o cardápio, mas não consegue chamar o garçom nem pedir a conta.", com o botão
   Abrir caixa. Ele importa: nessa loja o menu mostra Fechar Caixa, e não haveria por onde abrir. No celular, o cartão diz a
   mesma coisa e manda ao computador. O banco continua tratando a falta da chave como caixa fechado, como `abrir_caixa` faz.

**Achados na conferência**
6. **O cliente seguinte não conseguia pedir a conta.** Com um chamado de conta sem resposta, pagas as comandas do anterior, a
   situação voltava ao começo só até o cliente novo fazer o próprio pedido. Aí ele lia "A conta foi pedida" com a hora do outro, e
   o botão travava. Resolvido pelo ponto 3.
7. **A página da mesa se redesenhava sem parar.** O efeito que solta o botão dependia da hora que ele mesmo atualizava. O relógio
   parado dos testes escondia; com ele andando, foram 101 desenhos no teste em vez de 2. O mesmo efeito também só soltava sozinho
   o primeiro dos dois botões.

**Critérios novos**
20. Abrir o painel do QR Code não muda o papel de nenhuma outra impressão, e a folha continua A4 com seis por página. Prova:
    `paginaDeImpressaoGuard.test.js` e os PDFs descritos acima.
21. Sem resposta em cinco minutos a mesa insiste, na mesma linha, com a hora de agora, contando no limite por origem, e a equipe é
    avisada outra vez. Prova: "sem resposta...", "insistir com 110 minutos..." e "nem para insistir" no bloco 4 do cenário 181;
    "o garçom veio sem tocar em Já vou..." e "quem senta depois..." em `MesaPage.test.jsx`; "a mesa que insiste..." em
    `useChamadosDaMesa.test.jsx`; a guarda SQL.
22. A conta de uma comanda não se repete, e a página diz o que fazer se demorar. Prova: "demorou? o pedido continua..." no bloco 5;
    "pergunta antes..." em `MesaPage.test.jsx`.
23. A conta com mais de uma comanda some das duas telas quando as comandas de quem pediu são pagas, e não volta com o pedido do
    cliente seguinte, que pede a dele. Prova: "pagas as duas...", "nem depois de fazer o próprio pedido..." e "vai direto na comanda
    dele" no bloco 5; "a conta pedida por aqui sai sozinha..." nas regras; "a conta de uma mesa com duas comandas..." no gancho.
24. O chamado aparece e avisa em qualquer aparelho, com o relógio adiantado ou atrasado, e o vencido não chega a nenhum. Prova:
    "computador com o relógio..." nas regras; "com o relógio do computador adiantado..." no gancho; "o chamado vencido não chega à
    equipe..." no bloco 7.
25. Onde o caixa nunca foi aberto, quem liga o QR Code fica sabendo e tem por onde abrir. Prova: "o caixa que ninguém abriu ainda" em
    `QrNaMesaPainel.test.jsx`; "ligado com o caixa que ninguém abriu ainda..." em `CartaoQrNaMesa.test.jsx`.
26. Parada, a página do cliente não se redesenha, e cada botão se solta na sua hora. Prova: `BotoesDaMesa.test.jsx`; "os dois botões
    esperando..." em `MesaPage.test.jsx`.

**Resultado do ajuste.** 26 de 26 critérios em sim. Vistos falhando antes, pelo motivo certo: 22 testes do app e das guardas, entre
eles o do redesenho (101 desenhos), e, no cenário 181 contra a migration anterior, 16 conferências. Testes novos no ajuste: 26 (174 na rodada),
e 15 conferências a mais no cenário 181 (135). `npm run lint` sem erro; `npm test` 714 arquivos e 11787 testes, verde; `npm run build`
limpo; `npm run cenarios-banco` 3097 conferências, 0 falhas, com a migration aplicando duas vezes e o cenário 142 sem mudança. Cinco
mutantes da migration (nunca soltar, a conta do anterior voltar, abrir pedido ao lado do chamado, o vencido sair do banco e insistir
sem gravar) são acusados pelo cenário e pela guarda. Oito celulares da mesma mesa insistindo no mesmo instante deram um aviso, sete
"já avisado" e uma linha só. Migration ainda não aplicada no Supabase.

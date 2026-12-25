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
- **Mais de uma comanda na mesa vira chamado.** O pedido de uma não responde pelas outras: ele só é a situação da mesa quando
  nenhuma falta, e o chamado leva só as que ainda não pediram (ajuste 2). O chamado, esse sim, é da mesa inteira, também para
  a comanda que chega depois dele (ajuste 3). Comanda sem item não conta. "5", "05", "Mesa 5" e
  "mesa nº 5" são a mesma mesa. Com as mesas 5 e 05 cadastradas, a comanda "05" é da 05, e a "Mesa 5", que serve para as duas, vira chamado.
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
- `src/pages/mesa/` (nova): `MesaPage.jsx`, `BotoesDaMesa.jsx`, `useMesaPublica.js` e `useBuscaEmFoco.js` (ajuste 3). Rota em
  `src/app/rotas/mesaPublica.jsx`.
- `src/features/contaPedida/`: a origem do pedido na leitura, na regra e no selo.
- `src/features/pdv/desktop/`: `index.jsx`, `pdv/CabecalhoPdv.jsx`, `MesaMapView.jsx`, `PDVView.css`.
- `src/pages/MobilePage.jsx` e `src/pages/mobile/`: `useMobilePage.js`, `BottomNav.jsx`, `ComandasTab.jsx`,
  `ContaDaComanda.jsx`, `SecaoMesas.jsx` e `CartaoQrNaMesa.jsx` (novo).
- `src/features/mesas/desktop/`: o botão em `MesasAdmin.jsx` e o aviso em `ConfirmarExclusaoMesa.jsx`.
- Fora do território escrito, por necessidade: `src/features/sessao/regras/paginaSemLogin.js` (a página não usa o login de
  quem está no mesmo aparelho). No ajuste 2, pedidos por ele: `src/lib/instalacaoDoApp.js` (novo), `src/main.jsx` e
  `vite.config.js` (a página de cliente não instala o service worker, e a da mesa vem sempre da rede) e
  `src/lib/observabilidade.js` (o código da mesa não vai para o registro de erros).
- Guardas: `src/lib/qrCodeNaMesaSqlGuard.test.js` (nova), `src/lib/paginaDeImpressaoGuard.test.js` (nova, ajuste 1),
  `src/lib/pedirAContaSqlGuard.test.js` (acompanha o corpo extraído) e `src/lib/cardapioEFiscalSoGestaoAtivaSqlGuard.test.js`
  (só a lista das migrations conferidas, porque as travas de `mesas` têm o mesmo final de nome).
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
- **App guardado na versão antiga, no aparelho da equipe ou do cliente que já abriu o cardápio online**: na primeira leitura
  logo depois da publicação o aparelho entrega a versão guardada, que não conhece a página, e cai na tela de login. Sai
  sozinho com as abas fechadas: a leitura seguinte já abre a mesa. Provado no Chrome (ajuste 2). Quem nunca abriu o cardápio
  online recebe sempre a versão nova, e quem já está na versão nova também, porque a página da mesa vem sempre da rede.
- **A comanda que pediu a conta passou para outra mesa**: a equipe vê a mesa de agora. O cliente que lê o QR Code da mesa nova
  não vê o pedido feito na antiga, e pode pedir de novo. Se ela pediu por chamado, ele continua sendo o da mesa antiga, e pode
  se perder (resíduo 13).
- **Quem senta e insiste num chamado sem "Já vou" do cliente anterior** entra na fila com a espera dele, por até duas horas do
  último toque. Vem antes de quem chamou depois, que é o lado seguro do erro.

## 7. Ordem segura de publicação
1. Deploy do app. Sem a migration nada muda para ninguém; o botão QR Code na mesa abre e diz que ainda não está disponível.
2. Aplicar `20270421_qr_code_na_mesa.sql` no SQL Editor. Ela troca `pedir_conta` por uma versão com as mesmas recusas, e a tela
   antiga continua servindo. Se vier "canceling statement due to lock timeout", alguém estava com o mapa de mesas aberto naquele
   instante: nada mudou, e é só rodar de novo.
3. Conferir só lendo: `SELECT count(*) FROM public.mesa_qr_config;` (zero) e
   `SELECT has_table_privilege('anon', 'public.mesa_qr_codigos', 'SELECT');` (falso). E se a loja já abriu o caixa alguma vez:
   `SELECT tenant_id, value FROM public.config WHERE key = 'caixa_aberto';`. A que não aparece precisa abrir uma vez.
4. Atualizar os aparelhos do salão **antes** de o dono ligar: a aba antiga mostra a conta pedida pelo cliente, mas não mostra a
   mesa que chamou.
5. Só então ligar, imprimir e colocar nas mesas, **de preferência alguns dias depois de publicar**. O celular de quem já abriu o
   cardápio online guarda a versão antiga do app, e a primeira leitura do QR Code cairia no login da equipe. Ele se atualiza
   sozinho na próxima vez que a pessoa abre o cardápio online e fecha as abas. Ligar no mesmo dia não quebra nada: para
   esses clientes, fechar a aba e ler o QR Code outra vez resolve.

Para parar tudo sem mexer em código: desligar em Configurações, Mesas (ou `UPDATE public.mesa_qr_config SET ligado = false`).
Para voltar atrás no banco: apagar as funções e tabelas novas; `pedir_conta` pode ficar como está. As três regras de `mesas` são
à parte, e valem sem o QR Code; para tirá-las: `DROP POLICY mesas_insert_so_gestao_ativa ON public.mesas;`, e o mesmo com
`mesas_update_so_gestao_ativa` e `mesas_delete_so_gestao_ativa`.

## 8. Resíduos e próximos passos
1. **O cliente fazer o pedido pela mesa** é o próximo passo, e pede decidir quem confirma antes de ir para a cozinha.
2. **O peso da página.** O código próprio dela é pequeno (cerca de 11 kB, mais 7 kB de estilo), mas o app ainda carrega junto o pacote
   principal, com as telas da equipe (cerca de 680 kB de código e 800 kB de estilo, antes de comprimir), como já acontece no
   cardápio do delivery. Separar as telas da equipe em pacotes sob demanda melhora as duas páginas, e é rodada própria. O
   service worker, que baixaria mais 2,7 MB, já não é instalado aqui nem no cardápio online (ajuste 2).
3. **Histórico dos chamados** (quantos por noite, tempo até atender) não é guardado. Se o dono quiser o número, é uma tabela à
   parte com limpeza.
4. **O botão do navegador de imprimir** depende da impressora ligada ao computador; no celular a impressão não é oferecida.
5. **As opções do produto** (sabor, tamanho) não aparecem: o preço é o de base, como no cartão do delivery.
6. **O caixa em outra tela do sistema não é avisado**, como na rodada 252.
7. **O Palm do Wi-Fi do caixa** (página da Ponte) não mostra os chamados, pelo mesmo motivo do resíduo 2 da rodada 252.
8. **O app guardado no celular do cliente** que abriu o cardápio online antes desta rodada continua lá, e continua se atualizando
   (2,7 MB a cada versão). Tirar sozinho mexe em como o app abre na equipe, que usa o mesmo endereço, e é rodada própria.
9. **O manual do sistema**: feito na integração (Pôr QR Code nas mesas, em Configurações, e "Quando a mesa chama pelo QR Code",
   em Vendas e no Celular).
10. **Computador com o relógio adiantado menos de duas horas** mostra a espera maior do que ela é ("há 1h" num chamado de
    agora) e tira o chamado mais cedo, como já acontece com o tempo da comanda e da conta pedida. O chamado sempre aparece.
11. **Quem foi rebaixado com a tela de Mesas aberta** não grava mais, mas a tela não diz: o banco responde "zero linhas" sem
    erro, e a mesa some da tela até recarregar. A mesa e o QR Code continuam no banco. A tela já era assim para qualquer
    recusa por regra de acesso, e conferir a gravação nela é rodada própria.
12. **Trocar de aba em Configurações, ou de tela pelo menu, não pergunta** pelas categorias por gravar. A pergunta está no botão
    Voltar às mesas, como no editor de grupos do delivery.
13. **O chamado de conta de quem mudou de mesa pode sumir calado.** Há uma linha por mesa e motivo, e a dele continua sendo a da
    mesa antiga. Se um grupo novo sentar ali com mais de uma comanda e pedir a conta enquanto o chamado ainda espera, a linha é
    regravada com as comandas do grupo novo, e a equipe deixa de ver o pedido de quem mudou. É raro: pede um chamado de até duas
    horas sem "Já vou" e outro grupo com mais de uma comanda na mesa antiga. Quem mudou pode pedir de novo pelo QR Code da mesa
    em que está. Já era assim antes do ajuste 2. Resolver pede uma linha por pedido, e não por mesa, e é rodada própria.
14. **Quem tem as mesas 5 e 05 cadastradas como duas** lê "1 mesa chamando" quando as duas chamam ao mesmo tempo. A faixa, o mapa
    e o aviso continuam mostrando as duas (ajuste 3).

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
   (coluna `comandas`, sem chave estrangeira) e vale enquanto uma delas está aberta. Os dois lados só diferem quando a comanda
   muda de mesa: a página do cliente olha a mesa do QR Code, e a da equipe acompanha a comanda (ajuste 2). É melhor do que comparar a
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

## Ajuste da revisão, segunda volta (ajuste 2, 2026-12-24)
O revisor aprovou, e a revisão de segurança não achou vazamento entre estabelecimentos. Sobraram nove defeitos de uso normal, todos
confirmados no código antes de mexer. A migration continua sem ter sido aplicada em lugar nenhum, então mudou no próprio arquivo.

1. **Mesa com mais de uma comanda.** O garçom pedia a conta de uma pessoa, e quem estava na outra comanda lia "A conta foi
   pedida", com o botão travado e ninguém avisado. Agora `comandas_da_mesa` diz, de cada comanda, qual é a conta já pedida dela
   (a aberta, ou a encerrada há menos de dez minutos), e o pedido de conta só é a situação da mesa quando nenhuma falta. Faltando
   uma, o botão fica livre, e o chamado guarda só as que ainda não pediram. Entre um pedido da equipe e um chamado aberto, vale o
   chamado, que tem hora para insistir: assim o pedido da equipe nunca trava a mesa, nem quando ela pede a conta de todas. O que
   a equipe pediu e ela mesma cancelou é comanda que não pediu. Isso é do pedido: o chamado de conta é da mesa inteira, e a
   comanda que chega depois dele espera como as outras (ajuste 3).
2. **O cardápio da mesa parava de se atualizar.** O cardápio e os botões dividiam um contador. Depois do primeiro toque a consulta
   dos botões passava a sair depois do cardápio, e o jogava fora a cada volta para a aba. São dois contadores: o cardápio que
   chega com a situação vencida ainda entra, e só não mexe nos botões.
3. **O cliente do cardápio online caía no login da equipe.** `/cardapio` instalava o service worker, com o app inteiro guardado
   no mesmo endereço. Agora `/mesa/` vem sempre da rede (`navigateFallbackDenylist`), e a página de cliente nunca instala; onde
   ele já existe, ela só manda buscar a versão nova, sem trocar (integração). Antes de tirar, conferi no código e nos specs do
   delivery: a sacola e Meus pedidos moram no `localStorage`, os produtos e os pedidos vêm do banco e não eram guardados, e o
   aviso com o navegador fechado (`DELIVERY.md`, Nível 2) é do estabelecimento e ainda não existe. Nada do cardápio depende dele.
4. **Quem foi desligado ou rebaixado matava os QR Codes impressos**, gravando direto em `mesas` enquanto o acesso antigo valia. Três
   regras RESTRICTIVE, com o nome e a guarda da 20270331. Quem grava em `mesas` hoje: a tela de Mesas do computador e a do
   celular (criar, capacidade, excluir, salvar o mapa) e a aba Reservas, com o login da gestão; e `limpar_reserva_mesa`, no
   pagamento, que é SECURITY DEFINER e não passa pelas regras. Primeiros passos, o Console da Kora e as funções de borda não
   gravam, e não existe conta de demonstração no código. Nenhum cenário antigo precisou mudar.
5. **Quem insistia perdia o lugar na fila.** A linha guarda `esperando_desde`, o primeiro toque, que só recomeça quando a espera
   de antes já tinha terminado (atendida, vencida ou com as comandas pagas). A equipe lê "Chamou de novo, espera há 14 min" (na
   conta, "Pediu a conta de novo"), a ordem é por essa hora, e o aviso com som diz "Mesa 5 chamou de novo.". O prazo de duas
   horas continua contando do último toque.
6. **A comanda que pediu a conta e mudou de mesa** mandava o garçom à mesa vazia. A faixa, o mapa e o celular mostram a mesa de
   agora quando todas as que continuam abertas estão juntas em outra; divididas, fica a original.
7. **A tela de configurar** perdia a escolha ou parecia ter gravado. Com mudança por gravar: o botão Abrir caixa dá lugar à frase
   que diz o que fazer primeiro; ao lado da prévia aparece "O cliente ainda vê o cardápio de antes. Salve para mudar.", com o
   botão ali; e sair pergunta, com "Alterações não salvas" do `GrupoEditor.jsx`. Na tela estreita, em que a prévia desce para
   depois do passo 2, o CSS mostra o mesmo botão também no passo 1.
8. **Menores.** (a) Com a busca em foco ou a tela baixa, os avisos ficam em uma linha (título e hora), os botões em 44 px, e o
   cabeçalho e os produtos mais apertados. Medido no Chrome em 360 x 380, com o garçom e a conta pedidos: antes o pé da página
   passava 21 px por cima da busca, sem lugar para resultado nenhum, e agora são 147 px livres, com um produto inteiro à vista.
   (b) "Já vou" trava só a mesa em andamento. (c) Com o caixa fechado no meio, a frase aparece uma vez.
9. **O código da mesa não vai mais para o registro de erros.** Sai `/mesa/[codigo]` no endereço, na página de origem, na navegação,
   na transação, nos textos e no arquivo da pilha, que é o endereço da página quando o erro é de código posto por outro
   aplicativo.

**Critérios novos**
27. O pedido de conta de uma comanda não responde pelas outras: a página fica livre, o pedido de quem falta entra como chamado só
    das que faltam, e só com todas pedidas ela trava. O chamado de conta é da mesa inteira: quem chega depois dele vê a conta
    pedida, espera até cinco minutos para insistir (ou dois, depois do "Já vou"), e a insistência inclui a comanda nova. A
    resposta continua sem dizer quantas há. Prova: no bloco 5 do cenário 181, de "a garçom pediu a conta de uma das duas..." a
    "só ela", com "o chamado de conta é da mesa inteira..." (ajuste 3); "o pedido de uma comanda não responde pelas outras..." na
    guarda.
28. Um pedido da equipe não impede a mesa de insistir num chamado de conta aberto. Prova: "o pedido da equipe não trava..." e "nem
    quando ela pede a conta de todas..." no bloco 5.
29. Depois de tocar num botão, voltar para a aba traz o que acabou e o preço novo, sem apagar o aviso. Prova: "o cardápio continua
    se atualizando depois de um toque" em `MesaPage.test.jsx`.
30. A página de cliente não instala o app, e a da mesa nunca vem da versão guardada. Prova: `instalacaoDoApp.test.js`; no Chrome, com
    o build: em `/cardapio` limpo, nenhum registro e nenhum pedido de `sw.js` (antes, um); com o app instalado, `/mesa/<código>`
    pedida à rede (antes, da guardada); no PDV, instala como antes; e o aparelho com o app publicado hoje cai no login na primeira
    leitura e abre a mesa na segunda. A página da mesa numa aba de trás não troca a versão da Frente de Caixa em uso (integração).
31. Quem foi desligado, rebaixado ou não tem cadastro não cria, não muda, não salva o mapa e não exclui mesa, e nenhum QR Code
    morre. Gerente e administrador ativos fazem tudo, e quem está em dia tem o mesmo resultado de antes em cada operação (doze
    pessoas por seis operações, com e sem as três regras). Prova: bloco 10 do cenário 181; "gravar em mesas exige..." na guarda.
32. Quem insiste não perde o lugar, a equipe lê que chamou de novo e desde quando espera, e o aviso com som diz isso. Prova: "a mesa
    continua esperando desde o primeiro toque..." e as outras três de espera no bloco 4; "quem insiste não perde o lugar..." e
    "a mesa que insiste diz isso..." nas regras; "a mesa que insiste..." no gancho, na Frente de Caixa e no celular.
33. A conta de quem mudou de mesa aparece na mesa de agora, sem avisar outra vez. Prova: "a conta pedida, e a comanda mudou de mesa"
    nas regras; os testes de mesmo nome no gancho, na Frente de Caixa, no mapa e no celular; "lê como o banco..." em
    `enderecoDaMesa.test.js`, que usa a lista do cenário 181.
34. Com categorias por gravar, nada se perde calado: Abrir caixa espera, a prévia avisa e sair pergunta. Prova: "enquanto há mudança
    por gravar...", "com categorias por gravar, abrir o caixa espera..." e "sair com mudança por gravar" em
    `QrNaMesaPainel.test.jsx`.
35. Em 360 x 380, com o garçom e a conta pedidos, a busca mostra ao menos um produto. Com a busca em foco, todo botão da página
    responde na altura inteira (ajuste 3), e a categoria tocada leva ao começo dela (integração). Prova: as medidas no Chrome descritas acima e no ajuste
    3; `alturaDaMesa.test.js`, que cobra as pontas delas no CSS; "com a busca em foco a página se aperta, e só volta depois do
    toque..." em `MesaPage.test.jsx`.
36. Duas mesas são atendidas ao mesmo tempo, e o caixa fechado é dito uma vez. Prova: "com uma mesa esperando a resposta..." em
    `MesasChamando.test.jsx`; "o caixa fechou com a página aberta" em `MesaPage.test.jsx`.
37. O código da mesa não sai no registro de erros. Prova: "o código do QR Code da mesa não sai..." e "mascara também o que foi
    escrito no console..." em `observabilidade.test.js`.

**Resultado do ajuste 2.** 37 de 37 critérios em sim. Vistos falhando antes, pelo motivo certo: 20 conferências do cenário 181 contra a
migration anterior (14 da mesa com mais de uma comanda, duas da fila, uma da resposta de "Já vou" e três de quem grava em `mesas`), 30
testes do app, o `instalacaoDoApp` sem o módulo, e no Chrome as três situações do item 3 e a altura do item 8. Testes novos: 58 (232
na rodada), e 33 conferências a mais no cenário 181 (168). `npm run lint` sem erro; `npm test` 716 arquivos e 11837 testes, verde;
`npm run build` limpo; `npm run cenarios-banco` 3130 conferências, 0 falhas, com a migration aplicando duas vezes e nenhum cenário
antigo mudado. Oito mutantes da migration (o pedido de uma responder pelas outras, o chamado levar quem já pediu, o pedido da equipe
travar o chamado, insistir perder o lugar, a espera nunca recomeçar, o cancelado pela equipe contar como pedido, `mesas` sem a trava
de excluir e com a de mudar permissiva) são acusados pelo cenário. Migration ainda não aplicada no Supabase.

## Segundo ajuste da revisão (ajuste 3, 2026-12-24)
O revisor independente achou um defeito novo, aberto pelo item 8(a) do ajuste 2, e três pontos menores. Os quatro se confirmaram
antes de mexer. A migration não mudou neste ajuste.

**Obrigatório**
1. **Com a busca em foco, parte dos toques se perdia calada.** A página se apertava pela regra `:has(input:focus)`. Ao tocar num
   botão, o campo perdia o foco no começo do toque, a página crescia, o botão saía de debaixo do dedo e o clique não acontecia: o
   cliente podia achar que chamou o garçom. Agora o aperto é a classe `mesa-publica--buscando`, posta na hora do foco e tirada
   300 ms depois que ele sai (`useBuscaEmFoco.js`), quando o toque já terminou. A regra da tela baixa ficou como estava, e a das
   categorias, dentro dela, passou para a mesma classe: nenhum tamanho da página depende mais do foco. Se o cardápio esvaziar com
   a pessoa na busca, a classe também sai, porque o campo que some da tela não avisa que perdeu o foco.

   Medido no Chromium com o build, 12 toques espalhados pela altura de cada botão, com a busca em foco. Perdidos antes e depois:

   | Botão | 360x740, 390x844, 800x1100 e mouse em 1280x800 | 360x380 |
   |---|---|---|
   | Limpar a busca | 5 de 12, agora 0 | 0, e continua 0 |
   | Uma categoria | 5 de 12, agora 0 | não aparece |
   | Ver o cardápio inteiro | 5 de 12, agora 0 | 0, e continua 0 |
   | Chamar o garçom | 2 de 12, agora 0 | 0, e continua 0 |
   | Pedir a conta | 2 de 12, agora 0 | 0, e continua 0 |

   O dedo parado 420 ms no botão também responde sempre (medido em Limpar a busca e em Chamar o garçom, em 360x740), porque no
   toque o foco só sai quando o dedo levanta. Em 360 x 380, com o garçom e a conta pedidos, continuam os 147 px livres e um
   produto inteiro à vista. **O que fica:** com mouse, segurar o botão
   apertado por mais de 300 ms ainda perde as mesmas faixas. Esperar mais faria a página crescer bem na hora do segundo toque, o de
   "Sim, pedir a conta", e a página é do celular do cliente. No Safari do iPhone não foi possível testar.

**Menores**
2. **O texto dizia mais do que o sistema faz.** Só o pedido de conta de uma comanda deixa de responder pelas outras. O chamado de
   conta é da mesa inteira: quem chega depois dele vê a conta pedida e espera para insistir. O comportamento fica, porque a espera
   é de poucos minutos e alguém da equipe já vai à mesa conferir. O `PDV.md`, a seção 3, o critério 27 e o item 1 do ajuste 2
   agora dizem isso, e o cenário 181 cobre.
3. **"2 mesas chamando" quando era uma só**, com a conta que passou para a comanda escrita "07" e a mesa 7 chamando o garçom. A
   contagem do cabeçalho e da aba Comandas do celular usa a mesma leitura do resto ("7" e "07" são uma mesa). O preço está no
   resíduo 14.
4. **O chamado de conta de quem mudou de mesa pode sumir calado.** Confirmado no banco e registrado no resíduo 13, sem mudança
   agora.

**Resultado do ajuste 3.** 37 de 37 critérios em sim, com o 27 e o 35 reescritos. Vistos falhando antes, pelo motivo certo: a perda de
toques no Chromium, com os números do revisor, e quatro testes do app (a classe que não existia, o tamanho preso ao foco no CSS e as
duas mesas contadas). O do cardápio que esvazia falha sem o efeito que o cobre. Testes novos: 4 (236 na rodada), e 6 conferências a
mais no cenário 181 (174). `npm run lint` sem erro; `npm test` 716 arquivos e 11841 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 3136 conferências, 0 falhas. Migration ainda não aplicada no Supabase.

## Acerto da integração (2026-12-24)
O revisor do ajuste 3 achou um defeito aberto por ele: com a busca em foco, tocar numa categoria levava ao lugar errado do cardápio
(de 157 a 1519 px antes do começo dela, conforme o cardápio), porque a rolagem era calculada com os produtos ainda baixos, e eles
cresciam 300 ms depois. No clique o toque já terminou, então a página volta ao tamanho normal primeiro e só depois rola
(`irPara` em `CardapioDaMesa.jsx`, `jaTerminou` em `useBuscaEmFoco.js`). O teste em `MesaPage.test.jsx` foi visto falhando antes.
Medido no Chromium com o build, cinco categorias de dez produtos, com e sem foto, em 390x844, 412x560, 800x1100 e com mouse em
1280x800: nas 24 medidas a categoria para encostada na barra de busca.

**Revisão de segurança do que mudou nos ajustes 2 e 3** (três focos, com verificador): nenhum vazamento entre estabelecimentos e
nenhuma permissão burlada. Os achados entraram, cada um com teste ou cenário visto falhando antes:

1. **A aba da mesa esquecida atrás recarregava a Frente de Caixa em uso (média).** A página de cliente registrava o app onde ele já
   estava, com a troca de versão junto, e o app instalado é um só por endereço: com a aba da mesa escondida (o botão Ver do painel
   abre uma), a versão nova entrava sozinha em todas, e o pedido ainda não lançado se perdia. Agora ela só manda buscar a versão
   nova (`buscarVersaoNova`), que espera as abas se fecharem ou o Atualizar da equipe. Provado no Chromium com os dois builds: antes,
   o que estava montado na aba da equipe sumiu; agora fica, com o aviso na tela. O aviso não aparece mais na página da mesa.
2. **O código da mesa ainda saía no registro de erros (baixa)** quando o erro passava pelo console, dentro da lista de argumentos da
   migalha, e no objeto de uma promessa rejeitada (`extra`). A máscara vale em qualquer profundidade de `breadcrumbs`, `extra` e
   `contexts` (`mascararTextos`), também com o endereço codificado. O telefone e o e-mail que iam pelo mesmo caminho ficam de fora.
3. **A conta cancelada pela equipe respondia pela da outra comanda (baixa).** Cancelada a conta que o cliente pediu e pedida a de
   outra comanda da mesma mesa, quem foi cancelado lia por até dez minutos que a dele vinha vindo. Em `comandas_da_mesa`, a
   cancelada só conta quando não há outra comanda valendo na mesa, e o chamado leva a dela.

Com tudo junto, o cenário 181 tem 181 conferências, todas passando.

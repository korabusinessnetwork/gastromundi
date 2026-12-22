# Rodada 250: taxa da maquininha descontada do lucro e quando o dinheiro cai

## 1. Escopo
O Financeiro mostrava lucro maior do que o real, porque ignorava o que a maquininha desconta de cada venda no
cartão, e não dizia quanto do que foi vendido ainda não caiu na conta. O que muda:

- **Em Configurações, Meios de Pagamento**, no computador e no celular, um cartão novo, "Taxas das maquininhas",
  com uma linha por forma de pagamento ativa. O gerente ou o administrador informa a taxa em % e em quantos dias o
  dinheiro cai. O prazo já vem sugerido (crédito 30, débito 1, Pix 0), mas nada é gravado sem a pessoa salvar.
  Dinheiro aparece como "Sem taxa, já está no caixa", sem botão.
- **A taxa tem dia para começar.** A primeira taxa de cada forma pergunta "Esta taxa vale para quais vendas?" ("Só
  as vendas de hoje em diante" ou "Também as vendas anteriores") e só deixa salvar depois da resposta. Mudar uma
  taxa que já existe vale a partir do dia do campo, que vem com hoje. Embaixo da escolha, a tela diz o que ela faz
  com o lucro que o dono já viu.
- **No Financeiro do computador**, o lucro sai já sem as taxas ("Lucro estimado"), e um quadro mostra "Taxas das
  maquininhas (estimativa)" como parcela à parte. Ao tocar, o detalhe por forma: vendido, taxa e desconto. As
  formas sem taxa cadastrada aparecem pelo nome, com quanto venderam e o atalho para cadastrar.
- **"Quanto ainda vai cair (estimativa)"**, ao lado: o que já foi vendido e ainda não caiu, já sem a taxa, em hoje,
  amanhã, próximos 7 dias e depois.
- **No Financeiro do celular**, os mesmos dois quadros, com o período do botão escolhido. O celular não mostra
  lucro, então lá não há lucro para mudar.
- **Sem as vendas ou sem as taxas na mão, a tela não mostra o lucro como se fosse de verdade**: diz o que faltou e
  oferece Recarregar ou Tentar de novo.

Por que é intuitivo: cada forma de pagamento é uma linha que já diz a situação dela em português, com um botão só.
Ao digitar, a tela traduz a porcentagem para uma venda de R$ 100,00 ("a maquininha fica com R$ 3,50 e você recebe
R$ 96,50 em 30 dias"), que é como o dono pensa. A consequência da escolha aparece antes de salvar. No Financeiro, a
resposta (quanto saiu, quanto ainda entra) vem na frente, e o detalhe só ao tocar.

## 2. Fora de escopo
- **Parcelado com taxa por número de parcelas.** O caixa não guarda em quantas vezes o cliente pagou. É o próximo
  passo (seção 9). O detalhe da tela avisa que a venda parcelada conta como à vista.
- Bandeira do cartão, antecipação, conciliação com a adquirente, lançamento automático de despesa.
- Jarvas e Dashboard: continuam com os números que já tinham.
- Notas de atualização, backlog, histórico do loop e a aplicação da migration no Supabase: ficam com a integração
  e com o dono.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-22, primeiro item da fila em `docs/09_BACKLOG/features.md`. CLAUDE.md: intuitividade,
  custo zero, segurança multi-estabelecimento, tela não fala com o Supabase, sem travessão nem emoji na tela.
- **Decisões tomadas aqui:**
  - **Uma linha por mudança, nunca reescrita.** Vale a última que foi salva, do dia dela em diante. É o que
    mantém o lucro dos meses passados, serve de registro de quem mudou e quando, e deixa corrigir um erro de
    digitação escolhendo um dia que já passou, com o aviso de que o lucro daqueles dias muda.
  - **Dá para marcar a taxa nova com antecedência**, até um ano na frente (a maquininha avisa antes de mudar). A
    linha mostra a de agora e "A partir de 01/01/2027: ...". Salvar outra taxa com dia anterior cancela a marcada, e
    a tela diz isso antes. Salvar a mesma com um dia mais para a frente adia (seção 10).
  - **O prazo vai até 60 dias.** O app só tem as vendas dos últimos 90 dias: um prazo maior deixaria de fora,
    calado, dinheiro que ainda ia cair.
  - **"Hoje" é o do servidor, no fuso do estabelecimento.** Sem dia escolhido, a tela não manda data: um aparelho
    com o relógio errado não marca o dia errado.
  - **Taxa zero é uma resposta.** Pix sem taxa se cadastra com 0, e a forma deixa de aparecer como faltando.
  - **Arredonda pagamento por pagamento**, como a maquininha, em centavos inteiros: a conta dividida em três créditos
    são três cobranças, cada uma com o seu arredondamento. A soma do detalhe é sempre o total, e vendido menos taxa é
    sempre o que vai cair.
  - **Dinheiro e fiado não passam na maquininha**: sem taxa, sem aviso de taxa faltando, e fora do que vai cair.
  - **Quem lê são gerente e administrador**, os cargos que o banco já deixa ler os lançamentos e gravar as formas de
    pagamento. Se alguém liberar o Financeiro para o caixa, ele vê o lucro como antes e a frase de que o desconto
    não entrou.
  - **O atalho Cadastrar taxas** só aparece para quem é da gerência e tem a permissão Configurações. Os outros
    leem a quem pedir. No celular o módulo Financeiro não abre outra tela do app, então a frase diz onde fica.
  - **Quem já lança a taxa como despesa** teria o desconto em dobro. O sistema não tem como saber, então as duas
    telas avisam para escolher um jeito só.
  - **"Quanto ainda vai cair" olha todas as vendas**, e não só as do período da tela: a pergunta é daqui para a
    frente.

## 4. Banco (`20270310_taxas_dos_meios_de_pagamento.sql`)
- `taxas_pagamento`: `tenant_id`, `metodo`, `taxa numeric(5,2)`, `dias`, `vale_desde` (nulo vale também para as
  vendas de antes), quem mudou (login, nome e id) e a hora. CHECK em forma, taxa, prazo e dia.
- RLS com leitura de gerente e administrador, a RESTRICTIVE por `tenant_atual_id()` e as quatro da mensalidade.
  Nenhuma permissão de escrita, nem para o servidor. O login e o id de quem mudou não saem do banco.
- `taxa_pagamento_quem_muda()`: gerente ou administrador pelo token e pelo cadastro ativo do login neste
  estabelecimento, e a mensalidade em dia com `IS NOT TRUE`. Fechada para chamada de fora.
- `salvar_taxa_pagamento(estabelecimento da tela, forma, taxa, prazo, dia, vale para as anteriores)`: a única que
  grava. Recusa se o login do navegador for de outro estabelecimento, confere a forma (as três de fábrica ou uma
  criada pelo próprio estabelecimento), a taxa, o prazo e o dia, passa uma mudança de cada vez e não cria linha
  quando nada muda. Nesse caso devolve `mudou: false` e o dia desde quando a taxa já vale. A mesma taxa num dia
  depois do que está marcado adia a mudança (seção 10).

## 5. Arquivos
- `supabase/migrations/20270310_taxas_dos_meios_de_pagamento.sql` (nova) e `supabase/schema.sql` (só o trecho).
- `scripts/cenarios-banco/140-taxas-dos-meios-de-pagamento.sql` (novo) e `rodar.sh` (a lista de reaplicação).
- `src/features/financeiro/regras/taxas.js` (as contas) e `cadastroTaxa.js` (o formulário e as frases).
- `src/features/financeiro/dados/taxas.js`, com a leitura conferida da rodada 236 (`lerComSessaoConferida`).
- `src/features/financeiro/hooks/`: `useTaxasPagamento`, `useCadastroTaxas` e `useTaxasNoPeriodo`.
- `src/features/financeiro/taxas/`: `CadastroTaxas`, `TaxasNoFinanceiro`, `DescontoDasTaxas`, `QuantoVaiCair` e os
  `.css`, as peças que o computador e o celular dividem.
- `src/features/financeiro/desktop/`: `FinanceiroView` (jsx e css) e `ResumoCards` (jsx e css).
- `src/features/configuracoes/desktop/MeiosPagamentoTab.jsx`,
  `src/pages/mobile/modulos/configuracoes/SecaoPagamentos.jsx` e
  `src/pages/mobile/modulos/financeiro/FinanceiroModulo.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/FINANCEIRO.md` (o trecho das taxas).
- Testes ao lado de cada arquivo e o guarda `src/lib/taxasPagamentoSqlGuard.test.js`.

## 6. Critérios de aceite
1. A taxa aceita vírgula, de 0 a 100 com duas casas, e o prazo de 0 a 60 dias; o resto é recusado com o motivo.
   Prova: `conferirTaxa` em `cadastroTaxa.test.js`; no banco, bloco 3 do cenário 140.
2. O prazo sugerido não é gravado sozinho. Prova: "pergunta se vale também para as vendas anteriores ..." em
   `CadastroTaxas.test.jsx`, que confere que nada foi gravado ao abrir.
3. A primeira taxa pergunta se vale para as vendas anteriores, com a consequência escrita, e não salva sem a
   resposta. Prova: o mesmo teste.
4. Mudar a taxa vale do dia escolhido em diante, com hoje de padrão, e não mexe nos dias de antes. Prova:
   `faixasPorForma` e "a taxa que muda no meio do período ..." em `taxas.test.js`; "vale de hoje em diante, sem
   escolher nada ..." em `CadastroTaxas.test.jsx`; blocos 1 e 4 do cenário 140.
5. Um dia que já passou avisa que o lucro muda, e uma mudança marcada que deixa de valer também. Prova:
   `consequenciaDoInicio` em `cadastroTaxa.test.js`.
6. Só gerente e administrador ativos mudam, e isso é regra do banco: caixa, garçom, visitante, desligado,
   rebaixado, de outra loja, sem cadastro ou sem estabelecimento são recusados. Prova: bloco 2 do cenário 140.
7. Ninguém grava direto, nem o servidor, e nenhuma linha é reescrita nem apagada. Prova: bloco 5 do cenário 140 e o
   guarda, com prova por mutação.
8. Um estabelecimento não lê nem muda a taxa do outro, nem com uma regra aberta por engano, nem com outra aba logada
   em outro. Prova: blocos 2 e 6 do cenário 140.
9. Cada mudança guarda quem e quando, e salvar a mesma taxa de novo, mesmo duas vezes ao mesmo tempo, não cria
   linha. Prova: blocos 1 e 8 do cenário 140.
10. O lucro desconta as taxas, com o detalhe por forma ao tocar, sempre dito como estimativa. Prova: "desconta a
    taxa do lucro, como parcela à parte ..." em `FinanceiroView.test.jsx`.
11. A venda com mais de uma forma usa cada parcela; a cancelada, o dinheiro e o fiado ficam fora; a taxa de serviço
    entra e o troco não; a forma apagada mantém a taxa que tinha; a virada do dia é a do estabelecimento. Prova:
    `calcularTaxas` em `taxas.test.js`.
12. O arredondamento fecha no centavo, pagamento por pagamento. Prova: "arredonda cada pagamento no centavo ...", "conta
    dividida na mesma forma são cobranças separadas ...", "a conta não erra o meio centavo ..." e "vendido, taxa e o que
    cai fecham no centavo ...".
13. Sem taxa cadastrada o lucro é o de sempre, e a tela diz quais formas faltam, com o atalho só para quem pode.
    Prova: "sem nenhuma taxa cadastrada ...", "quem não pode cadastrar ..." e "só venda em dinheiro e nenhuma taxa:
    a tela fica como era", além dos testes antigos de lucro, sem mudança nos valores.
14. Quanto ainda vai cair separa hoje, amanhã, próximos 7 dias e depois, sem a taxa, com a frase dos dias corridos, e
    não grava nada. Prova: `calcularQuantoVaiCair` em `taxas.test.js` e "quanto ainda vai cair olha todas as vendas
    ..." em `FinanceiroView.test.jsx`, que confere que não houve gravação.
15. Faltando as vendas, não aparecem lucro nem taxas, e há Recarregar. Prova: os três testes de vendas faltando em
    `FinanceiroView.test.jsx` e o de `FinanceiroModulo.test.jsx`.
16. Taxa que não carregou não vira lucro cheio, e o vazio de quem não pode ler não vira "nenhuma taxa". Prova:
    "taxas que não carregaram ..." e "cargo que o banco não deixa ler ..." em `FinanceiroView.test.jsx`;
    `lerTaxas` em `dados/taxas.test.js`.
17. Com o app novo e o banco ainda sem a migration, tudo continua como antes. Prova: "banco ainda sem as taxas ..." em
    `FinanceiroView.test.jsx` e "banco ainda sem o cadastro de taxas ..." em `CadastroTaxas.test.jsx`.
18. Enquanto uma taxa é editada sobra um botão de salvar só na tela, e excluir a forma no meio da edição não prende o
    outro escondido. Prova: `MeiosPagamentoTab.test.jsx`, `SecaoPagamentos.test.jsx` e "a forma excluída com o
    formulário aberto ...".
19. Num período que começa antes dos últimos 90 dias, a tela avisa que o lucro e as taxas estão incompletos. Prova:
    "período maior que as vendas carregadas ...".

O desenho foi conferido em fotos no Chrome: Financeiro em 1366 por 768 com e sem taxa, com o detalhe aberto e
faltando as vendas; Meios de Pagamento em 1366; os dois no celular em 390 de largura.

## 7. Casos de borda
- Taxa que começa no meio do mês: a forma aparece em duas linhas do detalhe, cada uma com a sua taxa. A venda de
  antes do primeiro dia conta sem desconto, com a frase dizendo desde quando a taxa vale.
- Forma usada em venda antiga e fora das ativas ("Cartão" do delivery antigo, forma excluída sem taxa): conta sem
  desconto, com uma frase própria e sem o atalho, que não resolveria.
- Taxa salva e resposta perdida: a tela não afirma que salvou nem que não salvou, e salvar de novo é seguro.
- Login trocado em outra aba: a leitura não vale (rodada 236) e o banco recusa a gravação pelo estabelecimento da
  tela. A atividade registrada depois de salvar só vai se ainda for a mesma pessoa (`aindaComQuemPediu`).
- Sistema ainda abrindo: espera saber qual é o estabelecimento antes de ler as taxas, e o Financeiro diz que está
  carregando as vendas em vez de dizer que faltam.
- Muitas vendas: o dia de cada venda é achado uma vez só e guardado com ela. Com 15 mil vendas cada passada custava
  quase um segundo.
- Tela baixa ou detalhe aberto: o Financeiro inteiro rola, em vez de espremer a lista de lançamentos.

## 8. Ordem segura de publicação
1. Publicar o app. Sem a tabela, o Financeiro mostra o lucro como sempre, e o cartão das taxas diz que ainda não está
   disponível.
2. Rodar `20270310_taxas_dos_meios_de_pagamento.sql` no SQL Editor (aplica duas vezes sem erro).
3. Conferir só lendo: a tabela com RLS e seis regras, e o vigia sem aviso.

Na ordem contrária também não quebra nada: a tabela fica vazia e sem uso. Para voltar atrás, basta o app anterior.

## 9. Resíduos
- **Parcelado (próximo passo).** Pede guardar o número de parcelas no pagamento da venda, no caixa e no celular, e
  uma taxa por faixa de parcelas. Até lá, o desconto da venda parcelada sai menor do que o real, e o detalhe diz.
- **Período com mais de 90 dias (defeito de antes, não piorou).** O app só carrega as vendas dos últimos 90 dias, mas
  as saídas pagas são as do período inteiro: em "Este ano", o lucro subtrai o ano todo de despesas de três meses de
  vendas. Agora a tela avisa. Correção sugerida: somar vendas, custo e taxas por dia e por forma no banco, como a
  `relatorio_vendas` já faz com o faturamento.
- **O lucro aparece por um instante sem o custo das fichas** enquanto elas carregam (de antes). Correção sugerida:
  começar as fichas como "ainda não vieram" e mostrar o cartão sem valor, como já se faz com as taxas.
- **O Dashboard e os Relatórios não olham `faltamVendas`**, e podem mostrar o dia zerado como se fosse real (de
  antes, fora do território desta rodada).
- **Na aba Meios de Pagamento do computador, ligar e desligar formas diz "Configurações salvas" mesmo quando o banco
  recusa** (de antes; o celular já confere o erro). Correção sugerida: conferir o `error` como o celular faz.
- **A taxa também lançada como despesa** sai duas vezes do lucro. As telas avisam, mas nada impede.
- **Desfazer num toque só (ajuste 1).** Fazer uma taxa que já vale começar mais tarde, ou tirar o "Também as vendas
  anteriores" respondido por engano, pede duas gravações: a taxa que valia antes (ou 0) desde o começo dela, e depois a
  certa no dia certo. A tela ensina, com a taxa e o dia prontos para copiar, mas não faz sozinha. Correção sugerida: um
  botão "Começar só em outro dia", com a consequência escrita e confirmação, porque muda o lucro que o dono já viu.

## 10. Ajuste 1 da revisão
O revisor provou que adiar uma mudança já marcada não funcionava e a tela dizia que tinha funcionado. Com Crédito em
3,50% e 4,00% marcada para 01/01/2027, escolher 4,00% para 01/02/2027 não gravava nada, a tela dizia "Taxa de Crédito
salva." e janeiro inteiro sairia do lucro com 4%. Os seis pontos foram confirmados no código e corrigidos.

**O que mudou**
- **Adiar funciona, num salvar só.** O revisor sugeriu recusar no formulário e ensinar o caminho em dois passos. Ficou
  melhor fazer o que a pessoa pediu: a função salva de novo, igual, a taxa que valia na véspera, o que cancela a
  marcada, e em seguida a marcada no dia novo. São duas linhas novas na mesma gravação, com quem adiou, e nenhuma é
  reescrita. Só vale para o que ainda não começou: a taxa que já vale nunca é adiada por engano, porque o dia que vem no
  campo é hoje e a pessoa pode só ter aberto e salvo.
- **A resposta do banco vale.** `mudou: false` não vira "salva" nem atividade registrada: a tela diz "Nada foi
  alterado" e desde quando a taxa já vale, pelo dia que o banco devolve, que é o que vale e não o que foi pedido.
- **Prevenir antes de avisar.** Com a taxa, o prazo e o dia que já valem, o botão Salvar fica desligado e a tela diz
  desde quando ela vale e o que mudar. Por isso o caso acima só acontece quando outra pessoa salvou antes, ou quando a
  resposta do primeiro toque se perdeu.
- **A frase diz os dias de verdade.** Outra taxa num dia depois da marcada: "Até 31/12/2026 continua valendo a taxa de
  agora. De 01/01/2027 a 31/01/2027 vale a de 4,00%, que já está marcada.", com o jeito de cancelar embaixo. O "até"
  passou a ser a véspera, e não o próprio dia em que a nova começa.
- **O começo guardado é o de verdade.** Achado ao desenhar o adiar: marcar 2% para o dia 10, 3% para o dia 20 e trocar a
  de 3% por 2% deixava duas linhas de 2% seguidas, e adiar mexeria só na segunda. A função agora guarda o dia em que
  aquela taxa começou, então as duas viram uma só.
- **Corrigir para trás.** O formulário diz "Para corrigir também as vendas de antes, escolha um dia que já passou.", e
  quem respondeu "Também as vendas anteriores" por engano lê como desfazer (o resto está nos resíduos).
- **Cada pagamento arredonda o seu**, como o texto já dizia. Antes a conta somava os pagamentos da mesma forma na venda.
- **O quadro das taxas não fica vazio.** Sem nenhuma taxa cadastrada e só com venda em forma fora das ativas, a frase
  dela aparece direto, porque não há detalhe para abrir.
- **Recarregar no lugar de Tentar de novo** quando o sistema abriu sem saber qual é o estabelecimento, no Financeiro e no
  cadastro das taxas: ali tentar de novo daria o mesmo erro sem fim.
- **O celular não fala de lucro**, que ele não mostra: as frases falam só das taxas e do que ainda vai cair.

**Critérios novos**
20. A mesma taxa e o mesmo prazo com um dia depois do marcado adiam a mudança: até a véspera vale a de antes, inclusive
    com outra marcada no meio e quando a marcada foi trocada por outro caminho. Prova: bloco 9 do cenário 140; "a mesma
    taxa com um dia mais para a frente adia ..." e "adiar a última não mexe na outra ..." em `cadastroTaxa.test.js`; "a
    mudança adiada ..." em `taxas.test.js`; "adiar: ..." em `CadastroTaxas.test.jsx`.
21. Outra taxa num dia depois da marcada não a cancela, e a tela diz os dias de cada uma e como cancelar. Prova: bloco 9
    do cenário 140; "outra taxa num dia ..." em `cadastroTaxa.test.js` e em `CadastroTaxas.test.jsx`; "cancelar a marcada
    ..." em `CadastroTaxas.test.jsx`.
22. O que já vale não é salvo de novo, e a tela diz desde quando e o que fazer. Prova: "a taxa que já vale ..." e "quem
    respondeu 'também as vendas anteriores' por engano ..." em `cadastroTaxa.test.js`; "a taxa que já vale não é salva
    de novo ..." em `CadastroTaxas.test.jsx`; no banco, "salvar 0 desde 2020 ..." no bloco 9 do cenário 140.
23. Quando o banco responde que nada mudou, a tela não diz que salvou, não registra atividade e diz o dia que vale.
    Prova: "o banco responde que nada mudou ..." em `CadastroTaxas.test.jsx`; bloco 9 do cenário 140; o guarda, com prova
    por mutação.
24. O quadro das taxas nunca aparece só com o título. Prova: "nenhuma taxa cadastrada e só venda em forma fora das
    ativas ..." em `FinanceiroView.test.jsx`.
25. Sem saber qual é o estabelecimento, a tela oferece Recarregar. Prova: "sem saber qual é o estabelecimento ..." em
    `FinanceiroView.test.jsx` e em `CadastroTaxas.test.jsx`.
26. No celular, nenhuma frase das taxas fala do lucro. Prova: "sem falar do lucro ..." e "o detalhe por forma também não
    fala do lucro" em `FinanceiroModulo.test.jsx`.

Os testes novos foram vistos falhando antes da correção, inclusive o cenário contra a migration de antes. O formulário
foi conferido em fotos no Chrome, em 1366 e em 390 de largura: já vale, adiar, outra taxa e nada foi alterado.

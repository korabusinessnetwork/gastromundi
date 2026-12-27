# Rodada 322: preço de venda sugerido pelo custo dos ingredientes

## 1. Escopo
O sistema já sabe quanto custa cada prato e avisa quando o custo passa do máximo da loja. Faltava responder "então quanto eu
devo cobrar?". A resposta aparece em três lugares, com a mesma conta e as mesmas frases:

- **Na Ficha Técnica** (Gestão), embaixo do custo por porção: o preço de hoje do prato, quanto dele vai em ingrediente e o
  preço sugerido. Muda enquanto a pessoa edita os ingredientes e o rendimento.
- **No cadastro do produto**, embaixo do campo Preço, para a gerência: o custo, o que vai em ingrediente com o valor que está
  no campo e o sugerido, com o botão "Usar R$ 34,50". O botão só preenche o campo. Quem grava é o Salvar de sempre.
- **Na lista dos produtos com custo acima do máximo** (Dashboard): o sugerido de cada um e o botão "Mudar preço". Ele abre o
  campo já com o sugerido, o de antes e o novo lado a lado, o efeito do valor digitado e o botão "Mudar para R$ 34,50".

A linguagem é em reais: "De cada R$ 10,00, R$ 4,80 vão em ingrediente". As colunas "Custo da mercadoria (%)" e "Preço sobre
custo" saíram da lista. As três telas dizem o que a conta não olha (aluguel, salário, gás, imposto e taxa da maquininha) e, quando
a ficha rende mais de uma porção, que o custo e o preço são de uma só.

## 2. Fora de escopo
- Mudar preço sozinho, em lote ou com um toque só (decisão tomada antes da rodada).
- Custo máximo por categoria ou por produto: é um só para a loja, o que já existe.
- Combo (resíduo 1) e migration (não há).
- `usePdv`, delivery e celular: nada muda neles, só leem o preço novo.
- Notas de atualização, backlog, manual e histórico do loop: integração.

## 3. Decisões
- **A conta** é `custo da porção / custo máximo`, com o custo de `custoDaFicha`, a mesma função do Painel. O resultado sobe para
  o primeiro preço terminado em ,00, ,50 ou ,90. Nunca passa de 49 centavos do valor exato.
- **O sugerido tira o produto da lista, sempre.** Quando a conta cai exata (custo R$ 0,55, máximo 11%, preço R$ 5,00), o ponto
  flutuante dava 11,000000000000002% e o Painel continuava acusando o produto já no preço certo. `cmvAcimaDoEsperado` ganhou
  uma folga de 0,000001, numa linha. Era assim em um de cada sete casos exatos.
- **Preço que já cabe no máximo não recebe sugestão de mudança.** A tela diz que não precisa mudar e a partir de quanto dá para
  cobrar. Sem isso, o sistema mandaria baixar o preço de quem está ganhando bem.
- **Ficha incompleta não gera sugestão, diz o que falta.** Ingrediente sem custo, com custo zero ou sem quantidade, rendimento
  vazio, zero ou negativo e ficha sem ingrediente. Quem digitou zero lê que ingrediente de graça, como água, pode sair da lista.
- **Produto desabilitado e item de uso interno também não**, e a tela diz por quê.
- **Leitura com prova.** As fichas e o custo máximo vêm de `lerConfig` (rodada 236). Só com a leitura provada a tela diz "Este
  produto não tem ficha técnica". Falhou, diz que não deu para calcular e deixa tentar de novo. O custo máximo que não foi lido
  não vira 35% calado nestas telas.
- **A lista do Dashboard relê as fichas ao abrir.** O Painel fica aberto por horas, e sugerir sobre custo velho faria cobrar
  barato. Enquanto não chegam, aparece a lista que ele já tinha, sem sugestão e sem botão.
- **Pela lista só vai o preço, e só se ele ainda for o que a pessoa viu.** O comando é `update({ price }).eq("id").eq("price", de)`,
  então o banco confere e grava de uma vez. Nome, categoria e unidades velhos da tela não vão junto. Sem linha gravada, o app lê o
  preço que está lá e diz qual dos casos foi: outro aparelho mudou (mostra o valor de agora), acesso que mudou, produto que não
  aparece mais, ou não deu para saber.
- **Resposta que se perdeu.** O app lê o preço na hora e diz o que houve. Sem conseguir ler, a dúvida fica guardada até o próximo
  toque, ou até a janela fechar ou abrir de novo, e o registro de atividades fica com uma linha só (detalhe em "Ajuste da revisão").
- **Quem muda** é quem já podia: gerência com a permissão Cadastro de produtos, e o banco confere o cargo ativo (20270331). Quem
  abre o Painel sem isso vê a sugestão sem o botão. No cadastro, o custo só é lido e mostrado para a gerência, e não vai para
  nenhuma cópia guardada no aparelho.
- **O registro de atividades** usa a mesma ação do cadastro (`produto:editar`), dizendo de quanto para quanto.
- **O produto com opções usa o mesmo preço**, somado ao que o cliente escolhe, e o delivery e o QR Code da mesa também leem o preço
  do cadastro. O custo do que o cliente escolhe, nas opções ou nos complementos do cardápio online, não está na ficha, então a tela
  avisa nesses produtos.
- **O combo que substitui o produto tem preço próprio.** Mudar o preço do produto não muda o que a Frente de Caixa cobra enquanto
  o combo está ligado. A tela diz o nome e o preço do combo.
- **Enquanto grava, a janela não fecha** e nenhum outro preço começa a mudar: a recusa do banco sairia da tela sem ninguém ler.
- **Na tela estreita, a Ficha Técnica ganhou o campo do custo** embaixo de cada ingrediente. Sem ele, "falta o custo de Queijo"
  não teria onde ser resolvido (era o resíduo 9 da rodada 233).

**Por que é intuitivo.** A resposta está no lugar onde a dúvida aparece, em reais e não em porcentagem, e na ordem em que a pessoa
pensa: quanto vai embora, quanto cobrar, quanto muda. O campo já vem preenchido, o botão diz o preço que vai ficar valendo, e
quem digitou 3490 no lugar de 34,90 lê "Mudar para R$ 3.490,00" antes de confirmar.

## 4. Arquivos
- `src/features/cardapio/regras/precoSugerido.js` (novo): a conta, o que falta na ficha e as frases.
- `src/features/cardapio/dados/baseDoPreco.js` (novo): fichas, custo máximo, combos no lugar do produto e produtos com opções ou com
  complementos do cardápio online.
- `src/features/cardapio/dados/produtos.js`: `mudarPrecoDoProduto` e `lerPrecoDoProduto`.
- `src/features/cardapio/hooks/useBaseDoPreco.js` e `useMudarPreco.js` (novos).
- `src/features/cardapio/desktop/produtos/`: `PrecoPelaFicha.jsx` e `.css`, `PrecoNoCadastro.jsx`, `AvisosDoProduto.jsx` (novos) e
  `ModalCadastroProduto.jsx` (o quadro embaixo do preço).
- `src/features/admin/desktop/FichasTecnicasTab.jsx` e `.css`: o quadro e o custo na tela estreita.
- `src/features/dashboard/desktop/CmvAcimaModal.jsx` e `.css`, `ProdutoAcimaDoMaximo.jsx` e `.css`, `MudarPrecoDoProduto.jsx` e
  `.css`, e `src/features/dashboard/hooks/useProdutosAcimaDoMaximo.js` (os três últimos, novos).
- `src/features/dashboard/regras/painel.js`: uma linha, a folga do ponto flutuante.
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`: a regra e a fase 8.
- Testes novos: `precoSugerido.test.js`, `baseDoPreco.test.js`, `useBaseDoPreco.test.jsx`, `useMudarPreco.test.jsx`,
  `useMudarPreco.saida.test.jsx`,
  `PrecoNoCadastro.test.jsx`, `FichasTecnicasPrecoSugerido.test.jsx`, `CmvAcimaModal.test.jsx`. Ajustados:
  `DashboardView.test.jsx` (as colunas que saíram) e `FichasTecnicasTab.test.jsx` (a sessão, que a aba passou a ler).

## 5. Critérios de aceite
1. O preço sobe para o primeiro terminado em ,00, ,50 ou ,90, nunca abaixo do valor nem mais de 49 centavos acima. Prova: grupo
   "precoPraticado" (`precoSugerido.test.js`).
2. A sugestão usa a conta da ficha, com rendimento e unidade de consumo. Prova: "usa a mesma conta da ficha".
3. O preço sugerido tira o produto da lista do Dashboard em toda combinação testada (seis máximos, custos de R$ 0,10 a R$ 40,00).
   Prova: "o preço sugerido tira o produto da lista do Dashboard, também quando a conta cai exata".
4. Ficha incompleta nunca traz valor sugerido e diz o que falta, com o nome de agora do ingrediente. Prova: grupo "ficha incompleta
   não vira sugestão".
5. Preço que já cabe no máximo não recebe sugestão de mudança. Prova: "preço que já cabe no máximo fica como está" e "muda enquanto
   a pessoa edita os ingredientes e o rendimento" (`FichasTecnicasPrecoSugerido.test.jsx`).
6. Na Ficha Técnica, o quadro acompanha cada edição e usa o custo máximo da loja. Prova: os dois primeiros testes do mesmo arquivo.
7. No cadastro, o botão preenche o campo sem gravar, e o Salvar grava. Prova: "um toque põe o sugerido no campo, sem gravar nada"
   (`PrecoNoCadastro.test.jsx`).
8. Sem prova da leitura, nenhuma tela diz que o produto não tem ficha nem usa o máximo de fábrica. Prova: "com o login vencido, não
   diz que o produto não tem ficha", "sem conseguir ler o custo máximo, não inventa o de fábrica" e `baseDoPreco.test.js`.
9. Quem não é da gerência não vê o custo no cadastro, e o aparelho dele nem pede as fichas. Prova: "quem não é da gerência não vê o
   custo".
10. Na lista, a pessoa vê o de antes e o novo antes de confirmar, pode digitar outro, e só o preço daquele produto é gravado.
    Prova: "mostra o de antes e o novo antes de confirmar" e "deixa digitar outro preço" (`CmvAcimaModal.test.jsx`); "vai só o campo
    do preço" (`baseDoPreco.test.js`).
11. O preço que outro aparelho mudou não é trocado, e a tela diz qual é. Prova: "não grava por cima do preço que outro aparelho mudou"
    (`useMudarPreco.test.jsx`) e "preço que outro aparelho mudou não é trocado" (`CmvAcimaModal.test.jsx`).
12. Zero linha gravada nunca vira sucesso, e cada motivo tem a própria frase. Prova: "quem foi rebaixado com a tela aberta", "produto
    excluído, ou login vencido" e "não deu para ver por que não gravou".
13. Resposta perdida e tocar de novo: um registro só. Prova: "sem conseguir ler também, continua em dúvida, e tocar de novo resolve
    com um registro só, sem afirmar demais" (`useMudarPreco.test.jsx`).
14. Quem não pode mudar preço vê a sugestão sem o botão. Prova: os dois testes "vê a sugestão, sem o botão" e a tabela de cargos em
    `useMudarPreco.test.jsx`.
15. Troca de estabelecimento ou de pessoa na mesma aba: nada do anterior aparece, a resposta atrasada não entra, e nada é registrado
    com o login de outro. Prova: `useBaseDoPreco.test.jsx` e "quem pediu já saiu".
16. Durante a gravação, Esc, o X e o toque fora não fecham a janela. Prova: "enquanto grava, a janela não fecha".
17. Produto com opções, com complementos do cardápio online e trocado por combo avisam o que a conta não vê. Prova: "produto com
    opções, com complementos e trocado por combo" e "produto trocado por combo, com opções ou com complementos".
18. Nenhuma tela mostra CMV nem markup, nem texto com travessão ou emoji. Prova: "sem jargão" e os guardas do projeto.

Do ajuste da revisão:

19. Resposta perdida: o preço é lido na hora. Já é o novo: registra, relê os produtos e dá como mudado. É o de antes: diz que não
    mudou, e nada fica guardado. Prova: "ela tinha entrado: lê o preço na hora", "ela não tinha entrado" (`useMudarPreco.test.jsx`) e
    "a resposta se perdeu e a mudança tinha entrado" (`CmvAcimaModal.test.jsx`).
20. A dúvida que ficou sobrevive a fechar a janela, é conferida ao fechar e ao abrir, com os produtos relidos, e o registro diz só o
    que se sabe. Prova: "ao fechar a janela, confere sozinho", "fechar e abrir a janela sem internet não esquece", "ainda sem internet
    ao abrir de novo" e "fechar e abrir no mesmo instante".
21. A dúvida não passa para outra sessão, outra conta nem outro estabelecimento. Prova: "a dúvida de antes não vai junto" (três casos)
    e, com o AppProvider de verdade, "sair e entrar de novo, com a mesma conta" (`useMudarPreco.saida.test.jsx`).
22. Recusa com código do banco diz que o preço não mudou e o que fazer, não fala de internet, e nunca põe o nome de quem foi recusado no
    preço que outra pessoa mudou depois. Prova: grupo "o banco recusou, com o código dele".
23. Segurar o Enter que abriu o campo não muda o preço; um Enter novo muda. Prova: "segurar o Enter que abriu o campo"
    (`CmvAcimaModal.test.jsx`), com a repetição de verdade do teclado, e conferido no Chromium.
24. Só quem abre a Ficha Técnica é mandado para lá. Os outros leem "Peça ao administrador". Prova: "manda para a Ficha Técnica só quem
    abre", "a permissão que a frase olha é a que a seção Ficha Técnica pede" (`precoSugerido.test.js`), "quem não abre a Ficha Técnica
    não é mandado para lá, nem na linha nem no rodapé" e os dois testes "sem ficha" (`PrecoNoCadastro.test.jsx`).
25. As três telas dizem que o custo é de uma porção, e a ficha que rende mais avisa quantas, que o preço é o de uma e como corrigir.
    Prova: "ficha que rende mais de uma porção diz quantas", "pizza inteira com ficha que rende 8", "a ficha que rende mais de uma
    porção explica o preço baixo na linha do produto" e "rendendo mais de uma porção, diz que o preço é o de cada uma".
26. Outro aparelho já pôs um preço que cabe: a lista informa, sem mandar escolher de novo. Se ainda não cabe, manda. Prova: "outro
    aparelho já resolveu" e "preço que outro aparelho mudou não é trocado".
27. A base que some com o campo aberto não quebra a tela, e o campo volta com ela. Prova: "a base some com o campo aberto".

## 6. Edge cases
- **Custo maior que o preço**: "O preço não paga os ingredientes: eles custam R$ 12,00.", em vez de "de cada R$ 10,00, R$ 14,00".
- **Passa do máximo por menos de um centavo**: o valor mostrado sobe um centavo, para não dizer que passou de R$ 3,50 mostrando
  R$ 3,50.
- **Produto muito barato**: custo de R$ 0,10 sugere R$ 0,50, porque o final é sempre ,00, ,50 ou ,90.
- **Produto sem preço hoje**: mostra o sugerido, sem comparação.
- **Duas fichas do mesmo produto**: vale a última, como o Painel já fazia.
- **Ficha de produto que saiu do cadastro**: não há com o que comparar, e o quadro não aparece.
- **Preço mudado e a lista de produtos não se atualizou**: o produto sai da lista e a tela pede para recarregar a página.
- **O preço digitado ainda passa do máximo**: a tela diz, e deixa. A decisão é da pessoa.
- **O produto não aparece na leitura depois da resposta perdida**: pode ser o login que venceu, então continua em dúvida, e os
  produtos não são relidos (a lista voltaria vazia).
- **Duas respostas perdidas com valores diferentes**: vale o que o banco diz que entrou, e só ele vai para o registro.
- **A dúvida entrou, os produtos se atualizaram sozinhos e a pessoa mudou de novo**: as duas mudanças ficam no registro.
- **Ficha que rende menos de uma porção** (0,5): vale a conta de sempre, sem o aviso das porções.

## 7. Ordem segura de publicação
Só o deploy do app. Não há migration, e tudo o que o app novo lê já existe em produção. Voltar atrás é voltar o deploy: os preços
mudados ficam como qualquer preço mudado pelo cadastro.

## Resultado do build (2026-12-25)
- 108 testes novos. Os da conta e os da lista do Dashboard foram vistos falhando antes de o código existir; o da folga do ponto
  flutuante, antes da linha no Painel. Os outros 47 (leitura, gravação, ganchos, Ficha Técnica e cadastro) foram escritos junto ou
  logo depois do código, e não foram vistos falhando antes: a prova deles são os defeitos plantados abaixo.
- 27 defeitos plantados de propósito. 19 acusados de primeira; 7 ganharam teste e passaram a ser acusados; 1 não muda nada (a
  leitura com erro cai na mesma falha por outro caminho).
- Telas conferidas no Chromium, com o Supabase falso do projeto, em 1366x657, 960x657 e 390x844, com e sem o botão do Jarvas, nos
  temas claro e escuro: lista, preço aberto, preço mudado, leitura que falhou, cadastro (sugestão, usado, preço bom, sem ficha, ficha
  incompleta) e Ficha Técnica. Nada passa da largura. A gravação que saiu foi só `{"price":12.9}`, com a condição do preço de antes.
- Lint e build limpos. Sem migration, sem banco.
- Suíte inteira: 737 arquivos, 12198 testes, 12197 verdes nas duas passadas. O que falhou, nas duas, é antigo e do delivery:
  "lê o porquê no pagamento, com a sacola e o horário como estavam" (`CardapioPage.agendar.test.jsx`), que confere a tela sem
  esperar a resposta. Passa seis vezes em seis rodado sozinho, não importa nenhum arquivo desta rodada, e falha do mesmo jeito no
  commit de partida com a máquina cheia (duas vezes em três). O arquivo é do território de outra rodada.

## Ajuste da revisão (2026-12-25)
A rodada nasceu como 312 e passou a se chamar 322, porque outra sessão ficou com os números de 310 a 319. Os oito pontos da revisão
foram conferidos no código e todos procediam.

1. **Resposta perdida e registro de atividades.** A memória do que ficou sem resposta saiu do gancho, que morria com a janela.
   - **O que deixa dúvida** é a resposta sem código do banco, e não a mensagem (`isErroDeRede`). O supabase-js só devolve código quando
     o banco ou a API responderam: rede caída, prazo estourado e página de erro do servidor vêm sem ele. Pela mensagem, a gravação que
     o banco desistiu de fazer por demora (57014, "statement timeout") pareceria falha de internet, e a página de erro do servidor não.
   - **Recusa com código** tem três frases: acesso que mudou, valor que não foi aceito e "não conseguiu gravar agora".
   - **Na dúvida**, o app lê o preço, com o prazo que já existia. Só sem conseguir ler fica "Não deu para confirmar".
   - **A dúvida que continua** fica na memória do módulo, por estabelecimento, conta e produto, presa à função do provedor de quem está
     logado (`aindaComQuemPediu`). Ela nasce de novo a cada saída, então o que era da sessão de antes some sozinho, sem mexer no
     provedor da sessão.
   - **Ela é conferida** no próximo toque, ao fechar a janela e ao abrir de novo, sempre relendo os produtos: até lá este aparelho pode
     estar cobrando o preço de antes.
   - **O registro nesse caso** diz "Preço de X está em R$ 19,90. A tela mostrava R$ 14,00 quando esta mudança foi pedida, e a resposta do banco se
     perdeu". Não afirma que foi a pessoa que mudou, porque outra pode ter posto o mesmo valor nesse meio.
2. **Enter segurado.** A repetição da tecla é ignorada no campo.
3. **Quem não abre a Ficha Técnica** lê "Peça ao administrador para cadastrar (completar, corrigir) a ficha técnica". A regra é uma só
   (`oQueFazerComAFicha`), usada no quadro, na linha da lista e no rodapé, e um teste a prende à permissão que a seção pede.
4. **O preço é de uma porção.** O rótulo diz "Custo de uma porção" no cadastro e "de custo por porção" na lista. A frase das porções é a
   mesma nas três telas (`fraseDaPorcao`); só muda onde corrigir, que na Ficha Técnica é o campo Rendimento da própria janela.
5. **Outro aparelho já resolveu.** A mesma conta que tira o produto da lista decide o tom: informação quando o preço de agora cabe,
   "Confira e escolha de novo" quando ele continua. Nos dois casos a tela avisa se este aparelho ficou com o preço de antes.
6. **A base que some com o campo aberto.** O campo espera por ela.
7. **Complementos do cardápio online.** Entraram na leitura: uma consulta a mais, só a coluna do produto (`produto_grupos`), presa ao
   mesmo token das outras. A tela usa a palavra da aba do Delivery, Complementos.
8. **Painel e lista.** Ficou como resíduo 11, com a linha que resolve.

Testes: 40 a mais (47 nomes novos, 7 no lugar de antigos). 43 dos 47 foram vistos falhando com o código de antes; os outros quatro são
guardas do que já valia. 28 defeitos plantados: os 2 que passaram de primeira (registro em dobro da mesma dúvida) ganharam três
testes, e hoje todos são acusados.

Chromium, em 1366x657 e 390x844, com o Supabase falso, como dona e como gerente sem a permissão Configurações: lista, cadastro com e sem
ficha, Ficha Técnica, preço que outro aparelho mudou (cabe e não cabe), Enter segurado (nenhuma gravação), resposta perdida e resposta
perdida com a internet fora. Nada passa da largura, na página nem dentro dos quadros. Sem internet, a frase da dúvida leva cerca de 7
segundos, que é o tempo de o supabase-js repetir a leitura.

Lint e build limpos. Sem migration, sem banco. Suíte inteira: 738 arquivos, 12238 testes, 12237 verdes. O que falhou é o mesmo teste
instável do delivery citado acima ("lê o porquê no pagamento"), que passou rodado sozinho.

## Acertos da integração (2026-12-25)
A última revisão aprovou e deixou quatro pontos menores. Entraram os quatro, com teste visto falhando antes: a releitura dos produtos
que falhou é tentada de novo ao fechar e ao abrir a janela, mesmo com a dúvida já resolvida; o registro da gravação cuja resposta se
perdeu leva sempre a ressalva, também quando o preço é lido na hora, porque o valor sugerido é igual para todos e outra pessoa podia já
ter posto o mesmo; a frase da ficha que rende mais de uma porção só manda corrigir "nesse caso", o de quem vende a receita inteira; e
os produtos com complementos do cardápio online são lidos em páginas, sem o teto de linhas da API.
A leitura independente achou mais dois, também corrigidos: o registro da resposta perdida diz o que a tela mostrava, e não que o preço era
aquele; e a releitura que falha marca de novo que falta reler, porque uma de antes pode terminar bem no meio e apagar a marca.

## Resíduos (registrados, fora deste item)
1. **Combo** não tem preço sugerido. O custo dele soma vários produtos, subprodutos sem ficha e escolhas.
2. **O Salvar do cadastro continua gravando o produto inteiro**, sem conferir se outro aparelho mudou o preço, o nome ou a unidade
   nesse meio. Já era assim, e vale também para o preço posto pelo botão. Fechar pede a mesma conferência em `useProdutos`.
3. **Ficha incompleta com custo abaixo do máximo não aparece na lista do Painel**: `custoDaFicha` soma zero no que falta, e o
   produto parece em dia. A Ficha Técnica e o cadastro dizem o que falta, o Painel não. Fechar mexe em `regras/painel.js`.
4. **Outro aparelho já aberto segue com o preço de antes** até recarregar ou voltar para o app depois de um minuto, como no cadastro.
   A tela diz isso depois de mudar.
5. **As fichas técnicas são lidas por qualquer login do estabelecimento pela API** (`config_select_auth`), como antes (resíduo 8 da
   rodada 233). Esta rodada não abriu acesso nenhum: as telas novas só leem para a gestão.
6. **Quem tem a permissão Relatórios vê o custo no Painel**, também o caixa a quem o dono deu essa permissão. Já era assim.
7. **O aviso do Painel** continua dizendo "custo acima de 35% do preço". O arquivo está em outro trabalho aberto.
8. **O custo máximo só se muda pela lista dos produtos acima dele.** Sem nenhum produto acima, a janela não abre. Já era assim.
9. **O Painel usa 35% calado quando não consegue ler o custo máximo** (`useDashboard`). A janela da lista lê de novo e avisa.
10. **Preparo da casa não muda em cascata** (resíduo 2 da rodada 233): o custo do molho dentro do prato é o que foi digitado.
11. **O aviso do Painel não relê as fichas.** Corrigida a ficha em outro aparelho, a lista já mostra certo e o aviso continua contando o
    produto, até recarregar a página. O arquivo é do PR 340. Resolve com uma linha em
    `src/features/dashboard/desktop/DashboardView.jsx`, onde a janela é montada: trocar `onFechar={() => setVerCmv(false)}` por
    `onFechar={() => { setVerCmv(false); recarregarFichas(); }}` (`recarregarFichas` já vem de `useDashboard` ali).
12. **A leitura logo depois da queda pode ver o preço de antes com a gravação ainda a caminho.** A tela diz que não mudou, e a mudança
    entra um instante depois, sem registro. Tocar de novo diz que mudou. Fechar pede um número por pedido no banco (migration).
13. **Na Ficha Técnica, "Para mudar o preço, abra o produto em Cadastro Produtos"** aparece também para quem tem Configurações e não tem
    Cadastro de produtos. Só acontece com permissão montada à mão: nenhum cargo de fábrica é assim.

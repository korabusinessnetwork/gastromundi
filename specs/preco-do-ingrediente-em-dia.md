# Preço do ingrediente em dia: ao importar a nota, o que mudou de preço e os pratos afetados

## 1. Escopo
Ao terminar de importar uma nota do fornecedor, a tela de sucesso mostra o que mudou de preço, quais pratos usam
aquele ingrediente e quanto o custo de cada um muda. Com um toque, o custo entra nas fichas técnicas.

- **Quadro "O que mudou de preço nesta nota"**, na tela "Nota importada com sucesso!" (Gestão, Notas de Entrada). Vale
  igual para a nota que veio pelo XML e para a digitada à mão, porque as duas terminam na mesma tela. Para cada
  ingrediente que mudou: de quanto para quanto, por qual unidade, quanto subiu ou baixou e quantos pratos usam. O
  ingrediente que não mudou de preço, mas está com outro custo na ficha, aparece com o preço desta nota (ajuste 1). Em
  seguida, os pratos com o custo da porção antes e depois, todos marcados, e o botão "Atualizar o custo desses pratos".
- **Nada muda sem o toque.** Desmarcar um prato deixa a ficha dele como está. O preço de venda não muda, e a tela diz.
- **Na ficha técnica**, escolher um ingrediente do estoque já traz o custo da última compra, na unidade da ficha, com a
  data e o preço da compra embaixo da linha. O custo continua editável.
- **O que não dá para converter com certeza não muda sozinho**: aparece em "Confira antes, estes não mudam sozinhos", com
  o motivo e o botão "Abrir Ficha Técnica".

## 2. Fora de escopo
- **Preço de venda sugerido** (segunda etapa, decisão do dono): nada toca `products.price`.
- **Lista das últimas compras por fornecedor** (segunda etapa).
- **Migration**: não há. O preço por compra já é gravado em `estoque_entradas.preco_unitario` desde a 20261124.
- Frete, desconto e impostos fora do preço do item no custo (avaliado na seção 3; resíduo 1).
- O preparo da casa em cascata (resíduo 2).
- `src/features/dashboard`: a conta do custo da porção (`custoDaFicha`) é usada por import, sem mudança.
- `src/utils/parseNFe.js`: não foi tocado.

## 3. Origem e decisões que este item honra
- Rodada 233, pedido do dono de 2026-12-22. O custo usa a **última compra**, não a média; o preço de venda fica para a
  segunda etapa; nada muda sem confirmação; sem migration.
- **Fatos conferidos no código antes de construir:** nenhuma tela lia `estoque_entradas.preco_unitario`; as fichas são
  uma lista só em `config` (`fichas_tecnicas`), gravada inteira, sem conferir se outra pessoa mudou; a unidade do
  ingrediente é texto livre; o fator de consumo vem 1 quando ninguém preenche.

Decisões tomadas aqui:

- **O que é "a compra".** Uma nota é uma compra. O mesmo produto em duas linhas da mesma nota vale o total pago
  dividido pela quantidade. Não é média entre compras, é o preço daquela compra. Brinde (preço zero) não é preço.
- **O que é "a última".** A de data mais recente; no mesmo dia, a gravada por último. Nota antiga importada depois não
  passa por cima: a tela diz que já há compra mais recente e não oferece prato. Data digitada no futuro (2062 no lugar
  de 2026) vale pelo dia em que a nota foi gravada, senão ela seria "a última" para sempre.
- **Primeira compra não é aumento.** Não aparece em "o que mudou". Mas se a ficha está com outro custo, o prato aparece
  para atualizar, com o título "Custo dos pratos com o preço desta nota". O mesmo vale para o preço igual ao da compra
  anterior com a ficha atrasada, que é o caso de quem fechou o quadro da outra vez.
- **Conversão com certeza** (`fatorSeguroParaEstoque`): a mesma unidade do estoque; peso com peso e volume com volume
  (1 g é sempre 0,001 kg); ou a unidade de consumo do cadastro com o fator preenchido. O fator 1 entre unidades
  diferentes é o valor de quem não preencheu e **não** conta. Cadastro que contradiz a medida (1 g valendo 1000 kg) não
  converte. "LT" não é lido como litro: na nota fiscal costuma ser lata.
- **Trava contra o custo mil vezes errado.** Mesmo convertendo, o custo que ficaria 5 vezes maior ou menor que o da
  ficha pede conferência (quase sempre a unidade da ficha está trocada). O mesmo para o preço que muda 5 vezes ou mais
  de uma compra para a outra, e para a nota com o fator contrário à unidade (KG na nota, grama no estoque e fator 1).
  Com o fator 1 que a tela põe sozinha e unidades que não têm conversão certa (CX na nota, un no estoque), o limite é
  menor e o custo da ficha precisa confirmar o preço: ver o ajuste 1.
- **Preço igual não repete a conferência**: o aviso da unidade aparece quando o preço muda, e não a cada nota.
- **Gravação**: relê as fichas na hora do toque e troca só o custo do ingrediente que continua com a mesma unidade e o
  mesmo custo que a pessoa viu. O que outra pessoa mudou nesse meio fica como ela deixou, e a tela diz qual prato. Se
  nada sobrou para mudar, não grava. Tentar de novo depois de uma resposta perdida não duplica nada. Releitura que volta
  sem nenhuma ficha é falha, e não verdade: ver o ajuste 1.
- **A Área Admin recebe a lista nova** (`onFichasAtualizadas`). Sem isso, salvar uma ficha logo em seguida, na mesma
  tela, gravaria a lista carregada antes, com os custos velhos.
- **Desconto, frete e impostos ficam fora.** Incluir mudaria o `preco_unitario` que a importação grava em
  `notas_fiscais_itens` e em `estoque_entradas`, e o preço novo não seria comparável com o das notas já gravadas. A tela
  diz "Valores da nota, sem frete, impostos e descontos.".
- **Leitura com limite por produto.** As últimas 40 entradas de cada produto, numa consulta só, pela tabela
  `products` com `estoque_entradas` embutida. Uma lista simples com limite geral podia cortar o produto comprado de vez
  em quando. Conferida contra um PostgREST 12.2.8 com Postgres 16 local, descartável: 61 entradas no primeiro produto
  devolveram 40, em ordem e sem o brinde, e o produto sem compra veio com a lista vazia.
- **Quem usa.** A tela já exige a permissão Configurações, e a regra do banco só deixa gerente e admin lerem
  `estoque_entradas` e gravarem `fichas_tecnicas`, dentro do próprio estabelecimento. Nenhum acesso novo. Para quem o
  banco não deixa ler, a ficha técnica fica como antes, sem recado.

### Por que é intuitivo
O quadro aparece sozinho, no momento em que a pessoa acabou de lançar a nota, sem ela procurar nada. Ele fica embaixo dos
botões da tela de sucesso: quem só quer importar segue no mesmo ritmo, e o botão que a pessoa está para tocar não sai do
lugar quando a comparação chega. Cada linha responde "de quanto para quanto" em reais por quilo, litro ou unidade, com a
seta e a palavra Subiu ou Baixou, e não só a cor. O prato mostra o antes e o depois, a linha inteira marca e desmarca, e o
botão diz o que faz. Sem mudança, é uma frase só.

## 4. Arquivos afetados
- `src/features/estoque/regras/precoDoIngrediente.js` (novo): última compra, comparação, efeito nas fichas, gravação só
  do confirmado e os textos de preço por unidade. Regras puras.
- `src/features/estoque/dados/compras.js` (novo): as duas leituras de `estoque_entradas`.
- `src/features/estoque/hooks/usePrecosDaNota.js` (novo) e
  `src/features/estoque/desktop/notasFiscais/PrecosDaNota.jsx` e `.css` (novos): o quadro.
- `src/features/estoque/hooks/useNotasFiscais.js`, `desktop/NotasFiscaisTab.jsx` e
  `desktop/notasFiscais/NotaAssistenteXml.jsx`: a tela de sucesso sabe qual nota gravou e mostra o quadro.
- `src/features/admin/hooks/useCustoDaUltimaCompra.js` (novo), `desktop/FichasTecnicasTab.jsx` e `.css`: o custo da
  última compra na ficha.
- `src/features/admin/desktop/AdminView.jsx`: recebe a lista nova e abre a Ficha Técnica.
- `src/utils/conversaoUnidades.js`: duas funções novas, `fatorEntreMedidas` e `fatorSeguroParaEstoque`. As que já
  existiam não mudaram.
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`: a regra e a fase.
- Testes novos: `precoDoIngrediente.test.js`, `compras.test.js`, `PrecosDaNota.test.jsx`, `FichasTecnicasTab.test.jsx`;
  ampliados: `conversaoUnidades.test.js` e `AdminView.test.jsx`.

## 5. Critérios de aceite
1. Depois da nota digitada, a tela mostra de quanto para quanto, quanto subiu, quantos pratos usam e o custo da porção
   antes e depois, sem gravar nada. Prova: "mostra de quanto para quanto, quanto subiu, quantos pratos usam e o custo
   antes e depois" (`PrecosDaNota.test.jsx`).
2. A nota pelo XML mostra o mesmo quadro. Prova: "a nota que veio pelo XML mostra o mesmo quadro".
3. Um toque atualiza os marcados, e o desmarcado fica igual. Prova: "um toque atualiza o custo dos pratos marcados, e o
   desmarcado fica como estava".
4. A gravação relê a lista e não apaga o que outra pessoa mudou, nem na mesma ficha, nem em outra, nem ficha criada nesse
   meio. Prova: "relê as fichas antes de gravar e não apaga o que outra pessoa mudou enquanto isso", "a ficha que mudou de
   custo em outro aparelho fica como está lá, e a tela diz qual", "se todas as fichas mudaram em outro aparelho, não grava
   a lista à toa" e os testes de `aplicarNovosCustos` em `precoDoIngrediente.test.js`.
5. A comparação é com a última compra, não com a média; primeira compra não é aumento; preço igual é igual; nota antiga
   não passa por cima da mais recente; no mesmo dia vale a última gravada; duas linhas do mesmo produto valem o total
   pago pela quantidade; brinde fica de fora; data no futuro vale pelo dia da gravação. Prova: `ultimaCompra` e
   `compararPrecos` em `precoDoIngrediente.test.js`.
6. O custo antes e depois sai da mesma conta do Painel. Prova: "lista o prato com o custo da porção antes e depois, pela
   conta do Painel".
7. Unidade que não converte com certeza nunca vira custo, pede conferência e leva à Ficha Técnica. Prova:
   `fatorSeguroParaEstoque` em `conversaoUnidades.test.js`, "unidade que não converte com certeza vira conferência, nunca
   custo" e "unidade que não converte pede conferência, não entra na atualização e leva à Ficha Técnica".
8. O custo mil vezes errado não passa: unidade trocada na ficha, preço que saltou 5 vezes e fator esquecido na nota entre
   medidas do mesmo tipo (KG e grama), este inclusive na primeira compra e com a ficha sem custo. O fator esquecido na
   nota em caixa, fardo ou unidade está nos critérios 17 a 19. Prova: "custo que ficaria 5 vezes maior ou menor vira
   conferência", "preço que saltou demais pede conferência da nota e não mexe em prato nenhum" e "fator esquecido (KG na
   nota, grama no estoque) não vira custo mil vezes maior, nem na primeira compra e com a ficha sem custo".
9. Leitura que falha não parece nota que falhou: a tela diz que a nota entrou, que só não deu para comparar, e deixa
   comparar de novo. Vazio logo depois de gravar também é falha. Prova: "se a leitura das compras falhar, a nota continua
   importada e dá para comparar de novo" e "leitura que volta vazia, com a nota recém-gravada, é falha, e não preço igual".
10. Gravação ou releitura recusada avisa, mantém a lista e deixa tentar de novo. Prova: "recusa ao gravar avisa, mantém a
    lista e deixa tentar de novo" e "a releitura que falha não grava nada".
11. Sem mudança, é só uma frase; sem prato ligado, só a mudança; nota sem produto vinculado não mostra nada nem lê preço.
    Prova: "sem mudança de preço e com a ficha em dia, é só uma frase", "preço que mudou sem nenhum prato ligado mostra só
    a mudança" e "nota sem produto vinculado não mostra quadro nem lê preço".
12. Na ficha técnica, o custo vem preenchido na unidade da ficha, com data e preço à vista, continua editável, não troca o
    que a pessoa digitou, recalcula se a unidade mudar e fica vazio quando não converte. Nenhum campo novo vai para a
    ficha gravada. Prova: os 7 testes de `FichasTecnicasTab.test.jsx`.
13. A Ficha Técnica aberta depois da atualização mostra o custo novo. Prova: "a Ficha Técnica abre com o custo novo, e não
    com o que estava carregado" (`AdminView.test.jsx`).
14. As leituras pedem só as colunas usadas, e o erro sobe como erro. Prova: `compras.test.js`.
15. Nenhum texto novo tem travessão nem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js`.

16. A releitura que volta vazia na hora de gravar é falha: nada é gravado, a Área Admin não recebe a lista vazia, a tela
    avisa sem dizer "outro aparelho" e deixa tentar de novo. Prova: "a releitura que volta sem linha nenhuma é falha: não
    grava, não zera a Ficha Técnica e deixa tentar de novo" e a mesma com a lista vazia (`PrecosDaNota.test.jsx`).
17. Unidade da nota sem conversão certa para a do estoque e fator 1: na primeira compra com a ficha sem custo, com o custo
    da ficha muito diferente, ou com o preço muito diferente da compra anterior, o prato vai para "Confira antes" e a tela
    diz a unidade da nota, a do estoque e o preço. Prova: o grupo "com o fator da nota sem preencher"
    (`precoDoIngrediente.test.js`) e o grupo "fator esquecido com a nota em caixa" (`PrecosDaNota.test.jsx`).
18. Quem compra a embalagem como uma unidade só não é incomodado quando o preço acompanha o da compra anterior e o da ficha.
    Prova: "quem compra PCT igual a un de verdade segue sem aviso quando a compra anterior e a ficha batem" e "quem compra a
    caixa como uma unidade só não é incomodado quando o preço acompanha o de antes".
19. O esquecimento repetido na nota seguinte também não vira custo. Prova: "quem esquece o fator em toda nota não grava o
    custo errado na segunda: a compra anterior tem o mesmo erro".
20. Todo ingrediente que muda o custo de um prato aparece na tela com o preço usado, também na primeira compra e com o preço
    igual, e separado dos que mudaram de preço. Prova: "primeira compra não aparece como aumento, mas a ficha atrasada pode
    ser atualizada", "preço igual com a ficha atrasada também diz qual ingrediente e qual preço", "quando um ingrediente
    mudou de preço e o prato muda por causa de outro, a tela mostra os dois separados" e `semMudancaQueAlteramPratos`.
21. O mesmo ingrediente em duas linhas iguais da ficha conta como atualizado; ingrediente sem quantidade diz o que falta, e
    não R$ 0,00; produto sem ficha ligada não vira "nenhum prato usa". Prova: "o mesmo ingrediente em duas linhas iguais
    conta como atualizado, e não como mudado por outra pessoa", "ingrediente sem quantidade na ficha diz o que falta, e não
    que o prato passa a custar zero" e "preço que mudou sem nenhum prato ligado mostra só a mudança".

## 6. Edge cases
- **Preço por grama ou mililitro**: a tela mostra por quilo ou por litro, senão viraria "R$ 0,04". Preço de centavos
  (guardanapo, canudo) mostra até quatro casas, para a mudança aparecer.
- **Custo que muda menos de 1 centavo na porção**: a tela diz isso, em vez de mostrar dois valores iguais.
- **Ficha sem custo no ingrediente**: "sem custo hoje, passa a R$ 4,20".
- **O mesmo prato com um ingrediente que muda e outro a conferir**: entra na atualização só com o que converte, e o outro
  aparece na conferência.
- **Prato que saiu do cadastro**: usa o nome guardado na ficha.
- **A correção de um preço errado**: depois de uma nota com o fator esquecido, a nota seguinte, certa, também muda mais de
  5 vezes e pede conferência uma vez.
- **Sair da tela com a gravação a caminho**: a gravação termina e a Área Admin recebe a lista nova.
- **A resposta da gravação se perde**: tentar de novo relê, vê que o custo já está lá e conta como atualizado.
- **A pessoa digita o custo antes de a última compra chegar**: o digitado fica.
- **Todas as fichas apagadas em outro aparelho durante a conferência**: a tela diz que não deu para atualizar, e não grava.
  Não há como separar isso da leitura sem login, e o erro sem gravação é o lado seguro.
- **Unidade em branco na nota digitada**: vale "UN", como já valia na importação. Com o estoque em quilo e a ficha sem
  custo, a primeira compra pede conferência.

## 7. Ordem segura de publicação
Só o deploy do app. Não há migration, e o app novo lê colunas que já existem em produção. Voltar atrás é voltar o deploy:
as fichas atualizadas ficam no formato de sempre (`custoUnit` em texto).

## Resultado do build (2026-12-22)
- Testes vistos falhando antes, pelo motivo certo: as funções que não existiam, o quadro que não aparecia e o campo de
  custo vazio na ficha.
- 24 defeitos plantados de propósito nas regras, no gancho e na conversão: 22 acusados de primeira. Os 2 que passaram
  (leitura vazia e gravação sem mudança) ganharam teste e passaram a ser acusados.
- Tela conferida no navegador, com o Supabase falso do projeto, em 1366 e em 820 de largura: nota, atualização, conferência
  e ficha técnica.
- 80 testes novos. Suíte inteira verde (555 arquivos, 8427 testes), lint limpo e build limpo. Sem migration.

## Ajuste 1 da revisão (2026-12-22)
O revisor independente apontou três problemas importantes e três menores. Os seis foram confirmados no código e corrigidos.

1. **Releitura vazia apagava as fichas.** Com a sessão vencida e a renovação falhando, o banco responde "nenhuma linha", sem
   erro. A gravação aceitava isso como verdade e zerava a lista da Área Admin, e salvar uma ficha em seguida apagava as
   outras. Agora a releitura sem nenhuma ficha é falha: há prato confirmado, então a lista não pode estar vazia.
2. **Fator esquecido em caixa, fardo ou unidade virava custo.** Vale quando a unidade da nota é outra, não converte com
   certeza e o fator é 1. Nesse caso:
   - o preço que muda metade ou mais da compra anterior (1,5 vez, para cima ou para baixo) pede conferência. O limite geral
     continua em 5 vezes. A menor embalagem tem 2 unidades, então o esquecimento no mínimo dobra o preço;
   - o prato só é oferecido se o custo que já está na ficha confirma o preço, dentro do mesmo limite;
   - com o preço igual ao da compra anterior não há aviso, como já era nas outras conferências.

   **Onde este ajuste vai além do pedido, com a prova.** A correção sugerida aceitava o preço da compra anterior como
   confirmação. Quem esquece o fator esquece em toda nota: na segunda, a compra anterior tem o mesmo erro, os dois preços
   batem e a caixa de R$ 42,00 voltaria a ser o custo de uma lata, já marcada (critério 19). Por isso quem confirma é o
   custo da ficha, que uma pessoa pôs ou aceitou. Quem compra PCT igual a un digita o custo na ficha uma vez e não vê mais o
   aviso (critério 18).
3. **A tela pedia para confirmar sem dizer o ingrediente nem o preço.** A primeira compra e o preço igual com a ficha
   atrasada agora aparecem com o preço desta nota por unidade. Quando a nota também tem ingrediente que mudou de preço,
   ficam separados, em "Preço ainda diferente na ficha técnica". O título dos pratos passou a ser "Pratos que mudam de
   custo", que é verdade em todos os casos.
4. **Ingrediente em duas linhas iguais**: cada linha confirma uma mudança. Se só uma das duas mudou em outro aparelho, a
   ficha continua sendo avisada como deixada de fora.
5. **Ingrediente sem quantidade**: a tela diz que falta a quantidade, em vez de "passa a R$ 0,00".
6. **"Nenhum prato usa"** virou "Nenhuma ficha técnica ligada a este produto". O caso do ingrediente digitado à mão está no
   resíduo 10.

**Por que continua intuitivo:** o preço que vai para a ficha está sempre à vista antes do botão, e o aviso do fator diz as duas
unidades, o preço por unidade que saiu da conta e onde acertar, com o botão para lá.

- 22 testes novos. Vistos falhando antes, pelo motivo certo: 18 deles e 2 que já existiam e mudaram (a lista vazia aceita,
  o prato oferecido com o preço da caixa, o ingrediente fora da tela, a linha repetida e os textos). Três guardam o que não
  pode mudar para quem usa PCT igual a un, e um nasceu de um defeito plantado.
- Dois testes de antes trocaram de cenário: a lista vazia, que era tratada como "mudou em outro aparelho", agora é falha, e
  o preço que saltou demais passou a ter KG na nota, para não cair no aviso do fator.
- 17 defeitos plantados: 14 acusados de primeira. Um mostrou código que sobrava, e ele saiu; os outros 2 ganharam teste.
- Tela conferida no navegador, com o Supabase falso do projeto, em 1366 e em 820 de largura, com os cinco casos na mesma nota.
- Suíte inteira verde (555 arquivos, 8449 testes), lint limpo e build limpo. Sem migration.

## Resíduos (registrados, fora deste item)
1. **Frete, desconto e impostos por fora (IPI, substituição tributária)** não entram no custo. O leitor do XML guarda só o
   preço do item (`vUnCom`). Incluir muda o que a importação grava e pede uma decisão sobre as notas antigas.
2. **Preparo da casa não muda em cascata.** Se o queijo muda, a ficha do molho entra na lista, mas os pratos que usam o
   molho continuam com o custo digitado do molho.
3. **Duas gravações no mesmo instante.** A releitura reduz a janela ao tempo entre ler e gravar, mas não a fecha: a lista é
   uma linha só de `config`. Fechar pede uma função no banco (migration).
4. **A tela da Ficha Técnica aberta em outro aparelho** continua gravando a lista inteira que carregou, como antes. Salvar
   uma ficha lá, sem recarregar, volta os custos atualizados aqui. É o defeito antigo da lista única, agora mais visível.
5. **O lucro de períodos passados também muda.** O Financeiro e o Desempenho calculam o custo das vendas antigas com a
   ficha de hoje (`calcularCustoVendas`), e já era assim. Atualizar o custo muda o lucro mostrado dos meses anteriores.
6. **Nota importada com o fator errado não se corrige pela tela.** O preço errado fica como a última compra até a próxima
   nota, e aparece na ficha técnica, com a data, para a pessoa trocar. Se ela aceitar esse custo na ficha, ele passa a
   confirmar as notas seguintes. A quantidade também entrou errada no estoque (10 em vez de 120). O aviso certo é antes de
   confirmar a nota, no passo em que o fator é digitado, e fica para outro item.
7. **Entrada dada pela tela de Estoque não tem preço**, então não conta como compra.
8. **As fichas técnicas são lidas por qualquer login do estabelecimento pela API** (`config_select_auth`), como antes desta
   rodada. A tela só abre para quem tem a permissão.
9. Na janela da ficha com menos de 640 de largura, a coluna do custo já não aparecia. O custo é preenchido e o recado
   aparece, mas trocar o valor pede uma tela mais larga.
10. **Ingrediente digitado à mão na ficha, sem ligação com o produto do estoque, não é atualizado**, mesmo com o nome igual.
    A tela não afirma mais que nenhum prato usa, mas também não avisa que o nome existe em alguma ficha. Ligar pelo nome é
    palpite, e palpite não muda custo.
11. **A carga da Área Admin aceita a leitura vazia como verdade.** É o mesmo caso do ajuste 1, na abertura da tela e não na
    gravação do quadro: sem login e sem erro, as listas abrem zeradas e salvar grava por cima. Já era assim antes desta
    rodada e vale para fichas, fornecedores, compras e impostos. Visto na leitura do código, sem teste.
12. **Fator esquecido em embalagem que custa quase o mesmo que a unidade** (peça de queijo de cerca de 1 kg lançada como 1
    kg) não é acusado, porque o preço por quilo sai quase certo.

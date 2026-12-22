# Rodada 230: Pix com QR Code no valor certo, na chave do estabelecimento

## 1. Escopo
Hoje o Pix no caixa é só um nome: o cliente lê a plaquinha, digita o valor à mão, erra e a fila para. Com
a chave Pix do estabelecimento cadastrada, escolher Pix passa a mostrar um QR Code com o valor exato.

- **No caixa do computador.** Ao tocar em Pix, o painel de pagamento mostra o valor, quem recebe, o QR Code
  e "Confira a entrada no aplicativo do seu banco, nunca no comprovante do cliente.". O botão de receber, no
  mesmo lugar, passa de "Receber R$ 47,90 · Pix" para "Recebi o Pix de R$ 47,90". Nenhum toque a mais. Há um
  botão "Copiar código" para mandar o Pix por mensagem.
- **Na conta dividida.** Cada parte em Pix tem o próprio QR Code, com o valor da parte e "Pagamento 2 de 3"
  em cima, um aberto por vez. O botão diz "Recebi R$ 100,00 em 3 pagamentos".
- **Na venda rápida do celular.** O mesmo QR Code, embaixo das formas de pagamento, que vem para a tela
  sozinho, e o mesmo "Recebi o Pix de ..." no lugar do "Confirmar pagamento".
- **O cadastro da chave**, em Configurações, Meios de Pagamento, no computador e no celular: tipo da chave,
  chave, nome de quem recebe (já vem com o do estabelecimento) e cidade. Com tudo certo aparece um QR Code
  de teste de R$ 0,01, ou do valor que o dono quiser, para conferir no banco dele antes de salvar. Depois de
  salva, o cartão mostra a chave, "Testar QR Code", "Trocar chave", "Remover" e quem mexeu na chave.
- **Só o administrador muda a chave, e quem garante é o banco**, com o registro de cada mudança.

Por que é intuitivo: a próxima ação continua sendo o mesmo botão no mesmo lugar, e o texto dele diz o que a
pessoa está afirmando ("Recebi"). O valor aparece grande em cima do código, para o caixa e o cliente
conferirem juntos. No cadastro, o erro aparece no próprio campo, em português, o botão de salvar só acende
quando está tudo certo, e enquanto a chave é editada o outro "Salvar" da tela some, para sobrar um só.

## 2. Fora de escopo
- **Delivery** (reabriria a decisão 031, pagamento online adiado): nenhum arquivo do delivery foi tocado.
- **QR Code na conta impressa em papel.**
- **Saber sozinho se o Pix entrou**: exige gateway ou API de banco, com custo. A confirmação é humana.
- **O código da nota fiscal para Pix (17)** não muda.
- Notas de atualização, backlog, histórico do loop, `memory/decisions.md` e a aplicação da migration no
  Supabase: ficam com a integração e com o dono.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-22, aprovado. CLAUDE.md: intuitividade, custo zero, segurança
  multi-estabelecimento (RLS por `tenant_atual_id()`, trava RESTRICTIVE, mensalidade com `IS NOT TRUE`),
  tela não fala com o Supabase, sem travessão nem emoji na tela.
- **Decisões tomadas aqui:**
  - **A chave fora da `config`.** A `config_write_gerente_admin` (20240108) deixa o gerente gravar qualquer
    chave da config, e quem troca a chave Pix desvia o dinheiro. Tabela própria, `chave_pix`, uma linha por
    estabelecimento, sem permissão de escrita nem para o servidor.
  - **Quem lê** são os cargos que registram venda no banco (`vendas_all_caixa_up`): caixa, gerente e
    administrador. O garçom não lê; se alguém liberar o PDV para ele, a tela cobra como hoje.
  - **O registro das mudanças** (`chave_pix_trocas`) guarda a chave de antes e a de depois inteiras, porque é
    o que o dono precisa para saber para onde o dinheiro foi. Por isso só o administrador lê. O registro
    geral de atividades, que o gerente também lê, ganha só "Chave Pix salva." ou "Chave Pix removida.", sem a
    chave.
  - **A chave é lida do banco a cada cobrança**, e não uma vez por turno: trocada pelo administrador, vale na
    próxima conta de todos os aparelhos. Enquanto o banco responde, a chave guardada no aparelho **não** é
    mostrada, porque pode ter sido trocada; depois de 3 segundos sem resposta, ela entra.
  - **A cópia do aparelho só vale para falha de rede.** Se o banco responder com recusa ou erro, a tela cobra
    como sempre cobrou. "Sem chave" confirmado pelo banco apaga a cópia.
  - **O convite para cadastrar** aparece só para o administrador e só quando o banco confirmou que não há
    chave. Numa falha de leitura pode já haver uma, e convidar confundiria.
  - **Pix pela maquininha.** Com o add-on de TEF ligado e o Pix marcado para passar nela, o caixa não mostra
    outro QR Code (o cliente poderia pagar duas vezes), e o cadastro explica por quê.
  - **O QR Code fica preso ao valor dele.** Quando o valor muda, o desenho antigo some na hora, antes de o
    novo ficar pronto: o cliente nunca lê o valor de antes.
  - **O desenho entra como imagem** (`<img>` com `data:`), e não com `dangerouslySetInnerHTML`: não abre um
    segundo ponto de injeção no app. Fundo branco e módulos pretos sempre, em qualquer tema, senão a câmera
    não lê.
  - **CPF, CNPJ e celular são conferidos** (dígitos verificadores, DDD e o 9), na tela e no banco. Chave de
    telefone só celular, como o Pix define.
  - **O nome que o cliente vê é o do dono da conta**, que o banco dele busca pela chave, e não o que foi
    digitado aqui. A tela diz isso no teste, porque é o que protege o dono de uma chave errada.
  - **Nome próprio:** "Cantina da Praça" vira "Cantina da Praca", porque o formato não aceita acento.

## 4. O formato do código, e o que foi confirmado
- **Confirmado:** o CRC do exemplo de Pix estático do Manual de Padrões para Iniciação do Pix (chave
  aleatória, sem valor, txid `***`) bate com o do manual, `1D3D`; o CRC da sequência "123456789" é `29B1`, o
  valor de conferência conhecido desse CRC; o código montado aqui, tirando o campo do valor, é o exemplo do
  manual letra por letra. Fora do projeto, quatro códigos com valor foram comparados com o pacote público
  `pix-utils` 2.8.2: iguais campo a campo, com a única diferença de ele pôr nome e cidade em maiúsculas (o
  exemplo do manual usa "Fulano de Tal"). E o QR Code foi lido por um leitor de verdade (`jsQR`) direto da
  foto da tela, no computador (1024, 1366 e 1920 de largura), na conta dividida, no cadastro e no celular,
  sempre com o valor certo.
- **Não confirmado:** o PDF do Banco Central não abriu desta máquina (a rede da sessão bloqueia
  `www.bcb.gov.br`), então o exemplo do manual veio do conhecimento do formato e de uma busca que confirmou o
  final `63041D3D`, e não da leitura do documento. **Nenhum pagamento de verdade foi feito**: o teste de
  R$ 0,01 com o aplicativo do banco fica com o dono, antes de confiar.

## 5. Arquivos afetados
- `supabase/migrations/20270301_chave_pix_do_estabelecimento.sql` (nova) e `supabase/schema.sql`
- `scripts/cenarios-banco/130-chave-pix-do-estabelecimento.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
- `src/features/caixa/regras/codigoPix.js` (o código do Pix) e `chavePix.js` (tipos, conferência e frases)
- `src/features/caixa/dados/chavePix.js` (leitura, funções do banco e cópia do aparelho)
- `src/features/caixa/hooks/useChavePix.js` (a chave na cobrança) e `useCadastroChavePix.js` (o cadastro)
- `src/features/pdv/hooks/useCobrancaPix.js` e `src/features/pdv/regras/pixNaMaquininha.js`
- `src/features/pdv/pix/` (`QrPix`, `CadastroChavePix`, `TesteQrPix` e os `.css`): as peças que o computador
  e o celular dividem
- `src/features/pdv/desktop/checkout/PainelPagamento.jsx`, `src/features/pdv/desktop/CheckoutView.jsx` e
  `CheckoutView.css`
- `src/pages/mobile/modulos/pdv/PdvModulo.jsx` e `.css`
- `src/features/configuracoes/desktop/MeiosPagamentoTab.jsx`,
  `src/pages/mobile/modulos/configuracoes/SecaoPagamentos.jsx`
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o trecho do Pix e duas linhas nas permissões)
- Testes novos ao lado de cada arquivo e o guarda `src/lib/chavePixSqlGuard.test.js`

`useCheckout.js`, `useFinalizarPagamento.js` e `usePdv.js` (PR 316) não foram tocados: o gancho é novo e o
painel recebe o resultado por propriedade.

## 6. Critérios de aceite
1. Escolher Pix no caixa mostra o QR Code com o total exato (com taxa de serviço e desconto) e quem recebe.
   Prova: "o QR Code cobra o total da conta com a taxa, e Recebi o Pix registra a venda em Pix"
   (`PDVView.pix.test.jsx`, o caminho inteiro) e "ao tocar em Pix, aparece o QR Code do total com quem
   recebe, e o botão vira Recebi o Pix" (`PainelPagamento.pix.test.jsx`).
2. O botão de receber é o mesmo, no mesmo lugar, com um toque só. Prova: o mesmo teste compara o elemento
   antes e depois e conta uma confirmação.
3. O código é o Pix estático com valor, com todos os campos e o CRC certos. Prova: `codigoPix.test.js` (o
   exemplo do manual, a leitura campo a campo pelo tamanho, o valor em centavos sem ruído de conta).
4. Valor zero, negativo, que não é número ou grande demais não gera QR Code. Prova: "valor zero, negativo ..."
   em `codigoPix.test.js` e "conta zerada pelo desconto não tem QR Code e continua Receber" no painel.
5. Na conta dividida, cada parte em Pix tem o QR Code do valor dela, um por vez, dizendo de qual parte é, e
   mudar o valor da parte muda o QR Code. Prova: os quatro testes de "Pix com QR Code na conta dividida".
6. O QR Code do valor antigo some na hora quando o valor muda, e o desenho atrasado não entra por cima.
   Prova: os dois testes de `QrPix.test.jsx`.
7. A tela manda conferir no aplicativo do banco, nunca no comprovante. Prova: "mostra o QR Code, o valor e
   quem recebe, e manda conferir no aplicativo do banco".
8. O mesmo na venda rápida do celular. Prova: `PdvModulo.pix.test.jsx`, com o código montado de verdade.
9. Copiar o código funciona, e quando o aparelho não deixa, o código aparece para copiar à mão. Prova: os dois
   testes de copiar em `QrPix.test.jsx`.
10. Sem chave, ou com a leitura falha, tudo continua como antes; o administrador vê o convite só quando não há
    chave. Prova: "sem chave Pix cadastrada" no painel, os testes antigos do painel e do checkout sem nenhuma
    mudança, e os três testes de sem chave e falha no celular.
11. Funciona sem internet com a chave já carregada no aparelho; com a rede de volta, vale a do banco. Prova:
    `useChavePix.test.jsx` (sem internet, rede que caiu no meio, rede lenta) e `chavePix.test.js` de `dados`.
12. A chave trocada pelo administrador vale na próxima cobrança. Prova: "lê de novo a cada cobrança ..." e "a
    chave é lida ao entrar na cobrança, e não quando o módulo abre no começo do turno".
13. Só o administrador ativo cadastra, troca ou remove, e isso é regra do banco: gerente, caixa, garçom,
    visitante, administrador desligado, rebaixado, de outra loja, sem cadastro ou sem estabelecimento são
    recusados. Prova: bloco 2 do cenário 130.
14. Ninguém grava direto nas tabelas, nem o administrador nem o servidor, e o registro não se muda nem se
    apaga. Prova: bloco 5 do cenário 130 e o guarda.
15. Cada mudança fica registrada com a chave de antes, a de depois, quem (pelo login) e quando (hora do
    servidor); salvar sem mudar nada não cria linha; duas trocas ao mesmo tempo não perdem nenhuma chave.
    Prova: blocos 1 e 8 do cenário 130; na tela, "mostra quem mexeu na chave e quando".
16. Um estabelecimento não lê nem muda a chave do outro, nem com uma regra de acesso aberta por engano, nem
    com outra aba do navegador logada em outro. Prova: bloco 6 do cenário 130; "chave de outro
    estabelecimento nunca é usada, do banco nem da cópia" e "outra aba entrou em outro estabelecimento no
    meio da edição: não grava a chave nele".
17. A chave é conferida por tipo, na tela e no banco, com o mesmo resultado. Prova: a mesma tabela de chaves
    em `chavePix.test.js` e no bloco 3 do cenário 130; fora do projeto, 11.000 chaves sorteadas e sujas
    deram o mesmo resultado nos dois lados.
18. O cadastro avisa que a chave fica visível para quem paga, recomenda a aleatória ou o CNPJ e mostra o QR
    Code de teste antes de salvar. Prova: `CadastroChavePix.test.jsx`.
19. O cadastro só diz que salvou quando o banco confirma. Prova: "recusa do banco aparece na tela ..." e
    "resposta sem confirmação não é dada como salva".
20. A mensalidade vencida não deixa mudar a chave. Prova: bloco 7 do cenário 130.
21. Com o Pix pela maquininha, o caixa não mostra outro QR Code. Prova: `useCobrancaPix.test.jsx`,
    `PDVView.pix.test.jsx` e "com o Pix marcado para a maquininha, explica por que ...".
22. Nada de travessão nem emoji na tela. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js`.

**Vistos falhando antes:** o cenário 130 sem a migration ("FALHOU: 1. o administrador cadastra a chave
Pix"); os testes das telas (painel, celular, configurações) sem o QR Code e sem o cadastro; os das regras,
dos dados e dos ganchos sem o arquivo; e "outra aba entrou em outro estabelecimento ..." com a gravação ainda
acontecendo. Os testes de "sem chave, tudo como antes" passaram desde o início, e são a guarda disso. O
guarda de SQL foi escrito com a migration pronta, e prova por mutação que pega cada trava tirada.

**Resultado:** 22 de 22 critérios em sim. 129 testes novos; `npm test` 564 arquivos e 8476 testes;
`npm run cenarios-banco` 1902 conferências, 0 falhas (91 do cenário 130), com a 20270301 aplicando duas
vezes; lint sem erro e build limpo. A migration não foi aplicada em produção.

## 7. Casos-limite
- **App novo no ar antes da migration:** a leitura falha, o caixa cobra como hoje, sem convite, e o cadastro
  diz "Não deu para ler a chave Pix".
- **O cliente paga e o caixa não confirma, ou o contrário:** igual a hoje com a plaquinha. O sistema não sabe
  se o Pix entrou.
- **O cliente lê o QR Code duas vezes:** o Pix estático pode ser pago mais de uma vez; o banco avisa o
  cliente, e o caixa devolve pelo aplicativo.
- **A resposta do salvar se perde:** salvar de novo a mesma chave não cria outra troca no registro.
- **Chave trocada com uma cobrança já aberta na tela:** aquela cobrança segue com a chave de quando abriu; a
  próxima já vem com a nova.
- **CNPJ com letras (o formato novo da Receita):** a tela recusa com frase própria e indica a chave
  aleatória.
- **Tela baixa:** o QR Code encolhe até 220 px para caber junto com o valor, o aviso e o Trocar.

## 8. Ordem segura de publicação
1. Mesclar e deixar o app novo subir. Sem a migration, nada muda para ninguém.
2. Rodar a `20270301_chave_pix_do_estabelecimento.sql` no SQL Editor. Ela só cria coisa nova: não mexe em
   tabela, regra nem função que já existe.
3. Conferir em produção só lendo: as duas tabelas com RLS, quatro regras de acesso e o vigia sem novidade.
4. O administrador cadastra a chave, lê o QR Code de teste de R$ 0,01 com o banco dele, confere o nome e só
   então salva.

Para voltar atrás basta remover a chave em Configurações: o caixa volta a cobrar em Pix como antes.

## 9. Resíduos
- **CNPJ alfanumérico como chave Pix**: o sistema ainda valida CNPJ só com números (`src/lib/documento.js`,
  o mesmo da nota fiscal). Quando o resto do sistema aceitar, a conferência da tela e a do banco mudam juntas.
- **A chave guardada no aparelho não sai no logout.** As outras cópias offline saem pelo `SessaoProvider`,
  fora do território desta rodada. A chave não é segredo (todo cliente que paga a vê), e sem login a cópia
  não é lida. Se o dono quiser, é uma linha a mais no logout.
- **Quem mexe no navegador do caixa** (ferramentas de desenvolvedor) pode trocar a cópia do aparelho e
  mostrar outro QR Code sem internet. Com internet vale a chave do banco. O nome de quem recebe, que o
  cliente vê no banco dele, é a defesa que sobra, como na plaquinha de papel.
- **Marcar qual parte da conta dividida já pagou** não entrou: o QR Code diz "Pagamento 2 de 3", mas a tela
  não guarda quem já pagou.

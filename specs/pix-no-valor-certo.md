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
  - **A cópia do aparelho só vale para falha de rede**, e erro sem código do banco (um 502 do servidor no
    caminho) e banco fora do ar (resposta 500 ou maior, seção 12, ponto 3) contam como rede. Se o banco recusar a
    leitura, a tela cobra como sempre cobrou. "Sem chave" só apaga a cópia quando quem leu podia ler e o login é deste estabelecimento (seção 11, ponto 3).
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
- **A resposta do salvar se perde:** a tela relê a chave do banco. Se a nova está lá, diz que salvou; se não
  dá para saber, diz isso e não mostra chave nenhuma como certa. Salvar de novo a mesma chave não cria outra
  troca no registro.
- **Chave trocada com uma cobrança já aberta na tela:** aquela cobrança segue com a chave de quando abriu; a
  próxima já vem com a nova.
- **CNPJ com letras (o formato novo da Receita):** a tela recusa com frase própria e indica a chave
  aleatória.
- **Tela baixa:** ver "Ajuste 1 da revisão", ponto 7. O QR Code encolhe até 200 px e aparece inteiro a partir
  de 625 px úteis de altura; o que cabe junto com ele em cada altura está medido lá, e na seção 11, ponto 8, com a
  chave guardada no aparelho.
- **Chave trocada com um aparelho sem internet:** esse aparelho mostra o QR Code da chave antiga até a rede
  voltar, com o aviso de que é a chave guardada nele. Quando a rede volta, o código muda na hora.

## 8. Ordem segura de publicação
1. Mesclar e deixar o app novo subir. Sem as migrations, a cobrança não muda para ninguém, e a tela de Usuários já
   avisa quem é o único administrador (seção 12, ponto 2).
2. Se o dono aprovar, a `20270304_so_admin_ativo_mexe_em_usuarios.sql` (seção 11, ponto 1, e seção 12, ponto 1). Ela
   não depende da 20270301 e nenhuma tela precisa dela, mas o melhor é estar no ar antes de cadastrar a chave, e
   depois do app novo, que é quem avisa o único administrador. Na ordem:
   - **Antes, só leitura:** esta consulta lista o estabelecimento sem nenhum administrador ativo com conta de acesso.
     Depois da migration, ninguém dele mexe em usuários nem em permissões, e só a Kora resolve. O esperado é vir
     vazia. Se listar alguém, dar o cargo a uma pessoa com conta antes de seguir (o SQL está nos resíduos da seção 12).

     ```sql
     SELECT t.id, t.nome, t.slug,
            count(*) FILTER (WHERE u.role = 'admin' AND u.active IS TRUE AND a.id IS NULL) AS admin_sem_conta,
            count(*) FILTER (WHERE u.role = 'admin' AND u.active IS NOT TRUE) AS admin_desligado
       FROM public.tenants t
       LEFT JOIN public.users u ON u.tenant_id = t.id
       LEFT JOIN auth.users a ON a.id = u.auth_id
      GROUP BY t.id, t.nome, t.slug
     HAVING count(*) FILTER (WHERE u.role = 'admin' AND u.active IS TRUE AND a.id IS NOT NULL) = 0
      ORDER BY t.nome;
     ```

     `admin_sem_conta` é administrador cadastrado que não tem conta para entrar, `admin_desligado` é o que foi
     desligado, e os dois em zero querem dizer que não há administrador nenhum.
   - **Também só leitura:** a tela nunca grava permissão para o cargo de administrador, então esta consulta também
     tem de vir vazia. Linha aqui foi gravada por fora, e a migration não a apaga.

     ```sql
     SELECT t.nome, r.permissions, r.updated_at
       FROM public.role_permissions r
       JOIN public.tenants t ON t.id = r.tenant_id
      WHERE r.role = 'admin'
      ORDER BY t.nome;
     ```
   - Rodar a migration no SQL Editor.
   - **Depois, só leitura:** as seis travas, três em cada tabela:
     `SELECT tablename, policyname, cmd FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE '%so_admin_ativo' ORDER BY 1, 2;`
3. Rodar a `20270301_chave_pix_do_estabelecimento.sql` no SQL Editor. Ela só cria coisa nova: não mexe em
   tabela, regra nem função que já existe.
4. Conferir em produção só lendo: as duas tabelas com RLS, quatro regras de acesso e o vigia sem novidade.
5. O administrador cadastra a chave, lê o QR Code de teste de R$ 0,01 com o banco dele, confere o nome e só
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
- **A cópia do aparelho não mostra a data em que foi guardada.** O aviso diz que a chave é a guardada; a data
  só ajudaria quem sabe quando o administrador trocou, e o painel não tem altura sobrando.
- **Mudança que entra depois da releitura.** Se o servidor ainda estiver gravando quando a tela desiste (20
  segundos) e relê, ela mostra a chave de antes. A frase continua sendo "não deu para confirmar", e o registro
  das mudanças mostra a troca na próxima leitura.
- **A releitura segura a tela.** Com a rede parada, o botão fica em "Salvando..." até 20 segundos do salvar e
  mais 6 da releitura (medido com o cliente do banco de verdade e a rede parada; ver seção 11, ponto 7). Sem
  internet nenhuma, as duas falham em poucos segundos.
- **Conta dividida com 625 px úteis:** o QR Code aparece inteiro, mas o aviso de conferir, logo acima dele,
  só aparece em parte. Rolar um pouco mostra o resto.
- **Marcar qual parte da conta dividida já pagou** não entrou: o QR Code diz "Pagamento 2 de 3", mas a tela
  não guarda quem já pagou.

## 10. Ajuste 1 da revisão
A revisão independente pediu um ponto obrigatório e seis menores. Os sete foram confirmados no código e
corrigidos. A migration e o cenário 130 não mudaram.

1. **Enter salvava a chave antes do teste (obrigatório).** O teste do QR Code fica dentro do formulário, então
   o Enter do teclado, ou o "Ir" do celular, em qualquer campo, gravava a chave nova sem o dono ter lido o
   código com o banco dele. Agora só o toque em "Salvar chave Pix" grava.
2. **Resposta perdida ao salvar ou remover.** O banco podia ter gravado, e a tela dizia "Sem internet" e
   voltava a mostrar a chave antiga. Agora ela relê do banco: se a mudança está lá, diz que salvou; se não
   está, diz "Não deu para confirmar se a mudança entrou"; se a releitura também falha, não mostra chave
   nenhuma e oferece "Tentar de novo". Erro sem código (rede, tempo limite, servidor no caminho) entra aqui;
   com código, foi o banco que recusou e desfez tudo, e a frase continua "Nada foi alterado".
3. **Chave guardada no aparelho sem aviso.** O QR Code ganhou a linha "Não deu para atualizar a chave Pix,
   usando a que está guardada neste aparelho.", nos mesmos termos das opções da venda rápida.
4. **O QR Code sumia quando a internet voltava.** A chave que já está na tela fica enquanto o banco responde.
   Ela sai se o banco devolver outra, disser que não há nenhuma ou recusar a leitura.
5. **Rede lenta sem nenhum sinal.** Com o Pix escolhido e uma chave guardada no aparelho (a condição é da seção
   11, ponto 4), aparece "Carregando o QR Code do Pix...", no computador, na conta dividida (na parte em que o código vai abrir) e no celular. O botão não trava.
6. **Registro das mudanças fácil de esconder.** A lista mostra o usuário junto do nome ("Beto Lima (beto)", os de
   hoje da conta que fez a mudança, seção 11, ponto 2), diz
   quando há mais do que as 5 últimas e abre as mais antigas até a primeira, e avisa quando não pôde ser lida.
   Nada disso inclui mudança de outro estabelecimento, se outra aba do navegador entrou nele.
7. **QR Code cortado em tela baixa.** O que vem para a tela agora é o quadro do código, e não o topo do
   cartão. Até 720 px de altura, o aviso vai para cima do código e o cabeçalho aperta. Medido no Chromium, com
   o aplicativo inteiro aberto e o código lido da foto da tela por um leitor (`jsQR`) em todos os casos:

| Tela (área útil) | Antes | Agora |
|---|---|---|
| 1024x625 e 1366x625, pagamento único | cortado 49 px, o leitor não leu | código inteiro, com o aviso; o valor está no botão |
| 1366x657, pagamento único | cortado 17 px, o leitor não leu | código inteiro, com o aviso; o valor está no botão |
| 1024x625, conta dividida | cortado de 155 a 192 px, o leitor não leu | código inteiro, aviso em parte |
| 1024x768 e 1366x768, conta dividida | cortado de 24 a 57 px, o leitor não leu | código inteiro, com o aviso; em 1366 também o valor |
| 1024x768 e 1366x768, pagamento único | tudo à vista | igual |
| 1920x1080 | tudo à vista | igual |
| Celular 360x640 e 390x844 | tudo à vista | igual |

   A conta dividida em 768 px de altura não estava na lista da revisão e tinha o mesmo defeito.

**Critérios novos**

23. Enter em qualquer campo do cadastro, inclusive no valor do teste, não grava a chave. Prova: "Enter em ...
    não salva: a chave só vale pelo toque em Salvar chave Pix" (quatro campos), e no Chromium, com zero
    gravações depois do Enter em três campos e uma depois do toque.
24. Com a resposta do salvar ou do remover perdida, a tela nunca afirma uma chave que não releu do banco. Prova:
    os cinco testes de "a resposta se perde no caminho" e "sem resposta, ou com um erro que não é do banco ...".
25. A chave guardada no aparelho aparece com aviso, no computador, na conta dividida e no celular. Prova: "com a
    chave guardada no aparelho, avisa ..." no `QrPix` e no painel, e "sem internet usa a chave guardada e avisa
    ..." no celular.
26. Com a rede oscilando, o QR Code que já está na tela não some, e muda só se a chave mudou. Prova: os cinco
    testes de "a rede oscila com a chave já na tela" e o do celular, que compara o mesmo desenho antes e depois.
27. Com a rede lenta, o Pix escolhido e uma chave guardada no aparelho, a tela diz que está carregando, sem travar
    o botão de receber. Prova: os três testes do painel e "com a rede lenta e uma chave guardada, diz que o QR
    Code está carregando" no celular. Sem chave guardada, critério 33.
28. O registro mostra o usuário de quem mudou, nunca esconde mudança sem dizer e avisa quando não pôde ser lido. Prova: os
    testes "há mais mudanças do que as mostradas ...", "se o registro não pôde ser lido ...", "falha ao abrir as
    mais antigas ..." e "mostra o usuário de acesso junto do nome".
29. O QR Code aparece inteiro a partir de 625 px úteis de altura. Prova: a tabela acima e "vem para a tela
    quando aparece ...", que confere que o alvo é o quadro do código.

**Arquivos novos:** `src/features/pdv/pix/TrocasDaChavePix.jsx` (a lista de quem mexeu na chave, que saiu do
cadastro) e `CarregandoQrPix.jsx`. **Vistos falhando antes:** os testes dos pontos 1 a 7, cada um pelo defeito
descrito (o do Enter com a gravação chamada uma vez, em cada um dos quatro campos). Ficam de fora cinco
guardas, que passaram desde o início ou foram escritas com a correção pronta: conta zerada sem "Carregando",
registro com todas as linhas na tela, chave removida com a rede de volta, troca de estabelecimento na cobrança
e a lista que não mistura mudanças de outro estabelecimento.

**Resultado:** 7 de 7 critérios novos em sim, 33 testes novos; `npm test` 564 arquivos e 8509 testes; lint sem
erro e build limpo; `npm run cenarios-banco` 1902 conferências, 0 falhas. Nada foi aplicado em produção.

## 11. Ajuste da revisão
A revisão de segurança e a revisão independente trouxeram nove pontos. Os nove foram conferidos no código e se
confirmaram.

1. **O administrador rebaixado ou desligado voltava a ser administrador (defeito anterior à rodada).** As regras
   de `users` olhavam só o cargo do token, que ainda vale por até uma hora depois do rebaixamento. Ele fazia
   UPDATE na própria linha, trocava a chave Pix e o token seguinte vinha com o cargo de novo, para sempre. A
   migration separada `20270304_so_admin_ativo_mexe_em_usuarios` cria `admin_ativo_no_cadastro()` (login,
   estabelecimento, ativo e cargo, lidos do cadastro) e três regras RESTRICTIVE em `users`, para criar, mudar e
   excluir. Nenhuma regra antiga muda, a leitura (de que o login depende) também não, e o super-admin e o
   servidor não são barrados. A função é VOLATILE de propósito: com STABLE, quem gravasse no mesmo instante em
   que era rebaixado desfazia o rebaixamento (cenário 134, bloco 7). A mesma migration fecha também a matriz de
   permissões por cargo (seção 12, ponto 1).
   - **`supabase/functions/manage-user` confere o cadastro ativo, e não só o token.** Ela busca `role`,
     `tenant_id` e `active` de quem chama em `users` e recusa quem não é administrador ativo (`decidirAcesso`). O
     furo a alcançava por tabela, porque o rebaixado consertava o próprio cadastro antes de chamar. Com a trava,
     não alcança mais. A função não foi mexida.
2. **O registro saía no nome de outra pessoa.** `quem` e `quem_nome` são texto da hora, e o administrador podia pôr
   o nome e o usuário de um colega, trocar a chave e voltar ao próprio nome. A lista agora acha a conta pelo
   login gravado (`quem_auth`), mostra o nome e o usuário de hoje dela e avisa "Na hora da mudança, o cadastro
   desta conta dizia Beto Lima (beto)." quando era outro. Conta excluída: fica o texto da hora, com "Esta conta foi
   excluída". Se o cadastro não pôde ser lido, a lista diz que não deu para ler, e não que a conta saiu.
3. **Leitura vazia tomada por "não há chave".** O banco não recusa quem não pode ler, responde vazio. Um garçom
   com Configurações liberada, ou uma aba com o token de outro estabelecimento, apagava a chave guardada no
   aparelho da caixa. Agora o vazio só vale quando o login deste navegador é deste estabelecimento e tem cargo que
   lê a chave, antes e depois da leitura. Senão, é "indisponível" e a cópia fica. O garçom lê na tela quem vê e
   quem cadastra a chave.
4. **"Carregando o QR Code do Pix..." para quem não tem chave.** O recado só aparece quando há uma chave guardada
   no aparelho. Quem nunca leu, ou leu "sem chave", cobra como hoje, sem recado.
5. **Código cru em Relatórios, Logs.** `config:chave_pix` agora aparece como Configurações.
6. **Teste do QR Code no celular.** A frase é "Leia com o aplicativo do seu banco, ou toque em Copiar código e cole
   no Pix copia e cola dele.", porque ninguém aponta a câmera para a própria tela.
7. **Espera longa com a rede parada.** O cliente do banco repete sozinho a leitura que falha por rede. Medido com
   ele e a rede parada: a leitura levava 87 segundos (4 pedidos), e com os 20 do salvar o botão ficava preso por
   107. As leituras da chave e do registro agora desistem em 6 segundos, como falha de rede: a cobrança segue em 6
   e o botão solta em 26. Na cobrança, a leitura continua por trás: se o banco responder depois, com a pessoa ainda
   no pagamento, a chave dele toma o lugar da guardada, na tela e no aparelho (achado da revisão final, porque a
   guardada pode ser a chave de antes). No cadastro e no registro, a resposta atrasada é ignorada.
8. **Aviso da chave guardada fora da vista em tela baixa.** Até 720 px de altura ele vira uma linha só, colada no
   código: "Usando a chave Pix guardada aqui.". O espaço veio do "Selecione como o cliente vai pagar", que some até
   820 px de altura enquanto há um QR Code aberto, porque o Pix já foi escolhido. Esconder esse texto só junto do
   aviso não servia: quando a internet voltava, o aviso sumia, o cabeçalho crescia e cortava 23 px do código, e o
   leitor não lia (medido). Medição nova, com o mesmo método da seção 10 (Chromium, aplicativo inteiro, `jsQR`):

| Tela (área útil), chave guardada no aparelho | Antes | Agora |
|---|---|---|
| 1024x625 e 1366x625, pagamento único | aviso fora da vista | aviso, conferir e código inteiros |
| 1366x657, pagamento único | aviso cortado 13 de 39 px | aviso, conferir e código inteiros |
| 1024x625 e 1366x625, conta dividida | aviso fora da vista | aviso e código inteiros, conferir em parte |
| 1366x657, conta dividida | aviso fora da vista | aviso e código inteiros, conferir em parte |
| 1024x768 e 1366x768, conta dividida | aviso cortado 16 de 59 px (1366) | aviso, conferir e código inteiros |
| 1024x768, 1366x768 e 1920x1080, pagamento único | aviso, conferir e código inteiros | igual |
| Celular 360x640 e 390x844 | aviso, conferir e código inteiros | igual |

   O leitor leu o código nas 23 medições paradas (com a chave do banco e com a guardada) e nas 9 em que a internet
   volta com o código na tela. Nestas, em 625 px de altura, o código anda 1 px; nas telas com folga ele sobe o lugar
   do aviso que sumiu (até 49 px em 1920x1080) e continua inteiro.
9. **Um 502 tirava o QR Code da tela.** Erro sem código do banco é o caminho até ele que falhou (502, 504): a chave
   que já está na tela fica, e sem nenhuma vale a guardada. Só a recusa do banco tira na hora. O banco fora do ar
   responde com código e ainda escapava daqui (seção 12, ponto 3).

**Critérios novos**

30. O rebaixado e o desligado, com o token de administrador ainda valendo, não criam, não mudam nem excluem usuário
    nenhum, nem a própria conta, e não chegam à chave Pix; o token seguinte vem sem o cargo. Prova: blocos 2, 3 e 7
    do cenário 134, que também mostra o caminho inteiro passando quando as três travas são tiradas.
31. Quem podia continua podendo: o administrador ativo cadastra, edita, desliga, exclui e muda a própria linha; o
    super-admin, o servidor, o provisionamento, o cadastro pelo site e a `manage-user` seguem; outro
    estabelecimento, gerente, caixa, garçom e visitante são recusados. Prova: blocos 1, 4, 5 e 6 do cenário 134 e o
    guarda `usuariosSoAdminAtivoSqlGuard.test.js`, com mutações.
32. O registro mostra a conta que trocou a chave, com o nome e o usuário de hoje, e avisa quando na hora era outro ou
    quando a conta saiu. Prova: "quem trocou é a conta ...", "a conta que não existe mais ..." (regras), "cada
    mudança vem com o nome e o usuário de hoje ..." (dados), "quem trocou aparece com o nome de hoje ..." (tela) e a
    conferência nova do bloco 1 do cenário 130, com a conta achada depois de trocar o nome e o usuário.
33. Leitura vazia de quem não podia ler não vira "sem chave" nem apaga a cópia, e quem não tem chave guardada não vê
    recado de carregando. Prova: "resposta vazia com ..." (quatro logins), "outra aba trocou o login no meio ...",
    "quem não lê a chave (garçom ...)", "quem leu não podia ler ..." e "com a rede lenta e sem chave guardada, cobra
    como sempre, sem recado".
34. A mudança da chave aparece em Relatórios, Logs, como Configurações. Prova: `apoio.test.jsx`.
35. O teste do cadastro serve para quem está no celular. Prova: a frase inteira em "cadastra: confere, mostra o QR
    Code de teste ...".
36. Na cobrança, a resposta que chega depois dos 6 segundos ainda vale: o grupo "a leitura passou do teto e a resposta
    chega depois" (`useChavePix.test.jsx`).
    Com a rede parada, a leitura da chave e a do registro desistem em 6 segundos, como falha de rede. Prova: "com a
    rede parada, a leitura d... desiste em poucos segundos" (as duas) e a medição do ponto 7.
37. O aviso da chave guardada aparece inteiro junto do código em toda tela da tabela, e quando a internet volta o
    código continua inteiro e legível. Prova: a tabela e "em tela baixa do caixa, o aviso da chave guardada vira uma frase
    curta ...", que guarda as regras de estilo.
38. Com a chave na tela, 502 e 504 não tiram o QR Code, e a recusa do banco tira. Prova: "a internet volta e a
    leitura dá 502 ...", "erro sem código ..." (três casos) e "a internet volta e o banco recusa a leitura ...".

**Casos-limite e resíduos**
- **O token antigo ainda vale até expirar (até uma hora) para o que confere só o cargo dele**, como a `config`. Isso
  é de antes e não mudou. O acesso acaba com o token, mas **o que foi gravado nesse intervalo fica**. Por isso as
  tabelas que decidem acesso precisam da trava: `users` e a matriz de permissões por cargo têm (seção 12, ponto 1), e o
  que ainda não tem está listado nos resíduos da seção 12.
- **Uma única gravação que rebaixa a si mesmo e a outras pessoas** para na própria linha, porque a partir dali quem
  grava já não é administrador. As telas gravam uma pessoa por vez.
- **Sem saber o estabelecimento da tela** (a carga inicial falhou), o cadastro diz que não deu para ler, em vez de
  oferecer o cadastro. Recarregar resolve.
- **Navegador antigo, sem `:has()` no estilo:** o texto do cabeçalho não some, e em tela baixa o aviso pode ficar em
  parte fora da vista, como era.

**Arquivos novos:** `supabase/migrations/20270304_so_admin_ativo_mexe_em_usuarios.sql`,
`scripts/cenarios-banco/134-so-admin-ativo-mexe-em-usuarios.sql`, `src/lib/usuariosSoAdminAtivoSqlGuard.test.js` e
`src/features/relatorios/desktop/apoio.test.jsx`. **Vistos falhando antes:** os testes novos rodaram contra o código
do ajuste 1, e 30 falharam, mais o guarda, sem a migration: os de tela, de leitura e de gancho pelo defeito descrito,
e os de função nova porque ela não existia. O cenário 134 rodou num banco sem a 20270304 e falhou em "o rebaixado não
volta a própria linha para administrador (o defeito)". Contra a migration mudada, ele pega a função com STABLE e a
função sem conferir `active`. Passaram desde o início, como guardas: os rótulos de sempre nos Logs e "o banco recusa a
leitura, com código".

**Resultado:** 9 de 9 critérios novos em sim, 35 testes novos; `npm test` 566 arquivos e 8544 testes (um, de
`src/context`, estourou o tempo com a máquina cheia e passou sozinho); lint sem erro e build limpo; `npm run cenarios-banco`
1955 conferências, 0 falhas (51 do cenário 134), com a 20270304 aplicando duas vezes. Nada foi aplicado em produção.

## 12. Ajuste da revisão: a matriz de permissões, o único administrador e o banco fora do ar
A revisão de segurança do ajuste anterior trouxe cinco pontos. Os cinco foram conferidos no código e no banco
descartável e se confirmaram.

1. **O rebaixado ou desligado ainda gravava a matriz de permissões por cargo, e o efeito não acabava com o token.** As
   regras de `role_permissions` (20260828) olham só o cargo do token. Reproduzido: o Rui, que virou caixa, gravou
   `{"estoque": true}` para o cargo caixa e `{"configuracoes": false}` para o cargo administrador. O banco lê essa
   matriz em `pode_ver_clientes`, `estoque_quem_ajusta`, `estoque_autorizador_pela_senha` e `jarvas_quem_cadastra_cardapio`, entre outras, então ele voltava a ter o que
   o dono tirou, e todos os administradores perdiam a tela de Configurações. A mesma `20270304`, que não foi aplicada,
   ganhou três regras RESTRICTIVE em `role_permissions` (criar, mudar e excluir), com a condição das de `users`. A
   leitura não muda, porque o app de todos os cargos lê a matriz para abrir. O nome do arquivo ficou.
2. **O único administrador ficava sem volta se mudasse o próprio cargo por engano.** É efeito da trava: a segunda
   gravação, a de voltar atrás, já é recusada. Em Configurações, Usuários, quem edita a si mesmo e é o único
   administrador vê os outros cargos apagados e o motivo: "Você é o único administrador. Torne outra pessoa
   administradora antes de mudar o seu cargo.". Quando há outro, salvar com outro cargo pergunta "Mudar o seu cargo?" e
   diz que só outro administrador pode devolver; cancelar volta ao cadastro como estava.
   - **Administrador sem conta de acesso não conta como outro**, porque não entra e não devolve cargo nenhum. Acontece
     quando a criação da conta falha, e com quem acabou de ser cadastrado, até a lista ser lida de novo. A frase aí é
     outra e diz o que fazer: recarregar a tela, ou excluir o cadastro e fazer de novo.
   - **Excluir a si mesmo:** a tela já não oferecia, a própria linha não tem o botão. Ganhou um teste que guarda isso.
   - Por que é intuitivo: a tela mostra o limite antes do erro, no lugar onde a pessoa ia tocar, e diz o próximo passo.
3. **Com o banco fora do ar, o QR Code da chave guardada sumia no meio da leitura do cliente.** Sem alcançar o banco, o
   servidor da API responde 503 com código próprio (PGRST000, PGRST001, PGRST002), e o Postgres reiniciando responde
   57P03. Tudo que tinha código era tomado por recusa. Agora, em `lerChavePix`, resposta 500 ou maior é falha do caminho
   e o erro sai sem código. Conferido com o cliente do banco de verdade: ele tenta 4 vezes e entrega o 503 depois de 7
   segundos, ou seja, é uma resposta que chega depois do limite de 6.
4. **"Confira a internet e tente de novo" para quem só precisava entrar de novo.** Quem acabou de mudar de cargo e
   recarregou a tela ainda tem o token antigo, e tentar de novo nunca resolvia. O cadastro diz "Seu acesso mudou. Saia e
   entre de novo para ver a chave Pix.", a lista diz o mesmo para "quem mexeu na chave", e o botão "Tentar de novo" não
   aparece. Vale também quando outra aba do navegador entrou em outro estabelecimento, que é o mesmo remédio. Se o
   estabelecimento da tela ainda não carregou, continua a frase da internet, porque aí tentar de novo resolve.
5. **Consulta para rodar antes da `20270304`**, na seção 8, passo 2. Rodou no Postgres descartável com sete lojas, e
   listou só as seis sem administrador que consiga entrar: com administrador sem conta, com administrador desligado e
   sem administrador nenhum. Os nomes de coluna conferem com o `schema.sql`.

**Critérios novos**

39. O rebaixado e o desligado, com o token de administrador ainda valendo, não criam, não mudam nem apagam linha da
    matriz de permissões, nem pelo upsert que a tela usa, e com o token seguinte o cargo novo continua com o que o dono
    deixou. Prova: bloco 8 do cenário 134, que também mostra o caminho inteiro passando quando as três travas saem.
40. Quem podia continua podendo: o administrador ativo grava, muda e apaga a matriz, o servidor e o super-admin não são
    barrados, e todos os cargos continuam lendo. Gerente, caixa, garçom, visitante, login sem cadastro e administrador de
    outro estabelecimento são recusados. Prova: bloco 8 do cenário 134 e o guarda
    `usuariosSoAdminAtivoSqlGuard.test.js`, com dez mutações e a conferência de que nenhuma trava é de leitura.
41. O único administrador não muda o próprio cargo pela tela, e lê por quê; o resto do cadastro dele continua mudando.
    Prova: `proprioCargo.test.js` e "o único administrador não consegue escolher outro cargo para si ...", "o outro
    administrador que não tem conta ..." e "o outro administrador saiu da lista com o cadastro aberto ...".
42. Com outro administrador, mudar o próprio cargo pede confirmação, e só grava depois dela; editar outra pessoa ou
    cadastrar alguém não muda. Prova: "com outro administrador, mudar o próprio cargo pede confirmação ...", "sem mudar o
    cargo ...", "mudar o cargo de outra pessoa continua direto ..." e "cadastrar alguém novo não muda ...".
43. Ninguém exclui a si mesmo pela tela. Prova: "ninguém exclui a si mesmo ...".
44. Com o banco fora do ar ou reiniciando, o QR Code fica na tela, na volta da internet e quando a resposta chega depois
    dos 6 segundos; a recusa de verdade continua tirando. Prova: `useChavePix.foraDoAr.test.jsx`, com o gancho e a leitura
    juntos (PGRST000, PGRST001, PGRST002 e 57P03, nos dois caminhos), e os casos de status em `chavePix.test.js`.
45. Login sem o cargo que lê: a tela manda sair e entrar de novo, sem "Tentar de novo", no cadastro e na lista, e as
    mudanças que já estavam na tela ficam. Prova: "o login deste aparelho não tem o cargo que lê ...", "o login ainda não é
    o de administrador ...", "o acesso mudou no meio da lista ..." e "o estabelecimento da tela ainda não carregou ...".

**Resíduos**
- **Dois administradores que se rebaixam ao mesmo tempo** ainda deixam o estabelecimento sem nenhum: cada um vê o outro
  na lista, e o banco aceita as duas gravações (reproduzido). O mesmo acontece sem ser no mesmo instante, porque a lista
  de usuários é lida quando o app abre: se o outro foi rebaixado depois, em outro aparelho, a tela ainda o mostra. Não
  há gatilho no banco para isso, por decisão desta rodada. Quem recupera é a Kora, no SQL Editor (conferido no Postgres
  descartável):

  ```sql
  -- 1. Só leitura: quem é quem no estabelecimento.
  SELECT u.id, u.name, u.username, u.role, u.active, u.auth_id IS NOT NULL AS tem_conta
    FROM public.users u
   WHERE u.tenant_id = '<id do estabelecimento>'
   ORDER BY u.id;

  -- 2. Devolve o cargo a uma pessoa que tem conta. Tem de voltar uma linha.
  UPDATE public.users
     SET role = 'admin', active = true
   WHERE id = <id da pessoa>
     AND tenant_id = '<id do estabelecimento>'
     AND auth_id IS NOT NULL
  RETURNING id, name, role;
  ```

  Depois a pessoa sai do sistema e entra de novo, para o cargo vir no token.
- **O que mais decide acesso no banco e ainda aceita gravação só pelo cargo do token** (conferido em todas as regras de
  escrita e funções do banco descartável; listado, sem mexer):
  - `config`, chave `limite_sangria`: `registrar_movimento_caixa` a lê para decidir quem retira dinheiro sem senha. O
    administrador ou o gerente rebaixado, com o token antigo, aumenta o limite, e o valor fica (reproduzido com o de
    administrador). A mesma regra (`config_write_gerente_admin`) alcança `caixa_aberto`, `sessao_aberta_em` e
    `fundo_atual`, que dizem se o caixa aceita movimento e a partir de quando a retirada é somada. A trava daqui não serve direto, porque o gerente também
    grava a `config`: precisa de uma que confira gerente ou administrador ativo.
  - `tenants` (o plano), `tenant_addons` e `assinaturas`, que decidem módulo, add-on e mensalidade: ninguém grava direto,
    só pelas funções do Console, e elas conferem `is_super_admin()`, que é o cargo `plataforma` do token. Vale só para quem
    deixou de ser da equipe da Kora, até o token dele expirar, e o que for gravado também fica.
  - As outras tabelas com escrita pelo cargo do token guardam dado da operação, e não quem pode o quê.
- **O único administrador ainda consegue tirar de si mesmo a permissão Configurações**, nas exceções do próprio cadastro
  ("Acesso deste funcionário"), e aí perde a tela. É de antes, não vem da trava, e o ponto da revisão era o cargo.
- **Salvar ou remover a chave com o banco fora do ar** continua dizendo "Não deu para mudar a chave Pix. Nada foi
  alterado, tente de novo.", que é o que acontece quando o servidor não alcança o banco. O ponto da revisão era a leitura.

**Arquivos novos:** `src/features/configuracoes/regras/proprioCargo.js` e o teste,
`src/features/configuracoes/desktop/UsuariosTab.css` e `src/features/caixa/hooks/useChavePix.foraDoAr.test.jsx`.
**Vistos falhando antes:** o cenário 134 com a `20270304` de antes, em "o rebaixado não libera para o próprio cargo novo
o que o dono tirou (o defeito)"; o guarda, sem as três travas novas; e 24 dos 34 testes novos, mais os quatro do cadastro
da chave que mudaram de frase, cada um pelo defeito descrito (os cinco da regra do cargo, porque ela não existia). Os
outros dez passaram desde o início, como guardas do que não podia mudar: a recusa de verdade com código, o
estabelecimento que ainda não carregou, salvar sem mudar o cargo, editar outra pessoa, cadastrar alguém novo e a própria
linha sem Excluir. A conferência do cargo na hora de salvar foi provada por mutação: sem ela, "o outro administrador saiu
da lista ..." grava. A tela foi vista no Chromium em 1366x768 e 390x844.

**Resultado:** 7 de 7 critérios novos em sim, 34 testes novos; `npm test` 568 arquivos e 8583 testes; lint sem erro e
build limpo; `npm run cenarios-banco` 1980 conferências, 0 falhas (76 do cenário 134), com a `20270304` aplicando duas
vezes. Nada foi aplicado em produção.

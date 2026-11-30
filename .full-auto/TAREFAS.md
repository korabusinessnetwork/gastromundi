# Tarefas

Legenda: `[ ]` pendente · `[~]` em andamento · `[x]` concluída e verificada · `[!]` bloqueada (com diagnóstico)

Formato: `- [ ] ID título | trilha: <nome> | depende: <IDs ou nenhum> | pronto quando: <critério>`

## Já entregue
- [x] T00 Dashboard do proprietário com alerta de CMV | trilha: dashboard | depende: nenhum | pronto quando: no ar (PR #141)

## Fase 1: Contratos
- [ ] T01 Contratos entre as frentes (beacon UDP, pareamento, documento de impressão) | trilha: base | depende: nenhum | pronto quando: .full-auto/CONTRATOS.md escrito

## Fase 2: Kora Printer imprime pelo pedido, com a configuração dele (item 4)
- [ ] T02 Motor de impressão empacotado no Kora Printer (regras do sistema via esbuild) | trilha: impressao | depende: T01 | pronto quando: a mesma comanda gera as mesmas linhas no sistema e no motor (teste)
- [ ] T03 Configuração local de impressão no Kora Printer (áreas com impressora, categorias e produtos; layout; largura), com importação da configuração atual do sistema | trilha: impressao | depende: T02 | pronto quando: testes da config e do import passam
- [ ] T04 POST /documento na Ponte: recebe o pedido, aplica a configuração local e enfileira por área, sem duplicar pela chave | trilha: impressao | depende: T03 | pronto quando: testes de rota passam
- [ ] T05 Sistema manda o pedido ao Kora Printer e entrega a configuração atual na primeira vez; Configurações, Impressão aponta para o Kora Printer | trilha: impressao | depende: T04 | pronto quando: testes do despacho e das telas passam
- [ ] T06 Telas do Kora Printer para impressoras e áreas, e para o layout | trilha: impressao | depende: T03 | pronto quando: janela abre no xvfb e salva a config (foto)

## Fase 3: APK do garçom que acha o Kora Printer (item 3)
- [ ] T07 Anúncio na rede (beacon UDP) a partir do Kora Printer | trilha: apk-ponte | depende: T01 | pronto quando: teste recebe o beacon
- [ ] T08 Pareamento por código de 6 dígitos (Kora Printer mostra, celular digita) | trilha: apk-ponte | depende: T01 | pronto quando: testes de pareamento passam
- [ ] T09 App Android (WebView) que descobre, pareia e alterna entre o Palm online e o da Ponte | trilha: apk-android | depende: T01 | pronto quando: projeto Gradle completo
- [ ] T10 GitHub Actions gera o APK | trilha: apk-android | depende: T09 | pronto quando: check-run verde e APK nos artefatos
- [ ] T11 Kora Printer: botão "Ligar celular do garçom" com o código | trilha: apk-ponte | depende: T08 | pronto quando: foto da janela

## Fase 4: Novo kora.codes com venda direta (item 2)
- [ ] T12 Página de venda do sistema web com pacote único | trilha: site | depende: T01 | pronto quando: foto em 3 resoluções
- [ ] T13 Cadastro sozinho: conta, pacote, pagamento por adaptador (provedor de teste), estabelecimento criado sozinho | trilha: site | depende: T12 | pronto quando: fluxo completo com o provedor de teste passa nos testes
- [ ] T14 Comparar gateways de pagamento (custo) para a decisão do dono | trilha: site | depende: nenhum | pronto quando: comparativo em PENDENCIAS

## Fase 5: Fechamento
- [ ] T15 Notas de atualização, docs, suíte, PR e merge (migrations com autorização do dono) | trilha: base | depende: todas | pronto quando: main atualizada ou pendência registrada

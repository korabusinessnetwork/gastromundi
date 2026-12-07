FRENTE 6, programas fora do navegador (commit d3b56db6). Só li o código, não alterei nada. Rodei `npx vitest run printer ponte` (26 arquivos, 469 testes, tudo verde) e `npm test` do bot (2 de 2). Também subi a Ponte numa porta de teste, só na pasta do scratchpad, e chamei de um IP da rede, não do localhost: a Ponte aceitou um pedido com preço zero (201) e anulou o código de pareamento depois de cinco tentativas erradas.

- id: P-01
  camada: programas
  gravidade: crítico
  titulo: O app do garçom troca o endereço do Kora Printer por qualquer anúncio da rede que traga o id certo, e entrega o token a quem anunciou
  prova: O id público vai sem proteção no anúncio UDP, a cada 2 segundos, para a rede inteira (ponte/lib/anuncio.js:61-63, ponte/servidor.js:1109-1123). O celular aceita qualquer pacote com esse id sem conferir nada (android-garcom/.../Descoberta.java:101-111). Em seguida grava o IP novo e abre o Palm nele (MainActivity.java:259-271). O endereço aberto leva o token na URL: `http://IP:porta/palm?t=TOKEN` (Pareamento.java:63-65).
  impacto: Qualquer aparelho no Wi-Fi do restaurante, inclusive o celular de um cliente, pode se passar pelo computador do caixa. Os celulares dos garçons passam a mandar o token e os pedidos para esse aparelho. Os pedidos somem e o token fica com estranho.
  correcao: Não trocar o IP só por causa de um anúncio. Antes de aceitar o endereço novo, o celular confere que quem responde ali conhece o token, por exemplo com um desafio assinado com o token em /saude, e o token sai da URL e vai num cabeçalho.
  esforco: médio
  depende_de: P-02

- id: P-02
  camada: programas
  gravidade: crítico
  titulo: Um token só para a casa toda, que viaja em texto aberto e nunca pode ser trocado nem revogado
  prova: O token nasce uma vez (ponte/servidor.js:148-149). /parear devolve o mesmo token a todo celular (servidor.js:578-581). Ele viaja por http na query `?t=` (lib/http.js:135-140, servidor.js:294). Não existe rota nem botão para trocar ou revogar o token (grep por "revog", "girar" e "trocar token" em ponte/, printer/ e android-garcom/ não acha nada). Prova rodada: com o token, um aparelho da rede fez `POST /pedido` e recebeu 201, e o pedido apareceu em `GET /pedidos` do caixa.
  impacto: Quem tem o token manda pedido que entra na comanda e sai na cozinha, e lê o cardápio e as comandas abertas. Isso inclui um ex-garçom, um celular perdido ou alguém que capturou o tráfego do Wi-Fi compartilhado. Hoje não há como cortar esse acesso.
  correcao: Dar um token por aparelho no pareamento, com lista de aparelhos e botão "desligar este celular" no Kora Printer, mais um botão "trocar a chave de todos".
  esforco: médio
  depende_de:

- id: P-03
  camada: programas
  gravidade: importante
  titulo: O preço do item vem do celular e o caixa grava do jeito que veio
  prova: ponte/lib/pedidos.js:45-54 aceita qualquer `price` maior ou igual a zero, e o total é só a soma do que o celular mandou (linha 72). src/hooks/usePonteLocal.js:34-49 copia os itens e o total para a comanda sem conferir com o catálogo. Prova rodada: um pedido com "Picanha" a preço 0 foi aceito, com total 0.
  impacto: Quem tem o token pode lançar item com preço zero ou errado, e a conta do cliente sai menor.
  correcao: A Ponte ou o caixa refaz o preço pelo id do produto no catálogo (snapshot) e recusa item que não está no catálogo.
  esforco: pequeno
  depende_de: P-02

- id: P-04
  camada: programas
  gravidade: importante
  titulo: Um Kora Printer falso na lista de pareamento pode mandar o app abrir qualquer site como se fosse o sistema
  prova: A lista de impressoras do pareamento é montada só com os anúncios UDP (Descoberta.java). A resposta do /parear define a `origem` que vira o "Palm online" (MainActivity.java:313-329, Pareamento.java:67-78). Essa origem aceita http (Pareamento.java:75), e o WebView navega para qualquer endereço http ou https (MainActivity.java:528-531).
  impacto: Um aparelho na rede anuncia um nome parecido. Se o garçom escolher esse na lista, o app passa a abrir uma página falsa, que pode pedir login e senha.
  correcao: No pareamento, mostrar e conferir a origem contra uma lista do sistema, ou pedir o código também no Kora Printer de verdade. Limitar a navegação do WebView à origem pareada e à Ponte.
  esforco: médio
  depende_de: P-01

- id: P-05
  camada: programas
  gravidade: importante
  titulo: Pedido do celular sem internet só sai na impressora se a aba do sistema estiver aberta no caixa, mas o Palm diz que "já chegou e vai sair"
  prova: POST /pedido só guarda o pedido na fila (ponte/servidor.js:591-614). Quem puxa e imprime é o app do navegador (src/hooks/usePonteLocal.js:340-400). O texto de sucesso no celular diz "Ele já chegou no caixa e vai sair na impressora" (ponte/palm.html:158-161). O resumo do Kora Printer não olha os pedidos parados (printer/lib/estado.js:42-71).
  impacto: Com o navegador do caixa fechado ou deslogado durante a queda, o garçom vê "enviado" e a cozinha não recebe nada.
  correcao: O Kora Printer avisa e fica amarelo quando há pedido do celular parado há mais de um minuto. Melhor ainda, imprime ele mesmo a comanda do pedido do celular.
  esforco: médio
  depende_de:

- id: P-06
  camada: programas
  gravidade: importante
  titulo: Com a impressora fora por uns dois minutos e meio a fila desiste da comanda e não imprime sozinha quando ela volta
  prova: ponte/lib/filaImpressao.js:15 tem espera de 5s, 15s e 60s. A linha 19 limita a 5 tentativas, o que dá cerca de 2min20s. Depois disso o estado vira "falhou" (161-176) e o trabalho é apagado em 24h (205-214). Só o botão "Tentar de novo" reenvia (printer/main.js:349-357).
  impacto: Impressora sem papel ou desligada por poucos minutos e a comanda não sai mais sem alguém clicar. No meio do serviço isso vira prato esquecido.
  correcao: Continuar tentando enquanto a impressora não volta, com espera de no máximo 60s, mantendo o aviso vermelho, e reimprimir sozinho quando ela responder.
  esforco: pequeno
  depende_de:

- id: P-07
  camada: programas
  gravidade: importante
  titulo: Impressora do Windows desligada aparece como "impresso"
  prova: ponte/lib/impressoras.js, script RAW: o trabalho é dado como concluído quando o spooler aceita os bytes (WritePrinter). Logo depois a fila marca concluido (ponte/servidor.js:395-396) e a janela mostra "impresso" (printer/lib/estado.js:19). O spooler do Windows aceita trabalho com a impressora USB desligada. Esse último ponto é comportamento do Windows e precisa ser conferido numa máquina real.
  impacto: O aviso "A impressora não responde" nunca aparece para impressora USB. A comanda fica presa na fila do Windows sem ninguém saber.
  correcao: Depois de enviar, consultar o status da impressora e do trabalho no Windows (Win32_Printer.PrinterStatus e WorkOffline) e tratar "offline" como falha.
  esforco: médio
  depende_de:

- id: P-08
  camada: programas
  gravidade: importante
  titulo: O Kora Printer não tem como liberar o firewall para o celular do garçom
  prova: A liberação existe só no painel da Ponte antiga (ponte/servidor.js:849-854, painel.html). Em printer/ não há nenhuma menção a firewall (grep vazio em main.js, janela/ e README). A Ponte de dentro roda como "Kora Printer.exe" escutando em 0.0.0.0 (servidor.js:1172) e depende do aviso do Windows, que pode aparecer escondido ou ser cancelado.
  impacto: Numa instalação nova o celular pode não alcançar o computador do caixa, e o restaurante não tem nenhum botão para resolver.
  correcao: Levar o botão "Liberar o celular no Wi-Fi" para a janela do Kora Printer, chamando a rota que já existe, e conferir a regra ao abrir.
  esforco: pequeno
  depende_de:

- id: P-09
  camada: programas
  gravidade: importante
  titulo: Ponte travada não é religada, e a tela promete que é
  prova: printer/main.js:121-124 só religa a Ponte quando o processo termina. Se ela trava sem responder, nada acontece. printer/lib/estado.js:44-46 mostra "Ligando de novo sozinho... feche e abra o Kora Printer", mas fechar a janela só esconde (main.js:170-173).
  impacto: O caixa fica sem impressão até alguém achar o "Sair" no ícone perto do relógio.
  correcao: Se /saude não responder por 20 a 30 segundos, matar e religar a Ponte. Trocar o texto para apontar o "Sair do Kora Printer".
  esforco: pequeno
  depende_de:

- id: P-10
  camada: programas
  gravidade: menor
  titulo: Qualquer aparelho do Wi-Fi anula o código de pareamento
  prova: ponte/lib/pareamento.js:31-34. Prova rodada: cinco POST /parear errados vindos da rede responderam "Muitas tentativas erradas". A força do código está boa: 6 dígitos, 5 minutos e 5 erros.
  impacto: Alguém pode atrapalhar o pareamento de propósito, sem conseguir entrar.
  correcao: Contar os erros por IP de origem em vez de por código.
  esforco: pequeno
  depende_de:

- id: P-11
  camada: programas
  gravidade: menor
  titulo: O anúncio na rede espalha o nome do estabelecimento para os celulares dos clientes
  prova: ponte/servidor.js:1116-1119 e ponte/lib/anuncio.js:62.
  impacto: Pouco, mas é dado da casa saindo sem precisar.
  correcao: Anunciar só o id, e o nome vem depois, no pareamento.
  esforco: pequeno
  depende_de: P-01

- id: P-12
  camada: programas
  gravidade: menor
  titulo: Atualização sem prazo próprio e instalação silenciosa sem conferência
  prova: printer/main.js:292-295. O fetch não tem prazo próprio; vale o padrão do Node, de cerca de 5 minutos. Se a internet cai, sobra arquivo parcial no temp, e o arquivo não é fechado no erro (299-310). O instalador roda com /S e o programa sai depois de 1,5s sem conferir se a instalação deu certo (316-317). O que é bom: o arquivo parcial nunca é executado, porque a digital é conferida antes (311-314).
  impacto: Uma queda no meio da atualização só mostra "Confira a internet", o que está certo. Já uma instalação que falha em silêncio deixa o computador sem o Kora Printer até o próximo login.
  correcao: Usar AbortController de 60 a 120s, fechar e apagar o arquivo no erro, e deixar uma tarefa que reabre a versão antiga se a nova não subir.
  esforco: pequeno
  depende_de:

- id: P-13
  camada: programas
  gravidade: menor
  titulo: A digital e o instalador vêm da mesma Release, sem assinatura de código
  prova: printer/main.js:273-294 lê a digital da API da própria Release. .github/workflows/kora-printer.yml publica sozinho qualquer push na main que mude a versão. O README do printer registra que não há certificado (decisão de custo).
  impacto: A conferência protege contra arquivo corrompido e contra versao.json trocado, mas não contra uma conta do GitHub comprometida.
  correcao: Quando houver orçamento, assinar o instalador. Até lá, publicar também uma digital assinada com uma chave guardada fora do GitHub.
  esforco: médio
  depende_de:

- id: P-14
  camada: programas
  gravidade: menor
  titulo: Android liberado para http em qualquer endereço e WebView sem lista de destinos
  prova: AndroidManifest.xml (usesCleartextTraffic="true"), res/xml/network_security_config.xml (base-config cleartextTrafficPermitted="true") e MainActivity.java:528-531. O que está bom: certificado inválido é recusado (não há onReceivedSslError), não há acesso a arquivo (97-98), as permissões são só de rede e Wi-Fi, e a ponte JS só atende páginas locais (PonteJs.java).
  impacto: Aumenta o estrago de P-01 e P-04.
  correcao: Liberar texto aberto só para IPs privados por domain-config, e bloquear navegação fora da origem pareada e da Ponte.
  esforco: pequeno
  depende_de: P-04

- id: P-15
  camada: programas
  gravidade: menor
  titulo: Bot declara um xlsx vulnerável, não tem lockfile e não roda fora do repositório
  prova: bot/importador-cardapio/package.json tem "xlsx": "^0.18.5", com falhas conhecidas corrigidas a partir de 0.19.3 e 0.20.2. O bot não tem package-lock.json (git ls-files). src/core.js:19-20 e 47 importam ../../../src, e por isso usam o xlsx 0.20.3 da raiz. Fora do repositório, ou no .exe, cairia no 0.18.5 ou quebraria.
  impacto: Uma planilha maliciosa pode explorar o leitor, e a instalação muda a cada npm install.
  correcao: Remover a dependência xlsx do bot ou apontar para a 0.20.3 da raiz, gerar lockfile e testar o build:exe.
  esforco: pequeno
  depende_de:

- id: P-16
  camada: programas
  gravidade: menor
  titulo: Bot processa arquivos em paralelo e sobrescreve planilha antiga com o mesmo nome
  prova: bot/importador-cardapio/src/watcher.js:58-63 dispara processar() sem fila, cada um lendo os produtos existentes por conta própria (core.js:119-121). moverPara usa só o nome do arquivo (watcher.js:18-23).
  impacto: Duas planilhas soltas juntas podem criar o mesmo produto duas vezes, e o histórico em processados/ perde a versão anterior.
  correcao: Processar um arquivo por vez e pôr data e hora no nome ao mover.
  esforco: pequeno
  depende_de:

- id: P-17
  camada: programas
  gravidade: menor
  titulo: A senha de um usuário real fica em texto aberto no .env ao lado do bot
  prova: bot/importador-cardapio/src/config.js:29 e .env.example. O README só recomenda usar um usuário dedicado. O que está bom: .env no .gitignore, sem chave de serviço, sessão sem gravar em disco (supabase.js:51), e RLS pelo JWT.
  impacto: Quem tem acesso ao computador ganha o login do usuário.
  correcao: Exigir um papel mínimo, só de importação de cardápio, para esse usuário e dizer isso na tela de criação. Opcionalmente, guardar a senha no cofre do Windows.
  esforco: médio
  depende_de:

- id: P-18
  camada: programas
  gravidade: menor
  titulo: Travessão e emoji na tela da Ponte e do Palm, fora do alcance dos guardas
  prova: ponte/palm.html:159 tem o emoji "✅". Travessão aparece em mensagens de tela em ponte/servidor.js:286, 288, 586 e 592, ponte/palm.html:366 e 400, e ponte/painel.html:215, 411, 431, 455 e 524. src/lib/travessaoGuard.test.js:42 e emojiGuard.test.js:25 só varrem src/.
  impacto: Fere duas regras absolutas do dono sem nenhum teste acusar.
  correcao: Trocar por vírgula e por ícone, e incluir ponte/, printer/janela e android-garcom/assets nas raízes dos dois guardas.
  esforco: pequeno
  depende_de:

- id: P-19
  camada: programas
  gravidade: menor
  titulo: Antes do primeiro vínculo, qualquer site aberto no navegador do caixa pode se fixar como dono da Ponte
  prova: ponte/lib/http.js:96 e ponte/servidor.js:495-499 e 678-680. A saída é o botão "esquecer origem" do painel (servidor.js:787-800).
  impacto: É uma janela pequena e já documentada. O caixa deixaria de imprimir até alguém liberar no painel.
  correcao: Aceitar no primeiro vínculo só origens com um formato esperado (domínio do sistema ou lista vinda do tenant), ou pedir confirmação na janela do Kora Printer.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer:
- Electron bem fechado: contextIsolation, sandbox, nodeIntegration desligado, CSP `default-src 'none'`, navegação e janelas novas bloqueadas, preload com só 12 ações e sem innerHTML na janela.
- Rotas de gestão da Ponte com três filtros (IP local, Host local contra DNS rebinding, Origin fixada), e /info, /saude e /painel não entregam nada para a rede (conferido rodando).
- Atualizador: só https de hosts do GitHub, endereço final conferido depois do redirecionamento, nome fixo do arquivo, SHA-256 conferido antes de executar, sem downgrade.
- Persistência atômica com fsync e rename; fila e pedidos sobrevivem a queda de luz; o que estava "imprimindo" volta para a fila.
- Proteção contra comanda repetida por id, com reimpressão do que desistiu e corpo limitado.
- Regra de firewall só no perfil privado, token mascarado no log, processo que não morre com requisição estranha.
- Palm escapa todo texto vindo do catálogo; o Android recusa certificado inválido e não lê arquivo.
- Bot usa login real com RLS, sem chave de serviço, e reaproveita a validação do app (proteção contra CSV injection).
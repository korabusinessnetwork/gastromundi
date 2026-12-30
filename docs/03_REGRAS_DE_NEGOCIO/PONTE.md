# Regras de Negócio — Ponte KORA (Pedidos sem Internet)

## Objetivo
Manter o serviço em pé quando a internet cai: o garçom continua lançando pedidos pelo celular, o pedido chega ao computador do caixa pela rede local (Wi‑Fi do estabelecimento) e a comanda sai na impressora térmica — sem depender do Supabase nem da nuvem.

## Contexto
A Ponte é um programa gratuito (`ponte/dist/KoraPonte.exe`, código em `ponte/servidor.js` + `ponte/lib/`) que roda **no PC do caixa**, sem janela, escutando em `http://localhost:8123`. O celular do garçom abre a página do Palm servida por ela (`ponte/palm.html`); o app do caixa conversa com ela pelo `usePonteLocal` (`src/hooks/usePonteLocal.js`), grava cada pedido na comanda certa em `pending` e manda imprimir. Instalação passo a passo em `ponte/INSTALACAO.md`.

O dono liga o recurso sozinho, em **Configurações → Impressão → aba "Pedidos sem Internet"** (`src/features/impressao/desktop/PonteLocalConfig.jsx`). Nada de recompilar o site nem digitar código: a tela mostra um QR gigante e três passos.

## Regras Gerais

### As duas chaves (e por que são duas)
Existem **dois interruptores em série** — a Ponte só funciona quando os dois deixam.

| Chave | Onde mora | Alcance | Padrão | Quem mexe |
|-------|-----------|---------|--------|-----------|
| `VITE_PONTE_LOCAL_ATIVA` | variável de build (`.env.local` / Vercel) | **todos os estabelecimentos de uma vez** | **liberado** | quem opera a plataforma |
| `ponte_local_ativa` | tabela `config` (uma linha por tenant) | **um estabelecimento** | desligado | o dono, na própria tela |

- **`VITE_PONTE_LOCAL_ATIVA` é trava global, não liga/desliga de cliente.** A leitura é `import.meta.env.VITE_PONTE_LOCAL_ATIVA !== "false"` (`src/components/shared/PonteLocalBridge.jsx`): **vazia ou ausente = recurso liberado**; **só o texto exato `false` desliga a Ponte para TODOS os estabelecimentos**. Serve para tirar o recurso do ar em bloco (falha grave, recall) — não para habilitar cliente por cliente.
- O padrão dela é *liberado* de propósito: enquanto o padrão era o contrário, esquecer de defini-la deixava a Ponte desligada em toda build e o recurso nunca recebia um pedido de verdade.
- **Quem liga por estabelecimento é `ponte_local_ativa`** (decisão 017 — SaaS multi‑estabelecimento): chave ausente **é** resposta e significa desligado; quem nunca ligou está desligado.
- A Ponte só entra em ciclo com `VITE_PONTE_LOCAL_ATIVA` liberada **e** `ponte_local_ativa === true` **e** desktop **e** alguém logado.

### Vínculo e operação
- A Ponte se vincula sozinha ao estabelecimento (id e nome do tenant) quando o sistema abre naquele computador — o gerente não digita código nenhum.
- O endereço do Palm descoberto pela Ponte é guardado na config `ponte_endereco` (`usePonteLocal`): é por ele que o celular do garçom acha o caminho da Ponte quando a internet cai (`src/pages/MobilePage.jsx`). O QR da tela de Configurações **não** vem dessa config — é montado na hora com o que a Ponte responde neste computador (`buscarInfoPonte`), então só existe com a Ponte rodando.
- Cada pedido nasce com id no celular do garçom e é deduplicado em três camadas (Palm → Ponte → app), então reenvio por rede instável nunca vira comanda dobrada.
- A Ponte não tem console: a única saída é o `ponte.log` (`ponte/lib/log.js`).
- **Produto com escolha (sabor, ponto, tamanho, adicionais) pergunta também pelo Wi-Fi do caixa** (rodada 200, `specs/wifi-do-caixa-com-escolhas.md`). O caixa manda os grupos de escolha no mesmo catálogo dos produtos e das comandas (`POST /snapshot`, campo `gruposPorProduto`) e só manda o catálogo depois de ter os grupos. A página do celular abre a escolha, só deixa adicionar com as obrigatórias feitas e soma o preço pela regra do grupo; a Ponte confere as escolhas pelos grupos do caixa e refaz o preço, e o item chega à comanda com `combo.escolhas`, como no PDV. Catálogo sem os grupos (mandado por uma versão antiga do sistema) não deixa lançar nada pelo Wi-Fi: a página manda lançar pelo app até o caixa mandar o catálogo novo. Só vale com o programa local atualizado (Kora Printer ou `KoraPonte.exe` gerados depois desta rodada); o programa antigo guarda os grupos e continua lançando sem perguntar.
- **Rodada 204 (`specs/media-em-centavos-e-catalogo-leve-na-ponte.md`, TD034, C44 e a parte do TD033 que mora na Ponte):**
  - O preço do item com escolhas é o do sistema em centavos exatos (`precoComEscolhas`): a página e a Ponte arredondam o item uma vez, como o computador, então três pizzas de três sabores pela média (40, 60, 55) dão R$ 155,01 nos três lugares e na nota.
  - A página mostra só o que o sistema vende (`produtoVendavel`): ligado e de categoria de cardápio, sem insumo nem item de produção, inclusive nos filtros de categoria e na contagem de produtos. A opção de um grupo continua vindo do cardápio inteiro, como no PDV. A Ponte recusa, como fora do cardápio, o item que não se vende.
  - O caixa manda o catálogo enxuto (`src/features/ponte/regras/catalogoDaPonte.js`): do produto, só `id`, `name`, `price`, `category`, `active` e `produzivel`; do grupo, sem a ordem e sem o id das opções. O corpo do `POST /snapshot` tem teto de 1 MB na Ponte, e o catálogo com todas as colunas passava dele num cardápio grande. O Kora Printer antigo lê só esses mesmos campos.
  - A página e a conferência na Ponte só valem com o programa local atualizado; o catálogo enxuto vale com o deploy do site.
- **O prato que a cozinha avisou que acabou não vai no catálogo** (rodada 231, `specs/acabou-na-cozinha.md`). A página do Wi-Fi não o vende, nem sozinho nem como opção de escolha, e a Ponte recusa o pedido montado antes com "não está no cardápio". Vale com o programa local já instalado, porque quem corta é o caixa ao mandar o catálogo. Limites: o catálogo vai no máximo uma vez por minuto (ou quando muda uma comanda), então o aviso e o Voltou levam até um minuto para chegar à página; e o caixa que recarrega a tela sem internet perde o aviso, e aí a página volta a vender o prato, como o próprio caixa. Enquanto está fora, o prato também some da lista de áreas por produto do Kora Printer, como o pausado; a área já escolhida continua guardada.

### O QR Code do Pix no papel
A conta pode levar o QR Code do Pix (rodada 323, regra em `PDV.md`). Quem desenha é a própria impressora, pelo
comando de QR Code do ESC/POS (`GS ( k`, em `ponte/lib/qrCode.js`): modelo 2, correção de erro M, quadrinho de 5
pontos no papel de 58 mm e de 6 no de 80.

- **O código viaja num campo à parte** (`qrCode`, com os textos que só fazem sentido junto dele e a linha depois da
  qual entra). As `linhas` são a conta inteira sem ele. O programa antigo ignora o campo e imprime a conta certa, sem
  frase solta. No Kora Printer configurado vai o documento, com `pix`, e o motor antigo também o ignora.
- **Quem diz se ele vai sair é o programa**, na resposta da impressão (`qrCode: true` ou `false`). A versão antiga não
  fala disso, e o sistema avisa que falta atualizar. Fora da impressão, `GET /saude` traz `recursos: ["qrCode"]`,
  e as telas de Configurações só avisam da versão antiga quando a conta passa por ela: com o programa aberto mas sem
  impressora, o papel sai pela janela do navegador, com o QR Code.
- **QR Code torto não impede o papel de sair**, e só a primeira via o leva. Reimprimir e Tentar de novo, na janela do
  Kora Printer, mandam só as linhas: a conta pode já ter sido paga.
- **Impressora sem esse comando** (modelo antigo ou genérico) pode imprimir letras no lugar do desenho. Por isso a tela
  pede para imprimir uma conta de teste antes de usar com clientes.

### A configuração de impressão guardada no sistema (`config_impressao`)
Desde 2026-11-30 as impressoras, as áreas e o papel são escolhidos no Kora Printer. A configuração que o sistema já tinha continua numa linha da tabela `config`, um objeto só, e ainda manda em três coisas: ela é levada ao Kora Printer na primeira vez, decide se o papel sai sozinho ao lançar o pedido, e é por ela que o computador sem Kora Printer imprime.

- **Vazio só vale com prova** (rodada 254, `specs/leitura-vazia-nao-apaga-impressao.md`). O banco esconde a linha sem dar erro com o login vencido, com a sessão de outro estabelecimento e com a mensalidade bloqueada. Isso é falha de leitura, e não "nada configurado" (`lerComSessaoConferida`, em `src/lib/dados/leituraConferida.js`).
- **Imprimir não depende disso.** Leitura que falha, ou que volta vazia sem prova, usa a cópia guardada no aparelho, e a cópia fica como estava. Sem cópia, o papel sai no padrão de fábrica. Cópia só vale para o estabelecimento que a gravou.
- **Quantas idas ao servidor cada papel faz.** Sem cópia no aparelho, uma só, como antes. Com cópia e a configuração respondida, também uma. Com cópia e resposta vazia, há uma segunda pergunta antes do papel (`assinatura_atual_ativa`), para saber se o vazio é verdadeiro, e ela pode levar até o prazo da rede. Se ela falhar, o papel sai pela cópia. Com a mensalidade bloqueada isso acontece em todo papel: é o primeiro lugar para olhar quando a impressão está lenta.
- **Quem muda a configuração não usa a cópia.** A tela lê do banco (`lerConfigImpressaoGravada`) e, sem conseguir, mostra a falha com Tentar de novo e nada para salvar.
- **Salvar troca só a parte mudada** (`mudarConfigImpressao`, o único caminho que grava): relê, aplica a mudança sobre o que está no banco agora e grava com o mesmo login da releitura. Parte é uma estação, qual delas é a padrão, o destino de uma categoria ou de um produto, um bloco do papel, a ordem dos blocos, um campo da impressora ou uma chave (`src/features/impressao/regras/mudancaNaConfig.js`).
- **A mesma parte mudada em dois aparelhos não é sobrescrita.** Nada é gravado, a tela diz o que mudou lá, guarda o que foi editado aqui e oferece Carregar de novo.
- As categorias criadas pelo estabelecimento (`categorias_extra`, na janela Categorias do Cadastro de Produtos) seguem as mesmas regras. Se a categoria mudou de nome ou saiu em outro aparelho, renomear ou excluir aqui é recusado, e os produtos não são tocados. Os produtos da tela não chegam ao vivo: antes de renomear ou excluir, o sistema pergunta ao banco quais estão na categoria agora (`lerProdutosDaCategoria`) e só mexe nesses. Categoria que ganhou produtos em outro aparelho não é excluída sem a pessoa vê-los primeiro. Quando os dois aparelhos deram o mesmo nome novo, está como a pessoa pediu, e não há aviso.
- **A espera antes de gravar tem fim, em 15 segundos** (`mudarConfig`, em `src/lib/dados/mudarConfig.js`). Conta tudo o que vem antes da gravação: a vez na fila, a conferência dos produtos e a releitura. Passou disso, a tela diz que nada foi alterado, e a resposta que chegar depois não grava nada. Leitura nova de que uma mudança dependa entra por `conferir`, dentro desse prazo, e nunca antes de chamar `mudarConfig`.

## Validações
- Enquanto o ajuste `ponte_local_ativa` não chegou, a chave da tela **não afirma ligado nem desligado** e fica travada — chutar aqui é chutar se a comanda vai sair na impressora.
- Enquanto o sistema **está abrindo** (inclusive no bootstrap logo depois do login), a tela diz "Carregando o ajuste…" — o `loading` do `AppContext` liga no começo do `bootstrap` e desliga em `finally`, então não existe nem "Carregando…" eterno nem "não deu para carregar" anunciado com o ajuste ainda a caminho.
- Se o sistema **terminou de abrir e o ajuste não veio**, o recado depende da causa, e cada causa tem o seu botão: **sem internet** (abriu da cópia local salva, e ela é antiga demais para conhecer a chave) a tela diz "Sem internet agora — quando a conexão voltar, toque no botão abaixo para buscar o ajuste deste estabelecimento" e oferece **"Já voltou a internet? Buscar o ajuste agora"**; o botão "Recarregar a tela" **não** aparece aí, porque recarregar sem rede refaz o mesmo caminho. **Com rede** (o banco recusou a leitura da config) a tela diz que não deu para carregar e oferece "Recarregar a tela", que aí tem chance real de resolver.
- O recado de sem internet **aponta o botão** em vez de prometer que o ajuste chega sozinho: **nada** relê `ponte_local_ativa` por conta própria quando a internet volta — não existe timer, polling nem tentativa em segundo plano. O `bootstrap` roda na abertura do sistema, no login e **quando alguém clica** no botão da tela, que é o mesmo `bootstrap` exposto no contexto como `recarregarDadosDoEstabelecimento` (`src/context/AppContext.jsx`).
- **O botão de buscar o ajuste mostra que está trabalhando e não aceita clique duplo:** enquanto a carga roda ele fica travado e escrito "Buscando o ajuste…" (`disabled`, `src/features/impressao/desktop/PonteLocalConfig.jsx`), e continua na tela mesmo com o `loading` do contexto ligado — sumir debaixo do dedo de quem acabou de clicar pareceria que o clique se perdeu. Se a conexão ainda não voltou, o recado passa a ser "Ainda sem internet — tentamos agora e não deu. Toque de novo quando a conexão voltar" e o botão volta a aceitar clique: o dono precisa ver que tentou e não deu, senão conclui que o botão está quebrado.
- **"Sem internet" tem dois sinais, e a tela olha os dois.** `navigator.onLine` (`redeOnline`, via `src/hooks/useStatusRede.js`) só enxerga a placa de rede deste computador; no caso mais comum do restaurante — Wi‑Fi de pé, link do provedor caído — ele continua dizendo "online". Quem enxerga a verdade é o `bootstrap`, que ao esbarrar em erro de rede (`isErroDeRede`, `src/lib/offline/rede.js`) opera com a cópia salva e liga `abriuSemInternet` no `AppContext`. Sem esse segundo sinal, esse cenário caía no recado de falha do banco e ganhava um botão "Recarregar a tela" que não resolvia nada.
- **Com o link do provedor caído, o `bootstrap` só roda porque a restauração de sessão trata falha de rede na leitura do perfil.** Nesse cenário a busca do perfil do usuário logado sai pelo mesmo caminho de rede das outras leituras e falha junto. Se o `AppContext` parasse aí, o `bootstrap` nunca rodaria e ninguém ligaria `abriuSemInternet` — a tela mostraria o recado errado, com botão. Então: **erro de rede na leitura do perfil + sessão local salva = segue para o `bootstrap`** (`src/context/AppContext.jsx`), que hidrata da cópia salva e liga o carimbo. Erro que não é de rede (o banco respondeu e não achou usuário ativo) continua caindo nos ramos de sempre — falha de rede nunca vira logout.
- **O carimbo se apaga de três jeitos, e nenhum deles é sozinho no tempo.** `abriuSemInternet` é zerado (1) no começo de cada nova carga, (2) quando **este computador** reconecta e o navegador avisa (evento `online`, o mesmo que o `redeOnline` escuta) e (3) quando o dono clica em "Já voltou a internet? Buscar o ajuste agora" — que dispara uma carga nova e cai no caso (1). O caso (3) é o que resolve o cenário mais comum do restaurante: link do provedor que volta **sem** o computador ter perdido a rede não emite evento nenhum, então o navegador nunca conta que a internet voltou. Com a conexão de volta, a carga traz o ajuste e a tela se recupera sem fechar o sistema; ainda sem conexão, a carga esbarra em rede outra vez, o carimbo volta e o recado continua dizendo a verdade.
- Com a Ponte rodando e a chave desligada, o QR **não aparece**: o garçom escanearia, mandaria o pedido e ele ficaria parado. A tela avisa antes, em vez de deixar errar.

## Permissões
| Ação | admin | gerente | caixa | garçom |
|------|-------|---------|-------|--------|
| Ligar/desligar `ponte_local_ativa` (Configurações → Impressão) | ✓ | — | — | — |
| Usar o Palm pela Ponte (mandar pedido do celular) | ✓ | ✓ | ✓ | ✓ |
| Mexer em `VITE_PONTE_LOCAL_ATIVA` | — (plataforma) | — | — | — |

> A permissão `configuracoes` (`src/constants/roles.js`) é a que abre a tela, e a matriz de cargos é editável por estabelecimento — o tenant pode conceder `configuracoes` ao gerente, e a mais ninguém (rodada 319).

## Exceções
- **Trava global ligada (`false`) com o cliente com a chave ligada:** o estabelecimento vê a chave ligada e a Ponte não entra em ciclo. É o preço de ter um freio de mão do produto; por isso o padrão é liberado e o `false` só deve ser usado de forma deliberada e temporária.
- **Ponte não instalada:** a tela cai no caminho de instalação em linguagem de balcão, sem jargão — não é erro, é um passo que falta.
- **Ponte no ar, chave ligada e o celular não alcança:** é o firewall do Windows barrando a porta da Ponte, e o bloqueio é silencioso — no PC do caixa tudo parece certo. Quem resolve é o painel da própria Ponte (botão "Liberar o celular no Wi-Fi"), não esta tela; a criação da regra é ação separada e pedida ao dono porque o Windows exige administrador (`POST /firewall/liberar`).
- **Falha ao gravar a chave:** o estado volta ao anterior e a tela avisa; chave que volta sozinha sem explicação parece defeito.

## Auditoria
- **Ligar/desligar `ponte_local_ativa` não deixa registro de auditoria hoje.** O caminho inteiro é `setPonteLocalAtiva` → `gravarConfig` (`src/context/AppContext.jsx`), e `gravarConfig` faz só o `upsert` em `config` (mais `reportarFalha` quando o banco recusa). Nenhum setter de config chama `logAction`, e não há trigger no banco fazendo isso por baixo.
- Os registros de operador ficam na tabela **`operator_logs`** (`src/features/auditoria/dados/logger.js`), não em `activity_log`. Do `AppContext` só escrevem lá `auth:login`, `auth:logout`, `venda:cancelar` e as ações de caixa. A conta da plataforma, que não tem estabelecimento, não manda entrada nem saída para `operator_logs` (rodada 297): o histórico é por estabelecimento, e o banco recusava a linha.
- Registrar a troca desta chave é **pendência** (ver "Configurações Futuras"): quem auditar hoje não vai achar quem ligou nem quando.
- Recebimento e confirmação de pedidos ficam no `ponte.log` do computador do caixa.

## Eventos Disparados
- Nenhum evento novo do Event Bus: o pedido vindo da Ponte entra em `pending` como qualquer comanda e segue a taxonomia de `PEDIDOS.md`/`COZINHA.md`.

## Configurações Futuras
- Registro de auditoria da troca de `ponte_local_ativa` (quem ligou/desligou e quando), em `operator_logs` como as demais ações de operador.
- Porta configurável por estabelecimento (hoje `8123`, sobrescrita só por `KORA_PONTE_PORTA` no PC).
- Mais de um computador recebendo pedidos no mesmo salão.

## Casos de Uso
- A internet cai no meio do movimento: o garçom continua lançando pelo celular e a comanda sai na impressora.
- O dono acabou de instalar a Ponte, liga a chave, aponta a câmera do celular no QR e prepara os aparelhos da equipe.
- A plataforma precisa tirar o recurso do ar em todos os clientes: define `VITE_PONTE_LOCAL_ATIVA=false` e publica.

## Critérios de Aceite
- [x] `VITE_PONTE_LOCAL_ATIVA` vazia/ausente mantém o recurso liberado; só `false` desliga para todos
- [x] `ponte_local_ativa` liga/desliga por estabelecimento, na própria tela do dono
- [x] Chave travada e sem afirmar estado enquanto o ajuste não chegou
- [x] Recado honesto quando o ajuste não pôde ser carregado, e cada causa com o botão que resolve ela: "Recarregar a tela" com rede, "Já voltou a internet? Buscar o ajuste agora" sem internet
- [ ] Troca de `ponte_local_ativa` registrada em `operator_logs` (hoje não há registro nenhum)
- [x] QR só aparece com a chave ligada

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { CatalogoContext } from "./CatalogoContext";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { useOffline } from "./OfflineContext";
import { useSessao } from "./SessaoContext";
import {
  listarSaldos, garantirLinhaDeSaldo, gravarSaldo, gravarMinimo, baixarEstoqueNoBanco,
  entradaEstoqueNoBanco, baixarEstoqueSubprodutoNoBanco, ajustarEstoqueNoBanco, assinarSaldos,
} from "@/features/estoque/dados/saldos";
import { recusaDoEstoque, ESTOQUE_SEM_CONFIRMACAO } from "@/features/estoque/regras/liberacaoEstoque";
import { listarProdutos, criarProduto, atualizarProduto, excluirProduto } from "@/features/cardapio/dados/produtos";
import { removerGrupoDaCategoria, definirGrupoDaCategoria, listarGruposCategoria, listarCategoriaGrupos } from "@/features/cardapio/dados/gruposCategoria";
import { useAcabou } from "@/features/cardapio/hooks/useAcabou";
import { comAcabou } from "@/features/cardapio/regras/acabou";
import { recusaDeAcesso, comFraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { useRegistrosDaqui } from "./useRegistrosDaqui";
import { sessaoMudou } from "./sessaoMudou";
import { processarBaixaEstoque, gerarAlertaBaixaFalhou, isRpcAusente } from "@/features/estoque/regras/estoque";
import { chaveDaBaixaDaVenda } from "@/features/estoque/regras/chaveDaBaixa";
import { isErroDeRede } from "@/lib/offline/rede";

/**
 * Dono do estado do catálogo (tarefa 2.9 do plano de refatoração): produtos,
 * saldos e mínimos de estoque, grupos de categoria, as ações que mexem neles e
 * o tempo real do estoque entre aparelhos.
 *
 * Quem lê ou age usa `useCatalogo()`. Quem CARREGA (a abertura do app, do
 * banco ou da cópia offline) usa o canal interno `useCatalogoCarga()`, que só
 * o `AppProvider` deve chamar.
 *
 * O usuário logado (para os eventos do Jarvas) vem do `SessaoProvider` e a fila
 * offline do `OfflineProvider`, os dois por fora deste.
 */
const CatalogoCargaContext = createContext(null);

export function useCatalogoCarga() {
  const ctx = useContext(CatalogoCargaContext);
  if (!ctx) throw new Error("useCatalogoCarga deve ser usado dentro de <CatalogoProvider>");
  return ctx;
}

/**
 * Aplica sobre um mapa local (`{ produtoId: número }`) um valor que chegou do
 * realtime. Valor que não é número finito é IGNORADO: devolve o mapa anterior
 * intacto, e o dispositivo continua com o que já tinha.
 *
 * Antes o código fazia `Number(payload.new.minimo)` cru, e `Number` não avisa
 * quando não tem número: `Number(null)` é 0 e `Number(undefined)` é NaN. Um
 * evento sem a coluna `minimo` zerava o mínimo em TODOS os outros aparelhos e
 * desligava o alerta de estoque baixo sem ninguém tocar em nada. Um NaN em
 * `quantidade` era pior: a tela mostrava saldo 0 pintado de verde e escrito
 * "OK", porque nenhuma comparação com NaN é verdadeira.
 */
export function aplicarNumeroRemoto(mapa, produtoId, valor) {
  // `numeric` do Postgres chega como número ou como string no JSON do evento.
  // Qualquer outra coisa é ruído: `Number(null)` é 0 e `Number([])` também.
  if (typeof valor !== "number" && typeof valor !== "string") return mapa;
  if (typeof valor === "string" && valor.trim() === "") return mapa;
  const n = Number(valor);
  if (!Number.isFinite(n)) return mapa;
  if (mapa[produtoId] === n) return mapa; // nada mudou: não re-renderiza
  return { ...mapa, [produtoId]: n };
}

export function CatalogoProvider({ children }) {
  // O usuário logado mora no SessaoProvider, por fora deste (tarefa 2.9).
  const { currentUser, conferirMeuCadastro } = useSessao();
  // A fila offline mora no OfflineProvider, por fora deste (tarefa 2.9).
  const { enfileirarOffline, redeOnline, aindaNesteEstabelecimento, aindaComQuemPediu } = useOffline();
  const { registrarEvento, reportarFalha, reportarInconsistencia } = useRegistrosDaqui();
  const [products,        setProductsLocal]        = useState([]);
  const [estoque,         setEstoqueLocal]         = useState({});
  const [estoqueMinimos,  setEstoqueMinimosLocal]  = useState({});
  const [gruposCategoria, setGruposCategoriaLocal] = useState([]); // C3: grupos (comida/bebida/café)
  const [categoriaGrupos, setCategoriaGruposLocal] = useState([]); // C3: categoria para grupo_id (linhas cruas)

  // Rodada 231: o que a cozinha avisou que acabou. Os avisos moram à parte e
  // entram nos produtos que as telas leem (`products` no valor do contexto); o
  // estado `products` daqui continua sendo o cadastro puro.
  const { avisos, agora, disponivel: acabouDisponivel, marcarAcabou, marcarVoltou } =
    useAcabou({ usuario: currentUser, redeOnline });
  const produtosComAcabou = useMemo(() => comAcabou(products, avisos, agora), [products, avisos, agora]);

  // A gravação do cardápio recusada por permissão (rodada 300): quem perdeu o
  // cargo de gestão em outro aparelho continuava com a tela de gerente até a
  // renovação do token (até uma hora) ou um F5, e podia tentar quantas vezes
  // quisesse. A recusa pede a releitura do próprio cadastro, como Usuários já
  // pedia (rodada 297, g21), e a tela se ajusta ao cargo novo. A frase volta em
  // português, com o código de antes, para quem decide pelo código.
  // Ajuste da revisão: a recusa pela mensalidade (products_assinatura_*, 20260720)
  // tem a frase dela e não relê o cadastro, que não mudou.
  const conferirSeRecusada = (error) => {
    if (recusaDeAcesso(error)) conferirMeuCadastro?.();
    return comFraseDaRecusa(error);
  };

  // ── Actions: Products ─────────────────────────────────────────
  const addProduct = async (product) => {
    // omite o id gerado pelo app — o banco gera o uuid via default
    const { id: _ignored, ...payload } = product;
    // Segundo ajuste da revisão da rodada 235: os produtos cadastrados em
    // sequência esperam o banco entre um e outro. Com outra pessoa já nesta aba,
    // o resto da lista nasceria no estabelecimento dela.
    if (!aindaComQuemPediu()) return { data: null, error: sessaoMudou("O produto não foi cadastrado") };
    // Ajuste da revisão da rodada 336 (A-1): o banco sem a coluna da chave da tentativa
    // faz o cadastro ir de novo sem ela, depois da primeira resposta; a camada de dados
    // pergunta de novo antes dessa segunda gravação.
    const { data, error: erroDoBanco } = await criarProduto(payload, { aindaPode: aindaComQuemPediu });
    const error = erroDoBanco ? conferirSeRecusada(erroDoBanco) : erroDoBanco;
    if (data) {
      setProductsLocal(prev => [...prev, data]);
      // Produto nasce com linha de estoque (saldo 0, mínimo padrão do banco).
      // Sem ela, a tela de Estoque mostrava "0" para um produto que na verdade
      // não era contado, e a venda não tinha o que descontar. A RPC de baixa
      // também cria a linha (migration 20260919); aqui é para a linha existir
      // ANTES da primeira venda, e não a partir dela.
      // Com o login de outro estabelecimento o banco recusaria a linha.
      const { error: erroEstoque } = aindaComQuemPediu() ? await garantirLinhaDeSaldo(data.id) : { error: null };
      // Falhar aqui não desfaz o produto: ele existe e é vendável. A RPC de
      // baixa cria a linha na primeira venda, então o furo não volta — mas
      // fica o rastro de que a linha não nasceu junto.
      if (erroEstoque) reportarFalha(erroEstoque, { acao: "addProduct:estoque", tabela: "estoque", produto_id: data.id });
      setEstoqueLocal(prev => (data.id in prev ? prev : { ...prev, [data.id]: 0 }));
    }
    return { data, error };
  };

  const updateProduct = async (id, changes) => {
    // .select() após o update: PostgREST devolve sucesso HTTP com 0 linhas
    // quando a RLS filtra tudo (ex.: gerente edita preço, mas a policy exige
    // admin) ou o id não bate. Sem checar as linhas, a UI fingiria sucesso
    // sem nada persistir (mesmo padrão do updateUser/cancelarVendaFechada).
    const { data, error } = await atualizarProduto(id, changes);
    if (error) return { error: conferirSeRecusada(error) };
    if (!data || data.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "updateProduct", tabela: "products", id });
      return { error: conferirSeRecusada({ code: "no_rows_updated", message: "Nenhuma linha atualizada, sem permissão ou produto inexistente." }) };
    }
    setProductsLocal(prev => prev.map(p => p.id === id ? { ...p, ...changes } : p));
    return { error: null };
  };

  const removeProduct = async (id) => {
    // .select() após o delete: 0 linhas removidas (RLS ou id inexistente)
    // resolve { error: null } no supabase-js — checagem evita sucesso falso.
    const { data, error } = await excluirProduto(id);
    if (error) return { error: conferirSeRecusada(error) };
    if (!data || data.length === 0) {
      reportarInconsistencia("write afetou 0 linhas", { acao: "removeProduct", tabela: "products", id });
      return { error: conferirSeRecusada({ code: "no_rows_deleted", message: "Nenhuma linha removida, sem permissão ou produto inexistente." }) };
    }
    setProductsLocal(prev => prev.filter(p => p.id !== id));
    return { error: null };
  };

  // Recarrega o cardápio inteiro do banco — usado após operações em lote
  // que gravam fora das actions acima (ex.: importação de planilha).
  const recarregarProdutos = async () => {
    const { data, error } = await listarProdutos();
    if (!error && data) setProductsLocal(data);
    return { error };
  };

  // Recarrega saldos/mínimos do banco — usado após importação em lote
  // (não depende do Realtime estar habilitado na tabela).
  const recarregarEstoque = async () => {
    const { data, error } = await listarSaldos();
    if (!error && data) {
      const qtds = {}, minimos = {};
      for (const row of data) {
        qtds[row.produto_id]    = Number(row.quantidade);
        minimos[row.produto_id] = Number(row.minimo);
      }
      setEstoqueLocal(qtds);
      setEstoqueMinimosLocal(minimos);
    }
    return { error };
  };

  // ── Actions: Estoque ──────────────────────────────────────────
  // Desfaz o número otimista. Produto que ainda não tinha linha de estoque
  // volta a NÃO ter: deixar a chave valendo 0 fazia a tela e o Jarvas tratarem
  // como ruptura um produto que simplesmente não controla estoque.
  const voltarSaldo = (productId, tinhaLinha, anterior) => {
    setEstoqueLocal(prev => {
      const next = { ...prev };
      if (tinhaLinha) next[productId] = anterior;
      else delete next[productId];
      return next;
    });
  };

  // Saldo e mínimo que o banco confirmou: podem diferir do otimista quando
  // outro aparelho mexeu no mesmo produto, e são eles que valem. Valor que não
  // é número finito (o numeric do banco não tem teto, e o JavaScript lê o
  // gigante como infinito) é ignorado, como no tempo real.
  const aplicarLinhaDoBanco = (productId, linha) => {
    setEstoqueLocal(prev => aplicarNumeroRemoto(prev, productId, linha?.quantidade));
    setEstoqueMinimosLocal(prev => aplicarNumeroRemoto(prev, productId, linha?.minimo));
  };

  // Saldos que o banco confirmou numa baixa feita por ele (a venda do delivery
  // baixa o estoque dentro da própria função desde a 20270306): aplica na
  // hora neste aparelho, sem esperar o tempo real do estoque.
  const aplicarSaldosDoBanco = (linhas) => {
    for (const linha of Array.isArray(linhas) ? linhas : []) {
      if (linha?.produto_id == null) continue;
      aplicarLinhaDoBanco(linha.produto_id, linha);
    }
  };

  // Entrada e ajuste do saldo pela ajustar_estoque (TD036, terceira parte,
  // migration 20270211): o banco só grava com a liberação dada pela senha de
  // um gerente ou admin, e deixa a trilha de quem ajustou e quem liberou. Cada
  // gravação leva uma chave própria: o reenvio não grava duas vezes.
  const ajustarNoBanco = async (productId, modo, quantidade) => {
    try {
      return await ajustarEstoqueNoBanco(productId, modo, quantidade, crypto.randomUUID());
    } catch (err) {
      return { data: null, error: { message: err?.message ?? String(err) } };
    }
  };

  // A recusa conhecida (liberação vencida, sem internet, mensalidade, sem a
  // permissão) volta com a frase da tela e não é falha do sistema; o resto
  // fica registrado e volta como veio, para a tela dar o recado genérico.
  const falhaNoAjuste = (error, contexto) => {
    const recusa = recusaDoEstoque(error);
    if (recusa) return recusa;
    reportarFalha(error, { tabela: "estoque", ...contexto });
    return error;
  };

  // A função respondeu sem dizer que gravou.
  const semConfirmacao = (contexto) => {
    reportarInconsistencia("ajuste de estoque sem resposta do banco", { tabela: "estoque", ...contexto });
    return { code: "resposta_inesperada", message: ESTOQUE_SEM_CONFIRMACAO };
  };

  // O caminho de antes da 20270211 (upsert do saldo absoluto), só enquanto o
  // banco não tem a ajustar_estoque. O número otimista já está na tela.
  const gravarSaldoSemAFuncao = async (productId, novaQtd, tinhaLinha, anterior) => {
    const { error } = await gravarSaldo(productId, novaQtd);
    if (error) {
      console.error("updateEstoque error:", error);
      reportarFalha(error, { acao: "updateEstoque", tabela: "estoque", produto_id: productId });
      voltarSaldo(productId, tinhaLinha, anterior);
      return { error };
    }
    registrarEvento("estoque.ajustado", "estoque", { produto_id: productId, quantidade: novaQtd }, currentUser?.username);
    return { error: null };
  };

  // Ajuste do saldo (o número absoluto): o campo e os botões + e − da tela de
  // Estoque e a contagem do celular.
  const updateEstoque = async (productId, qty) => {
    // Quantidade não numérica virava NaN aqui (`Math.max(0, undefined)` é NaN):
    // a tela passava a mostrar "NaN" no saldo e o banco recusava a gravação com
    // um erro que ninguém lia. Recusa antes de encostar no estado.
    // E `Number(null)` e `Number("")` são 0: um valor perdido no caminho zerava
    // o saldo do produto em silêncio. Zerar é operação legítima, mas só quando
    // alguém manda o número 0.
    const vazio = qty === null || qty === undefined || (typeof qty === "string" && qty.trim() === "");
    const numero = vazio ? NaN : Number(qty);
    if (!Number.isFinite(numero)) {
      return { error: { message: "Quantidade inválida." } };
    }
    const novaQtd = Math.max(0, numero);
    const tinhaLinha = estoque[productId] !== undefined;
    const anterior = estoque[productId];
    setEstoqueLocal(prev => ({ ...prev, [productId]: novaQtd }));

    const { data, error } = await ajustarNoBanco(productId, "saldo", novaQtd);
    if (error && isRpcAusente(error)) return gravarSaldoSemAFuncao(productId, novaQtd, tinhaLinha, anterior);
    if (error || data?.ajustado !== true) {
      voltarSaldo(productId, tinhaLinha, anterior);
      const contexto = { acao: "updateEstoque", produto_id: productId };
      return { error: error ? falhaNoAjuste(error, contexto) : semConfirmacao(contexto) };
    }
    aplicarLinhaDoBanco(productId, data);
    registrarEvento("estoque.ajustado", "estoque", { produto_id: productId, quantidade: novaQtd }, currentUser?.username);
    return { error: null };
  };

  // Baixa atômica no servidor (evita race condition entre dispositivos descontando ao mesmo tempo).
  // Decisão de alerta de mínimo delegada a processarBaixaEstoque (src/features/estoque/regras/estoque.js) — testável isoladamente.
  const baixarEstoque = async (productId, qty, { vendaId } = {}) => {
    const anterior = Number(estoque[productId] ?? 0);
    setEstoqueLocal(prev => ({ ...prev, [productId]: Math.max(0, anterior - qty) })); // otimista

    // Identidade desta baixa. Gerada UMA vez aqui e repetida no reenvio:
    // é o que faz a RPC reconhecer "já apliquei essa" quando a primeira
    // tentativa gravou mas a resposta se perdeu na queda de conexão.
    // Rodada 295 (migration 20270412): a baixa da venda leva a chave fixa da
    // venda e do produto, que o banco refaz no cancelamento para devolver só o
    // que esta baixa de fato tirou do saldo. Sem a venda, uma chave nova.
    const opId = chaveDaBaixaDaVenda(vendaId, productId) ?? crypto.randomUUID();
    const paraAFila = { tipo: "rpc_baixar_estoque", produtoId: productId, qtd: qty, opId };
    // A baixa vem depois de a venda ser gravada (ajuste da revisão da rodada 235):
    // com outra pessoa já nesta aba, ela iria com o login dela.
    if (!aindaComQuemPediu()) {
      enfileirarOffline(paraAFila);
      return { error: null, offline: true };
    }
    // Baixou no estoque certo, mas a resposta chegou com outro estabelecimento
    // nesta aba: o alerta de estoque baixo iria para ele, com o nome do prato no texto.
    const pedido = (async () => baixarEstoqueNoBanco(productId, qty, opId))();
    const baixou = await pedido.then((r) => !r?.error && Boolean(Array.isArray(r?.data) ? r.data[0] : r?.data), () => false);
    if (baixou && !aindaNesteEstabelecimento()) return { error: null };
    const produto = products.find(p => String(p.id) === String(productId));
    const nomeProduto = produto?.name ?? `Produto ${productId}`;
    const { quantidade, error } = await processarBaixaEstoque({
      produtoId: productId,
      qty,
      quantidadeAnterior: anterior,
      nomeProduto,
      minimoFallback: estoqueMinimos[productId] ?? 10,
      usuario: currentUser?.username,
      chamarRpc: () => pedido,
    });
    if (error) {
      // Sem internet: mantém o desconto otimista e agenda a RPC para quando
      // a conexão voltar, carregando o MESMO opId — reenviar não desconta
      // duas vezes (migration 20260830_idempotencia_baixa_estoque.sql).
      if (isErroDeRede(error)) {
        enfileirarOffline(paraAFila);
        return { error: null, offline: true };
      }
      // Baixa não confirmada no servidor: desfaz o desconto otimista e deixa
      // rastro visível para o Jarvas/gestor (TD012 — antes falhava em silêncio).
      setEstoqueLocal(prev => ({ ...prev, [productId]: anterior }));
      reportarFalha(error, { acao: "baixarEstoque", tabela: "estoque", produto_id: productId, quantidade: qty });
      registrarEvento("estoque.baixa.falhou", "estoque", {
        produto_id: productId,
        quantidade: qty,
        erro: error?.message ?? error?.code ?? String(error),
      }, currentUser?.username);
      // Sentry, evento e log são para quem desenvolve. O alerta do Jarvas é o
      // único destes que o gestor abre — sem ele o furo de inventário só
      // aparece na contagem física (TD012).
      if (aindaNesteEstabelecimento()) void gerarAlertaBaixaFalhou(
        { produtoId: productId, nome: nomeProduto, quantidade: qty, erro: error },
        currentUser?.username,
      );
      return { error };
    }

    setEstoqueLocal(prev => ({ ...prev, [productId]: quantidade }));
    registrarEvento("estoque.baixa", "estoque", { produto_id: productId, quantidade: qty }, currentUser?.username);
    return { error: null };
  };

  // Entrada de mercadoria atômica no servidor (Run 4, leva 4).
  //
  // Antes a tela somava no saldo que ELA tinha em memória e gravava o
  // TOTAL absoluto por upsert. Dois aparelhos conferindo a mesma nota ao
  // mesmo tempo perdiam mercadoria: saldo 40, um lança 5 e grava 45, o
  // outro (que ainda via 40) lança 3 e grava 43 — os 5 do primeiro somem
  // sem nenhum erro na tela. Agora quem soma é o banco
  // (migration 20260901_entrada_estoque_atomica.sql) e a tela manda só o
  // quanto entrou. O opId impede que um reenvio some duas vezes.
  const entradaEstoque = async (productId, delta) => {
    const quantoEntrou = Number(delta);
    if (!Number.isFinite(quantoEntrou) || quantoEntrou <= 0) {
      return { error: { message: "Quantidade de entrada inválida." } };
    }
    const tinhaLinha = estoque[productId] !== undefined;
    const anterior = Number(estoque[productId] ?? 0);
    setEstoqueLocal(prev => ({ ...prev, [productId]: anterior + quantoEntrou })); // otimista

    const opId = crypto.randomUUID();
    let data = null, error = null;
    try {
      ({ data, error } = await entradaEstoqueNoBanco(productId, quantoEntrou, opId));
    } catch (err) {
      error = { message: err?.message ?? String(err) };
    }

    // Banco ainda sem a função (app publicado antes da migration rodar):
    // usa o caminho antigo em vez de impedir o recebimento de mercadoria.
    // Volta a ser um read-modify-write nessa janela — é o comportamento
    // que já existia, não uma piora.
    if (error && isRpcAusente(error)) {
      return updateEstoque(productId, anterior + quantoEntrou);
    }
    if (error) {
      setEstoqueLocal(prev => {
        const next = { ...prev };
        // Produto que ainda não tinha linha de estoque volta a NÃO ter. Deixar
        // a chave valendo 0 faria a tela e o Jarvas tratarem como ruptura um
        // produto que simplesmente não controla estoque.
        if (tinhaLinha) next[productId] = anterior;
        else delete next[productId];
        return next;
      });
      reportarFalha(error, { acao: "entradaEstoque", tabela: "estoque", produto_id: productId, quantidade: quantoEntrou });
      registrarEvento("estoque.entrada.falhou", "estoque", {
        produto_id: productId,
        quantidade: quantoEntrou,
        erro: error?.message ?? error?.code ?? String(error),
      }, currentUser?.username);
      return { error };
    }

    // Saldo que o banco confirmou — pode diferir do otimista quando outro
    // aparelho mexeu no mesmo produto, e é ele que vale.
    const linha = Array.isArray(data) ? data[0] : data;
    if (linha?.quantidade != null) {
      setEstoqueLocal(prev => ({ ...prev, [productId]: Number(linha.quantidade) }));
    }
    if (linha?.minimo != null) {
      setEstoqueMinimosLocal(prev => ({ ...prev, [productId]: Number(linha.minimo) }));
    }
    registrarEvento("estoque.entrada", "estoque", { produto_id: productId, quantidade: quantoEntrou }, currentUser?.username);
    return { error: null };
  };

  // Entrada de mercadoria da tela de Estoque, com a liberação (rodada 209). A
  // tela manda só o QUANTO ENTROU e quem soma é o banco, como na
  // entrada_estoque; a diferença é a senha conferida no banco e a trilha.
  // A entradaEstoque acima não é mais usada pelo cancelamento de venda: desde a
  // rodada 295 (migration 20270412) quem devolve é o banco, na mesma transação
  // do cancelamento. No app ela só sobra como o recuo daqui de baixo, no banco
  // sem a ajustar_estoque. O motivo que o TD037 dava para o caixa ter a
  // entrada_estoque sem senha era essa devolução; fechá-la para gerente e admin
  // é decisão do dono (registrado no spec da rodada 295).
  const registrarEntradaNoEstoque = async (productId, delta) => {
    const quantoEntrou = Number(delta);
    if (!Number.isFinite(quantoEntrou) || quantoEntrou <= 0) {
      return { error: { message: "Quantidade de entrada inválida." } };
    }
    const tinhaLinha = estoque[productId] !== undefined;
    const anterior = estoque[productId];
    setEstoqueLocal(prev => ({ ...prev, [productId]: Number(anterior ?? 0) + quantoEntrou })); // otimista

    const { data, error } = await ajustarNoBanco(productId, "entrada", quantoEntrou);
    // Banco ainda sem a função: a entrada de antes, pela entrada_estoque.
    if (error && isRpcAusente(error)) {
      voltarSaldo(productId, tinhaLinha, anterior);
      return entradaEstoque(productId, quantoEntrou);
    }
    if (error || data?.ajustado !== true) {
      voltarSaldo(productId, tinhaLinha, anterior);
      const contexto = { acao: "registrarEntradaNoEstoque", produto_id: productId, quantidade: quantoEntrou };
      const falha = error ? falhaNoAjuste(error, contexto) : semConfirmacao(contexto);
      if (falha === error) {
        registrarEvento("estoque.entrada.falhou", "estoque", {
          produto_id: productId,
          quantidade: quantoEntrou,
          erro: error?.message ?? error?.code ?? String(error),
        }, currentUser?.username);
      }
      return { error: falha };
    }
    aplicarLinhaDoBanco(productId, data);
    registrarEvento("estoque.entrada", "estoque", { produto_id: productId, quantidade: quantoEntrou }, currentUser?.username);
    return { error: null };
  };

  // B4 — baixa atômica de subproduto (componentes de combo). Sem estado
  // otimista local: o saldo de subproduto não aparece no PDV, só no
  // cadastro (SubprodutosView recarrega do banco). Nunca deve travar a
  // venda: erro vira evento para o Jarvas, não bloqueio.
  const baixarEstoqueSubproduto = async (subprodutoId, qtd, nome) => {
    // Mesma chave de idempotência da baixa de produto (ver acima).
    const opId = crypto.randomUUID();
    const paraAFila = { tipo: "rpc_baixar_estoque_subproduto", subprodutoId, qtd, nome: nome ?? null, opId };
    if (!aindaComQuemPediu()) {
      enfileirarOffline(paraAFila);
      return { error: null, offline: true };
    }
    let error = null;
    let data = null;
    try {
      ({ data, error } = await baixarEstoqueSubprodutoNoBanco(subprodutoId, qtd, opId));
    } catch (err) {
      error = { message: err?.message ?? String(err) };
    }
    // RPC sem erro e sem linha nenhuma de volta = o UPDATE não achou o
    // subproduto em `estoque_subprodutos`. Nada foi descontado, e até aqui isso
    // passava como sucesso — a venda fechava e o saldo não mexia, em silêncio.
    // Diferente da baixa de produto, aqui a linha NÃO é criada: em subproduto
    // ela nasce junto com o cadastro, então faltar é inconsistência de dados
    // que precisa aparecer, não ser remendada.
    if (!error && Array.isArray(data) && data.length === 0) {
      error = {
        code: "estoque_sem_linha",
        message: "Estoque não descontado: o subproduto não tem linha de estoque neste estabelecimento.",
      };
    }
    if (error) {
      if (isErroDeRede(error)) {
        // `nome` viaja junto: se esta op for recusada lá no dreno, o alerta
        // precisa dizer "Queijo mussarela" e não "Item 42" — o subproduto não
        // está no estado local do provider para ser resolvido depois.
        enfileirarOffline(paraAFila);
        return { error: null, offline: true };
      }
      reportarFalha(error, { acao: "baixarEstoqueSubproduto", tabela: "estoque", subproduto_id: subprodutoId, quantidade: qtd });
      registrarEvento("estoque.baixa.falhou", "estoque", {
        subproduto_id: subprodutoId,
        nome: nome ?? null,
        quantidade: qtd,
        erro: error?.message ?? error?.code ?? String(error),
      }, currentUser?.username);
      if (aindaNesteEstabelecimento()) void gerarAlertaBaixaFalhou(
        { subprodutoId, nome: nome ?? null, quantidade: qtd, erro: error },
        currentUser?.username,
      );
      return { error };
    }
    registrarEvento("estoque.baixa", "estoque", { subproduto_id: subprodutoId, nome: nome ?? null, quantidade: qtd }, currentUser?.username);
    return { error: null };
  };

  const setMinimoEstoque = async (productId, minimo) => {
    const novoMinimo = Math.max(0, Number(minimo) || 0);
    const anterior = estoqueMinimos[productId];
    setEstoqueMinimosLocal(prev => ({ ...prev, [productId]: novoMinimo }));
    const { error } = await gravarMinimo(productId, novoMinimo);
    if (error) {
      console.error("setMinimoEstoque error:", error);
      reportarFalha(error, { acao: "setMinimoEstoque", tabela: "estoque", produto_id: productId });
      setEstoqueMinimosLocal(prev => {
        const next = { ...prev };
        if (anterior === undefined) delete next[productId];
        else next[productId] = anterior;
        return next;
      });
      return { error };
    }
    return { error: null };
  };

  // config tem PK composta (tenant_id, key) — migração 20260738. O
  // tenant_id é resolvido pelo DEFAULT tenant_atual_id() no banco (não vai
  // no payload), mas o onConflict precisa nomear as duas colunas da PK.
  // Cada setter grava otimista, checa o .error do upsert (a RLS de config
  // exige gerente/admin — o papel caixa falhava em silêncio) e desfaz o
  // estado local quando a persistência falha, devolvendo { error }.
  // ── Actions: Grupos de categoria (C3) ─────────────────────────
  // Mapeia uma categoria (texto livre de products.category) a um grupo.
  // grupoId null/"" remove o mapeamento.
  const setCategoriaGrupo = async (category, grupoId) => {
    const cat = String(category ?? "").trim();
    if (!cat) return { error: { message: "Categoria inválida." } };
    // Vem depois de gravar o nome da categoria e os produtos dela. Com outra
    // pessoa já nesta aba, tiraria o tipo da categoria de mesmo nome dela.
    if (!aindaComQuemPediu()) return { error: sessaoMudou("O tipo da categoria não foi salvo") };
    // P8 — captura o estado anterior antes do otimista para reverter no erro
    // (senão a UI mantém o mapeamento aplicado enquanto o banco não gravou).
    const anterior = categoriaGrupos;
    if (grupoId == null || grupoId === "") {
      setCategoriaGruposLocal(prev => prev.filter(r => r.category !== cat));
      const { error } = await removerGrupoDaCategoria(cat);
      if (error) {
        reportarFalha(error, { acao: "setCategoriaGrupo", tabela: "categoria_grupo", operacao: "delete", category: cat });
        setCategoriaGruposLocal(anterior);
        return { error: conferirSeRecusada(error) };
      }
      return { error: null };
    }
    const gid = Number(grupoId);
    setCategoriaGruposLocal(prev => {
      const outros = prev.filter(r => r.category !== cat);
      return [...outros, { category: cat, grupo_id: gid }];
    });
    const { error } = await definirGrupoDaCategoria(cat, gid);
    if (error) {
      reportarFalha(error, { acao: "setCategoriaGrupo", tabela: "categoria_grupo", operacao: "upsert", category: cat });
      setCategoriaGruposLocal(anterior);
      return { error: conferirSeRecusada(error) };
    }
    return { error: null };
  };

  // ── Produtos e tipos das categorias ao voltar para o app ──
  // Não chegam em tempo real: uma categoria corrigida no computador só chegava
  // ao celular do garçom quando ele recarregasse o app, e o Radar de
  // oportunidades seguia usando o tipo antigo. Aqui, ao voltar para o app (no
  // máximo uma vez por minuto), o catálogo é lido de novo. Resposta vazia não
  // apaga o que está na tela: sessão vencida ou falha também voltam vazias.
  useEffect(() => {
    if (!currentUser) return undefined;
    return aoVoltarParaOApp(async () => {
      const [prod, grupos, catGrupos] = await Promise.all([listarProdutos(), listarGruposCategoria(), listarCategoriaGrupos()]);
      if (!prod?.error && Array.isArray(prod?.data) && prod.data.length > 0) setProductsLocal(prod.data);
      if (!grupos?.error && Array.isArray(grupos?.data) && grupos.data.length > 0) setGruposCategoriaLocal(grupos.data);
      // categoria_grupo pode ficar vazia de verdade (tudo como Outro), mas só
      // aplica se os grupos também vieram, sinal de que a leitura funcionou.
      if (!catGrupos?.error && Array.isArray(catGrupos?.data) && !grupos?.error && grupos?.data?.length > 0) setCategoriaGruposLocal(catGrupos.data);
    });
  }, [currentUser]);

  // ── Realtime: estoque (sincroniza saldo/mínimo entre dispositivos) ──
  // Requer Realtime habilitado na tabela `estoque` (Database → Replication).
  useEffect(() => {
    return assinarSaldos((payload) => {
        const produtoId = payload.new?.produto_id ?? payload.old?.produto_id;
        // Sem produto no evento não há o que aplicar. Antes entrava uma chave
        // "undefined" no mapa de estoque de todo mundo.
        if (produtoId === null || produtoId === undefined) return;
        if (payload.eventType === "DELETE") {
          setEstoqueLocal(prev => { const { [produtoId]: _omit, ...rest } = prev; return rest; });
          setEstoqueMinimosLocal(prev => { const { [produtoId]: _omit, ...rest } = prev; return rest; });
          return;
        }
        setEstoqueLocal(prev => aplicarNumeroRemoto(prev, produtoId, payload.new?.quantidade));
        setEstoqueMinimosLocal(prev => aplicarNumeroRemoto(prev, produtoId, payload.new?.minimo));
    });
  }, []);

  // ── Carga (só o AppProvider chama) ──────────────────────────────
  const valorCarga = useMemo(() => ({
    definirProdutos: setProductsLocal,
    definirSaldos: setEstoqueLocal,
    definirMinimos: setEstoqueMinimosLocal,
    definirGruposCategoria: setGruposCategoriaLocal,
    definirCategoriaGrupos: setCategoriaGruposLocal,
  }), []);

  // ── Valor memorizado (ver as tarefas 2.2 e 2.5) ─────────────────
  // Produtos, saldos de estoque e grupos de categoria. O mapa categoria para
  // grupo é recalculado só quando os grupos mudam: a versão da fachada é refeita
  // a cada render e quebraria a memorização.
  const categoriaGrupoMapMemo = useMemo(() => {
    const porId = {};
    for (const g of gruposCategoria) porId[g.id] = g.nome;
    const mapa = {};
    for (const r of categoriaGrupos) { const nome = porId[r.grupo_id]; if (nome) mapa[r.category] = nome; }
    return mapa;
  }, [gruposCategoria, categoriaGrupos]);
  const addProductEstavel             = useFuncaoEstavel(addProduct);
  const updateProductEstavel          = useFuncaoEstavel(updateProduct);
  const removeProductEstavel          = useFuncaoEstavel(removeProduct);
  const recarregarProdutosEstavel     = useFuncaoEstavel(recarregarProdutos);
  const updateEstoqueEstavel          = useFuncaoEstavel(updateEstoque);
  const baixarEstoqueEstavel          = useFuncaoEstavel(baixarEstoque);
  const entradaEstoqueEstavel         = useFuncaoEstavel(entradaEstoque);
  const registrarEntradaNoEstoqueEstavel = useFuncaoEstavel(registrarEntradaNoEstoque);
  const baixarEstoqueSubprodutoEstavel = useFuncaoEstavel(baixarEstoqueSubproduto);
  const aplicarSaldosDoBancoEstavel   = useFuncaoEstavel(aplicarSaldosDoBanco);
  const setMinimoEstoqueEstavel       = useFuncaoEstavel(setMinimoEstoque);
  const recarregarEstoqueEstavel      = useFuncaoEstavel(recarregarEstoque);
  const setCategoriaGrupoEstavel      = useFuncaoEstavel(setCategoriaGrupo);
  const marcarAcabouEstavel           = useFuncaoEstavel(marcarAcabou);
  const marcarVoltouEstavel           = useFuncaoEstavel(marcarVoltou);
  const valorCatalogo = useMemo(() => ({
    products: produtosComAcabou, estoque, estoqueMinimos, gruposCategoria, categoriaGrupos,
    categoriaGrupoMap: categoriaGrupoMapMemo,
    addProduct: addProductEstavel, updateProduct: updateProductEstavel,
    removeProduct: removeProductEstavel, recarregarProdutos: recarregarProdutosEstavel,
    updateEstoque: updateEstoqueEstavel, baixarEstoque: baixarEstoqueEstavel,
    entradaEstoque: entradaEstoqueEstavel, registrarEntradaNoEstoque: registrarEntradaNoEstoqueEstavel,
    baixarEstoqueSubproduto: baixarEstoqueSubprodutoEstavel, aplicarSaldosDoBanco: aplicarSaldosDoBancoEstavel,
    setMinimoEstoque: setMinimoEstoqueEstavel, recarregarEstoque: recarregarEstoqueEstavel,
    setCategoriaGrupo: setCategoriaGrupoEstavel,
    acabouDisponivel, marcarAcabou: marcarAcabouEstavel, marcarVoltou: marcarVoltouEstavel,
  }), [produtosComAcabou, estoque, estoqueMinimos, gruposCategoria, categoriaGrupos, categoriaGrupoMapMemo,
    addProductEstavel, updateProductEstavel, removeProductEstavel, recarregarProdutosEstavel,
    updateEstoqueEstavel, baixarEstoqueEstavel, entradaEstoqueEstavel, registrarEntradaNoEstoqueEstavel,
    baixarEstoqueSubprodutoEstavel, aplicarSaldosDoBancoEstavel,
    setMinimoEstoqueEstavel, recarregarEstoqueEstavel, setCategoriaGrupoEstavel,
    acabouDisponivel, marcarAcabouEstavel, marcarVoltouEstavel]);

  return (
    <CatalogoCargaContext.Provider value={valorCarga}>
      <CatalogoContext.Provider value={valorCatalogo}>
        {children}
      </CatalogoContext.Provider>
    </CatalogoCargaContext.Provider>
  );
}

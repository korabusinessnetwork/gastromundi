import { useEffect, useLayoutEffect, useState } from "react";
import { getPermissions, mesclarPermissoes, montarMapaCargos } from "@/constants/roles";
import { useSessaoCarga, COLUNAS_USERS } from "@/context/SessaoProvider";
import { useSessao } from "@/context/SessaoContext";
import { useOfflineCarga } from "@/context/OfflineProvider";
import { useOffline } from "@/context/OfflineContext";
import { useConfigCarga } from "@/context/ConfigProvider";
import { useCatalogoCarga } from "@/context/CatalogoProvider";
import { useCatalogo } from "@/context/CatalogoContext";
import { useComandasCarga } from "@/context/ComandasProvider";
import { useComandas } from "@/context/ComandasContext";
import { useCaixaCarga } from "@/context/CaixaProvider";
import { useCaixa } from "@/context/CaixaContext";
import { lerConfigDaAbertura } from "@/features/configuracoes/dados/config";
import { listarSaldos } from "@/features/estoque/dados/saldos";
import {
  listarVendasDesde, listarItensDasVendas, listarPagamentosDasVendas
} from "@/features/caixa/dados/vendas";
import { listarFechamentos, listarMovimentosRecentes } from "@/features/caixa/dados/caixa";
import { listarComandas } from "@/features/comandas/dados/comandas";
import { useReleituraAoVoltar } from "./useReleituraAoVoltar";
import { filaOffline, prontoOffline } from "@/lib/offline/filaApp";
import { listarProdutos } from "@/features/cardapio/dados/produtos";
import { listarGruposCategoria, listarCategoriaGrupos } from "@/features/cardapio/dados/gruposCategoria";
import {
  listarUsuariosAtivos, listarPermissoesDosCargos
} from "@/features/sessao/dados/usuarios";
import { buscarBootstrapTenant } from "@/features/tenant/dados/tenant";
import { lerFusoDoEstabelecimento } from "@/features/delivery/dados/admin";
import { definirFusoDoEstabelecimento } from "@/utils/datas";
import { sincronizarStatusAssinatura } from "@/features/assinatura/dados/assinatura";
import { executarAnaliseJarvas } from "@/features/jarvas/dados/jarvasEngine";
import { montarVendaLegada } from "@/features/caixa/regras/vendas";
import { isErroDeRede } from "@/lib/offline/rede";
import { setTenantObservabilidade } from "@/lib/observabilidade";
import { salvarSnapshot, lerSnapshot } from "@/lib/offline/snapshot";
import { aplicarFilaNasComandas } from "@/features/comandas/regras/comandasDaFila";
import { useCopiaOfflineDasComandas } from "./useCopiaOfflineDasComandas";
import { useCopiaOfflineDoCaixa } from "./useCopiaOfflineDoCaixa";
import IndicadorRede from "@/components/shared/IndicadorRede";
import AvisoVendasGuardadas from "@/features/caixa/desktop/AvisoVendasGuardadas";
import AvisoPedidosGuardados from "@/features/comandas/componentes/AvisoPedidosGuardados";
import AvisoDasTransferencias from "@/features/comandas/componentes/AvisoDasTransferencias";
import { opNaoSobeAgora, textoDaEspera, cargoQueOBancoLe, LOGIN_ENCERRADO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import { lerCargoDoTokenLocal } from "@/utils/session";
import AvisoFalhaNaCarga from "@/components/shared/AvisoFalhaNaCarga";
import AvisoInternetVoltou from "@/components/shared/AvisoInternetVoltou";
import PilhaDeAvisos from "./PilhaDeAvisos";
import { partesQueNaoCarregaram } from "./regras/falhaNaCarga";
import { DIAS_HISTORICO_LOCAL } from "@/features/relatorios/regras/relatorio";
import PonteLocalBridge from "@/components/shared/PonteLocalBridge";
import ImpressaoLancamentosBridge from "@/components/shared/ImpressaoLancamentosBridge";
// Carga e reenvio da fila: o resto do estoque mora no CatalogoProvider.
// Carga e reenvio da fila: o resto das vendas mora no CaixaProvider.
// Carga e reenvio da fila: o resto das comandas mora no ComandasProvider.
// Fila local de operações offline (Leva 11) — singleton de módulo sobre o
// IndexedDB (F021 fatia 2): sobrevive a reload/fechamento do app e é
// compartilhada por todas as instâncias do provider (só existe uma no app
// real) e pela tela de notas emitidas, que conta as pendências fiscais
// guardadas nela. O banco responde depois do primeiro render, por isso o
// contador reassina em `assinarFilaOffline`.
import { useReenvioAutomaticoNfce } from "@/features/fiscal/hooks/useReenvioAutomaticoNfce";
import { useDrenoFilaOffline } from "./useDrenoFilaOffline";


// Código Postgres de coluna inexistente: o app pediu uma coluna que a
// migration correspondente ainda não criou no banco.
const PG_COLUNA_INEXISTENTE = "42703";

// Rodada 196 (C10): a fila mora no IndexedDB, que responde depois da subida da
// página. Sem esperar, a fila lida na abertura sem internet ainda estaria
// vazia. O prazo existe porque há navegador em que o IndexedDB não responde, e
// a abertura do PDV não pode ficar presa nisso; passado o prazo, vale a cópia.
const PRAZO_FILA_HIDRATADA_MS = 2000;

function esperarFilaHidratada() {
  let timer;
  const prazo = new Promise((resolve) => { timer = setTimeout(resolve, PRAZO_FILA_HIDRATADA_MS); });
  return Promise.race([prontoOffline, prazo]).finally(() => clearTimeout(timer));
}


// O mapa de permissões por cargo ciente do estabelecimento (`montarMapaCargos`)
// mora em src/constants/roles.js desde a rodada 297: a sessão também o monta, ao
// ler o cadastro de quem entra.

/**
 * A coordenação do app (tarefa 2.10 do plano de refatoração): a CARGA do
 * estabelecimento (`bootstrap`), o DRENO da fila offline, a análise do Jarvas
 * e as pontes de impressão. É o que atravessa todos os assuntos ao mesmo
 * tempo, por isso fica no centro, dentro de todos os provedores: lê cada um
 * pelo gancho dele e hidrata cada um pelo canal interno `use*Carga()`.
 *
 * Não tem estado de assunto nenhum. Quem monta é o `AppProvider`.
 */
export function CoordenacaoDaCarga({ children, tenantIdRef, lockIndisponivelRef, recarregarRef, permsColunaIndisponivelRef, drenandoRef }) {
  const [partesComFalha, setPartesComFalha] = useState([]);
  // ── Estado local ─────────────────────────────────────────────
  // F005 — sangrias e suprimentos da sessão de caixa (trilha de auditoria).
  // Matriz de permissões por cargo do tenant (role → mapa efetivo, já
  // mesclado sobre o default do roles.js). Vazio até o bootstrap carregar;
  // enquanto isso, o resto do app cai no getPermissions(role) do roles.js.
  // IDs de comandas com pedido lançado na sessão atual (sobrevive troca de aba)

  // ── Offline-first (Leva 11) ──────────────────────────────────
  // O offline (rede, fila, notas pendentes) mora no OfflineProvider desde a
  // tarefa 2.9. Daqui sai só a DRENAGEM, que reenvia todos os assuntos.
  const {
    redeOnline, pendenciasOffline, pendenciasDaSessao, esperaDaFila, opsGuardadas,
  } = useOffline();
  const cargaOffline = useOfflineCarga();
  // A configuração (pagamento, TEF, taxa, ponte, alertas) mora no
  // ConfigProvider desde a tarefa 2.9; daqui só se lê e se hidrata na carga.

  const cargaConfig = useConfigCarga();
  // O catálogo (produtos, saldos, grupos) mora no CatalogoProvider desde a
  // tarefa 2.9.
  const {
    products, estoque, estoqueMinimos,
  } = useCatalogo();
  const cargaCatalogo = useCatalogoCarga();
  // As comandas em aberto moram no ComandasProvider desde a tarefa 2.9.

  const cargaComandas = useComandasCarga();
  // Rodada 196 (C10): a cópia offline das comandas acompanha a tela, e não só a
  // última carga com internet.
  const { pending } = useComandas();
  const copiaComandas = useCopiaOfflineDasComandas({ comandas: pending, tenantIdRef });
  // O caixa (vendas, fechamentos, fundo, abertura, movimentos) mora no
  // CaixaProvider desde a tarefa 2.9.
  const {
    sales, fechamentos, caixaAberto, fundoAtual, sessaoAbertaEm,
  } = useCaixa();
  const cargaCaixa = useCaixaCarga();
  // Rodada 196, ajuste do C10: o caixa da cópia offline também acompanha a tela.
  const copiaCaixa = useCopiaOfflineDoCaixa({ caixaAberto, fundoAtual, sessaoAbertaEm, tenantIdRef });
  // A sessão (usuário logado, equipe, estabelecimento, permissões, login e
  // logout) mora no SessaoProvider desde a tarefa 2.9. Daqui sai a CARGA,
  // que o login e a restauração da sessão disparam por `recarregarRef`.
  const {
    loading, currentUser,
  } = useSessao();
  const cargaSessao = useSessaoCarga();

  // TD009 (etapa 2) — leituras vêm de vendas/venda_itens/venda_pagamentos
  // (remontadas no shape legado via montarVendaLegada). `sales` não recebe
  // escrita nenhuma e deixou de ser lida (D-10).
  async function buscarSalesData() {
    const desde = new Date(Date.now() - DIAS_HISTORICO_LOCAL * 24 * 60 * 60 * 1000).toISOString();
    try {
      const COLUNAS_BASE = "id,comanda,mesa,subtotal,taxa_servico,valor_taxa,valor_ajuste,total,cashier,at";
      const lerVendas = (colunas) => listarVendasDesde(colunas, desde);

      let { data: vendasData, error: eVendas } = await lerVendas(
        `${COLUNAS_BASE},origem,cancelada,motivo_cancelamento,cancelada_por,cancelada_em`
      );
      // Migration 20260920 (cancelamento) ou 20261210 (origem da venda) ainda
      // não aplicada: relê sem essas colunas em vez de cair no fallback de `sales`, que hoje só tem
      // o histórico antigo — sem isso, um banco desatualizado sumiria com as
      // vendas do dia na tela do caixa.
      if (eVendas?.code === PG_COLUNA_INEXISTENTE) {
        console.warn("[bootstrap] colunas de cancelamento ausentes em vendas (migration 20260920 pendente)");
        ({ data: vendasData, error: eVendas } = await lerVendas(COLUNAS_BASE));
      }
      if (eVendas) throw eVendas;

      const ids = (vendasData ?? []).map(v => v.id);
      let itensData = [], pagamentosData = [];
      if (ids.length > 0) {
        const [itensRes, pagamentosRes] = await Promise.all([
          listarItensDasVendas(ids),
          listarPagamentosDasVendas(ids),
        ]);
        if (itensRes.error) throw itensRes.error;
        if (pagamentosRes.error) throw pagamentosRes.error;
        itensData = itensRes.data ?? [];
        pagamentosData = pagamentosRes.data ?? [];
      }

      // Sem protótipo (rodada 291): o banco aceita qualquer texto como id da venda, e num
      // objeto comum a de id "constructor" derrubava a leitura de todas.
      const itensPorVenda = Object.create(null);
      for (const item of itensData) {
        if (!itensPorVenda[item.venda_id]) itensPorVenda[item.venda_id] = [];
        itensPorVenda[item.venda_id].push(item);
      }
      const pagamentosPorVenda = Object.create(null);
      for (const pag of pagamentosData) {
        if (!pagamentosPorVenda[pag.venda_id]) pagamentosPorVenda[pag.venda_id] = [];
        pagamentosPorVenda[pag.venda_id].push(pag);
      }

      return { data: (vendasData ?? []).map(venda => montarVendaLegada({
        venda,
        itens: itensPorVenda[venda.id] ?? [],
        pagamentos: pagamentosPorVenda[venda.id] ?? [],
      })), error: null };
    } catch (err) {
      // D-10: sem cair para a tabela antiga `sales` nem para lista vazia
      // calada. A tela mostra o que já tinha e o aviso diz que as vendas não
      // carregaram.
      console.error("[bootstrap] falha ao ler as vendas:", err);
      return { data: null, error: err };
    }
  }

  // Leva 14 — trava de edição: fica true quando as colunas da trava ainda
  // não existem no banco (migration 20260747 não aplicada). Aí a trava
  // desliga por inteiro (fail-open) e o app opera como antes (merge da
  // Leva 2 continua sendo a rede de segurança contra escrita concorrente).

  // Fail-open p/ o override de permissão por funcionário (users.permissions):
  // quando a migration 20260828 ainda não rodou no banco (coluna inexistente,
  // erro 42703), a coluna some do select e é removida dos writes — os
  // overrides ficam desligados e o app opera pelo cargo, sem quebrar.


  // Colunas base de pending (nunca select * em tabela sensível — CLAUDE.md).
  const COLUNAS_PENDING = "id,comanda,items,status,note,total,garcom,created_by,created_at,updated_at,mesa,apelido,cliente_id,cliente_nome,status_cozinha,em_preparo_em,pronto_em";
  const COLUNAS_TRAVA = "editando_por,editando_nome,editando_desde";

  // Busca pending tentando incluir as colunas da trava; se o banco ainda não
  // tem a migration 20260747 (erro 42703 = coluna inexistente), marca a trava
  // como indisponível e repete só com as colunas antigas — o bootstrap
  // inteiro não pode quebrar por causa de uma feature opcional.
  async function buscarPendingData() {
    const res = await listarComandas(`${COLUNAS_PENDING},${COLUNAS_TRAVA}`);
    if (res.error?.code === "42703") {
      lockIndisponivelRef.current = true;
      return listarComandas(COLUNAS_PENDING);
    }
    return res;
  }

  // Usuários do tenant. Tenta incluir a coluna de override (permissions); se
  // a migration 20260828 ainda não rodou (42703), marca a coluna como
  // indisponível e repete sem ela — o bootstrap não pode quebrar por causa
  // de uma feature opcional (mesmo padrão de buscarPendingData/Leva 14).
  async function buscarUsers() {
    const res = await listarUsuariosAtivos(`${COLUNAS_USERS},permissions`);
    if (res.error?.code === "42703") {
      permsColunaIndisponivelRef.current = true;
      return listarUsuariosAtivos(COLUNAS_USERS);
    }
    return res;
  }

  // Matriz de permissões por cargo do tenant. Qualquer erro (tabela ausente
  // antes da migration, RLS, rede) resolve para `data: null`, a matriz não lida.
  // Nunca lança, nunca bloqueia o bootstrap. Até o ajuste da revisão da rodada
  // 297 o erro virava lista vazia, e o padrão de fábrica de todos os cargos
  // entrava no lugar da matriz do estabelecimento.
  async function buscarRolePermissions() {
    try {
      const res = await listarPermissoesDosCargos();
      return { data: res.error ? null : (res.data ?? []) };
    } catch {
      return { data: null };
    }
  }

  // ── Fetch inicial do Supabase (só roda autenticado) ───────────
  // O `loading` liga AQUI, e não só no `useState(true)` da montagem. No login
  // o app já tinha aberto sem sessão e desligado o loading; o bootstrap então
  // rodava com a tela montada e `loading === false`, e quem lê isso como
  // "terminou de abrir" (a aba Pedidos sem Internet) anunciava "não deu para
  // carregar o ajuste" com o ajuste ainda a caminho. Nas outras três chamadas
  // — restauração de sessão ao carregar a página — o loading já está ligado,
  // então lá isto não muda nada e nenhuma tela pisca no meio da sessão.
  // O `finally` é o que garante a volta: bootstrap que lance no meio (storage
  // bloqueado, promessa rejeitada) não pode deixar o caixa preso em
  // "Conectando ao caixa…" nem a tela da Ponte em "Carregando…" para sempre.
  async function bootstrap() {
    // Rodada 235: a pessoa pode sair com a carga a caminho. A resposta que chega
    // depois é de quem saiu: não entra na tela de quem entrou em seguida, nem na
    // cópia offline, nem no fuso, nem no registro de erros, nem mexe no loading.
    const mesmaSessao = cargaSessao.acompanharSessao();
    cargaSessao.definirCarregando(true);
    // Até esta carga definir as comandas, a lista na tela não é a deste
    // estabelecimento (ou é a vazia do começo) e não pode ir para a cópia.
    copiaComandas.esquecerCarga();
    copiaCaixa.esquecerCarga();
    // Cada carga recomeça sem o carimbo de "abriu sem internet": um bootstrap
    // que agora deu certo (login depois de a conexão voltar) não pode deixar a
    // tela dizendo que o estabelecimento está sem rede.
    cargaOffline.definirAbriuSemInternet(false);
    // R-08: fuso do estabelecimento para "hoje", relatórios, fechamento e
    // horário do delivery. Não bloqueia a carga; sem resposta fica o padrão.
    lerFusoDoEstabelecimento().then((fuso) => { if (mesmaSessao()) definirFusoDoEstabelecimento(fuso); });
    try {
      const [
        { data: productsData, error: eProducts },
        { data: pendingData,  error: ePending  },
        { data: salesData,    error: eVendas   },
        { data: usersData,    error: eUsers    },
        { data: fechamentosData, error: eFech  },
        { data: configData,   error: eConfig   },
        { data: estoqueData,  error: eEstoque  },
        { data: tenantData,   error: eTenant   },
        { data: gruposData,   error: eGrupos   },
        { data: catGrupoData, error: eCatGrupo },
        { data: rolePermsData },
        { data: movimentosData, error: eMovimentos },
      ] = await Promise.all([
        listarProdutos(),
        buscarPendingData(),
        // Bootstrap limitado a 90 dias — relatórios de período maior devem consultar sob demanda.
        buscarSalesData(),
        buscarUsers(),
        listarFechamentos(),
        lerConfigDaAbertura(),
        listarSaldos(),
        // Fases 1-2 — camada de comercialização (ADR-005): nunca lança, então nunca bloqueia o resto do bootstrap.
        buscarBootstrapTenant(),
        // C3 — grupos de categoria (Radar de Oportunidades no Palm)
        listarGruposCategoria(),
        listarCategoriaGrupos(),
        // Permissões por cargo do tenant (matriz editável, decisão 017).
        buscarRolePermissions(),
        // F005 — sangrias/suprimentos. Campos nomeados: tabela de caixa não
        // aceita `select *`. Só a janela recente interessa (a conta é sempre
        // da sessão aberta), então limita em vez de arrastar o histórico.
        listarMovimentosRecentes(200),
      ]);
      if (!mesmaSessao()) return;

      if (eUsers)    console.error("[bootstrap] users error:", eUsers);
      if (eProducts) console.error("[bootstrap] products error:", eProducts);
      if (ePending)  console.error("[bootstrap] pending error:", ePending);
      if (eFech)     console.error("[bootstrap] fechamentos error:", eFech);
      if (eConfig)   console.error("[bootstrap] config error:", eConfig);
      if (eEstoque)  console.error("[bootstrap] estoque error:", eEstoque);
      if (eTenant)   console.error("[bootstrap] tenant error:", eTenant);
      if (eGrupos)   console.error("[bootstrap] grupos_categoria error:", eGrupos);
      if (eCatGrupo) console.error("[bootstrap] categoria_grupo error:", eCatGrupo);
      if (eMovimentos) console.error("[bootstrap] caixa_movimentos error:", eMovimentos);

      // Rodada 1.3 da revisão (D-13): o que falhou por outro motivo que não a
      // internet vira aviso na tela, em vez de lista vazia calada.
      setPartesComFalha(partesQueNaoCarregaram({
        usuarios: eUsers, produtos: eProducts, comandas: ePending, vendas: eVendas, fechamentos: eFech,
        configuracao: eConfig, estoque: eEstoque, estabelecimento: eTenant,
        grupos: eGrupos || eCatGrupo, movimentos: eMovimentos,
      }, isErroDeRede));

      // ── Offline (Leva 11): sem internet, hidrata do último snapshot ──
      // e deixa o PDV operar; os pedidos entram na fila local.
      if (isErroDeRede(eProducts) || isErroDeRede(ePending)) {
        // Quem viu a rede cair foi AQUI, não o `navigator.onLine`: é este erro
        // que manda o app operar com o que já estava salvo. Marca antes de
        // olhar o snapshot porque o fato vale mesmo quando não há snapshot
        // nenhum para hidratar — em ambos os casos o banco ficou fora de
        // alcance e o que não veio agora não vem sozinho.
        //
        // Chegar até aqui com o roteador de pé e o link do provedor caído
        // depende do ramo lá em cima que chama o bootstrap quando a leitura do
        // perfil falha por rede e existe sessão local salva — sem ele a
        // restauração parava antes e este trecho nunca rodava nesse cenário.
        cargaOffline.definirAbriuSemInternet(true);
        const tenant = tenantIdRef.current;
        const snapshot = lerSnapshot(window.localStorage, tenant);
        if (snapshot) {
          if (snapshot.products?.length) cargaCatalogo.definirProdutos(snapshot.products);
          if (snapshot.pending) {
            // Rodada 196 (C10): o que este aparelho fez sem internet e ainda
            // está na fila vai por cima da cópia, senão comanda cobrada voltava
            // aberta e item lançado sumia da tela. Só o deste estabelecimento.
            await esperarFilaHidratada();
            if (!mesmaSessao()) return;
            cargaComandas.definirComandas(aplicarFilaNasComandas(snapshot.pending, filaOffline.listar(), tenant));
            copiaComandas.comandasCarregadas(tenant);
          }
          if (snapshot.estoque)          cargaCatalogo.definirSaldos(snapshot.estoque);
          if (snapshot.estoqueMinimos)   cargaCatalogo.definirMinimos(snapshot.estoqueMinimos);
          const config = snapshot.config ?? {};
          if (config.caixaAberto !== undefined) cargaCaixa.definirCaixaAberto(!!config.caixaAberto);
          if (config.sessaoAbertaEm)            cargaCaixa.definirSessaoAbertaEm(config.sessaoAbertaEm);
          if (config.fundoAtual !== undefined)  cargaCaixa.definirFundo(Number(config.fundoAtual));
          copiaCaixa.caixaCarregado(tenant);
          cargaConfig.hidratarDoSnapshot(config);
        }
        return; // o `finally` lá embaixo é quem desliga o loading
      }

      if (gruposData)   cargaCatalogo.definirGruposCategoria(gruposData);
      if (catGrupoData) cargaCatalogo.definirCategoriaGrupos(catGrupoData);
      if (movimentosData) cargaCaixa.definirMovimentos(movimentosData);

      if (productsData?.length)    cargaCatalogo.definirProdutos(productsData);
      if (pendingData) {
        cargaComandas.definirComandas(pendingData);
        copiaComandas.comandasCarregadas(tenantIdRef.current);
      }
      if (salesData)               cargaCaixa.definirVendas(salesData);
      if (salesData && movimentosData) cargaCaixa.definirFaltamVendas(false);
      // Matriz de permissões por cargo deste tenant (fallback no roles.js). A que
      // não pôde ser lida não vira o padrão de fábrica (ajuste da revisão da
      // rodada 297): fica a que o app já tem, a lida com o cadastro de quem entrou
      // ou a da carga anterior, e a lista de usuários é montada com ela. Sem
      // nenhuma, a matriz segue vazia (não lida) e cada usuário fica com o padrão
      // do cargo, como a sessão de quem entrou, que também não a leu.
      const mapaCargos = rolePermsData ? montarMapaCargos(rolePermsData) : cargaSessao.matrizConhecida();
      if (rolePermsData) cargaSessao.definirPermissoesDosCargos(mapaCargos);
      if (usersData?.length)       cargaSessao.definirUsuarios(usersData.map(u => ({
        ...u,
        // permissoesOverride = override cru do funcionário (users.permissions);
        // permissions = mapa EFETIVO (cargo do tenant ⊕ override). Consumidores
        // (PrivateRoute/Sidebar/...) leem sempre o efetivo.
        permissoesOverride: u.permissions ?? null,
        permissions: mesclarPermissoes(mapaCargos[u.role] || getPermissions(u.role), u.permissions, u.role),
      })));
      if (fechamentosData)         cargaCaixa.definirFechamentos(fechamentosData.map(r => r.data));

      const qtds = {}, minimos = {};
      if (estoqueData) {
        for (const row of estoqueData) {
          qtds[row.produto_id]    = Number(row.quantidade);
          minimos[row.produto_id] = Number(row.minimo);
        }
        cargaCatalogo.definirSaldos(qtds);
        cargaCatalogo.definirMinimos(minimos);
      }

      if (configData) {
        const fundo  = configData.find(c => c.key === "fundo_atual");
        const caixa  = configData.find(c => c.key === "caixa_aberto");
        const sessao = configData.find(c => c.key === "sessao_aberta_em");
        if (fundo)   cargaCaixa.definirFundo(Number(fundo.value));
        if (caixa)   cargaCaixa.definirCaixaAberto(caixa.value === true || caixa.value === "true");
        // Rodada 234: a contratação não grava `caixa_aberto`, e sem a chave o banco
        // lê o caixa como fechado. Estabelecimento novo, sem venda nos 90 dias, abre
        // com ele fechado. Quem já vende sem nunca ter aberto o caixa segue como
        // estava (decisão do dono, em specs/primeiros-passos.md). Só a lista vazia
        // de quem pode ver as vendas conta: a leitura que falhou não veio (null), e
        // o garçom e a sessão que o banco não reconhece recebem tudo vazio, sem erro.
        else if (
          salesData?.length === 0
          && tenantData?.id === tenantIdRef.current
          && ["caixa", "gerente", "admin"].includes(lerCargoDoTokenLocal(tenantIdRef.current))
        ) cargaCaixa.definirCaixaAberto(false);
        // Escrita também sem a chave: a sessão do login anterior, na mesma aba, não fica.
        cargaCaixa.definirSessaoAbertaEm(sessao?.value || null);
        copiaCaixa.caixaCarregado(tenantIdRef.current);
        cargaConfig.hidratarDaCarga(configData);
      }

      if (tenantData) {
        cargaSessao.definirTenant(tenantData);
        // Observabilidade: registra o UUID do tenant (NUNCA nome/marca/PII)
        // para taguear os eventos do Sentry por estabelecimento (multi-tenant).
        setTenantObservabilidade(tenantData.id ?? null);
        // Fase 4 — camada de comercialização (ADR-006): sincroniza o CACHE
        // de status no banco (telas administrativas). Continua sem bloquear
        // o bootstrap, mas a RESPOSTA agora é adotada: o status que veio do
        // `buscarBootstrapTenant` foi calculado no navegador, então depende
        // do relógio da máquina do caixa; o do banco é o que a RLS usa. Só
        // depois desta confirmação o `PrivateRoute` pode mostrar a tela de
        // bloqueio — era daqui que vinha o bloqueio falso logo após o login,
        // que sumia ao recarregar.
        if (tenantData.id) {
          sincronizarStatusAssinatura(tenantData.id)
            .then(({ data: statusServidor, error }) => {
              // Sem isto, o "bloqueado" de quem saiu fechava a tela de quem entrou.
              if (!mesmaSessao()) return;
              if (error) console.error("[bootstrap] falha ao sincronizar status da assinatura:", error);
              cargaSessao.definirTenant((anterior) => {
                if (!anterior?.assinatura) return anterior;
                return {
                  ...anterior,
                  assinatura: {
                    ...anterior.assinatura,
                    status: statusServidor ?? anterior.assinatura.status,
                    statusConfirmado: true,
                  },
                };
              });
            })
            .catch((err) => {
              console.error("[bootstrap] falha ao sincronizar status da assinatura:", err);
            });
        }
      }

      // Snapshot para a próxima abertura sem internet (Leva 11). Só o
      // essencial para operar o PDV — vendas/usuários seguem online-only.
      if (productsData || pendingData) {
        const configMap = Object.fromEntries((configData ?? []).map(c => [c.key, c.value]));
        salvarSnapshot(window.localStorage, {
          products: productsData ?? [],
          pending: pendingData ?? [],
          estoque: qtds,
          estoqueMinimos: minimos,
          config: {
            caixaAberto: configMap.caixa_aberto === true || configMap.caixa_aberto === "true",
            sessaoAbertaEm: configMap.sessao_aberta_em ?? null,
            fundoAtual: configMap.fundo_atual !== undefined ? Number(configMap.fundo_atual) : undefined,
            meiosPagamento: Array.isArray(configMap.meios_pagamento) ? configMap.meios_pagamento : undefined,
            metodosCustom: Array.isArray(configMap.metodos_custom) ? configMap.metodos_custom : undefined,
            metodosTef: Array.isArray(configMap.metodos_tef) ? configMap.metodos_tef : undefined,
            taxaServico: configMap.taxa_servico !== undefined ? !!configMap.taxa_servico : undefined,
            modoPdv: typeof configMap.modo_pdv === "string" ? configMap.modo_pdv : undefined,
            percentualTaxa: configMap.taxa_servico_percentual != null ? Number(configMap.taxa_servico_percentual) : undefined,
            ponteEndereco: typeof configMap.ponte_endereco === "string" ? configMap.ponte_endereco : undefined,
            ponteLocalAtiva: configMap.ponte_local_ativa === true || configMap.ponte_local_ativa === "true",
          },
        }, tenantData?.id ?? tenantIdRef.current);
      }
    } finally {
      if (mesmaSessao()) cargaSessao.definirCarregando(false);
    }
  }

  // ── Jarvas: análise pós-carregamento (fire-and-forget; motor só
  //    roda para gerente/admin e tem throttle interno de 6h) ──────
  useEffect(() => {
    if (loading || !currentUser) return;
    void executarAnaliseJarvas({
      products, estoque, estoqueMinimos, sales, fechamentos, currentUser, tenantId: tenantIdRef.current,
      // Rodada 235: a análise leva alguns segundos e grava com o login da hora.
      continuar: cargaSessao.acompanharSessao(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, currentUser?.id]);

  // ── Offline-first (Leva 11): reenvio da fila local, em useDrenoFilaOffline ──
  const { drenarAgora } = useDrenoFilaOffline({ cargaOffline, currentUser, loading, pendenciasOffline, products, redeOnline, tenantIdRef, drenandoRef });
  // M-02: NFC-e pendente (contingência, SEFAZ fora do ar) volta à SEFAZ sozinha.
  useReenvioAutomaticoNfce({ currentUser, loading, redeOnline });

  // Rodada 1.3 da revisão (D-11): ao voltar para o app, as comandas são
  // relidas do banco (o tempo real pode ter caído com a tela escondida).
  useReleituraAoVoltar({
    ativo: !!currentUser,
    // A venda guardada esperando um gerente (rodada 210) não muda comanda
    // nenhuma: não impede reler as comandas ao voltar para o app. Nem o que
    // espera alguém do caixa entrar: a venda (rodada 212), e a exclusão da comanda
    // paga ou a transferência que o banco recusou ao garçom (rodada 342). Ela pode
    // esperar horas, e sem reler ele não veria o que os outros fizeram.
    filaVazia: () => {
      const ops = filaOffline.listar();
      const cargo = cargoQueOBancoLe(lerCargoDoTokenLocal(tenantIdRef.current), currentUser?.role);
      return ops.every((op) => opNaoSobeAgora(op, ops, cargo));
    },
    buscar: buscarPendingData,
    definir: cargaComandas.definirComandas,
  });

  // A carga, para quem está de fora (login, restauração, "recarregar"). Layout
  // effect: roda antes dos efeitos dos provedores de fora e de qualquer clique.
  useLayoutEffect(() => {
    recarregarRef.current = bootstrap;
  });

  const aEnviar = Math.max(0, (pendenciasDaSessao ?? 0) - (esperaDaFila?.quantidade ?? 0));
  // Recarregar tiraria da tela o que ainda não chegou ao banco. A nota fiscal que
  // insiste na fila (certificado faltando) não está na tela, e não conta.
  const telaPorSubir = () => {
    const doEstabelecimento = filaOffline.listar().filter((op) => op.__tenant === tenantIdRef.current);
    const cargo = cargoQueOBancoLe(lerCargoDoTokenLocal(tenantIdRef.current), currentUser?.role);
    return doEstabelecimento.some((op) => op.tipo !== "emitir_nfce" && !opNaoSobeAgora(op, doEstabelecimento, cargo));
  };

  return (
    <>
      {children}
      {/* As vendas guardadas (e o que espera por elas) têm aviso próprio: não são "enviando" (rodada 210).
          Nem o que espera a mensalidade ou alguém do caixa (rodada 212): o indicador diz quantos e o quê.
          Nem o que é de outro estabelecimento ou sem carimbo, que não sai nesta sessão (ajuste 1 da revisão). */}
      <IndicadorRede
        online={redeOnline}
        pendencias={aEnviar}
        aviso={textoDaEspera(esperaDaFila) ?? (cargaSessao.loginSumiu ? LOGIN_ENCERRADO_NESTE_APARELHO : null)}
        visivel={!!currentUser}
      />
      {currentUser && (
        <PilhaDeAvisos ativa={opsGuardadas > 0}>
          <AvisoFalhaNaCarga partes={partesComFalha} aoRecarregar={() => window.location.reload()} />
          {/* Rodada 235: só depois de a fila subir. Antes, recarregar tiraria da tela o que ainda não chegou ao banco. */}
          {cargaSessao.internetVoltou && !telaPorSubir() && partesComFalha.length === 0 && (
            <AvisoInternetVoltou aoRecarregar={() => window.location.reload()} aoDispensar={cargaSessao.dispensarInternetVoltou} />
          )}
          <AvisoVendasGuardadas aoLiberar={drenarAgora} />
          <AvisoPedidosGuardados aoMudar={cargaOffline.definirPendencias} />
          <AvisoDasTransferencias aoMudar={cargaOffline.definirPendencias} />
        </PilhaDeAvisos>
      )}
      <PonteLocalBridge estabelecimento={tenantIdRef.current} />
      <ImpressaoLancamentosBridge estabelecimento={tenantIdRef.current} />
    </>
  );
}

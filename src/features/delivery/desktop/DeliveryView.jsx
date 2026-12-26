// ──────────────────────────────────────────────────────────────────
// DeliveryView — painel do dono do delivery.
//
// CADASTRO SEPARADO do cadastro normal de produtos do PDV (pedido do
// dono): aqui o dono cuida SÓ do que o cliente final vê no cardápio
// online — foto, descrição, disponibilidade, complementos e as regras
// de entrega (taxa/horário/pedido mínimo).
//
// Dois modos, derivados do plano (F013/ADR-005) — sem o dono escolher:
//   • ADDON (o plano também tem PDV): o cardápio JÁ existe em Produtos.
//     Então aqui não se cria produto do zero — IMPORTA-SE o cardápio do
//     PDV de uma vez e enriquece cada item com foto/descrição. Assim o
//     delivery nasce sincronizado com o PDV, sem redigitar nada.
//   • STANDALONE (só delivery, sem PDV): este é o ÚNICO cadastro que o
//     estabelecimento tem — então aqui se cria o produto do zero
//     (nome/preço/categoria) já com a cara do delivery.
//
// Intuitividade (Princípio nº 1): uma aba por assunto (Cardápio,
// Complementos, Entrega), a próxima ação sempre em destaque, importação
// em um clique com contagem clara, e estados de vazio/carregando/erro
// com texto humano. Nada de jargão técnico na tela.
// ──────────────────────────────────────────────────────────────────
import { useEffect, useLayoutEffect, useMemo, useState, useCallback, useRef } from "react";
import { useSessao, useCatalogo, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import MODULOS from "@/constants/modulos";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { LuBike, LuTruck, LuStore, LuPower, LuPowerOff, LuClock, LuExternalLink, LuTriangleAlert } from "react-icons/lu";
import {
  carregarConfigDelivery, atualizarConfigDelivery, listarProdutosDelivery, produtosParaImportar
} from "@/features/delivery/deliveryAdmin";
import { ajusteAutomaticoAbertura, resumoHorario, rotuloDaAberturaAutomatica, soODiaMarcadoFecha } from "@/features/delivery/regras/deliveryHorario";
// TD015: as faixas de taxa entram e saem do meio da lista, então a chave de
// renderização não pode ser a posição. O `uid` vive só no state desta tela:
// `sanitizarConfig` reconstrói cada faixa antes de gravar, então ele morre na
// fronteira do save sem precisar de limpeza explícita.
import "./DeliveryView.css";

const ESPERA_DEPOIS_DA_RECUSA_MS = 10 * 60_000;

// Cada aba diz o que da regra única do delivery (regras/acessoAoDelivery.js,
// rodada 291) ela pede: Pedidos para quem o banco deixa ler o pedido (caixa,
// gerente e administrador), a configuração para quem tem a permissão de
// produtos, e o Fechamento para quem tem as duas coisas.
const ABAS = [
  { id: "pedidos",      label: "Pedidos",         pede: "verPedidos" },
  { id: "fechamento",   label: "Fechamento",      pede: "fechamento" },
  { id: "cardapio",     label: "Cardápio",        pede: "configurar" },
  { id: "complementos", label: "Complementos",    pede: "configurar" },
  { id: "entregadores", label: "Entregadores",    pede: "configurar" },
  { id: "entrega",      label: "Entrega e taxas", pede: "configurar" },
];

import AbaPedidos from "./AbaPedidos";
import AbaCardapio from "./AbaCardapio";
import AbaComplementos from "./AbaComplementos";
import AbaEntrega from "./AbaEntrega";
import { ehGerencia } from "@/constants/roles";
import AbaEntregadores from "@/features/delivery/desktop/AbaEntregadores";
import { dinheiroDisponivel, movimentosDaSessao } from "@/features/caixa/regras/caixaMovimentos";
import { inicioSessao, vendasDaSessao } from "@/features/caixa/regras/sessao";
import { listarEntregadores } from "@/features/delivery/dados/entregadores";
import { totalPorMetodo } from "@/utils/pagamentos";
import AbaFechamento from "@/features/delivery/desktop/AbaFechamento";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { contarNoSite } from "@/features/delivery/regras/noSiteDoDelivery";
import { useVitrineDoDelivery } from "@/features/delivery/hooks/useVitrineDoDelivery";

export default function DeliveryView({ notify } = {}) {
  const { tenant, currentUser, moduloHabilitado } = useSessao();
  const { products, addProduct, updateProduct, recarregarProdutos } = useCatalogo();
  const { caixaAberto, registrarMovimentoCaixa, fundoAtual, sales, sessaoAbertaEm, movimentosCaixa } = useCaixa();

  // Modo derivado do plano: tem PDV → addon; só delivery → standalone.
  const ehAddon = moduloHabilitado(MODULOS.PDV);

  // Endereço da prévia: leva o slug DESTE estabelecimento. Sem slug (bootstrap
  // que falhou, banco antigo), abre a vitrine sem parâmetro — degrada para o
  // comportamento anterior em vez de sumir com o botão.
  const urlDaPrevia = tenant?.slug
    ? `/cardapio?loja=${encodeURIComponent(tenant.slug)}`
    : "/cardapio";

  const acesso = useMemo(() => acessoAoDelivery(currentUser, moduloHabilitado), [currentUser, moduloHabilitado]);
  const abasVisiveis = useMemo(() => ABAS.filter((a) => acesso[a.pede]), [acesso]);
  const [abaEscolhida, setAba] = useState("pedidos");
  // A aba escolhida só vale se este login a vê; senão, a primeira que ele vê
  // (o garçom com a permissão de produtos abre no Cardápio).
  const aba = abasVisiveis.some((a) => a.id === abaEscolhida) ? abaEscolhida : abasVisiveis[0]?.id;
  // O aviso de pedido novo (central do app) leva ao pedido: se esta tela já
  // estava aberta em outra aba (Cardápio, Entregadores...), volta para Pedidos.
  const focoDoAviso = useCentralPedidosDelivery()?.foco;
  useEffect(() => {
    if (focoDoAviso) setAba("pedidos");
  }, [focoDoAviso]);
  const [linhas, setLinhas] = useState([]);      // produto_delivery do tenant
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  // Estado da loja (config_delivery.aberto): controla se a vitrine pública
  // aceita pedidos. Espelhado aqui pra dar o botão de abrir/fechar no topo,
  // sem obrigar o operador a entrar na aba "Entrega e taxas".
  const [configDelivery, setConfigDelivery] = useState(null);
  const [salvandoAberto, setSalvandoAberto] = useState(false);

  // Entregadores do tenant (cadastro + atribuição no pedido). Fica aqui no
  // topo porque duas abas dependem da MESMA lista: "Pedidos" usa no seletor
  // de atribuição do cartão e "Entregadores" no cadastro/fechamento.
  const [entregadores, setEntregadores] = useState([]);

  const aviso = useCallback(
    (msg, tipo, opcoes) => (typeof notify === "function" ? notify(msg, tipo, opcoes) : undefined),
    [notify]
  );

  const carregarLinhas = useCallback(async () => {
    const { data, error } = await listarProdutosDelivery();
    if (error) {
      setErro("Não conseguimos carregar o cardápio do delivery. Tente novamente.");
      return;
    }
    setErro("");
    setLinhas(data);
  }, []);

  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      await carregarLinhas();
      if (ativo) setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [carregarLinhas]);

  const carregarEntregadores = useCallback(async () => {
    const { data, error } = await listarEntregadores();
    if (error) return; // silencioso: a aba mostra o próprio estado de erro
    setEntregadores(data);
  }, []);

  useEffect(() => {
    carregarEntregadores();
  }, [carregarEntregadores]);

  // Carrega a config só pra saber se a loja está aberta (botão do topo).
  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data, error } = await carregarConfigDelivery();
      if (!ativo || error) return;
      setConfigDelivery(
        data || { aberto: false, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] }
      );
    })();
    return () => { ativo = false; };
  }, []);

  // Junta cada linha de delivery com o produto (nome/preço/emoji vêm de products).
  const porProdutoId = useMemo(() => {
    const m = new Map();
    for (const p of products) m.set(String(p.id), p);
    return m;
  }, [products]);

  const itensCardapio = useMemo(
    () =>
      linhas.map((l) => ({
        ...l,
        produto: porProdutoId.get(String(l.produto_id)) || null,
      })),
    [linhas, porProdutoId]
  );

  // O que o cliente vê de fato (rodada 291, g9): a vitrine lida do banco. É
  // relida quando o cardápio do delivery ou o catálogo mudam (chave, importar,
  // editar, produto desabilitado ou que acabou) e quando um combo muda.
  const { vitrine, lendo: lendoVitrine, recarregar: recarregarVitrine } = useVitrineDoDelivery(tenant?.slug);
  const primeiraLeitura = useRef(true);
  // Antes de pintar (ajuste da rodada 291, ponto 5 da revisão): o quadro com
  // a chave nova e a vitrine de antes da gravação não chega à tela, porque a
  // releitura já sai marcada como em voo.
  useLayoutEffect(() => {
    if (primeiraLeitura.current) { primeiraLeitura.current = false; return; }
    recarregarVitrine();
  }, [linhas, products, recarregarVitrine]);
  const noSite = useMemo(() => contarNoSite({ vitrine, itens: itensCardapio }), [vitrine, itensCardapio]);

  const faltamImportar = useMemo(
    () => (ehAddon ? produtosParaImportar(products, linhas) : []),
    [ehAddon, products, linhas]
  );

  const isAdmin = ehGerencia(currentUser);
  // O botão Abrir/Fechar delivery do topo grava a configuração do delivery:
  // gerência com a permissão de produtos (segurança S-1 da rodada 291). A
  // reconciliação do horário automático segue com a gerência, porque só
  // cumpre o horário que o dono já configurou.
  const podeAbrirFechar = acesso.abrirFecharLoja;

  // A loja que nunca salvou o delivery (segurança A-1 da rodada 291): o
  // cabeçalho diz o que põe o cardápio no ar, e quem não pode fazer isso sabe
  // a quem pedir. Gravar a configuração (o botão do topo ou a aba Entrega e
  // taxas) relê a vitrine.
  const semConfig = Boolean(vitrine?.semConfig);
  const textoNoSite = semConfig
    ? podeAbrirFechar
      ? "O cardápio online ainda não está no ar: toque em Abrir delivery ou preencha a aba Entrega e taxas."
      : "O cardápio online ainda não está no ar: peça a um gerente para abrir o delivery."
    : lendoVitrine
      ? "Conferindo o cardápio online…"
      : `${noSite} ${noSite === 1 ? "item" : "itens"} no cardápio online`;
  const configGravada = useCallback(() => {
    if (semConfig) recarregarVitrine();
  }, [semConfig, recarregarVitrine]);

  // Dinheiro na gaveta AGORA — mesma conta do PDV (DesktopLayout): fundo de
  // troco + vendas em dinheiro da sessão − sangrias + suprimentos. É o teto do
  // que dá pra pagar ao entregador sem estourar o caixa. Recalcula quando
  // vendas/movimentos/fundo/sessão mudam.
  const dinheiroNaGaveta = useMemo(() => {
    const inicio = inicioSessao(sessaoAbertaEm);
    const vendasDinheiro = vendasDaSessao(sales, sessaoAbertaEm)
      .reduce((soma, v) => soma + (totalPorMetodo(v).dinheiro ?? 0), 0);
    return dinheiroDisponivel({
      fundo: fundoAtual,
      vendasDinheiro,
      movimentos: movimentosDaSessao(movimentosCaixa, inicio),
    });
  }, [sales, fundoAtual, sessaoAbertaEm, movimentosCaixa]);

  // Abrir/fechar a loja direto do topo. Otimista: vira na hora e reverte se
  // o Supabase recusar. Só a gerência com a permissão de produtos mexe.
  // C11 (Rodada 197): grava SÓ `aberto`. A cópia desta tela foi lida na
  // montagem e não sabe o que a aba Entrega ou outro aparelho salvou depois;
  // gravar a linha inteira dela devolvia a taxa antiga ao banco.
  const alternarAberto = useCallback(async () => {
    if (!podeAbrirFechar || salvandoAberto || !configDelivery) return;
    if (!tenant?.id) return aviso("Estabelecimento não identificado.", "err");
    const anterior = configDelivery;
    const aberto = !configDelivery.aberto;
    setConfigDelivery({ ...configDelivery, aberto });
    setSalvandoAberto(true);
    const { data, error } = await atualizarConfigDelivery(tenant.id, { aberto });
    setSalvandoAberto(false);
    if (error) {
      setConfigDelivery(anterior);
      return aviso("Não foi possível mudar o status da loja.", "err");
    }
    setConfigDelivery(data || { ...anterior, aberto });
    logAction(currentUser?.username, "delivery:config", {
      msg: aberto ? "Delivery aberto" : "Delivery fechado",
      name: currentUser?.name,
      role: currentUser?.role,
    });
    aviso(aberto ? "Delivery aberto." : "Delivery fechado.", "ok");
    configGravada();
  }, [podeAbrirFechar, salvandoAberto, configDelivery, tenant, currentUser, aviso, configGravada]);

  // ── Reconciliação da abertura automática (config_delivery.horario) ──
  // Sem cron no servidor (fase de custo zero): enquanto o agendamento
  // governa (horario.auto), é o app do operador aberto que mantém o flag
  // `aberto` casado com o horário. Roda ao montar e a cada 30s. Ref evita
  // reiniciar o intervalo a cada re-render (só depende de auto ligar/desligar).
  const configRef = useRef(configDelivery);
  useEffect(() => { configRef.current = configDelivery; }, [configDelivery]);

  // Quem foi desligado com o painel aberto é recusado pelo banco (20270502): sem insistir a
  // cada volta. Tenta de novo bem depois, por quem acabou de virar gerente e ainda está com o
  // acesso de antes, que se renova sozinho.
  const recusadoEmRef = useRef(0);
  const reconciliarAuto = useCallback(async () => {
    const cfg = configRef.current;
    if (Date.now() - recusadoEmRef.current < ESPERA_DEPOIS_DA_RECUSA_MS || !isAdmin || !tenant?.id || !cfg?.horario?.auto) return;
    if (!ajusteAutomaticoAbertura(cfg, new Date()).mudar && !soODiaMarcadoFecha(cfg)) return;
    // Revisão do C11 (Rodada 197): a cópia é da montagem, e o horário pode ter
    // sido mudado no celular ou em Configurações depois disso. Decidir por ela
    // gravava `aberto` com o automático já desligado no banco, e esse `aberto`
    // manual abria a loja sem ninguém para fechar. Na virada, relê a linha e
    // decide de novo por ela: uma leitura só quando há algo a mudar.
    const lida = await carregarConfigDelivery();
    if (lida.error || !lida.data) return; // silencioso: tenta de novo no próximo tick
    const fresca = lida.data;
    setConfigDelivery(fresca);
    if (!fresca.horario?.auto) return;
    const { mudar, aberto } = ajusteAutomaticoAbertura(fresca, new Date());
    if (!mudar) return;
    // C11 (Rodada 197): só `aberto`, pelo mesmo motivo do botão do topo. Com
    // a linha inteira, cada virada de horário regravava a cópia da montagem
    // por cima do que a aba Entrega, o celular ou Configurações salvaram.
    const { data, error } = await atualizarConfigDelivery(tenant.id, { aberto });
    recusadoEmRef.current = error?.code === "42501" ? Date.now() : 0;
    if (error) return; // silencioso: tenta de novo no próximo tick
    setConfigDelivery(data || { ...fresca, aberto });
    logAction(currentUser?.username, "delivery:auto", {
      msg: aberto ? "Delivery aberto automaticamente pelo horário" : "Delivery fechado automaticamente pelo horário",
      name: currentUser?.name,
      role: currentUser?.role,
    });
    aviso(aberto ? "Delivery aberto automaticamente pelo horário." : "Delivery fechado automaticamente pelo horário.", "info");
  }, [isAdmin, tenant, currentUser, aviso]);

  useEffect(() => {
    if (!isAdmin || !tenant?.id) return;
    reconciliarAuto(); // imediato ao montar / ao ligar o agendamento
    const t = setInterval(reconciliarAuto, 30000);
    return () => clearInterval(t);
  }, [isAdmin, tenant?.id, configDelivery?.horario?.auto, reconciliarAuto]);

  return (
    <div className="delivery-view">
      {/* Cabeçalho */}
      <div className="delivery-view__header">
        <div>
          <div className="delivery-view__titulo">
            <LuBike size={20} color={varColor(C.accent)} /> Delivery
          </div>
          <div className={`delivery-view__sub${semConfig ? " delivery-view__sub--fora-do-ar" : ""}`}>
            {textoNoSite}
          </div>
        </div>
        <div className="delivery-view__header-acoes">
          {/* Prévia clicável: abre o MESMO cardápio que o cliente final vê
              (rota pública /cardapio, por slug), em nova aba. Padrão "ver
              minha loja" — o dono confere na hora o resultado do cadastro.

              O `?loja=` NÃO é enfeite: sem subdomínio no ar (o domínio ainda
              não foi comprado), a vitrine resolveria o slug pelo fallback e
              mostraria a loja de OUTRO estabelecimento. Com subdomínio, ele
              ganha da query — ver `slugDaVitrine`. */}
          <button
            type="button"
            className="delivery-view__ver-cardapio"
            onClick={() => window.open(urlDaPrevia, "_blank", "noopener,noreferrer")}
            title="Abre, em uma nova aba, o cardápio exatamente como o cliente vê."
          >
            <LuExternalLink size={14} />
            Ver cardápio do cliente
          </button>

          <span
            className={`delivery-view__modo-tag delivery-view__modo-tag--${ehAddon ? "addon" : "standalone"}`}
            title={
              ehAddon
                ? "Seu plano tem PDV: o delivery usa o mesmo cardápio do sistema."
                : "Plano só de delivery: este é o seu cadastro de produtos."
            }
          >
            {ehAddon ? <LuStore size={13} /> : <LuTruck size={13} />}
            {ehAddon ? "Integrado ao PDV" : "Delivery independente"}
          </span>

          {podeAbrirFechar && configDelivery && (
            configDelivery.horario?.auto ? (
              // Agendamento no comando: badge de leitura (não brigar com a
              // reconciliação). Para ajustar, o dono vai em Configurações › Delivery.
              <span
                className={`delivery-view__auto-badge delivery-view__auto-badge--${
                  configDelivery.aberto ? "aberta" : "fechada"
                }`}
                title={
                  resumoHorario(configDelivery.horario)
                    ? `Abertura automática: ${resumoHorario(configDelivery.horario)}. Ajuste em Configurações › Delivery.`
                    : "Abertura automática ligada. Ajuste em Configurações › Delivery."
                }
              >
                <LuClock size={14} />
                {rotuloDaAberturaAutomatica(configDelivery)}
              </span>
            ) : (
              <button
                type="button"
                onClick={alternarAberto}
                disabled={salvandoAberto}
                className={`delivery-view__toggle-loja delivery-view__toggle-loja--${
                  configDelivery.aberto ? "aberta" : "fechada"
                }`}
                title={
                  configDelivery.aberto
                    ? "A loja está aceitando pedidos. Clique para fechar."
                    : "A loja não está aceitando pedidos. Clique para abrir."
                }
              >
                {configDelivery.aberto ? <LuPowerOff size={14} /> : <LuPower size={14} />}
                {salvandoAberto
                  ? "Salvando…"
                  : configDelivery.aberto
                    ? "Fechar delivery"
                    : "Abrir delivery"}
              </button>
            )
          )}
        </div>
      </div>

      {/* Abas */}
      <div className="delivery-view__abas">
        {abasVisiveis.map((a) => {
          const ativo = aba === a.id;
          return (
            <button
              key={a.id}
              onClick={() => setAba(a.id)}
              className={`delivery-view__aba${ativo ? " delivery-view__aba--ativa" : ""}`}
            >
              {a.label}
            </button>
          );
        })}
      </div>

      <div className="delivery-view__area">
        {erro && (
          <div className="delivery-view__aviso delivery-view__aviso--erro delivery-view__aviso--espacado">
            <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}
          </div>
        )}

        {aba === "pedidos" && (
          <AbaPedidos
            ehAddon={ehAddon}
            aviso={aviso}
            entregadores={entregadores}
          />
        )}

        {aba === "fechamento" && <AbaFechamento aviso={aviso} />}

        {aba === "cardapio" && (
          <AbaCardapio
            isAdmin={isAdmin}
            ehAddon={ehAddon}
            carregando={carregando}
            itens={itensCardapio}
            faltamImportar={faltamImportar}
            products={products}
            linhas={linhas}
            vitrine={vitrine}
            recarregarVitrine={recarregarVitrine}
            tenant={tenant}
            addProduct={addProduct}
            updateProduct={updateProduct}
            recarregarProdutos={recarregarProdutos}
            currentUser={currentUser}
            aviso={aviso}
            recarregar={carregarLinhas}
          />
        )}

        {aba === "complementos" && (
          <AbaComplementos isAdmin={isAdmin} itens={itensCardapio} products={products} aviso={aviso} />
        )}

        {aba === "entregadores" && (
          <AbaEntregadores
            isAdmin={isAdmin}
            entregadores={entregadores}
            recarregar={carregarEntregadores}
            aviso={aviso}
            currentUser={currentUser}
            caixaAberto={caixaAberto}
            dinheiroNaGaveta={dinheiroNaGaveta}
            registrarMovimentoCaixa={registrarMovimentoCaixa}
          />
        )}

        {aba === "entrega" && (
          <AbaEntrega isAdmin={isAdmin} tenant={tenant} currentUser={currentUser} aviso={aviso} onSalvou={configGravada} />
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
// ABA 0 — Pedidos (operação: acompanha e toca o pedido até a entrega)
// ════════════════════════════════════════════════════════════════
//
// Superfície de OPERAÇÃO do delivery. O pedido que o cliente enviou pela
// vitrine já foi gravado (RPC criar_pedido_delivery) em `delivery_pedidos`
// e espelhado em `pending`. Aqui o operador ACOMPANHA e AVANÇA o status
// (recebido → em preparo → saiu → entregue) até a entrega.
//
// Dinheiro: esta aba só mexe no CICLO DE VIDA (delivery_pedidos.status).
// Nunca cria venda — no addon a venda é fechada na frente de caixa (a
// comanda "Delivery NNN" nasce em `pending`); relatórios leem `sales`.
// Sem contagem dupla. No standalone, `delivery_pedidos` é o registro.
//

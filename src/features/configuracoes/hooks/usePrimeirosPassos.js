import { useEffect, useState } from "react";
import { useSessao, useOffline, useConfig, useCatalogo, useCaixa } from "@/context/AppContext";
import { existeAlgumaVenda } from "@/features/caixa/dados/vendas";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import { listarProdutosDoGuia, sessaoEhDoEstabelecimento } from "@/features/configuracoes/dados/primeirosPassos";
import { caixaEstaAberto, montarPrimeirosPassos, situacaoDaConferencia, temProdutoParaVender } from "@/features/configuracoes/regras/primeirosPassos";
import { vePendencias } from "@/features/configuracoes/regras/pendencias";
import { useLS } from "@/utils/hooks";
import { lerCargoDoTokenLocal } from "@/utils/session";

/** Quanto tempo os parabéns ficam na tela depois de aparecer. */
const PARABENS_MS = 20 * 1000;

/** Quanto a Frente de Caixa espera para saber se o caixa está aberto. Quem já vende não pode ficar preso nisso. */
const DUVIDA_DO_CAIXA_MS = 4 * 1000;

// O estabelecimento em que esta página já conferiu que não há venda. Vive fora
// do gancho porque o guia aparece em duas telas: sem isto, ele piscaria a cada
// volta para a Frente de Caixa enquanto o banco responde de novo, e a primeira
// venda feita numa tela não daria os parabéns na outra.
let ultimaConferencia = null;

/** Pergunta ao banco. Qualquer coisa que não seja uma resposta clara é "falhou". */
async function conferir(tenantId) {
  try {
    if (!(await sessaoEhDoEstabelecimento(tenantId))) return { tenantId, estado: "falhou" };
    const venda = await existeAlgumaVenda();
    if (typeof venda.data !== "boolean") return { tenantId, estado: "falhou" };
    if (venda.data) return { tenantId, estado: "com-venda" };
    // Com a mensalidade bloqueada ou cancelada o banco esconde as vendas sem dar
    // erro. O status que a tela tem pode ser o calculado no navegador, quando a
    // confirmação da abertura falhou: o "não há venda" só vale se o banco disser
    // que está mostrando as linhas.
    const mensalidade = await assinaturaAtivaNoBanco();
    if (mensalidade.data !== true) return { tenantId, estado: "falhou" };
    const cardapio = await listarProdutosDoGuia();
    if (cardapio.error || !Array.isArray(cardapio.data)) return { tenantId, estado: "falhou" };
    return { tenantId, estado: "sem-venda", produtos: cardapio.data };
  } catch {
    return { tenantId, estado: "falhou" };
  }
}

/**
 * Os Primeiros passos do estabelecimento novo, para o administrador e o
 * gerente, na Frente de Caixa e no Dashboard (rodada 234). Restaurante que já
 * tem venda na tela não paga nem uma leitura.
 *
 * `verificando` é o tempo em que ainda não se sabe se o guia aparece: quem
 * divide o lugar com ele (o quadro Falta configurar) espera, para um não
 * aparecer e ser trocado pelo outro.
 */
export function usePrimeirosPassos() {
  const { currentUser, users, loading, tenant, assinatura } = useSessao();
  const { pendenciasDaSessao, vendasGuardadas } = useOffline();
  const { configLidaDe, modoPdv, modoPdvConfirmado, setModoPdv, equipePulada, pularEquipe, caixaNuncaAberto } = useConfig();
  const { products } = useCatalogo();
  const { sales, caixaAberto: caixaNaTela, sessaoAbertaEm } = useCaixa();
  const caixaAberto = caixaEstaAberto({ caixaAberto: caixaNaTela, caixaNuncaAberto, sessaoAbertaEm });
  const tenantId = tenant?.id ?? null;

  const [conferencia, setConferencia] = useState(ultimaConferencia);
  const daqui = tenantId && conferencia?.tenantId === tenantId ? conferencia : null;
  const semVendaNaConferencia = daqui?.estado === "sem-venda";

  const situacao = situacaoDaConferencia({
    carregando: loading, currentUser, users, cargoDoLogin: lerCargoDoTokenLocal(tenantId), tenantId, configLidaDe,
    assinatura, vendas: sales,
    esperandoEnvio: pendenciasDaSessao > 0 || vendasGuardadas?.length > 0,
    jaConferido: semVendaNaConferencia,
  });

  useEffect(() => {
    if (situacao !== "pode") return undefined;
    let ativo = true;
    conferir(tenantId).then((resposta) => {
      if (!ativo) return;
      setConferencia((anterior) => {
        // Falhar ao conferir de novo não desmente o que o banco já respondeu:
        // venda feita de lá para cá chega à lista do caixa.
        const jaSabia = anterior?.tenantId === tenantId && anterior.estado === "sem-venda";
        return resposta.estado === "falhou" && jaSabia ? anterior : resposta;
      });
      if (resposta.estado === "sem-venda") ultimaConferencia = resposta;
      if (resposta.estado === "com-venda") ultimaConferencia = null;
    });
    return () => { ativo = false; };
  }, [situacao, tenantId]);

  // Enquanto há produto na tela, é ela que vale; sem nenhum, vale o que o banco disse.
  const produtos = temProdutoParaVender(products, tenantId) ? products : daqui?.produtos;
  const guia = montarPrimeirosPassos({
    situacao, temVenda: daqui ? { "sem-venda": false, "com-venda": true }[daqui.estado] ?? null : null,
    tenantId, currentUser, users, produtos, modoConfirmado: modoPdvConfirmado, modoPdv, equipePulada, caixaAberto,
  });

  const verificando = situacao === "aguarde" || (situacao === "pode" && !daqui);

  // ── O caixa em dúvida ────────────────────────────────────────────
  // O único caso que a abertura não decide, no computador e no celular: a leitura
  // das vendas falhou e o banco nunca viu o caixa aberto. Pode ser um
  // estabelecimento novo ou um que já vende assim. Enquanto a conferência
  // responde, a tela espera um pouco, sem afirmar nenhum dos dois.
  const emDuvida = verificando && !!caixaNaTela && !caixaAberto;
  const [duvidaVenceu, setDuvidaVenceu] = useState(false);
  useEffect(() => {
    if (!emDuvida) return undefined;
    const t = setTimeout(() => setDuvidaVenceu(true), DUVIDA_DO_CAIXA_MS);
    return () => clearTimeout(t);
  }, [emDuvida]);

  // ── Recolher: neste aparelho e para este estabelecimento ─────────
  const [recolhidoEm, setRecolhidoEm] = useLS("gm:primeiros-passos:recolhido", null);
  const recolhido = tenantId !== null && recolhidoEm === tenantId;

  // ── A primeira venda ─────────────────────────────────────────────
  // Parabéns só para quem vê o guia, e só quando a venda chegou depois de o
  // banco ter dito que não havia nenhuma.
  const [parabens, setParabens] = useState("esperando"); // esperando | na-tela | vistos
  const mostraParabens = !loading && vePendencias(currentUser?.role) && semVendaNaConferencia && sales?.length > 0 && parabens !== "vistos";
  const aoMostrarParabens = () => { ultimaConferencia = null; setParabens("na-tela"); };
  const fecharParabens = () => { ultimaConferencia = null; setParabens("vistos"); };
  useEffect(() => {
    if (parabens !== "na-tela") return undefined;
    const t = setTimeout(() => setParabens("vistos"), PARABENS_MS);
    return () => clearTimeout(t);
  }, [parabens]);

  return {
    ...guia,
    verificando,
    caixaAberto,
    // Quem vê o guia abre o caixa por ele, inclusive o que nunca foi aberto. Quem
    // já vende não passa por aqui.
    caixaPorAbrir: guia.mostra && !caixaAberto,
    conferindoCaixa: emDuvida && !duvidaVenceu,
    recolhido,
    alternarRecolhido: () => setRecolhidoEm(recolhido ? null : tenantId),
    confirmarAtendimento: setModoPdv,
    pularEquipe,
    parabens: mostraParabens,
    aoMostrarParabens,
    fecharParabens,
  };
}

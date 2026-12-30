import { useNavigate, useLocation } from "react-router-dom";
import { useMemo, useState } from "react";
import { useSessao, useConfig, useComandas, useCaixa } from "@/context/AppContext";
import { verificarSenhaDoRelatorio } from "@/features/sessao/dados/adminAuth";
import { logAction } from "@/features/auditoria/dados/logger";
import { liberarRelatorio } from "@/routes/liberacaoDoRelatorio";
import { PERMISSOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import { getSizes } from "@/constants/sizes";
import { useResponsive } from "@/utils/hooks";
import MODULOS from "@/constants/modulos";
import {
  avisosDoCancelamento, RECUSAS_DA_SENHA_NO_CANCELAMENTO, SENHA_RECUSADA_NO_CANCELAMENTO,
  CODIGO_VENDA_JA_CANCELADA, CODIGO_MENSALIDADE_ATRASADA,
} from "@/features/caixa/regras/avisosDoCancelamento";
import { CARGOS_MOVIMENTO_CAIXA } from "@/components/desktop/sidebar/apoio";
import { comandasDoSalao } from "@/features/delivery/dados/deliveryPedidos";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { abreOsManuais } from "@/features/manuais/regras/cargosDoManual";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { formatarReais } from "@/lib/dinheiro";

/**
 * A frase da janela "Venda cancelada" quando nada ficou pendente (rodada 293,
 * g23): qual venda, pelo nome que a lista mostra (a comanda, ou o número do
 * pedido na venda do delivery), o valor, e o que a janela de confirmar
 * prometeu. Sem "da" nem "do" na frente do nome, que pode ser qualquer um.
 */
function fraseDaVendaCancelada(venda) {
  const nome = fmtComanda(venda?.comanda) || `#${String(venda?.id ?? "").slice(-6).toUpperCase()}`;
  return `${nome}, ${formatarReais(Number(venda?.total ?? 0))}. A venda saiu do saldo do dia, dos relatórios e do financeiro.`;
}

// Estado e ações da barra lateral do computador: navegação por permissão, relatório do
// caixa com senha, comandas fechadas, cancelamento de venda fechada e convite a upgrade.
export function useSidebar({ caixaAberto, onFechamento, onAbertura, onMovimentoCaixa, onLogout, onBackToChoice, onClose }) {
  const { currentUser, moduloHabilitado } = useSessao();
  const { metodosCustom } = useConfig();
  const { pending } = useComandas();
  const { sales, sessaoAbertaEm, cancelarVendaFechada } = useCaixa();
  // Rótulos de método configurados pelo tenant (white-label, decisão 017).
  const customLabels = useMemo(
    () => Object.fromEntries((metodosCustom ?? []).map(m => [m.id, m.label])),
    [metodosCustom]
  );
  const [upgradeInfo, setUpgradeInfo] = useState(null); // { label } — módulo bloqueado pelo plano atual
  const { width } = useResponsive();
  const sz = getSizes(width);
  const podeMovimentarCaixa = CARGOS_MOVIMENTO_CAIXA.includes(currentUser?.role);
  // Só as comandas do salão (rodada 293, g5), como a Frente de Caixa e o Saldo
  // do dia: o espelho do pedido do delivery em `pending` é da cozinha e da
  // impressora, não é comanda a fechar. Contado aqui, ele dizia "3 comandas em
  // aberto" e travava o Fechar Caixa enquanto o PDV mostrava 0.
  const abertas  = comandasDoSalao(pending).filter(o => o.status !== "closed");
  // Leva 15.3 — vendas canceladas saem da lista (ficam só na trilha de auditoria)
  const naoCanceladas = sales.filter(s => s && !s.cancelada);
  const fechadas = sessaoAbertaEm
    ? naoCanceladas.filter(s => new Date(s.at) >= new Date(sessaoAbertaEm))
    : naoCanceladas;

  const [showFechadas,    setShowFechadas]   = useState(false);
  const [fechadaDetalhe, setFechadaDetalhe] = useState(null);

  // Leva 15.3 — cancelamento de venda fechada (motivo + senha de gerente/admin)
  const [cancelVenda,     setCancelVenda]     = useState(null);
  const [cancelMotivo,    setCancelMotivo]    = useState("");
  const [cancelSenha,     setCancelSenha]     = useState("");
  // Texto, não booleano: a verificação sabe distinguir "senha errada" de
  // "não deu para verificar agora" (rate-limit, sem rede) e a tela mostra qual.
  const [cancelSenhaErro, setCancelSenhaErro] = useState("");
  const [cancelErro,      setCancelErro]      = useState("");
  // R-07 e varredura de 2026-12-16 (item 4): o que ficou pendente depois do
  // cancelamento (nota a cancelar ou a conferir, fiado, estoque). Com algum
  // aviso, a janela fica aberta até o "Entendi".
  const [avisosCancelada, setAvisosCancelada] = useState([]);
  // Rodada 293 (g23): sem pendência, a janela só voltava à lista, calada. Agora
  // ela diz "Venda cancelada", com qual venda e o que mudou, até o Entendi.
  const [vendaCanceladaOk, setVendaCanceladaOk] = useState("");
  const [cancelando,      setCancelando]      = useState(false);

  const abrirCancelamento = () => {
    setCancelVenda(fechadaDetalhe);
    setCancelMotivo(""); setCancelSenha(""); setCancelSenhaErro(""); setCancelErro(""); setAvisosCancelada([]); setVendaCanceladaOk("");
  };

  const confirmarCancelamento = async () => {
    if (cancelando || !cancelMotivo.trim() || !cancelSenha.trim()) return;
    setCancelando(true); setCancelErro(""); setCancelSenhaErro("");
    try {
      // TD035 (rodada 205): a senha vai junto e é conferida no banco, no mesmo
      // passo do cancelamento. A recusa da senha aparece no campo da senha.
      const retorno = await cancelarVendaFechada(cancelVenda.id, cancelMotivo.trim(), cancelSenha);
      const { error } = retorno;
      // Quem não abre o Estoque (o cargo Caixa) recebe "anote e mostre ao
      // gerente" no lugar de "dê entrada no Estoque". Sem o Estoque no plano
      // ninguém abre a tela, e os avisos do estoque não aparecem.
      const quem = {
        podeAbrirEstoque: !!currentUser?.permissions?.estoque,
        estoqueNoPlano: moduloHabilitado?.(MODULOS.ESTOQUE) ?? true,
      };
      if (RECUSAS_DA_SENHA_NO_CANCELAMENTO.includes(error?.code)) {
        setCancelSenhaErro(error.message || SENHA_RECUSADA_NO_CANCELAMENTO);
        return;
      }
      // A venda já estava cancelada (a resposta se perdeu, ou outro aparelho
      // cancelou antes): não é erro. A janela "Venda cancelada" diz isso e o
      // que conferir, em vez de pedir para tentar de novo para sempre.
      if (error?.code === CODIGO_VENDA_JA_CANCELADA) { setAvisosCancelada(avisosDoCancelamento(retorno, quem)); return; }
      if (error) {
        setCancelErro(error.code === CODIGO_MENSALIDADE_ATRASADA ? error.message : "Não foi possível cancelar a venda. Tente novamente.");
        return;
      }
      const avisos = avisosDoCancelamento(retorno, quem);
      if (avisos.length) { setAvisosCancelada(avisos); return; }
      setVendaCanceladaOk(fraseDaVendaCancelada(cancelVenda));
    } finally { setCancelando(false); }
  };

  // Cadeado do Relatório, para quem tem a Frente de Caixa e não tem Relatórios
  // (o Caixa de fábrica). Rodada 280 (TD068): a senha só navegava e a rota
  // devolvia a pessoa. Agora, conferida pelo banco a senha de um gerente ou
  // administrador ativo, o Relatório fica liberado para esta pessoa nesta visita
  // (RotaDoRelatorio), e o Histórico de ações anota quem liberou. Rodada 312
  // (decisão do dono, 2026-12-26): quem libera tem também a permissão
  // Relatórios no cadastro (verificar_senha_relatorio, 20270425).
  const [showAuthRel, setShowAuthRel] = useState(false);
  const [authUser,    setAuthUser]    = useState("");
  const [authPass,    setAuthPass]    = useState("");
  const [authError,   setAuthError]   = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const openAuthRel = () => { setAuthUser(""); setAuthPass(""); setAuthError(""); setShowAuthRel(true); };
  // Fechar sem conferir (Cancelar ou toque fora) também apaga o usuário e a
  // senha do gerente, para não ficarem na memória da tela (integração das
  // rodadas 280 e 281, menor da revisão do ajuste 2).
  const fecharAuthRel = () => { setAuthUser(""); setAuthPass(""); setAuthError(""); setShowAuthRel(false); };

  const handleAuthRelatorio = async () => {
    if (authLoading) return;
    // A mesma regra do botão travado: o Enter no campo de senha vazio, depois de
    // uma recusa, não manda nada ao banco.
    if (!authUser.trim() || !authPass) return;
    // Ajuste 2 da revisão da rodada 280 (segurança A-02): sem Relatórios no
    // plano, a rota mostra o convite do plano, e a senha do gerente seria gasta
    // à toa, com o Histórico de ações anotando uma abertura que não houve. O
    // menu já mostra o convite no lugar do cadeado; isto cobre a janela que
    // ficou aberta. A senha nem é conferida.
    if (!moduloHabilitado?.(MODULOS.RELATORIOS)) {
      setAuthUser(""); setAuthPass(""); setShowAuthRel(false);
      setUpgradeInfo({ label: "Relatório" });
      return;
    }
    const username = authUser.trim().toLowerCase();
    const senha = authPass;
    // O usuário e a senha do gerente não ficam na memória da tela depois da
    // conferência, com ou sem acerto (ajuste 2, segurança B-1).
    setAuthUser(""); setAuthPass("");
    // Ajuste 1 da revisão da rodada 280: o Gerente com Relatórios desligado tem
    // a Frente de Caixa e vê o cadeado, e o banco aceita a senha dele (é gerente
    // ativo). A senha é de outra pessoa, ou a escolha do administrador em
    // Permissões por cargo não valeria nada para o Relatório. Recusa antes de
    // conferir a senha: nada é liberado nem anotado. Ajuste 2 (segurança A-03):
    // a frase serve também ao Caixa que digita o próprio login.
    if (username && username === String(currentUser?.username ?? "").trim().toLowerCase()) {
      setAuthError("Este é o seu usuário. Um gerente ou o administrador com a permissão Relatórios digita o usuário e a senha dele.");
      return;
    }
    setAuthLoading(true);
    try {
      const { ok, semPermissao, erro } = await verificarSenhaDoRelatorio(username, senha);
      if (!ok) {
        // A senha certa de quem não tem Relatórios: "senha incorreta" faria a
        // pessoa digitar de novo a senha certa. O aviso do banco (muitas
        // tentativas, sem internet) vem antes, porque é ele que diz o que fazer.
        setAuthError(erro || (semPermissao
          ? "Esta pessoa não tem a permissão Relatórios. Peça a quem tem, ou ao administrador."
          : "Usuário, senha ou permissão incorretos."));
        // Os campos foram apagados: a próxima ação é digitar o usuário de novo.
        document.getElementById("auth-rel-user")?.focus();
        return;
      }
      // Já dentro do Relatório, a visita está liberada: uma liberação nova
      // ficaria sobrando e abriria a próxima visita sem senha.
      if (location.pathname !== "/app/relatorio") {
        liberarRelatorio(currentUser?.id);
        logAction(currentUser?.username, "relatorio:liberado", {
          msg: `Relatório aberto com a senha de ${username}`, autorizado_por: username, name: currentUser?.name, role: currentUser?.role,
        });
      }
      setShowAuthRel(false);
      navigate("/app/relatorio");
      onClose?.();
    } finally {
      setAuthLoading(false);
    }
  };

  const temRelatorio = !!currentUser?.permissions?.relatorio;
  const relatorioVisivel = temRelatorio || !!currentUser?.permissions?.pdv;

  const allItems = [
    { to: "/app/dashboard", label: "Painel",            perm: "relatorio", modulo: MODULOS.RELATORIOS },
    { to: "/app/pdv",       label: "Frente de Caixa",  perm: "pdv",      badge: abertas.length || null, modulo: MODULOS.PDV },
    // Cozinha removida do menu a pedido do dono (rota /app/cozinha segue no
    // router; para voltar, recolocar o item aqui).
    { to: "/app/clientes",  label: "Clientes",          perm: "clientes", modulo: MODULOS.CLIENTES },
    { to: "/app/produtos",  label: "Cadastro Produtos", perm: "produtos", modulo: MODULOS.CARDAPIO },
    { to: "/app/estoque",   label: "Estoque",           perm: "estoque",  modulo: MODULOS.ESTOQUE },
    // O Delivery segue a regra única do delivery (quem vê os pedidos ou
    // configura), e não a permissão de produtos: o caixa de fábrica não achava
    // a tela no menu. O plano fica de fora daqui, para o item fora do plano
    // aparecer bloqueado como os outros (integração da rodada 291).
    { to: "/app/delivery",  label: "Delivery",          visivel: acessoAoDelivery(currentUser, true).abrirTela, modulo: MODULOS.DELIVERY },
    { to: "/app/relatorio", label: "Relatório",         perm: "relatorio", extra: relatorioVisivel, modulo: MODULOS.RELATORIOS },
  ].filter(item => item.visivel ?? (currentUser?.permissions?.[item.perm] || item.extra));

  // Financeiro, Notas Fiscais e Config. Fiscal saíram daqui: agora vivem dentro
  // da Área Admin (a sidebar estava lotada). Ver AdminView (SECOES com `to`).
  // Rodada 280: a Gestão aparece para quem tem a permissão de alguma seção dela
  // (o Gerente chega ao Financeiro e às Notas Emitidas), como a rota /app/admin.
  const bottomItems = [
    { to: "/app/admin",         label: "Gestão",        perms: PERMISSOES_DA_GESTAO },
    { to: "/app/configuracoes", label: "Configurações", perms: ["configuracoes"] },
  ].filter(item => item.perms.some(p => currentUser?.permissions?.[p]));

  // Rodada 341: os Manuais, no pé do menu, são de toda a equipe.
  const manuaisVisivel = abreOsManuais(currentUser, moduloHabilitado);

  // Fase 2 (ADR-005) — gating por plano: item com permissão de papel OK mas
  // módulo fora do plano do tenant aparece bloqueado (convite a upgrade),
  // nunca escondido nem quebrado (princípio nº 1 — intuitividade).
  const bloqueadoPorPlano = (item) => !!item.modulo && !moduloHabilitado(item.modulo);

  const navigate  = useNavigate();
  const location  = useLocation();

  return {
    navigate, location,
    upgradeInfo, setUpgradeInfo, showFechadas, setShowFechadas, fechadaDetalhe,
    setFechadaDetalhe, cancelVenda, setCancelVenda, cancelMotivo, setCancelMotivo, cancelSenha,
    setCancelSenha, cancelSenhaErro, setCancelSenhaErro, cancelErro, setCancelErro, cancelando,
    avisosCancelada, vendaCanceladaOk,
    fecharAvisoNota: () => { setAvisosCancelada([]); setVendaCanceladaOk(""); setCancelVenda(null); setFechadaDetalhe(null); },
    setCancelando, showAuthRel, setShowAuthRel, authUser, setAuthUser, authPass, setAuthPass,
    authError, setAuthError, authLoading, setAuthLoading, currentUser, moduloHabilitado,
    metodosCustom, pending, sales, sessaoAbertaEm, cancelarVendaFechada, width, customLabels, sz,
    podeMovimentarCaixa, abertas, naoCanceladas, fechadas, abrirCancelamento,
    confirmarCancelamento, openAuthRel, fecharAuthRel, handleAuthRelatorio, temRelatorio, relatorioVisivel,
    allItems, bottomItems, manuaisVisivel, bloqueadoPorPlano, caixaAberto, onFechamento, onAbertura,
    onMovimentoCaixa, onLogout, onBackToChoice, onClose,
  };
}

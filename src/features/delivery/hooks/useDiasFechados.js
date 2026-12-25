import { useCallback, useEffect, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { hojeLocalISO } from "@/utils/datas";
import { mudarDiasFechados } from "@/features/delivery/dados/admin";
import { listarPedidosAgendados } from "@/features/delivery/dados/deliveryPedidos";
import { fechaAgora, periodosPelaFrente, textoDoPeriodo } from "@/features/delivery/regras/diasFechados";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";

/** O que dizer quando a gravação não foi, sem afirmar o que não se sabe. */
function textoDaFalha(error) {
  if (error?.code === "leitura_sem_certeza") return `Não foi possível salvar. ${COMO_LER_DE_NOVO}`;
  // A única trava que um período de datas ainda encontra: sessenta na lista.
  if (error?.code === "23514") return "A lista está cheia. Tire um dia antes de marcar outro.";
  if (error?.code === "42703" || error?.code === "PGRST204") return "Esta opção fica disponível assim que a atualização do sistema terminar.";
  // Sem código, a resposta se perdeu no caminho, e o banco pode ter gravado. Tocar de
  // novo é seguro: o dia que já está marcado não é marcado duas vezes.
  if (!error?.code) return "A conexão falhou e não deu para confirmar se salvou. Confira a internet e toque de novo.";
  return "Não foi possível salvar. Nada mudou.";
}

/**
 * Os dias em que a loja não abre (rodada 311), para as Configurações do computador e do
 * celular. Cada toque grava na hora, separado do Salvar do horário.
 *
 * Os pedidos já agendados são lidos quando há dia marcado, e de novo depois de marcar:
 * a partir daí ninguém agenda mais para ele, então a conta é a que fica. A leitura
 * exige prova (listarPedidosAgendados): sem ela, a tela diz que não conferiu, e não que
 * não há pedido.
 *
 * @param {object} p
 * @param {object} p.config a linha de config_delivery que a tela leu
 * @param {(mudar: (config: object) => object) => void} p.onMudarConfig o setConfig da
 *   tela. Só entra o que é daqui: o horário que outro aparelho mudou não pode acender o
 *   Salvar desta tela
 */
export function useDiasFechados({ config, onMudarConfig }) {
  const { tenant, currentUser } = useSessao();
  const tenantId = tenant?.id;
  const [salvando, setSalvando] = useState(false);
  const [recado, setRecado] = useState(null);
  const [agendados, setAgendados] = useState({ pedidos: [], erro: false });

  const naTela = useRef(true);
  useEffect(() => {
    naTela.current = true;
    return () => { naTela.current = false; };
  }, []);

  const hoje = hojeLocalISO();
  const periodos = periodosPelaFrente(config?.dias_fechados, hoje);
  const temDias = periodos.length > 0;

  // Só a leitura mais nova vale: a de antes de marcar pode chegar depois da de agora.
  const leitura = useRef(0);
  const conferirPedidos = useCallback(async () => {
    const minha = ++leitura.current;
    const { data, error } = await listarPedidosAgendados(tenantId);
    if (!naTela.current || minha !== leitura.current) return;
    setAgendados((antes) => (error ? { ...antes, erro: true } : { pedidos: data, erro: false }));
  }, [tenantId]);
  useEffect(() => {
    if (temDias) conferirPedidos();
  }, [temDias, conferirPedidos]);

  const mudar = async (acao, periodo) => {
    if (salvando) return false;
    const texto = textoDoPeriodo(periodo, hoje);
    const fecha = acao === "marcar" && fechaAgora(config, periodo);
    setSalvando(true);
    setRecado(null);
    const { data, error, mudou } = await mudarDiasFechados(tenantId, { acao, periodo }, { temLinha: Boolean(config?.tenant_id) });
    if (mudou) {
      logAction(currentUser?.username, "delivery:config", {
        msg: acao === "marcar" ? `Dia sem abrir marcado: ${texto}` : `Dia sem abrir tirado: ${texto}`,
        name: currentUser?.name,
        role: currentUser?.role,
      });
    }
    if (!naTela.current) return !error;
    setSalvando(false);
    if (error) {
      setRecado({ tipo: "erro", texto: textoDaFalha(error) });
      return false;
    }
    if (data) onMudarConfig((c) => ({ ...c, tenant_id: data.tenant_id, dias_fechados: data.dias_fechados, aberto: data.aberto }));
    if (acao === "marcar") {
      setRecado({ tipo: "ok", texto: `Marcado: ${texto}.${fecha ? " O delivery está fechado agora." : ""}` });
      // O primeiro dia da lista já dispara a leitura (o efeito acima).
      if (temDias) conferirPedidos();
    } else {
      setRecado({ tipo: "ok", texto: mudou ? `Tirado da lista: ${texto}.` : "Esse dia já não estava na lista. Confira como ela ficou." });
    }
    return true;
  };

  return {
    hoje,
    periodos,
    salvando,
    recado,
    pedidos: agendados.pedidos,
    naoConferiu: temDias && agendados.erro,
    conferirPedidos,
    marcar: (periodo) => mudar("marcar", periodo),
    tirar: (periodo) => mudar("tirar", periodo),
  };
}

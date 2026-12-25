import { useCallback, useEffect, useRef, useState } from "react";
import { useOffline, useSessao } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { hojeLocalISO } from "@/utils/datas";
import { mudarDiasFechados } from "@/features/delivery/dados/admin";
import { listarPedidosAgendados } from "@/features/delivery/dados/deliveryPedidos";
import { comoFicouAgora, periodosPelaFrente, textoDoPeriodo } from "@/features/delivery/regras/diasFechados";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";

/** O que dizer quando a gravação não foi, sem afirmar o que não se sabe. */
function textoDaFalha(error) {
  if (error?.code === "leitura_sem_certeza") return `Não foi possível salvar. ${COMO_LER_DE_NOVO}`;
  // A única trava que um período de datas ainda encontra: sessenta na lista.
  if (error?.code === "23514") return "A lista está cheia. Tire um dia antes de marcar outro.";
  if (error?.code === "42703" || error?.code === "PGRST204") return "Esta opção fica disponível assim que a atualização do sistema terminar.";
  // O banco só deixa gravar quem é gerente ou administrador ativo agora (20270502).
  if (error?.code === "42501") return "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
  // Sem código, a resposta se perdeu no caminho, e o banco pode ter gravado. Tocar de
  // novo é seguro: o dia que já está marcado não é marcado duas vezes.
  if (!error?.code) return "A conexão falhou e não deu para confirmar se salvou. Confira a internet e toque de novo.";
  return "Não foi possível salvar. Nada mudou.";
}

/** O que dizer do delivery de agora depois de marcar, por comoFicouAgora. */
const SOBRE_AGORA = {
  "": "",
  fechado: " O delivery está fechado agora.",
  "aberto no manual": " O delivery continua aberto: ele está no controle manual, e quem fecha é você.",
};

/** Quanto o "Conferindo…" fica no botão, para o erro que volta na hora não parecer um botão morto. */
const TEMPO_DE_VER_MS = 600;

/**
 * Os dias em que a loja não abre (rodada 321), para as Configurações do computador e do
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
  const { aindaComQuemPediu } = useOffline();
  const tenantId = tenant?.id;
  const [salvando, setSalvando] = useState(false);
  const [recado, setRecado] = useState(null);
  const [agendados, setAgendados] = useState({ pedidos: [], estado: "conferindo", tentouDeNovo: false });
  // O horário que veio com a última gravação. O cartão decide por ele, e não pela cópia
  // de quando a tela abriu, até ela ler outro.
  const [doBanco, setDoBanco] = useState(null);
  const horario = doBanco && doBanco.noLugarDe === config?.horario ? doBanco.horario : config?.horario;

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
  const conferirPedidos = useCallback(async (deNovo = false) => {
    const minha = ++leitura.current;
    setAgendados((antes) => ({ ...antes, estado: "conferindo", tentouDeNovo: deNovo }));
    const [{ data, error }] = await Promise.all([
      listarPedidosAgendados(tenantId),
      deNovo ? new Promise((pronto) => { setTimeout(pronto, TEMPO_DE_VER_MS); }) : null,
    ]);
    if (!naTela.current || minha !== leitura.current) return;
    setAgendados((antes) => (error ? { ...antes, estado: "falhou" } : { pedidos: data, estado: "conferiu", tentouDeNovo: false }));
  }, [tenantId]);
  useEffect(() => {
    if (temDias) conferirPedidos();
  }, [temDias, conferirPedidos]);

  /** `onde` é o lugar do toque: "feriados", "data", ou a posição da linha na lista. */
  const mudar = async (acao, periodo, onde) => {
    if (salvando) return false;
    const texto = textoDoPeriodo(periodo, hoje);
    setSalvando(true);
    setRecado(null);
    const { data, error, mudou } = await mudarDiasFechados(tenantId, { acao, periodo }, { temLinha: Boolean(config?.tenant_id), aindaPode: aindaComQuemPediu });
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
      setRecado({ onde, tipo: "erro", texto: textoDaFalha(error) });
      return false;
    }
    if (data) {
      setDoBanco({ noLugarDe: config?.horario, horario: data.horario });
      onMudarConfig((c) => ({ ...c, tenant_id: data.tenant_id, dias_fechados: data.dias_fechados, aberto: data.aberto }));
    }
    if (acao === "marcar") {
      setRecado({ onde, tipo: "ok", texto: `Marcado: ${texto}.${SOBRE_AGORA[comoFicouAgora(data, periodo)]}`, periodo });
      // O primeiro dia da lista já dispara a leitura (o efeito acima).
      if (temDias) conferirPedidos();
      else setAgendados((antes) => ({ ...antes, estado: "conferindo", tentouDeNovo: false }));
    } else {
      setRecado({ onde, tipo: "ok", texto: mudou ? `Tirado da lista: ${texto}.` : "Esse dia já não estava na lista. Confira como ela ficou." });
    }
    return true;
  };

  return {
    hoje,
    config: { ...config, horario },
    periodos,
    salvando,
    recado,
    dispensarRecado: () => setRecado(null),
    pedidos: agendados.pedidos,
    conferencia: { estado: agendados.estado, tentouDeNovo: agendados.tentouDeNovo, onConferir: () => conferirPedidos(true) },
    marcar: (periodo, onde) => mudar("marcar", periodo, onde),
    tirar: (periodo, onde) => mudar("tirar", periodo, onde),
  };
}

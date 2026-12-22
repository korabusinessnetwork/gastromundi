import { useState } from "react";
import { useConfig, useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import MODULOS from "@/constants/modulos";
import { JARVAS_PARA, jarvasParaValido } from "@/features/jarvas/regras/quemUsaOJarvas";
import "./QuemUsaOJarvas.css";

/**
 * Quem pode usar o Jarvas neste estabelecimento (pedido do dono de
 * 2026-12-22, migration 20270227): toda a equipe, o padrão, ou só a gerência.
 *
 * Por que é intuitivo: são duas escolhas lado a lado, no mesmo desenho de
 * "Como é o atendimento", cada uma dizendo quem fica com o Jarvas; a marcada é
 * a que vale, e tocar na outra já salva. Só aparece no plano com o Jarvas, e
 * quem não pode mudar vê a escolha travada com o motivo, em vez de um clique
 * que falharia.
 */
const OPCOES = [
  {
    id: JARVAS_PARA.TODOS,
    nome: "Toda a equipe",
    ajuda: "Administrador, gerente, caixa e garçom perguntam ao Jarvas. Os avisos continuam só para a gerência.",
  },
  {
    id: JARVAS_PARA.GERENCIA,
    nome: "Só a gerência (administrador e gerente)",
    ajuda: "Caixa e garçom não veem o Jarvas.",
  },
];

export default function QuemUsaOJarvas() {
  const { currentUser, moduloHabilitado } = useSessao();
  const { jarvasPara, setJarvasPara } = useConfig();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  if (typeof moduloHabilitado !== "function" || moduloHabilitado(MODULOS.JARVAS) !== true) return null;

  const podeMudar = ehGerencia(currentUser);
  // null é "a configuração ainda não chegou": mostra o padrão, sem deixar mudar.
  const carregando = jarvasPara === null || jarvasPara === undefined;
  const atual = jarvasParaValido(jarvasPara);

  const escolher = async (opcao) => {
    if (!podeMudar || carregando || salvando || opcao === atual) return;
    setErro("");
    setSalvando(true);
    const resultado = await setJarvasPara(opcao);
    setSalvando(false);
    if (resultado?.error) setErro("Não deu para salvar a escolha agora. Tente de novo.");
  };

  return (
    <div className="geral-tab__card geral-tab__card--coluna">
      <div className="geral-tab__texto">
        <div className="geral-tab__titulo" id="geral-quem-usa-jarvas">Quem pode usar o Jarvas</div>
        <div className="geral-tab__ajuda">
          O Jarvas responde perguntas sobre o sistema e sobre o movimento do dia. Para tirar só uma pessoa, desligue a permissão Jarvas dela em Usuários.
        </div>
      </div>
      <div className="geral-tab__modos" role="radiogroup" aria-labelledby="geral-quem-usa-jarvas">
        {OPCOES.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={atual === o.id}
            disabled={!podeMudar || carregando || salvando}
            onClick={() => escolher(o.id)}
            className={`geral-tab__modo${atual === o.id ? " geral-tab__modo--ativo" : ""}`}
          >
            <span className="geral-tab__modo-nome">{o.nome}</span>
            <span className="geral-tab__modo-ajuda">{o.ajuda}</span>
          </button>
        ))}
      </div>
      {!podeMudar && (
        <div className="quem-usa-jarvas__nota">Só o administrador ou o gerente muda esta escolha.</div>
      )}
      {salvando && <div className="quem-usa-jarvas__nota" role="status">Salvando…</div>}
      {erro && <div className="quem-usa-jarvas__erro" role="alert">{erro}</div>}
    </div>
  );
}

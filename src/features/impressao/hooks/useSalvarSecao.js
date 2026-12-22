import { useState } from "react";

const TEMPO_DO_SALVO_MS = 2500;

/**
 * O Salvar de uma seção das telas de configuração da impressão: um de cada vez,
 * "Salvo" por um instante, e o aviso que fica quando a mudança não entra.
 *
 * @template R
 * @param {(...args: any[]) => Promise<R & ({config: object}|{mensagem: string})>} gravar
 */
export function useSalvarSecao(gravar) {
  const [salvando, setSalvando] = useState(false);
  // null | "salvo" | { mensagem, carregarDeNovo } (ver NaoSalvou.jsx)
  const [aviso, setAviso] = useState(null);

  const salvar = async (...args) => {
    if (salvando) return;
    setSalvando(true);
    setAviso(null);
    const resposta = await gravar(...args);
    setAviso(resposta.config ? "salvo" : resposta);
    setSalvando(false);
    setTimeout(() => setAviso((a) => (a === "salvo" ? null : a)), TEMPO_DO_SALVO_MS);
  };

  return { salvando, aviso, limparAviso: () => setAviso(null), salvar };
}

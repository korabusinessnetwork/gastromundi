import { useCallback, useEffect, useState } from "react";
import { listarCombosDelivery } from "@/features/delivery/dados/combosDelivery";

/**
 * Os combos do estabelecimento como o painel do delivery mostra: carrega ao
 * montar, recarrega sob pedido, e troca na memória os campos de um combo
 * que acabou de ser gravado (sem reler a lista inteira a cada clique).
 */
export function useCombosDelivery() {
  const [combos, setCombos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await listarCombosDelivery();
    setCombos(error ? [] : data);
    setErro(error ? "Não foi possível carregar os combos." : null);
    setCarregando(false);
  }, []);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  const aplicar = useCallback((id, campos) => {
    setCombos((prev) => prev.map((c) => (c.id === id ? { ...c, ...campos } : c)));
  }, []);

  return { combos, carregando, erro, recarregar, aplicar };
}

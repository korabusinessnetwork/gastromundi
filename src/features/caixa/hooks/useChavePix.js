import { useEffect, useState } from "react";
import { useSessao, useOffline } from "@/context/AppContext";
import { guardarCopiaDaChavePix, lerChavePix, lerCopiaDaChavePix } from "@/features/caixa/dados/chavePix";
import { isErroDeRede } from "@/lib/offline/rede";

/** Quanto a cobrança espera o banco antes de usar a chave guardada no aparelho. */
export const ESPERA_DA_CHAVE_MS = 3000;

// Os cargos que registram venda no banco, e por isso leem a chave (20270301).
const QUEM_RECEBE = ["admin", "gerente", "caixa"];

const CARREGANDO = { estado: "carregando", chave: null };
const INDISPONIVEL = { estado: "indisponivel", chave: null };

/**
 * A chave Pix do estabelecimento para a tela de cobrança.
 *
 * É lida do banco a cada cobrança (quando `ativo` liga), e não uma vez por
 * turno: a chave trocada pelo administrador vale já na próxima conta de todos
 * os aparelhos. A cópia do aparelho só entra quando a rede não responde.
 *
 * Estados: "carregando"; "pronta" (com `chave`); "sem_chave" (o banco disse que
 * não há nenhuma); "indisponivel" (não deu para saber: a cobrança segue como
 * era antes do QR Code).
 *
 * @param {{ ativo?: boolean }} [p]
 * @returns {{ estado: "carregando"|"pronta"|"sem_chave"|"indisponivel", chave: import("@/features/caixa/dados/chavePix").ChavePix|null }}
 */
export function useChavePix({ ativo = true } = {}) {
  const { tenant, currentUser } = useSessao();
  const { redeOnline } = useOffline();
  const tenantId = tenant?.id ?? null;
  const podeLer = QUEM_RECEBE.includes(currentUser?.role);
  const [leitura, setLeitura] = useState(CARREGANDO);

  useEffect(() => {
    if (!ativo) {
      setLeitura(CARREGANDO);
      return undefined;
    }
    if (!podeLer) {
      setLeitura(INDISPONIVEL);
      return undefined;
    }
    // O token do navegador é um só para todas as abas. Se outra aba entrou em
    // outro estabelecimento, a chave que chega é a dele, e não serve aqui.
    const desteEstabelecimento = (chave) => !tenantId || chave.tenant_id === tenantId;
    const daCopia = () => {
      const copia = lerCopiaDaChavePix();
      return copia && desteEstabelecimento(copia) ? { estado: "pronta", chave: copia } : null;
    };
    if (!redeOnline) {
      setLeitura(daCopia() ?? INDISPONIVEL);
      return undefined;
    }

    let vale = true;
    setLeitura(CARREGANDO);
    const espera = setTimeout(() => {
      const copia = daCopia();
      if (vale && copia) setLeitura(copia);
    }, ESPERA_DA_CHAVE_MS);
    lerChavePix().then(({ data, error }) => {
      clearTimeout(espera);
      if (!vale) return;
      if (error) {
        setLeitura((isErroDeRede(error) && daCopia()) || INDISPONIVEL);
      } else if (data && !desteEstabelecimento(data)) {
        setLeitura(INDISPONIVEL);
      } else {
        guardarCopiaDaChavePix(data);
        setLeitura(data ? { estado: "pronta", chave: data } : { estado: "sem_chave", chave: null });
      }
    });
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [ativo, podeLer, redeOnline, tenantId]);

  return leitura;
}

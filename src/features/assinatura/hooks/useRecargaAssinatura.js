import { useCallback, useEffect, useState } from "react";
import { situacaoDaRecarga, pagarRecarga, conferirRecarga, cancelarRenovacao, cancelarAssinatura } from "@/features/assinatura/dados/recarga";

/**
 * Estado da recarga da assinatura: o que o servidor diz (dias que restam,
 * cobrança em aberto, renovação automática) e as quatro ações da tela.
 */
export function useRecargaAssinatura() {
  const [situacao, setSituacao] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [campoErro, setCampoErro] = useState(null);

  const aplicar = useCallback((r) => {
    if (r.ok) {
      setSituacao(r);
      setErro("");
      setCampoErro(null);
    } else {
      setErro(r.erro);
      setCampoErro(r.campo ?? null);
    }
    return r;
  }, []);

  useEffect(() => {
    let ativo = true;
    situacaoDaRecarga().then((r) => {
      if (!ativo) return;
      aplicar(r);
      setCarregando(false);
    });
    return () => { ativo = false; };
  }, [aplicar]);

  const executar = useCallback(async (acao) => {
    setEnviando(true);
    try {
      return aplicar(await acao());
    } finally {
      setEnviando(false);
    }
  }, [aplicar]);

  return {
    situacao, carregando, enviando, erro, campoErro,
    pagar: (escolha) => executar(() => pagarRecarga(escolha)),
    conferir: () => executar(conferirRecarga),
    cancelarRenovacao: () => executar(cancelarRenovacao),
    cancelarAssinatura: () => executar(cancelarAssinatura),
    limparErro: () => { setErro(""); setCampoErro(null); },
  };
}

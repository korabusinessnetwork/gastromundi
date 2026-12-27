import { useEffect, useRef, useState } from "react";

const TEMPO_DO_SALVO_MS = 2500;

/**
 * O Salvar de uma seção das telas de configuração da impressão: um de cada vez,
 * "Salvo" por um instante, e o aviso que fica quando a mudança não entra.
 *
 * O temporizador que tira o "Salvo" é guardado e limpo quando a tela sai e
 * quando um Salvar novo começa (ajuste 3 da integração das rodadas 298 a 300):
 * solto, ele disparava depois da tela fechada (no teste, depois do fim do
 * ambiente, e o Vitest saía com erro), e o "Salvo" de um segundo Salvar sumia
 * pelo tempo do primeiro.
 *
 * A tela que sai durante o gravar (segundo ajuste da revisão da rodada 300): depois
 * do gravar, nada muda e nenhum temporizador nasce, porque ninguém o limparia.
 *
 * @template R
 * @param {(...args: any[]) => Promise<R & ({config: object}|{mensagem: string})>} gravar
 */
export function useSalvarSecao(gravar) {
  const [salvando, setSalvando] = useState(false);
  // null | "salvo" | { mensagem, carregarDeNovo } (ver NaoSalvou.jsx)
  const [aviso, setAviso] = useState(null);
  const temporizador = useRef(null);
  const montado = useRef(true);

  const pararTemporizador = () => {
    if (temporizador.current !== null) clearTimeout(temporizador.current);
    temporizador.current = null;
  };
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      pararTemporizador();
    };
  }, []);

  const salvar = async (...args) => {
    if (salvando) return;
    pararTemporizador();
    setSalvando(true);
    setAviso(null);
    const resposta = await gravar(...args);
    if (!montado.current) return;
    setAviso(resposta.config ? "salvo" : resposta);
    setSalvando(false);
    temporizador.current = setTimeout(() => {
      temporizador.current = null;
      setAviso((a) => (a === "salvo" ? null : a));
    }, TEMPO_DO_SALVO_MS);
  };

  return { salvando, aviso, limparAviso: () => setAviso(null), salvar };
}

import { useCallback, useEffect, useRef, useState } from "react";
import { abrirMesa, chamarDaMesa, lerSituacaoDaMesa } from "@/features/qrNaMesa/dados/mesaPublica";
import { liberadoEm, textoDaFalha, textoDoResultado } from "@/features/qrNaMesa/regras/mesaDoCliente";
import { isErroDeRede } from "@/lib/offline/rede";
import { useRepetirEnquantoVisivel } from "@/pages/delivery/useRepetirEnquantoVisivel";

// O visitante não abre canal ao vivo: consulta. Curto só enquanto alguém da mesa
// espera resposta; parado, só para quem chegou depois ver o que a mesa já pediu.
const ESPERANDO_MS = 15_000;
const PARADO_MS = 60_000;
const CARDAPIO_MS = 5 * 60_000;

/**
 * Estado da página da mesa. `fase`: "carregando", "pronta", "invalido" (QR Code que não
 * vale), "sem-internet" ou "falhou".
 */
export function useMesaPublica(codigo) {
  const [fase, setFase] = useState("carregando");
  const [pagina, setPagina] = useState(null);
  const [situacao, setSituacao] = useState(null);
  const [libera, setLibera] = useState({});
  const [chamando, setChamando] = useState(null);
  const [aviso, setAviso] = useState("");
  // Cada ida ao banco ganha um número, e só a mais nova vale: a consulta que saiu antes
  // do toque não pode apagar "o garçom foi avisado".
  const vez = useRef(0);
  const ocupado = useRef(false);

  const mostrar = useCallback((nova) => {
    setSituacao(nova);
    setLibera(liberadoEm(nova));
  }, []);

  const carregar = useCallback(async () => {
    const minha = ++vez.current;
    const { data, error } = await abrirMesa(codigo);
    if (minha !== vez.current) return;
    if (error) {
      // Com o cardápio já na tela, uma piscada da rede não o apaga.
      setFase((atual) => (atual === "pronta" ? atual : isErroDeRede(error) ? "sem-internet" : "falhou"));
      return;
    }
    if (!data) { setFase("invalido"); return; }
    setPagina(data);
    mostrar(data.situacao);
    setFase("pronta");
  }, [codigo, mostrar]);

  useEffect(() => { carregar(); }, [carregar]);

  const tentarDeNovo = useCallback(() => {
    setFase("carregando");
    carregar();
  }, [carregar]);

  const parou = fase === "sem-internet" || fase === "falhou";
  useEffect(() => {
    if (!parou) return undefined;
    globalThis.addEventListener("online", tentarDeNovo);
    return () => globalThis.removeEventListener("online", tentarDeNovo);
  }, [parou, tentarDeNovo]);

  const consultar = async ({ manterAviso = false } = {}) => {
    if (ocupado.current) return;
    const minha = ++vez.current;
    const { data, error } = await lerSituacaoDaMesa(codigo);
    if (minha !== vez.current || error) return;
    if (!data) { setFase("invalido"); return; }
    mostrar(data);
    if (!manterAviso) setAviso("");
  };
  const alguemEspera = situacao?.garcom?.estado === "esperando" || situacao?.conta?.estado === "esperando";
  useRepetirEnquantoVisivel(consultar, alguemEspera ? ESPERANDO_MS : PARADO_MS, fase === "pronta");
  useRepetirEnquantoVisivel(carregar, CARDAPIO_MS, fase === "pronta");

  const chamar = async (motivo) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setChamando(motivo);
    setAviso("");
    vez.current += 1;
    const { data, error } = await chamarDaMesa(codigo, motivo);
    vez.current += 1; // o cardápio relido no meio do toque também é de antes dele
    ocupado.current = false;
    setChamando(null);
    if (error) {
      setAviso(textoDaFalha(error));
      // A resposta pode ter se perdido depois de o banco receber o aviso.
      consultar({ manterAviso: true });
      return;
    }
    if (!data) { setFase("invalido"); return; }
    mostrar(data.situacao);
    setAviso(textoDoResultado(data.resultado));
  };

  return { fase, pagina, situacao, libera, chamando, aviso, chamar, tentarDeNovo };
}

import { useEffect, useRef, useState } from "react";
import { useOffline } from "@/context/AppContext";
import { lerQuemEstaCom } from "@/features/comandas/dados/comandaQueSaiu";
import { porSubirDaComanda } from "@/features/comandas/regras/comandasDaFila";
import { NAO_FOI_AGORA, mudarParada, semSaberDeQuemE, situacaoDaTroca, trocarAComanda, vaiNoLote } from "@/features/comandas/regras/esperaParada";
import { mesmaEspera } from "@/features/comandas/regras/esperasGuardadas";
import { textoDaComandaFechada } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { resumoDaAberta } from "@/features/comandas/regras/deQuemEAComanda";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";

/**
 * O que a pessoa decide sobre a espera de uma comanda que fechou em outro aparelho (rodada 348, ajuste 3 da revisão).
 *
 * @param {{ esperas: object[], setEsperas: Function, mapa: object, ocupado: boolean,
 *   enviar: (quais: object[], opcoes: { conferida: object|null }) => Promise<void>, aindaComQuemPediu: () => boolean,
 *   podeSomarEm: (item: object) => boolean, jaEDeOutra: (espera: object) => boolean }} tela `esperas`: como foram montadas. `enviar`: o envio de sempre, só destas, na
 *   comanda que o banco acabou de dizer. `jaEDeOutra`: a comanda da espera, ainda não enviada, mudou de mão
 * @returns {{ andamento: { comanda: string, texto: string }|null }} e as ações. `andamento`: a espera que está sendo
 *   conferida ou enviada, com o que o botão dela diz
 */
export function useEsperaParada({ esperas, setEsperas, mapa, ocupado, enviar, aindaComQuemPediu, podeSomarEm, jaEDeOutra }) {
  const { estabelecimentoDaqui } = useOffline();
  const [andamento, setAndamento] = useState(null);
  // A comanda da que está em curso, ou null. Lido na hora: o segundo toque chega antes do desenho.
  const emCurso = useRef(null);
  // A tela como está agora: no Wi-Fi ruim a leitura leva até vinte segundos, e a do toque já é velha.
  const agora = useRef(null);
  agora.current = { esperas, mapa, ocupado, enviar };
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    return () => { montada.current = false; };
  }, []);

  /** A comanda que este celular abriu sem internet e ainda não subiu: o banco não a conhece, e ela já é de alguém. */
  const abertaAqui = (comanda) => {
    const daTela = agora.current.mapa[comanda];
    const abertura = daTela && porSubirDaComanda(filaOffline.listar(), [daTela.id], estabelecimentoDaqui?.()).find(({ tipo }) => tipo === "insert");
    return abertura ? daTela : null;
  };

  /** A tela está ocupada com outra coisa: o toque não vale, e a linha diz. */
  const naoFoi = (comanda) => setEsperas((prev) => mudarParada(prev, comanda, { erro: NAO_FOI_AGORA }));

  /**
   * Põe na comanda, se ela ainda é a que o botão disse. O banco responde antes: se o número mudou de mão enquanto a pessoa
   * lia, ou se a espera voltou do aparelho e ninguém leu nada ainda, a linha diz como está agora e espera outro toque.
   */
  const porNaComanda = async (comanda) => {
    const doToque = esperas.find((e) => e.comanda === comanda && !vaiNoLote(e));
    if (!doToque || emCurso.current !== null) return;
    if (ocupado) { naoFoi(comanda); return; }
    emCurso.current = comanda;
    setAndamento({ comanda, texto: "Conferindo…" });
    // Antes também: ela pode subir enquanto o banco responde que não a conhece.
    const daqui = abertaAqui(comanda);
    try {
      const { aberta: noBanco, error } = await lerQuemEstaCom(comanda);
      if (!montada.current || !aindaComQuemPediu()) return;
      // Trocada ou tirada da lista enquanto o banco respondia, ela não é mais a do toque: posta agora, o pedido iria para
      // duas contas, ou para a de quem a pessoa acabou de desistir.
      const espera = agora.current.esperas.find((e) => mesmaEspera(e, doToque) && !vaiNoLote(e));
      if (!espera) return;
      if (error) {
        const erro = isErroDeRede(error) ? semSaberDeQuemE(comanda) : error.message;
        setEsperas((prev) => mudarParada(prev, comanda, { erro }));
        return;
      }
      const conferida = noBanco ?? abertaAqui(comanda) ?? daqui;
      if (espera.aberta === undefined || (espera.aberta?.id ?? null) !== (conferida?.id ?? null)) {
        const aberta = resumoDaAberta(conferida);
        setEsperas((prev) => mudarParada(prev, comanda, { aberta, erro: textoDaComandaFechada(comanda, { quem: aberta?.quem }) }));
        return;
      }
      // Outro pedido começou a ser lançado com a lista fechada.
      if (agora.current.ocupado) { naoFoi(comanda); return; }
      setAndamento({ comanda, texto: "Enviando…" });
      await agora.current.enviar([espera], { conferida });
    } finally {
      emCurso.current = null;
      setAndamento(null);
    }
  };

  const verTroca = (de, para) => situacaoDaTroca(de, para, esperas, mapa[para]);
  // Só a que está em curso não troca: o pedido iria para duas contas. As outras não têm nada com a leitura dela.
  const trocar = (de, para) => {
    if (emCurso.current === de || !verTroca(de, para).pode) return;
    if (ocupado) { naoFoi(de); return; }
    setEsperas((prev) => trocarAComanda(prev, de, para, Date.now(), { podeSomarEm, aberta: mapa[para] }));
  };

  return { andamento, porNaComanda, trocar, verTroca, haParadaDe: (comanda) => esperas.some((e) => e.comanda === comanda && (!vaiNoLote(e) || jaEDeOutra(e))) };
}

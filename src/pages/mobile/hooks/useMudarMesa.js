import { useEffect, useRef, useState } from "react";
import { logAction } from "@/features/auditoria/dados/logger";
import { mesaNovaNaFila, mudancaDaMesa, registroDaMesa, textoDaMesaMudada } from "@/features/comandas/regras/mesaDaComanda";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { filaOffline } from "@/lib/offline/filaApp";
import { resumoErro } from "@/lib/observabilidade";

const NAO_SALVOU = "Nada mudou na comanda. Toque em Salvar de novo.";
/** O tempo de ler as duas frases: a mesa nova e o que falta a equipe saber. */
const MS_DO_RECADO = 10_000;

/**
 * Mudar a mesa e o apelido da comanda aberta na folha, sem senha (rodada 347).
 *
 * A resposta aparece na própria folha (`recado`), porque o aviso verde do alto fica atrás dela. Com a folha já fechada, ou
 * em outra comanda, ela sai nele. Sair da janela com a gravação a caminho não a desfaz: enquanto ela não volta, `salvando`
 * impede outra na mesma comanda, e ninguém escreve por cima de uma mesa que ainda pode ser desfeita.
 *
 * Com a comanda em uso por outro aparelho não se muda, como no lançamento e na transferência: se alguém entra com a janela
 * aberta, ela fecha e a folha diz quem foi.
 *
 * @param {string|null} daFolha o id da comanda na folha aberta, ou null
 * @param {(id: string) => object|undefined} comandaAberta a comanda como está na lista das abertas, se ainda está
 * @param {string|null|undefined} quemEntrou o nome de quem está usando a comanda em outro aparelho
 * @param {(erro: object, padrao: string) => string} fraseDaFalha a frase da recusa, se ela já vem com a da tela
 */
export function useMudarMesa({ updatePending, daFolha, comandaAberta, quemEntrou, currentUser, aindaComQuemPediu, estabelecimentoDaqui, avisar, fecharDetalhe, fraseDaFalha }) {
  // A comanda de quando a janela abriu: é contra ela que se vê o que a pessoa mudou.
  const [janela, setJanela] = useState(null);
  const [aCaminho, setACaminho] = useState([]); // os ids das comandas com a gravação sem resposta
  const [recado, setRecado] = useState(null); // { texto, erro }
  const gravando = useRef(new Set());
  const montada = useRef(true);
  useEffect(() => { montada.current = true; return () => { montada.current = false; }; }, []);
  // O do desenho mais recente, para a resposta que chega depois dele.
  const agora = useRef({});
  agora.current = { janela, daFolha, comandaAberta };
  const salvando = (id) => aCaminho.includes(id);

  useEffect(() => {
    if (!recado) return undefined;
    const relogio = setTimeout(() => setRecado(null), MS_DO_RECADO);
    return () => clearTimeout(relogio);
  }, [recado]);
  // Fechada a folha, ou aberta a de outra comanda, a janela e o recado eram da de antes. O que o lançamento tem a dizer da
  // comanda que abre em seguida sai na folha dela.
  const aoAbrir = useRef(null);
  useEffect(() => {
    const deixado = daFolha !== null && aoAbrir.current?.id === daFolha ? aoAbrir.current : null;
    if (daFolha !== null) aoAbrir.current = null;
    setJanela(null);
    setRecado(deixado && { texto: deixado.texto, erro: false });
  }, [daFolha]);

  const dizer = (id, texto, erro = false) => {
    if (agora.current.daFolha === id) setRecado({ texto, erro });
    else avisar(texto, MS_DO_RECADO);
  };

  useEffect(() => {
    if (!janela || salvando(janela.id) || !quemEntrou) return;
    setJanela(null);
    dizer(janela.id, `A mesa não mudou, porque ${quemEntrou} abriu a comanda. Tente de novo quando ela for liberada.`, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [janela, aCaminho, quemEntrou]);

  /** Devolve a frase da falha, para a janela mostrar, ou nada. */
  const salvar = async (escrito) => {
    const mudou = janela && mudancaDaMesa(janela, escrito);
    if (!mudou || gravando.current.has(janela.id)) return "";
    const comanda = janela;
    // A de agora: outra pessoa pode ter mudado a mesa com a janela aberta, e a mesa de antes é a que ela deixou.
    const antes = comandaAberta(comanda.id) ?? comanda;
    gravando.current.add(comanda.id);
    setACaminho((ids) => [...ids, comanda.id]);
    let resposta;
    try {
      resposta = await updatePending(comanda.id, mudou);
    } catch (error) {
      resposta = { error };
    }
    gravando.current.delete(comanda.id);
    const { error, offline = false } = resposta;
    // Também com a tela já desmontada: a fila é do aparelho, e a mudança velha subiria do mesmo jeito.
    if (!error && !offline) {
      const naFila = mesaNovaNaFila(filaOffline.listar(), comanda.id, estabelecimentoDaqui?.(), mudou);
      if (naFila.size > 0) filaOffline.atualizarVarios(naFila);
    }
    const naJanela = agora.current.janela === comanda;
    // Paga em outro aparelho nesse meio tempo: a tela já disse que ela saiu da lista, e não há mesa nova para contar.
    const mudouDeFato = !error && (naJanela || Boolean(agora.current.comandaAberta(comanda.id)));
    const registro = mudouDeFato && aindaComQuemPediu() ? registroDaMesa(antes, mudou) : null;
    if (registro) logAction(currentUser?.username, "comanda:mudar_mesa", { ...registro, name: currentUser?.name, role: currentUser?.role });
    if (!montada.current) return "";
    setACaminho((ids) => ids.filter((id) => id !== comanda.id));
    if (error?.code === "comanda_fechada") {
      if (agora.current.daFolha === comanda.id) fecharDetalhe();
      avisar(error.message, MS_DO_RECADO);
      return "";
    }
    if (error) {
      console.error("Erro ao mudar a mesa:", resumoErro(error));
      if (naJanela) return fraseDaFalha(error, NAO_SALVOU);
      dizer(comanda.id, fraseDaFalha(error, `A mudança na ${rotuloNaFrase(comanda.comanda)} não foi salva. Tente de novo.`), true);
      return "";
    }
    if (!mudouDeFato) return "";
    if (naJanela) setJanela(null);
    dizer(comanda.id, textoDaMesaMudada(antes, mudou, { semInternet: offline }));
    return "";
  };

  return {
    janela,
    salvando,
    recado,
    /** O que a folha desta comanda diz assim que abrir. */
    dizerAoAbrir: (id, texto) => { aoAbrir.current = { id, texto }; },
    abrir: (comanda) => { setRecado(null); setJanela(comanda); },
    fechar: () => setJanela(null),
    salvar,
  };
}

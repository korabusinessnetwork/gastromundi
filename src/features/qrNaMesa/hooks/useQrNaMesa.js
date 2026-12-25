import { useCallback, useEffect, useRef, useState } from "react";
import { useSessao, useOffline } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import MODULOS from "@/constants/modulos";
import { logAction } from "@/features/auditoria/dados/logger";
import {
  lerCodigosDasMesas, lerConfigDoQr, lerPedidoPelaMesa, lerPreviaDoCardapio, salvarConfigDoQr, salvarPedidoPelaMesa, semQrNoBanco,
  trocarCodigoDaMesa,
} from "@/features/qrNaMesa/dados/configuracao";
import { recusaDoQr } from "@/features/qrNaMesa/regras/configuracao";

const DESLIGADO = { ligado: false, categorias: [] };

/**
 * A configuração do QR Code na mesa, para o computador e para o celular (rodada 301).
 *
 * `fase`: "sem-plano", "carregando", "indisponivel" (o banco ainda sem a migration),
 * "erro" ou "pronto". Com `completo: false` (o celular) só a chave de ligar é lida.
 *
 * `pedidos`: o cliente pode mandar pedido pela página (rodada 310). null quando o banco
 * ainda não tem essa chave, ou ela não pôde ser lida: a tela não a oferece.
 *
 * Toda ação devolve `{ error }`, com a frase pronta para a tela.
 */
export function useQrNaMesa({ completo = true } = {}) {
  const { currentUser, moduloHabilitado } = useSessao();
  const { aindaComQuemPediu } = useOffline();
  const noPlano = moduloHabilitado(MODULOS.MESAS_COMANDAS);
  const [fase, setFase] = useState("carregando");
  const [erro, setErro] = useState("");
  const [config, setConfig] = useState(DESLIGADO);
  const [pedidos, setPedidos] = useState(null);
  const [previa, setPrevia] = useState([]);
  const [codigos, setCodigos] = useState(null);
  const [erroCodigos, setErroCodigos] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  // Rodada 235: a resposta que chega depois da saída não é de quem está na tela.
  const pedir = useCallback(async (ida) => {
    if (!aindaComQuemPediu()) return { error: sessaoMudou("Nada foi salvo") };
    let resposta;
    try {
      resposta = await ida();
    } catch (error) {
      resposta = { data: null, error };
    }
    return montado.current && aindaComQuemPediu() ? resposta : { saiu: true };
  }, [aindaComQuemPediu]);

  const carregarCodigos = useCallback(async () => {
    setErroCodigos("");
    const { data, error, saiu } = await pedir(lerCodigosDasMesas);
    if (saiu) return;
    if (error) setErroCodigos(recusaDoQr(error));
    else setCodigos(data ?? []);
  }, [pedir]);

  const carregar = useCallback(async () => {
    setFase("carregando");
    const [lida, cardapio, chave] = await Promise.all([pedir(lerConfigDoQr), completo ? pedir(lerPreviaDoCardapio) : { data: [] }, pedir(lerPedidoPelaMesa)]);
    if (lida.saiu || cardapio.saiu || chave.saiu) return;
    // A prévia recusa quem não está mais com o login valendo: sem ela, a configuração
    // vazia não prova que nunca foi feita (rodada 236).
    const error = cardapio.error ?? lida.error;
    if (error) {
      setErro(recusaDoQr(error));
      setFase(semQrNoBanco(error) ? "indisponivel" : "erro");
      return;
    }
    const nova = lida.data ?? DESLIGADO;
    setConfig(nova);
    setPrevia(cardapio.data ?? []);
    setPedidos(chave.error ? null : chave.data?.aceita_pedidos === true);
    setFase("pronto");
    if (completo && nova.ligado) await carregarCodigos();
  }, [pedir, completo, carregarCodigos]);

  useEffect(() => { if (noPlano) carregar(); }, [noPlano, carregar]);

  const registrar = (msg) => logAction(currentUser?.username, "mesas:qr", { msg, name: currentUser?.name, role: currentUser?.role });

  const salvar = async (ligado, categorias) => {
    setOcupado(true);
    const { data, error, saiu } = await pedir(() => salvarConfigDoQr(ligado, categorias));
    if (saiu) return { error: null };
    setOcupado(false);
    if (error || !data) return { error: { message: recusaDoQr(error) } };
    setConfig(data);
    if (ligado !== config.ligado) registrar(`QR Code na mesa ${ligado ? "ligado" : "desligado"}`);
    else registrar(`QR Code na mesa: categorias do cardápio (${data.categorias.join(", ")})`);
    if (completo && data.ligado && !codigos) await carregarCodigos();
    return { error: null };
  };

  const salvarPedidos = async (ligado) => {
    setOcupado(true);
    const { data, error, saiu } = await pedir(() => salvarPedidoPelaMesa(ligado));
    if (saiu) return { error: null };
    setOcupado(false);
    if (error || !data) return { error: { message: recusaDoQr(error) } };
    setPedidos(data.aceita_pedidos);
    registrar(`Pedido do cliente pelo QR Code da mesa ${ligado ? "ligado" : "desligado"}`);
    return { error: null };
  };

  const trocar = async (mesa) => {
    setOcupado(true);
    const { data, error, saiu } = await pedir(() => trocarCodigoDaMesa(mesa));
    if (saiu) return { error: null };
    setOcupado(false);
    if (error || !data) return { error: { message: recusaDoQr(error) } };
    setCodigos((atuais) => (atuais ?? []).map((c) => (c.mesa === data.mesa ? data : c)));
    registrar(`QR Code da mesa ${mesa} trocado`);
    return { error: null };
  };

  return { fase: noPlano ? fase : "sem-plano", erro, config, pedidos, previa, codigos, erroCodigos, ocupado, carregar, carregarCodigos, salvar, salvarPedidos, trocar };
}

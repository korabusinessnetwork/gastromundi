import { useEffect, useMemo, useState } from "react";
import { useCatalogo } from "@/context/AppContext";

const RESULTADO_NA_TELA_MS = 6000;

/**
 * O "Acabou" da cozinha (rodada 231), igual no computador e no celular: qual
 * item foi tocado, o que está fora da venda e o que aconteceu com o último
 * aviso. Quem grava e sincroniza é o CatalogoProvider; aqui é só a tela.
 *
 * `recusa` é o avanço de um pedido que não saiu (rodada 251). Usa o mesmo recado
 * para haver um só na tela, o do último toque, e fica fora de `erro` porque esse
 * aparece dentro da janela do item.
 *
 * `disponivel` falso (banco ainda sem a migration, ou a primeira leitura não
 * chegou) deixa a cozinha como era: o item não vira botão.
 */
export function useAvisosDaCozinha() {
  const { products = [], acabouDisponivel = false, marcarAcabou, marcarVoltou } = useCatalogo();
  const [itemTocado, setItemTocado] = useState(null);
  const [salvandoId, setSalvandoId] = useState(null);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState("");
  const [recusa, setRecusa] = useState("");

  const foraDaVenda = useMemo(
    () => products.filter((p) => p.acabou).sort((a, b) => Date.parse(b.acabou.acabou_em) - Date.parse(a.acabou.acabou_em)),
    [products],
  );

  useEffect(() => {
    if (!resultado) return undefined;
    const timer = setTimeout(() => setResultado(""), RESULTADO_NA_TELA_MS);
    return () => clearTimeout(timer);
  }, [resultado]);

  const executar = async (produto, acao, frase) => {
    if (salvandoId !== null) return;
    setSalvandoId(produto.id);
    setRecusa("");
    setErro("");
    setResultado("");
    const { error } = await acao();
    setSalvandoId(null);
    if (error) {
      setErro(error.message);
      return;
    }
    setItemTocado(null);
    setResultado(frase);
  };

  const avisarAcabou = (produto, soHoje) =>
    executar(produto, () => marcarAcabou(produto, { soHoje }),
      `${produto.name} saiu da venda no caixa, no celular e no cardápio online.`);

  const avisarVoltou = (produto) =>
    executar(produto, () => marcarVoltou(produto),
      produto.active === false
        ? `${produto.name} voltou, mas continua fora da venda porque está desligado no cadastro de produtos.`
        : `${produto.name} voltou para a venda.`);

  const tocarNoItem = (item) => {
    setErro("");
    setItemTocado(item);
  };
  const fecharJanela = () => {
    if (salvandoId !== null) return;
    setErro("");
    setItemTocado(null);
  };

  const fecharRecado = () => {
    setRecusa("");
    setErro("");
    setResultado("");
  };

  return {
    disponivel: acabouDisponivel, products, foraDaVenda, itemTocado, salvandoId, erro, resultado, recusa,
    tocarNoItem, fecharJanela, fecharRecado, avisarAcabou, avisarVoltou, mostrarRecusa: setRecusa,
  };
}

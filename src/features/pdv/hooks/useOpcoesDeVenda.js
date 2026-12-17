import { useState, useEffect } from "react";
import { listarCombosParaVenda } from "@/features/cardapio/dados/combos";
import { carregarTodosGrupos } from "@/features/cardapio/dados/gruposEscolha";
import { resumoErro } from "@/lib/observabilidade";

/**
 * Combos ativos e grupos de escolha do PDV (B4).
 *
 * Carrega uma vez por entrada na tela; a receita (subprodutos com
 * controla_estoque) viaja junto no item do carrinho para a baixa de estoque
 * dos componentes na finalização. Os grupos de escolha (combo flexível e
 * produto com seleção) abrem o seletor antes do carrinho.
 *
 * `cargaOpcoes` diz se a carga deu certo (varredura de 2026-12-16, item 7):
 * com ela falhando, os combos somem e o produto com escolha obrigatória
 * entraria no carrinho sem perguntar a opção. A tela avisa e oferece
 * `tentarCarregarOpcoes`.
 *
 * @returns {{ combos: object[], setCombos: Function, gruposPorProduto: object, cargaOpcoes: "carregando"|"ok"|"erro", tentarCarregarOpcoes: () => void }}
 */
export function useOpcoesDeVenda() {
  const [combos, setCombos] = useState([]);
  const [gruposPorProduto, setGruposPorProduto] = useState({});
  const [cargaOpcoes, setCargaOpcoes] = useState("carregando");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setCargaOpcoes("carregando");
    Promise.all([
      listarCombosParaVenda(),
      carregarTodosGrupos(),
    ]).then(([combosRes, gruposRes]) => {
      if (!ativo) return;
      if (combosRes.error) console.error("[pdv] erro ao carregar combos:", resumoErro(combosRes.error));
      if (gruposRes.error) console.error("[pdv] erro ao carregar grupos de escolha:", resumoErro(gruposRes.error));
      const porCombo = gruposRes.porCombo ?? {};
      setCombos((combosRes.data ?? []).map(c => ({
        ...c,
        grupos: porCombo[c.id] ?? [],
      })));
      setGruposPorProduto(gruposRes.porProduto ?? {});
      setCargaOpcoes(combosRes.error || gruposRes.error ? "erro" : "ok");
    }, (err) => {
      if (!ativo) return;
      console.error("[pdv] erro ao carregar combos e escolhas:", resumoErro(err));
      setCargaOpcoes("erro");
    });
    return () => { ativo = false; };
  }, [tentativa]);

  const tentarCarregarOpcoes = () => setTentativa((t) => t + 1);

  return { combos, setCombos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes };
}

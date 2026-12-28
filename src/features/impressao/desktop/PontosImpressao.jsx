import { useState, useCallback, useMemo } from "react";
import { useCatalogo } from "@/context/AppContext";
import { useConfigImpressaoGravada } from "@/features/impressao/hooks/useConfigImpressaoGravada";
import { COMO_LER_DE_NOVO } from "@/lib/dados/leituraConferida";
import {
  normalizarPontos, novoPonto, removerPonto, definirPadrao
} from "@/features/impressao/regras/pontos";
import { novoUid } from "@/lib/uidLista";
import {
  LuCircleAlert, LuRefreshCw
} from "react-icons/lu";
import "./PontosImpressao.css";
import SecaoQuandoImprimir from "./SecaoQuandoImprimir";
import SecaoPontos from "./SecaoPontos";
import SecaoRoteamento from "./SecaoRoteamento";

// Leva "Pontos de impressão" (2026-07-28): antes existia só UM destino de
// impressão (a impressora do caixa, configurada em "Layout da comanda").
// Agora o dono pode ter vários — cozinha, bar, chapa — cada item do
// cardápio saindo na impressora certa. Esta tela cobre as duas perguntas
// que o dono fez, em duas seções (cada uma com seu próprio Salvar,
// Princípio nº1 — nunca some com o que não foi confirmado):
//   1. "Pontos de impressão"      → quais impressoras existem.
//   2. "Para onde vai cada item"  → o que sai em cada uma.

export default function PontosImpressao() {
  const { products } = useCatalogo();
  const [pontos, setPontos] = useState([]);
  const [roteamento, setRoteamento] = useState({ categorias: {}, produtos: {} });
  const encherCampos = useCallback((config) => {
    setPontos(normalizarPontos(config.pontosImpressao, config.perfilImpressora));
    setRoteamento({ categorias: config.roteamento?.categorias ?? {}, produtos: config.roteamento?.produtos ?? {} });
  }, []);
  // Se a leitura falhar, a tela NÃO pode abrir: sem config no lugar ela
  // sintetizaria o ponto padrão e mostraria a configuração de fábrica como
  // se fosse a salva. Erro de leitura vira tela de erro com "Tentar de novo".
  const { gravada, carregando, erroCarga, carregar, salvar } = useConfigImpressaoGravada(encherCampos);

  // Cada seção grava só a parte dela, e volta a mostrar o que ficou no banco:
  // o que outro aparelho mudou nesse meio aparece aqui (rodada 254).
  const salvarPontos = async () => {
    const resposta = await salvar({ pontosImpressao: pontos });
    if (resposta.config) setPontos(resposta.config.pontosImpressao);
    return resposta;
  };
  const salvarRoteamento = async () => {
    const resposta = await salvar({ roteamento });
    if (resposta.config) setRoteamento(resposta.config.roteamento);
    return resposta;
  };

  // O id não pode ser o próximo da lista: outro aparelho que criasse um ponto na
  // mesma hora usaria o mesmo, e os dois pareceriam um só.
  const adicionarPonto = () => {
    setPontos((prev) => [...prev, { ...novoPonto(prev), id: `p-${novoUid().replaceAll("-", "").slice(-16)}` }]);
  };

  const atualizarPonto = useCallback((id, patch) => {
    setPontos((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const marcarPadrao = useCallback((id) => {
    setPontos((prev) => definirPadrao(prev, id));
  }, []);

  // Sem useCallback aqui de propósito: removerPonto precisa do valor atual
  // de `pontos` E `roteamento` juntos (não é update funcional isolado),
  // então a função é recriada a cada render — barato, e evita fechar
  // sobre estado velho.
  const excluirPonto = (id) => {
    const resultado = removerPonto(pontos, roteamento, id);
    setPontos(resultado.pontos);
    setRoteamento(resultado.roteamento);
  };

  // Categorias do cardápio de verdade (mesmo padrão do PDV — category
  // é texto livre de products.category) — não existe cadastro à parte
  // de categorias, então a lista vem direto dos produtos existentes.
  const categorias = useMemo(
    () => [...new Set((products ?? []).map((p) => p.category).filter(Boolean))],
    [products]
  );

  if (carregando) {
    return <div className="pontos-impressao__carregando">Carregando…</div>;
  }

  if (erroCarga) {
    return (
      <div className="pontos-impressao__erro-carga">
        <LuCircleAlert size={20} />
        <div>
          <strong>Não deu para carregar a configuração de impressão.</strong>
          <p>Nada foi alterado. {COMO_LER_DE_NOVO}</p>
        </div>
        <button type="button" className="pontos-impressao__botao-recarregar" onClick={carregar}>
          <LuRefreshCw size={16} /> Tentar de novo
        </button>
      </div>
    );
  }

  return (
    <div className="pontos-impressao">
      <SecaoQuandoImprimir gravada={gravada} onSalvar={salvar} onCarregarDeNovo={carregar} />
      <SecaoPontos
        pontos={pontos}
        onAdicionar={adicionarPonto}
        onAtualizar={atualizarPonto}
        onMarcarPadrao={marcarPadrao}
        onExcluir={excluirPonto}
        onSalvar={salvarPontos}
        onCarregarDeNovo={carregar}
      />
      <SecaoRoteamento
        pontos={pontos}
        roteamento={roteamento}
        setRoteamento={setRoteamento}
        categorias={categorias}
        products={products ?? []}
        gravada={gravada}
        onSalvar={salvarRoteamento}
        onCarregarDeNovo={carregar}
      />
    </div>
  );
}

// ── Seção 0 — Quando imprimir ──────────────────────────────────────────

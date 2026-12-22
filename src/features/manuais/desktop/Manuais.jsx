import { useCallback, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { MANUAIS_DO_SISTEMA } from "../regras/manuaisDoSistema";
import { visiveisNoPlano } from "../regras/catalogo";
import IndiceDosManuais from "./IndiceDosManuais";
import ArtigoDoManual from "./ArtigoDoManual";
import "./Manuais.css";

/**
 * Os manuais do sistema, em estilo blog, dentro da Gestão (rodada 226, pedido
 * do dono de 2026-12-22). O índice mostra os artigos agrupados por assunto,
 * com busca; tocar num cartão abre o artigo no lugar do índice, e "Voltar aos
 * manuais" devolve o índice com a busca como estava.
 *
 * Só aparecem os artigos dos módulos do plano do estabelecimento (artigo sem
 * módulo aparece sempre, mesmo quando a tela dele não está no plano; o fim do
 * artigo é que avisa). Não filtra pela permissão de quem lê: quem abre a
 * Gestão é quem treina a equipe, e precisa ver o manual da tela do caixa mesmo
 * sem operar o caixa.
 *
 * O filtro roda a cada render, sem memo: no app, `moduloHabilitado` tem a
 * mesma identidade a vida toda (useFuncaoEstavel) e a lista é constante, então
 * um memo nunca veria o plano mudar (ajuste 2 da revisão da rodada 226). O
 * filtro é barato: dezenas de artigos.
 *
 * Por que é intuitivo: é o formato de blog que todo mundo já leu, com o
 * assunto como título de seção e não como fileira de filtros; a busca aceita a
 * palavra do jeito que a pessoa digitar; e cada tela tem um só botão de voltar,
 * com o destino escrito nele.
 *
 * @param {{ manuais?: object[], onVoltar?: () => void, onAbrirSecao?: (secao: string | null) => void }} props
 *   `manuais` existe para o teste; a Gestão usa os do sistema.
 */
export default function Manuais({ manuais = MANUAIS_DO_SISTEMA, onVoltar, onAbrirSecao }) {
  const { moduloHabilitado } = useSessao();
  const [termo, setTermo] = useState("");
  const [abertoId, setAbertoId] = useState(null);
  const [voltouDe, setVoltouDe] = useState(null);

  const visiveis = visiveisNoPlano(manuais, (modulo) => moduloHabilitado?.(modulo) ?? true);
  const aberto = visiveis.find((artigo) => artigo.id === abertoId) ?? null;

  const voltarAoIndice = () => {
    setVoltouDe(abertoId);
    setAbertoId(null);
  };
  // O foco volta ao cartão lido uma vez só; depois disso o pedido é esquecido.
  const esquecerVoltouDe = useCallback(() => setVoltouDe(null), []);

  return (
    <div className="manuais">
      {aberto ? (
        <ArtigoDoManual artigo={aberto} onVoltar={voltarAoIndice} onAbrirSecao={onAbrirSecao} />
      ) : (
        <IndiceDosManuais
          manuais={visiveis}
          termo={termo}
          onBuscar={setTermo}
          onAbrir={setAbertoId}
          focarId={voltouDe}
          onFocado={esquecerVoltouDe}
          onVoltar={onVoltar}
        />
      )}
    </div>
  );
}

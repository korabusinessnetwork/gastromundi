import { useCallback, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { ehGerencia } from "@/constants/roles";
import { MANUAIS_DO_SISTEMA } from "../regras/manuaisDoSistema";
import { visiveisNoPlano } from "../regras/catalogo";
import { manuaisDaPessoa } from "../regras/cargosDoManual";
import IndiceDosManuais from "./IndiceDosManuais";
import ArtigoDoManual from "./ArtigoDoManual";
import "./Manuais.css";

/**
 * Os manuais do sistema, em estilo blog (rodada 226, pedido do dono de 2026-12-22), no
 * computador e no celular. O índice mostra os artigos agrupados por assunto, com busca;
 * tocar num cartão abre o artigo no lugar do índice, e "Voltar aos manuais" devolve o
 * índice com a busca como estava.
 *
 * Cada pessoa vê só os manuais do cargo dela (rodada 341, `cargosDoManual.js`), dos módulos
 * do plano do estabelecimento (artigo sem módulo aparece em todo plano; o fim do artigo é
 * que avisa quando a tela dele não está no plano).
 *
 * Os filtros rodam a cada render, sem memo: a pessoa e o plano podem mudar com a página
 * aberta, `moduloHabilitado` tem a mesma identidade a vida toda (useFuncaoEstavel), e são
 * dezenas de artigos. O artigo aberto sai da lista filtrada: quem deixa de poder lê-lo cai
 * no índice do cargo novo.
 *
 * Por que é intuitivo: é o formato de blog que todo mundo já leu, com o assunto como título
 * de seção e não como fileira de filtros; a busca aceita a palavra do jeito que a pessoa
 * digitar; e a lista é curta, porque só tem o que é dela.
 *
 * @param {{ manuais?: object[], cabecalho?: import("react").ReactNode, telaDoFim?: (artigo: object) => object|null, onIrPara?: (tela: object) => void }} props
 *   `manuais` existe para o teste; o app usa os do sistema. `cabecalho` troca o topo do
 *   índice (o celular usa o das outras telas do Mais, com o Voltar). `telaDoFim` e `onIrPara`
 *   são do celular: ver ArtigoDoManual.
 */
export default function Manuais({ manuais = MANUAIS_DO_SISTEMA, cabecalho, telaDoFim, onIrPara }) {
  const { currentUser, moduloHabilitado } = useSessao();
  const [termo, setTermo] = useState("");
  const [abertoId, setAbertoId] = useState(null);
  const [voltouDe, setVoltouDe] = useState(null);

  const noPlano = visiveisNoPlano(manuais, (modulo) => moduloHabilitado?.(modulo) ?? true);
  const visiveis = manuaisDaPessoa(noPlano, currentUser);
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
        <ArtigoDoManual artigo={aberto} onVoltar={voltarAoIndice} telaDoFim={telaDoFim} onIrPara={onIrPara} />
      ) : (
        <IndiceDosManuais
          manuais={visiveis}
          cabecalho={cabecalho}
          treinaAEquipe={ehGerencia(currentUser)}
          // O garçom trabalha pelo celular, e esse assunto é o último da lista.
          primeiroAssunto={currentUser?.role === "garcom" ? "celular" : null}
          termo={termo}
          onBuscar={setTermo}
          onAbrir={setAbertoId}
          focarId={voltouDe}
          onFocado={esquecerVoltouDe}
        />
      )}
    </div>
  );
}

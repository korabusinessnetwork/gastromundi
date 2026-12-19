import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import {
  LuBanknote, LuTriangleAlert, LuPackage, LuCircleX
} from "react-icons/lu";
import KpiCard from "./KpiCard";
import Th from "./Th";
import Td from "./Td";
import Empty from "./Empty";
import ExportBar from "./ExportBar";
import { fmtData, fmtR } from "./apoio";
import { ORIGEM_CANCELAMENTO } from "@/features/relatorios/regras/cancelamentos";

// Cor do selo de cada origem (RelatorioView.css).
const SELO_DA_ORIGEM = {
  [ORIGEM_CANCELAMENTO.aberta]: "aberto",
  [ORIGEM_CANCELAMENTO.comandaCancelada]: "cancelada",
};

// Aba Cancelamentos: o que foi cancelado no período, por quem e quem autorizou.
// Desde a rodada 215 (TD042) traz também as comandas canceladas inteiras, lidas
// do arquivo das comandas. Enquanto elas não chegam, ou se a leitura falhou, a
// aba diz isso nos números do topo, na lista e nos botões de exportar, em vez de
// mostrar um total menor como se fosse o do período (ajuste da revisão).
export default function AbaCancelamentos({ tela }) {
  const {
    width, sz, cancelamentos, kpisCancelamentos, exportCancelamentos,
    carregandoCanceladas, lendoCanceladas, erroCanceladas, recarregarCanceladas,
    podeExportarCancelamentos,
  } = tela;
  // A regra de exportar é uma só, a do gancho (arquivo lido, sem erro e sem
  // leitura em curso); a conta local fica só de reserva.
  const podeExportar = podeExportarCancelamentos ?? (!carregandoCanceladas && !lendoCanceladas && !erroCanceladas);
  // A dica aparece na primeira leitura e na falha. Na releitura por trás (uma
  // comanda saiu das abertas), os botões ficam desligados por um instante sem a
  // dica, para a barra não piscar a cada conta fechada no salão.
  const dicaDeExportar = erroCanceladas && !carregandoCanceladas
    ? "Tente carregar de novo antes de exportar"
    : carregandoCanceladas ? "Espere carregar as comandas canceladas" : "";
  // Com a lista vazia, qualquer leitura em curso é espera: a releitura por trás
  // não pode dizer "Nenhum cancelamento" nem zerar os números antes de responder.
  const esperando = carregandoCanceladas || (lendoCanceladas && cancelamentos.length === 0);
  // Os números do topo: esperando a leitura, ou o que se tem com a ressalva do que faltou.
  const numero = (valor) => (esperando
    ? { value: "Carregando…", aguardando: true }
    : { value: valor, nota: erroCanceladas ? "sem as comandas canceladas" : "" });
  return (
          <div className="rel-aba">

            {/* KPIs */}
            <div className={`rel-kpis${width < 700 ? " rel-kpis--duas" : ""}`}>
              <KpiCard label="Ocorrências"       {...numero(kpisCancelamentos.total)}                   color={varColor(C.red)}    Icon={LuCircleX}       sz={sz} />
              <KpiCard label="Itens Cancelados"  {...numero(kpisCancelamentos.qtd)}                     color="var(--gm-orange)"  Icon={LuPackage}       sz={sz} />
              <KpiCard label="Valor Perdido"     {...numero(fmtR(kpisCancelamentos.valor))}             color={varColor(C.red)}    Icon={LuBanknote}      sz={sz} />
              <KpiCard label="Motivo Mais Comum" {...numero(kpisCancelamentos.topMotivo)}               color={varColor(C.muted)}  Icon={LuTriangleAlert} sz={sz} />
            </div>

            {/* Toolbar */}
            <div className="rel-barra rel-barra--fim">
              <ExportBar
                onPDF={() => exportCancelamentos("pdf")}
                onXLSX={() => exportCancelamentos("xlsx")}
                desabilitado={!podeExportar}
                dica={dicaDeExportar}
                sz={sz}
              />
            </div>

            {/* Tabela */}
            <div className="rel-conteudo">
              {/* A leitura das comandas canceladas que falha não vira "nenhum cancelamento". */}
              {erroCanceladas && (
                <div className="relatorio-view__aviso-cancelamentos" role="alert">
                  <div>
                    <div className="rel-forte">Não deu para carregar as comandas canceladas.</div>
                    <div className="rel-apagado">A lista mostra só os itens cancelados das vendas e das comandas abertas.</div>
                  </div>
                  <button
                    type="button"
                    onClick={recarregarCanceladas}
                    disabled={carregandoCanceladas}
                    className="relatorio-view__log-refresh"
                  >
                    {carregandoCanceladas ? "Tentando de novo…" : "Tentar de novo"}
                  </button>
                </div>
              )}
              {/* Com outros cancelamentos na lista, a espera também aparece. */}
              {carregandoCanceladas && !erroCanceladas && cancelamentos.length > 0 && (
                <div className="relatorio-view__carregando-canceladas" role="status">Carregando as comandas canceladas…</div>
              )}
              {cancelamentos.length === 0 ? (
                erroCanceladas ? null
                  : esperando ? <div className="rel-carregando">Carregando os cancelamentos…</div>
                  : <Empty icon={LuCircleX} msg="Nenhum cancelamento no período selecionado" sz={sz} />
              ) : (
                <div className="rel-rolagem">
                <table className="rel-tabela rel-tabela--640">
                  <thead>
                    <tr className="rel-linha">
                      <Th>Comanda</Th>
                      <Th>Produto</Th>
                      <Th right>Qtd</Th>
                      <Th right>Valor</Th>
                      <Th>Motivo</Th>
                      <Th>Cancelado por</Th>
                      <Th>Finalizado por</Th>
                      <Th>Origem</Th>
                      <Th right>Data / Hora</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {cancelamentos.map((c, i) => (
                      // TD015: o `uid` vem do item da comanda (`comandaItens.js`). A `chave` junta a
                      // origem e a comanda (rodada 215: o mesmo item pode estar em duas cópias do
                      // arquivo). O `?? i` cobre venda antiga, sem identidade no item.
                      <tr
                        key={c.chave ?? c.uid ?? i}
                        className="rel-linha rel-linha--destaque"
                      >
                        <Td sz={sz}>
                          <span className="rel-forte">{/^\d+$/.test(String(c.comanda ?? "").trim()) ? `Comanda ${c.comanda}` : c.comanda}</span>
                        </Td>
                        <Td sz={sz}>
                          <span className="rel-semi">
                            {c.nome}
                          </span>
                        </Td>
                        <Td sz={sz} right>
                          <span className="relatorio-view__qtd-badge">
                            ×{c.qty}
                          </span>
                        </Td>
                        <Td sz={sz} right color={varColor(C.red)}>
                          <span className="rel-mais-forte">- {fmtR(c.price * c.qty)}</span>
                        </Td>
                        <Td sz={sz}>
                          {c.motivo !== "—" ? (
                            <span className="relatorio-view__motivo-chip"
                              title={c.motivo}
                            >
                              {c.motivo}
                            </span>
                          ) : <span className="rel-apagado">—</span>}
                        </Td>
                        <Td sz={sz}>
                          {c.canceladoPor && c.canceladoPor !== "—"
                            ? <span className="rel-semi rel-perigo">{c.canceladoPor}</span>
                            : <span className="rel-apagado">—</span>}
                          {c.autorizadoPor && (
                            <div className="rel-apagado">autorizado por {c.autorizadoPor}</div>
                          )}
                        </Td>
                        <Td sz={sz}>
                          {c.cashier && c.cashier !== "—"
                            ? <span className="rel-semi rel-texto">{c.cashier}</span>
                            : <span className="rel-apagado">—</span>}
                        </Td>
                        <Td sz={sz}>
                          <span className={`relatorio-view__origem-badge relatorio-view__origem-badge--${SELO_DA_ORIGEM[c.origem] ?? "finalizado"}`}>
                            {c.origem}
                          </span>
                        </Td>
                        <Td sz={sz} right muted nowrap>{fmtData(c.at)}</Td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="rel-rodape">
                      <td colSpan={3} className="relatorio-view__tfoot-cell rel-rodape-celula rel-rodape-celula--apagada">
                        {kpisCancelamentos.qtd} item(ns) cancelado(s)
                      </td>
                      <td className="relatorio-view__tfoot-total rel-rodape-total rel-rodape-total--perigo">
                        - {fmtR(kpisCancelamentos.valor)}
                      </td>
                      <td colSpan={5} />
                    </tr>
                  </tfoot>
                </table>
                </div>
              )}
            </div>
          </div>
  );
}
